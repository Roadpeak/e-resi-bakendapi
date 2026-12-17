import { byDeveloper, companyKey } from '../users/public-developers.js';
import { publicType } from '../units/unit-type-counts.js';
import { canManageProperty, ownerName, PRIVATE_DEVELOPER, PRIVATE_AGENT, PRIVATE_PROPERTY } from './property-owner.js';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PropertyStatus, UserRole, type Prisma } from '@prisma/client';
import { creditedAgent } from '../agents/agent-scope.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  MANAGED_BY_ERESI, PUBLIC_MANAGED_SELECT, managedAsDeveloper, managedCreate,
} from '../managed-listings/managed-contact.js';
import { clearDeleteBlockers } from './delete-blockers.js';
import {
  isReservedDomain, normaliseDomain, normaliseSubdomain, subdomainOf, subdomainProblem,
} from './custom-domain.js';
import { orderByDistance, parseNear } from './near.util.js';
import { orderByPrice, priceRange } from './price.util.js';
import { ExchangeRateService } from '../admin/exchange-rate.service.js';
import { ProductionOrdersService } from '../production-tiers/production-orders.service.js';
import { PlatformEventsService } from '../notifications/platform-events.service.js';
import { DomainsService } from '../domains/domains.service.js';
import { DomainBillingService } from '../billing/domain-billing.service.js';
import type { CreatePropertyDto } from './dto/create-property.dto.js';
import type { QueryPropertiesDto } from './dto/query-properties.dto.js';
import type { UpdateBrandingDto } from './dto/update-branding.dto.js';
import type { UpdatePropertyDto } from './dto/update-property.dto.js';

function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 80);
}

async function uniqueSlug(prisma: PrismaService, base: string): Promise<string> {
  let slug = base;
  let counter = 1;
  while (await prisma.property.findUnique({ where: { slug } })) {
    slug = `${base}-${counter++}`;
  }
  return slug;
}

/**
 * Drop blank fields and sections that end up empty.
 *
 * A blank string and an absent key mean the same thing to the renderer — the
 * template's own wording — so storing blanks would only bloat the row and make
 * "has this been customised?" harder to answer.
 */
function pruneSectionCopy(input: Record<string, object>) {
  const out: Record<string, Record<string, string>> = {};
  for (const [sectionId, fields] of Object.entries(input ?? {})) {
    const kept: Record<string, string> = {};
    for (const [key, value] of Object.entries((fields ?? {}) as Record<string, unknown>)) {
      if (typeof value === 'string' && value.trim()) kept[key] = value.trim();
    }
    if (Object.keys(kept).length) out[sectionId] = kept;
  }
  return out;
}

/**
 * The frontend's fallback presentation. Must match DEFAULT_PRICE_DISPLAY in
 * web/apps/web/lib/units/unit-types.ts.
 */
const DEFAULT_PRICE_DISPLAY = 'from';

/**
 * Store only the choices that differ from the default.
 *
 * A developer who leaves every type alone should persist nothing, so "has this
 * been customised?" stays answerable and the stored default never diverges
 * from the rendered one.
 */
function pruneUnitPriceDisplay(input: Record<string, string>) {
  const out: Record<string, string> = {};
  for (const [typeKey, mode] of Object.entries(input ?? {})) {
    if (typeof mode === 'string' && mode && mode !== DEFAULT_PRICE_DISPLAY) {
      out[typeKey] = mode;
    }
  }
  return out;
}

/**
 * "Active" only means published: one with its handover still ahead is selling
 * off-plan, so asking for off-plan finds those too.
 */
function listedAs(status?: PropertyStatus): Prisma.PropertyWhereInput {
  if (status === PropertyStatus.OFF_PLAN) {
    return { OR: [{ status: PropertyStatus.OFF_PLAN }, { status: PropertyStatus.ACTIVE, completionDate: { gt: new Date() } }] };
  }
  if (status === PropertyStatus.ACTIVE || status === PropertyStatus.SOLD_OUT) return { status };
  return { status: { in: [PropertyStatus.ACTIVE, PropertyStatus.OFF_PLAN] } };
}

/** Finished: the handover date has passed, or the owner said so and gave no date. */
function readyToMoveIn(): Prisma.PropertyWhereInput {
  return {
    status: PropertyStatus.ACTIVE,
    OR: [
      { completionDate: { lte: new Date() } },
      { completionDate: null, submissionData: { path: ['development', 'status'], equals: 'Completed' } },
    ],
  };
}

import { rememberDeletedProperty } from './gone.js';

@Injectable()
export class PropertiesService {
  private readonly logger = new Logger(PropertiesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly productionOrders: ProductionOrdersService,
    private readonly events: PlatformEventsService,
    private readonly domains: DomainsService,
    private readonly domainBilling: DomainBillingService,
    private readonly fx: ExchangeRateService,
  ) {}

