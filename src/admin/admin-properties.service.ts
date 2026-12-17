import { ownerUserId } from '../properties/property-owner.js';
import { BadRequestException, Inject, Injectable, NotFoundException, forwardRef } from '@nestjs/common';
import { ListingPlanService } from '../billing/listing-plan.service.js';
import { PropertyStatus } from '@prisma/client';
import { clearDeleteBlockers } from '../properties/delete-blockers.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { PlatformEventsService } from '../notifications/platform-events.service.js';
import { PaginationDto } from '../common/dto/pagination.dto.js';

import { DomainsService } from '../domains/domains.service.js';
import { rememberDeletedProperty } from '../properties/gone.js';

@Injectable()
export class AdminPropertiesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: PlatformEventsService,
    private readonly domains: DomainsService,
    @Inject(forwardRef(() => ListingPlanService)) private readonly listingPlans: ListingPlanService,
  ) {}

  /**
   * One property as the admin property page shows it: who is behind it, what
   * is in it, what it has (tours, media) and the latest leads and money.
   */
  async detail(slug: string) {
    const property = await this.prisma.property.findUnique({
      where: { slug },
      select: {
        id: true, slug: true, name: true, tagline: true, category: true, status: true, heroImageUrl: true,
        addressLine: true, neighborhood: true, city: true, county: true, latitude: true, longitude: true,
        priceFrom: true, priceTo: true, currency: true, completionDate: true, isFeatured: true,
        hasCinematicTour: true, has3DTour: true, hasVRTour: true, templateKey: true,
        customDomain: true, subdomain: true, domainStatus: true, whiteLabel: true,
        listingPlan: true, listingPlanOverride: true, listingPaidThrough: true, listingGraceEndsAt: true,
        reviewNotes: true, reviewedAt: true, createdAt: true, updatedAt: true,
        developerName: true, marketingAuthorityConfirmed: true, mandateDocUrl: true,
        developer: { select: { id: true, companyName: true, logoUrl: true, kybStatus: true, user: { select: { id: true, email: true, firstName: true, lastName: true, phone: true } } } },
        listedByAgent: { select: { id: true, displayName: true, kind: true, kybStatus: true, userId: true, photoUrl: true, logoUrl: true } },
        managed: { select: { id: true, status: true, ownerName: true, email: true, phone: true, openCount: true, transferredAt: true } },
        unitTypes: {
          orderBy: { order: 'asc' },
          select: { id: true, name: true, bedrooms: true, sqm: true, priceFrom: true, priceTo: true, availableCount: true, reservedCount: true, soldCount: true, _count: { select: { units: true } } },
        },
        _count: {
          select: {
            units: true, media: true, inquiries: true, bookings: true, savedBy: true, reels: true, rentListings: true,
            documents: true, constructionUpdates: true, cinematicScenes: true, tourSections3D: true, tourScenesVR: true,
            digitalTwins: true, floorPlans: true, invoices: true,
          },
        },
      },
    });
    if (!property) throw new NotFoundException('Property not found');

    const take = 8;
    const since = new Date(Date.now() - 30 * 86_400_000);
    const who = { select: { id: true, firstName: true, lastName: true, email: true } };
    const [unitStatus, inquiries, bookings, reservations, invoices, audit, visits30, visitors30] = await Promise.all([
      this.prisma.unit.groupBy({ by: ['status'], where: { propertyId: property.id }, _count: { _all: true } }),
      this.prisma.inquiry.findMany({
        where: { propertyId: property.id }, take, orderBy: { createdAt: 'desc' },
        select: { id: true, name: true, email: true, message: true, status: true, createdAt: true, userId: true },
      }),
      this.prisma.booking.findMany({
        where: { propertyId: property.id }, take, orderBy: { createdAt: 'desc' },
        select: { id: true, name: true, date: true, time: true, type: true, status: true, createdAt: true, userId: true },
      }),
      this.prisma.reservation.findMany({
        where: { unit: { propertyId: property.id } }, take, orderBy: { createdAt: 'desc' },
        select: { id: true, stage: true, createdAt: true, unit: { select: { name: true } }, user: who },
      }),
      this.prisma.invoice.findMany({
        where: { propertyId: property.id }, take, orderBy: { createdAt: 'desc' },
        select: { id: true, number: true, kind: true, status: true, total: true, currency: true, createdAt: true },
      }),
      this.prisma.auditLog.findMany({
        where: { targetId: { in: [property.id, property.slug] } }, take: 12, orderBy: { createdAt: 'desc' },
        select: { id: true, action: true, summary: true, createdAt: true, actor: { select: { firstName: true, lastName: true } } },
      }),
      this.prisma.siteVisit.count({ where: { propertyId: property.id, createdAt: { gte: since } } }),
      this.prisma.siteVisit.findMany({ where: { propertyId: property.id, createdAt: { gte: since } }, distinct: ['visitorId'], select: { visitorId: true } }).then((r) => r.length),
    ]);

    return {
      ...property,
      units: Object.fromEntries(unitStatus.map((u) => [u.status, u._count._all])),
      recent: { inquiries, bookings, reservations, invoices, audit },
      traffic: { visits30, visitors30 },
    };
  }

  async list(
    pagination: PaginationDto,
    filters: { status?: PropertyStatus; developerId?: string; q?: string } = {},
  ) {
    const where = {
      ...(filters.status && { status: filters.status }),
      ...(filters.developerId && { developerId: filters.developerId }),
      ...(filters.q && {
        OR: [
          { name: { contains: filters.q, mode: 'insensitive' as const } },
          { city: { contains: filters.q, mode: 'insensitive' as const } },
          { neighborhood: { contains: filters.q, mode: 'insensitive' as const } },
        ],
      }),
    };

    const [data, total] = await Promise.all([
      this.prisma.property.findMany({
        where,
        skip: pagination.skip,
        take: pagination.limit ?? 20,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          slug: true,
          name: true,
          status: true,
          city: true,
          neighborhood: true,
          heroImageUrl: true,
          isFeatured: true,
          customDomain: true,
          whiteLabel: true,
          priceFrom: true,
          currency: true,
          latitude: true,
          longitude: true,
          reviewNotes: true,
          reviewedAt: true,
          createdAt: true,
          developer: { select: { id: true, companyName: true } },
          // Agent listings: who listed it, the developer they named, and the
          // authority they confirmed — what a reviewer needs to approve it.
          listedByAgent: { select: { id: true, displayName: true, kind: true, kybStatus: true } },
          developerName: true,
          managed: { select: { id: true, status: true } },
          marketingAuthorityConfirmed: true,
          mandateDocUrl: true,
          listingPlanOverride: true,
          listingPlan: true,
          listingPendingPlan: true,
          listingPendingPlanAt: true,
          listingInvoiceId: true,
          _count: { select: { units: true, media: true, inquiries: true } },
        },
      }),
      this.prisma.property.count({ where }),
    ]);

    return {
      data,
      meta: {
        total,
        page: pagination.page ?? 1,
        limit: pagination.limit ?? 20,
        totalPages: Math.ceil(total / (pagination.limit ?? 20)),
      },
    };
  }

  /**
   * Approve or reject a submitted listing. Approving publishes it; rejecting
   * returns it to draft with a note the developer can act on.
   */
  async review(
    slug: string,
    decision: 'APPROVE' | 'REJECT',
    reviewerId: string,
    notes?: string,
  ) {
    const before = await this.prisma.property.findUnique({
      where: { slug },
      include: { developer: { select: { userId: true } }, listedByAgent: { select: { userId: true } } },
    });
    if (!before) throw new NotFoundException('Property not found');
    // No owner: e-resi runs it. Publishing there also emails the developer.
    if (!ownerUserId(before)) {
      throw new BadRequestException('e-resi runs this listing. Publish it from Listings.');
    }

    let after = await this.prisma.property.update({
      where: { slug },
      data: {
        // Approval no longer publishes directly: the listing fee decides (see below).
        ...(decision === 'REJECT' && { status: PropertyStatus.DRAFT }),
        reviewNotes: notes ?? null,
        reviewedById: reviewerId,
        reviewedAt: new Date(),
      },
    });
    if (decision === 'APPROVE') {
      // Pay before going live: free → live now; otherwise awaiting payment
      // with an invoice, going live the moment it's paid.
      await this.listingPlans.onApproved(after.id);
      after = (await this.prisma.property.findUnique({ where: { id: after.id } }))!;
    }

    // The developer is waiting on this decision — tell them either way, and
    // carry the reason when it is a rejection.
    const owner = ownerUserId(before)!;
    if (decision === 'APPROVE') {
      await this.events.propertyApproved(owner, { id: after.id, name: after.name, slug: after.slug });
    } else {
      await this.events.propertyRejected(owner, { id: after.id, name: after.name, slug: after.slug }, notes);
    }

    return { before, after };
  }

  async setStatus(slug: string, status: PropertyStatus) {
    const before = await this.prisma.property.findUnique({ where: { slug } });
    if (!before) throw new NotFoundException('Property not found');
    const after = await this.prisma.property.update({ where: { slug }, data: { status } });
    return { before, after };
  }

  async setFeatured(slug: string, isFeatured: boolean) {
    const before = await this.prisma.property.findUnique({ where: { slug } });
    if (!before) throw new NotFoundException('Property not found');
    const after = await this.prisma.property.update({ where: { slug }, data: { isFeatured } });
    return { before, after };
  }

  /**
   * Permanently delete a property.
   *
   * Media, units, tours and floor plans cascade with it. Bookings, enquiries,
   * rent listings, reservations and analytics deliberately do not — they record
   * what real people did — so for a published listing they are reported as
   * blockers rather than quietly removed.
   *
   * A draft is the exception: it was never visible to a buyer, so those rows
   * are its developer's own test data, and no screen anywhere can clear them.
   * See clearDeleteBlockers.
   *
   * Archiving via setStatus is the reversible option; this is not.
   */
  async remove(slug: string) {
    const property = await this.prisma.property.findUnique({
      where: { slug },
      include: {
        _count: { select: { rentListings: true, bookings: true, inquiries: true } },
      },
    });
    if (!property) throw new NotFoundException('Property not found');

    // A draft was never published, so anything attached to it came from the
    // developer's own testing rather than from a buyer. Refusing to delete it
    // stranded those listings permanently: nothing in any UI can clear a
    // booking or an inquiry, so the only exit was a manual database edit.
    //
    // A live listing is a different matter — a real buyer's booking is a
    // record we must not silently destroy, so the guard stands there.
    const isDraft = property.status === PropertyStatus.DRAFT;

    if (!isDraft) {
      const blockers = [
        ['rent listing', property._count.rentListings],
        ['booking', property._count.bookings],
        ['inquiry', property._count.inquiries],
      ].filter(([, n]) => (n as number) > 0)
        .map(([label, n]) => `${n} ${label}${(n as number) === 1 ? '' : 's'}`);

      if (blockers.length) {
        throw new BadRequestException(
          `${property.name} still has ${blockers.join(', ')}. `
          + 'Remove those first, or archive the property instead of deleting it.',
        );
      }
    }

    // Release the domain on Cloudflare too, or it would keep pointing at us.
    await this.domains.disconnect(property);

    await this.prisma.$transaction(async (tx) => {
      if (isDraft) await clearDeleteBlockers(tx, property.id);
      await rememberDeletedProperty(tx as never, slug);
      await tx.property.delete({ where: { slug } });
    });

    return property;
  }

  /** Move a listing to another developer — used when an account is closed. */
  async reassign(slug: string, developerId: string) {
    const before = await this.prisma.property.findUnique({
      where: { slug },
      include: { developer: { select: { companyName: true } } },
    });
    if (!before) throw new NotFoundException('Property not found');

    const target = await this.prisma.developerProfile.findUnique({ where: { id: developerId } });
    if (!target) throw new NotFoundException('Target developer not found');
    // Handing over also moves its rentals and chats and starts its fee.
    if (!before.developerId && !before.listedByAgentId) {
      throw new BadRequestException('e-resi runs this listing. Transfer it from Listings.');
    }

    const after = await this.prisma.property.update({
      where: { slug },
      // One owner only: moving to a developer ends any agent ownership.
      data: { developerId, listedByAgentId: null },
      include: { developer: { select: { companyName: true } } },
    });
    return { before, after };
  }
}
