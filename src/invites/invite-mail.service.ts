import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma, type PartnerInviteKind } from '@prisma/client';
import { resolveAppUrl } from '../common/app-url.js';
import { renderListingUpdate, type ListingUpdateParams } from '../mail/templates/document.js';
import { MailService } from '../mail/mail.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SITE_ZONE } from '../properties/custom-domain.js';
import { InviteAssistantService, type AgentShowcase } from './invite-assistant.service.js';
import {
  audienceOf, INVITE_REMINDER_START_DAYS, INVITE_TOUR, INVITE_TOUR_START_DAYS, type InviteMailKind,
} from './invite-tour.js';
import { freeSiteHandle } from './site-handle.js';

const DAY = 86_400_000;
/** A new invite waits this long before its invitation goes, so a typo can be fixed. */
const INTRO_DELAY_MS = 15 * 60_000;

/** The words of one invite email, as edited in Admin → Emails → Automatic. */
export interface InviteCopy {
  subject: string; heading: string; body: string; ctaLabel?: string | null; cooldownDays: number; maxPerPerson: number | null;
}
/** Copy per email, keyed `${kind}:${AGENT|DEVELOPER}`; a missing key means that email is off. */
export type InviteCopies = Partial<Record<string, InviteCopy>>;
export const copyKey = (kind: InviteMailKind, invite: PartnerInviteKind) => `${kind}:${invite}`;

const INCLUDE = {
  emails: { where: { ok: true }, select: { kind: true, createdAt: true }, orderBy: { createdAt: 'desc' }, take: 40 },
} satisfies Prisma.PartnerInviteInclude;
type InviteRow = Prisma.PartnerInviteGetPayload<{ include: typeof INCLUDE }>;

/**
 * Emails to people the team invited, until they join: the invitation, the
 * feature tour, "nearly there" and "what you're missing". Sent one at a time
 * by the automatic sender (comms/automations.service.ts), never on their own.
 * Only invites marked for automatic emails get them; they stop on signup, on
 * revoke, when the address joins e-resi another way, or when they opt out.
 */