  /**
   * Turn selected production services into order rows. Never allowed to fail
   * the write that triggered it — an unsynced order is an ops problem, losing
   * the developer's submission is not.
   */
  private async syncOrders(propertyId: string): Promise<void> {
    try {
      await this.productionOrders.syncFromSubmission(propertyId);
    } catch (err) {
      this.logger.error(
        `Could not sync production orders for ${propertyId}: ${(err as Error).message}`,
      );
    }
  }

  // ─── Create ───────────────────────────────────────────────────────────────

  /**
   * Create a development. A developer creates it as owner; an agent can now
   * list one themselves (the developer need not be on e-resi) — they give
   * the developer's name and confirm they may market it. Either way it
   * starts as a draft awaiting review.
   */
  async create(userId: string, dto: CreatePropertyDto, role?: UserRole | string) {
    const owner = await this.resolveListingOwner(userId, role);
    // An admin lists for someone else: e-resi runs it until it is handed over.
    const managed = owner.kind === 'ERESI' ? managedCreate(dto.managedContact, userId) : null;
    if (owner.kind === 'AGENT') {
      if (!dto.developerName?.trim()) throw new BadRequestException("Enter the developer's name");
      if (dto.marketingAuthorityConfirmed !== true) {
        throw new BadRequestException('Confirm you are authorised to market this development');
      }
    }

    const slug = await uniqueSlug(this.prisma, slugify(dto.name));
    // Every development gets a working <slug>.e-resi.com address from the
    // start, unless the slug is not a usable label or is already claimed.
    const subdomain = !subdomainProblem(slug)
      && !(await this.prisma.property.findUnique({ where: { subdomain: slug }, select: { id: true } }))
      ? slug : null;

    const created = await this.prisma.property.create({
      data: {
        slug,
        subdomain,
        name: dto.name,
        tagline: dto.tagline,
        description: dto.description,
        category: dto.category,
        ...(managed
          ? { developerName: managed.ownerName, managed: { create: managed } }
          : owner.kind === 'DEVELOPER'
          ? { developerId: owner.id }
          : {
              listedByAgentId: owner.id,
              developerName: dto.developerName!.trim(),
              marketingAuthorityConfirmed: true,
              mandateDocUrl: dto.mandateDocUrl?.trim() || null,
            }),
        neighborhood: dto.neighborhood,
        city: dto.city ?? 'Nairobi',
        county: dto.county,
        latitude: dto.latitude,
        longitude: dto.longitude,
        heroImageUrl: dto.heroImageUrl,
        heroVideoUrl: dto.heroVideoUrl,
        priceFrom: dto.priceFrom,
        priceTo: dto.priceTo,
        ...(dto.currency && { currency: dto.currency.toUpperCase() }),
        tags: dto.tags ?? [],
        // On-site facilities. Nearby landmarks are Amenity rows, not these.
        features: dto.features ?? [],
        completionDate: dto.completionDate ? new Date(dto.completionDate) : undefined,
        submissionData: dto.submissionData as object | undefined,
      },
      ...(managed && { include: { managed: { select: { id: true } } } }),
    });
    // The team's own draft: nobody to bill for services, nothing to review.
    if (managed) return created;

    await this.syncOrders(created.id);

    // Admin notifications email every active admin, and a send is only as
    // fast as the mail provider. Awaiting that fan-out made creating a
    // development hang past the gateway timeout whenever mail was slow — the
    // developer saw a 504 for a property that had in fact been created, and
    // retried, producing duplicates.
    //
    // The property is saved by this point, so notifying is follow-up work: it
    // runs detached and its failure is logged rather than returned.
    void this.notifyAdminsOfSubmission(created.id, created.name, owner.kind === 'AGENT' ? `${owner.name} (agent listing)` : owner.name);
    // Same reasoning for the developer's own receipt: detached, never throws
    // (toUser swallows its failures), so slow mail can't fail the create.
    void this.events.propertyInReview(userId, { id: created.id, name: created.name, slug: created.slug });

    return created;
  }

  /** Fire-and-forget admin alerts for a new submission. Never throws. */
  private async notifyAdminsOfSubmission(
    propertyId: string,
    propertyName: string,
    companyName: string,
  ): Promise<void> {
    try {
      // A new development lands in the review queue. Admins had no signal for
      // this before — the queue was poll-only.
      await this.events.propertySubmitted(propertyName, companyName, propertyId);

      // Any services picked with it are work someone has to schedule.
      const orders = await this.prisma.productionOrder.findMany({
        where: { propertyId, status: 'ORDERED' },
        select: { label: true, amount: true, currency: true },
      });
      await this.events.productionOrdered(propertyName, companyName, orders);
    } catch (err) {
      this.logger.error(
        `Could not notify admins about ${propertyName}: ${(err as Error).message}`,
      );
    }
  }

  // ─── Public list ──────────────────────────────────────────────────────────

