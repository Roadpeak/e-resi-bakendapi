import { agentSiteUrl } from './agent-site-url.js';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AgentKind, AgentSpecialty, KybStatus, Prisma, UserRole } from '@prisma/client';
import { resolveAppUrl } from '../common/app-url.js';
import { MailService } from '../mail/mail.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { PaginationDto, paginateMeta } from '../common/dto/pagination.dto.js';
import { PlatformEventsService } from '../notifications/platform-events.service.js';
import type { SubmitAgentKycDto } from './dto/submit-agent-kyc.dto.js';
import type { InviteAgentDto } from './dto/invite-agent.dto.js';
import type { UpdateAgentProfileDto } from './dto/update-agent-profile.dto.js';
import type { RevealContactDto } from './dto/reveal-contact.dto.js';

/** What an admin can ask for before giving the verified badge back. */
export const BADGE_REQUIREMENTS = ['LICENCE', 'LINK', 'DOCUMENT', 'OTHER'] as const;

/** Fields safe to expose publicly — never KYC documents or review notes. */
const PUBLIC_AGENT_SELECT = {
  id: true,
  kind: true,
  displayName: true,
  logoUrl: true,
  photoUrl: true,
  bio: true,
  yearsExperience: true,
  website: true,
  specialties: true,
  serviceAreas: true,
  phone: true,
  whatsapp: true,
  email: true,
  officeAddress: true,
  location: true,
  socials: true,
  ratingAverage: true,
  ratingCount: true,
  // Set when an admin has taken the blue badge away; the agent stays listed.
  badgeRemovedAt: true,
  dealsCompleted: true,
  closedVolume: true,
  createdAt: true,
  // The sitemap's lastmod for the profile.
  updatedAt: true,
} as const;

/**
 * Directory badges, computed from the cached track record.
 *
 * Computed rather than stored: a badge is a threshold over numbers that
 * already live on the row, and storing it would mean one more cache to keep
 * honest. Thresholds are deliberately modest for a young market — the first
 * badge must be reachable or the system reads as decoration.
 */
function badgesFor(agent: {
  dealsCompleted: number;
  closedVolume: number;
  ratingAverage: number;
  ratingCount: number;
  yearsExperience: number | null;
}): string[] {
  const badges: string[] = [];
  if (agent.dealsCompleted >= 10) badges.push('Top closer');
  else if (agent.dealsCompleted >= 3) badges.push('Proven closer');
  // 50M KES of settled sales — roughly three mid-market apartments.
  if (agent.closedVolume >= 50_000_000) badges.push('High volume');
  if (agent.ratingAverage >= 4.5 && agent.ratingCount >= 5) badges.push('Highly rated');
  if ((agent.yearsExperience ?? 0) >= 10) badges.push('Veteran');
  return badges;
}

@Injectable()
export class AgentsService {
  private readonly logger = new Logger(AgentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly events: PlatformEventsService,
    private readonly mail: MailService,
    private readonly config: ConfigService,
  ) {}

  // ─── Agent: own profile ───────────────────────────────────────────────────

  async getMine(userId: string) {
    const profile = await this.prisma.agentProfile.findUnique({ where: { userId } });
    if (!profile) throw new NotFoundException('Agent profile not found');
    return profile;
  }

  async updateMine(userId: string, dto: UpdateAgentProfileDto) {
    const existing = await this.prisma.agentProfile.findUnique({ where: { userId } });
    if (!existing) throw new NotFoundException('Agent profile not found');

    // An agent with no specialties matches no search, so clearing the list
    // outright would quietly remove them from the directory.
    if (dto.specialties && dto.specialties.length === 0) {
      throw new BadRequestException('Keep at least one specialty');
    }

    return this.prisma.agentProfile.update({
      where: { userId },
      data: {
        ...(dto.displayName !== undefined && { displayName: dto.displayName }),
        ...(dto.bio !== undefined && { bio: dto.bio }),
        ...(dto.yearsExperience !== undefined && { yearsExperience: dto.yearsExperience }),
        ...(dto.website !== undefined && { website: dto.website }),
        ...(dto.logoUrl !== undefined && { logoUrl: dto.logoUrl }),
        ...(dto.photoUrl !== undefined && { photoUrl: dto.photoUrl }),
        ...(dto.specialties !== undefined && { specialties: dto.specialties }),
        ...(dto.serviceAreas !== undefined && { serviceAreas: dto.serviceAreas }),
        ...(dto.phone !== undefined && { phone: dto.phone }),
        ...(dto.whatsapp !== undefined && { whatsapp: dto.whatsapp }),
        ...(dto.email !== undefined && { email: dto.email }),
        ...(dto.officeAddress !== undefined && { officeAddress: dto.officeAddress }),
        ...(dto.location !== undefined && { location: dto.location }),
        ...(dto.socials !== undefined && { socials: dto.socials as object }),
      },
    });
  }