@Injectable()
export class InviteMailService {
  private readonly logger = new Logger(InviteMailService.name);
  private readonly appUrl: string;
  private showcase: { at: number; value: AgentShowcase } | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    private readonly assistant: InviteAssistantService,
    config: ConfigService,
  ) {
    this.appUrl = resolveAppUrl(config);
  }

  private readonly reachable = {
    autoEmails: true, status: 'ACTIVE' as const, signedUpAt: null, stoppedAt: null, email: { not: null },
  } satisfies Prisma.PartnerInviteWhereInput;

  /** Invitation emails that went out today (Nairobi), for their own daily limit. */
  sentSince(since: Date) {
    return this.prisma.partnerInviteEmail.count({ where: { ok: true, createdAt: { gte: since } } });
  }

  // ─── Who gets what ────────────────────────────────────────────────────────

  /**
   * Invites with an email due, oldest invite first, each with the emails that
   * fit in order. One per address per round, and two days' rest per address.
   */
  async candidates(copies: InviteCopies): Promise<{ id: string; kinds: InviteMailKind[]; label: string }[]> {
    const rows = await this.prisma.partnerInvite.findMany({ where: this.reachable, include: INCLUDE, orderBy: { createdAt: 'asc' }, take: 5000 });
    if (!rows.length) return [];
    const addresses = [...new Set(rows.map((r) => r.email!.toLowerCase()))];
    const [suppressed, joined] = await Promise.all([
      this.prisma.emailSuppression.findMany({ where: { email: { in: addresses } }, select: { email: true } }),
      this.prisma.user.findMany({ where: { email: { in: addresses } }, select: { email: true } }),
    ]);
    const skip = new Set([...suppressed, ...joined].map((x) => x.email.toLowerCase()));
    // The newest invite email to each address, whichever invite it was about.
    const lastTo = new Map<string, number>();
    for (const r of rows) {
      const k = r.email!.toLowerCase(); const t = r.emails[0]?.createdAt.getTime() ?? 0;
      if (t > (lastTo.get(k) ?? 0)) lastTo.set(k, t);
    }
    const now = Date.now();
    const queued = new Set<string>();
    const out: { id: string; kinds: InviteMailKind[]; label: string }[] = [];
    for (const r of rows) {
      const address = r.email!.toLowerCase();
      if (skip.has(address) || queued.has(address) || now - (lastTo.get(address) ?? 0) < 2 * DAY) continue;
      const kinds = this.due(r, copies, now);
      if (kinds.length) { out.push({ id: r.id, kinds, label: `${r.name} (${address})` }); queued.add(address); }
    }
    return out;
  }

  /** The emails that fit this invite now, most useful first. */
  private due(r: InviteRow, copies: InviteCopies, now: number): InviteMailKind[] {
    const sent = (kind: string) => r.emails.filter((e) => e.kind === kind);
    const copy = (kind: InviteMailKind) => copies[copyKey(kind, r.kind)];
    const fits = (kind: InviteMailKind) => {
      const c = copy(kind); if (!c) return false;
      const had = sent(kind);
      if (c.maxPerPerson !== null && had.length >= c.maxPerPerson) return false;
      return !had[0] || now - had[0].createdAt.getTime() >= c.cooldownDays * DAY;
    };
    const intro = sent('INTRO')[0]?.createdAt.getTime();
    // Nothing else before the invitation itself.
    if (!intro) return copy('INTRO') && now - r.createdAt.getTime() >= INTRO_DELAY_MS ? ['INTRO'] : [];
    const kinds: InviteMailKind[] = [];
    const opened = r.openedAt?.getTime() ?? 0;
    if (opened > intro && now - opened >= DAY && now - opened <= 30 * DAY && fits('UNFINISHED')) kinds.push('UNFINISHED');
    if (now - intro >= INVITE_TOUR_START_DAYS * DAY) {
      const audience = audienceOf(r);
      const tours = r.emails.filter((e) => e.kind.startsWith('TOUR_'));
      const step = INVITE_TOUR.find((t) => (t.for as readonly string[]).includes(audience) && copy(t.kind) && !tours.some((e) => e.kind === t.kind));
      if (step && now - (tours[0]?.createdAt.getTime() ?? 0) >= copy(step.kind)!.cooldownDays * DAY) kinds.push(step.kind);
    }
    if (now - intro >= INVITE_REMINDER_START_DAYS * DAY && now - opened >= 3 * DAY && fits('REMINDER')) kinds.push('REMINDER');
    return kinds;
  }

  // ─── Sending ──────────────────────────────────────────────────────────────

  /** Checks again and sends one email. True when it went out (or was tried). */
  async send(id: string, kinds: InviteMailKind[], copies: InviteCopies): Promise<boolean> {
    const r = await this.prisma.partnerInvite.findFirst({ where: { id, ...this.reachable }, include: INCLUDE });
    if (!r) return false;
    const address = r.email!.toLowerCase();
    const [off, joined] = await Promise.all([
      this.prisma.emailSuppression.findUnique({ where: { email: address }, select: { email: true } }),
      this.prisma.user.findUnique({ where: { email: address }, select: { id: true } }),
    ]);
    if (off || joined) return false;
    const due = this.due(r, copies, Date.now());
    const kind = kinds.find((k) => due.includes(k));
    if (!kind) return false;
    const params = await this.params(r, kind, copies[copyKey(kind, r.kind)]!);
    const ok = await this.mail.sendListingUpdate(r.email!, params.subject, params);
    await this.prisma.partnerInviteEmail.create({
      data: { inviteId: r.id, kind, subject: params.subject, sentTo: r.email!, ok, html: renderListingUpdate({ ...params, unsubscribeUrl: '#' }) },
    }).catch((e) => this.logger.error(`Log ${kind} for invite ${r.id}: ${(e as Error).message}`));
    return true;
  }

  private async market(): Promise<AgentShowcase> {
    if (this.showcase && Date.now() - this.showcase.at < 10 * 60_000) return this.showcase.value;
    const value = await this.assistant.agentShowcase();
    this.showcase = { at: Date.now(), value };
    return value;
  }

  /** The words' variables for one invite, from live numbers. */
  async vars(r: { name: string; contactName: string | null; referrer: string; kind: PartnerInviteKind }) {
    const s = await this.market();
    const n = (v: number) => v.toLocaleString('en-KE');
    const contact = r.contactName?.trim();
    const handle = r.kind === 'AGENT' ? await freeSiteHandle(this.prisma, r.name) : null;
    const live = [s.liveDevelopments && `${n(s.liveDevelopments)} developments for sale`, s.liveRentals && `${n(s.liveRentals)} rentals`].filter(Boolean).join(' and ');
    const lines: string[] = [];
    if (r.kind === 'AGENT') {
      if (live) lines.push(`Right now ${live} are live on e-resi${s.openOpportunities ? `, and developers have ${n(s.openOpportunities)} sales opportunities open to agents` : ''}.`);
    } else if (s.verifiedAgents) {
      lines.push(`${n(s.verifiedAgents)} verified agents on e-resi are ready to sell for developers${live ? `, alongside ${live} already live` : ''}.`);
    }
    if (s.marketViews >= 100) lines.push(`In the last 30 days, buyers and tenants opened pages on e-resi ${n(s.marketViews)} times${s.advisorChats >= 10 ? ` and asked the e-resi Advisor for homes ${n(s.advisorChats)} times` : ''}.`);
    const team = /e-?resi/i.test(r.referrer);
    return {
      name: r.name,
      invitedBy: team ? 'The e-resi team' : `${r.referrer} from the e-resi team`,
      firstName: contact && contact.toLowerCase() !== r.name.toLowerCase() ? contact.split(/\s+/)[0] : r.name,
      referrer: r.referrer,
      site: handle ? `${handle}.${SITE_ZONE}` : 'your own e-resi website',
      market: lines.join(' ') || 'Buyers and tenants across Kenya use e-resi every day to find homes and talk to the people selling them.',
      developments: n(s.liveDevelopments), rentals: n(s.liveRentals), opportunities: n(s.openOpportunities),
      views: n(s.marketViews), chats: n(s.advisorChats), agents: n(s.verifiedAgents),
      stats: s,
    };
  }

  private fill(text: string, vars: Record<string, unknown>) {
    // Copy written as "{{referrer}} from the e-resi team" reads badly when the team itself invited them.
    if (/e-?resi/i.test(String(vars.referrer ?? ''))) text = text.replace(/\{\{\s*referrer\s*\}\} from the e-resi team/gi, 'The e-resi team');
    return text.replace(/\{\{\s*(\w+)\s*\}\}/g, (m, k: string) => (typeof vars[k] === 'string' ? (vars[k] as string) : m));
  }

  /** What one invite email shows. */
  async params(
    r: { code: string; name: string; contactName: string | null; referrer: string; kind: PartnerInviteKind; agentKind: InviteRow['agentKind']; logoUrl?: string | null },
    kind: InviteMailKind, copy: Pick<InviteCopy, 'subject' | 'heading' | 'body' | 'ctaLabel'>,
  ): Promise<ListingUpdateParams & { subject: string }> {
    const v = await this.vars(r);
    const s = v.stats;
    const step = INVITE_TOUR.find((t) => t.kind === kind);
    const n = (x: number) => x.toLocaleString('en-KE');
    const stats = kind === 'REMINDER'
      ? [
        { label: 'Developments live', value: s.liveDevelopments },
        { label: r.kind === 'AGENT' ? 'Open to agents' : 'Verified agents', value: r.kind === 'AGENT' ? s.openOpportunities : s.verifiedAgents },
        { label: 'Views, 30 days', value: s.marketViews },
        { label: 'Advisor chats', value: s.advisorChats },
      ].filter((x) => x.value > 0).map((x) => ({ label: x.label, value: n(x.value) }))
      : [];
    const link = `${this.appUrl}/invite/${r.code}`;
    return {
      subject: this.fill(copy.subject, v),
      heading: this.fill(copy.heading, v),
      greeting: `Hi ${v.firstName},`,
      paragraphs: this.fill(copy.body, v).split(/\n{2,}/).map((x) => x.trim()).filter(Boolean),
      imageUrl: step ? `https://e-resi.com/email/features/${step.demo}.jpg`
        : kind === 'INTRO' ? `https://e-resi.com/email/features/${r.kind === 'AGENT' ? 'agent-site' : 'website'}.jpg` : null,
      stats: stats.length >= 2 ? stats : undefined,
      cta: { label: copy.ctaLabel ? this.fill(copy.ctaLabel, v) : 'Accept my invitation', url: link },
      secondaryCta: { label: 'See e-resi', url: this.appUrl },
      footnote: `You’re getting this because the e-resi team invited ${r.name} to e-resi, using the contact details published for clients. `
        + 'If you’d rather not hear from us, use the link below and we’ll stop.',
      unsubscribeUrl: `${link}?stop=1`,
    };
  }

  // ─── Admin ────────────────────────────────────────────────────────────────

  /** The email as one invite would get it; an example invite when there are none. */
  async preview(copy: Pick<InviteCopy, 'subject' | 'heading' | 'body' | 'ctaLabel'>, kind: InviteMailKind, invites: PartnerInviteKind[], id?: string) {
    const r = id ? await this.prisma.partnerInvite.findUnique({ where: { id } })
      : await this.prisma.partnerInvite.findFirst({ where: { ...this.reachable, kind: { in: invites } }, orderBy: { createdAt: 'asc' } });
    const inv = r ?? {
      code: 'example', name: invites[0] === 'DEVELOPER' ? 'Amani Homes' : 'Bora Property Agents', contactName: 'Amina Wanjiku',
      referrer: 'David', kind: invites[0], agentKind: invites[0] === 'AGENT' ? ('COMPANY' as const) : null,
    };
    const p = await this.params(inv, kind, copy);
    return { real: !!r, name: r ? `${r.name} (${r.email})` : `${inv.name} (example)`, subject: p.subject, html: renderListingUpdate({ ...p, unsubscribeUrl: '#' }) };
  }

  async viewSent(id: string) {
    const r = await this.prisma.partnerInviteEmail.findUnique({ where: { id } });
    if (!r) throw new NotFoundException('Email not found');
    return { subject: r.subject, to: r.sentTo, at: r.createdAt, html: r.html, rebuilt: false };
  }

  /** Recent invite emails, for the admin log. */
  async log(take = 50) {
    const rows = await this.prisma.partnerInviteEmail.findMany({
      orderBy: { createdAt: 'desc' }, take,
      select: { id: true, kind: true, subject: true, sentTo: true, ok: true, createdAt: true, invite: { select: { id: true, name: true, kind: true } } },
    });
    return rows.map(({ invite, ...x }) => ({ ...x, inviteId: invite.id, name: invite.name, inviteKind: invite.kind }));
  }

  /** "Stop emailing me": every invite to that address, and campaigns too. */
  async stop(code: string) {
    const inv = await this.prisma.partnerInvite.findUnique({ where: { code }, select: { id: true, email: true } });
    if (!inv) throw new NotFoundException('Invite not found');
    const email = inv.email?.trim().toLowerCase();
    await this.prisma.partnerInvite.updateMany({ where: email ? { email, stoppedAt: null } : { id: inv.id }, data: { stoppedAt: new Date() } });
    if (email) {
      await this.prisma.emailSuppression.upsert({ where: { email }, update: {}, create: { email, reason: 'Stopped partner invite emails' } });
    }
    return { stopped: true };
  }
}