  async findAll(query: QueryPropertiesDto) {
    // The marketplace sends `search`; `q` is the documented name.
    const term = query.q ?? query.search;
    const priceMin = query.priceMin ? Number(query.priceMin) : undefined;
    const priceMax = query.priceMax ? Number(query.priceMax) : undefined;
    const bedrooms = query.bedrooms ? Number(query.bedrooms) : undefined;

    const byPrice = query.sortBy === 'price_asc' ? 'asc' : query.sortBy === 'price_desc' ? 'desc' : null;
    const ranged = priceMin !== undefined || priceMax !== undefined;
    const rates = byPrice || ranged ? await this.fx.shillingRates() : null;

    const where: Prisma.PropertyWhereInput = {
      ...(query.category && { category: query.category }),
      ...(query.city && { city: { contains: query.city, mode: 'insensitive' } }),
      ...(query.neighborhood && { neighborhood: { contains: query.neighborhood, mode: 'insensitive' } }),
      ...(query.has3DTour === 'true' && { has3DTour: true }),
      ...(query.hasVRTour === 'true' && { hasVRTour: true }),
      AND: [
        // Public browse: only listed statuses, whatever the caller asks for.
        query.ready === 'true' ? readyToMoveIn() : listedAs(query.status),
        ...(query.developer ? [await byDeveloper(this.prisma, query.developer)] : []),
        // priceFrom is the advertised entry price, so range filters compare against it
        ...(ranged && rates ? [priceRange(priceMin, priceMax, rates)] : []),
        // Match on the homes actually offered. Many developments list home
        // types without entering every unit, so either counts.
        ...(bedrooms !== undefined ? [{
          OR: [{ units: { some: { bedrooms: { gte: bedrooms } } } }, { unitTypes: { some: { bedrooms: { gte: bedrooms } } } }],
        }] : []),
      ],
      ...(term && {
        OR: [
          { name: { contains: term, mode: 'insensitive' } },
          { tagline: { contains: term, mode: 'insensitive' } },
          { description: { contains: term, mode: 'insensitive' } },
          { city: { contains: term, mode: 'insensitive' } },
          { neighborhood: { contains: term, mode: 'insensitive' } },
        ],
      }),
    };

    const orderBy =
      query.sortBy === 'newest'
        ? [{ createdAt: 'desc' as const }]
        : [{ isFeatured: 'desc' as const }, { createdAt: 'desc' as const }];

    const include = {
      developer: { select: { id: true, companyName: true, logoUrl: true, kybStatus: true, badgeRemovedAt: true } },
      listedByAgent: { select: { id: true, kind: true, displayName: true, logoUrl: true, photoUrl: true, kybStatus: true, badgeRemovedAt: true } },
      managed: { select: PUBLIC_MANAGED_SELECT },
      // What sizes there are: the home types, or else one of each size among the units.
      unitTypes: { select: { bedrooms: true, bathrooms: true, sqm: true } },
      units: { distinct: ['bedrooms'], select: { bedrooms: true, bathrooms: true, sqm: true } },
      // Open rent listings tell a card whether to say Renting as well as (or instead of) Selling.
      _count: {
        select: {
          units: true,
          rentListings: { where: { status: { in: ['AVAILABLE', 'PARTIALLY_AVAILABLE'] } } },
        },
      },
      // Card gallery strips only need a few thumbnails, not the full asset shape.
      media: {
        orderBy: { order: 'asc' },
        take: 8,
        select: { url: true, title: true },
      },
    } satisfies Prisma.PropertyInclude;

    // Nearest first, unless the visitor picked an order of their own. Every
    // match is measured, not just this page, or page 1 would not be the nearest.
    const at = !query.sortBy || query.sortBy === 'featured' ? parseNear(query.near, query.nearApprox) : null;
    const near = at && orderByDistance(
      await this.prisma.property.findMany({
        where, orderBy, select: { id: true, latitude: true, longitude: true, neighborhood: true, isFeatured: true },
      }),
      at,
    );
    // Orders the database cannot work out: by distance, or by price across currencies.
    const ids = near ? near.order.map((o) => o.id)
      : byPrice && rates ? orderByPrice(
        await this.prisma.property.findMany({ where, orderBy, select: { id: true, priceFrom: true, currency: true } }), byPrice, rates,
      ) : null;
    // Working papers: large, and not for the public.
    const omit = PRIVATE_PROPERTY;
    const pageOf = ids?.slice(query.skip, query.skip + (query.limit ?? 20));
    const place = new Map(near?.order.map((o) => [o.id, o]));

    const [data, total] = await Promise.all([
      pageOf
        ? this.prisma.property.findMany({ where: { id: { in: pageOf } }, include, omit })
          .then((rows) => rows.sort((x, y) => pageOf.indexOf(x.id) - pageOf.indexOf(y.id)))
        : this.prisma.property.findMany({ where, skip: query.skip, take: query.limit, orderBy, include, omit }),
      ids ? ids.length : this.prisma.property.count({ where }),
    ]);

    return {
      data: data.map(({ managed, unitTypes, units, ...p }) => ({
        ...p,
        homes: unitTypes.length ? unitTypes : units,
        developer: p.developer ?? (managed && !p.listedByAgentId
          ? { id: companyKey(managed.ownerName), companyName: managed.ownerName, logoUrl: managed.logoUrl } : null),
        // A rough position says which ring a listing is in, never how far away it is.
        ...(near && at?.exact && { distanceKm: place.get(p.id)?.km ?? null }),
        ...(near && !at?.exact && { distanceRing: Number.isFinite(place.get(p.id)?.ring) ? place.get(p.id)?.ring : null }),
      })),
      meta: {
        near: near ? { exact: Boolean(at?.exact), area: near.area } : null,
        total,
        page: query.page ?? 1,
        limit: query.limit ?? 20,
        totalPages: Math.ceil(total / (query.limit ?? 20)),
      },
    };
  }