  // ─── Agent: KYC ───────────────────────────────────────────────────────────

  /**
   * Submit verification documents for review.
   *
   * What is required differs by kind: a company proves it exists and where it
   * trades from; an individual proves who they are and that they are licensed.
   * Re-submitting after a rejection is allowed — that is the whole point of
   * sending back a reason — but not while a submission is already pending.
   */
  async submitKyc(userId: string, dto: SubmitAgentKycDto) {
    const profile = await this.prisma.agentProfile.findUnique({ where: { userId } });
    if (!profile) throw new NotFoundException('Agent profile not found');

    if (profile.kybStatus === KybStatus.PENDING) {
      throw new BadRequestException('Your documents are already under review');
    }
    if (profile.kybStatus === KybStatus.APPROVED) {
      throw new BadRequestException('Your account is already verified');
    }

    const docTypes = new Set(dto.documents.map((d) => d.type));

    if (profile.kind === AgentKind.COMPANY) {
      if (!docTypes.has('COMPANY_REGISTRATION')) {
        throw new BadRequestException('A company registration document is required');
      }
      if (!dto.officeAddress?.trim()) {
        throw new BadRequestException('A physical office address is required');
      }
      if (!dto.registrationNumber?.trim()) {
        throw new BadRequestException('A company registration number is required');
      }
    } else {
      if (!docTypes.has('NATIONAL_ID')) {
        throw new BadRequestException('A national ID document is required');
      }
      // The individual is the product — buyers pick a face, not a logo.
      if (!dto.photoUrl?.trim()) {
        throw new BadRequestException('A passport-style photo is required');
      }
    }

    const updated = await this.prisma.agentProfile.update({
      where: { userId },
      data: {
        kybStatus: KybStatus.PENDING,
        kybDocuments: dto.documents as unknown as object,
        kybRejectionReason: null,
        ...(dto.registrationNumber !== undefined && { registrationNumber: dto.registrationNumber }),
        ...(dto.officeAddress !== undefined && { officeAddress: dto.officeAddress }),
        ...(dto.photoUrl !== undefined && { photoUrl: dto.photoUrl }),
      },
    });

    // Admins had no signal for a waiting agent otherwise — the queue is
    // poll-only. Never allowed to fail the submission itself.
    try {
      await this.events.agentKycSubmitted(updated.displayName, updated.id);
    } catch (err) {
      this.logger.error(`Could not notify admins of agent KYC: ${(err as Error).message}`);
    }

    return updated;
  }

  // ─── Admin: verification queue ────────────────────────────────────────────

  async listForAdmin(pagination: PaginationDto, kybStatus?: KybStatus, kind?: AgentKind) {
    const where = {
      ...(kybStatus && { kybStatus }),
      ...(kind && { kind }),
    };
    const [data, total] = await Promise.all([
      this.prisma.agentProfile.findMany({
        where,
        skip: pagination.skip,
        take: pagination.limit ?? 20,
        orderBy: [{ kybStatus: 'asc' }, { createdAt: 'desc' }],
        include: {
          user: { select: { id: true, firstName: true, lastName: true, email: true, phone: true } },
        },
      }),
      this.prisma.agentProfile.count({ where }),
    ]);
    return { data, meta: paginateMeta(total, pagination.page ?? 1, pagination.limit ?? 20) };
  }

