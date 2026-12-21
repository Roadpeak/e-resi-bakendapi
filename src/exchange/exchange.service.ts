import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException, OnModuleInit } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { createHash, createHmac, randomBytes } from 'crypto';
import {
  Prisma, type ExchangeCampaign, type ExchangeCampaignStatus, type ExchangeLeadStatus, type ExchangePartner, type ExchangeProspectStatus, type Invoice,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { PricingService } from '../admin/pricing.service.js';
import { InvoicesService } from '../billing/invoices.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { MailService } from '../mail/mail.service.js';
import { renderEmail } from '../mail/templates/layout.js';
import { acct, balance, balances, post } from './ledger.js';

/** Admin settings, all changeable in Admin → Exchange. */
export const EXCHANGE_SETTINGS = [
  { key: 'exchange_fee_percent', value: '10', valueType: 'number', label: 'Exchange — e-resi share of each lead and commission (%)', description: 'Taken from what the developer pays; the partner earns the rest.' },
  { key: 'exchange_review_days', value: '3', valueType: 'number', label: 'Exchange — days a developer has to dispute an accepted lead', description: 'Earnings become withdrawable after this.' },
  { key: 'exchange_duplicate_days', value: '90', valueType: 'number', label: 'Exchange — days a repeat enquiry counts as a duplicate', description: 'The same phone about the same development within this many days is not paid twice.' },
  { key: 'exchange_min_payout', value: '1000', valueType: 'number', label: 'Exchange — smallest payout (KES)', description: 'Partners can withdraw once they have at least this much available.' },
];

const LIVE = ['ACTIVE'] as ExchangeCampaignStatus[];
const PIPELINE: ExchangeProspectStatus[] = ['APPROVED', 'CONTACTED', 'VIEWING', 'NEGOTIATION', 'RESERVED', 'PAYMENT', 'SOLD', 'LOST'];
const AGENT_STEPS: ExchangeProspectStatus[] = ['CONTACTED', 'VIEWING', 'NEGOTIATION'];
const round = (n: number) => Math.round(n * 100) / 100;

/** 2547XXXXXXXX from any Kenyan way of writing it; other countries keep their digits. Null when it can't be a phone. */
export function phoneKey(raw: string) {
  let d = (raw ?? '').replace(/\D/g, '');
  if (d.startsWith('0') && d.length === 10) d = `254${d.slice(1)}`;
  else if ((d.startsWith('7') || d.startsWith('1')) && d.length === 9) d = `254${d}`;
  if (d.startsWith('254') && d.length !== 12) return null;
  return d.length >= 9 && d.length <= 15 ? d : null;
}

type Actor = { id: string };
export interface LeadInput {
  campaignId: string; name: string; phone: string; email?: string; message?: string; consent: boolean;
  budget?: string; timeline?: string; location?: string; intention?: string; propertyType?: string;
  idempotencyKey?: string; source?: 'API' | 'LINK' | 'FORM'; inquiryId?: string; verifiedUser?: boolean;
}

@Injectable()
export class ExchangeService implements OnModuleInit {
  private readonly logger = new Logger(ExchangeService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly pricing: PricingService,
    private readonly invoices: InvoicesService,
    private readonly notifications: NotificationsService,
    private readonly mail: MailService,
  ) {}

  async onModuleInit() {
    for (const s of EXCHANGE_SETTINGS) {
      await this.prisma.platformSetting.upsert({ where: { key: s.key }, update: {}, create: { ...s, group: 'exchange' } })
        .catch((e) => this.logger.warn(`Setting ${s.key}: ${(e as Error).message}`));
    }
    this.invoices.onPaid('EXCHANGE_FUNDING', (inv) => this.funded(inv));
    this.invoices.onPaid('EXCHANGE_COMMISSION', (inv) => this.commissionPaid(inv));
  }

  // ─── Settings ─────────────────────────────────────────────────────────────

  async settings() {
    const rows = await this.prisma.platformSetting.findMany({ where: { key: { in: EXCHANGE_SETTINGS.map((s) => s.key) } } });
    const v = (k: string) => Number(rows.find((r) => r.key === k)?.value ?? EXCHANGE_SETTINGS.find((s) => s.key === k)!.value);
    return { feePercent: v('exchange_fee_percent'), reviewDays: v('exchange_review_days'), duplicateDays: v('exchange_duplicate_days'), minPayout: v('exchange_min_payout') };
  }
  async saveSettings(dto: Partial<{ feePercent: number; reviewDays: number; duplicateDays: number; minPayout: number }>) {
    const map: Record<string, number | undefined> = {
      exchange_fee_percent: dto.feePercent, exchange_review_days: dto.reviewDays, exchange_duplicate_days: dto.duplicateDays, exchange_min_payout: dto.minPayout,
    };
    for (const [key, value] of Object.entries(map)) {
      if (value === undefined) continue;
      await this.prisma.platformSetting.update({ where: { key }, data: { value: String(Math.max(0, value)) } });
    }
    return this.settings();
  }

  private async event(kind: string, data: Record<string, unknown>, campaignId?: string | null, actorId?: string | null) {
    await this.prisma.exchangeEvent.create({ data: { kind, data: data as Prisma.InputJsonValue, campaignId: campaignId ?? null, actorId: actorId ?? null } }).catch(() => undefined);
  }

  private notify(userId: string | null | undefined, title: string, body: string, path: string) {
    if (!userId) return;
    void this.notifications.createNotification(userId, 'GENERAL', title, body, undefined, 'Exchange', path).catch(() => undefined);
  }

  // ─── Who is who ───────────────────────────────────────────────────────────

  async developerOf(userId: string) {
    const d = await this.prisma.developerProfile.findUnique({ where: { userId }, select: { id: true, userId: true, companyName: true } });
    if (!d) throw new ForbiddenException('Exchange campaigns are for developers');
    return d;
  }

  /** An e-resi agent or agency takes part as a partner without applying; verified agents are approved at once. */
  async agentPartner(userId: string) {
    const a = await this.prisma.agentProfile.findUnique({ where: { userId }, select: { id: true, displayName: true, kind: true, kybStatus: true, phone: true, email: true } });
    if (!a) throw new ForbiddenException('Sales opportunities are for agents');
    const existing = await this.prisma.exchangePartner.findUnique({ where: { agentProfileId: a.id } });
    const status = a.kybStatus === 'APPROVED' ? 'APPROVED' : 'PENDING';
    if (existing) {
      if (existing.status === 'PENDING' && status === 'APPROVED') return this.prisma.exchangePartner.update({ where: { id: existing.id }, data: { status, verifiedAt: new Date() } });
      return existing;
    }
    return this.prisma.exchangePartner.create({
      data: { kind: a.kind === 'COMPANY' ? 'AGENCY' : 'AGENT', status, name: a.displayName, agentProfileId: a.id, phone: a.phone, contactEmail: a.email, payoutAccount: a.phone, ...(status === 'APPROVED' && { verifiedAt: new Date() }) },
    });
  }

  async partnerOfUser(userId: string) {
    return this.prisma.exchangePartner.findUnique({ where: { userId } });
  }

  private assertApproved(p: ExchangePartner) {
    if (p.status !== 'APPROVED') throw new ForbiddenException(p.status === 'PENDING' ? 'Your partner account is waiting for approval' : 'Your partner account is not active');
  }

  // ─── Partners: applying, keys, webhooks ───────────────────────────────────

  async apply(userId: string, dto: { kind: 'PORTAL' | 'AGENCY' | 'MARKETER' | 'AGENT'; name: string; website?: string; contactEmail?: string; phone?: string; description?: string }) {
    const has = await this.prisma.exchangePartner.findUnique({ where: { userId } });
    // Someone turned down may correct their details and apply again; every other status stands.
    if (has && has.status !== 'REJECTED') return has;
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { email: true, firstName: true, role: true } });
    if (user?.role === 'AGENT') throw new BadRequestException('e-resi agents already take part: open Sales opportunities in your dashboard');
    const details = {
      kind: dto.kind, name: dto.name.trim(), website: dto.website?.trim() || null, contactEmail: dto.contactEmail?.trim() || user?.email || null,
      phone: dto.phone?.trim() || null, description: dto.description?.trim() || null,
    };
    const p = has
      ? await this.prisma.exchangePartner.update({ where: { id: has.id }, data: { ...details, status: 'PENDING', rejectedReason: null } })
      : await this.prisma.exchangePartner.create({ data: { ...details, userId, payoutAccount: details.phone } });
    await this.event('partner.applied', { partnerId: p.id, name: p.name, again: !!has }, null, userId);
    void this.applicationReceived(p, user);
    return p;
  }

  /** Tells the applicant it arrived, and every admin that it needs a decision. Never holds up the application. */
  private async applicationReceived(p: ExchangePartner, user: { email: string; firstName: string } | null) {
    const app = process.env.APP_URL ?? process.env.FRONTEND_URL ?? 'https://e-resi.com';
    try {
      this.notify(p.userId, 'We have your partner application', 'e-resi checks every partner, usually within a working day. We’ll email you the decision.', '/account/partner');
      if (user) {
        await this.mail.sendNotice(user.email, 'We have your partner application', 'We have your partner application',
          `Thanks ${user.firstName || ''}`.trim() + `. We’re checking the details for ${p.name}, usually within a working day, and will email you the decision. Once approved you can join campaigns, send buyers and create API keys.`,
          { label: 'See your application', url: `${app}/account/partner` }, { icon: 'partner' });
      }
      const title = `New partner application: ${p.name}`;
      const body = `${p.name} (${p.kind.toLowerCase()}) has applied to become an e-resi Exchange partner. They can’t join campaigns until you approve them.`;
      const admins = await this.prisma.user.findMany({ where: { role: 'ADMIN', isActive: true }, select: { id: true, email: true } });
      for (const a of admins) {
        this.notify(a.id, title, body, '/admin/exchange?tab=partners');
        await this.mail.sendNotice(a.email, title, title, body, { label: 'Review the application', url: `${app}/admin/exchange?tab=partners` }, { icon: 'partner' });
      }
    } catch (e) {
      this.logger.error(`Partner application ${p.id}: ${(e as Error).message}`);
    }
  }

  async updatePartner(p: ExchangePartner, dto: Partial<{ payoutMethod: string; payoutAccount: string; webhookUrl: string; website: string; phone: string; description: string }>) {
    if (dto.webhookUrl && !/^https:\/\//.test(dto.webhookUrl)) throw new BadRequestException('Webhooks must use https');
    return this.prisma.exchangePartner.update({
      where: { id: p.id },
      data: {
        ...(dto.payoutMethod && { payoutMethod: dto.payoutMethod === 'BANK' ? 'BANK' : 'MPESA' }),
        ...(dto.payoutAccount !== undefined && { payoutAccount: dto.payoutAccount.trim() || null }),
        ...(dto.webhookUrl !== undefined && { webhookUrl: dto.webhookUrl.trim() || null, ...(dto.webhookUrl && !p.webhookSecret && { webhookSecret: randomBytes(24).toString('hex') }) }),
        ...(dto.website !== undefined && { website: dto.website.trim() || null }),
        ...(dto.phone !== undefined && { phone: dto.phone.trim() || null }),
        ...(dto.description !== undefined && { description: dto.description.trim() || null }),
      },
    });
  }

  /** A new API key. The secret is shown once; only its hash is kept. */
  async createKey(p: ExchangePartner, label?: string) {
    this.assertApproved(p);
    const prefix = randomBytes(6).toString('hex');
    const secret = randomBytes(24).toString('base64url');
    await this.prisma.exchangeApiKey.create({ data: { partnerId: p.id, prefix, hash: createHash('sha256').update(secret).digest('hex'), label: label?.trim() || null } });
    return { key: `erx_${prefix}_${secret}`, prefix };
  }
  async keys(p: ExchangePartner) {
    return this.prisma.exchangeApiKey.findMany({ where: { partnerId: p.id }, orderBy: { createdAt: 'desc' }, select: { id: true, prefix: true, label: true, lastUsedAt: true, revokedAt: true, createdAt: true } });
  }
  async revokeKey(p: ExchangePartner, id: string) {
    await this.prisma.exchangeApiKey.updateMany({ where: { id, partnerId: p.id }, data: { revokedAt: new Date() } });
    return { ok: true };
  }

  /** The partner a request's API key belongs to, or null. */
  async partnerByKey(raw: string | undefined) {
    const m = /^erx_([a-f0-9]{12})_([A-Za-z0-9_-]{20,})$/.exec(raw ?? '');
    if (!m) return null;
    const k = await this.prisma.exchangeApiKey.findUnique({ where: { prefix: m[1] }, include: { partner: true } });
    if (!k || k.revokedAt || k.hash !== createHash('sha256').update(m[2]).digest('hex') || k.partner.status !== 'APPROVED') return null;
    void this.prisma.exchangeApiKey.update({ where: { id: k.id }, data: { lastUsedAt: new Date() } }).catch(() => undefined);
    return k.partner;
  }

  /** Tells a partner's system about a change, signed with their secret. Never blocks or throws. */
  private webhook(p: Pick<ExchangePartner, 'webhookUrl' | 'webhookSecret'>, type: string, data: Record<string, unknown>) {
    if (!p.webhookUrl || !p.webhookSecret) return;
    const body = JSON.stringify({ type, at: new Date().toISOString(), data });
    const sig = createHmac('sha256', p.webhookSecret).update(body).digest('hex');
    void fetch(p.webhookUrl, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Eresi-Signature': `sha256=${sig}` }, body, signal: AbortSignal.timeout(8000) }).catch(() => undefined);
  }

  // ─── Campaigns ────────────────────────────────────────────────────────────

  async createCampaign(userId: string, dto: {
    kind: 'LEAD' | 'SALES'; name: string; propertyId: string; unitTypeIds?: string[]; startsAt?: string; endsAt?: string; openToAll?: boolean; allowedPartnerIds?: string[];
    budget?: number; costPerLead?: number; leadRequirements?: Record<string, unknown>;
    askingPrice?: number; commissionType?: 'FIXED' | 'PERCENT'; commission?: number; conditions?: string; inventory?: number; protectionDays?: number;
  }) {
    const dev = await this.developerOf(userId);
    const p = await this.prisma.property.findFirst({ where: { id: dto.propertyId, developerId: dev.id }, select: { id: true, priceFrom: true } });
    if (!p) throw new BadRequestException('Choose one of your own developments');
    if (dto.kind === 'LEAD') {
      if (!dto.budget || !dto.costPerLead || dto.costPerLead > dto.budget) throw new BadRequestException('Set a budget and a price per lead no bigger than the budget');
    } else if (!dto.commission || dto.commission <= 0 || (dto.commissionType === 'PERCENT' && dto.commission > 20)) {
      throw new BadRequestException('Set the commission (a fixed amount, or a percent up to 20)');
    }
    const c = await this.prisma.exchangeCampaign.create({
      data: {
        kind: dto.kind, name: dto.name.trim(), developerId: dev.id, propertyId: p.id, unitTypeIds: dto.unitTypeIds ?? [],
        startsAt: dto.startsAt ? new Date(dto.startsAt) : null, endsAt: dto.endsAt ? new Date(dto.endsAt) : null,
        openToAll: dto.openToAll ?? true, allowedPartnerIds: dto.allowedPartnerIds ?? [], createdById: userId,
        ...(dto.kind === 'LEAD'
          ? { budget: dto.budget, costPerLead: dto.costPerLead, leadRequirements: (dto.leadRequirements ?? {}) as Prisma.InputJsonValue }
          : { askingPrice: dto.askingPrice ?? p.priceFrom, commissionType: dto.commissionType ?? 'FIXED', commission: dto.commission, conditions: dto.conditions?.trim() || null, inventory: dto.inventory ?? null, protectionDays: dto.protectionDays ?? 90 }),
      },
    });
    await this.event('campaign.created', { name: c.name, kind: c.kind }, c.id, userId);
    return c;
  }

  private async ownCampaign(userId: string, id: string) {
    const dev = await this.developerOf(userId);
    const c = await this.prisma.exchangeCampaign.findFirst({ where: { id, developerId: dev.id } });
    if (!c) throw new NotFoundException('Campaign not found');
    return { c, dev };
  }

  async updateCampaign(userId: string, id: string, dto: Partial<{ name: string; endsAt: string | null; openToAll: boolean; allowedPartnerIds: string[]; conditions: string; inventory: number; leadRequirements: Record<string, unknown> }>) {
    const { c } = await this.ownCampaign(userId, id);
    const updated = await this.prisma.exchangeCampaign.update({
      where: { id },
      data: {
        ...(dto.name && { name: dto.name.trim() }),
        ...(dto.endsAt !== undefined && { endsAt: dto.endsAt ? new Date(dto.endsAt) : null }),
        ...(dto.openToAll !== undefined && { openToAll: dto.openToAll }),
        ...(dto.allowedPartnerIds && { allowedPartnerIds: dto.allowedPartnerIds }),
        // Terms partners already accepted are not changed under them.
        ...(c.status === 'DRAFT' && dto.conditions !== undefined && { conditions: dto.conditions.trim() || null }),
        ...(c.status === 'DRAFT' && dto.leadRequirements && { leadRequirements: dto.leadRequirements as Prisma.InputJsonValue }),
        ...(dto.inventory !== undefined && { inventory: dto.inventory }),
      },
    });
    await this.event('campaign.updated', dto as Record<string, unknown>, id, userId);
    return updated;
  }

  /**
   * Puts a campaign live. A lead campaign needs its budget paid first, so this
   * issues the funding invoice; a sales campaign goes live at once (the
   * commission is invoiced when a sale is confirmed).
   */
  async publish(userId: string, id: string) {
    const { c, dev } = await this.ownCampaign(userId, id);
    if (c.kind === 'SALES') {
      if (!['DRAFT', 'PAUSED'].includes(c.status)) return c;
      const live = await this.prisma.exchangeCampaign.update({ where: { id }, data: { status: 'ACTIVE' } });
      await this.event('campaign.published', {}, id, userId);
      void this.announce(id);
      return live;
    }
    if (c.fundedAt) return this.setStatus(userId, id, 'ACTIVE');
    if (c.fundingInvoiceId) {
      const open = await this.prisma.invoice.findFirst({ where: { id: c.fundingInvoiceId, status: { in: ['ISSUED', 'OVERDUE'] } } });
      if (open) return c;
    }
    const inv = await this.invoices.create({
      userId: dev.userId, kind: 'EXCHANGE_FUNDING', currency: c.currency, sendNow: true,
      lines: [{ description: `e-resi Exchange lead budget — ${c.name}`, quantity: 1, unitAmount: c.budget!, amount: c.budget! }],
      dueAt: new Date(Date.now() + 7 * 86_400_000), notes: `exchange-funding:${c.id}`,
    });
    await this.prisma.exchangeCampaign.update({ where: { id }, data: { fundingInvoiceId: inv.id } });
    await this.event('campaign.funding_invoiced', { invoiceId: inv.id, amount: c.budget }, id, userId);
    return this.prisma.exchangeCampaign.findUnique({ where: { id } });
  }

  /** Budget paid (by invoice, or marked by an admin for a bank transfer): it's held for this campaign. */
  async markFunded(campaignId: string, actorId: string | null, ref: string) {
    const c = await this.prisma.exchangeCampaign.findUnique({ where: { id: campaignId } });
    if (!c || c.kind !== 'LEAD' || c.fundedAt) return c;
    await this.prisma.$transaction(async (tx) => {
      await post(tx as never, {
        kind: 'campaign.funded', ref: `campaign:${c.id}`, key: `fund:${c.id}`, currency: c.currency, memo: ref,
        entries: [{ account: acct.cash, amount: c.budget! }, { account: acct.budget(c.id), amount: -c.budget!, campaignId: c.id }],
      });
      const starts = !c.startsAt || c.startsAt <= new Date();
      await tx.exchangeCampaign.update({ where: { id: c.id }, data: { fundedAt: new Date(), status: starts ? 'ACTIVE' : 'FUNDED' } });
    });
    await this.event('campaign.funded', { ref }, c.id, actorId);
    void this.announce(c.id);
    return this.prisma.exchangeCampaign.findUnique({ where: { id: campaignId } });
  }

  private async funded(inv: Invoice) {
    const id = (inv.notes ?? '').split('exchange-funding:')[1]?.trim().split(/\s/)[0];
    if (id) await this.markFunded(id, null, `invoice ${inv.number}`).catch((e) => this.logger.error(`Funding ${id}: ${(e as Error).message}`));
  }

  async setStatus(userId: string, id: string, status: 'ACTIVE' | 'PAUSED' | 'COMPLETED' | 'ARCHIVED') {
    const { c } = await this.ownCampaign(userId, id);
    if (status === 'ACTIVE' && c.kind === 'LEAD' && !c.fundedAt) throw new BadRequestException('Pay the budget to start this campaign');
    if (status === 'ACTIVE' && c.kind === 'LEAD' && (await balance(this.prisma, acct.budget(c.id))) < (c.costPerLead ?? 0)) throw new BadRequestException('The budget is used up. Top up with a new campaign.');
    const u = await this.prisma.exchangeCampaign.update({ where: { id }, data: { status } });
    await this.event('campaign.status', { from: c.status, to: status }, id, userId);
    if (status === 'ACTIVE') void this.announce(id);
    return u;
  }

  /** Starts funded campaigns on their date and ends any past theirs. */
  @Cron(CronExpression.EVERY_HOUR, { name: 'exchange-campaign-dates' })
  async campaignDates() {
    const now = new Date();
    const starting = await this.prisma.exchangeCampaign.findMany({ where: { status: 'FUNDED', OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, select: { id: true } });
    await this.prisma.exchangeCampaign.updateMany({ where: { id: { in: starting.map((c) => c.id) } }, data: { status: 'ACTIVE' } });
    for (const c of starting) void this.announce(c.id);
    await this.prisma.exchangeCampaign.updateMany({ where: { status: { in: ['ACTIVE', 'PAUSED', 'FUNDED'] }, endsAt: { lt: now } }, data: { status: 'COMPLETED' } });
    await this.creditReviewed().catch((e) => this.logger.error(`Crediting leads: ${(e as Error).message}`));
  }

  /** A campaign with everything its owner needs to see. */
  async campaignForDeveloper(userId: string, id: string) {
    const { c } = await this.ownCampaign(userId, id);
    return this.describe(c, true);
  }

  async campaignsForDeveloper(userId: string) {
    const dev = await this.developerOf(userId);
    const rows = await this.prisma.exchangeCampaign.findMany({ where: { developerId: dev.id, status: { not: 'ARCHIVED' } }, orderBy: { createdAt: 'desc' } });
    return Promise.all(rows.map((c) => this.describe(c, false)));
  }

  private async describe(c: ExchangeCampaign, full: boolean) {
    const [property, leadCounts, prospectCounts, sales, participants, remaining] = await Promise.all([
      this.prisma.property.findUnique({ where: { id: c.propertyId }, select: { id: true, slug: true, name: true, neighborhood: true, city: true, heroImageUrl: true, priceFrom: true, currency: true, category: true } }),
      this.prisma.exchangeLead.groupBy({ by: ['status'], where: { campaignId: c.id }, _count: { _all: true }, _sum: { amount: true } }),
      this.prisma.exchangeProspect.groupBy({ by: ['status'], where: { campaignId: c.id }, _count: { _all: true } }),
      this.prisma.exchangeSale.aggregate({ where: { campaignId: c.id, status: { not: 'REVERSED' } }, _count: { _all: true }, _sum: { commission: true, saleAmount: true } }),
      this.prisma.exchangeParticipation.count({ where: { campaignId: c.id, status: 'ACTIVE' } }),
      c.kind === 'LEAD' ? balance(this.prisma, acct.budget(c.id)) : Promise.resolve(null),
    ]);
    const leads = Object.fromEntries(leadCounts.map((g) => [g.status, g._count._all])) as Partial<Record<ExchangeLeadStatus, number>>;
    const paidLeads = (leads.ACCEPTED ?? 0) + (leads.CREDITED ?? 0) + (leads.DISPUTED ?? 0);
    const base = {
      ...c, property, participants, remaining,
      spent: c.kind === 'LEAD' && c.fundedAt ? round((c.budget ?? 0) - (remaining ?? 0)) : 0,
      stats: {
        leads, paidLeads, prospects: Object.fromEntries(prospectCounts.map((g) => [g.status, g._count._all])),
        sales: sales._count._all, commissionOwed: sales._sum.commission ?? 0, salesValue: sales._sum.saleAmount ?? 0,
      },
    };
    if (!full) return base;
    const [partners, invoice] = await Promise.all([
      this.prisma.exchangeParticipation.findMany({
        where: { campaignId: c.id }, orderBy: { createdAt: 'asc' },
        select: { status: true, createdAt: true, partner: { select: { id: true, name: true, kind: true } } },
      }),
      c.fundingInvoiceId ? this.prisma.invoice.findUnique({ where: { id: c.fundingInvoiceId }, select: { id: true, number: true, total: true, currency: true, status: true } }) : null,
    ]);
    // Each partner's results on this campaign.
    const byPartner = await this.prisma.exchangeLead.groupBy({ by: ['partnerId', 'status'], where: { campaignId: c.id }, _count: { _all: true }, _sum: { amount: true } });
    const prospectsBy = await this.prisma.exchangeProspect.groupBy({ by: ['partnerId'], where: { campaignId: c.id }, _count: { _all: true } });
    const salesBy = await this.prisma.exchangeSale.groupBy({ by: ['partnerId'], where: { campaignId: c.id, status: { not: 'REVERSED' } }, _count: { _all: true } });
    return {
      ...base, invoice,
      partners: partners.map((p) => {
        const mine = byPartner.filter((x) => x.partnerId === p.partner.id);
        const paid = mine.filter((x) => ['ACCEPTED', 'CREDITED', 'DISPUTED'].includes(x.status));
        return {
          ...p.partner, status: p.status, joinedAt: p.createdAt,
          leads: mine.reduce((n, x) => n + x._count._all, 0), accepted: paid.reduce((n, x) => n + x._count._all, 0),
          earned: paid.reduce((n, x) => n + (x._sum.amount ?? 0), 0),
          prospects: prospectsBy.find((x) => x.partnerId === p.partner.id)?._count._all ?? 0,
          sales: salesBy.find((x) => x.partnerId === p.partner.id)?._count._all ?? 0,
        };
      }).sort((a, b) => b.accepted + b.sales * 10 - (a.accepted + a.sales * 10)),
    };
  }

  // ─── Telling agents and partners ──────────────────────────────────────────

  /**
   * A campaign went live for the first time: every agent (or, for a campaign
   * open to chosen partners, just those) gets a notification, and an email
   * unless they turned opportunity emails off. Once per campaign.
   */
  async announce(campaignId: string) {
    try {
      const c = await this.prisma.exchangeCampaign.findUnique({
        where: { id: campaignId },
        include: {
          property: { select: { name: true, slug: true, neighborhood: true, city: true, heroImageUrl: true, priceFrom: true, unitTypes: { select: { id: true, units: { select: { status: true } } } } } },
          developer: { select: { companyName: true } },
        },
      });
      if (!c || c.status !== 'ACTIVE') return;
      // Claim the announcement first, so two triggers can't both send it.
      const done = await this.prisma.exchangeEvent.findFirst({ where: { campaignId, kind: 'campaign.announced' }, select: { id: true } });
      if (done) return;
      await this.event('campaign.announced', {}, campaignId, null);

      // Who hears about it: every agent, and approved outside partners; or only the partners it is open to.
      const partners = await this.prisma.exchangePartner.findMany({
        where: { status: 'APPROVED', ...(!c.openToAll && { id: { in: c.allowedPartnerIds } }) },
        select: { userId: true, agentProfileId: true },
      });
      const agentUsers = c.openToAll
        ? await this.prisma.user.findMany({ where: { role: 'AGENT', isActive: true, agentProfile: { isNot: null } }, select: { id: true } })
        : await this.prisma.user.findMany({ where: { agentProfile: { id: { in: partners.map((p) => p.agentProfileId).filter((x): x is string => !!x) } } }, select: { id: true } });
      const outside = partners.map((p) => p.userId).filter((x): x is string => !!x);
      const people = await this.prisma.user.findMany({
        where: { id: { in: [...new Set([...agentUsers.map((u) => u.id), ...outside])] }, isActive: true },
        select: { id: true, email: true, firstName: true, role: true, exchangeAlertsOff: true },
      });
      const off = new Set((await this.prisma.emailSuppression.findMany({ where: { email: { in: people.map((p) => p.email.toLowerCase()) } }, select: { email: true } })).map((x) => x.email));

      const p = c.property;
      const where = [p.neighborhood, p.city].filter(Boolean).join(', ');
      const types = c.unitTypeIds.length ? p.unitTypes.filter((t) => c.unitTypeIds.includes(t.id)) : p.unitTypes;
      const available = types.reduce((n, t) => n + t.units.filter((u) => u.status === 'AVAILABLE').length, 0);
      const price = c.askingPrice ?? p.priceFrom ?? 0;
      const cash = (v: number) => `${c.currency} ${Math.round(v).toLocaleString('en-KE')}`;
      const sales = c.kind === 'SALES';
      const pay = sales
        ? c.commissionType === 'PERCENT' ? `${c.commission}%` + (price ? ` (about ${cash((price * (c.commission ?? 0)) / 100)})` : '') : cash(c.commission ?? 0)
        : cash(c.costPerLead ?? 0);
      const title = sales ? `New: sell ${p.name} for ${pay} a sale` : `New: earn ${pay} for each buyer lead on ${p.name}`;
      const line = sales
        ? `${c.developer.companyName} will pay ${pay} for every unit you sell at ${p.name}${where ? ` in ${where}` : ''}. Register your buyer, and they’re yours for ${c.protectionDays} days once approved.`
        : `${c.developer.companyName} pays ${pay} for every verified buyer enquiry about ${p.name}${where ? ` in ${where}` : ''}. Share your link; enquiries through it count on their own.`;

      for (const u of people) {
        const path = u.role === 'AGENT' ? `/agent/opportunities/${c.id}` : `/account/partner/campaigns/${c.id}`;
        await this.notifications.createNotification(u.id, 'GENERAL', title, line, undefined, 'Exchange', path).catch(() => undefined);
      }
      const app = process.env.APP_URL ?? process.env.FRONTEND_URL ?? 'https://e-resi.com';
      const hero = p.heroImageUrl && /^https:\/\//.test(p.heroImageUrl) ? p.heroImageUrl : null;
      const mailable = people.filter((u) => !u.exchangeAlertsOff && !off.has(u.email.toLowerCase()));
      for (const u of mailable) {
        const path = u.role === 'AGENT' ? `/agent/opportunities/${c.id}` : `/account/partner/campaigns/${c.id}`;
        const url = `${app}${path}`;
        const html = renderEmail({
          title, preheader: line, heading: sales ? `Sell ${p.name}, earn ${pay} a sale` : `Earn ${pay} per buyer lead`,
          sub: `Hi ${u.firstName || 'there'},`, badge: { icon: sales ? 'partner' : 'message' },
          top: { label: 'Open e-resi', url: app }, hero: hero ? { url: hero, href: url } : null,
          blocks: [
            { type: 'text', text: line },
            { type: 'stats', rows: sales ? [
              { icon: 'card', value: pay, label: 'per sale', url },
              ...(available ? [{ icon: 'home' as const, value: String(available), label: `unit${available === 1 ? '' : 's'} available`, url }] : []),
              { icon: 'lock', value: `${c.protectionDays} days`, label: 'buyer protection', url },
            ] : [
              { icon: 'card', value: pay, label: 'per accepted lead', url },
              { icon: 'clock', value: c.endsAt ? c.endsAt.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : 'Open', label: c.endsAt ? 'last day' : 'until the budget is used', url },
            ] },
            { type: 'callout', tone: 'info', text: sales ? 'You only earn on sales the developer confirms. Register each buyer before their first viewing.' : 'Leads need the person’s consent. Duplicates and people the developer already knows are not paid.' },
          ],
          cta: { label: 'See the opportunity', url },
          footer: { why: 'You’re getting this because you sell homes on e-resi. Turn these emails off on your Opportunities page.', unsubscribe: `${app}${u.role === 'AGENT' ? '/agent/opportunities' : '/account/partner'}?alerts=off`, unsubscribeLabel: 'Turn off opportunity emails' },
        });
        await this.mail.sendPrepared({ to: u.email, subject: title, html, text: `${title}\n\n${line}\n\nSee the opportunity: ${url}` }).catch((e) => this.logger.warn(`Opportunity email to ${u.id}: ${(e as Error).message}`));
        await new Promise((r) => setTimeout(r, 300));
      }
      await this.event('campaign.announced_sent', { notified: people.length, emailed: mailable.length }, campaignId, null);
    } catch (e) {
      this.logger.error(`Announcing ${campaignId}: ${(e as Error).message}`);
    }
  }

  async alerts(userId: string) {
    const u = await this.prisma.user.findUnique({ where: { id: userId }, select: { exchangeAlertsOff: true } });
    return { email: !u?.exchangeAlertsOff };
  }
  async setAlerts(userId: string, email: boolean) {
    await this.prisma.user.update({ where: { id: userId }, data: { exchangeAlertsOff: !email } });
    return { email };
  }

  // ─── Opportunities, for partners ──────────────────────────────────────────

  private canSee(c: Pick<ExchangeCampaign, 'openToAll' | 'allowedPartnerIds'>, p: ExchangePartner) {
    return c.openToAll || c.allowedPartnerIds.includes(p.id);
  }

  /** Live campaigns this partner may join, with the home, the developer and the terms. */
  async opportunities(p: ExchangePartner, q: { kind?: 'LEAD' | 'SALES'; area?: string; minPrice?: number; maxPrice?: number; minCommission?: number; category?: string }) {
    const rows = await this.prisma.exchangeCampaign.findMany({
      where: {
        status: { in: LIVE }, ...(q.kind && { kind: q.kind }),
        OR: [{ openToAll: true }, { allowedPartnerIds: { has: p.id } }],
        property: {
          ...(q.area && { OR: [{ neighborhood: { contains: q.area, mode: 'insensitive' } }, { city: { contains: q.area, mode: 'insensitive' } }] }),
          ...(q.category && { category: q.category as never }),
        },
      },
      orderBy: { createdAt: 'desc' }, take: 200,
      include: {
        property: { select: { id: true, slug: true, name: true, neighborhood: true, city: true, heroImageUrl: true, priceFrom: true, currency: true, category: true, has3DTour: true, hasVRTour: true, hasCinematicTour: true, status: true, unitTypes: { select: { id: true, name: true, bedrooms: true, priceFrom: true, units: { select: { status: true } } } } } },
        developer: { select: { id: true, companyName: true, logoUrl: true, kybStatus: true, badgeRemovedAt: true } },
        participations: { where: { partnerId: p.id }, select: { status: true } },
      },
    });
    const out = rows.map((c) => {
      const price = c.askingPrice ?? c.property.priceFrom ?? 0;
      const commission = c.kind === 'SALES' ? (c.commissionType === 'PERCENT' ? round((price * (c.commission ?? 0)) / 100) : c.commission ?? 0) : null;
      const types = c.unitTypeIds.length ? c.property.unitTypes.filter((t) => c.unitTypeIds.includes(t.id)) : c.property.unitTypes;
      const available = types.reduce((n, t) => n + t.units.filter((u) => u.status === 'AVAILABLE').length, 0);
      return {
        id: c.id, kind: c.kind, name: c.name, status: c.status, endsAt: c.endsAt, currency: c.currency,
        property: { ...c.property, unitTypes: types.map(({ units, ...t }) => ({ ...t, available: units.filter((u) => u.status === 'AVAILABLE').length })) },
        developer: { id: c.developer.id, name: c.developer.companyName, logoUrl: c.developer.logoUrl, verified: c.developer.kybStatus === 'APPROVED' && !c.developer.badgeRemovedAt },
        askingPrice: c.kind === 'SALES' ? price : null, commission, commissionType: c.commissionType, commissionRate: c.commissionType === 'PERCENT' ? c.commission : null,
        conditions: c.conditions, inventory: c.inventory, protectionDays: c.protectionDays, available,
        costPerLead: c.costPerLead, leadRequirements: c.leadRequirements,
        joined: c.participations[0]?.status === 'ACTIVE',
      };
    }).filter((o) => (!q.minPrice || (o.askingPrice ?? o.property.priceFrom ?? 0) >= q.minPrice) && (!q.maxPrice || (o.askingPrice ?? o.property.priceFrom ?? 0) <= q.maxPrice)
      && (!q.minCommission || (o.commission ?? o.costPerLead ?? 0) >= q.minCommission));
    return out;
  }

  async opportunity(p: ExchangePartner, id: string) {
    const all = await this.opportunities(p, {});
    const o = all.find((x) => x.id === id);
    if (o) return o;
    // Joined earlier, campaign since closed: the partner still sees it.
    const joined = await this.prisma.exchangeParticipation.findUnique({ where: { campaignId_partnerId: { campaignId: id, partnerId: p.id } } });
    if (!joined) throw new NotFoundException('Opportunity not found');
    const c = await this.prisma.exchangeCampaign.findUnique({ where: { id }, include: { property: true, developer: { select: { id: true, companyName: true, logoUrl: true } } } });
    if (!c) throw new NotFoundException('Opportunity not found');
    return { id: c.id, kind: c.kind, name: c.name, status: c.status, closed: true, property: c.property, developer: { id: c.developer.id, name: c.developer.companyName, logoUrl: c.developer.logoUrl }, commission: c.commission, commissionType: c.commissionType, conditions: c.conditions, protectionDays: c.protectionDays, costPerLead: c.costPerLead, joined: true };
  }

  async join(p: ExchangePartner, campaignId: string, accept: boolean) {
    this.assertApproved(p);
    if (!accept) throw new BadRequestException('Accept the campaign terms to join');
    const c = await this.prisma.exchangeCampaign.findUnique({ where: { id: campaignId }, include: { developer: { select: { userId: true } } } });
    if (!c || !LIVE.includes(c.status) || !this.canSee(c, p)) throw new BadRequestException('This campaign is not open to join');
    if (c.kind === 'SALES' && c.inventory) {
      const sold = await this.prisma.exchangeSale.count({ where: { campaignId, status: { not: 'REVERSED' } } });
      if (sold >= c.inventory) throw new BadRequestException('Every unit in this campaign is sold');
    }
    const part = await this.prisma.exchangeParticipation.upsert({
      where: { campaignId_partnerId: { campaignId, partnerId: p.id } },
      update: { status: 'ACTIVE', acceptedTermsAt: new Date() }, create: { campaignId, partnerId: p.id },
    });
    await this.event('partner.joined', { partnerId: p.id, name: p.name }, campaignId, p.userId);
    this.notify(c.developer.userId, `${p.name} joined ${c.name}`, `A ${p.kind.toLowerCase()} is now ${c.kind === 'LEAD' ? 'sending leads' : 'selling'} for this campaign.`, `/dashboard/exchange/${c.id}`);
    return part;
  }

  async leave(p: ExchangePartner, campaignId: string) {
    await this.prisma.exchangeParticipation.updateMany({ where: { campaignId, partnerId: p.id }, data: { status: 'LEFT' } });
    await this.event('partner.left', { partnerId: p.id }, campaignId, p.userId);
    return { ok: true };
  }

  private async participating(p: ExchangePartner, campaignId: string) {
    const x = await this.prisma.exchangeParticipation.findUnique({ where: { campaignId_partnerId: { campaignId, partnerId: p.id } } });
    if (!x || x.status !== 'ACTIVE') throw new ForbiddenException('Join this campaign first');
  }

  // ─── Leads ────────────────────────────────────────────────────────────────

  /**
   * A lead in: checked, accepted (and paid for) or rejected with a reason, or
   * held for review. Only accepted leads cost the developer anything, and the
   * same person about the same development is never paid for twice.
   */
  async submitLead(p: ExchangePartner, dto: LeadInput) {
    this.assertApproved(p);
    if (dto.idempotencyKey) {
      const seen = await this.prisma.exchangeLead.findUnique({ where: { partnerId_idempotencyKey: { partnerId: p.id, idempotencyKey: dto.idempotencyKey } } });
      if (seen) return this.leadView(seen);
    }
    const c = await this.prisma.exchangeCampaign.findUnique({ where: { id: dto.campaignId }, include: { developer: { select: { userId: true } } } });
    if (!c || c.kind !== 'LEAD') throw new NotFoundException('Lead campaign not found');
    await this.participating(p, c.id);
    const key = phoneKey(dto.phone);
    const req = (c.leadRequirements ?? {}) as { email?: boolean; budget?: boolean; timeline?: boolean };
    const s = await this.settings();
    const reject = (reason: string) => ({ status: 'REJECTED' as const, reason });
    let verdict: { status: ExchangeLeadStatus; reason?: string } = { status: 'ACCEPTED' };
    const flags: string[] = [];

    if (!LIVE.includes(c.status)) verdict = reject(c.status === 'EXHAUSTED' ? 'The campaign budget is used up' : 'The campaign is not running');
    else if (c.endsAt && c.endsAt < new Date()) verdict = reject('The campaign has ended');
    else if (!dto.consent) verdict = reject('No consent recorded from the person to share their details');
    else if (!dto.name?.trim() || dto.name.trim().length < 2) verdict = reject('Missing name');
    else if (!key) verdict = reject('The phone number is not valid');
    else if (req.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(dto.email ?? '')) verdict = reject('An email address is required for this campaign');
    else if (req.budget && !dto.budget) verdict = reject('A budget is required for this campaign');
    else if (req.timeline && !dto.timeline) verdict = reject('A purchase timeline is required for this campaign');
    else {
      const since = new Date(Date.now() - s.duplicateDays * 86_400_000);
      const dupLead = await this.prisma.exchangeLead.findFirst({
        where: { phoneKey: key, campaign: { propertyId: c.propertyId }, status: { notIn: ['REJECTED'] }, createdAt: { gte: since } }, select: { id: true },
      });
      const known = dupLead ? null : await this.knownBuyer(c.propertyId, key, since, dto.inquiryId);
      if (dupLead) verdict = reject('This person already enquired about this development recently');
      else if (known) verdict = reject('This person was already in touch with the developer');
      else {
        // Signs of made-up or bulk leads go to a person instead of paying out.
        const hour = await this.prisma.exchangeLead.count({ where: { partnerId: p.id, createdAt: { gte: new Date(Date.now() - 3_600_000) } } });
        if (hour >= 40) flags.push('many-leads-this-hour');
        if (/\d/.test(dto.name) || /(.)\1{3,}/i.test(dto.name)) flags.push('odd-name');
        if (dto.email && /(test|fake|example)\./i.test(dto.email)) flags.push('odd-email');
        if (flags.length) verdict = { status: 'UNDER_REVIEW', reason: 'Held for a quick check' };
      }
    }
    if (dto.verifiedUser) flags.push('signed-in-user');

    const s2 = await this.settings();
    const price = c.costPerLead ?? 0;
    const fee = round((price * s2.feePercent) / 100);
    const lead = await this.prisma.$transaction(async (tx) => {
      const created = await tx.exchangeLead.create({
        data: {
          campaignId: c.id, partnerId: p.id, name: dto.name?.trim() ?? '', phone: dto.phone?.trim() ?? '', phoneKey: key ?? (dto.phone ?? '').replace(/\D/g, ''),
          email: dto.email?.trim() || null, message: dto.message?.trim() || null, consentAt: dto.consent ? new Date() : null,
          extra: { budget: dto.budget, timeline: dto.timeline, location: dto.location, intention: dto.intention, propertyType: dto.propertyType } as Prisma.InputJsonValue,
          source: dto.source ?? 'API', status: verdict.status, rejectReason: verdict.status === 'REJECTED' ? verdict.reason : null, flags,
          inquiryId: dto.inquiryId ?? null, idempotencyKey: dto.idempotencyKey ?? null,
        },
      });
      if (verdict.status === 'ACCEPTED') return this.acceptIn(tx as never, created.id, c, price, fee, s2.reviewDays);
      return created;
    });
    // Out of budget after this one: stop taking paid leads.
    if (lead.status === 'ACCEPTED' && (await balance(this.prisma, acct.budget(c.id))) < price) {
      await this.prisma.exchangeCampaign.update({ where: { id: c.id }, data: { status: 'EXHAUSTED' } });
      await this.event('campaign.exhausted', {}, c.id, null);
      this.notify(c.developer.userId, `${c.name} has used its budget`, 'It stopped taking paid leads. Start a new campaign to keep them coming.', `/dashboard/exchange/${c.id}`);
    }
    // Make sure the developer can act on it in their usual leads list.
    if (lead.status !== 'REJECTED' && !dto.inquiryId) await this.inquiryFor(lead.id, c, p).catch(() => undefined);
    await this.event(`lead.${lead.status.toLowerCase()}`, { leadId: lead.id, partnerId: p.id, reason: verdict.reason }, c.id, p.userId);
    this.webhook(p, 'lead.status', { id: lead.id, campaignId: c.id, status: lead.status, reason: lead.rejectReason });
    return this.leadView(lead);
  }

  /** Someone the developer already knew: an earlier enquiry, viewing or reservation not from this lead. */
  private async knownBuyer(propertyId: string, key: string, since: Date, inquiryId?: string) {
    const tail = key.slice(-9);
    const [inq, book] = await Promise.all([
      this.prisma.inquiry.findFirst({ where: { propertyId, phone: { contains: tail }, createdAt: { gte: since }, ...(inquiryId && { id: { not: inquiryId } }) }, select: { id: true } }),
      this.prisma.booking.findFirst({ where: { propertyId, phone: { contains: tail }, createdAt: { gte: since } }, select: { id: true } }).catch(() => null),
    ]);
    return inq ?? book;
  }

  /** Accepts a lead: the budget pays the partner (less e-resi's share), held for the review window. */
  private async acceptIn(tx: PrismaService, leadId: string, c: ExchangeCampaign, price: number, fee: number, reviewDays: number) {
    const { partnerId } = (await tx.exchangeLead.findUnique({ where: { id: leadId }, select: { partnerId: true } }))!;
    await post(tx, {
      kind: 'lead.accepted', ref: `lead:${leadId}`, key: `accept:${leadId}`, currency: c.currency,
      entries: [
        { account: acct.budget(c.id), amount: price, campaignId: c.id },
        { account: acct.pending(partnerId), amount: -(price - fee), campaignId: c.id, partnerId },
        { account: acct.fees, amount: -fee, campaignId: c.id },
      ],
    });
    return tx.exchangeLead.update({ where: { id: leadId }, data: { status: 'ACCEPTED', amount: price - fee, fee, decidedAt: new Date(), reviewUntil: new Date(Date.now() + reviewDays * 86_400_000) } });
  }

  private async inquiryFor(leadId: string, c: ExchangeCampaign, p: ExchangePartner) {
    const l = await this.prisma.exchangeLead.findUnique({ where: { id: leadId } });
    if (!l) return;
    const extra = (l.extra ?? {}) as Record<string, string | undefined>;
    const lines = [l.message, extra.budget && `Budget: ${extra.budget}`, extra.timeline && `Timeline: ${extra.timeline}`, extra.location && `Area: ${extra.location}`, `Sent through e-resi Exchange by ${p.name}.`].filter(Boolean);
    const inq = await this.prisma.inquiry.create({
      data: { propertyId: c.propertyId, name: l.name, phone: l.phone, email: l.email, message: lines.join('\n'), ...(p.agentProfileId && { agentId: p.agentProfileId }) },
    });
    await this.prisma.exchangeLead.update({ where: { id: leadId }, data: { inquiryId: inq.id } });
  }

  /** A lead from an enquiry made through an agent's tracked link on a development with a running lead campaign. */
  async leadFromInquiry(inq: { id: string; propertyId: string | null; agentId: string | null; name: string; phone: string | null; email: string | null; message: string | null; userId?: string | null }) {
    if (!inq.propertyId || !inq.agentId || !inq.phone) return;
    const partner = await this.prisma.exchangePartner.findUnique({ where: { agentProfileId: inq.agentId } });
    if (!partner || partner.status !== 'APPROVED') return;
    const c = await this.prisma.exchangeCampaign.findFirst({
      where: { kind: 'LEAD', status: 'ACTIVE', propertyId: inq.propertyId, participations: { some: { partnerId: partner.id, status: 'ACTIVE' } } },
    });
    if (!c) return;
    await this.submitLead(partner, {
      campaignId: c.id, name: inq.name, phone: inq.phone, email: inq.email ?? undefined, message: inq.message ?? undefined,
      consent: true, source: 'LINK', inquiryId: inq.id, idempotencyKey: `inquiry:${inq.id}`, verifiedUser: !!inq.userId,
    }).catch((e) => this.logger.warn(`Lead from enquiry ${inq.id}: ${(e as Error).message}`));
  }

  private leadView(l: { id: string; campaignId: string; status: ExchangeLeadStatus; rejectReason: string | null; amount: number; reviewUntil: Date | null; createdAt: Date }) {
    return { id: l.id, campaignId: l.campaignId, status: l.status, reason: l.rejectReason, earning: l.amount, reviewUntil: l.reviewUntil, createdAt: l.createdAt };
  }

  async leadsForDeveloper(userId: string, campaignId: string, status?: string) {
    await this.ownCampaign(userId, campaignId);
    return this.prisma.exchangeLead.findMany({
      where: { campaignId, ...(status && { status: status as ExchangeLeadStatus }) }, orderBy: { createdAt: 'desc' }, take: 300,
      select: { id: true, name: true, phone: true, email: true, message: true, extra: true, status: true, rejectReason: true, flags: true, amount: true, fee: true, reviewUntil: true, disputeReason: true, source: true, createdAt: true, partner: { select: { id: true, name: true, kind: true } } },
    });
  }

  async leadsForPartner(p: ExchangePartner, campaignId?: string, status?: string) {
    return this.prisma.exchangeLead.findMany({
      where: { partnerId: p.id, ...(campaignId && { campaignId }), ...(status && { status: status as ExchangeLeadStatus }) }, orderBy: { createdAt: 'desc' }, take: 300,
      select: { id: true, name: true, status: true, rejectReason: true, amount: true, reviewUntil: true, source: true, createdAt: true, campaign: { select: { id: true, name: true } } },
    });
  }

  /** The developer questions an accepted lead inside its review window; an admin decides. */
  async dispute(userId: string, leadId: string, reason: string) {
    const l = await this.prisma.exchangeLead.findUnique({ where: { id: leadId }, include: { campaign: true, partner: true } });
    if (!l) throw new NotFoundException('Lead not found');
    await this.ownCampaign(userId, l.campaignId);
    if (l.status !== 'ACCEPTED') throw new BadRequestException('Only accepted leads in their review window can be disputed');
    if (l.reviewUntil && l.reviewUntil < new Date()) throw new BadRequestException('The review window for this lead has closed');
    if (reason.trim().length < 5) throw new BadRequestException('Say what is wrong with this lead');
    const u = await this.prisma.exchangeLead.update({ where: { id: leadId }, data: { status: 'DISPUTED', disputeReason: reason.trim() } });
    await this.event('lead.disputed', { leadId, reason }, l.campaignId, userId);
    this.notify(l.partner.userId, 'A lead was disputed', `The developer questioned a lead for ${l.campaign.name}: ${reason}. e-resi will decide.`, '/account/partner?tab=leads');
    this.webhook(l.partner, 'lead.status', { id: l.id, status: 'DISPUTED', reason });
    return u;
  }

  /** Admin: a disputed or held lead is paid (accepted) or not (rejected, and refunded to the budget). */
  async decideLead(adminId: string, leadId: string, accept: boolean, reason?: string) {
    const l = await this.prisma.exchangeLead.findUnique({ where: { id: leadId }, include: { campaign: true, partner: true } });
    if (!l) throw new NotFoundException('Lead not found');
    const s = await this.settings();
    if (l.status === 'UNDER_REVIEW') {
      if (accept) {
        const price = l.campaign.costPerLead ?? 0;
        if ((await balance(this.prisma, acct.budget(l.campaignId))) < price) throw new BadRequestException('The campaign budget cannot cover this lead');
        await this.prisma.$transaction((tx) => this.acceptIn(tx as never, l.id, l.campaign, price, round((price * s.feePercent) / 100), s.reviewDays));
      } else {
        await this.prisma.exchangeLead.update({ where: { id: l.id }, data: { status: 'REJECTED', rejectReason: reason?.trim() || 'Did not pass the quality check', decidedAt: new Date() } });
      }
    } else if (l.status === 'DISPUTED') {
      if (accept) await this.prisma.exchangeLead.update({ where: { id: l.id }, data: { status: 'ACCEPTED', decidedAt: new Date() } });
      else {
        // Upheld: the partner's pending earning and e-resi's share go back to the budget.
        await this.prisma.$transaction(async (tx) => {
          await post(tx as never, {
            kind: 'lead.reversed', ref: `lead:${l.id}`, key: `reverse:${l.id}`, currency: l.campaign.currency, memo: reason,
            entries: [
              { account: acct.pending(l.partnerId), amount: l.amount, partnerId: l.partnerId, campaignId: l.campaignId },
              { account: acct.fees, amount: l.fee, campaignId: l.campaignId },
              { account: acct.budget(l.campaignId), amount: -(l.amount + l.fee), campaignId: l.campaignId },
            ],
          });
          await tx.exchangeLead.update({ where: { id: l.id }, data: { status: 'REJECTED', rejectReason: reason?.trim() || 'Dispute upheld', decidedAt: new Date() } });
          if (l.campaign.status === 'EXHAUSTED') await tx.exchangeCampaign.update({ where: { id: l.campaignId }, data: { status: 'ACTIVE' } });
        });
      }
    } else throw new BadRequestException('This lead has no decision waiting');
    const fresh = await this.prisma.exchangeLead.findUnique({ where: { id: l.id } });
    await this.event('lead.decided', { leadId, accept, reason }, l.campaignId, adminId);
    this.webhook(l.partner, 'lead.status', { id: l.id, status: fresh?.status, reason: fresh?.rejectReason });
    return fresh;
  }

  /** Review window over: the earning becomes withdrawable. */
  async creditReviewed() {
    const due = await this.prisma.exchangeLead.findMany({ where: { status: 'ACCEPTED', reviewUntil: { lt: new Date() } }, take: 500, include: { campaign: { select: { currency: true } }, partner: true } });
    for (const l of due) {
      await this.prisma.$transaction(async (tx) => {
        await post(tx as never, {
          kind: 'lead.credited', ref: `lead:${l.id}`, key: `credit:${l.id}`, currency: l.campaign.currency,
          entries: [{ account: acct.pending(l.partnerId), amount: l.amount, partnerId: l.partnerId, campaignId: l.campaignId }, { account: acct.available(l.partnerId), amount: -l.amount, partnerId: l.partnerId, campaignId: l.campaignId }],
        });
        await tx.exchangeLead.update({ where: { id: l.id }, data: { status: 'CREDITED' } });
      });
      this.webhook(l.partner, 'lead.status', { id: l.id, status: 'CREDITED' });
    }
    return due.length;
  }

  // ─── Prospects and sales ──────────────────────────────────────────────────

  async registerProspect(p: ExchangePartner, dto: { campaignId: string; name: string; phone: string; email?: string; unitLabel?: string; notes?: string; consent: boolean }) {
    this.assertApproved(p);
    const c = await this.prisma.exchangeCampaign.findUnique({ where: { id: dto.campaignId }, include: { developer: { select: { userId: true } } } });
    if (!c || c.kind !== 'SALES') throw new NotFoundException('Sales campaign not found');
    if (!LIVE.includes(c.status)) throw new BadRequestException('This campaign is not taking new buyers');
    await this.participating(p, c.id);
    if (!dto.consent) throw new BadRequestException('Confirm the buyer agreed to share their details');
    const key = phoneKey(dto.phone);
    if (!key) throw new BadRequestException('The phone number is not valid');

    // Already someone else's protected buyer for this development: not theirs to claim.
    const taken = await this.prisma.exchangeProspect.findFirst({
      where: { phoneKey: key, campaign: { propertyId: c.propertyId }, partnerId: { not: p.id }, status: { notIn: ['DECLINED', 'LOST'] }, OR: [{ status: 'PENDING' }, { protectedUntil: { gt: new Date() } }] },
      select: { id: true },
    });
    const mine = await this.prisma.exchangeProspect.findFirst({ where: { phoneKey: key, campaignId: c.id, partnerId: p.id, status: { notIn: ['DECLINED', 'LOST'] } } });
    if (mine) return mine;
    const flags: string[] = [];
    if (await this.knownBuyer(c.propertyId, key, new Date(Date.now() - 365 * 86_400_000))) flags.push('existing-developer-contact');
    const declined = !!taken;
    const pr = await this.prisma.exchangeProspect.create({
      data: {
        campaignId: c.id, partnerId: p.id, name: dto.name.trim(), phone: dto.phone.trim(), phoneKey: key, email: dto.email?.trim() || null,
        unitLabel: dto.unitLabel?.trim() || null, notes: dto.notes?.trim() || null, consentAt: new Date(), flags,
        status: declined ? 'DECLINED' : 'PENDING', declineReason: declined ? 'Already registered by another partner' : null,
        history: [{ status: declined ? 'DECLINED' : 'PENDING', at: new Date().toISOString(), by: p.name, note: declined ? 'Already registered by another partner' : 'Registered' }] as Prisma.InputJsonValue,
      },
    });
    await this.event('prospect.registered', { prospectId: pr.id, partnerId: p.id, declined, flags }, c.id, p.userId);
    if (!declined) this.notify(c.developer.userId, `New buyer registered for ${c.name}`, `${p.name} registered ${pr.name}. Approve or decline within the campaign rules.`, `/dashboard/exchange/${c.id}?tab=prospects`);
    return pr;
  }

  private async step(prospectId: string, status: ExchangeProspectStatus, by: string, note?: string, extra: Prisma.ExchangeProspectUpdateInput = {}) {
    const pr = await this.prisma.exchangeProspect.findUnique({ where: { id: prospectId }, include: { partner: true } });
    if (!pr) throw new NotFoundException('Buyer not found');
    const history = [...((pr.history as unknown[]) ?? []), { status, at: new Date().toISOString(), by, note: note ?? null }];
    const u = await this.prisma.exchangeProspect.update({ where: { id: prospectId }, data: { status, history: history as Prisma.InputJsonValue, ...extra } });
    await this.event('prospect.status', { prospectId, status, note }, pr.campaignId, null);
    this.webhook(pr.partner, 'prospect.status', { id: pr.id, campaignId: pr.campaignId, status, note });
    return u;
  }

  /** Developer: approve (protection starts) or decline (with a reason) a registered buyer. */
  async decideProspect(userId: string, prospectId: string, approve: boolean, reason?: string) {
    const pr = await this.prisma.exchangeProspect.findUnique({ where: { id: prospectId }, include: { campaign: true, partner: true } });
    if (!pr) throw new NotFoundException('Buyer not found');
    await this.ownCampaign(userId, pr.campaignId);
    if (pr.status !== 'PENDING') throw new BadRequestException('This buyer was already decided');
    if (!approve && !reason?.trim()) throw new BadRequestException('Give the partner a reason');
    const u = approve
      ? await this.step(prospectId, 'APPROVED', 'Developer', 'Approved', { approvedAt: new Date(), protectedUntil: new Date(Date.now() + pr.campaign.protectionDays * 86_400_000) })
      : await this.step(prospectId, 'DECLINED', 'Developer', reason, { declineReason: reason!.trim() });
    this.notify(pr.partner.userId ?? (await this.agentUser(pr.partner)), approve ? 'Buyer approved' : 'Buyer declined', approve ? `${pr.name} is protected as your buyer for ${pr.campaign.protectionDays} days.` : `${pr.name}: ${reason}`, this.partnerPath(pr.partner, pr.campaignId));
    return u;
  }

  private async agentUser(p: ExchangePartner) {
    if (!p.agentProfileId) return null;
    return (await this.prisma.agentProfile.findUnique({ where: { id: p.agentProfileId }, select: { userId: true } }))?.userId ?? null;
  }
  private partnerPath(p: ExchangePartner, campaignId: string) { return p.agentProfileId ? `/agent/opportunities/${campaignId}` : `/account/partner/campaigns/${campaignId}`; }

  /** The partner moves their buyer along (contacted, viewing, negotiation). Later steps are the developer's. */
  async partnerStep(p: ExchangePartner, prospectId: string, status: ExchangeProspectStatus, note?: string) {
    const pr = await this.prisma.exchangeProspect.findFirst({ where: { id: prospectId, partnerId: p.id } });
    if (!pr) throw new NotFoundException('Buyer not found');
    if (!AGENT_STEPS.includes(status) || !PIPELINE.includes(pr.status) || ['SOLD', 'LOST'].includes(pr.status)) throw new BadRequestException('That step is for the developer');
    return this.step(prospectId, status, p.name, note);
  }

  async developerStep(userId: string, prospectId: string, status: ExchangeProspectStatus, note?: string) {
    const pr = await this.prisma.exchangeProspect.findUnique({ where: { id: prospectId } });
    if (!pr) throw new NotFoundException('Buyer not found');
    await this.ownCampaign(userId, pr.campaignId);
    if (pr.status === 'PENDING' || pr.status === 'DECLINED' || pr.status === 'SOLD') throw new BadRequestException('Approve the buyer first');
    if (status === 'SOLD') throw new BadRequestException('Use Confirm sale to record a sale');
    return this.step(prospectId, status, 'Developer', note);
  }

  /**
   * The developer confirms a sale to an approved buyer: the commission is set,
   * owed by the developer (invoiced) and pending for the partner until paid.
   * An agent marking a home sold never does this.
   */
  async confirmSale(userId: string, prospectId: string, dto: { unitRef: string; saleAmount: number; buyerRef?: string; evidence?: string }) {
    const pr = await this.prisma.exchangeProspect.findUnique({ where: { id: prospectId }, include: { campaign: true, partner: true, sale: true } });
    if (!pr) throw new NotFoundException('Buyer not found');
    const { dev } = await this.ownCampaign(userId, pr.campaignId);
    if (pr.sale) throw new BadRequestException('This sale is already confirmed');
    if (!pr.approvedAt || ['PENDING', 'DECLINED'].includes(pr.status)) throw new BadRequestException('Only approved buyers earn commission');
    if (!dto.unitRef?.trim() || !(dto.saleAmount > 0)) throw new BadRequestException('Give the unit and the sale amount');
    const c = pr.campaign;
    const commission = round(c.commissionType === 'PERCENT' ? (dto.saleAmount * (c.commission ?? 0)) / 100 : c.commission ?? 0);
    const s = await this.settings();
    const fee = round((commission * s.feePercent) / 100);
    const sale = await this.prisma.$transaction(async (tx) => {
      const created = await tx.exchangeSale.create({
        data: { campaignId: c.id, prospectId: pr.id, partnerId: pr.partnerId, unitRef: dto.unitRef.trim(), buyerRef: dto.buyerRef?.trim() || null, saleAmount: dto.saleAmount, commission, fee, evidence: dto.evidence?.trim() || null, confirmedById: userId },
      });
      await post(tx as never, {
        kind: 'sale.commission', ref: `sale:${created.id}`, key: `commission:${created.id}`, currency: c.currency,
        entries: [
          { account: acct.receivable(dev.id), amount: commission, campaignId: c.id },
          { account: acct.pending(pr.partnerId), amount: -(commission - fee), partnerId: pr.partnerId, campaignId: c.id },
          { account: acct.fees, amount: -fee, campaignId: c.id },
        ],
      });
      return created;
    });
    await this.step(pr.id, 'SOLD', 'Developer', `Sale confirmed: ${dto.unitRef}`);
    const inv = await this.invoices.create({
      userId: dev.userId, kind: 'EXCHANGE_COMMISSION', currency: c.currency, sendNow: true,
      lines: [{ description: `Sales commission — ${c.name}, unit ${dto.unitRef} (${pr.partner.name})`, quantity: 1, unitAmount: commission, amount: commission }],
      dueAt: new Date(Date.now() + 14 * 86_400_000), notes: `exchange-commission:${sale.id}`,
    });
    await this.prisma.exchangeSale.update({ where: { id: sale.id }, data: { invoiceId: inv.id } });
    if (c.inventory && (await this.prisma.exchangeSale.count({ where: { campaignId: c.id, status: { not: 'REVERSED' } } })) >= c.inventory) {
      await this.prisma.exchangeCampaign.update({ where: { id: c.id }, data: { status: 'COMPLETED' } });
    }
    await this.event('sale.confirmed', { saleId: sale.id, unitRef: dto.unitRef, saleAmount: dto.saleAmount, commission }, c.id, userId);
    this.notify(pr.partner.userId ?? (await this.agentUser(pr.partner)), 'Sale confirmed', `${c.name}, ${dto.unitRef}: your commission of ${c.currency} ${(commission - fee).toLocaleString()} is pending until the developer pays it.`, this.partnerPath(pr.partner, c.id));
    this.webhook(pr.partner, 'sale.confirmed', { id: sale.id, campaignId: c.id, prospectId: pr.id, commission: commission - fee });
    return sale;
  }

  private async commissionPaid(inv: Invoice) {
    const id = (inv.notes ?? '').split('exchange-commission:')[1]?.trim().split(/\s/)[0];
    if (!id) return;
    const sale = await this.prisma.exchangeSale.findUnique({ where: { id }, include: { campaign: true, partner: true } });
    if (!sale || sale.status !== 'APPROVED') return;
    const net = sale.commission - sale.fee;
    await this.prisma.$transaction(async (tx) => {
      await post(tx as never, {
        kind: 'sale.paid', ref: `sale:${sale.id}`, key: `commission-paid:${sale.id}`, currency: sale.campaign.currency, memo: `invoice ${inv.number}`,
        entries: [
          { account: acct.cash, amount: sale.commission },
          { account: acct.receivable(sale.campaign.developerId), amount: -sale.commission, campaignId: sale.campaignId },
          { account: acct.pending(sale.partnerId), amount: net, partnerId: sale.partnerId, campaignId: sale.campaignId },
          { account: acct.available(sale.partnerId), amount: -net, partnerId: sale.partnerId, campaignId: sale.campaignId },
        ],
      });
      await tx.exchangeSale.update({ where: { id: sale.id }, data: { status: 'PAYABLE', paidAt: new Date() } });
    });
    await this.event('sale.commission_paid', { saleId: sale.id }, sale.campaignId, null);
    this.notify(sale.partner.userId ?? (await this.agentUser(sale.partner)), 'Commission ready to withdraw', `${sale.campaign.name}: ${sale.campaign.currency} ${net.toLocaleString()} is available.`, sale.partner.agentProfileId ? '/agent/earnings' : '/account/partner?tab=earnings');
  }

  async prospectsForDeveloper(userId: string, campaignId: string) {
    await this.ownCampaign(userId, campaignId);
    return this.prisma.exchangeProspect.findMany({
      where: { campaignId }, orderBy: { createdAt: 'desc' }, take: 300,
      include: { partner: { select: { id: true, name: true, kind: true } }, sale: true },
    });
  }

  async prospectsForPartner(p: ExchangePartner, campaignId?: string) {
    return this.prisma.exchangeProspect.findMany({
      where: { partnerId: p.id, ...(campaignId && { campaignId }) }, orderBy: { createdAt: 'desc' }, take: 300,
      include: { campaign: { select: { id: true, name: true, commission: true, commissionType: true, currency: true } }, sale: { select: { commission: true, fee: true, status: true, unitRef: true } } },
    });
  }

  // ─── Wallets, payouts ─────────────────────────────────────────────────────

  async wallet(p: ExchangePartner) {
    const b = await balances(this.prisma, [acct.pending(p.id), acct.available(p.id), acct.hold(p.id)]);
    const [paid, txns, s, byCampaign] = await Promise.all([
      this.prisma.exchangePayout.aggregate({ where: { partnerId: p.id, status: 'PAID' }, _sum: { amount: true } }),
      this.prisma.ledgerEntry.findMany({
        where: { partnerId: p.id }, orderBy: { createdAt: 'desc' }, take: 100,
        select: { id: true, account: true, amount: true, currency: true, createdAt: true, campaignId: true, txn: { select: { kind: true, ref: true, memo: true } } },
      }),
      this.settings(),
      this.prisma.ledgerEntry.groupBy({ by: ['campaignId'], where: { partnerId: p.id, account: acct.pending(p.id), amount: { lt: 0 } }, _sum: { amount: true } }),
    ]);
    const names = await this.prisma.exchangeCampaign.findMany({ where: { id: { in: byCampaign.map((x) => x.campaignId).filter((x): x is string => !!x) } }, select: { id: true, name: true } });
    const reversed = await this.prisma.ledgerEntry.aggregate({ where: { partnerId: p.id, account: acct.pending(p.id), txn: { kind: 'lead.reversed' } }, _sum: { amount: true } });
    return {
      currency: 'KES', pending: b[acct.pending(p.id)], available: b[acct.available(p.id)], inPayout: b[acct.hold(p.id)],
      paid: paid._sum.amount ?? 0, reversed: round(reversed._sum.amount ?? 0),
      total: round(b[acct.pending(p.id)] + b[acct.available(p.id)] + b[acct.hold(p.id)] + (paid._sum.amount ?? 0)),
      minPayout: s.minPayout, payoutMethod: p.payoutMethod, payoutAccount: p.payoutAccount,
      byCampaign: byCampaign.map((x) => ({ campaignId: x.campaignId, name: names.find((n) => n.id === x.campaignId)?.name ?? 'Campaign', earned: round(-(x._sum.amount ?? 0)) })),
      transactions: txns.filter((t) => t.account !== acct.hold(p.id) || t.txn.kind.startsWith('payout')).map((t) => ({ id: t.id, kind: t.txn.kind, account: t.account.split(':').pop(), amount: -t.amount, currency: t.currency, at: t.createdAt, memo: t.txn.memo, campaignId: t.campaignId })),
      payouts: await this.prisma.exchangePayout.findMany({ where: { partnerId: p.id }, orderBy: { requestedAt: 'desc' }, take: 50 }),
    };
  }

  async requestPayout(p: ExchangePartner, amount?: number) {
    this.assertApproved(p);
    if (!p.payoutAccount) throw new BadRequestException('Add your M-Pesa number or bank details first');
    const s = await this.settings();
    const available = await balance(this.prisma, acct.available(p.id));
    const want = round(amount ?? available);
    if (want < s.minPayout) throw new BadRequestException(`You can withdraw once you have at least KES ${s.minPayout.toLocaleString()} available`);
    if (want > available) throw new BadRequestException('That is more than you have available');
    return this.prisma.$transaction(async (tx) => {
      const po = await tx.exchangePayout.create({ data: { partnerId: p.id, amount: want, method: p.payoutMethod, account: p.payoutAccount! } });
      await post(tx as never, {
        kind: 'payout.requested', ref: `payout:${po.id}`, key: `payout-hold:${po.id}`,
        entries: [{ account: acct.available(p.id), amount: want, partnerId: p.id }, { account: acct.hold(p.id), amount: -want, partnerId: p.id }],
      });
      return po;
    });
  }

  /** Admin: a payout was sent (with the provider's reference) or failed (money goes back to available). */
  async settlePayout(adminId: string, id: string, paid: boolean, reference?: string, reason?: string) {
    const po = await this.prisma.exchangePayout.findUnique({ where: { id }, include: { partner: true } });
    if (!po || po.status !== 'REQUESTED') throw new BadRequestException('This payout is not waiting');
    if (paid && !reference?.trim()) throw new BadRequestException('Add the payment reference');
    await this.prisma.$transaction(async (tx) => {
      await post(tx as never, paid
        ? { kind: 'payout.paid', ref: `payout:${po.id}`, key: `payout-paid:${po.id}`, memo: reference, entries: [{ account: acct.hold(po.partnerId), amount: po.amount, partnerId: po.partnerId }, { account: acct.cash, amount: -po.amount }] }
        : { kind: 'payout.failed', ref: `payout:${po.id}`, key: `payout-failed:${po.id}`, memo: reason, entries: [{ account: acct.hold(po.partnerId), amount: po.amount, partnerId: po.partnerId }, { account: acct.available(po.partnerId), amount: -po.amount, partnerId: po.partnerId }] });
      await tx.exchangePayout.update({ where: { id }, data: paid ? { status: 'PAID', reference: reference!.trim(), paidAt: new Date(), processedById: adminId } : { status: 'FAILED', failureReason: reason?.trim() || 'Payment failed', processedById: adminId } });
    });
    this.notify(po.partner.userId ?? (await this.agentUser(po.partner)), paid ? 'Payout sent' : 'Payout failed', paid ? `KES ${po.amount.toLocaleString()} was sent (ref ${reference}).` : `KES ${po.amount.toLocaleString()} is back in your available balance: ${reason ?? 'payment failed'}.`, po.partner.agentProfileId ? '/agent/earnings' : '/account/partner?tab=earnings');
    return this.prisma.exchangePayout.findUnique({ where: { id } });
  }

  // ─── Inventory for partners (API) ─────────────────────────────────────────

  /** Developments a partner may show, from campaigns open to them. Never anything else. */
  async inventory(p: ExchangePartner) {
    const opps = await this.opportunities(p, {});
    const ids = [...new Set(opps.map((o) => o.property.id))];
    const props = await this.prisma.property.findMany({
      where: { id: { in: ids } },
      select: {
        id: true, slug: true, name: true, tagline: true, description: true, neighborhood: true, city: true, latitude: true, longitude: true, heroImageUrl: true,
        priceFrom: true, priceTo: true, currency: true, status: true, category: true, completionDate: true, features: true, updatedAt: true,
        media: { where: { type: { in: ['PHOTO', 'DRONE_PHOTO'] } }, select: { url: true }, orderBy: { order: 'asc' }, take: 20 },
        unitTypes: { select: { id: true, name: true, bedrooms: true, bathrooms: true, sqm: true, priceFrom: true, priceTo: true, units: { select: { status: true } } } },
      },
    });
    return props.map((x) => ({
      ...x, url: `https://e-resi.com/${x.slug}`, photos: x.media.map((m) => m.url),
      unitTypes: x.unitTypes.map(({ units, ...t }) => ({ ...t, available: units.filter((u) => u.status === 'AVAILABLE').length })),
      campaigns: opps.filter((o) => o.property.id === x.id).map((o) => ({ id: o.id, kind: o.kind, name: o.name, costPerLead: o.costPerLead, commission: o.commission, joined: o.joined })),
      media: undefined,
    }));
  }

  // ─── Analytics ────────────────────────────────────────────────────────────

  async developerSummary(userId: string) {
    const dev = await this.developerOf(userId);
    const camps = await this.prisma.exchangeCampaign.findMany({ where: { developerId: dev.id }, select: { id: true, kind: true, budget: true, fundedAt: true } });
    const leadIds = camps.filter((c) => c.kind === 'LEAD').map((c) => c.id);
    const [budgets, leads, sales, owed] = await Promise.all([
      balances(this.prisma, leadIds.map(acct.budget)),
      this.prisma.exchangeLead.groupBy({ by: ['status'], where: { campaignId: { in: leadIds } }, _count: { _all: true } }),
      this.prisma.exchangeSale.aggregate({ where: { campaign: { developerId: dev.id }, status: { not: 'REVERSED' } }, _count: { _all: true }, _sum: { commission: true } }),
      balance(this.prisma, acct.receivable(dev.id)),
    ]);
    const funded = camps.filter((c) => c.kind === 'LEAD' && c.fundedAt).reduce((n, c) => n + (c.budget ?? 0), 0);
    const remaining = Object.values(budgets).reduce((n, v) => n + v, 0);
    const paidLeads = leads.filter((l) => ['ACCEPTED', 'CREDITED', 'DISPUTED'].includes(l.status)).reduce((n, l) => n + l._count._all, 0);
    return {
      campaigns: camps.length, spent: round(funded - remaining), remaining: round(remaining), paidLeads,
      rejectedLeads: leads.find((l) => l.status === 'REJECTED')?._count._all ?? 0,
      costPerLead: paidLeads ? round((funded - remaining) / paidLeads) : null,
      sales: sales._count._all, commissions: sales._sum.commission ?? 0, commissionOwed: -owed,
    };
  }

  // ─── Admin ────────────────────────────────────────────────────────────────

  async adminOverview() {
    const [partners, campaigns, disputes, held, payouts, fees, cash] = await Promise.all([
      this.prisma.exchangePartner.groupBy({ by: ['status'], _count: { _all: true } }),
      this.prisma.exchangeCampaign.groupBy({ by: ['kind', 'status'], _count: { _all: true } }),
      this.prisma.exchangeLead.count({ where: { status: 'DISPUTED' } }),
      this.prisma.exchangeLead.count({ where: { status: 'UNDER_REVIEW' } }),
      this.prisma.exchangePayout.aggregate({ where: { status: 'REQUESTED' }, _count: { _all: true }, _sum: { amount: true } }),
      balance(this.prisma, acct.fees),
      this.prisma.ledgerEntry.aggregate({ where: { account: acct.cash }, _sum: { amount: true } }),
    ]);
    return { partners, campaigns, disputes, held, payouts: { count: payouts._count._all, amount: payouts._sum.amount ?? 0 }, fees, cash: cash._sum.amount ?? 0, settings: await this.settings() };
  }

  adminPartners(status?: string) {
    return this.prisma.exchangePartner.findMany({ where: status ? { status: status as never } : {}, orderBy: { createdAt: 'desc' }, take: 300, include: { _count: { select: { participations: true, leads: true, prospects: true } } } });
  }

  async setPartnerStatus(adminId: string, id: string, status: 'APPROVED' | 'REJECTED' | 'SUSPENDED', reason?: string) {
    const p = await this.prisma.exchangePartner.update({ where: { id }, data: { status, rejectedReason: status === 'APPROVED' ? null : reason?.trim() || null, ...(status === 'APPROVED' && { verifiedAt: new Date() }) } });
    await this.event('partner.status', { partnerId: id, status, reason }, null, adminId);
    const title = status === 'APPROVED' ? 'Welcome to e-resi Exchange' : status === 'SUSPENDED' ? 'Your Exchange account is suspended' : 'Your Exchange application';
    const body = status === 'APPROVED' ? 'You’re approved. You can now join campaigns, send buyers and create API keys.' : reason?.trim() || 'Contact e-resi for details.';
    this.notify(p.userId ?? (await this.agentUser(p)), title, body, p.agentProfileId ? '/agent/opportunities' : '/account/partner');
    // Outside partners aren't on e-resi every day, so the decision goes to their inbox too.
    const user = p.userId ? await this.prisma.user.findUnique({ where: { id: p.userId }, select: { email: true } }) : null;
    if (user) {
      const app = process.env.APP_URL ?? process.env.FRONTEND_URL ?? 'https://e-resi.com';
      void this.mail.sendNotice(user.email, title, title, status === 'REJECTED' ? `We can’t approve ${p.name} yet: ${body} You can correct your details and apply again.` : body,
        { label: status === 'APPROVED' ? 'Open your partner page' : 'See your application', url: `${app}/account/partner` }, { icon: 'partner' });
    }
    return p;
  }

  adminCampaigns() {
    return this.prisma.exchangeCampaign.findMany({ orderBy: { createdAt: 'desc' }, take: 300, include: { developer: { select: { companyName: true } }, property: { select: { name: true, slug: true } }, _count: { select: { leads: true, prospects: true, participations: true } } } });
  }

  adminLeads(status: string) {
    return this.prisma.exchangeLead.findMany({ where: { status: status as ExchangeLeadStatus }, orderBy: { createdAt: 'asc' }, take: 300, include: { campaign: { select: { id: true, name: true } }, partner: { select: { id: true, name: true } } } });
  }

  adminPayouts(status?: string) {
    return this.prisma.exchangePayout.findMany({ where: status ? { status: status as never } : {}, orderBy: { requestedAt: 'desc' }, take: 300, include: { partner: { select: { id: true, name: true, kind: true } } } });
  }

  async adminCampaignStatus(adminId: string, id: string, status: 'ACTIVE' | 'PAUSED' | 'ARCHIVED') {
    const c = await this.prisma.exchangeCampaign.update({ where: { id }, data: { status } });
    await this.event('campaign.status', { to: status, by: 'admin' }, id, adminId);
    if (status === 'ACTIVE') void this.announce(id);
    return c;
  }

  events(campaignId: string) {
    return this.prisma.exchangeEvent.findMany({ where: { campaignId }, orderBy: { createdAt: 'desc' }, take: 200 });
  }
}