  /** Whether this agent handles this property, for the "your agent" bar. */
  async handledBy(slug: string, agentId: string) {
    const property = await this.prisma.property.findUnique({ where: { slug }, select: { id: true } });
    return { handles: Boolean(property && await creditedAgent(this.prisma, agentId, { propertyId: property.id })) };
  }

  // ─── Get by slug (public) ─────────────────────────────────────────────────

  /**
   * A development's page. Whoever manages it also gets its working papers,
   * and `canManage` tells the portals whose it is.
   */
  async findBySlug(slug: string, viewer?: { id: string; role: UserRole } | null) {
    const found = await this.prisma.property.findUnique({
      where: { slug },
      include: {
        developer: { omit: PRIVATE_DEVELOPER },
        managed: { select: PUBLIC_MANAGED_SELECT },
        // Public details only: the listing agent's private fields stay private.
        listedByAgent: {
          select: {
            id: true, kind: true, displayName: true, logoUrl: true, photoUrl: true,
            phone: true, whatsapp: true, email: true, kybStatus: true, userId: true, badgeRemovedAt: true,
          },
        },
        units: { orderBy: { price: 'asc' } },
        unitTypes: {
          orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
          include: {
            units: { select: { status: true } },
            media: { orderBy: { order: 'asc' }, take: 6, select: { id: true, url: true, type: true, title: true, thumbnailUrl: true } },
          },
        },
        floorPlans: true,
        amenities: true,
        media: { orderBy: { order: 'asc' } },
        cinematicScenes: { orderBy: { order: 'asc' } },
        tourSections3D: { include: { scenes: true }, orderBy: { order: 'asc' } },
        tourScenesVR: { orderBy: { order: 'asc' } },
        constructionUpdates: { orderBy: { date: 'desc' }, take: 5 },
        rentListings: { where: { status: { notIn: ['ARCHIVED', 'PENDING_PAYMENT'] } } },
        _count: { select: { savedBy: true, inquiries: true } },
      },
    });
    if (!found || found.status === PropertyStatus.ARCHIVED) {
      throw new NotFoundException('Property not found');
    }
    const { managed, ...all } = found;
    const canManage = Boolean(viewer && canManageProperty(found, viewer.id, viewer.role));
    const { submissionData, mandateDocUrl, reviewNotes, reviewedById, listedByAgent: lister, ...open } = all;
    const listedByAgent = lister && (({ userId: _account, ...shown }) => shown)(lister);
    const property = { ...open, listedByAgent, canManage, ...(canManage && { submissionData, mandateDocUrl, reviewNotes, reviewedById }) };
    // Hand-kept counts stay private; buyers see what is left of each type.
    (property as unknown as { unitTypes: unknown[] }).unitTypes = property.unitTypes.map(
      ({ units, ...t }) => publicType({ ...t, units }),
    );
    // Run by e-resi: the developer whose details the team entered.
    if (!property.developer && !property.listedByAgent && managed) {
      return { ...property, developer: managedAsDeveloper(managed) };
    }
    // Agent-owned: present the developer the agent named, so every template
    // keeps its "developed by" line; the agent rides along as listedByAgent
    // for the "marketed by" attribution.
    if (!property.developer && property.listedByAgent) {
      return {
        ...property,
        developer: {
          id: null, userId: null, companyName: property.developerName ?? 'Independent developer',
          logoUrl: null, description: null, establishedYear: null, completedProjects: 0, website: null,
        },
      };
    }
    return property;
  }

  /** Who is listing: the developer (or their staff) or an agent listing in their own right. */
  private async resolveListingOwner(userId: string, role?: UserRole | string):
    Promise<{ kind: 'DEVELOPER' | 'AGENT' | 'ERESI'; id: string; name: string }> {
    if (role === UserRole.ADMIN) return { kind: 'ERESI', id: userId, name: 'e-resi' };
    if (role === UserRole.AGENT || role === 'AGENT') {
      const agent = await this.prisma.agentProfile.findUnique({ where: { userId }, select: { id: true, displayName: true } });
      if (!agent) throw new ForbiddenException('Agent profile required');
      return { kind: 'AGENT', id: agent.id, name: agent.displayName };
    }
    const developer = await this.prisma.developerProfile.findUnique({ where: { userId }, select: { id: true, companyName: true } });
    if (!developer) throw new ForbiddenException('Developer profile required');
    return { kind: 'DEVELOPER', id: developer.id, name: developer.companyName };
  }

  // ─── Developer: my properties ─────────────────────────────────────────────

