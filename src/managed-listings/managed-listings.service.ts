import {
  BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException,
} from '@nestjs/common';
import { AgentSpecialty, KybStatus, Prisma, UserRole, type ManagedOwnerKind } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import type { Response } from 'express';
import { AuthService } from '../auth/auth.service.js';
import { ListingPlanService } from '../billing/listing-plan.service.js';
import { paginateMeta } from '../common/dto/pagination.dto.js';
import { PlatformEventsService } from '../notifications/platform-events.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type {
  ClaimSignupDto, ListManagedDto, SendOwnerEmailDto, UpdateManagedContactDto,
} from './dto/managed-listings.dto.js';
import { claimCode, contactData } from './managed-contact.js';
import { ManagedMailService, type ManagedRow } from './managed-mail.service.js';
import { ClaimAssistantService } from './claim-assistant.service.js';

const DAY = 86_400_000;

/** Agencies and agents take their listings into an agent account. */
const agentSide = (k: ManagedOwnerKind) => k === 'AGENCY' || k === 'AGENT';
type Taker = { kind: 'DEVELOPER'; id: string } | { kind: 'AGENT'; id: string };
const SPECIALTIES: AgentSpecialty[] = [
  AgentSpecialty.APARTMENT_RENTAL, AgentSpecialty.APARTMENT_PURCHASE, AgentSpecialty.VILLA_RENTAL, AgentSpecialty.VILLA_PURCHASE,
];

/**
 * Developments and rentals the e-resi team lists for someone else.
 *
 * While managed there is no owner account and nobody is billed. Handing one
 * over — the team picking an account, or the owner using their claim link —
 * makes it an ordinary listing of that developer, fees included.
 */
@Injectable()
export class ManagedListingsService {
  private readonly logger = new Logger(ManagedListingsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mailer: ManagedMailService,
    private readonly plans: ListingPlanService,
    private readonly events: PlatformEventsService,
    private readonly auth: AuthService,
    private readonly assistant: ClaimAssistantService,
  ) {}

  // ─── Admin: read ──────────────────────────────────────────────────────────

  private async shape(m: ManagedRow & { transferredTo?: { id: string; companyName: string } | null; transferredToAgent?: { id: string; displayName: string } | null }) {
    const [total, week] = await Promise.all([
      this.mailer.stats(m), this.mailer.stats(m, new Date(Date.now() - 7 * DAY)),
    ]);
    const { property, rentListing, code: _code, ...rest } = m;
    const target = property ?? rentListing;
    return {
      ...rest,
      type: property ? ('SALE' as const) : ('RENT' as const),
      slug: target?.slug ?? null,
      name: target?.name ?? null,
      heroImageUrl: target?.heroImageUrl ?? null,
      listingStatus: target?.status ?? null,
      live: this.mailer.isLive(m),
      publicUrl: this.mailer.publicUrl(m),
      claimUrl: m.status === 'MANAGED' ? this.mailer.claimUrl(m) : null,
      /** Rentals in a development e-resi runs are handed over with it. */
      movesWithDevelopment: rentListing?.property?.managed?.status === 'MANAGED',
      transferredTo: m.transferredTo ?? (m.transferredToAgent ? { id: m.transferredToAgent.id, companyName: m.transferredToAgent.displayName, agent: true } : null),
      stats: { total, week },
    };
  }

  private readonly include = {
    property: { select: { id: true, slug: true, name: true, status: true, heroImageUrl: true } },
    rentListing: {
      select: {
        id: true, slug: true, name: true, status: true, heroImageUrl: true,
        property: { select: { managed: { select: { code: true, status: true } } } },
      },
    },
    transferredTo: { select: { id: true, companyName: true } },
    transferredToAgent: { select: { id: true, displayName: true } },
  } satisfies Prisma.ManagedListingInclude;

