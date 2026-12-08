import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service.js';
import { MailService } from '../mail/mail.service.js';
import { CommsService } from './comms.service.js';
import { fill, linksIn, renderCampaign, type EmailParts } from './render.js';
import { RULE, RULES, type Copy, type Ctx, type Facts, type Rule, type Who } from './automation-rules.js';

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
}
const DEFAULTS: Settings = { enabled: false, gapSeconds: 90, dailyLimit: 300, startHour: 8, endHour: 19, restDays: 5, verifiedOnly: true };
const KEYS: Record<keyof Settings, [string, string]> = {
  enabled: ['automations_enabled', 'Automatic emails on'],
  gapSeconds: ['automations_gap_seconds', 'Seconds between automatic emails'],
  dailyLimit: ['automations_daily_limit', 'Automatic emails per day, at most'],
  startHour: ['automations_start_hour', 'Automatic emails start (hour, Nairobi)'],
  endHour: ['automations_end_hour', 'Automatic emails stop (hour, Nairobi)'],
  restDays: ['automations_rest_days', 'Days between automatic emails to one person'],
  verifiedOnly: ['automations_verified_only', 'Automatic emails only to confirmed addresses'],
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
  private filledAt = 0;
  private nextAt = 0;
  private busy = false;
  private lastNote = '';

  constructor(private readonly prisma: PrismaService, private readonly mail: MailService, private readonly comms: CommsService) {}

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
    const missing = RULES.filter((r) => !have.some((h) => h.key === r.key));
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
      this.prisma.automationSend.count({ where: { status: 'SENT', sentAt: { gte: today } } }),
      this.prisma.automationSend.groupBy({ by: ['automationId'], where: { status: 'SENT', sentAt: { gte: new Date(Date.now() - 7 * DAY) } }, _count: { _all: true } }),
      this.prisma.automationSend.groupBy({ by: ['automationId'], _max: { sentAt: true } }),
    ]);
    const waiting = new Map<string, number>();
    for (const [, k] of this.line) waiting.set(k[0], (waiting.get(k[0]) ?? 0) + 1);
    return {
      settings,
      state: await this.state(settings, sentToday),
      sentToday,
      waiting: this.line.length,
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
    if (!this.line.length) return this.filledAt ? 'Nobody fits an email right now. It checks again every 30 minutes.' : 'Getting ready…';
    return 'Sending, one person at a time.';
  }

  async saveRule(key: string, dto: Partial<Copy> & { enabled?: boolean }) {
    const rule = RULE.get(key); if (!rule) throw new NotFoundException('No such automatic email');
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
    if (dto.enabled === false) this.line = this.line.map(([u, k]) => [u, k.filter((x) => x !== key)] as [string, string[]]).filter(([, k]) => k.length);
    return { ok: true };
  }

  async resetRule(key: string) {
    const rule = RULE.get(key); if (!rule) throw new NotFoundException('No such automatic email');
    await this.rows();
    await this.prisma.emailAutomation.update({ where: { key }, data: this.copyData(rule.defaults) });
    return { ok: true };
  }

  // ─── Preview and test ─────────────────────────────────────────────────────

  private parts(copy: { subject: string; preheader?: string | null; heading: string; body: string; ctaLabel?: string | null }, facts: Facts): EmailParts {
    const cta = facts.cta.startsWith('/') ? `${this.comms.appUrl}${facts.cta}` : facts.cta;
    return { subject: copy.subject, preheader: copy.preheader, heading: copy.heading, body: copy.body, ctaLabel: copy.ctaLabel || null, ctaUrl: copy.ctaLabel ? cta : null };
  }

  /**
   * A real person this email fits right now, with their real numbers; or the
   * made-up example when nobody fits. `copy` lets the editor preview unsaved words.
   */
  async preview(key: string, copy?: Partial<Copy>, email?: string) {
    const rule = RULE.get(key); if (!rule) throw new NotFoundException('No such automatic email');
    const row = (await this.rows()).find((r) => r.key === key)!;
    const edits = Object.fromEntries(Object.entries(copy ?? {}).filter(([, v]) => v !== undefined));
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
    const out = renderCampaign(this.parts(copy, facts), { ...p, vars: facts.vars }, { track: (u) => u, notice: false, unsubscribe: '#' });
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
    };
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
      if (!s.enabled) { this.line = []; this.filledAt = 0; return; }
      const h = nairobiHour();
      if (h < s.startHour || h >= s.endHour) return;
      if (Date.now() - this.filledAt > REFILL_MINUTES * 60_000 || (!this.line.length && Date.now() - this.filledAt > 5 * 60_000)) {
        await this.fill(s);
      }
      if (Date.now() < this.nextAt || !this.line.length) return;
      const sentToday = await this.prisma.automationSend.count({ where: { status: 'SENT', sentAt: { gte: nairobiMidnight() } } });
      if (sentToday >= s.dailyLimit) return;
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

  private async deliver(row: { id: string; subject: string; preheader: string | null; heading: string; body: string; ctaLabel: string | null }, person: Who, facts: Facts) {
    const userId = person.id;

    const name = `${person.firstName} ${person.lastName}`.trim();
    const parts = this.parts(row, facts);
    const p = { email: person.email, firstName: person.firstName, name, company: person.agentProfile?.displayName ?? person.developerProfile?.companyName, vars: facts.vars };
    const filled = { ...parts, body: fill(parts.body, p) };
    const send = await this.prisma.automationSend.create({
      data: { automationId: row.id, userId, email: person.email, name, subject: fill(parts.subject, p), status: 'SENDING', facts: { summary: facts.summary, ...facts.vars }, links: linksIn(filled) },
    });
    const sig = this.comms.signId(send.id);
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
      await this.prisma.emailAutomation.update({ where: { id: row.id }, data: { sent: { increment: 1 } } });
      return true;
    } catch (err) {
      await this.prisma.automationSend.update({ where: { id: send.id }, data: { status: 'FAILED', error: (err as Error).message.slice(0, 300) } });
      // A failure still waits the gap, so a broken mail service isn't hammered.
      return true;
    }
  }
}