  async findMyProperties(userId: string, query: QueryPropertiesDto, role?: UserRole | string) {
    const owner = await this.resolveListingOwner(userId, role);

    const where: Record<string, unknown> = {
      ...(owner.kind === 'ERESI' ? MANAGED_BY_ERESI
        : owner.kind === 'DEVELOPER' ? { developerId: owner.id } : { listedByAgentId: owner.id }),
      ...(query.status && { status: query.status }),
      ...(query.category && { category: query.category }),
      ...(query.q && {
        OR: [
          { name: { contains: query.q, mode: 'insensitive' } },
          { tagline: { contains: query.q, mode: 'insensitive' } },
        ],
      }),
    };

    const [rows, total] = await Promise.all([
      this.prisma.property.findMany({
        where,
        skip: query.skip,
        take: query.limit,
        orderBy: { createdAt: 'desc' },
        include: {
          _count: { select: { units: true, inquiries: true } },
          units: { select: { status: true, unitTypeId: true } },
          unitTypes: { select: { id: true, availableCount: true, reservedCount: true, soldCount: true } },
        },
      }),
      this.prisma.property.count({ where }),
    ]);

    return {
      // Homes left and in all. A type with homes linked to it is counted from
      // those; a hand-counted one adds its own numbers.
      data: rows.map(({ units, unitTypes, ...p }) => {
        const linked = new Set(units.map((u) => u.unitTypeId));
        const byHand = unitTypes.filter((t) => !linked.has(t.id));
        return {
          ...p,
          availableUnits: units.filter((u) => u.status === 'AVAILABLE').length + byHand.reduce((n, t) => n + t.availableCount, 0),
          totalUnits: units.length + byHand.reduce((n, t) => n + t.availableCount + t.reservedCount + t.soldCount, 0),
        };
      }),
      meta: {
        total,
        page: query.page ?? 1,
        limit: query.limit ?? 20,
        totalPages: Math.ceil(total / (query.limit ?? 20)),
      },
    };
  }

  // ─── Update ───────────────────────────────────────────────────────────────

  /**
   * Update the mini-site branding for one development.
   *
   * Kept apart from update() because these are presentation settings, edited
   * from the customise screen rather than the listing form. White-label and
   * White-label is a commercial tier, so it is admin-gated here — a developer
   * toggling it themselves would remove our attribution without ever paying
   * for it. A custom domain a developer can set: it does nothing until e-resi
   * connects it in Cloudflare, and admins are told when one is added.
   */
  /**
   * Which development a custom domain serves. Used by the web proxy on every
   * request to an unfamiliar host, so it returns the slug only, and only for
   * a development buyers can see — a draft must not go live by being given
   * a domain.
   */
  async resolveDomain(host: string) {
    const domain = normaliseDomain(host);
    const label = subdomainOf(domain);
    const property = await this.prisma.property.findFirst({
      where: {
        // Only what has been paid for (or granted) routes.
        ...(label
          ? { subdomain: label, subdomainActivatedAt: { not: null } }
          : { customDomain: domain, NOT: { domainStatus: { in: ['AWAITING_PAYMENT', 'SUSPENDED'] } } }),
        status: { in: [PropertyStatus.ACTIVE, PropertyStatus.OFF_PLAN, PropertyStatus.SOLD_OUT] },
      },
      select: { slug: true },
    });
    if (!property) throw new NotFoundException('No development uses that domain');
    return { slug: property.slug, domain };
  }

