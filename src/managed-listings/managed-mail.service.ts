import { Injectable, Logger } from '@nestjs/common';
import { demoUrl, OWNER_AUTO_KINDS, TOUR, TOUR_START_DAYS, type TourKind } from './claim-tour.js';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import { Prisma } from '@prisma/client';
import { resolveAppUrl } from '../common/app-url.js';
import { renderListingUpdate } from '../mail/templates/document.js';
import { MailService } from '../mail/mail.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** View counts worth an email of their own. */
const MILESTONES = [25, 50, 100, 250, 500, 1000, 2500, 5000, 10_000, 25_000, 50_000, 100_000];
/** At most this many "someone is interested" emails per listing per day. */
const LEAD_EMAILS_PER_DAY = 5;
const DAY = 86_400_000;
const LIVE_PROPERTY = ['ACTIVE', 'OFF_PLAN', 'SOLD_OUT'];

export type ClaimKind = 'REMINDER' | 'UNFINISHED' | TourKind;
export type OwnerEmailKind = 'LISTED' | 'WEEKLY' | 'MILESTONE' | 'LEAD' | 'VIEWER' | ClaimKind;
export interface ClaimCopy { subject: string; heading: string; body: string; ctaLabel?: string | null; cooldownDays: number; maxPerPerson: number | null }
export type LeadKind = 'INQUIRY' | 'BOOKING' | 'CHAT' | 'VIEWER';

const INCLUDE = {
  property: { select: { id: true, slug: true, name: true, status: true, heroImageUrl: true } },
  rentListing: {
    select: {
      id: true, slug: true, name: true, status: true, heroImageUrl: true,
      property: { select: { managed: { select: { code: true, status: true } } } },
    },
  },
} satisfies Prisma.ManagedListingInclude;

export type ManagedRow = Prisma.ManagedListingGetPayload<{ include: typeof INCLUDE }>;

export interface ListingStats {
  views: number; visitors: number; enquiries: number; viewings: number; contactTaps: number;
}

/**
 * Emails to the owner of a listing e-resi runs for them: that it is live,
 * then what it is doing. Each one ends at their claim link, where they sign
 * up and take it over. They stop on handover or when the owner opts out.
 */
