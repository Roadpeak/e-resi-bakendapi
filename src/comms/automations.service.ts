import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service.js';
import { MailService } from '../mail/mail.service.js';
import { CommsService } from './comms.service.js';
import { fill, linksIn, renderCampaign, type EmailParts } from './render.js';
import type { Icon } from '../mail/templates/layout.js';

/** The line icon in each automatic email's bubble. */
const RULE_ICON: Record<string, Icon> = {
  'pro-waiting-enquiries': 'message', 'pro-finish-verification': 'verified', 'pro-first-listing': 'home', 'pro-away': 'bell', 'pro-weekly-wins': 'chart',
  'pro-post-more': 'camera', 'pro-reels-listing': 'video', 'pro-refresh-listing': 'refresh', 'pro-feature-team': 'team', 'pro-feature-website': 'globe',
  'pro-feature-open-to-agents': 'partner', 'pro-feature-own-address': 'link', 'pro-feature-developments': 'building', 'pro-site-intro': 'globe',
  'pro-site-save-money': 'idea', 'pro-site-templates': 'palette', 'pro-site-agent-listing-domain': 'link', 'pro-site-agent-template': 'palette',
  'pro-site-agent-domain': 'link', 'seeker-saved-news': 'progress', 'seeker-new-homes': 'home', 'seeker-saved-follow-up': 'heart',
  'seeker-come-back': 'search', 'seeker-getting-started': 'compass', 'owner-claim-unfinished': 'key', 'owner-claim-reminder': 'key',
  'owner-tour-website': 'globe', 'owner-tour-agent-site': 'globe', 'owner-tour-leads': 'message', 'owner-tour-agents': 'partner', 'owner-tour-earn': 'card',
  'owner-tour-partners': 'link', 'owner-tour-results': 'chart', 'owner-tour-team': 'team', 'owner-tour-reels': 'video',
  'invite-intro-agent': 'mail', 'invite-intro-developer': 'mail',
  'pro-exchange-sales': 'partner', 'pro-exchange-leads': 'chart', 'pro-exchange-partners': 'link', 'pro-agent-opportunities': 'card',
};
import { INVITE_RULE, INVITE_RULES, OWNER_RULE, OWNER_RULES, RULE, RULES, type Copy, type Ctx, type Facts, type Rule, type Who } from './automation-rules.js';
import { copyKey, InviteMailService, type InviteCopies } from '../invites/invite-mail.service.js';
import type { InviteMailKind } from '../invites/invite-tour.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { ManagedMailService, type ClaimCopy, type ClaimKind } from '../managed-listings/managed-mail.service.js';
import { OWNER_AUTO_KINDS } from '../managed-listings/claim-tour.js';

/**
 * Sends the automatic emails one person at a time. Each tick it looks at the
 * next person in line, works out their numbers fresh, and sends only if the
 * email still fits them. Between sends it waits (with a little randomness),
 * keeps to sending hours in Nairobi and a daily limit, and gives every person
 * a few days' rest between automatic emails. People who unsubscribed, and
 * anyone who got an e-resi email in the last two days, are left alone.
 */

export interface Settings {
  enabled: boolean;
  /** Average wait between two emails. */
  gapSeconds: number;
  dailyLimit: number;
  /** Sending hours, Nairobi time, [start, end). */
  startHour: number;
  endHour: number;
  /** Rest between two automatic emails to the same person. */
  restDays: number;
  /** Only people who confirmed their email address. */
  verifiedOnly: boolean;
  /** Emails to people we invited (not on e-resi yet), at most per day: kept low so new addresses warm up slowly. */
  invitesPerDay: number;
}
const DEFAULTS: Settings = { enabled: false, gapSeconds: 90, dailyLimit: 300, startHour: 8, endHour: 19, restDays: 5, verifiedOnly: true, invitesPerDay: 40 };
const KEYS: Record<keyof Settings, [string, string]> = {
  enabled: ['automations_enabled', 'Automatic emails on'],
  gapSeconds: ['automations_gap_seconds', 'Seconds between automatic emails'],
  dailyLimit: ['automations_daily_limit', 'Automatic emails per day, at most'],
  startHour: ['automations_start_hour', 'Automatic emails start (hour, Nairobi)'],
  endHour: ['automations_end_hour', 'Automatic emails stop (hour, Nairobi)'],
  restDays: ['automations_rest_days', 'Days between automatic emails to one person'],
  verifiedOnly: ['automations_verified_only', 'Automatic emails only to confirmed addresses'],
  invitesPerDay: ['automations_invites_per_day', 'Invitation emails per day, at most'],
};
const DAY = 86_400_000;
const CAMPAIGN_REST_DAYS = 2;
const REFILL_MINUTES = 30;
const who = {
  id: true, email: true, firstName: true, lastName: true, role: true, createdAt: true, lastSeenAt: true, emailVerified: true, isActive: true, suspendedAt: true,
  agentProfile: { select: { id: true, displayName: true, kybStatus: true, kybRejectionReason: true } },
  developerProfile: { select: { id: true, companyName: true, kybStatus: true } },
} as const;