  async updateBranding(
    slug: string,
    userId: string,
    userRole: UserRole,
    dto: UpdateBrandingDto,
  ) {
    const property = await this.prisma.property.findUnique({
      where: { slug },
      include: { developer: { omit: PRIVATE_DEVELOPER }, listedByAgent: { omit: PRIVATE_AGENT } },
    });
    if (!property) throw new NotFoundException('Property not found');

    if (!canManageProperty(property, userId, userRole)) {
      throw new ForbiddenException('You do not own this property');
    }

    const isAdmin = userRole === UserRole.ADMIN;
    if (!isAdmin && dto.whiteLabel !== undefined) {
      throw new ForbiddenException('White-label is enabled by e-resi on your plan');
    }

    if (dto.subdomain) {
      dto.subdomain = normaliseSubdomain(dto.subdomain);
      const problem = subdomainProblem(dto.subdomain);
      if (problem) throw new BadRequestException(problem);
      const taken = await this.prisma.property.findFirst({
        where: { subdomain: dto.subdomain, NOT: { slug } },
        select: { id: true },
      });
      const agentTaken = await this.prisma.agentProfile.findFirst({ where: { siteHandle: dto.subdomain }, select: { id: true } });
      if (taken || agentTaken) throw new BadRequestException(`${dto.subdomain}.e-resi.com is already taken`);
    }

    if (dto.customDomain) {
      dto.customDomain = normaliseDomain(dto.customDomain);
      if (isReservedDomain(dto.customDomain)) {
        throw new BadRequestException('That domain belongs to e-resi');
      }
      // Domains route requests, so a duplicate would make resolution ambiguous.
      const clash = await this.prisma.property.findFirst({
        where: { customDomain: dto.customDomain, NOT: { slug } },
        select: { slug: true },
      });
      const agentClash = await this.prisma.agentProfile.findFirst({ where: { siteCustomDomain: dto.customDomain }, select: { id: true } });
      if (clash || agentClash) throw new BadRequestException('That domain is already in use');
    }

    const updated = await this.prisma.property.update({
      where: { slug },
      data: {
        ...(dto.brandColor !== undefined && { brandColor: dto.brandColor }),
        ...(dto.brandFont !== undefined && { brandFont: dto.brandFont }),
        ...(dto.templateKey !== undefined && { templateKey: dto.templateKey }),
        ...(dto.heroStyle !== undefined && { heroStyle: dto.heroStyle }),
        ...(dto.sectionOrder !== undefined && { sectionOrder: dto.sectionOrder }),
        ...(dto.hiddenSections !== undefined && { hiddenSections: dto.hiddenSections }),
        // Stored as given, minus empty entries: a developer who clears every
        // field for a section should leave no key behind, or the JSON grows
        // with dead sections nobody can see or remove.
        ...(dto.sectionCopy !== undefined && {
          sectionCopy: pruneSectionCopy(dto.sectionCopy),
        }),
        // Entries matching the default are dropped rather than stored: it is
        // the frontend's fallback anyway, and keeping them would freeze this
        // property against any future change to that default.
        ...(dto.unitPriceDisplay !== undefined && {
          unitPriceDisplay: pruneUnitPriceDisplay(dto.unitPriceDisplay),
        }),
        ...(dto.ctaLabel !== undefined && { ctaLabel: dto.ctaLabel }),
        ...(dto.seoPrimaryDomain !== undefined && { seoPrimaryDomain: dto.seoPrimaryDomain }),
        ...(dto.navbarStyle !== undefined && { navbarStyle: dto.navbarStyle }),
        ...(dto.navbarTheme !== undefined && { navbarTheme: dto.navbarTheme }),
        ...(dto.heroOverlay !== undefined && { heroOverlay: dto.heroOverlay as boolean }),
        ...(dto.customDomain !== undefined && { customDomain: dto.customDomain || null }),
        ...(dto.subdomain !== undefined && { subdomain: dto.subdomain || null }),
        ...(dto.whiteLabel !== undefined && { whiteLabel: dto.whiteLabel as boolean }),
      },
    });

    const domainChanged = dto.customDomain !== undefined
      && (dto.customDomain || null) !== property.customDomain;
    if (domainChanged) {
      // Old domain first: Cloudflare must not keep routing a domain the
      // developer has replaced or removed.
      await this.domains.detach(property.id);
      if (!dto.customDomain) await this.domainBilling.releaseCustomDomain(property.id);
      if (dto.customDomain) {
        // Connects at once when paid for, free or set by an admin; otherwise
        // invoices it and connects on payment. Awaited so the response
        // reflects the outcome.
        await this.domainBilling.requestCustomDomain(property.id, dto.customDomain, { grant: isAdmin });
        if (!isAdmin && !this.domains.automated) {
          void this.events.customDomainRequested(
            property.name, ownerName(property), dto.customDomain, property.id,
          );
        }
      }
    }
    return updated;
  }

  /**
   * Whether a development's custom domain actually reaches it yet. The web
   * proxy tags every response it serves for a custom domain with the
   * development's slug, so a matching header proves DNS, Cloudflare and
   * routing are all in place. Only a yes/no goes back to the caller.
   */
  /** Activate the property's <subdomain>.e-resi.com — invoices it unless free or admin. */
  async activateSubdomain(slug: string, userId: string, userRole: UserRole) {
    const property = await this.prisma.property.findUnique({
      where: { slug }, select: { id: true, developer: { select: { userId: true } }, listedByAgent: { select: { userId: true } } },
    });
    if (!property) throw new NotFoundException('Property not found');
    if (!canManageProperty(property, userId, userRole)) {
      throw new ForbiddenException('You do not own this property');
    }
    return this.domainBilling.requestSubdomain(property.id, { grant: userRole === UserRole.ADMIN });
  }

  /** "Check now": retry a failed connection or re-ask Cloudflare, then report. */
  async domainCheck(slug: string, userId: string, userRole: UserRole) {
    const property = await this.prisma.property.findUnique({
      where: { slug }, select: { id: true, developer: { select: { userId: true } }, listedByAgent: { select: { userId: true } } },
    });
    if (!property) throw new NotFoundException('Property not found');
    if (!canManageProperty(property, userId, userRole)) {
      throw new ForbiddenException('You do not own this property');
    }
    await this.domains.refresh(property.id);
    return this.domainStatus(slug, userId, userRole);
  }

