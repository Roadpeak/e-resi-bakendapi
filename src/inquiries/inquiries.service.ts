import { managedRentalsWhere, rentalManager } from '../rent-listings/rental-manager.js';
import { ExchangeService } from '../exchange/exchange.service.js';
import { ManagedMailService } from '../managed-listings/managed-mail.service.js';
import { ownerUserId, PRIVATE_DEVELOPER, PRIVATE_AGENT, PRIVATE_PROPERTY } from '../properties/property-owner.js';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Inject,
  forwardRef,
} from '@nestjs/common';
import { InquiryStatus, UserRole, type User } from '@prisma/client';
import { claimByEmail } from '../common/customer.js';
import { creditedAgent } from '../agents/agent-scope.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { PlatformEventsService } from '../notifications/platform-events.service.js';
import { PaginationDto, paginateMeta } from '../common/dto/pagination.dto.js';
import type { CreateInquiryDto } from './dto/create-inquiry.dto.js';
import type { RevealContactDto } from '../agents/dto/reveal-contact.dto.js';
import type { ReplyInquiryDto } from './dto/reply-inquiry.dto.js';

@Injectable()
export class InquiriesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: PlatformEventsService,
    private readonly managedMail: ManagedMailService,
    @Inject(forwardRef(() => ExchangeService)) private readonly exchange: ExchangeService,
  ) {}

  // ─── Submit (public / authenticated) ─────────────────────────────────────

  /**
   * A visitor leaves their name and number to see the number of whoever
   * handles a development or rental: its agent, its developer, or the owner
   * e-resi lists it for. They get a lead exactly as an enquiry would.
   */
  async revealContact(dto: RevealContactDto, userId?: string) {
    if (!dto.propertySlug && !dto.rentListingId) throw new BadRequestException('Say which listing this is about');
    const phone = dto.phone.trim();
    await this.create({
      propertySlug: dto.propertySlug, rentListingId: dto.rentListingId,
      name: dto.name.trim(), phone, email: dto.email?.trim() || undefined,
      message: `Asked to see your phone number. Call or WhatsApp them back on ${phone}.`,
    } as CreateInquiryDto, userId);

    const pick = (...c: ({ phone?: string | null; whatsapp?: string | null } | null | undefined)[]) =>
      c.find((x) => x && (x.phone || x.whatsapp)) ?? null;
    const managed = { select: { phone: true, whatsapp: true, showContact: true, status: true } } as const;
    if (dto.propertySlug) {
      const p = await this.prisma.property.findUnique({
        where: { slug: dto.propertySlug },
        select: { developer: { select: { phone: true, whatsapp: true } }, listedByAgent: { select: { phone: true, whatsapp: true } }, managed },
      });
      const m = p?.managed?.status === 'MANAGED' && p.managed.showContact ? p.managed : null;
      const c = pick(p?.listedByAgent, p?.developer, m);
      return { phone: c?.phone ?? null, whatsapp: c?.whatsapp ?? c?.phone ?? null };
    }
    const r = await this.prisma.rentListing.findUnique({
      where: { id: dto.rentListingId! },
      select: {
        managerKind: true, managingAgent: { select: { phone: true, whatsapp: true } }, listedByAgent: { select: { phone: true, whatsapp: true } },
        developer: { select: { phone: true, whatsapp: true } }, managed, owner: { select: { phone: true } },
      },
    });
    const m = r?.managed?.status === 'MANAGED' && r.managed.showContact ? r.managed : null;
    // A landlord letting their own home answers their own phone.
    const landlord = r?.managerKind === 'OWNER' && r.owner?.phone ? { phone: r.owner.phone, whatsapp: r.owner.phone } : null;
    const c = pick(landlord, r?.managerKind === 'AGENT' ? r.managingAgent : null, r?.listedByAgent, r?.developer, m);
    return { phone: c?.phone ?? null, whatsapp: c?.whatsapp ?? c?.phone ?? null };
  }

  async create(dto: CreateInquiryDto, userId?: string) {
    if (!dto.propertySlug && !dto.rentListingId) {
      throw new BadRequestException('Either propertySlug or rentListingId is required');
    }

    let propertyId: string | undefined;
    if (dto.propertySlug) {
      const property = await this.prisma.property.findUnique({ where: { slug: dto.propertySlug } });
      if (!property) throw new NotFoundException('Property not found');
      propertyId = property.id;
    }

    let managingAgentId: string | null = null;
    if (dto.rentListingId) {
      const listing = await this.prisma.rentListing.findUnique({
        where: { id: dto.rentListingId },
        select: { id: true, managerKind: true, managingAgentId: true },
      });
      if (!listing) throw new NotFoundException('Rent listing not found');
      // A listing an agent manages routes its inquiries to that agent by
      // default — finding the tenant is exactly what they were engaged for.
      // A ?ref= from another agent who also handles it still wins: whoever
      // brought the enquirer keeps the credit.
      if (listing.managerKind === 'AGENT' && listing.managingAgentId) {
        managingAgentId = listing.managingAgentId;
      }
    }

    const agentId = (await creditedAgent(this.prisma, dto.agentId, { propertyId, rentListingId: dto.rentListingId })) ?? managingAgentId;

    const inquiry = await this.prisma.inquiry.create({
      data: {
        ...(agentId && { agentId }),
        name: dto.name,
        email: dto.email,
        phone: dto.phone,
        message: dto.message,
        interestedUnit: dto.interestedUnit,
        ...(propertyId && { propertyId }),
        ...(dto.rentListingId && { rentListingId: dto.rentListingId }),
        ...(userId && { userId }),
      },
      include: {
        property: { select: { name: true, developer: { select: { userId: true } }, listedByAgent: { select: { userId: true } } } },
        rentListing: {
          select: {
            name: true, managerKind: true, ownerId: true,
            developer: { select: { userId: true } },
            managingAgent: { select: { userId: true } },
          },
        },
      },
    });
    // A home its landlord lets themselves: the lead is theirs.
    const landlordUserId = inquiry.rentListing?.managerKind === 'OWNER' ? inquiry.rentListing.ownerId ?? undefined : undefined;

    // Tell the developer — this is an automatic lead for them.
    const ownerAgentUserId = inquiry.property?.listedByAgent?.userId;
    // A rental run by an agent (one they listed, or an owner's unit they were
    // engaged to let) is the agent's lead, not the building developer's.
    const rentalAgentUserId = inquiry.rentListing?.managerKind === 'AGENT'
      ? inquiry.rentListing.managingAgent?.userId
      : undefined;
    const developerUserId = rentalAgentUserId ?? landlordUserId ?? inquiry.property?.developer?.userId ?? inquiry.rentListing?.developer?.userId ?? ownerAgentUserId;
    if (developerUserId) {
      const where = inquiry.property?.name ?? inquiry.rentListing?.name ?? 'your listing';
      await this.events.newLeadForDeveloper(developerUserId, {
        type: 'INQUIRY_RECEIVED',
        title: `New lead: ${dto.name}`,
        body: `${dto.name} sent an inquiry about ${where}${dto.phone ? ` · ${dto.phone}` : ''}.`,
        resourceId: inquiry.id,
        resourceType: 'Inquiry',
      }, landlordUserId && developerUserId === landlordUserId ? '/account/leads' : ownerAgentUserId && !inquiry.property?.developer ? '/agent/leads' : undefined);
    }

    // Through an agent's link on a development with a lead campaign they joined: an Exchange lead.
    void this.exchange.leadFromInquiry({ id: inquiry.id, propertyId: inquiry.propertyId, agentId: inquiry.agentId, name: inquiry.name, phone: inquiry.phone, email: inquiry.email, message: inquiry.message, userId: inquiry.userId }).catch(() => undefined);
    await this.events.newInquiry(
      inquiry.property?.name ?? inquiry.rentListing?.name ?? 'a listing', dto.name, inquiry.id,
    );
    if (!developerUserId) void this.managedMail.lead({ propertyId, rentListingId: dto.rentListingId }, 'INQUIRY', dto.name);
    // Routed to the agent whose link brought the enquirer — see the booking
    // equivalent for the reasoning; the two must behave identically or the
    // "your agent" promise only half-holds.
    if (agentId) {
      const agent = await this.prisma.agentProfile.findUnique({
        where: { id: agentId },
        select: { userId: true },
      });
      if (agent) {
        await this.events.leadRoutedToAgent(
          agent.userId,
          'inquiry',
          inquiry.property?.name ?? 'a listing',
          dto.name,
          '/agent/inquiries',
        );
      }
    }
    return inquiry;
  }

  // ─── Agent: inquiries introduced through my links ─────────────────────────

  async findForAgent(userId: string, pagination: PaginationDto, status?: InquiryStatus) {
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
        { rentListing: { managingAgentId: agent.id, managerKind: 'AGENT' as const } },
      ],
      ...(status && { status }),
    };
    const [data, total] = await Promise.all([
      this.prisma.inquiry.findMany({
        where,
        skip: pagination.skip,
        take: pagination.limit ?? 20,
        orderBy: { createdAt: 'desc' },
        include: {
          property: { select: { id: true, slug: true, name: true, heroImageUrl: true, listedByAgentId: true } },
          rentListing: { select: { id: true, slug: true, name: true } },
          replies: { select: { id: true } },
        },
      }),
      this.prisma.inquiry.count({ where }),
    ]);
    return { data, meta: paginateMeta(total, pagination.page ?? 1, pagination.limit ?? 20) };
  }

  // ─── Developer: list inquiries for own properties ─────────────────────────

  async findForDeveloper(userId: string, pagination: PaginationDto, status?: InquiryStatus) {
    const developer = await this.prisma.developerProfile.findUnique({ where: { userId } });
    if (!developer) throw new ForbiddenException('Developer profile required');

    const propertyIds = await this.prisma.property
      .findMany({ where: { developerId: developer.id }, select: { id: true } })
      .then((ps) => ps.map((p) => p.id));

    const rentListingIds = await this.prisma.rentListing
      // Rentals an agent or owner runs in their building are not theirs to read.
      .findMany({ where: managedRentalsWhere({ kind: 'DEVELOPER', id: developer.id }), select: { id: true } })
      .then((rs) => rs.map((r) => r.id));

    const where = {
      OR: [
        { propertyId: { in: propertyIds }, rentListingId: null },
        { rentListingId: { in: rentListingIds } },
      ],
      ...(status && { status }),
    };

    const [data, total] = await Promise.all([
      this.prisma.inquiry.findMany({
        where,
        skip: pagination.skip,
        take: pagination.limit ?? 20,
        orderBy: { createdAt: 'desc' },
        include: {
          property: { select: { slug: true, name: true } },
          rentListing: { select: { slug: true, name: true } },
          replies: { orderBy: { createdAt: 'asc' } },
          // Who introduced this lead, when a partnered agent did — the
          // developer should see that on the lead itself, not only in a
          // report.
          agent: { select: { id: true, displayName: true } },
        },
      }),
      this.prisma.inquiry.count({ where }),
    ]);

    return {
      data,
      meta: { total, page: pagination.page ?? 1, limit: pagination.limit ?? 20, totalPages: Math.ceil(total / (pagination.limit ?? 20)) },
    };
  }

  // ─── User: my own inquiries ───────────────────────────────────────────────

  async findMine(user: User, pagination: PaginationDto) {
    await claimByEmail(this.prisma, user, 'inquiry');
    const userId = user.id;
    const [data, total] = await Promise.all([
      this.prisma.inquiry.findMany({
        where: { userId },
        skip: pagination.skip,
        take: pagination.limit ?? 20,
        orderBy: { createdAt: 'desc' },
        include: {
          property: { select: { slug: true, name: true, heroImageUrl: true } },
          rentListing: { select: { slug: true, name: true, heroImageUrl: true } },
          replies: { orderBy: { createdAt: 'asc' } },
        },
      }),
      this.prisma.inquiry.count({ where: { userId } }),
    ]);

    return {
      data,
      meta: { total, page: pagination.page ?? 1, limit: pagination.limit ?? 20, totalPages: Math.ceil(total / (pagination.limit ?? 20)) },
    };
  }

  // ─── Get single inquiry ───────────────────────────────────────────────────

  async findOne(id: string, requesterId: string, requesterRole: UserRole) {
    const inquiry = await this.prisma.inquiry.findUnique({
      where: { id },
      include: {
        property: { omit: PRIVATE_PROPERTY, include: { developer: { omit: PRIVATE_DEVELOPER }, listedByAgent: { omit: PRIVATE_AGENT } } },
        rentListing: { include: { developer: { omit: PRIVATE_DEVELOPER }, managingAgent: { select: { userId: true } } } },
        replies: { orderBy: { createdAt: 'asc' }, include: { sender: { select: { id: true, firstName: true, lastName: true, avatarUrl: true, role: true } } } },
      },
    });
    if (!inquiry) throw new NotFoundException('Inquiry not found');

    const isOwner = inquiry.userId === requesterId;
    const isDeveloperOfProperty = !inquiry.rentListingId && ownerUserId(inquiry.property) === requesterId;
    // A rental's enquiries belong to whoever runs the letting.
    const isDeveloperOfListing = !!inquiry.rentListingId
      && (await rentalManager(this.prisma, inquiry.rentListingId))?.userId === requesterId;
    const isAdmin = requesterRole === UserRole.ADMIN;
    // The attributed agent is a party: the lead was routed to them, and a
    // routed lead they cannot open or answer is not routed at all.
    const isAttributedAgent = inquiry.agentId
      ? !!(await this.prisma.agentProfile.findFirst({
          where: { id: inquiry.agentId, userId: requesterId },
          select: { id: true },
        }))
      : false;

    if (!isOwner && !isDeveloperOfProperty && !isDeveloperOfListing && !isAdmin && !isAttributedAgent) {
      throw new ForbiddenException('Access denied');
    }

    return inquiry;
  }

  // ─── Reply ────────────────────────────────────────────────────────────────

  async reply(id: string, senderId: string, senderRole: UserRole, dto: ReplyInquiryDto) {
    await this.findOne(id, senderId, senderRole);

    const [reply] = await this.prisma.$transaction([
      this.prisma.inquiryReply.create({
        data: { inquiryId: id, senderId, message: dto.message },
        include: { sender: { select: { id: true, firstName: true, lastName: true, role: true } } },
      }),
      this.prisma.inquiry.update({
        where: { id },
        data: { status: InquiryStatus.REPLIED },
      }),
    ]);

    // A reply used to be a database row and an email, and the thread died
    // there — the person who enquired had nowhere to answer. When they have
    // an account, the reply also opens (or reuses) a chat thread so the
    // conversation can continue in one place.
    //
    // Detached and swallowed: the reply is already saved, and a chat failure
    // must not fail the developer's response.
    void this.linkConversation(id, senderId).catch(() => undefined);

    return reply;
  }

  /**
   * Attach this inquiry to a chat thread between the two people.
   *
   * Guest inquiries have no userId, so there is nobody to open a thread with
   * — those stay email-only, which is the correct outcome rather than a
   * limitation to work around.
   */
  private async linkConversation(inquiryId: string, developerUserId: string): Promise<void> {
    const inquiry = await this.prisma.inquiry.findUnique({
      where: { id: inquiryId },
      select: { id: true, userId: true, propertyId: true, rentListingId: true, conversationId: true },
    });
    if (!inquiry || !inquiry.userId || inquiry.conversationId) return;
    if (inquiry.userId === developerUserId) return;

    const existing = await this.prisma.conversation.findFirst({
      where: {
        OR: [
          { initiatorId: inquiry.userId, counterpartyId: developerUserId },
          { initiatorId: developerUserId, counterpartyId: inquiry.userId },
        ],
        ...(inquiry.propertyId ? { propertyId: inquiry.propertyId } : {}),
      },
      select: { id: true },
    });

    const conversationId = existing?.id ?? (
      await this.prisma.conversation.create({
        data: {
          initiatorId: inquiry.userId,
          counterpartyId: developerUserId,
          propertyId: inquiry.propertyId,
          rentListingId: inquiry.rentListingId,
        },
        select: { id: true },
      })
    ).id;

    await this.prisma.inquiry.update({
      where: { id: inquiryId },
      data: { conversationId },
    });
  }

  // ─── Update status ────────────────────────────────────────────────────────

  async updateStatus(id: string, userId: string, userRole: UserRole, status: InquiryStatus) {
    await this.findOne(id, userId, userRole);
    return this.prisma.inquiry.update({ where: { id }, data: { status } });
  }

  // ─── Admin: all inquiries ─────────────────────────────────────────────────

  async findAll(pagination: PaginationDto, status?: InquiryStatus) {
    const where = status ? { status } : {};
    const [data, total] = await Promise.all([
      this.prisma.inquiry.findMany({
        where,
        skip: pagination.skip,
        take: pagination.limit ?? 20,
        orderBy: { createdAt: 'desc' },
        include: {
          property: { select: { slug: true, name: true } },
          rentListing: { select: { slug: true, name: true } },
          _count: { select: { replies: true } },
        },
      }),
      this.prisma.inquiry.count({ where }),
    ]);

    return {
      data,
      meta: { total, page: pagination.page ?? 1, limit: pagination.limit ?? 20, totalPages: Math.ceil(total / (pagination.limit ?? 20)) },
    };
  }
}