/** The Nairobi hour, without depending on the server's time zone. */
const nairobiHour = (d = new Date()) => (d.getUTCHours() + 3) % 24;
/** Midnight in Nairobi today, as a Date. */
function nairobiMidnight(d = new Date()) {
  const local = new Date(d.getTime() + 3 * 3_600_000);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - 3 * 3_600_000);
}

@Injectable()
export class AutomationsService {
  private readonly logger = new Logger(AutomationsService.name);
  /** Next people to write to: [userId, rule key], best rule per person. */
  private line: [string, string[]][] = [];
  /** Owners e-resi lists for, next in line: [managed listing id, reminder kinds]. */
  private ownerLine: [string, ClaimKind[]][] = [];
  /** People we invited, next in line: [invite id, email kinds]. */
  private inviteLine: [string, InviteMailKind[]][] = [];
  private filledAt = 0;
  private nextAt = 0;
  private busy = false;
  private lastNote = '';

  constructor(
    private readonly prisma: PrismaService, private readonly mail: MailService, private readonly comms: CommsService,
    private readonly owners: ManagedMailService, private readonly notifications: NotificationsService,
    private readonly invites: InviteMailService,
  ) {}

  private ctx(): Ctx { return { prisma: this.prisma, app: this.comms.appUrl, now: new Date() }; }

  // ─── Settings and copy ────────────────────────────────────────────────────

  async settings(): Promise<Settings> {
    const rows = await this.prisma.platformSetting.findMany({ where: { group: 'automations' } });
    const out = { ...DEFAULTS } as Record<string, unknown>;
    for (const [k, [key]] of Object.entries(KEYS)) {
      const r = rows.find((x) => x.key === key);
      if (!r) continue;
      if (typeof DEFAULTS[k as keyof Settings] === 'boolean') { if (r.value === 'true' || r.value === 'false') out[k] = r.value === 'true'; continue; }
      const v = Number(r.value);
      if (r.value.trim() !== '' && Number.isFinite(v)) out[k] = v;
    }
    return out as unknown as Settings;
  }