  async domainStatus(slug: string, userId: string, userRole: UserRole) {
    const property = await this.prisma.property.findUnique({
      where: { slug },
      select: {
        id: true, slug: true, status: true, customDomain: true, subdomain: true,
        domainProvider: true, domainStatus: true, domainNameservers: true, domainError: true,
        domainVerifiedAt: true, domainCheckedAt: true,
        domainBillingMode: true, domainFee: true, domainInvoiceId: true, domainPaidThrough: true,
        subdomainActivatedAt: true, subdomainInvoiceId: true,
        developer: { select: { userId: true } }, listedByAgent: { select: { userId: true } },
      },
    });
    if (!property) throw new NotFoundException('Property not found');
    if (!canManageProperty(property, userId, userRole)) {
      throw new ForbiddenException('You do not own this property');
    }

    const reaches = async (host: string | null) => {
      if (!host) return false;
      try {
        const res = await fetch(`https://${host}/`, {
          method: 'HEAD',
          redirect: 'manual',
          signal: AbortSignal.timeout(6000),
        });
        return res.headers.get('x-eresi-site') === property.slug;
      } catch {
        return false;
      }
    };
    const subdomainHost = property.subdomain ? `${property.subdomain}.e-resi.com` : null;
    const invoiceIds = [property.domainInvoiceId, property.subdomainInvoiceId].filter((x): x is string => !!x);
    const openInvoices = invoiceIds.length
      ? await this.prisma.invoice.findMany({
          where: { id: { in: invoiceIds }, status: { notIn: ['PAID', 'CANCELLED', 'WAIVED'] } },
          select: { id: true, number: true, total: true, currency: true, dueAt: true },
        })
      : [];
    const invoiceFor = (id: string | null) => openInvoices.find((i) => i.id === id) ?? null;
    const prices = await this.domainBilling.prices();
    const [live, subdomainLive] = await Promise.all([
      reaches(property.customDomain),
      reaches(subdomainHost),
    ]);
    return {
      domain: property.customDomain,
      live,
      automated: this.domains.automated,
      // nameservers for a whole domain, cname for a subdomain, manual when
      // e-resi connects it by hand.
      method: property.domainProvider === 'CLOUDFLARE_ZONE' ? 'nameservers'
        : property.domainProvider === 'CLOUDFLARE_SAAS' ? 'cname' : 'manual',
      state: live ? 'ACTIVE' : (property.domainStatus ?? null),
      nameservers: property.domainNameservers,
      cnameTarget: property.domainProvider === 'CLOUDFLARE_SAAS' ? this.domains.saasTarget : null,
      error: property.domainStatus === 'ERROR' ? property.domainError : null,
      verifiedAt: property.domainVerifiedAt,
      checkedAt: property.domainCheckedAt,
      billing: {
        mode: property.domainBillingMode,
        fee: property.domainFee,
        paidThrough: property.domainPaidThrough,
        invoice: invoiceFor(property.domainInvoiceId),
      },
      subdomain: property.subdomain,
      subdomainHost,
      subdomainLive,
      subdomainActive: !!property.subdomainActivatedAt,
      subdomainInvoice: invoiceFor(property.subdomainInvoiceId),
      prices,
      published: property.status !== PropertyStatus.DRAFT && property.status !== PropertyStatus.ARCHIVED,
    };
  }


  async update(slug: string, userId: string, userRole: UserRole, dto: UpdatePropertyDto) {
    const property = await this.prisma.property.findUnique({ where: { slug }, include: { developer: { omit: PRIVATE_DEVELOPER }, listedByAgent: { omit: PRIVATE_AGENT } } });
    if (!property) throw new NotFoundException('Property not found');

    if (!canManageProperty(property, userId, userRole)) {
      throw new ForbiddenException('You do not own this property');
    }

    const updated = await this.prisma.property.update({
      where: { slug },
      data: {
        ...(dto.name !== undefined && { name: dto.name }),
        ...(dto.tagline !== undefined && { tagline: dto.tagline }),
        ...(dto.description !== undefined && { description: dto.description }),
        ...(dto.category !== undefined && { category: dto.category }),
        ...(dto.neighborhood !== undefined && { neighborhood: dto.neighborhood }),
        ...(dto.city !== undefined && { city: dto.city }),
        ...(dto.county !== undefined && { county: dto.county }),
        ...(dto.latitude !== undefined && { latitude: dto.latitude }),
        ...(dto.longitude !== undefined && { longitude: dto.longitude }),
        ...(dto.heroImageUrl !== undefined && { heroImageUrl: dto.heroImageUrl }),
        ...(dto.heroVideoUrl !== undefined && { heroVideoUrl: dto.heroVideoUrl }),
        ...(dto.priceFrom !== undefined && { priceFrom: dto.priceFrom }),
        ...(dto.priceTo !== undefined && { priceTo: dto.priceTo }),
        ...(dto.currency !== undefined && { currency: dto.currency.toUpperCase() }),
        ...(dto.tags !== undefined && { tags: dto.tags }),
        ...(dto.features !== undefined && { features: dto.features }),
        ...(dto.unitFeatures !== undefined && { unitFeatures: dto.unitFeatures }),
        ...(dto.petsAllowed !== undefined && { petsAllowed: dto.petsAllowed }),
        ...(dto.petPolicy !== undefined && { petPolicy: dto.petPolicy }),
        ...(dto.leaseTerms !== undefined && { leaseTerms: dto.leaseTerms }),
        ...(dto.areaDescription !== undefined && { areaDescription: dto.areaDescription }),
        ...(dto.completionDate !== undefined && { completionDate: new Date(dto.completionDate) }),
        // Previously accepted by the DTO but never written, so editing a
        // submission silently discarded any change to the selected services.
        ...(dto.submissionData !== undefined && { submissionData: dto.submissionData as object }),
      },
    });

    if (dto.submissionData !== undefined) await this.syncOrders(updated.id);

    // the property photo is the face of everything listed under it — keep
    // its rent listings in sync when it changes
    if (dto.heroImageUrl !== undefined) {
      await this.prisma.rentListing.updateMany({
        where: { propertyId: property.id },
        data: { heroImageUrl: dto.heroImageUrl },
      });
    }

    return updated;
  }

