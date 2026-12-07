import { BadRequestException, Injectable, Logger, NotFoundException, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import { createHmac, timingSafeEqual } from 'crypto';
import { Prisma, UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { MailService } from '../mail/mail.service.js';
import { resolveAppUrl } from '../common/app-url.js';
import { AuditService } from '../admin/audit.service.js';
import { BUILT_IN } from './templates.js';
import { linksIn, renderCampaign, type EmailParts } from './render.js';

/** Who an email goes to. Every part is optional; people are counted once. */
export interface Audience {
  users?: {
    roles?: UserRole[];
    /** Only people who confirmed their email. */
    verifiedOnly?: boolean;
    /** Signed in within this many days. */
    activeWithinDays?: number;
    /** Not signed in for at least this many days (or never). */
    inactiveForDays?: number;
    /** Joined within this many days. */
    joinedWithinDays?: number;
    /** Agents and developers by where their checks stand. */
    kyb?: ('APPROVED' | 'PENDING' | 'REJECTED' | 'NOT_SUBMITTED')[];
  } | null;
  /** Imported contacts; tags empty means all of them. */
  contacts?: { tags?: string[] } | null;
  /** Owners of listings e-resi runs for them. */
  owners?: boolean;
  /** People sent a partner invite who haven't joined. */
  invited?: boolean;
  /** Typed or pasted addresses. */
  emails?: string[];
}
interface Target { email: string; name: string | null; firstName: string | null; company: string | null; userId: string | null; source: string }

type Draft = EmailParts & { name: string; kind: string; templateId?: string | null; audience: Audience; scheduledAt?: string | null };
type Actor = { id: string; firstName?: string; lastName?: string };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const norm = (e: string) => e.trim().toLowerCase();
const PER_SECOND = 4;

@Injectable()
export class CommsService implements OnModuleInit {
  private readonly logger = new Logger(CommsService.name);
  private readonly api: string;
  private readonly app: string;
  /** For the automatic emails, which share links, signing and tracking. */
  get apiUrl() { return this.api; }
  get appUrl() { return this.app; }
  signId(id: string) { return this.sign(id); }
  private readonly secret: string;
  private readonly running = new Set<string>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    private readonly audit: AuditService,
    config: ConfigService,
  ) {
    // Links in emails must reach the live API, even where API_PUBLIC_URL is not set.
    const base = config.get<string>('API_PUBLIC_URL') || (config.get<string>('NODE_ENV') === 'production' ? 'https://api.e-resi.com' : 'http://localhost:4000');
    this.api = `${base.replace(/\/$/, '')}/api`;
    this.app = resolveAppUrl(config);
    this.secret = config.get<string>('JWT_SECRET', 'comms');
  }

  /** Finish any send a restart interrupted. */
  onModuleInit() { setTimeout(() => void this.tick(), 15_000); }

  // ─── Templates ────────────────────────────────────────────────────────────

  async templates() {
    const have = new Set((await this.prisma.emailTemplate.findMany({ where: { key: { not: null } }, select: { key: true } })).map((t) => t.key));
    const missing = BUILT_IN.filter((t) => !have.has(t.key));
    if (missing.length) await this.prisma.emailTemplate.createMany({ data: missing, skipDuplicates: true });
    return this.prisma.emailTemplate.findMany({ orderBy: [{ purpose: 'asc' }, { name: 'asc' }] });
  }

  saveTemplate(actor: Actor, id: string | null, dto: Omit<EmailParts, never> & { name: string; purpose: string; kind: string }) {
    const data = { name: dto.name, purpose: dto.purpose, kind: dto.kind === 'NOTICE' ? 'NOTICE' : 'MARKETING', subject: dto.subject, preheader: dto.preheader || null, heading: dto.heading, body: dto.body, ctaLabel: dto.ctaLabel || null, ctaUrl: dto.ctaUrl || null, imageUrl: dto.imageUrl || null };
    return id ? this.prisma.emailTemplate.update({ where: { id }, data }) : this.prisma.emailTemplate.create({ data: { ...data, createdById: actor.id } });
  }

  async deleteTemplate(id: string) {
    await this.prisma.emailTemplate.delete({ where: { id } });
    return { ok: true };
  }

  /** Put a ready-made template back the way it shipped. */
  async resetTemplate(id: string) {
    const t = await this.prisma.emailTemplate.findUnique({ where: { id } });
    const original = BUILT_IN.find((b) => b.key === t?.key);
    if (!original) throw new BadRequestException('Only ready-made templates can be reset');
    const { key: _, ...data } = original;
    return this.prisma.emailTemplate.update({ where: { id }, data });
  }

  // ─── Contacts ─────────────────────────────────────────────────────────────

  async contacts(q?: string, tag?: string, page = 1) {
    const where: Prisma.MarketingContactWhereInput = {
      ...(tag && { tags: { has: tag } }),
      ...(q && { OR: [{ email: { contains: q, mode: 'insensitive' } }, { name: { contains: q, mode: 'insensitive' } }, { company: { contains: q, mode: 'insensitive' } }] }),
    };
    const take = 50;
    const [rows, total, all, suppressed] = await Promise.all([
      this.prisma.marketingContact.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * take, take }),
      this.prisma.marketingContact.count({ where }),
      this.prisma.marketingContact.findMany({ select: { tags: true } }),
      this.prisma.emailSuppression.findMany({ select: { email: true } }),
    ]);
    const tags = new Map<string, number>();
    for (const c of all) for (const t of c.tags) tags.set(t, (tags.get(t) ?? 0) + 1);
    const off = new Set(suppressed.map((s) => s.email));
    return {
      rows: rows.map((r) => ({ ...r, unsubscribed: off.has(r.email) })),
      total, pages: Math.max(1, Math.ceil(total / take)),
      tags: [...tags].sort((a, b) => b[1] - a[1]).map(([name, count]) => ({ name, count })),
    };
  }

  /** Add or update many contacts at once, from a pasted list or a CSV. */
  async importContacts(rows: { email: string; name?: string; phone?: string; company?: string; tags?: string[] }[], tags: string[], source?: string) {
    let added = 0; let updated = 0; let invalid = 0;
    const extra = tags.map((t) => t.trim()).filter(Boolean);
    for (const r of rows.slice(0, 5000)) {
      const email = norm(r.email ?? '');
      if (!EMAIL.test(email)) { invalid += 1; continue; }
      const allTags = [...new Set([...(r.tags ?? []), ...extra].map((t) => t.trim()).filter(Boolean))];
      const existing = await this.prisma.marketingContact.findUnique({ where: { email } });
      if (existing) {
        await this.prisma.marketingContact.update({ where: { email }, data: {
          name: r.name?.trim() || existing.name, phone: r.phone?.trim() || existing.phone, company: r.company?.trim() || existing.company,
          tags: [...new Set([...existing.tags, ...allTags])],
        } });
        updated += 1;
      } else {
        await this.prisma.marketingContact.create({ data: { email, name: r.name?.trim() || null, phone: r.phone?.trim() || null, company: r.company?.trim() || null, tags: allTags, source: source || null } });
        added += 1;
      }
    }
    return { added, updated, invalid };
  }

  updateContact(id: string, dto: { name?: string; phone?: string; company?: string; tags?: string[] }) {
    return this.prisma.marketingContact.update({ where: { id }, data: { ...dto, ...(dto.tags && { tags: [...new Set(dto.tags.map((t) => t.trim()).filter(Boolean))] }) } });
  }

  async deleteContact(id: string) {
    await this.prisma.marketingContact.delete({ where: { id } });
    return { ok: true };
  }

  suppressed() { return this.prisma.emailSuppression.findMany({ orderBy: { createdAt: 'desc' }, take: 500 }); }

  async unsuppress(email: string) {
    await this.prisma.emailSuppression.deleteMany({ where: { email: norm(email) } });
    return { ok: true };
  }

  // ─── Audience ─────────────────────────────────────────────────────────────

  private async targets(a: Audience): Promise<Target[]> {
    const out = new Map<string, Target>();
    const add = (t: Target) => { const k = norm(t.email); if (EMAIL.test(k) && !out.has(k)) out.set(k, { ...t, email: k }); };

    if (a.users) {
      const u = a.users;
      const day = (n: number) => new Date(Date.now() - n * 86_400_000);
      const kyb = u.kyb?.length ? u.kyb : null;
      const users = await this.prisma.user.findMany({
        where: {
          isActive: true,
          // Invited admins are colleagues, not customers.
          ...(u.roles?.length ? { role: { in: u.roles } } : { role: { not: 'ADMIN' } }),
          ...(u.verifiedOnly && { emailVerified: true }),
          ...(u.activeWithinDays && { lastLoginAt: { gte: day(u.activeWithinDays) } }),
          ...(u.inactiveForDays && { OR: [{ lastLoginAt: null }, { lastLoginAt: { lt: day(u.inactiveForDays) } }] }),
          ...(u.joinedWithinDays && { createdAt: { gte: day(u.joinedWithinDays) } }),
          ...(kyb && { OR: [{ developerProfile: { kybStatus: { in: kyb } } }, { agentProfile: { kybStatus: { in: kyb } } }] }),
        },
        select: { id: true, email: true, firstName: true, lastName: true, developerProfile: { select: { companyName: true } }, agentProfile: { select: { displayName: true } } },
        take: 50_000,
      });
      for (const x of users) add({ email: x.email, firstName: x.firstName, name: `${x.firstName} ${x.lastName}`.trim(), company: x.developerProfile?.companyName ?? x.agentProfile?.displayName ?? null, userId: x.id, source: 'USER' });
    }
    if (a.contacts) {
      const tags = a.contacts.tags?.filter(Boolean) ?? [];
      const rows = await this.prisma.marketingContact.findMany({ where: tags.length ? { tags: { hasSome: tags } } : {}, take: 50_000 });
      for (const c of rows) add({ email: c.email, name: c.name, firstName: null, company: c.company, userId: null, source: 'CONTACT' });
    }
    if (a.owners) {
      const rows = await this.prisma.managedListing.findMany({ where: { email: { not: null }, unsubscribedAt: null, status: 'MANAGED' }, select: { email: true, ownerName: true, contactName: true } });
      for (const m of rows) add({ email: m.email!, name: m.contactName ?? null, firstName: null, company: m.ownerName, userId: null, source: 'OWNER' });
    }
    if (a.invited) {
      const rows = await this.prisma.partnerInvite.findMany({ where: { email: { not: null }, signedUpAt: null, status: 'ACTIVE' }, select: { email: true, contactName: true, name: true } });
      for (const i of rows) add({ email: i.email!, name: i.contactName ?? null, firstName: null, company: i.name, userId: null, source: 'INVITE' });
    }
    for (const e of a.emails ?? []) add({ email: e, name: null, firstName: null, company: null, userId: null, source: 'MANUAL' });
    return [...out.values()];
  }

  /** How many people an audience reaches, and how many have unsubscribed. */
  async count(a: Audience, kind: string) {
    const list = await this.targets(a);
    const off = kind === 'NOTICE' ? new Set<string>() : await this.suppressedOf(list.map((t) => t.email));
    const by: Record<string, number> = {};
    for (const t of list) if (!off.has(t.email)) by[t.source] = (by[t.source] ?? 0) + 1;
    return { total: list.length - off.size, unsubscribed: off.size, bySource: by, sample: list.filter((t) => !off.has(t.email)).slice(0, 5).map((t) => ({ email: t.email, name: t.name })) };
  }

  private async suppressedOf(emails: string[]) {
    const rows = await this.prisma.emailSuppression.findMany({ where: { email: { in: emails } }, select: { email: true } });
    return new Set(rows.map((r) => r.email));
  }

  // ─── Campaigns ────────────────────────────────────────────────────────────

  async campaigns() {
    const rows = await this.prisma.emailCampaign.findMany({ orderBy: { createdAt: 'desc' }, take: 100 });
    return rows;
  }

  async campaign(id: string) {
    const c = await this.prisma.emailCampaign.findUnique({ where: { id } });
    if (!c) throw new NotFoundException('Email not found');
    const [recipients, bySource] = await Promise.all([
      this.prisma.emailRecipient.findMany({ where: { campaignId: id }, orderBy: [{ clickedAt: { sort: 'desc', nulls: 'last' } }, { openedAt: { sort: 'desc', nulls: 'last' } }, { email: 'asc' }], take: 300 }),
      this.prisma.emailRecipient.groupBy({ by: ['source'], where: { campaignId: id }, _count: { _all: true } }),
    ]);
    // Opens by hour since sending, for the chart.
    const opens = await this.prisma.emailRecipient.findMany({ where: { campaignId: id, openedAt: { not: null } }, select: { openedAt: true } });
    return { ...c, recipients, bySource: bySource.map((b) => ({ label: b.source, value: b._count._all })), opens: opens.map((o) => o.openedAt) };
  }

  private parts(d: Draft): Draft {
    if (!d.subject?.trim() || !d.heading?.trim() || !d.body?.trim()) throw new BadRequestException('Add a subject, a heading and the message');
    if (d.ctaUrl && !/^https?:\/\//.test(d.ctaUrl)) throw new BadRequestException('The button link must start with https://');
    return { ...d, kind: d.kind === 'NOTICE' ? 'NOTICE' : 'MARKETING', emails: undefined } as Draft;
  }

  async saveDraft(actor: Actor, id: string | null, d: Draft) {
    const p = this.parts(d);
    const data = {
      name: p.name?.trim() || p.subject, kind: p.kind, templateId: p.templateId ?? null, subject: p.subject, preheader: p.preheader || null, heading: p.heading, body: p.body,
      ctaLabel: p.ctaLabel || null, ctaUrl: p.ctaUrl || null, imageUrl: p.imageUrl || null, audience: (p.audience ?? {}) as Prisma.InputJsonValue,
    };
    if (id) {
      const c = await this.prisma.emailCampaign.findUnique({ where: { id } });
      if (!c) throw new NotFoundException('Email not found');
      if (!['DRAFT', 'SCHEDULED'].includes(c.status)) throw new BadRequestException('This email has already gone out');
      return this.prisma.emailCampaign.update({ where: { id }, data });
    }
    return this.prisma.emailCampaign.create({ data: { ...data, createdById: actor.id, createdByName: `${actor.firstName ?? ''} ${actor.lastName ?? ''}`.trim() || null } });
  }

  /** The email as a sample reader would see it, for the live preview. */
  preview(d: EmailParts & { kind: string }) {
    const r = renderCampaign({ ...d, subject: d.subject || ' ', heading: d.heading || ' ', body: d.body || '' }, { email: 'reader@example.com', firstName: 'Amina', name: 'Amina Wanjiru', company: 'Amina Homes' }, { track: (u) => u, notice: d.kind === 'NOTICE', unsubscribe: '#' });
    return { subject: r.subject, html: r.html };
  }

  /** One copy to an address of your choice, marked as a test. */
  async test(d: Draft, to: string) {
    const p = this.parts(d);
    const email = norm(to);
    if (!EMAIL.test(email)) throw new BadRequestException('Enter an email address for the test');
    const r = renderCampaign(p, { email, firstName: 'Test', name: 'Test reader', company: 'Your company' }, { track: (u) => u, notice: p.kind === 'NOTICE', unsubscribe: `${this.app}/unsubscribe` });
    await this.mail.sendPrepared({ to: email, subject: `[Test] ${r.subject}`, html: r.html, text: r.text });
    return { ok: true };
  }

  /** Send now, or at `scheduledAt`. Recipients are fixed at this moment. */
  async send(actor: Actor, id: string, scheduledAt?: string | null) {
    const c = await this.prisma.emailCampaign.findUnique({ where: { id } });
    if (!c) throw new NotFoundException('Email not found');
    if (!['DRAFT', 'SCHEDULED'].includes(c.status)) throw new BadRequestException('This email has already gone out');
    const when = scheduledAt ? new Date(scheduledAt) : null;
    if (when && (Number.isNaN(when.getTime()) || when.getTime() < Date.now() - 60_000)) throw new BadRequestException('Pick a time in the future');

    if (when) {
      await this.prisma.emailCampaign.update({ where: { id }, data: { status: 'SCHEDULED', scheduledAt: when } });
      await this.audit.record({ actorId: actor.id, action: 'comms.schedule', targetType: 'EmailCampaign', targetId: id, summary: `Scheduled “${c.subject}” for ${when.toISOString()}` });
      return { status: 'SCHEDULED' };
    }
    const n = await this.start(id);
    await this.audit.record({ actorId: actor.id, action: 'comms.send', targetType: 'EmailCampaign', targetId: id, summary: `Sent “${c.subject}” to ${n} people` });
    return { status: 'SENDING', total: n };
  }

  async cancel(id: string) {
    const c = await this.prisma.emailCampaign.findUnique({ where: { id } });
    if (!c || !['SCHEDULED', 'SENDING'].includes(c.status)) throw new BadRequestException('Nothing to stop');
    await this.prisma.emailCampaign.update({ where: { id }, data: { status: c.status === 'SCHEDULED' ? 'DRAFT' : 'CANCELLED', scheduledAt: null } });
    return { ok: true };
  }

  async remove(id: string) {
    const c = await this.prisma.emailCampaign.findUnique({ where: { id } });
    if (!c) throw new NotFoundException('Email not found');
    if (c.status === 'SENDING') throw new BadRequestException('Stop it first');
    await this.prisma.emailCampaign.delete({ where: { id } });
    return { ok: true };
  }

  /** Fix the list of people, then send in the background. */
  private async start(id: string) {
    const c = await this.prisma.emailCampaign.findUniqueOrThrow({ where: { id } });
    const list = await this.targets(c.audience as Audience);
    if (!list.length) throw new BadRequestException('Nobody matches this audience');
    const off = c.kind === 'NOTICE' ? new Set<string>() : await this.suppressedOf(list.map((t) => t.email));
    await this.prisma.emailRecipient.createMany({
      data: list.map((t) => ({ campaignId: id, email: t.email, name: t.name ?? t.company, userId: t.userId, source: t.source, status: off.has(t.email) ? 'SKIPPED' : 'QUEUED', error: off.has(t.email) ? 'Unsubscribed' : null })),
      skipDuplicates: true,
    });
    await this.prisma.emailCampaign.update({ where: { id }, data: { status: 'SENDING', startedAt: new Date(), scheduledAt: null, total: list.length - off.size, skipped: off.size } });
    void this.run(id, new Map(list.map((t) => [t.email, t])));
    return list.length - off.size;
  }

  private sign(rid: string) { return createHmac('sha256', this.secret).update(`comms:${rid}`).digest('base64url').slice(0, 22); }
  verify(rid: string, sig: string) {
    const a = Buffer.from(this.sign(rid)); const b = Buffer.from(sig ?? '');
    return a.length === b.length && timingSafeEqual(a, b);
  }

  private async run(id: string, people?: Map<string, Target>) {
    if (this.running.has(id)) return;
    this.running.add(id);
    try {
      const c = await this.prisma.emailCampaign.findUniqueOrThrow({ where: { id } });
      for (;;) {
        const fresh = await this.prisma.emailCampaign.findUnique({ where: { id }, select: { status: true } });
        if (fresh?.status !== 'SENDING') break;
        const batch = await this.prisma.emailRecipient.findMany({ where: { campaignId: id, status: 'QUEUED' }, take: 50 });
        if (!batch.length) break;
        for (const r of batch) {
          const known = people?.get(r.email);
          const s = this.sign(r.id);
          const out = renderCampaign(c, { email: r.email, name: r.name, firstName: known?.firstName ?? null, company: known?.company ?? null }, {
            track: (u) => `${this.api}/comms/c/${r.id}?s=${s}&u=${encodeURIComponent(u)}`,
            pixel: `${this.api}/comms/o/${r.id}?s=${s}`,
            unsubscribe: `${this.app}/unsubscribe?r=${r.id}&s=${s}`,
            notice: c.kind === 'NOTICE',
          });
          try {
            await this.mail.sendPrepared({ to: r.email, subject: out.subject, html: out.html, text: out.text, headers: { 'List-Unsubscribe': `<${this.api}/comms/u/${r.id}?s=${s}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } });
            await this.prisma.emailRecipient.update({ where: { id: r.id }, data: { status: 'SENT', sentAt: new Date() } });
            await this.prisma.emailCampaign.update({ where: { id }, data: { sent: { increment: 1 } } });
          } catch (err) {
            await this.prisma.emailRecipient.update({ where: { id: r.id }, data: { status: 'FAILED', error: (err as Error).message.slice(0, 300) } });
            await this.prisma.emailCampaign.update({ where: { id }, data: { failed: { increment: 1 } } });
          }
          await new Promise((ok) => setTimeout(ok, 1000 / PER_SECOND));
        }
      }
      await this.prisma.emailCampaign.updateMany({ where: { id, status: 'SENDING' }, data: { status: 'SENT', sentAt: new Date() } });
    } catch (err) {
      this.logger.error(`Campaign ${id} stopped: ${(err as Error).message}`);
    } finally {
      this.running.delete(id);
    }
  }

  /** Every minute: start what is due, and pick up sends a restart cut short. */
  @Cron(CronExpression.EVERY_MINUTE)
  async tick() {
    try {
      const due = await this.prisma.emailCampaign.findMany({ where: { status: 'SCHEDULED', scheduledAt: { lte: new Date() } }, select: { id: true } });
      for (const d of due) await this.start(d.id).catch((e) => this.logger.error(`Scheduled ${d.id}: ${(e as Error).message}`));
      const stuck = await this.prisma.emailCampaign.findMany({ where: { status: 'SENDING' }, select: { id: true } });
      for (const s of stuck) if (!this.running.has(s.id)) void this.run(s.id);
    } catch (err) {
      this.logger.error(`Comms tick: ${(err as Error).message}`);
    }
  }

  // ─── What readers do ──────────────────────────────────────────────────────

  async opened(rid: string, sig: string) {
    if (!this.verify(rid, sig)) return;
    const r = await this.prisma.emailRecipient.updateMany({ where: { id: rid, openedAt: null }, data: { openedAt: new Date() } });
    if (r.count) {
      const x = await this.prisma.emailRecipient.findUnique({ where: { id: rid }, select: { campaignId: true } });
      if (x) await this.prisma.emailCampaign.update({ where: { id: x.campaignId }, data: { opened: { increment: 1 } } });
      return;
    }
    // An automatic email.
    const a = await this.prisma.automationSend.updateMany({ where: { id: rid, openedAt: null }, data: { openedAt: new Date() } });
    if (a.count) {
      const x = await this.prisma.automationSend.findUnique({ where: { id: rid }, select: { automationId: true } });
      if (x) await this.prisma.emailAutomation.update({ where: { id: x.automationId }, data: { opened: { increment: 1 } } });
    }
  }

  /** Where a click should go, or null when the link was not in that email. */
  async clicked(rid: string, sig: string, url: string): Promise<string | null> {
    if (!this.verify(rid, sig)) return null;
    const r = await this.prisma.emailRecipient.findUnique({ where: { id: rid }, include: { campaign: true } });
    if (!r) return this.clickedAutomatic(rid, url);
    if (!linksIn(r.campaign).includes(url)) return null;
    if (!r.clickedAt) {
      await this.prisma.emailRecipient.update({ where: { id: rid }, data: { clickedAt: new Date(), openedAt: r.openedAt ?? new Date() } });
      await this.prisma.emailCampaign.update({ where: { id: r.campaignId }, data: { clicked: { increment: 1 }, ...(r.openedAt ? {} : { opened: { increment: 1 } }) } });
    }
    return url;
  }

  private async clickedAutomatic(id: string, url: string) {
    const a = await this.prisma.automationSend.findUnique({ where: { id } });
    if (!a || !a.links.includes(url)) return null;
    if (!a.clickedAt) {
      await this.prisma.automationSend.update({ where: { id }, data: { clickedAt: new Date(), openedAt: a.openedAt ?? new Date() } });
      await this.prisma.emailAutomation.update({ where: { id: a.automationId }, data: { clicked: { increment: 1 }, ...(a.openedAt ? {} : { opened: { increment: 1 } }) } });
    }
    return url;
  }

  async unsubscribe(rid: string, sig: string) {
    if (!this.verify(rid, sig)) throw new BadRequestException('This link isn’t valid');
    const r = await this.prisma.emailRecipient.findUnique({ where: { id: rid }, select: { email: true, campaign: { select: { name: true } } } });
    const a = r ? null : await this.prisma.automationSend.findUnique({ where: { id: rid }, select: { email: true, subject: true } });
    const email = r?.email ?? a?.email;
    if (!email) throw new NotFoundException('This link isn’t valid');
    const reason = r ? `Unsubscribed from “${r.campaign.name}”` : `Unsubscribed from an automatic email (“${a!.subject.slice(0, 80)}”)`;
    await this.prisma.emailSuppression.upsert({ where: { email }, update: {}, create: { email, reason } });
    return { email };
  }
}