  async saveSettings(patch: Partial<Settings>) {
    const now = await this.settings();
    // Fields left out of the request arrive as undefined; they must keep their saved value.
    const given = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined && v !== null)) as Partial<Settings>;
    const next = { ...now, ...given };
    const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(Number(v) || lo)));
    next.gapSeconds = clamp(next.gapSeconds, 30, 3600);
    next.dailyLimit = clamp(next.dailyLimit, 1, 5000);
    next.startHour = clamp(next.startHour, 0, 23);
    next.endHour = clamp(next.endHour, 1, 24);
    next.restDays = clamp(next.restDays, 1, 60);
    next.invitesPerDay = clamp(next.invitesPerDay, 0, 1000);
    if (next.endHour <= next.startHour) throw new BadRequestException('Sending must stop after it starts');
    for (const [k, [key, label]] of Object.entries(KEYS)) {
      const value = String(next[k as keyof Settings]);
      await this.prisma.platformSetting.upsert({
        where: { key }, update: { value },
        create: { key, value, label, group: 'automations', valueType: typeof DEFAULTS[k as keyof Settings] === 'boolean' ? 'boolean' : 'number' },
      });
    }
    if (given.enabled) { this.filledAt = 0; this.nextAt = Date.now() + 10_000; }
    return next;
  }

  /** The stored rows, adding any rule that has none yet with its default words. */
  private async rows() {
    const have = await this.prisma.emailAutomation.findMany();
    const missing = [...RULES, ...OWNER_RULES, ...INVITE_RULES].filter((r) => !have.some((h) => h.key === r.key));
    if (missing.length) {
      await this.prisma.emailAutomation.createMany({ data: missing.map((r) => ({ key: r.key, ...this.copyData(r.defaults) })), skipDuplicates: true });
      return this.prisma.emailAutomation.findMany();
    }
    return have;
  }
  private copyData(c: Copy) {
    return { subject: c.subject, preheader: c.preheader, heading: c.heading, body: c.body, ctaLabel: c.ctaLabel, cooldownDays: c.cooldownDays, maxPerPerson: c.maxPerPerson };
  }

  async overview() {
    const [settings, rows] = await Promise.all([this.settings(), this.rows()]);
    const today = nairobiMidnight();
    const [sentToday, week, lastByRule] = await Promise.all([
      this.sentToday(),
      this.prisma.automationSend.groupBy({ by: ['automationId'], where: { status: 'SENT', sentAt: { gte: new Date(Date.now() - 7 * DAY) } }, _count: { _all: true } }),
      this.prisma.automationSend.groupBy({ by: ['automationId'], _max: { sentAt: true } }),
    ]);
    const waiting = new Map<string, number>();
    for (const [, k] of this.line) waiting.set(k[0], (waiting.get(k[0]) ?? 0) + 1);
    const ownerSent = await this.prisma.managedListingEmail.groupBy({ by: ['kind'], where: { kind: { in: OWNER_AUTO_KINDS }, ok: true }, _count: { _all: true }, _max: { createdAt: true } });
    const ownerWeek = await this.prisma.managedListingEmail.groupBy({ by: ['kind'], where: { kind: { in: OWNER_AUTO_KINDS }, ok: true, createdAt: { gte: new Date(Date.now() - 7 * DAY) } }, _count: { _all: true } });
    const claimed = await this.prisma.managedListing.count({ where: { status: { not: 'MANAGED' }, emails: { some: { kind: { in: OWNER_AUTO_KINDS }, ok: true } } } });
    return {
      owners: OWNER_RULES.map((r) => {
        const row = rows.find((x) => x.key === r.key)!;
        const d = r.defaults as unknown as Record<string, unknown>;
        return {
          key: r.key, name: r.name, when: r.when, variables: r.variables, group: 'OWNER', roles: [], priority: 0, urgent: false,
          id: row.id, enabled: row.enabled, subject: row.subject, preheader: '', heading: row.heading, body: row.body, ctaLabel: row.ctaLabel ?? '',
          cooldownDays: row.cooldownDays, maxPerPerson: row.maxPerPerson,
          edited: ['subject', 'heading', 'body'].some((f) => (row as Record<string, unknown>)[f] !== d[f]) || row.cooldownDays !== r.defaults.cooldownDays || row.maxPerPerson !== r.defaults.maxPerPerson,
          sent: ownerSent.find((x) => x.kind === r.kind)?._count._all ?? 0, opened: 0, clicked: 0,
          week: ownerWeek.find((x) => x.kind === r.kind)?._count._all ?? 0,
          lastSentAt: ownerSent.find((x) => x.kind === r.kind)?._max.createdAt ?? null,
          waiting: this.ownerLine.filter(([, k]) => k[0] === r.kind).length,
        };
      }),
      ownersClaimed: claimed,
      invites: await this.inviteOverview(rows),
      invitesJoined: await this.prisma.partnerInvite.count({ where: { signedUpAt: { not: null }, emails: { some: { ok: true } } } }),
      invitesToday: await this.invites.sentSince(today),
      settings,
      state: await this.state(settings, sentToday),
      sentToday,
      waiting: this.line.length + this.ownerLine.length + this.inviteLine.length,
      nextAt: settings.enabled && this.nextAt ? new Date(this.nextAt).toISOString() : null,
      rules: RULES.map((r) => {
        const row = rows.find((x) => x.key === r.key)!;
        return {
          key: r.key, name: r.name, group: r.group, when: r.when, roles: r.roles, priority: r.priority, variables: r.variables, urgent: !!r.urgent,
          id: row.id, enabled: row.enabled, subject: row.subject, preheader: row.preheader ?? '', heading: row.heading, body: row.body, ctaLabel: row.ctaLabel ?? '',
          cooldownDays: row.cooldownDays, maxPerPerson: row.maxPerPerson,
          edited: ['subject', 'preheader', 'heading', 'body', 'ctaLabel'].some((f) => (row as Record<string, unknown>)[f] !== (r.defaults as unknown as Record<string, unknown>)[f]) || row.cooldownDays !== r.defaults.cooldownDays || row.maxPerPerson !== r.defaults.maxPerPerson,
          sent: row.sent, opened: row.opened, clicked: row.clicked,
          week: week.find((w) => w.automationId === row.id)?._count._all ?? 0,
          lastSentAt: lastByRule.find((w) => w.automationId === row.id)?._max.sentAt ?? null,
          waiting: waiting.get(r.key) ?? 0,
        };
      }),
    };
  }

  /** In plain words, what the sender is doing right now. */
  private async state(s: Settings, sentToday: number) {
    if (!s.enabled) return 'Off. Nothing is being sent.';
    const h = nairobiHour();
    if (h < s.startHour || h >= s.endHour) return `Resting until ${String(s.startHour).padStart(2, '0')}:00 Nairobi time.`;
    if (sentToday >= s.dailyLimit) return 'Today’s limit is reached. It carries on tomorrow morning.';
    if (!this.line.length && !this.ownerLine.length && !this.inviteLine.length) return this.filledAt ? 'Nobody fits an email right now. It checks again every 30 minutes.' : 'Getting ready…';
    return 'Sending, one person at a time.';
  }

  private defaultsOf(key: string) {
    const d = RULE.get(key)?.defaults ?? OWNER_RULE.get(key)?.defaults ?? INVITE_RULE.get(key)?.defaults;
    if (!d) throw new NotFoundException('No such automatic email');
    return d;
  }

  async saveRule(key: string, dto: Partial<Copy> & { enabled?: boolean }) {
    this.defaultsOf(key);
    await this.rows();
    const data: Record<string, unknown> = {};
    if (dto.enabled !== undefined) data.enabled = !!dto.enabled;
    for (const f of ['subject', 'heading', 'body'] as const) if (dto[f] !== undefined) {
      if (!String(dto[f]).trim()) throw new BadRequestException('Subject, heading and message can’t be empty');
      data[f] = dto[f];
    }
    for (const f of ['preheader', 'ctaLabel'] as const) if (dto[f] !== undefined) data[f] = dto[f] || null;
    if (dto.cooldownDays !== undefined) data.cooldownDays = Math.min(365, Math.max(1, Math.round(dto.cooldownDays)));
    if (dto.maxPerPerson !== undefined) data.maxPerPerson = dto.maxPerPerson === null ? null : Math.min(50, Math.max(1, Math.round(dto.maxPerPerson)));
    await this.prisma.emailAutomation.update({ where: { key }, data });
    if (dto.enabled === false) {
      this.line = this.line.map(([u, k]) => [u, k.filter((x) => x !== key)] as [string, string[]]).filter(([, k]) => k.length);
      const kind = OWNER_RULE.get(key)?.kind;
      if (kind) this.ownerLine = this.ownerLine.map(([u, k]) => [u, k.filter((x) => x !== kind)] as [string, ClaimKind[]]).filter(([, k]) => k.length);
      // Invite emails: drop it, then refill so the other version (agents or developers) keeps its place.
      if (INVITE_RULE.has(key)) { this.inviteLine = []; this.filledAt = 0; }
    }
    return { ok: true };
  }

  async resetRule(key: string) {
    const defaults = this.defaultsOf(key);
    await this.rows();
    await this.prisma.emailAutomation.update({ where: { key }, data: this.copyData(defaults) });
    return { ok: true };
  }

  // ─── Preview and test ─────────────────────────────────────────────────────

  private parts(copy: { subject: string; preheader?: string | null; heading: string; body: string; ctaLabel?: string | null; key?: string }, facts: Facts, key = copy.key ?? ''): EmailParts {
    const cta = facts.cta.startsWith('/') ? `${this.comms.appUrl}${facts.cta}` : facts.cta;
    // The bubble's red count: the first number among what the email is about.
    const count = Number((['waiting', 'newCount', 'views', 'open', 'homes'].map((k) => facts.vars[k]).find(Boolean) ?? '').replace(/,/g, '').match(/\d+/)?.[0]) || null;
    return { subject: copy.subject, preheader: copy.preheader, heading: copy.heading, body: copy.body, ctaLabel: copy.ctaLabel || null, ctaUrl: copy.ctaLabel ? cta : null, icon: RULE_ICON[key] ?? null, count, imageUrl: RULE.get(key)?.demo ? `https://e-resi.com/email/features/${RULE.get(key)!.demo}.jpg` : null };
  }

  /**
   * A real person this email fits right now, with their real numbers; or the
   * made-up example when nobody fits. `copy` lets the editor preview unsaved words.
   */
  async preview(key: string, copy?: Partial<Copy>, email?: string) {
    const row = (await this.rows()).find((r) => r.key === key);
    const edits = Object.fromEntries(Object.entries(copy ?? {}).filter(([, v]) => v !== undefined));
    if (row && INVITE_RULE.has(key)) {
      const ir = INVITE_RULE.get(key)!;
      const w = { ...row, ...edits } as { subject: string; heading: string; body: string; ctaLabel: string | null };
      const p = await this.invites.preview(w, ir.kind, ir.invites);
      return { real: p.real, fits: p.real, name: p.name, subject: p.subject, html: p.html };
    }
    if (row && OWNER_RULE.has(key)) {
      const w = { ...row, ...edits } as ClaimCopy;
      const p = await this.owners.previewClaimReminder(w, this.ownerLine.find(([, k]) => k.includes(OWNER_RULE.get(key)!.kind))?.[0], OWNER_RULE.get(key)!.kind);
      return { real: p.real, fits: p.real, name: p.name, subject: p.subject, html: p.html };
    }
    const rule = RULE.get(key); if (!rule || !row) throw new NotFoundException('No such automatic email');
    const words = { ...row, ...edits };
    const ctx = this.ctx();
    let person: Who | null = null; let facts: Facts | null = null;
    if (email) {
      person = await this.prisma.user.findUnique({ where: { email: email.trim().toLowerCase() }, select: who });
      if (!person) throw new BadRequestException('Nobody on e-resi has that email');
      facts = await rule.facts(ctx, person);
      if (!facts) return { real: false, fits: false, name: `${person.firstName} ${person.lastName}`.trim(), ...this.render(rule, words, rule.sample, { email: person.email, firstName: person.firstName, name: `${person.firstName} ${person.lastName}` }) };
    } else {
      for (const id of (await rule.candidates(ctx)).slice(0, 25)) {
        const p = await this.prisma.user.findUnique({ where: { id }, select: who });
        if (!p || !rule.roles.includes(p.role)) continue;
        const f = await rule.facts(ctx, p).catch(() => null);
        if (f) { person = p; facts = f; break; }
      }
    }
    if (person && facts) {
      return { real: true, fits: true, name: `${person.firstName} ${person.lastName}`.trim(), summary: facts.summary, ...this.render(rule, words, facts, { email: person.email, firstName: person.firstName, name: `${person.firstName} ${person.lastName}`, company: person.agentProfile?.displayName ?? person.developerProfile?.companyName }) };
    }
    return { real: false, fits: false, name: 'Amina (example)', summary: rule.sample.summary, ...this.render(rule, words, rule.sample, { email: 'amina@example.com', firstName: 'Amina', name: 'Amina Wanjiku', company: 'Amina Homes' }) };
  }

  private render(rule: Rule, copy: Parameters<AutomationsService['parts']>[0], facts: Facts, p: { email: string; firstName?: string; name?: string; company?: string | null }) {
    const out = renderCampaign(this.parts(copy, facts, rule.key), { ...p, vars: facts.vars }, { track: (u) => u, notice: false, unsubscribe: "#" });
    return { subject: out.subject, html: out.html };
  }

  async test(key: string, to: string, copy?: Partial<Copy>) {
    const p = await this.preview(key, copy);
    await this.mail.sendPrepared({ to, subject: `[Test] ${p.subject}`, html: p.html, text: p.subject });
    return { ok: true, name: p.name };
  }

  async sends(key?: string, page = 1) {
    const where = key ? { automation: { key } } : {};
    const [rows, total] = await Promise.all([
      this.prisma.automationSend.findMany({
        where, orderBy: { sentAt: 'desc' }, skip: (page - 1) * 50, take: 50,
        select: { id: true, userId: true, email: true, name: true, subject: true, status: true, error: true, facts: true, sentAt: true, openedAt: true, clickedAt: true, automation: { select: { key: true } } },
      }),
      this.prisma.automationSend.count({ where }),
    ]);
    return {
      total,
      rows: rows.map(({ automation, facts, ...r }) => ({ ...r, key: automation.key, summary: (facts as { summary?: string } | null)?.summary ?? null })),
      next: await this.upNext(),
      owners: await this.owners.claimLog(),
      invites: (await this.invites.log()).map((x) => ({ ...x, key: INVITE_RULES.find((r) => r.kind === x.kind && r.invites.includes(x.inviteKind))?.key ?? null })),
      ownersNext: await this.ownersNext(),
    };
  }

  /**
   * One sent email, as the person got it. Emails sent before copies were kept
   * are rebuilt from the numbers they used and today's words.
   */
  async viewSend(id: string) {
    const s = await this.prisma.automationSend.findUnique({ where: { id }, include: { automation: true } });
    if (!s) throw new NotFoundException('Email not found');
    if (s.html) return { subject: s.subject, to: s.email, at: s.sentAt, html: s.html, rebuilt: false };
    const rule = RULE.get(s.automation.key);
    if (!rule) return { subject: s.subject, to: s.email, at: s.sentAt, html: null, rebuilt: true };
    const { summary, ...vars } = (s.facts ?? {}) as Record<string, string>;
    const u = await this.prisma.user.findUnique({ where: { id: s.userId }, select: who });
    const p = { email: s.email, firstName: u?.firstName, name: s.name ?? undefined, company: u?.agentProfile?.displayName ?? u?.developerProfile?.companyName };
    const out = this.render(rule, s.automation, { vars, summary: summary ?? '', cta: s.links.at(-1) ?? this.comms.appUrl }, p);
    return { subject: s.subject, to: s.email, at: s.sentAt, html: out.html, rebuilt: true };
  }

  /** One invite email, as sent. */
  viewInviteSend(id: string) { return this.invites.viewSent(id); }

  /** Invite emails for the admin page, like the owners' list. */
  private async inviteOverview(rows: Awaited<ReturnType<AutomationsService['rows']>>) {
    const sent = await this.prisma.partnerInviteEmail.groupBy({ by: ['kind'], where: { ok: true }, _count: { _all: true }, _max: { createdAt: true } });
    const week = await this.prisma.partnerInviteEmail.groupBy({ by: ['kind'], where: { ok: true, createdAt: { gte: new Date(Date.now() - 7 * DAY) } }, _count: { _all: true } });
    // Kinds shared by the agent and developer versions are counted together.
    return INVITE_RULES.map((r) => {
      const row = rows.find((x) => x.key === r.key)!;
      const d = r.defaults as unknown as Record<string, unknown>;
      return {
        key: r.key, name: r.name, when: r.when, variables: r.variables, group: 'INVITE', roles: [], priority: 0, urgent: false,
        id: row.id, enabled: row.enabled, subject: row.subject, preheader: '', heading: row.heading, body: row.body, ctaLabel: row.ctaLabel ?? '',
        cooldownDays: row.cooldownDays, maxPerPerson: row.maxPerPerson,
        edited: ['subject', 'heading', 'body'].some((f) => (row as Record<string, unknown>)[f] !== d[f]) || row.cooldownDays !== r.defaults.cooldownDays || row.maxPerPerson !== r.defaults.maxPerPerson,
        sent: sent.find((x) => x.kind === r.kind)?._count._all ?? 0, opened: 0, clicked: 0,
        week: week.find((x) => x.kind === r.kind)?._count._all ?? 0,
        lastSentAt: sent.find((x) => x.kind === r.kind)?._max.createdAt ?? null,
        waiting: this.inviteLine.filter(([, k]) => k[0] === r.kind).length,
      };
    });
  }

  /** The invite emails switched on, keyed by email kind and invite kind. */
  private inviteCopies(rows: Awaited<ReturnType<AutomationsService['rows']>>): InviteCopies {
    const out: InviteCopies = {};
    for (const r of INVITE_RULES) {
      const row = rows.find((x) => x.key === r.key);
      if (!row?.enabled) continue;
      for (const inv of r.invites) out[copyKey(r.kind, inv)] = { subject: row.subject, heading: row.heading, body: row.body, ctaLabel: row.ctaLabel, cooldownDays: row.cooldownDays, maxPerPerson: row.maxPerPerson };
    }
    return out;
  }

  /** One owner reminder, as sent. */
  async viewOwnerSend(id: string) {
    const r = await this.prisma.managedListingEmail.findUnique({ where: { id }, select: { kind: true } });
    if (!r) throw new NotFoundException('Email not found');
    const rule = OWNER_RULES.find((x) => x.kind === r.kind);
    const row = rule ? (await this.rows()).find((x) => x.key === rule.key) : undefined;
    const v = await this.owners.viewSent(id, row ? { subject: row.subject, heading: row.heading, body: row.body } : undefined);
    if (!v) throw new NotFoundException('Email not found');
    return v;
  }

  /** The next few owners in line, for the admin page. */
  private async ownersNext() {
    const head = this.ownerLine.slice(0, 5);
    if (!head.length) return [];
    const rows = await this.prisma.managedListing.findMany({ where: { id: { in: head.map(([id]) => id) } }, select: { id: true, ownerName: true, property: { select: { name: true } }, rentListing: { select: { name: true } } } });
    return head.map(([id, [kind]]) => {
      const r = rows.find((x) => x.id === id);
      return { listingId: id, kind, name: r?.property?.name ?? r?.rentListing?.name ?? 'A listing', owner: r?.ownerName ?? '' };
    });
  }

  /** The next few people in line, for the admin page. */
  private async upNext() {
    const head = this.line.slice(0, 8);
    if (!head.length) return [];
    const users = await this.prisma.user.findMany({ where: { id: { in: head.map(([u]) => u) } }, select: { id: true, firstName: true, lastName: true, role: true } });
    return head.map(([u, [k]]) => {
      const x = users.find((y) => y.id === u);
      return { userId: u, key: k, name: x ? `${x.firstName} ${x.lastName}`.trim() : 'Someone', role: x?.role ?? null };
    });
  }

  // ─── The line ─────────────────────────────────────────────────────────────

  /**
   * Who gets what next. Each person appears once, with the emails that may fit
   * them in order of usefulness; people resting, unsubscribed, or past an
   * email's limit are left out. Numbers are checked again just before sending,
   * and when the first email no longer fits, the next one is tried.
   */
  private async fill(s: Settings) {
    const ctx = this.ctx();
    const rows = await this.rows();
    const on = RULES.filter((r) => rows.find((x) => x.key === r.key)?.enabled).sort((a, b) => a.priority - b.priority);
    const sets = new Map<string, Set<string>>();
    const order: string[] = [];
    for (const r of on) {
      const ids = await r.candidates(ctx).catch((e) => { this.logger.error(`${r.key} candidates: ${(e as Error).message}`); return [] as string[]; });
      sets.set(r.key, new Set(ids));
      for (const id of ids) order.push(id);
    }
    const users = [...new Set(order)];
    const blocked = await this.blocks(users, s);
    const line: [string, string[]][] = [];
    for (const id of users) {
      const keys = on.filter((r) => sets.get(r.key)!.has(id) && this.allowed(blocked, id, r)).map((r) => r.key);
      if (keys.length) line.push([id, keys]);
    }
    // Most useful first; within that, the order candidates came in (longest away first).
    line.sort((a, b) => RULE.get(a[1][0])!.priority - RULE.get(b[1][0])!.priority);
    this.line = line;
    // Owners e-resi lists for, who haven't claimed their listing.
    const rules: Partial<Record<ClaimKind, ClaimCopy>> = {};
    for (const r of OWNER_RULES) {
      const row = rows.find((x) => x.key === r.key);
      if (row?.enabled) rules[r.kind] = { subject: row.subject, heading: row.heading, body: row.body, ctaLabel: row.ctaLabel, cooldownDays: row.cooldownDays, maxPerPerson: row.maxPerPerson };
    }
    this.ownerLine = Object.keys(rules).length
      ? (await this.owners.claimCandidates(rules).catch((e) => { this.logger.error(`Owner reminders: ${(e as Error).message}`); return []; })).map((c) => [c.id, c.kinds] as [string, ClaimKind[]])
      : [];
    // People we invited who haven't joined.
    const copies = this.inviteCopies(rows);
    this.inviteLine = s.invitesPerDay > 0 && Object.keys(copies).length
      ? (await this.invites.candidates(copies).catch((e) => { this.logger.error(`Invite emails: ${(e as Error).message}`); return []; })).map((c) => [c.id, c.kinds] as [string, InviteMailKind[]])
      : [];
    this.filledAt = Date.now();
  }

  private allowed(b: Awaited<ReturnType<AutomationsService['blocks']>>, id: string, r: Rule) {
    if (b.never.has(id) || b.rule.has(`${id}:${r.key}`)) return false;
    if (!b.person.has(id)) return true;
    return !!r.urgent && !b.urgent.has(id);
  }

  /** Who must not be written to now, overall and per email. */
  private async blocks(userIds: string[], s: Settings) {
    const person = new Set<string>(); const urgent = new Set<string>(); const rule = new Set<string>(); const never = new Set<string>();
    if (!userIds.length) return { person, urgent, rule, never };
    const now = Date.now();
    const [users, recent, history, campaigns, rows] = await Promise.all([
      this.prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, email: true, emailVerified: true } }),
      this.prisma.automationSend.groupBy({ by: ['userId'], where: { userId: { in: userIds }, status: 'SENT' }, _max: { sentAt: true } }),
      this.prisma.automationSend.groupBy({ by: ['userId', 'automationId'], where: { userId: { in: userIds }, status: 'SENT' }, _max: { sentAt: true }, _count: { _all: true } }),
      this.prisma.emailRecipient.findMany({ where: { userId: { in: userIds }, status: 'SENT', sentAt: { gte: new Date(now - CAMPAIGN_REST_DAYS * DAY) } }, select: { userId: true } }),
      this.prisma.emailAutomation.findMany(),
    ]);
    const off = new Set((await this.prisma.emailSuppression.findMany({ where: { email: { in: users.map((u) => u.email) } }, select: { email: true } })).map((x) => x.email));
    for (const u of users) if (off.has(u.email) || (s.verifiedOnly && !u.emailVerified)) never.add(u.id);
    for (const c of campaigns) if (c.userId) never.add(c.userId);
    for (const r of recent) {
      const last = r._max.sentAt?.getTime() ?? 0;
      if (now - last < s.restDays * DAY) person.add(r.userId);
      if (now - last < DAY) urgent.add(r.userId);
    }
    for (const h of history) {
      const row = rows.find((x) => x.id === h.automationId); if (!row) continue;
      const last = h._max.sentAt?.getTime() ?? 0;
      if (now - last < row.cooldownDays * DAY || (row.maxPerPerson !== null && h._count._all >= row.maxPerPerson)) rule.add(`${h.userId}:${row.key}`);
    }
    return { person, urgent, rule, never };
  }

  // ─── Sending ──────────────────────────────────────────────────────────────

  @Interval(15_000)
  async tick() {
    if (this.busy) return;
    this.busy = true;
    try {
      const s = await this.settings();
      if (!s.enabled) { this.line = []; this.ownerLine = []; this.inviteLine = []; this.filledAt = 0; return; }
      const h = nairobiHour();
      if (h < s.startHour || h >= s.endHour) return;
      if (Date.now() - this.filledAt > REFILL_MINUTES * 60_000 || (!this.line.length && !this.ownerLine.length && !this.inviteLine.length && Date.now() - this.filledAt > 5 * 60_000)) {
        await this.fill(s);
      }
      if (Date.now() < this.nextAt || (!this.line.length && !this.ownerLine.length && !this.inviteLine.length)) return;
      if ((await this.sentToday()) >= s.dailyLimit) return;
      const wait = () => { this.nextAt = Date.now() + s.gapSeconds * 1000 * (0.7 + Math.random() * 0.6); };
      // Owners first: there are few of them, and each reminder is days apart anyway.
      for (let tries = 0; tries < 5 && this.ownerLine.length; tries += 1) {
        const [id, kinds] = this.ownerLine.shift()!;
        if (await this.sendOwner(id, kinds)) { wait(); return; }
      }
      // Then people we invited, within their own (lower) daily limit.
      if (this.inviteLine.length && (await this.invites.sentSince(nairobiMidnight())) < s.invitesPerDay) {
        const copies = this.inviteCopies(await this.rows());
        for (let tries = 0; tries < 5 && this.inviteLine.length; tries += 1) {
          const [id, kinds] = this.inviteLine.shift()!;
          if (await this.invites.send(id, kinds, copies)) { wait(); return; }
        }
      }
      // Try a few people until one still fits; only an actual send starts the wait.
      for (let tries = 0; tries < 5 && this.line.length; tries += 1) {
        const [userId, keys] = this.line.shift()!;
        if (await this.sendFirstFitting(userId, keys, s)) {
          const jitter = 0.7 + Math.random() * 0.6;
          this.nextAt = Date.now() + s.gapSeconds * 1000 * jitter;
          break;
        }
      }
    } catch (err) {
      const note = (err as Error).message;
      if (note !== this.lastNote) this.logger.error(`Automatic emails: ${note}`);
      this.lastNote = note;
    } finally {
      this.busy = false;
    }
  }

  /** Automatic emails sent today, to people on e-resi and to owners. */
  private async sentToday() {
    const since = nairobiMidnight();
    const [a, b, c] = await Promise.all([
      this.prisma.automationSend.count({ where: { status: 'SENT', sentAt: { gte: since } } }),
      this.prisma.managedListingEmail.count({ where: { kind: { in: OWNER_AUTO_KINDS }, ok: true, createdAt: { gte: since } } }),
      this.invites.sentSince(since),
    ]);
    return a + b + c;
  }

  /** One owner reminder, checked again first. True when it went out (or failed trying, so the wait still applies). */
  private async sendOwner(id: string, kinds: ClaimKind[]) {
    const rows = await this.rows();
    const rules: Partial<Record<ClaimKind, ClaimCopy>> = {};
    for (const r of OWNER_RULES) {
      const row = rows.find((x) => x.key === r.key);
      if (row?.enabled) rules[r.kind] = { subject: row.subject, heading: row.heading, body: row.body, ctaLabel: row.ctaLabel, cooldownDays: row.cooldownDays, maxPerPerson: row.maxPerPerson };
    }
    const still = (await this.owners.claimCandidates(rules)).find((c) => c.id === id);
    const kind = kinds.find((k) => still?.kinds.includes(k));
    if (!kind) return false;
    await this.owners.sendClaimReminder(id, kind, rules[kind]!);
    return true;
  }

  /** Check everything again for this person, then send the first email that still fits. */
  private async sendFirstFitting(userId: string, keys: string[], s: Settings) {
    const person = await this.prisma.user.findUnique({ where: { id: userId }, select: who });
    if (!person || !person.isActive || person.suspendedAt) return false;
    const blocked = await this.blocks([userId], s);
    for (const key of keys) {
      const rule = RULE.get(key)!;
      const row = await this.prisma.emailAutomation.findUnique({ where: { key } });
      if (!row?.enabled || !rule.roles.includes(person.role) || !this.allowed(blocked, userId, rule)) continue;
      const facts = await rule.facts(this.ctx(), person).catch((e) => { this.logger.error(`${key} for ${userId}: ${(e as Error).message}`); return null; });
      if (facts) return this.deliver(row, person, facts);
    }
    return false;
  }

  private async deliver(row: { id: string; key: string; subject: string; preheader: string | null; heading: string; body: string; ctaLabel: string | null }, person: Who, facts: Facts) {
    const userId = person.id;

    const name = `${person.firstName} ${person.lastName}`.trim();
    const parts = this.parts(row, facts);
    const p = { email: person.email, firstName: person.firstName, name, company: person.agentProfile?.displayName ?? person.developerProfile?.companyName, vars: facts.vars };
    const filled = { ...parts, body: fill(parts.body, p) };
    const send = await this.prisma.automationSend.create({
      data: { automationId: row.id, userId, email: person.email, name, subject: fill(parts.subject, p), status: 'SENDING', facts: { summary: facts.summary, ...facts.vars }, links: linksIn(filled) },
    });
    const sig = this.comms.signId(send.id);
    // A clean copy for the admin log: no tracking, so reading it there counts nothing.
    await this.prisma.automationSend.update({ where: { id: send.id }, data: { html: this.render(RULE.get(row.key)!, row, facts, p).html } }).catch(() => undefined);
    const out = renderCampaign(parts, p, {
      track: (u) => `${this.comms.apiUrl}/comms/c/${send.id}?s=${sig}&u=${encodeURIComponent(u)}`,
      pixel: `${this.comms.apiUrl}/comms/o/${send.id}?s=${sig}`,
      unsubscribe: `${this.comms.appUrl}/unsubscribe?r=${send.id}&s=${sig}`,
      notice: false,
    });
    try {
      await this.mail.sendPrepared({
        to: person.email, subject: out.subject, html: out.html, text: out.text,
        headers: { 'List-Unsubscribe': `<${this.comms.apiUrl}/comms/u/${send.id}?s=${sig}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
      });
      await this.prisma.automationSend.update({ where: { id: send.id }, data: { status: 'SENT', sentAt: new Date() } });
      if (RULE.get(row.key)?.inApp !== false) await this.postInApp(userId, row, p, facts).catch((e) => this.logger.warn(`in-app ${row.key}: ${(e as Error).message}`));
      await this.prisma.emailAutomation.update({ where: { id: row.id }, data: { sent: { increment: 1 } } });
      return true;
    } catch (err) {
      await this.prisma.automationSend.update({ where: { id: send.id }, data: { status: 'FAILED', error: (err as Error).message.slice(0, 300) } });
      // A failure still waits the gap, so a broken mail service isn't hammered.
      return true;
    }
  }

  /**
   * The same reminder on the person's notifications page: the email's heading
   * and its first real paragraph, opening where the email's button goes.
   */
  private async postInApp(userId: string, row: { heading: string; body: string }, p: Parameters<typeof fill>[1], facts: Facts) {
    const plain = (t: string) => t.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*_`#>]/g, '').replace(/\s+/g, ' ').trim();
    const paras = fill(row.body, p).split(/\n\s*\n/).map(plain).filter(Boolean);
    const text = paras.find((t) => !/^(hi|hello|dear)\b/i.test(t) || t.length > 40) ?? paras[0] ?? '';
    const app = this.comms.appUrl.replace(/\/$/, '');
    let link: string | undefined = facts.cta.startsWith(app) ? facts.cta.slice(app.length) || '/' : facts.cta;
    if (!link.startsWith('/')) link = undefined;
    await this.notifications.createNotification(userId, 'GENERAL', plain(fill(row.heading, p)).slice(0, 140), text.slice(0, 240), undefined, undefined, link);
  }
}