  // ─── Publish / Unpublish ──────────────────────────────────────────────────

  async setStatus(slug: string, userId: string, userRole: UserRole, status: PropertyStatus) {
    const property = await this.prisma.property.findUnique({ where: { slug }, include: { developer: { omit: PRIVATE_DEVELOPER }, listedByAgent: { omit: PRIVATE_AGENT } } });
    if (!property) throw new NotFoundException('Property not found');

    if (!canManageProperty(property, userId, userRole)) {
      throw new ForbiddenException('You do not own this property');
    }
    // The listing fee, not the owner, decides when an unpaid listing goes live.
    if (userRole !== UserRole.ADMIN) {
      const billingHeld: PropertyStatus[] = [PropertyStatus.PENDING_PAYMENT, PropertyStatus.PAUSED];
      if (billingHeld.includes(status)) throw new BadRequestException('That status is set by billing');
      const live: PropertyStatus[] = [PropertyStatus.ACTIVE, PropertyStatus.OFF_PLAN, PropertyStatus.SOLD_OUT];
      if (billingHeld.includes(property.status) && live.includes(status)) {
        throw new BadRequestException('Pay the listing fee to put this development live');
      }
      // Publishing a draft goes through review, not a status switch.
      if (property.status === PropertyStatus.DRAFT && live.includes(status)) {
        throw new BadRequestException('Submitted developments go live once our team approves them');
      }
    }

    return this.prisma.property.update({ where: { slug }, data: { status } });
  }

  // ─── Delete (soft: archive) ───────────────────────────────────────────────

  async archive(slug: string, userId: string, userRole: UserRole) {
    return this.setStatus(slug, userId, userRole, PropertyStatus.ARCHIVED);
  }

  /**
   * Permanently delete a listing the developer owns.
   *
   * Archiving alone left no way to remove a development that should never have
   * existed — a duplicate, a typo, a draft abandoned halfway. Those sat in the
   * dashboard forever, and the only recourse was to ask us.
   *
   * Deliberately narrower than the admin's equivalent: a developer may delete
   * a draft or an archived listing, never a live one. A live listing has been
   * seen by buyers and may carry their bookings, so taking it down is a
   * status change that we keep a record of, not an erasure.
   */
  async remove(slug: string, userId: string, userRole: UserRole) {
    const property = await this.prisma.property.findUnique({
      where: { slug },
      include: {
        developer: { omit: PRIVATE_DEVELOPER }, listedByAgent: { omit: PRIVATE_AGENT },
        _count: { select: { bookings: true, inquiries: true, rentListings: true } },
      },
    });
    if (!property) throw new NotFoundException('Property not found');

    if (!canManageProperty(property, userId, userRole)) {
      throw new ForbiddenException('You do not own this property');
    }

    const deletable: PropertyStatus[] = [PropertyStatus.DRAFT, PropertyStatus.ARCHIVED];
    if (!deletable.includes(property.status)) {
      throw new BadRequestException(
        `${property.name} is live. Archive it first — deleting a published `
        + 'listing would remove viewings and enquiries buyers have already made.',
      );
    }

    // An archived listing was live once, so it can hold a real buyer's
    // booking. Deleting it would destroy that record silently.
    if (property.status === PropertyStatus.ARCHIVED) {
      const blockers = [
        ['rent listing', property._count.rentListings],
        ['booking', property._count.bookings],
        ['enquiry', property._count.inquiries],
      ].filter(([, n]) => (n as number) > 0)
        .map(([label, n]) => `${n} ${label}${(n as number) === 1 ? '' : 's'}`);

      if (blockers.length) {
        throw new BadRequestException(
          `${property.name} still has ${blockers.join(', ')} against it, so it `
          + 'cannot be deleted. It stays archived and hidden from buyers.',
        );
      }
    }

    // Release the domain on Cloudflare too, or it would keep pointing at us.
    await this.domains.disconnect(property);

    await this.prisma.$transaction(async (tx) => {
      if (property.status === PropertyStatus.DRAFT) {
        await clearDeleteBlockers(tx, property.id);
      }
      await rememberDeletedProperty(tx as never, slug);
      await tx.property.delete({ where: { slug } });
    });

    return { message: `${property.name} deleted` };
  }
}