@Injectable()
export class ManagedMailService {
  private readonly logger = new Logger(ManagedMailService.name);
  private readonly appUrl: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    private readonly notifications: NotificationsService,
    config: ConfigService,
  ) {
    this.appUrl = resolveAppUrl(config);
  }

  // ─── Shape ────────────────────────────────────────────────────────────────

  load(id: string): Promise<ManagedRow | null> {
    return this.prisma.managedListing.findUnique({ where: { id }, include: INCLUDE });
  }

  nameOf(m: ManagedRow) { return m.property?.name ?? m.rentListing?.name ?? 'your property'; }

  publicUrl(m: ManagedRow) {
    return m.property ? `${this.appUrl}/${m.property.slug}` : `${this.appUrl}/rent/${m.rentListing?.slug}`;
  }

  /** Rentals inside a development e-resi also runs are handed over with it. */
  claimUrl(m: ManagedRow) {
    const parent = m.rentListing?.property?.managed;
    return `${this.appUrl}/claim/${parent?.status === 'MANAGED' ? parent.code : m.code}`;
  }

  isLive(m: ManagedRow) {
    return m.property ? LIVE_PROPERTY.includes(m.property.status) : !!m.rentListing && m.rentListing.status !== 'ARCHIVED';
  }

  private canEmail(m: ManagedRow) {
    return m.status === 'MANAGED' && m.emailsEnabled && !m.unsubscribedAt && !!m.email;
  }

  /** Numbers for one listing. The team's own visits are not traction. */
  async stats(m: { propertyId: string | null; rentListingId: string | null }, since?: Date): Promise<ListingStats> {
    const target = m.propertyId ? { propertyId: m.propertyId } : { rentListingId: m.rentListingId };
    const when = since ? { createdAt: { gte: since } } : {};
    const visitors = { OR: [{ userId: null }, { user: { role: { not: 'ADMIN' as const } } }] };
    const [views, sessions, contactTaps, enquiries, viewings] = await Promise.all([
      this.prisma.analyticsEvent.count({ where: { ...target, ...when, ...visitors, type: 'PAGE_VIEW' } }),
      this.prisma.analyticsEvent.groupBy({ by: ['sessionId'], where: { ...target, ...when, ...visitors, type: 'PAGE_VIEW' } }),
      this.prisma.analyticsEvent.count({ where: { ...target, ...when, ...visitors, type: 'CONTACT_CLICK' } }),
      this.prisma.inquiry.count({ where: { ...target, ...when } }),
      this.prisma.booking.count({ where: { ...target, ...when } }),
    ]);
    return { views, visitors: sessions.length, enquiries, viewings, contactTaps };
  }

  // ─── Sending ──────────────────────────────────────────────────────────────

  /** What an owner email shows: words, numbers, the claim button and the way to stop them. */
  private params(m: ManagedRow, p: { heading: string; paragraphs: string[]; stats?: ListingStats; image?: string; ctaLabel?: string }) {
    const rent = !!m.rentListing;
    const first = m.contactName?.trim().split(/\s+/)[0] ?? m.ownerName;
    const claim = this.claimUrl(m);
    const hero = m.property?.heroImageUrl ?? m.rentListing?.heroImageUrl;
    const n = (v: number) => v.toLocaleString('en-KE');
    return {
      heading: p.heading,
      greeting: `Hi ${first},`,
      paragraphs: p.paragraphs,
      imageUrl: p.image ?? (hero && /^https:\/\//.test(hero) ? hero : null),
      stats: p.stats && [
        { label: 'Views', value: n(p.stats.views) },
        { label: 'Visitors', value: n(p.stats.visitors) },
        { label: 'Enquiries', value: n(p.stats.enquiries) },
        { label: 'Viewing requests', value: n(p.stats.viewings) },
      ],
      cta: { label: p.ctaLabel || 'Sign up and manage it', url: claim },
      secondaryCta: { label: `See the ${rent ? 'rental' : 'property'} on e-resi`, url: this.publicUrl(m) },
      footnote: `You're getting this because the e-resi team listed ${this.nameOf(m)} with you as the contact. `
        + 'If that is a mistake, contact us on e-resi.com and we will correct it.',
      unsubscribeUrl: `${this.appUrl}/claim/${m.code}?stop=1`,
    };
  }

  private async send(m: ManagedRow, kind: OwnerEmailKind, p: {
    subject: string; heading: string; paragraphs: string[]; stats?: ListingStats; image?: string; ctaLabel?: string;
  }): Promise<boolean> {
    const params = this.params(m, p);
    const ok = await this.mail.sendListingUpdate(m.email!, p.subject, params);
    // Kept without the owner's stop link, so reading it in admin can't unsubscribe them.
    const html = renderListingUpdate({ ...params, unsubscribeUrl: '#' });
    await this.prisma.managedListingEmail.create({
      data: { listingId: m.id, kind, subject: p.subject, sentTo: m.email!, ok, html },
    }).catch((e) => this.logger.error(`Log ${kind} for ${m.id}: ${(e as Error).message}`));
    return ok;
  }

  /**
   * "Your property has been listed on e-resi." Sent once, the moment it is
   * live; `again` is the team resending it by hand.
   */
  async sendListed(id: string, again = false): Promise<boolean> {
    const m = await this.load(id);
    if (!m || !this.canEmail(m) || !this.isLive(m)) return false;
    // Claimed before sending, so publish and the catch-up run can't both send it.
    const won = await this.prisma.managedListing.updateMany({
      where: { id, ...(again ? {} : { listedEmailAt: null }) }, data: { listedEmailAt: new Date() },
    });
    if (!won.count) return false;

    const name = this.nameOf(m);
    const rent = !!m.rentListing;
    const ok = await this.send(m, 'LISTED', {
      subject: `Your property ${name} has been listed on e-resi`,
      heading: `Your property ${name} has been listed on e-resi`,
      paragraphs: rent
        ? [
          'It is live now. Tenants can see its photos, rent and details, ask questions and request viewings.',
          'Sign up to manage it yourself and find a tenant 100x faster through e-resi. You can update the rent and photos, reply to tenants and confirm viewings from one place.',
        ]
        : [
          'It is live now, on its own page. Buyers can explore it, ask questions and request viewings.',
          'Sign up to manage it yourself and sell it 100x faster through e-resi. You can update prices and units, reply to buyers and see exactly who is interested.',
        ],
    });
    if (!ok && !again) await this.prisma.managedListing.update({ where: { id }, data: { listedEmailAt: m.listedEmailAt } });
    return ok;
  }

  /** What the last seven days looked like. */
  async sendWeekly(id: string): Promise<boolean> {
    const m = await this.load(id);
    if (!m || !this.canEmail(m) || !this.isLive(m)) return false;
    const [week, total] = await Promise.all([this.stats(m, new Date(Date.now() - 7 * DAY)), this.stats(m)]);
    const name = this.nameOf(m);
    const who = m.rentListing ? 'tenants' : 'buyers';
    const people = `${week.views.toLocaleString('en-KE')} view${week.views === 1 ? '' : 's'}`;
    const ok = await this.send(m, 'WEEKLY', {
      subject: `${name} got ${people} on e-resi this week`,
      heading: `${name} got ${people} this week`,
      paragraphs: [
        `Here is how your property did on e-resi over the last 7 days. It has ${total.views.toLocaleString('en-KE')} view${total.views === 1 ? '' : 's'} in total since we listed it.`,
        week.enquiries + week.viewings > 0
          ? `Real ${who} are getting in touch. Sign up to see who they are, reply to them and continue managing your property yourself.`
          : `Sign up to continue managing your property yourself, and turn these visits into ${who}.`,
      ],
      stats: week,
    });
    if (ok) await this.prisma.managedListing.update({ where: { id }, data: { lastDigestAt: new Date() } });
    return ok;
  }

  private async sendMilestone(m: ManagedRow, milestone: number, stats: ListingStats) {
    const name = this.nameOf(m);
    return this.send(m, 'MILESTONE', {
      subject: `${name} has passed ${milestone.toLocaleString('en-KE')} views on e-resi`,
      heading: `${name} has passed ${milestone.toLocaleString('en-KE')} views`,
      paragraphs: [
        'Your property is getting real attention on e-resi. These are its numbers so far.',
        'Sign up to continue managing it yourself while interest is high. Every enquiry it has received is kept for you.',
      ],
      stats,
    });
  }

  /**
   * Someone showed interest in a listing e-resi runs. The owner hears by
   * email; the person's details wait in the account they take over. Does
   * nothing for any other listing, and never throws.
   */
  async lead(target: { propertyId?: string | null; rentListingId?: string | null }, kind: LeadKind, visitorName: string) {
    try {
      // A rental's leads belong to the rental, even when it sits in a development.
      const m = await this.prisma.managedListing.findFirst({
        where: { status: 'MANAGED', ...(target.rentListingId ? { rentListingId: target.rentListingId } : { propertyId: target.propertyId ?? '' }) },
        include: INCLUDE,
      });
      if (!m) return;
      const name = this.nameOf(m);

      // Enquiries and bookings already notify every admin; these two do not.
      if ((kind === 'VIEWER' || kind === 'CHAT') && m.createdById) {
        await this.notifications.createNotification(
          m.createdById, 'GENERAL',
          kind === 'CHAT' ? `New message about ${name}` : `New lead: ${visitorName}`,
          kind === 'CHAT' ? `${visitorName} started a chat about ${name}.` : `${visitorName} opened ${name}.`,
          m.id, 'ManagedListing', kind === 'CHAT' ? '/admin/listings/messages' : `/admin/listings/${m.id}`,
        ).catch(() => undefined);
      }

      if (!this.canEmail(m) || !this.isLive(m)) return;
      const emailKind: OwnerEmailKind = kind === 'VIEWER' ? 'VIEWER' : 'LEAD';
      const today = await this.prisma.managedListingEmail.count({
        where: { listingId: m.id, kind: emailKind, createdAt: { gte: new Date(Date.now() - DAY) } },
      });
      if (today >= (kind === 'VIEWER' ? 1 : LEAD_EMAILS_PER_DAY)) return;

      const who = m.rentListing ? 'tenant' : 'buyer';
      const what = {
        INQUIRY: [`A ${who} is asking about ${name}`, `A ${who} just sent an enquiry about your property on e-resi.`],
        BOOKING: [`A ${who} wants to view ${name}`, `A ${who} just requested a viewing of your property on e-resi.`],
        CHAT: [`A ${who} messaged about ${name}`, `A ${who} just started a chat about your property on e-resi.`],
        VIEWER: [`A registered ${who} is looking at ${name}`, `A signed-in ${who} just opened your property on e-resi.`],
      }[kind];
      await this.send(m, emailKind, {
        subject: what[0],
        heading: what[0],
        paragraphs: [
          what[1],
          'Sign up to see who it is, reply to them and continue managing your property yourself. Until then our team looks after it for you.',
        ],
        stats: await this.stats(m),
      });
    } catch (e) {
      this.logger.error(`Lead on managed listing: ${(e as Error).message}`);
    }
  }

  // ─── Claim reminders (sent one at a time by Emails → Automatic) ─────────

  /** {{name}} and friends for a reminder, from the listing's real numbers. */
  private async claimVars(m: ManagedRow) {
    const stats = await this.stats(m);
    const since = m.listedEmailAt ?? m.createdAt;
    const days = Math.max(1, Math.floor((Date.now() - since.getTime()) / DAY));
    const ago = days >= 14 ? `${Math.floor(days / 7)} weeks` : `${days} day${days === 1 ? '' : 's'}`;
    const who = m.rentListing ? 'tenants' : 'buyers';
    const n = (v: number, one: string, many: string) => `${v.toLocaleString('en-KE')} ${v === 1 ? one : many}`;
    const bits = [stats.views && n(stats.views, 'view', 'views'), stats.enquiries && n(stats.enquiries, 'enquiry', 'enquiries'), stats.viewings && n(stats.viewings, 'viewing request', 'viewing requests')].filter(Boolean) as string[];
    const activity = bits.length
      ? `Since we listed it ${ago} ago, it has had ${bits.length > 1 ? `${bits.slice(0, -1).join(', ')} and ${bits.at(-1)}` : bits[0]}.`
      : `It has been live on e-resi for ${ago}, ready for ${who} to find.`;
    return {
      stats, active: stats.views + stats.enquiries + stats.viewings > 0,
      vars: { name: this.nameOf(m), firstName: m.contactName?.trim().split(/\s+/)[0] ?? m.ownerName, company: m.ownerName, who, since: ago, views: stats.views.toLocaleString('en-KE'), activity },
    };
  }

  private fillCopy(text: string, vars: Record<string, string>) {
    return text.replace(/\{\{\s*(\w+)\s*\}\}/g, (all, k: string) => vars[k] ?? all);
  }

  /**
   * Listings whose owner may get a reminder now, with the kinds that fit, most
   * useful first. Owners who opened their claim link get the "nearly there"
   * one; everyone gets at most `max` reminders, `cooldownDays` apart, never
   * within two days of any other e-resi email about the listing.
   */
  async claimCandidates(rules: Partial<Record<ClaimKind, ClaimCopy>>): Promise<{ id: string; kinds: ClaimKind[]; label: string }[]> {
    const rows = await this.prisma.managedListing.findMany({
      where: { ...this.reachable, listedEmailAt: { not: null } },
      include: { ...INCLUDE, emails: { where: { ok: true }, select: { kind: true, createdAt: true }, orderBy: { createdAt: 'desc' }, take: 60 } },
      orderBy: { createdAt: 'asc' }, take: 1000,
    });
    const now = Date.now();
    const out: { id: string; kinds: ClaimKind[]; label: string }[] = [];
    // One owner may have several listings: their newest email about any of them counts, and one reminder per round.
    const lastTo = new Map<string, number>();
    for (const m of rows) {
      const k = m.email!.toLowerCase(); const t = m.emails[0]?.createdAt.getTime() ?? 0;
      if (t > (lastTo.get(k) ?? 0)) lastTo.set(k, t);
    }
    // Tour emails already sent to each address, whichever listing they were about.
    const tours = new Map<string, { kinds: Set<string>; last: number }>();
    for (const m of rows) {
      const k = m.email!.toLowerCase();
      for (const e of m.emails) {
        if (!e.kind.startsWith('TOUR_')) continue;
        const t = tours.get(k) ?? { kinds: new Set<string>(), last: 0 };
        t.kinds.add(e.kind); t.last = Math.max(t.last, e.createdAt.getTime()); tours.set(k, t);
      }
    }
    const queued = new Set<string>();
    for (const m of rows) {
      if (!this.isLive(m)) continue;
      // A rental inside a development e-resi also runs is claimed together with it.
      if (m.rentListing?.property?.managed?.status === 'MANAGED') continue;
      const address = m.email!.toLowerCase();
      if (queued.has(address) || now - (lastTo.get(address) ?? 0) < 2 * DAY) continue;
      const kinds: ClaimKind[] = [];
      const fits = (kind: ClaimKind) => {
        const rule = rules[kind]; if (!rule) return false;
        const sent = m.emails.filter((e) => e.kind === kind);
        if (rule.maxPerPerson !== null && sent.length >= rule.maxPerPerson) return false;
        return !sent[0] || now - sent[0].createdAt.getTime() >= rule.cooldownDays * DAY;
      };
      const opened = m.openedAt?.getTime() ?? 0;
      if (opened && now - opened >= DAY && now - opened <= 30 * DAY && fits('UNFINISHED')) kinds.push('UNFINISHED');
      const listed = m.listedEmailAt!.getTime();
      // The feature tour: the next one this owner hasn't had (about any of their listings), days apart.
      if (now - listed >= TOUR_START_DAYS * DAY) {
        const had = tours.get(address);
        const step = TOUR.find((t) => (t.owners as readonly string[]).includes(m.ownerKind) && (m.rentListing ? t.rent : t.sale) && rules[t.kind] && !had?.kinds.has(t.kind));
        if (step && now - (had?.last ?? 0) >= rules[step.kind]!.cooldownDays * DAY) kinds.push(step.kind);
      }
      const lastNudge = m.emails.find((e) => e.kind === 'REMINDER' || e.kind === 'LISTED')?.createdAt.getTime() ?? listed;
      const cooldown = (rules.REMINDER?.cooldownDays ?? 10) * DAY;
      if (now - listed >= 7 * DAY && now - lastNudge >= Math.min(cooldown, 7 * DAY) && now - opened >= 3 * DAY && fits('REMINDER')) kinds.push('REMINDER');
      if (kinds.length) { out.push({ id: m.id, kinds, label: `${this.nameOf(m)} (${m.ownerName})` }); queued.add(address); }
    }
    return out;
  }

  /** Checks again and sends one reminder. True when it went out. */
  async sendClaimReminder(id: string, kind: ClaimKind, copy: ClaimCopy): Promise<boolean> {
    const m = await this.load(id);
    if (!m || !this.canEmail(m) || !this.isLive(m)) return false;
    const { stats, active, vars } = await this.claimVars(m);
    const step = TOUR.find((t) => t.kind === kind);
    return this.send(m, kind, {
      subject: this.fillCopy(copy.subject, vars), heading: this.fillCopy(copy.heading, vars),
      paragraphs: this.fillCopy(copy.body, vars).split(/\n{2,}/).map((x) => x.trim()).filter(Boolean),
      // A tour email shows the feature, not the numbers.
      ...(step ? { image: demoUrl(step.demo) } : active && { stats }),
      ...(copy.ctaLabel && { ctaLabel: this.fillCopy(copy.ctaLabel, vars) }),
    });
  }

  /** The email as one owner would get it, for the admin preview; an example when there are none. */
  async previewClaimReminder(copy: Pick<ClaimCopy, 'subject' | 'heading' | 'body' | 'ctaLabel'>, id?: string, kind?: ClaimKind) {
    const step = TOUR.find((t) => t.kind === kind);
    const m = id ? await this.load(id) : await this.prisma.managedListing.findFirst({ where: { status: 'MANAGED', listedEmailAt: { not: null } }, include: INCLUDE, orderBy: { listedEmailAt: 'asc' } });
    const example = { name: 'Riverside Gardens', firstName: 'Amina', company: 'Amina Homes', who: 'buyers', since: '3 weeks', views: '312', activity: 'Since we listed it 3 weeks ago, it has had 312 views, 4 enquiries and 2 viewing requests.' };
    const sample: ListingStats = { views: 312, visitors: 205, enquiries: 4, viewings: 2, contactTaps: 9 };
    if (!m) {
      return {
        real: false, name: 'Riverside Gardens (example)', subject: this.fillCopy(copy.subject, example),
        html: renderListingUpdate({
          heading: this.fillCopy(copy.heading, example), greeting: 'Hi Amina,', paragraphs: this.fillCopy(copy.body, example).split(/\n{2,}/),
          imageUrl: step ? demoUrl(step.demo) : null,
          stats: step ? undefined : [{ label: 'Views', value: '312' }, { label: 'Visitors', value: '205' }, { label: 'Enquiries', value: '4' }, { label: 'Viewing requests', value: '2' }],
          cta: { label: copy.ctaLabel ? this.fillCopy(copy.ctaLabel, example) : 'Sign up and manage it', url: `${this.appUrl}/claim/example` }, secondaryCta: { label: 'See the property on e-resi', url: this.appUrl },
          footnote: 'You’re getting this because the e-resi team listed Riverside Gardens with you as the contact.', unsubscribeUrl: '#',
        }),
        sample,
      };
    }
    const { stats, active, vars } = await this.claimVars(m);
    return {
      real: true, name: `${this.nameOf(m)} (${m.ownerName})`, subject: this.fillCopy(copy.subject, vars),
      html: renderListingUpdate(this.params(m, {
        heading: this.fillCopy(copy.heading, vars), paragraphs: this.fillCopy(copy.body, vars).split(/\n{2,}/).filter(Boolean),
        ...(step ? { image: demoUrl(step.demo) } : active && { stats }),
        ...(copy.ctaLabel && { ctaLabel: this.fillCopy(copy.ctaLabel, vars) }),
      })),
    };
  }

  /**
   * One owner email for the admin log: as sent, or for older ones (sent before
   * emails were kept) rebuilt with today's words and numbers.
   */
  async viewSent(id: string, copy?: Pick<ClaimCopy, 'subject' | 'heading' | 'body'>) {
    const r = await this.prisma.managedListingEmail.findUnique({ where: { id } });
    if (!r) return null;
    if (r.html) return { subject: r.subject, to: r.sentTo, at: r.createdAt, html: r.html, rebuilt: false };
    if (!copy) return { subject: r.subject, to: r.sentTo, at: r.createdAt, html: null, rebuilt: true };
    const p = await this.previewClaimReminder(copy, r.listingId);
    return { subject: r.subject, to: r.sentTo, at: r.createdAt, html: p.real ? p.html : null, rebuilt: true };
  }

  /** Recent reminders, for the admin log. */
  async claimLog(take = 30) {
    const rows = await this.prisma.managedListingEmail.findMany({
      where: { kind: { in: OWNER_AUTO_KINDS } }, orderBy: { createdAt: 'desc' }, take,
      include: { listing: { include: INCLUDE } },
    });
    return rows.map((r) => ({ id: r.id, kind: r.kind, subject: r.subject, ok: r.ok, at: r.createdAt, listingId: r.listingId, name: this.nameOf(r.listing), owner: r.listing.ownerName, claimed: r.listing.status !== 'MANAGED' }));
  }

  // ─── Scheduled ────────────────────────────────────────────────────────────

  private readonly reachable = {
    status: 'MANAGED' as const, emailsEnabled: true, unsubscribedAt: null, email: { not: null },
  };

  /**
   * Catch-up for listings that went live without their email: published from
   * another screen, or the send failed. Waits half an hour so one still being
   * filled in is not announced early, and gives up after five failures.
   */
  @Cron('*/10 * * * *', { name: 'managed-listed-emails' })
  async catchUpListed() {
    const rows = await this.prisma.managedListing.findMany({
      where: { ...this.reachable, listedEmailAt: null, createdAt: { lte: new Date(Date.now() - 30 * 60_000) } },
      select: { id: true, _count: { select: { emails: { where: { kind: 'LISTED', ok: false } } } } },
      take: 200,
    });
    for (const r of rows) {
      if (r._count.emails >= 5) continue;
      await this.sendListed(r.id).catch((e) => this.logger.error(`Listed ${r.id}: ${(e as Error).message}`));
    }
  }

  /** Daily: announce the highest view milestone newly reached. */
  @Cron('0 10 * * *', { name: 'managed-milestones', timeZone: 'Africa/Nairobi' })
  async milestones() {
    const rows = await this.prisma.managedListing.findMany({
      where: { ...this.reachable, listedEmailAt: { not: null } }, include: INCLUDE,
    });
    for (const m of rows) {
      try {
        if (!this.isLive(m)) continue;
        const stats = await this.stats(m);
        const hit = MILESTONES.filter((x) => x <= stats.views).pop() ?? 0;
        if (hit <= m.lastMilestone) continue;
        if (await this.sendMilestone(m, hit, stats)) {
          await this.prisma.managedListing.update({ where: { id: m.id }, data: { lastMilestone: hit } });
        }
      } catch (e) {
        this.logger.error(`Milestone ${m.id}: ${(e as Error).message}`);
      }
    }
  }

  /** Mondays: the week's numbers, for listings that had any. */
  @Cron('0 9 * * 1', { name: 'managed-weekly', timeZone: 'Africa/Nairobi' })
  async weekly() {
    const rows = await this.prisma.managedListing.findMany({
      where: {
        ...this.reachable,
        // Listed at least three days ago, and not already sent one this week.
        listedEmailAt: { lte: new Date(Date.now() - 3 * DAY) },
        OR: [{ lastDigestAt: null }, { lastDigestAt: { lte: new Date(Date.now() - 5 * DAY) } }],
      },
      select: { id: true, propertyId: true, rentListingId: true },
    });
    for (const m of rows) {
      try {
        const week = await this.stats(m, new Date(Date.now() - 7 * DAY));
        if (week.views + week.enquiries + week.viewings > 0) await this.sendWeekly(m.id);
      } catch (e) {
        this.logger.error(`Weekly ${m.id}: ${(e as Error).message}`);
      }
    }
  }
}