  async list(query: ListManagedDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const has = (q: string) => ({ contains: q, mode: 'insensitive' as const });
    const where: Prisma.ManagedListingWhereInput = {
      ...(query.type === 'SALE' && { propertyId: { not: null } }),
      ...(query.type === 'RENT' && { rentListingId: { not: null } }),
      ...(query.status && { status: query.status }),
      ...(query.q?.trim() && {
        OR: [
          { ownerName: has(query.q.trim()) }, { contactName: has(query.q.trim()) }, { email: has(query.q.trim()) },
          { property: { name: has(query.q.trim()) } }, { rentListing: { name: has(query.q.trim()) } },
        ],
      }),
    };
    const [rows, total, managed, transferred, opened] = await Promise.all([
      this.prisma.managedListing.findMany({
        where, include: this.include, orderBy: { createdAt: 'desc' }, skip: (page - 1) * limit, take: limit,
      }),
      this.prisma.managedListing.count({ where }),
      this.prisma.managedListing.count({ where: { status: 'MANAGED' } }),
      this.prisma.managedListing.count({ where: { status: 'TRANSFERRED' } }),
      this.prisma.managedListing.count({ where: { status: 'MANAGED', openedAt: { not: null } } }),
    ]);
    return {
      data: await Promise.all(rows.map((r) => this.shape(r))),
      counts: { managed, transferred, opened },
      meta: paginateMeta(total, page, limit),
    };
  }

  private async row(where: Prisma.ManagedListingWhereUniqueInput) {
    const m = await this.prisma.managedListing.findUnique({ where, include: this.include });
    if (!m) throw new NotFoundException('Listing not found');
    return m;
  }