  async getForAdmin(id: string) {
    const profile = await this.prisma.agentProfile.findUnique({
      where: { id },
      include: {
        user: { select: { id: true, firstName: true, lastName: true, email: true, phone: true } },
      },
    });
    if (!profile) throw new NotFoundException('Agent not found');
    const last = await this.lastInvite(id);
    return { ...profile, lastInvitedAt: last?.createdAt ?? null };
  }

  private lastInvite(id: string) {
    return this.prisma.auditLog.findFirst({
      where: { targetType: 'AgentProfile', targetId: id, action: 'agent.invite' },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true },
    });
  }

  /**
   * Email an agent who has not sent documents, inviting them to finish. Goes
   * to the login address, which is the account they have to sign in with.
   */
  async inviteToVerify(id: string, adminId: string, dto: InviteAgentDto) {
    const profile = await this.prisma.agentProfile.findUnique({
      where: { id },
      select: { displayName: true, kybStatus: true, user: { select: { email: true, isActive: true } } },
    });
    if (!profile) throw new NotFoundException('Agent not found');
    if (profile.kybStatus !== KybStatus.NOT_SUBMITTED) {
      throw new BadRequestException('This agent has already sent their documents');
    }
    if (!profile.user.isActive) throw new BadRequestException('This account is suspended');
    const last = await this.lastInvite(id);
    if (last && Date.now() - last.createdAt.getTime() < 24 * 60 * 60 * 1000) {
      throw new BadRequestException('This agent was already invited in the last 24 hours');
    }

    const sent = await this.mail.sendNotice(
      profile.user.email, dto.subject, dto.subject, dto.message,
      { label: 'Finish setting up', url: `${resolveAppUrl(this.config)}/agent/profile#verification` },
    );
    if (!sent) throw new BadRequestException('The email could not be sent. Try again shortly.');

    const entry = await this.prisma.auditLog.create({
      data: {
        actorId: adminId, action: 'agent.invite', targetType: 'AgentProfile', targetId: id,
        summary: `Invited ${profile.displayName} (${profile.user.email}) to finish verification`,
      },
    });
    return { sentTo: profile.user.email, lastInvitedAt: entry.createdAt };
  }

  /**
   * Approve or reject an agent's documents.
   *
   * Approval alone does not list them: the monthly fee governs `isListed`, so
   * a verified agent still has to be billing-current to appear publicly. That
   * separation is why a payment lapse can hide a profile without ever
   * touching their verified status.
   */
  async review(
    id: string,
    adminId: string,
    status: typeof KybStatus.APPROVED | typeof KybStatus.REJECTED,
    rejectionReason?: string,
  ) {
    const profile = await this.prisma.agentProfile.findUnique({ where: { id } });
    if (!profile) throw new NotFoundException('Agent not found');

    if (status === KybStatus.REJECTED && !rejectionReason?.trim()) {
      // A rejection with no reason leaves the agent unable to fix anything.
      throw new BadRequestException('Give a reason when rejecting');
    }

    const updated = await this.prisma.agentProfile.update({
      where: { id },
      data: {
        kybStatus: status,
        kybReviewedAt: new Date(),
        kybReviewedBy: adminId,
        kybRejectionReason: status === KybStatus.REJECTED ? rejectionReason : null,
        // First approval starts the free month, so the agent is visible
        // immediately rather than waiting on a billing run.
        ...(status === KybStatus.APPROVED && { isListed: true, suspendedAt: null }),
      },
    });

    try {
      await this.events.agentKycReviewed(
        updated.userId, updated.displayName, status, rejectionReason,
      );
    } catch (err) {
      this.logger.error(`Could not notify agent of review: ${(err as Error).message}`);
    }

    return updated;
  }

  // ─── Verified badge ───────────────────────────────────────────────────────

  /**
   * Take the blue badge away without delisting.
   *
   * The badge is a promise to buyers that e-resi has checked this agent. When
   * something is missing (a licence, a working link, a document) the admin
   * pulls the badge and says exactly what is needed; the agent stays visible
   * and can still work, just without the trust mark, until they provide it.
   */
  async removeBadge(id: string, adminId: string, reason: string, requirements: string[]) {
    const profile = await this.prisma.agentProfile.findUnique({ where: { id }, select: { id: true } });
    if (!profile) throw new NotFoundException('Agent not found');
    const why = reason?.trim();
    if (!why) throw new BadRequestException('Say why the badge is being removed and what is needed');
    const needs = [...new Set((requirements ?? []).filter((r) => BADGE_REQUIREMENTS.includes(r as never)))];

    const updated = await this.prisma.agentProfile.update({
      where: { id },
      data: {
        badgeRemovedAt: new Date(), badgeRemovedBy: adminId, badgeRemovedReason: why,
        badgeRequirements: needs, badgeSubmission: Prisma.DbNull, badgeSubmittedAt: null,
      },
    });
    try {
      await this.events.agentBadgeRemoved(updated.userId, updated.displayName, why, needs);
    } catch (err) {
      this.logger.error(`Could not notify agent of badge removal: ${(err as Error).message}`);
    }
    return updated;
  }

  /** Give the badge back, clearing the request and whatever was sent for it. */
  async restoreBadge(id: string) {
    const profile = await this.prisma.agentProfile.findUnique({ where: { id }, select: { id: true, badgeRemovedAt: true } });
    if (!profile) throw new NotFoundException('Agent not found');
    if (!profile.badgeRemovedAt) return this.prisma.agentProfile.findUnique({ where: { id } });
    const updated = await this.prisma.agentProfile.update({
      where: { id },
      data: {
        badgeRemovedAt: null, badgeRemovedBy: null, badgeRemovedReason: null,
        badgeRequirements: [], badgeSubmission: Prisma.DbNull, badgeSubmittedAt: null,
      },
    });
    try {
      await this.events.agentBadgeRestored(updated.userId, updated.displayName);
    } catch (err) {
      this.logger.error(`Could not notify agent of badge restore: ${(err as Error).message}`);
    }
    return updated;
  }

  /**
   * The agent answers a badge request with links, documents and a note. It
   * does not change their listing or KYC status: an admin reads it and
   * restores the badge, or asks again.
   */
  async submitBadgeEvidence(
    userId: string,
    dto: { note?: string; links?: string[]; documents?: { url: string; label?: string }[] },
  ) {
    const profile = await this.prisma.agentProfile.findUnique({
      where: { userId }, select: { id: true, displayName: true, badgeRemovedAt: true },
    });
    if (!profile) throw new NotFoundException('Agent profile not found');
    if (!profile.badgeRemovedAt) throw new BadRequestException('Your badge is active; nothing is needed');
    const links = (dto.links ?? []).map((l) => l.trim()).filter(Boolean).slice(0, 10);
    const documents = (dto.documents ?? []).filter((d) => d?.url?.trim()).slice(0, 10)
      .map((d) => ({ url: d.url.trim(), label: d.label?.trim() || 'Document' }));
    const note = dto.note?.trim().slice(0, 2000) || '';
    if (!links.length && !documents.length && !note) {
      throw new BadRequestException('Add a link, a document or a note');
    }
    const updated = await this.prisma.agentProfile.update({
      where: { userId },
      data: { badgeSubmission: { note, links, documents }, badgeSubmittedAt: new Date() },
    });
    try {
      await this.events.agentBadgeEvidence(profile.id, profile.displayName);
    } catch (err) {
      this.logger.error(`Could not notify admins of badge evidence: ${(err as Error).message}`);
    }
    return updated;
  }

  // ─── Public directory ─────────────────────────────────────────────────────

  /**
   * Publicly listed agents, best-rated first.
   *
   * Only approved and currently-listed profiles appear: an unverified agent
   * has proven nothing, and an unpaid one has lapsed. Filtering by specialty
   * is what powers the "Need agent help?" picker on the browse pages.
   */
  async listPublic(
    pagination: PaginationDto,
    filters: { kind?: AgentKind; specialty?: AgentSpecialty; q?: string } = {},
  ) {
    const where = {
      kybStatus: KybStatus.APPROVED,
      isListed: true,
      ...(filters.kind && { kind: filters.kind }),
      ...(filters.specialty && { specialties: { has: filters.specialty } }),
      ...(filters.q && {
        OR: [
          { displayName: { contains: filters.q, mode: 'insensitive' as const } },
          { location: { contains: filters.q, mode: 'insensitive' as const } },
          { bio: { contains: filters.q, mode: 'insensitive' as const } },
          // Lists only match whole entries, so try it as typed and as a place name.
          { serviceAreas: { hasSome: [filters.q, filters.q.toLowerCase().replace(/(^|[\s-])\S/g, (c) => c.toUpperCase())] } },
        ],
      }),
    };

    const [data, total] = await Promise.all([
      this.prisma.agentProfile.findMany({
        where,
        skip: pagination.skip,
        take: pagination.limit ?? 20,
        // Proven closings outrank stars. A rating is an opinion; a
        // completed deal is a fact the pipeline recorded — and ranking on it
        // makes the directory self-reinforcing: the agents who actually use
        // the platform to close rise, which is what a developer scanning the
        // list needs surfaced first. Rating still breaks ties, so a new
        // agent with happy clients is not buried under one old closing.
        orderBy: [
          { dealsCompleted: 'desc' },
          { ratingAverage: 'desc' },
          { ratingCount: 'desc' },
          { createdAt: 'desc' },
        ],
        select: PUBLIC_AGENT_SELECT,
      }),
      this.prisma.agentProfile.count({ where }),
    ]);
    const showcase = await this.showcaseFor(data.map((a) => a.id));
    // Where the record is equal, agents with something to look at come first.
    const posted = (id: string) => { const s = showcase.get(id); return s && s.forSale + s.forRent + s.reels > 0 ? 1 : 0; };
    data.sort((a, b) => b.dealsCompleted - a.dealsCompleted || b.ratingAverage - a.ratingAverage || b.ratingCount - a.ratingCount || posted(b.id) - posted(a.id));
    return {
      data: data.map((a) => ({ ...a, badges: badgesFor(a), showcase: showcase.get(a.id) })),
      meta: paginateMeta(total, pagination.page ?? 1, pagination.limit ?? 20),
    };
  }

  /**
   * What each agent has up right now, for their directory card: how many homes
   * and reels, and a few pictures. Counts follow the same rules as the lists on
   * their own page, so the two never disagree.
   */
  private async showcaseFor(agentIds: string[]) {
    const live = { status: { in: ['ACTIVE' as const, 'OFF_PLAN' as const] } };
    const [own, assigned, rentals, reels] = await Promise.all([
      this.prisma.property.findMany({
        where: { listedByAgentId: { in: agentIds }, ...live },
        orderBy: { createdAt: 'desc' },
        select: { id: true, heroImageUrl: true, listedByAgentId: true },
      }),
      this.prisma.propertyAssignment.findMany({
        where: { isActive: true, partnership: { agentId: { in: agentIds }, status: 'ACTIVE' }, property: live },
        orderBy: { assignedAt: 'desc' },
        select: { kind: true, partnership: { select: { agentId: true } }, property: { select: { id: true, heroImageUrl: true } } },
      }),
      this.prisma.rentListing.findMany({
        where: { managingAgentId: { in: agentIds }, status: 'AVAILABLE' },
        orderBy: { createdAt: 'desc' },
        select: { id: true, heroImageUrl: true, managingAgentId: true },
      }),
      this.prisma.reel.findMany({
        where: { agentId: { in: agentIds }, status: 'PUBLISHED' },
        orderBy: { createdAt: 'desc' },
        select: { agentId: true, videoUrl: true, thumbnailUrl: true, trimStartSec: true },
      }),
    ]);
    return new Map(agentIds.map((id) => {
      const homes = new Map<string, { rent: boolean; photo: string | null }>();
      const add = (homeId: string, rent: boolean, photo: string | null) => {
        const key = `${homeId}:${rent}`;
        if (!homes.has(key)) homes.set(key, { rent, photo });
      };
      for (const p of own) if (p.listedByAgentId === id) add(p.id, false, p.heroImageUrl);
      for (const a of assigned) if (a.partnership.agentId === id) add(a.property.id, a.kind === 'RENT', a.property.heroImageUrl);
      for (const r of rentals) if (r.managingAgentId === id) add(r.id, true, r.heroImageUrl);
      const all = [...homes.values()];
      const mine = reels.filter((r) => r.agentId === id);
      return [id, {
        forSale: all.filter((h) => !h.rent).length,
        forRent: all.filter((h) => h.rent).length,
        reels: mine.length,
        photos: [...new Set(all.map((h) => h.photo).filter((u): u is string => !!u))].slice(0, 3),
        clips: mine.slice(0, 3).map(({ videoUrl, thumbnailUrl, trimStartSec }) => ({ videoUrl, thumbnailUrl, trimStartSec })),
      }] as const;
    }));
  }

  async getPublic(id: string) {
    const profile = await this.prisma.agentProfile.findUnique({
      where: { id },
      select: PUBLIC_AGENT_SELECT,
    });
    // An unverified or delisted agent is not "found" publicly, rather than
    // returning a profile the platform has not stood behind.
    if (!profile) throw new NotFoundException('Agent not found');

    const listed = await this.prisma.agentProfile.findFirst({
      where: { id, kybStatus: KybStatus.APPROVED, isListed: true },
      select: { siteHandle: true, siteActivatedAt: true, siteCustomDomain: true, siteDomainStatus: true },
    });
    if (!listed) throw new NotFoundException('Agent not found');

    return { ...profile, badges: badgesFor(profile), siteUrl: agentSiteUrl(listed) };
  }

  /**
   * The properties this agent is actively assigned to sell — the storefront
   * inventory on their public profile. Only live assignments on ACTIVE
   * partnerships, and only publicly visible properties: an ended engagement
   * or a draft development must not appear as theirs.
   */
  async listPublicProperties(agentId: string) {
    const listed = await this.prisma.agentProfile.findFirst({
      where: { id: agentId, kybStatus: KybStatus.APPROVED, isListed: true },
      select: { id: true },
    });
    if (!listed) throw new NotFoundException('Agent not found');

    const assignments = await this.prisma.propertyAssignment.findMany({
      where: {
        isActive: true,
        partnership: { agentId, status: 'ACTIVE' },
        property: { status: { in: ['ACTIVE', 'OFF_PLAN'] } },
      },
      orderBy: { assignedAt: 'desc' },
      select: {
        assignedAt: true,
        kind: true,
        property: {
          select: {
            id: true,
            slug: true,
            name: true,
            tagline: true,
            heroImageUrl: true,
            city: true,
            neighborhood: true,
            category: true,
            status: true,
            priceFrom: true,
            priceTo: true,
            currency: true,
            has3DTour: true,
            hasVRTour: true,
            hasCinematicTour: true,
            developer: { select: { id: true, companyName: true, logoUrl: true } },
            _count: { select: { units: true } },
          },
        },
      },
    });

    // Developments the agent listed in their own right come first: they are
    // the agent's, not a partner's. No developer account sits behind them, so
    // the card shows the developer name the agent entered.
    const own = await this.prisma.property.findMany({
      where: { listedByAgentId: agentId, status: { in: ['ACTIVE', 'OFF_PLAN'] } },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true, slug: true, name: true, tagline: true, heroImageUrl: true,
        city: true, neighborhood: true, category: true, status: true,
        priceFrom: true, priceTo: true, currency: true,
        has3DTour: true, hasVRTour: true, hasCinematicTour: true,
        createdAt: true, developerName: true,
        _count: { select: { units: true } },
      },
    });
    const ownCards = own.map(({ createdAt, developerName, ...p }) => ({
      ...p,
      developer: { id: null, companyName: developerName ?? 'Independent developer', logoUrl: null },
      assignedAt: createdAt,
      kind: 'SALE' as const,
      own: true,
    }));

    // A property can reach the same agent through two partnerships in odd
    // migration states — one card each per kind is what the visitor should see.
    const seen = new Set<string>(ownCards.map((p) => `${p.id}:SALE`));
    return [
      ...ownCards,
      ...assignments
        .filter((a) => {
          const key = `${a.property.id}:${a.kind}`;
          return !seen.has(key) && seen.add(key);
        })
        .map((a) => ({ ...a.property, assignedAt: a.assignedAt, kind: a.kind, own: false })),
    ];
  }

  /**
   * The agent's letting inventory: units they manage for rent — owner units
   * handed to them through letting engagements, plus any rental listings a
   * developer has them managing. Rent works at the unit level, so this is
   * rent listings with their unit types rather than whole properties.
   */
  async listPublicRentals(agentId: string) {
    const listed = await this.prisma.agentProfile.findFirst({
      where: { id: agentId, kybStatus: KybStatus.APPROVED, isListed: true },
      select: { id: true },
    });
    if (!listed) throw new NotFoundException('Agent not found');

    return this.prisma.rentListing.findMany({
      where: { managingAgentId: agentId, status: 'AVAILABLE' },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        slug: true,
        name: true,
        status: true,
        managerKind: true,
        priceFrom: true,
        priceTo: true,
        currency: true,
        heroImageUrl: true,
        createdAt: true,
        city: true,
        neighborhood: true,
        // Null for a standalone rental listed without a development.
        property: { select: { name: true, city: true, neighborhood: true } },
        rentUnits: {
          select: {
            id: true, label: true, unitType: true, bedrooms: true, bathrooms: true,
            pricePerMonth: true, currency: true, available: true, total: true,
            furnishing: true,
          },
        },
      },
    });
  }

  // ─── Reviews ──────────────────────────────────────────────────────────────

  /**
   * Whether this user is allowed to review this agent.
   *
   * Ratings decide who appears at the top of the picker, so they have to be
   * earned: only someone who actually dealt with the agent may score them.
   * Today that means a conversation with them; assignments become a second
   * route once developer↔agent work lands. Until chat exists nobody qualifies,
   * which is deliberate — an open rating box on a new directory is gamed
   * immediately, by competitors and by the agents themselves.
   */
  async canReview(agentId: string, userId: string): Promise<{ allowed: boolean; reason?: string }> {
    const agent = await this.prisma.agentProfile.findUnique({
      where: { id: agentId },
      select: { userId: true },
    });
    if (!agent) throw new NotFoundException('Agent not found');

    // Reviewing yourself is the most obvious way to inflate a score.
    if (agent.userId === userId) {
      return { allowed: false, reason: 'You cannot review your own profile' };
    }

    const spokeWith = await this.prisma.conversation.findFirst({
      where: {
        OR: [
          { initiatorId: userId, counterpartyId: agent.userId },
          { initiatorId: agent.userId, counterpartyId: userId },
        ],
      },
      select: { id: true },
    });
    if (spokeWith) return { allowed: true };

    return {
      allowed: false,
      reason: 'Message this agent before leaving a review',
    };
  }

  /**
   * Leave or update a review. One per person per agent — a second submission
   * replaces the first rather than stacking, so nobody can pile on ratings.
   */
  async upsertReview(agentId: string, userId: string, rating: number, comment?: string) {
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      throw new BadRequestException('Rating must be a whole number from 1 to 5');
    }

    const { allowed, reason } = await this.canReview(agentId, userId);
    if (!allowed) throw new ForbiddenException(reason);

    await this.prisma.agentReview.upsert({
      where: { agentId_authorId: { agentId, authorId: userId } },
      create: { agentId, authorId: userId, rating, comment },
      update: { rating, comment },
    });

    return this.recomputeRating(agentId);
  }

  async deleteReview(agentId: string, userId: string, isAdmin = false) {
    const review = await this.prisma.agentReview.findFirst({
      where: { agentId, ...(isAdmin ? {} : { authorId: userId }) },
    });
    if (!review) throw new NotFoundException('Review not found');
    await this.prisma.agentReview.delete({ where: { id: review.id } });
    return this.recomputeRating(agentId);
  }

  async listReviews(agentId: string, pagination: PaginationDto) {
    const [data, total] = await Promise.all([
      this.prisma.agentReview.findMany({
        where: { agentId },
        skip: pagination.skip,
        take: pagination.limit ?? 20,
        orderBy: { createdAt: 'desc' },
        include: {
          // First name only — a review is public, the reviewer's full identity
          // need not be.
          author: { select: { firstName: true, avatarUrl: true } },
        },
      }),
      this.prisma.agentReview.count({ where: { agentId } }),
    ]);
    return { data, meta: paginateMeta(total, pagination.page ?? 1, pagination.limit ?? 20) };
  }

  /**
   * Recalculate and cache the agent's score.
   *
   * Cached on AgentProfile rather than aggregated per request because the
   * directory sorts by it on every page load, and sorting on a computed
   * aggregate across the whole table does not stay cheap.
   */
  private async recomputeRating(agentId: string) {
    const stats = await this.prisma.agentReview.aggregate({
      where: { agentId },
      _avg: { rating: true },
      _count: { rating: true },
    });
    return this.prisma.agentProfile.update({
      where: { id: agentId },
      data: {
        // Stored to one decimal — the UI shows "4.5", and keeping full float
        // noise makes ordering look arbitrary between near-identical agents.
        ratingAverage: Math.round((stats._avg.rating ?? 0) * 10) / 10,
        ratingCount: stats._count.rating,
      },
      select: { id: true, ratingAverage: true, ratingCount: true },
    });
  }

  // ─── Public: reveal contact for a lead ────────────────────────────────────

  /**
   * An agent's phone number is shown only to someone who leaves theirs. The
   * exchange is recorded as an inquiry on the agent's leads page, with the
   * listing they were looking at when one is known.
   */
  async revealContact(agentId: string, dto: RevealContactDto, userId?: string) {
    const agent = await this.prisma.agentProfile.findUnique({
      where: { id: agentId },
      select: { id: true, userId: true, displayName: true, phone: true, whatsapp: true, kybStatus: true, isListed: true },
    });
    if (!agent || agent.kybStatus !== KybStatus.APPROVED) throw new NotFoundException('Agent not found');

    let context = '';
    let rentListingId: string | undefined;
    let propertyId: string | undefined;
    if (dto.rentListingId) {
      const l = await this.prisma.rentListing.findUnique({ where: { id: dto.rentListingId }, select: { id: true, name: true } });
      if (l) { rentListingId = l.id; context = ` about ${l.name}`; }
    } else if (dto.propertySlug) {
      const p = await this.prisma.property.findUnique({ where: { slug: dto.propertySlug }, select: { id: true, name: true } });
      if (p) { propertyId = p.id; context = ` about ${p.name}`; }
    }

    const phone = dto.phone.trim();
    const inquiry = await this.prisma.inquiry.create({
      data: {
        agentId: agent.id,
        name: dto.name.trim(),
        email: dto.email?.trim() || null,
        phone,
        message: `Asked to see your phone number${context}. Call or WhatsApp them back on ${phone}.`,
        ...(rentListingId && { rentListingId }),
        ...(propertyId && { propertyId }),
        ...(userId && { userId }),
      },
      select: { id: true },
    });

    await this.events.newLeadForDeveloper(agent.userId, {
      type: 'INQUIRY_RECEIVED',
      title: `${dto.name.trim()} wants to call you`,
      body: `${dto.name.trim()} (${phone}) asked for your number${context}.`,
      resourceId: inquiry.id,
      resourceType: 'Inquiry',
    }, '/agent/leads');

    return { phone: agent.phone, whatsapp: agent.whatsapp };
  }

  // ─── Admin: listing control ───────────────────────────────────────────────

  /** Manual override — used by billing when a fee lapses, and by admins. */
  async setListed(id: string, isListed: boolean) {
    const profile = await this.prisma.agentProfile.findUnique({ where: { id } });
    if (!profile) throw new NotFoundException('Agent not found');
    return this.prisma.agentProfile.update({
      where: { id },
      data: { isListed, suspendedAt: isListed ? null : new Date() },
    });
  }
}
