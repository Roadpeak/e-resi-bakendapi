import { ManagedMailService } from '../managed-listings/managed-mail.service.js';
import { managedRentalsWhere, rentalManager } from '../rent-listings/rental-manager.js';
import { ownerUserId } from '../properties/property-owner.js';
import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { BookingStatus, UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { PlatformEventsService } from '../notifications/platform-events.service.js';
import { PaginationDto, paginateMeta } from '../common/dto/pagination.dto.js';
import type { CreateBookingDto } from './dto/create-booking.dto.js';

@Injectable()
export class BookingsService {
  private readonly logger = new Logger(BookingsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly events: PlatformEventsService,
    private readonly managedMail: ManagedMailService,
  ) {}

  // ─── Create (public or authenticated) ────────────────────────────────────


  /**
   * Validate a referral before crediting it.
   *
   * The id arrives from a query string on a link anyone can edit, so it is
   * treated as a claim, not a fact: an unknown, unverified or delisted agent
   * is ignored rather than rejected. Failing the lead would punish the buyer
   * for a bad link — losing the credit only affects the referral.
   */
  private async resolveAgent(agentId?: string): Promise<string | null> {
    if (!agentId) return null;
    const agent = await this.prisma.agentProfile.findUnique({
      where: { id: agentId },
      select: { id: true, kybStatus: true },
    });
    if (!agent || agent.kybStatus !== 'APPROVED') return null;
    return agent.id;
  }

  async create(dto: CreateBookingDto, userId?: string) {
    if (!dto.propertySlug && !dto.rentListingId) {
      throw new BadRequestException('Either propertySlug or rentListingId is required');
    }
    const property = dto.propertySlug
      ? await this.prisma.property.findUnique({ where: { slug: dto.propertySlug } })
      : null;
    if (dto.propertySlug && !property) throw new NotFoundException('Property not found');

    const agentId = await this.resolveAgent(dto.agentId);
    // A viewing asked for from a rental belongs to that rental — only when it
    // really is a rental in this building. A standalone rental (no
    // development) is booked on its own.
    const rental = dto.rentListingId
      ? await this.prisma.rentListing.findFirst({
          where: { id: dto.rentListingId, ...(property && { propertyId: property.id }) },
          select: { id: true, name: true, propertyId: true },
        })
      : null;
    if (!property && !rental) throw new NotFoundException('Rent listing not found');
    const propertyId = property?.id ?? rental?.propertyId ?? null;

    const booking = await this.prisma.booking.create({
      data: {
        ...(agentId && { agentId }),
        ...(rental && { rentListingId: rental.id }),
        ...(propertyId && { propertyId }),
        name: dto.name,
        email: dto.email,
        phone: dto.phone,
        date: new Date(dto.date),
        time: dto.time,
        type: dto.type,
        message: dto.message,
        ...(userId && { userId }),
      },
      include: {
        property: { select: { slug: true, name: true, heroImageUrl: true } },
      },
    });
    const placeName = booking.property?.name ?? rental?.name ?? 'your listing';

    await this.events.newBooking(placeName, dto.name, booking.id);
    const manager = rental ? await rentalManager(this.prisma, rental.id) : null;
    if (manager) {
      // A rental viewing goes to whoever runs that letting.
      await this.events.newLeadForDeveloper(manager.userId, {
        type: 'GENERAL',
        title: `Viewing request: ${dto.name}`,
        body: `${dto.name} asked to view ${manager.name} on ${new Date(dto.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} at ${dto.time}${dto.phone ? ` · ${dto.phone}` : ''}.`,
        resourceId: booking.id,
        resourceType: 'Booking',
      }, manager.agent ? '/agent/leads' : undefined);
    } else if (property?.developerId) {
      // Tell the developer — a viewing request is an automatic lead for them.
      const dev = await this.prisma.developerProfile.findUnique({
        where: { id: property.developerId }, select: { userId: true },
      });
      if (dev) {
        await this.events.newLeadForDeveloper(dev.userId, {
          type: 'GENERAL',
          title: `New lead: ${dto.name}`,
          body: `${dto.name} requested a ${dto.type === 'VIRTUAL' ? 'virtual tour' : 'viewing'} of ${placeName}${dto.phone ? ` · ${dto.phone}` : ''}.`,
          resourceId: booking.id,
          resourceType: 'Booking',
        });
      }
    } else if (property?.listedByAgentId) {
      // Agent-owned listing: the viewing request is the listing agent's lead.
      const owner = await this.prisma.agentProfile.findUnique({
        where: { id: property.listedByAgentId }, select: { userId: true },
      });
      if (owner) {
        await this.events.newLeadForDeveloper(owner.userId, {
          type: 'GENERAL',
          title: `New lead: ${dto.name}`,
          body: `${dto.name} requested a ${dto.type === 'VIRTUAL' ? 'virtual tour' : 'viewing'} of ${placeName}${dto.phone ? ` · ${dto.phone}` : ''}.`,
          resourceId: booking.id,
          resourceType: 'Booking',
        }, '/agent/leads');
      }
    }
    if (!manager && !property?.developerId && !property?.listedByAgentId) {
      void this.managedMail.lead({ propertyId, rentListingId: rental?.id }, 'BOOKING', dto.name);
    }
    // A booking that arrived through an agent's link is the agent's viewing
    // to run — they brought the client and they close the deal — so the
    // handling notification goes to them.
    if (agentId) {
      const agent = await this.prisma.agentProfile.findUnique({
        where: { id: agentId },
        select: { userId: true },
      });
      if (agent) {
        await this.events.leadRoutedToAgent(
          agent.userId,
          'booking',
          placeName,
          dto.name,
          '/agent/bookings',
        );
      }
    }
    return booking;
  }

  // ─── Agent: bookings introduced through my links ──────────────────────────

  async findForAgent(userId: string, pagination: PaginationDto, status?: BookingStatus) {
    const agent = await this.prisma.agentProfile.findUnique({
      where: { userId },
      select: { id: true },
    });
    if (!agent) throw new ForbiddenException('Agent profile required');

    // Referrals assigned to them, plus everything on developments they own.
    const where = {
      OR: [
        { agentId: agent.id },
        { property: { listedByAgentId: agent.id } },
        { rentListing: managedRentalsWhere({ kind: 'AGENT', id: agent.id }) },
      ],
      ...(status && { status }),
    };
    const [data, total] = await Promise.all([
      this.prisma.booking.findMany({
        where,
        skip: pagination.skip,
        take: pagination.limit ?? 20,
        orderBy: { date: 'asc' },
        include: {
          property: { select: { id: true, slug: true, name: true, heroImageUrl: true, listedByAgentId: true, city: true } },
        },
      }),
      this.prisma.booking.count({ where }),
    ]);
    return { data, meta: paginateMeta(total, pagination.page ?? 1, pagination.limit ?? 20) };
  }

  // ─── User: my bookings ────────────────────────────────────────────────────

  async findMine(userId: string, pagination: PaginationDto) {
    const [data, total] = await Promise.all([
      this.prisma.booking.findMany({
        where: { userId },
        skip: pagination.skip,
        take: pagination.limit ?? 20,
        orderBy: { date: 'desc' },
        include: { property: { select: { slug: true, name: true, heroImageUrl: true, city: true } } },
      }),
      this.prisma.booking.count({ where: { userId } }),
    ]);

    return {
      data,
      meta: { total, page: pagination.page ?? 1, limit: pagination.limit ?? 20, totalPages: Math.ceil(total / (pagination.limit ?? 20)) },
    };
  }

  // ─── Developer: bookings for own properties ───────────────────────────────

  async findForDeveloper(userId: string, pagination: PaginationDto, status?: BookingStatus) {
    const developer = await this.prisma.developerProfile.findUnique({ where: { userId } });
    if (!developer) throw new ForbiddenException('Developer profile required');

    const propertyIds = await this.prisma.property
      .findMany({ where: { developerId: developer.id }, select: { id: true } })
      .then((ps) => ps.map((p) => p.id));

    // Viewings of rentals an agent runs are the agent's, not the developer's.
    const where = {
      OR: [
        { propertyId: { in: propertyIds }, rentListingId: null },
        { rentListing: managedRentalsWhere({ kind: 'DEVELOPER', id: developer.id }) },
      ],
      ...(status && { status }),
    };

    const [data, total] = await Promise.all([
      this.prisma.booking.findMany({
        where,
        skip: pagination.skip,
        take: pagination.limit ?? 20,
        orderBy: [{ date: 'asc' }, { time: 'asc' }],
        include: { property: { select: { slug: true, name: true } } },
      }),
      this.prisma.booking.count({ where }),
    ]);

    return {
      data,
      meta: { total, page: pagination.page ?? 1, limit: pagination.limit ?? 20, totalPages: Math.ceil(total / (pagination.limit ?? 20)) },
    };
  }

  // ─── Developer: update booking status ────────────────────────────────────

  async updateStatus(id: string, userId: string, userRole: UserRole, status: BookingStatus, meetingUrl?: string) {
    const booking = await this.prisma.booking.findUnique({
      where: { id },
      include: {
        property: { include: { developer: true, listedByAgent: true } },
        rentListing: { select: { name: true } },
      },
    });
    if (!booking) throw new NotFoundException('Booking not found');
    // A rental viewing is run by whoever manages the letting — for a
    // standalone rental there is no development owner to fall back on.
    const rentalManagerUserId = booking.rentListingId
      ? (await rentalManager(this.prisma, booking.rentListingId))?.userId ?? null
      : null;
    // The attributed agent runs their own viewings — confirming and
    // rescheduling included. The developer keeps the same right: it is
    // still their property, and either of them turning up is a viewing.
    const isAttributedAgent = booking.agentId
      ? !!(await this.prisma.agentProfile.findFirst({
          where: { id: booking.agentId, userId },
          select: { id: true },
        }))
      : false;
    if (
      userRole !== UserRole.ADMIN &&
      ownerUserId(booking.property) !== userId &&
      rentalManagerUserId !== userId &&
      !isAttributedAgent
    ) {
      throw new ForbiddenException('You do not own this property');
    }

    // A virtual viewing with no link is not a viewing — both sides would
    // turn up to nothing. Enforced here rather than in the UI so the rule
    // holds for any caller.
    const url = meetingUrl?.trim() || booking.meetingUrl;
    if (status === BookingStatus.CONFIRMED && booking.type === 'VIRTUAL' && !url) {
      throw new BadRequestException(
        'Add the meeting link before confirming a virtual viewing',
      );
    }

    const updated = await this.prisma.booking.update({
      where: { id },
      data: {
        status,
        ...(meetingUrl !== undefined && { meetingUrl: meetingUrl.trim() || null }),
      },
    });

    // Confirming used to change a status and tell nobody, so the person who
    // asked for the viewing never learned it was happening. Detached: the
    // booking is already saved, and a failed notification must not undo it.
    if (status === BookingStatus.CONFIRMED) {
      void this.notifyConfirmed(updated, booking.property?.name ?? booking.rentListing?.name ?? 'your listing');
    }

    return updated;
  }

  /** Tell the requester their viewing is on. Never throws. */
  private async notifyConfirmed(
    booking: { id: string; userId: string | null; type: string; date: Date; time: string; meetingUrl: string | null },
    propertyName: string,
  ): Promise<void> {
    try {
      if (!booking.userId) return; // guest booking — email only, handled by mail
      const when = `${booking.date.toDateString()} at ${booking.time}`;
      await this.events.bookingConfirmed(
        booking.userId,
        propertyName,
        when,
        booking.type === 'VIRTUAL' ? booking.meetingUrl : null,
        booking.id,
      );
    } catch (err) {
      this.logger.error(`Could not notify of booking ${booking.id}: ${(err as Error).message}`);
    }
  }

  // ─── Admin: all bookings ──────────────────────────────────────────────────

  async findAll(pagination: PaginationDto, status?: BookingStatus) {
    const where = status ? { status } : {};
    const [data, total] = await Promise.all([
      this.prisma.booking.findMany({
        where,
        skip: pagination.skip,
        take: pagination.limit ?? 20,
        orderBy: { createdAt: 'desc' },
        include: { property: { select: { slug: true, name: true } } },
      }),
      this.prisma.booking.count({ where }),
    ]);

    return {
      data,
      meta: { total, page: pagination.page ?? 1, limit: pagination.limit ?? 20, totalPages: Math.ceil(total / (pagination.limit ?? 20)) },
    };
  }

  // ─── Cancel ───────────────────────────────────────────────────────────────

  async cancel(id: string, userId: string, userRole: UserRole) {
    const booking = await this.prisma.booking.findUnique({
      where: { id },
      include: { property: { include: { developer: true, listedByAgent: true } } },
    });
    if (!booking) throw new NotFoundException('Booking not found');

    const isOwner = booking.userId === userId;
    const isDeveloper = ownerUserId(booking.property) === userId;
    const isAdmin = userRole === UserRole.ADMIN;

    if (!isOwner && !isDeveloper && !isAdmin) throw new ForbiddenException('Access denied');
    if (booking.status === BookingStatus.CANCELLED) throw new ForbiddenException('Booking already cancelled');

    return this.prisma.booking.update({ where: { id }, data: { status: BookingStatus.CANCELLED } });
  }
}