  /** One listing with its recent interest and every email its owner got. */
  async get(id: string) {
    const m = await this.row({ id });
    const target = m.propertyId ? { propertyId: m.propertyId } : { rentListingId: m.rentListingId };
    const [inquiries, bookings, emails] = await Promise.all([
      this.prisma.inquiry.findMany({
        where: target, orderBy: { createdAt: 'desc' }, take: 20,
        select: { id: true, name: true, email: true, phone: true, message: true, createdAt: true },
      }),
      this.prisma.booking.findMany({
        where: target, orderBy: { createdAt: 'desc' }, take: 20,
        select: { id: true, name: true, email: true, phone: true, date: true, time: true, createdAt: true },
      }),
      this.prisma.managedListingEmail.findMany({ where: { listingId: id }, orderBy: { createdAt: 'desc' }, take: 50 }),
    ]);
    return {
      ...(await this.shape(m)),
      leads: [
        ...inquiries.map((i) => ({ ...i, kind: 'ENQUIRY' as const, note: i.message })),
        ...bookings.map((b) => ({
          id: b.id, name: b.name, email: b.email, phone: b.phone, createdAt: b.createdAt, kind: 'VIEWING' as const,
          note: `Viewing on ${b.date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} at ${b.time}`,
        })),
      ].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()).slice(0, 20),
      emails,
    };
  }

  /** The managed record behind a listing page in the admin portal. */
  async findFor(target: { propertySlug?: string; rentSlug?: string }) {
    const m = await this.prisma.managedListing.findFirst({
      where: target.propertySlug
        ? { property: { slug: target.propertySlug } }
        : { rentListing: { slug: target.rentSlug ?? '' } },
      select: { id: true },
    });
    if (!m) throw new NotFoundException('Listing not found');
    return m;
  }

  /** Developer accounts a listing can be handed to. */
  async searchDevelopers(q: string) {
    const term = { contains: q.trim(), mode: 'insensitive' as const };
    return this.prisma.developerProfile.findMany({
      where: {
        user: { isActive: true },
        ...(q.trim() && { OR: [{ companyName: term }, { user: { email: term } }, { email: term }] }),
      },
      orderBy: { createdAt: 'desc' },
      take: 12,
      select: { id: true, companyName: true, logoUrl: true, kybStatus: true, user: { select: { email: true } }, _count: { select: { properties: true } } },
    });
  }

  // ─── Admin: write ─────────────────────────────────────────────────────────

  private assertManaged(m: { status: string }) {
    if (m.status !== 'MANAGED') throw new BadRequestException('This listing has already been handed over');
  }

  async update(id: string, dto: UpdateManagedContactDto) {
    const m = await this.row({ id });
    this.assertManaged(m);
    const data = contactData(dto);
    if (data.ownerName === '') throw new BadRequestException('Enter the name of the developer or landlord');
    const after = { email: m.email, phone: m.phone, whatsapp: m.whatsapp, ...data };
    if (!after.email && !after.phone && !after.whatsapp) {
      throw new BadRequestException('Keep an email or phone number for the developer or landlord');
    }
    const newEmail = data.email !== undefined && data.email !== m.email;
    await this.prisma.$transaction(async (tx) => {
      await tx.managedListing.update({
        where: { id },
        data: {
          ...data,
          // A different person: the old address must not be able to claim it,
          // and the new one has not opted out or been told anything yet.
          ...(newEmail && { code: claimCode(), unsubscribedAt: null, listedEmailAt: null, openedAt: null, openCount: 0 }),
        },
      });
      if (m.propertyId && data.ownerName) {
        await tx.property.update({ where: { id: m.propertyId }, data: { developerName: data.ownerName } });
      }
      // Rentals in the same development for the same person follow along:
      // their emails carry the development's claim link.
      if (m.propertyId) {
        const { notes: _notes, ...shared } = data;
        const rentals = await tx.managedListing.findMany({
          where: { status: 'MANAGED', email: m.email, rentListing: { propertyId: m.propertyId } }, select: { id: true },
        });
        for (const r of rentals) {
          await tx.managedListing.update({
            where: { id: r.id }, data: { ...shared, ...(newEmail && { code: claimCode(), unsubscribedAt: null }) },
          });
        }
      }
    });
    if (newEmail && data.email) void this.mailer.sendListed(id);
    return this.get(id);
  }

  /** Put it live (developments start as drafts) and tell the owner. */
  async publish(id: string) {
    const m = await this.row({ id });
    this.assertManaged(m);
    if (m.property && ['DRAFT', 'ARCHIVED', 'PAUSED', 'PENDING_PAYMENT'].includes(m.property.status)) {
      await this.prisma.property.update({ where: { id: m.property.id }, data: { status: 'ACTIVE', reviewedAt: new Date(), reviewNotes: null } });
    }
    if (m.rentListing?.status === 'ARCHIVED') {
      await this.prisma.rentListing.update({ where: { id: m.rentListing.id }, data: { status: 'AVAILABLE' } });
    }
    // Detached: a slow mail provider must not hold up publishing.
    void this.mailer.sendListed(id).catch((e) => this.logger.error(`Listed ${id}: ${(e as Error).message}`));
    return this.shape(await this.row({ id }));
  }

  async sendEmail(id: string, kind: SendOwnerEmailDto['kind']) {
    const m = await this.row({ id });
    this.assertManaged(m);
    if (!m.email) throw new BadRequestException('Add an email for the owner first');
    if (m.unsubscribedAt) throw new BadRequestException('The owner asked to stop these emails');
    if (!m.emailsEnabled) throw new BadRequestException('Emails are switched off for this listing');
    if (!this.mailer.isLive(m)) throw new BadRequestException('Publish the listing first');
    const ok = kind === 'LISTED' ? await this.mailer.sendListed(id, true) : await this.mailer.sendWeekly(id);
    if (!ok) throw new BadRequestException('The email could not be sent. Check the address and try again.');
    return this.get(id);
  }

  // ─── Handover ─────────────────────────────────────────────────────────────

  /** A rental inside a managed development is handed over with it. */
  private async rootOf(m: ManagedRow): Promise<ManagedRow> {
    const parent = m.rentListing?.property?.managed;
    if (parent?.status !== 'MANAGED') return m;
    return this.row({ code: parent.code });
  }

  /**
   * Make a listing an ordinary one of this developer's. Its rentals, leads
   * and open chats move with it, then its listing fee starts as theirs.
   */
  private async handOver(start: ManagedRow, to: Taker) {
    const m = await this.rootOf(start);
    this.assertManaged(m);
    const acct = to.kind === 'DEVELOPER'
      ? await this.prisma.developerProfile.findUnique({ where: { id: to.id }, select: { id: true, userId: true, companyName: true, user: { select: { isActive: true } } } })
        .then((d) => d && { id: d.id, userId: d.userId, name: d.companyName, active: d.user.isActive })
      : await this.prisma.agentProfile.findUnique({ where: { id: to.id }, select: { id: true, userId: true, displayName: true, user: { select: { isActive: true } } } })
        .then((d) => d && { id: d.id, userId: d.userId, name: d.displayName, active: d.user.isActive });
    if (!acct) throw new NotFoundException(to.kind === 'DEVELOPER' ? 'Developer account not found' : 'Agent account not found');
    if (!acct.active) throw new BadRequestException('That account is suspended');

    const unowned = { developerId: null, listedByAgentId: null };
    const done = {
      status: 'TRANSFERRED' as const, transferredAt: new Date(),
      ...(to.kind === 'DEVELOPER' ? { transferredToId: acct.id } : { transferredToAgentId: acct.id }),
    };
    // Who the listing belongs to from now on: a developer, or the agency/agent letting or selling it.
    const saleOwner = to.kind === 'DEVELOPER' ? { developerId: acct.id, developerName: null } : { listedByAgentId: acct.id };
    const rentOwner = to.kind === 'DEVELOPER'
      ? { developerId: acct.id }
      : { listedByAgentId: acct.id, managerKind: 'AGENT' as const, managingAgentId: acct.id };

    await this.prisma.$transaction(async (tx) => {
      // Guarded on status, so two people using the link at once can't both win.
      const won = await tx.managedListing.updateMany({ where: { id: m.id, status: 'MANAGED' }, data: done });
      if (!won.count) throw new ConflictException('This listing has already been handed over');

      let rentIds: string[] = [];
      if (m.propertyId) {
        const moved = await tx.property.updateMany({
          where: { id: m.propertyId, ...unowned },
          data: {
            ...saleOwner,
            // Nothing was billed while e-resi ran it: start from a clean slate.
            listingPlan: null, listingPaidThrough: null, listingOneTimePaidAt: null,
            listingGraceEndsAt: null, listingPendingPlan: null, listingPendingPlanAt: null, listingInvoiceId: null,
          },
        });
        if (!moved.count) throw new ConflictException('This listing already belongs to another account');
        rentIds = (await tx.rentListing.findMany({
          where: { propertyId: m.propertyId, ...unowned }, select: { id: true },
        })).map((r) => r.id);
      } else {
        rentIds = [m.rentListingId!];
      }
      if (rentIds.length) {
        const moved = await tx.rentListing.updateMany({ where: { id: { in: rentIds }, ...unowned }, data: rentOwner });
        if (!m.propertyId && !moved.count) throw new ConflictException('This listing already belongs to another account');
        await tx.managedListing.updateMany({ where: { rentListingId: { in: rentIds }, status: 'MANAGED' }, data: done });
      }

      // Chats the team was answering continue with the new owner.
      await tx.conversation.updateMany({
        where: {
          OR: [...(m.propertyId ? [{ propertyId: m.propertyId }] : []), { rentListingId: { in: rentIds } }],
          agentId: null, counterparty: { role: UserRole.ADMIN }, initiatorId: { not: acct.userId },
        },
        data: { counterpartyId: acct.userId },
      });
    });

    // The handover stands even if billing hiccups; an unbilled listing is
    // something the team can fix, losing the transfer is not.
    let billing: Awaited<ReturnType<ListingPlanService['onHandedOver']>> = null;
    if (m.propertyId) {
      billing = await this.plans.onHandedOver(m.propertyId).catch((e) => {
        this.logger.error(`Listing fee after handover of ${m.propertyId}: ${(e as Error).message}`);
        return null;
      });
    }
    const name = this.mailer.nameOf(m);
    const portal = to.kind === 'DEVELOPER' ? '/dashboard' : '/agent';
    const path = m.property
      ? (to.kind === 'DEVELOPER' ? `/dashboard/properties/${m.property.slug}` : `/agent/listings/${m.property.slug}`)
      : `${portal}/rentals/${m.rentListing!.slug}`;
    return { id: m.id, name, path, billing, owner: { userId: acct.userId, name: acct.name } };
  }

  /** The team hands it to an account that already exists. */
  async transfer(id: string, to: { developerId?: string; agentId?: string }) {
    const taker: Taker = to.agentId ? { kind: 'AGENT', id: to.agentId } : { kind: 'DEVELOPER', id: to.developerId ?? '' };
    if (!taker.id) throw new BadRequestException('Choose the account taking it over');
    const r = await this.handOver(await this.row({ id }), taker);
    void this.events.listingHandedOver(r.owner.userId, r.name, r.path, this.billingNote(r.billing));
    return { ...(await this.get(r.id)), handedOverTo: r.owner.name, name: r.name };
  }

  private billingNote(b: Awaited<ReturnType<ListingPlanService['onHandedOver']>>) {
    if (!b || b.state === 'FREE' || b.state === 'NOT_LIVE') return '';
    return b.state === 'PAID'
      ? ' Its listing fee was charged to your saved card.'
      : ` Its listing fee of ${b.currency} ${b.amount.toLocaleString()} ${b.plan === 'ONE_TIME' ? '(one-time)' : 'a month'} is now due; pay it within ${b.graceDays} days to keep it live.`;
  }

  // ─── The owner's side: the claim link ─────────────────────────────────────

  private async byCode(code: string) {
    const m = await this.prisma.managedListing.findUnique({ where: { code }, include: this.include });
    if (!m) throw new NotFoundException('This link is no longer valid');
    return m;
  }

  /** What the claim page shows. Link-preview crawlers pass count = false. */
  async open(code: string, count = true) {
    const m = await this.byCode(code);
    const claimed = m.status === 'TRANSFERRED';
    if (count && !claimed) {
      await this.prisma.managedListing.update({
        where: { id: m.id }, data: { openCount: { increment: 1 }, ...(!m.openedAt && { openedAt: new Date() }) },
      }).catch(() => undefined);
    }
    const target = m.property ?? m.rentListing!;
    const cfg = m.property ? await this.plans.config() : null;
    // The fee they would pay: a developer's, or an agency's or agent's.
    const agentFee = cfg && agentSide(m.ownerKind) ? (() => {
      const k = m.ownerKind === 'AGENCY' ? 'company' : 'individual';
      return cfg.agent.enabled ? { amount: cfg.agent.plan === 'ONE_TIME' ? cfg.agent.oneTime[k] : cfg.agent.monthly[k], plan: cfg.agent.plan } : null;
    })() : undefined;
    const devFee = cfg?.developer.enabled ? { amount: cfg.developer.plan === 'ONE_TIME' ? cfg.developer.oneTime : cfg.developer.monthly, plan: cfg.developer.plan } : null;
    const picked = agentFee === undefined ? devFee : agentFee;
    const fee = cfg && picked ? { ...picked, currency: cfg.currency, graceDays: cfg.graceDays } : null;
    const base = {
      type: m.property ? ('SALE' as const) : ('RENT' as const),
      ownerKind: m.ownerKind,
      /** Which account type takes it: an agent account for agencies and agents. */
      account: agentSide(m.ownerKind) ? ('AGENT' as const) : ('DEVELOPER' as const),
      claimed,
      name: target.name,
      heroImageUrl: target.heroImageUrl,
      publicUrl: this.mailer.publicUrl(m),
      live: this.mailer.isLive(m),
    };
    // A used link is not a secret any more: give away nothing personal.
    if (claimed) return { ...base, owner: null, stats: null, showcase: null, fee: null, unsubscribed: true };
    return {
      ...base,
      owner: { ownerName: m.ownerName, contactName: m.contactName, email: m.email, phone: m.phone, logoUrl: m.logoUrl },
      stats: await this.mailer.stats(m),
      showcase: await this.assistant.showcase(m),
      fee: fee && fee.amount > 0 ? fee : null,
      unsubscribed: !!m.unsubscribedAt || !m.email,
    };
  }

  /** The claim page's guide answers a question; null means the page answers from its own list. */
  async ask(code: string, question: string, lang: string, history: { q: string; a: string }[]) {
    const v = await this.open(code, false);
    if (v.claimed || !v.showcase) return { answer: null };
    const answer = await this.assistant.ask(code, {
      name: v.name, type: v.type, ownerKind: v.ownerKind, live: v.live,
      firstName: v.owner?.contactName?.split(' ')[0] ?? null, company: v.owner?.ownerName ?? null,
      showcase: v.showcase, stats: v.stats, fee: v.fee,
    }, question, lang, history);
    return { answer };
  }

  /** Create a developer account from the link and take the listing over. */
  async signup(code: string, dto: ClaimSignupDto, res: Response) {
    const m = await this.byCode(code);
    this.assertManaged(m);
    const email = dto.email.trim().toLowerCase();
    if (await this.prisma.user.findUnique({ where: { email }, select: { id: true } })) {
      throw new ConflictException('An account with this email already exists. Sign in to take over the listing.');
    }
    if (dto.phone && await this.prisma.user.findFirst({ where: { phone: dto.phone }, select: { id: true } })) {
      throw new ConflictException('Phone number already registered');
    }
    const password = await bcrypt.hash(dto.password, 12);
    const now = new Date();
    // Like a partner invite, the link is the verification: the team chose
    // this person and sent it to them.
    const asAgent = agentSide(m.ownerKind);
    const name = dto.name?.trim() || m.ownerName;
    const user = await this.prisma.user.create({
      data: {
        email, password, firstName: dto.firstName.trim(), lastName: dto.lastName.trim(),
        phone: dto.phone || undefined, role: asAgent ? UserRole.AGENT : UserRole.DEVELOPER, emailVerified: true,
        ...(asAgent ? {
          agentProfile: {
            create: {
              kind: m.ownerKind === 'AGENCY' ? 'COMPANY' : 'INDIVIDUAL',
              displayName: name, specialties: SPECIALTIES,
              logoUrl: m.ownerKind === 'AGENCY' ? m.logoUrl : null, photoUrl: m.ownerKind === 'AGENT' ? m.logoUrl : null,
              bio: m.about, website: m.website, phone: dto.phone || m.phone, whatsapp: m.whatsapp?.replace(/\D/g, '') || null, email,
              // The link is the verification, as with a partner invite.
              kybStatus: KybStatus.APPROVED, kybReviewedAt: now, kybReviewedBy: m.createdById, isListed: true,
            },
          },
        } : {
          developerProfile: {
            create: {
              companyName: name,
              logoUrl: m.logoUrl, description: m.about, website: m.website,
              phone: dto.phone || m.phone, whatsapp: m.whatsapp?.replace(/\D/g, '') || null, email,
              kybStatus: KybStatus.APPROVED, kybReviewedAt: now, kybReviewedBy: m.createdById,
              onboardingSubmittedAt: now, onboarding: { via: 'managed-listing', managedListingId: m.id },
            },
          },
        }),
      },
      include: { developerProfile: { select: { id: true } }, agentProfile: { select: { id: true } } },
    });
    const { developerProfile, agentProfile, ...account } = user;
    let next = '/dashboard';
    try {
      next = (await this.claimFor(m, asAgent ? { kind: 'AGENT', id: agentProfile!.id } : { kind: 'DEVELOPER', id: developerProfile!.id })).next;
    } catch (e) {
      // Someone else took it in the same moment: don't leave a stray account.
      await this.prisma.user.delete({ where: { id: user.id } }).catch(() => undefined);
      throw e;
    }
    const session = await this.auth.issueSession(account, res);
    return { ...session, next };
  }

  /** A signed-in developer takes the listing into the account they have. */
  async claim(code: string, user: { id: string; role: UserRole; staff?: unknown }) {
    // Taking a listing on can start a fee, so it is the account owner's call.
    if (user.staff) throw new ForbiddenException('Ask the account owner to take over this listing');
    const m = await this.byCode(code);
    if (agentSide(m.ownerKind)) {
      const agent = await this.prisma.agentProfile.findUnique({ where: { userId: user.id }, select: { id: true } });
      if (user.role !== UserRole.AGENT || !agent) {
        throw new ForbiddenException('Sign in with your agent or agency account, or create one from this page');
      }
      return this.claimFor(m, { kind: 'AGENT', id: agent.id });
    }
    const dev = await this.prisma.developerProfile.findUnique({ where: { userId: user.id }, select: { id: true } });
    if (user.role !== UserRole.DEVELOPER || !dev) {
      throw new ForbiddenException('Sign in with a developer account, or create one from this page');
    }
    return this.claimFor(m, { kind: 'DEVELOPER', id: dev.id });
  }

  private async claimFor(m: ManagedRow, to: Taker) {
    const r = await this.handOver(m, to);
    void this.events.listingHandedOver(r.owner.userId, r.name, r.path, this.billingNote(r.billing));
    void this.events.managedListingClaimed(r.name, r.owner.name, r.id);
    return { next: r.path, name: r.name };
  }

  /** Stop every owner email to this address, not only this listing's. */
  async unsubscribe(code: string) {
    const m = await this.byCode(code);
    await this.prisma.managedListing.updateMany({
      where: m.email ? { email: m.email, unsubscribedAt: null } : { id: m.id },
      data: { unsubscribedAt: new Date() },
    });
    return { message: 'You will not get any more emails about this listing' };
  }
}
