import {
  BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException, OnModuleInit,
} from '@nestjs/common';
import Anthropic from '@anthropic-ai/sdk';
import { ConfigService } from '@nestjs/config';
import { answerFor, coach, plainSuggestion, reasonFor, suggestReel, tagsFrom, tagWithVision, TAGS, type ListingFacts } from './reel-smarts.js';
import { createHash } from 'node:crypto';
import { Prisma, type Invoice, type PropertyCategory } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { PricingService } from '../admin/pricing.service.js';
import { InvoicesService } from '../billing/invoices.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { ExchangeRateService } from '../admin/exchange-rate.service.js';
import { areasIn, matches, priceOf } from './reel-filter.js';
import type { AdminReelLinkDto, CommentDto, CreateReelDto, FeedQueryDto, SuggestReelDto, UpdateReelDto } from './dto/reels.dto.js';

/**
 * Property reels: short vertical videos by agents and developers, each
 * optionally linked to a property for sale or a rental. A paid add-on —
 * creating reels needs a one-time unlock, priced in admin settings.
 */

const UNLOCK_NOTE = 'reels-unlock:';
const SETTINGS = [
  { key: 'reels_unlock_fee', value: '49', valueType: 'number', label: 'Property reels — unlock fee', description: 'One-time fee for an agent or developer to start posting reels. 0 makes it free.' },
];

type Viewer = { userId?: string | null; visitorId?: string | null };

const OWNER_SELECT = {
  agent: { select: { id: true, displayName: true, photoUrl: true, logoUrl: true, kind: true, kybStatus: true, badgeRemovedAt: true } },
  developer: { select: { id: true, companyName: true, logoUrl: true, kybStatus: true, badgeRemovedAt: true } },
  property: { select: { id: true, slug: true, name: true, priceFrom: true, currency: true, heroImageUrl: true, neighborhood: true, city: true } },
  rentListing: { select: { id: true, slug: true, name: true, priceFrom: true, currency: true, heroImageUrl: true, neighborhood: true, city: true } },
  owner: { select: { id: true, firstName: true, avatarUrl: true, role: true } },
} as const;

/** Just enough to narrow reels down by place and price. */
const PLACE_AND_PRICE = { neighborhood: true, city: true, priceFrom: true, currency: true } as const;
const FILTER_SELECT = {
  id: true, deal: true, city: true, neighborhood: true,
  property: { select: PLACE_AND_PRICE }, rentListing: { select: PLACE_AND_PRICE },
} as const;

type ReelRow = Prisma.ReelGetPayload<{ include: typeof OWNER_SELECT }>;

/** View counts that earn the owner a notification. */
const VIEW_MILESTONES = [10, 50, 100, 250, 500, 1000, 2500, 5000, 10000, 25000, 50000, 100000];

/** Hashtags as stored: no #, lower case, letters and digits only, no repeats. */
function cleanTags(tags?: string[]) {
  return [...new Set((tags ?? []).map((t) => t.replace(/^#+/, '').toLowerCase().replace(/[^a-z0-9]/g, '')).filter((t) => t.length >= 2 && t.length <= 40))].slice(0, 10);
}

@Injectable()
export class ReelsService implements OnModuleInit {
  private readonly logger = new Logger(ReelsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly pricing: PricingService,
    private readonly invoices: InvoicesService,
    private readonly notifications: NotificationsService,
    private readonly fx: ExchangeRateService,
    config: ConfigService,
  ) {
    const key = config.get<string>('ANTHROPIC_API_KEY');
    this.ai = key ? new Anthropic({ apiKey: key }) : null;
  }
  private readonly ai: Anthropic | null;
  /** Set when the AI refused (no credit…): tagging waits before trying again. */
  private aiPausedUntil = 0;

  async onModuleInit() {
    for (const s of SETTINGS) {
      await this.prisma.platformSetting.upsert({ where: { key: s.key }, update: {}, create: { ...s, group: 'billing' } })
        .catch((e) => this.logger.warn(`Setting ${s.key}: ${(e as Error).message}`));
    }
    this.invoices.onPaid('REELS_UNLOCK', (inv) => this.fulfil(inv));
    // Reels from before tagging existed: work out what they show, once.
    setTimeout(() => {
      void this.prisma.reel.findMany({ where: { tags: { isEmpty: true }, aiTaggedAt: null, status: { not: 'REMOVED' } }, select: { id: true }, take: 300 })
        .then(async (rows) => { for (const r of rows) await this.retag(r.id, true).catch(() => undefined); if (rows.length) this.logger.log(`Tagged ${rows.length} older reels`); })
        .catch((e) => this.logger.warn(`Tagging older reels: ${(e as Error).message}`));
    }, 20_000);
  }

  // ─── Owner identity and the unlock ────────────────────────────────────────

  private async ownerOf(userId: string) {
    const agent = await this.prisma.agentProfile.findUnique({
      where: { userId }, select: { id: true, reelsUnlockedAt: true, reelsInvoiceId: true },
    });
    if (agent) return { kind: 'AGENT' as const, ...agent };
    const dev = await this.prisma.developerProfile.findUnique({
      where: { userId }, select: { id: true, reelsUnlockedAt: true, reelsInvoiceId: true },
    });
    if (dev) return { kind: 'DEVELOPER' as const, ...dev };
    // Landlords post reels free, always tagged to one of their live listings.
    const u = await this.prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
    if (u?.role === 'LANDLORD') return { kind: 'LANDLORD' as const, id: userId, reelsUnlockedAt: new Date(0), reelsInvoiceId: null };
    throw new ForbiddenException('Reels are for agents, developers and landlords');
  }

  private async fee(userId?: string) {
    if (await this.pricing.chargesWaived(userId)) return 0;
    const n = Number(await this.pricing.getSetting('reels_unlock_fee', '49'));
    return Number.isFinite(n) && n > 0 ? n : 0;
  }

  private async markUnlocked(kind: 'AGENT' | 'DEVELOPER' | 'LANDLORD', id: string, invoiceId?: string) {
    if (kind === 'LANDLORD') return;
    const data = { reelsUnlockedAt: new Date(), ...(invoiceId && { reelsInvoiceId: invoiceId }) };
    if (kind === 'AGENT') await this.prisma.agentProfile.update({ where: { id }, data });
    else await this.prisma.developerProfile.update({ where: { id }, data });
  }

  async state(userId: string) {
    const o = await this.ownerOf(userId);
    if (o.kind === 'LANDLORD') return { unlocked: true, price: 0, currency: await this.pricing.platformCurrency(), invoice: null, landlord: true };
    const [price, currency] = await Promise.all([this.fee(userId), this.pricing.platformCurrency()]);
    // Made free after they were invoiced: they are in.
    if (!o.reelsUnlockedAt && price === 0) {
      await this.markUnlocked(o.kind, o.id);
      return { unlocked: true, price, currency, invoice: null };
    }
    const invoice = !o.reelsUnlockedAt && o.reelsInvoiceId
      ? await this.prisma.invoice.findFirst({
        where: { id: o.reelsInvoiceId, status: { in: ['ISSUED', 'OVERDUE'] } },
        select: { id: true, number: true, total: true, currency: true, status: true },
      })
      : null;
    return { unlocked: !!o.reelsUnlockedAt, price, currency, invoice };
  }

  async unlock(userId: string) {
    const o = await this.ownerOf(userId);
    if (o.reelsUnlockedAt) return this.state(userId);
    const price = await this.fee(userId);
    if (price === 0) {
      await this.markUnlocked(o.kind, o.id);
      return this.state(userId);
    }
    if (o.reelsInvoiceId) {
      const open = await this.prisma.invoice.findFirst({ where: { id: o.reelsInvoiceId, status: { in: ['ISSUED', 'OVERDUE'] } }, select: { id: true } });
      if (open) return this.state(userId);
    }
    const currency = await this.pricing.platformCurrency();
    const inv = await this.invoices.create({
      userId, kind: 'REELS_UNLOCK', currency, sendNow: true,
      lines: [{ description: 'Property reels — one-time unlock', quantity: 1, unitAmount: price, amount: price }],
      dueAt: new Date(Date.now() + 7 * 86_400_000),
      notes: `${UNLOCK_NOTE}${o.kind}:${o.id}`,
    });
    if (o.kind === 'AGENT') await this.prisma.agentProfile.update({ where: { id: o.id }, data: { reelsInvoiceId: inv.id } });
    else if (o.kind === 'DEVELOPER') await this.prisma.developerProfile.update({ where: { id: o.id }, data: { reelsInvoiceId: inv.id } });
    return this.state(userId);
  }

  private async fulfil(inv: Invoice) {
    const [kind, id] = (inv.notes?.split(UNLOCK_NOTE)[1] ?? '').trim().split(/\s/)[0]?.split(':') ?? [];
    if ((kind === 'AGENT' || kind === 'DEVELOPER') && id) {
      await this.markUnlocked(kind, id, inv.id).catch((e) => this.logger.warn(`Reels unlock ${id}: ${(e as Error).message}`));
    }
  }

  // ─── Owner: listings they can link, and their reels ───────────────────────

  async linkable(userId: string) {
    const o = await this.ownerOf(userId);
    const propSel = { id: true, slug: true, name: true, city: true, neighborhood: true, category: true, heroImageUrl: true } as const;
    const rentSel = { id: true, slug: true, name: true, city: true, neighborhood: true, category: true, heroImageUrl: true, property: { select: { category: true } } } as const;
    if (o.kind === 'AGENT') {
      const [own, assigned, rentals] = await Promise.all([
        this.prisma.property.findMany({ where: { listedByAgentId: o.id }, select: propSel, take: 200 }),
        this.prisma.propertyAssignment.findMany({
          where: { isActive: true, kind: 'SALE', partnership: { agentId: o.id, status: 'ACTIVE' } },
          select: { property: { select: propSel } }, take: 200,
        }),
        this.prisma.rentListing.findMany({
          where: { status: { not: 'ARCHIVED' }, OR: [{ listedByAgentId: o.id }, { managingAgentId: o.id }] },
          select: rentSel, take: 200,
        }),
      ]);
      const sale = [...own, ...assigned.map((a) => a.property)].filter((p, i, arr) => arr.findIndex((x) => x.id === p.id) === i);
      return this.shapeLinkable(sale, rentals);
    }
    if (o.kind === 'LANDLORD') {
      // Only listings that are live (paid, or free while the fee is off) can carry a reel.
      const rentals = await this.prisma.rentListing.findMany({
        where: { ownerId: userId, managerKind: 'OWNER', status: { in: ['AVAILABLE', 'PARTIALLY_AVAILABLE', 'FULLY_LET'] } }, select: rentSel, take: 200,
      });
      return this.shapeLinkable([], rentals);
    }
    const [sale, rentals] = await Promise.all([
      this.prisma.property.findMany({ where: { developerId: o.id }, select: propSel, take: 200 }),
      this.prisma.rentListing.findMany({ where: { developerId: o.id, listedByAgentId: null, status: { not: 'ARCHIVED' } }, select: rentSel, take: 200 }),
    ]);
    return this.shapeLinkable(sale, rentals);
  }

  private shapeLinkable(
    sale: { id: string; slug: string; name: string; city: string | null; neighborhood: string | null; category: PropertyCategory | null; heroImageUrl: string | null }[],
    rentals: { id: string; slug: string; name: string; city: string | null; neighborhood: string | null; category: PropertyCategory | null; heroImageUrl: string | null; property: { category: PropertyCategory } | null }[],
  ) {
    return [
      ...sale.map((p) => ({ deal: 'SALE' as const, id: p.id, slug: p.slug, name: p.name, city: p.city, neighborhood: p.neighborhood, category: p.category, heroImageUrl: p.heroImageUrl })),
      ...rentals.map((r) => ({ deal: 'RENT' as const, id: r.id, slug: r.slug, name: r.name, city: r.city, neighborhood: r.neighborhood, category: r.category ?? r.property?.category ?? null, heroImageUrl: r.heroImageUrl })),
    ];
  }

  /** Check a link belongs to this owner, and read what the feed ranks by. */
  private async resolveLink(userId: string, propertyId?: string, rentListingId?: string) {
    if (propertyId && rentListingId) throw new BadRequestException('Link a property or a rental, not both');
    if (!propertyId && !rentListingId) return null;
    const items = await this.linkable(userId);
    const hit = items.find((i) => (propertyId ? i.deal === 'SALE' && i.id === propertyId : i.deal === 'RENT' && i.id === rentListingId));
    if (!hit) throw new ForbiddenException('You can only link your own listings');
    return hit;
  }

  async create(userId: string, dto: CreateReelDto) {
    const o = await this.ownerOf(userId);
    const st = await this.state(userId);
    if (!st.unlocked) throw new ForbiddenException('Unlock property reels to start posting');
    const link = await this.resolveLink(userId, dto.propertyId, dto.rentListingId);
    if (o.kind === 'LANDLORD' && !link) throw new BadRequestException('Tag the listing this reel shows. Reels need a live listing.');
    const created = await this.prisma.reel.create({
      data: {
        ownerUserId: userId,
        ...(o.kind === 'AGENT' ? { agentId: o.id } : o.kind === 'DEVELOPER' ? { developerId: o.id } : {}),
        videoUrl: deliveryUrl(dto.videoUrl, dto.trimStartSec),
        thumbnailUrl: dto.thumbnailUrl ?? posterFor(dto.videoUrl, dto.trimStartSec),
        title: dto.title?.trim() || null,
        caption: dto.caption?.trim() || null,
        hashtags: cleanTags(dto.hashtags),
        durationSec: dto.durationSec !== undefined ? Math.min(dto.durationSec, REEL_MAX_SECONDS) : undefined,
        // Files in Spaces cannot be trimmed on delivery, so the player enforces the window.
        trimStartSec: dto.trimStartSec ?? null,
        ...(link?.deal === 'SALE' && { propertyId: link.id }),
        ...(link?.deal === 'RENT' && { rentListingId: link.id }),
        city: link?.city ?? dto.city?.trim() ?? null,
        neighborhood: link?.neighborhood ?? dto.neighborhood?.trim() ?? null,
        category: link?.category ?? null,
        deal: link?.deal ?? null,
      },
    });
    void this.retag(created.id, true).catch((e) => this.logger.warn(`Tagging reel ${created.id}: ${(e as Error).message}`));
    return created;
  }

  private async ownReel(userId: string, id: string) {
    const r = await this.prisma.reel.findUnique({ where: { id } });
    if (!r) throw new NotFoundException('Reel not found');
    if (r.ownerUserId !== userId) throw new ForbiddenException('Not your reel');
    return r;
  }

  async update(userId: string, id: string, dto: UpdateReelDto) {
    const r = await this.ownReel(userId, id);
    if (dto.status && r.status === 'REMOVED') throw new ForbiddenException('This reel was removed by e-resi and cannot be republished');
    const data: Prisma.ReelUpdateInput = {};
    if (dto.caption !== undefined) data.caption = dto.caption.trim() || null;
    if (dto.title !== undefined) data.title = dto.title.trim() || null;
    if (dto.hashtags !== undefined) data.hashtags = cleanTags(dto.hashtags);
    if (dto.status) data.status = dto.status;
    if (dto.propertyId !== undefined || dto.rentListingId !== undefined) {
      const link = await this.resolveLink(userId, dto.propertyId || undefined, dto.rentListingId || undefined);
      data.property = link?.deal === 'SALE' ? { connect: { id: link.id } } : { disconnect: true };
      data.rentListing = link?.deal === 'RENT' ? { connect: { id: link.id } } : { disconnect: true };
      data.deal = link?.deal ?? null;
      if (link) { data.city = link.city; data.neighborhood = link.neighborhood; data.category = link.category; }
    }
    const updated = await this.prisma.reel.update({ where: { id }, data });
    void this.retag(id, false).catch((e) => this.logger.warn(`Tagging reel ${id}: ${(e as Error).message}`));
    return updated;
  }

  // ─── What a reel shows ────────────────────────────────────────────────────

  /** The listing a reel shows, as the facts quick answers and the coach use. */
  private async listingFacts(r: { propertyId: string | null; rentListingId: string | null }): Promise<(ListingFacts & { features: string[] }) | null> {
    const kes = (v: number | null | undefined, cur: string) => (v ? `${cur} ${v >= 1e6 ? `${Number((v / 1e6).toFixed(1))}M` : v >= 1e4 ? `${Math.round(v / 1e3)}K` : v.toLocaleString('en-US')}` : null);
    if (r.propertyId) {
      const p = await this.prisma.property.findUnique({
        where: { id: r.propertyId },
        select: { name: true, slug: true, neighborhood: true, city: true, priceFrom: true, currency: true, status: true, completionDate: true, features: true, unitFeatures: true,
          unitTypes: { select: { name: true, priceFrom: true, availableCount: true }, orderBy: { bedrooms: 'asc' } } },
      });
      if (!p) return null;
      return {
        name: p.name, href: `/${p.slug}`, area: [p.neighborhood, p.city].filter(Boolean).join(', ') || null, price: kes(p.priceFrom, p.currency) && `from ${kes(p.priceFrom, p.currency)}`, rent: false,
        units: p.unitTypes.map((u) => ({ name: u.name, price: kes(u.priceFrom, p.currency), available: u.availableCount })),
        completion: p.completionDate?.toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }) ?? null, offPlan: p.status === 'OFF_PLAN' || (!!p.completionDate && p.completionDate > new Date()),
        features: [...p.features, ...p.unitFeatures],
      };
    }
    if (r.rentListingId) {
      const x = await this.prisma.rentListing.findUnique({
        where: { id: r.rentListingId },
        select: { name: true, slug: true, neighborhood: true, city: true, priceFrom: true, currency: true, features: true, furnishing: true,
          rentUnits: { select: { label: true, bedrooms: true, pricePerMonth: true, available: true } } },
      });
      if (!x) return null;
      return {
        name: x.name, href: `/rent/${x.slug}`, area: [x.neighborhood, x.city].filter(Boolean).join(', ') || null, price: kes(x.priceFrom, x.currency) && `${kes(x.priceFrom, x.currency)} a month`, rent: true,
        units: x.rentUnits.map((u) => ({ name: `${u.bedrooms}-bed ${u.label}`, price: kes(u.pricePerMonth, x.currency), available: u.available })),
        completion: null, offPlan: false, features: [...x.features, x.furnishing === 'UNFURNISHED' ? '' : x.furnishing.toLowerCase()],
      };
    }
    return null;
  }

  /**
   * Works out what a reel shows: from its listing and caption always, and
   * from the video itself when AI is available and hasn't looked yet.
   */
  async retag(id: string, withVision: boolean) {
    const r = await this.prisma.reel.findUnique({ where: { id }, select: { id: true, title: true, hashtags: true, caption: true, videoUrl: true, durationSec: true, trimStartSec: true, propertyId: true, rentListingId: true, aiTaggedAt: true, tags: true } });
    if (!r) return;
    const facts = await this.listingFacts(r);
    const base = tagsFrom([r.title, r.caption, r.hashtags.join(' '), ...(facts?.features ?? [])]);
    let seen: { tags: string[]; moments: { tag: string; sec: number }[]; summary: string | null } | null = null;
    if (withVision && !r.aiTaggedAt && this.ai && Date.now() > this.aiPausedUntil) {
      try { seen = await tagWithVision(this.ai, deliveryUrl(r.videoUrl), r.durationSec, r.videoUrl.includes('res.cloudinary.com') ? 0 : r.trimStartSec ?? 0); }
      catch (e) {
        this.aiPausedUntil = Date.now() + 30 * 60_000;
        this.logger.warn(`AI tagging paused: ${(e as Error).message.slice(0, 160)}`);
      }
    }
    await this.prisma.reel.update({
      where: { id },
      data: {
        tags: [...new Set([...base, ...(seen?.tags ?? []), ...r.tags.filter((t) => !(t in TAGS))])],
        ...(seen && { moments: seen.moments as unknown as Prisma.InputJsonValue, aiTaggedAt: new Date(), ...(seen.summary && { aiSummary: seen.summary }) }),
      },
    });
  }

  /** Tags every reel again; AI looks at the ones it hasn't seen. For admins, after AI is switched on. */
  async retagAll() {
    const rows = await this.prisma.reel.findMany({ where: { status: { not: 'REMOVED' } }, select: { id: true }, orderBy: { createdAt: 'desc' }, take: 500 });
    let done = 0;
    for (const r of rows) { await this.retag(r.id, true).catch(() => undefined); done += 1; }
    return { tagged: done, ai: !!this.ai && Date.now() > this.aiPausedUntil };
  }

  /** A title, caption and hashtags for a reel about to be posted, from its listing and stills. */
  async suggest(userId: string, dto: SuggestReelDto) {
    const o = await this.ownerOf(userId);
    const link = await this.resolveLink(userId, dto.propertyId, dto.rentListingId);
    const listing = link ? await this.listingFacts({ propertyId: link.deal === 'SALE' ? link.id : null, rentListingId: link.deal === 'RENT' ? link.id : null }) : null;
    const poster = o.kind === 'AGENT'
      ? (await this.prisma.agentProfile.findUnique({ where: { id: o.id }, select: { displayName: true } }))?.displayName ?? null
      : o.kind === 'DEVELOPER' ? (await this.prisma.developerProfile.findUnique({ where: { id: o.id }, select: { companyName: true } }))?.companyName ?? null : null;
    const input = { listing, poster, area: dto.area?.trim() || null, draft: dto.draft?.trim() || null, title: dto.title?.trim() || null, frames: dto.frames ?? [] };
    if (!this.ai || Date.now() < this.aiPausedUntil) return plainSuggestion(input);
    try { return await suggestReel(this.ai, input); }
    catch (e) {
      this.logger.warn(`Reel suggestion fell back: ${(e as Error).message.slice(0, 160)}`);
      if (/credit|billing|quota|rate/i.test((e as Error).message)) this.aiPausedUntil = Date.now() + 30 * 60_000;
      return plainSuggestion(input);
    }
  }

  /** Advice on the owner's own reel, and a caption to start from. */
  async coach(userId: string, id: string) {
    const r = await this.ownReel(userId, id);
    const facts = await this.listingFacts(r);
    const mine = await this.prisma.reel.aggregate({ where: { ownerUserId: userId, status: 'PUBLISHED' }, _avg: { viewCount: true } });
    return coach({
      caption: r.caption, durationSec: r.durationSec, linked: !!(r.propertyId || r.rentListingId), listing: facts, tags: r.tags,
      views: r.viewCount, likes: r.likeCount, comments: r.commentCount, ageDays: (Date.now() - r.createdAt.getTime()) / 86_400_000,
      status: r.status, averageViews: mine._avg.viewCount ?? 0,
    });
  }

  async remove(userId: string, id: string) {
    await this.ownReel(userId, id);
    await this.prisma.reel.delete({ where: { id } });
    return { ok: true };
  }

  async mine(userId: string) {
    const rows = await this.prisma.reel.findMany({
      where: { ownerUserId: userId }, orderBy: { createdAt: 'desc' }, take: 200, include: OWNER_SELECT,
    });
    return rows.map((r) => this.shape(r, false));
  }

  // ─── Public: the feed ─────────────────────────────────────────────────────

  /**
   * The ranked feed. A small, explainable recommender:
   *  - interest: places, kinds of home, sale-vs-rent and creators the viewer
   *    has liked or watched through (likes count three times a view),
   *  - freshness, decaying over about ten days,
   *  - engagement, log-scaled so one viral reel cannot drown the rest,
   *  - context: the page they came from (rent pages lean to rentals),
   *  - already-seen reels sink, and a daily per-viewer shuffle plus a
   *    no-same-creator-twice-in-a-row rule keep it from feeling repetitive.
   */
  async feed(q: FeedQueryDto, viewer: Viewer) {
    const limit = q.limit ?? 10;
    const offset = q.offset ?? 0;
    const where: Prisma.ReelWhereInput = {
      status: 'PUBLISHED',
      ...(q.agentId && { agentId: q.agentId }),
      ...(q.developerId && { developerId: q.developerId }),
      ...(q.only && { deal: q.only }),
      ...(q.features && { tags: { hasEvery: q.features.split('|').map((f) => f.trim()).filter(Boolean).slice(0, 6) } }),
    };
    const preferAreas = (q.preferAreas ?? '').split('|').map((a) => a.trim().toLowerCase()).filter(Boolean);
    const areas = q.areas?.split('|').map((a) => a.trim()).filter(Boolean);
    if (areas?.length || q.minPrice !== undefined || q.maxPrice !== undefined) {
      const [rows, rates] = await Promise.all([this.prisma.reel.findMany({ where, select: FILTER_SELECT }), this.fx.shillingRates()]);
      where.id = { in: rows.filter((r) => matches(r, { areas, minPrice: q.minPrice, maxPrice: q.maxPrice }, rates)).map((r) => r.id) };
    }
    const pool = await this.prisma.reel.findMany({ where, orderBy: { createdAt: 'desc' }, take: 400, include: OWNER_SELECT });
    if (pool.length === 0) return { items: [], nextOffset: null, total: 0 };

    const profile = await this.interestProfile(viewer);
    const key = viewer.userId ?? viewer.visitorId ?? 'anon';
    const day = new Date().toISOString().slice(0, 10);
    const now = Date.now();

    const scored = pool.map((r) => {
      const ageDays = (now - r.createdAt.getTime()) / 86_400_000;
      const fresh = 3 * Math.exp(-ageDays / 10);
      const engage = 0.8 * Math.log1p(r.likeCount * 2 + r.commentCount * 3 + r.viewCount * 0.2);
      const owner = r.agentId ?? r.developerId ?? '';
      const interest = 2.5 * profile.score('n', r.neighborhood) + 1.5 * profile.score('c', r.city)
        + profile.score('k', r.category) + profile.score('d', r.deal) + 1.5 * profile.score('o', owner) + 1.5 * profile.features(r.tags);
      const context = q.deal && r.deal === q.deal ? 2 : 0;
      // A smart-journey brief: lean towards their best-fit areas and budget.
      const area = (r.property?.neighborhood ?? r.rentListing?.neighborhood ?? r.neighborhood ?? '').toLowerCase();
      const priceNow = r.property?.priceFrom ?? r.rentListing?.priceFrom ?? null;
      const prefer = (area && preferAreas.some((a) => area.includes(a) || a.includes(area)) ? 3 : 0) + (q.preferMax && priceNow && priceNow <= q.preferMax ? 1.5 : 0);
      let score = fresh + engage + interest + context + prefer + 0.6 * jitter(`${r.id}:${key}:${day}`);
      if (profile.liked.has(r.id)) score *= 0.5;
      else if (profile.seen.has(r.id)) score *= 0.35;
      return { r, score, owner };
    }).sort((a, b) => b.score - a.score);

    // Same creator never twice in a row, when there is an alternative nearby.
    const ranked: typeof scored = [];
    const rest = [...scored];
    while (rest.length) {
      const prev = ranked[ranked.length - 1]?.owner;
      const i = rest.slice(0, 5).findIndex((x) => x.owner !== prev);
      ranked.push(rest.splice(i === -1 ? 0 : i, 1)[0]);
    }
    if (q.start) {
      const i = ranked.findIndex((x) => x.r.id === q.start);
      if (i > 0) ranked.unshift(ranked.splice(i, 1)[0]);
    }

    const page = ranked.slice(offset, offset + limit).map((x) => x.r);
    const likedIds = viewer.userId
      ? new Set((await this.prisma.reelLike.findMany({ where: { userId: viewer.userId, reelId: { in: page.map((r) => r.id) } }, select: { reelId: true } })).map((l) => l.reelId))
      : new Set<string>();
    const features = q.features?.split('|').filter(Boolean) ?? [];
    return {
      items: page.map((r) => {
        const area = r.property?.neighborhood ?? r.rentListing?.neighborhood ?? r.neighborhood ?? r.city;
        const owner = r.agent?.displayName ?? r.developer?.companyName ?? null;
        const reason = reasonFor({
          area, price: r.property?.priceFrom ?? r.rentListing?.priceFrom ?? null, ageDays: (now - r.createdAt.getTime()) / 86_400_000,
          likes: r.likeCount, views: r.viewCount, preferAreas: q.preferAreas?.split('|').filter(Boolean) ?? [], preferMax: q.preferMax, owner,
          interest: { area: profile.score('n', r.neighborhood), owner: profile.score('o', r.agentId ?? r.developerId) },
          filtered: !!(areas?.length || q.minPrice !== undefined || q.maxPrice !== undefined), features,
        });
        return { ...this.shape(r, likedIds.has(r.id)), reason };
      }),
      nextOffset: offset + limit < ranked.length ? offset + limit : null,
      total: ranked.length,
    };
  }

  /** What there is to narrow down by, so nobody is offered an area or price with nothing in it. */
  async filters(agentId?: string) {
    const [rows, rates] = await Promise.all([
      this.prisma.reel.findMany({ where: { status: 'PUBLISHED', ...(agentId && { agentId }) }, select: FILTER_SELECT }),
      this.fx.shillingRates(),
    ]);
    const summary = (list: typeof rows) => {
      const prices = list.map((r) => priceOf(r, rates)).filter((n): n is number => n !== null);
      return {
        count: list.length, areas: areasIn(list),
        minPrice: prices.length ? Math.floor(Math.min(...prices)) : null, maxPrice: prices.length ? Math.ceil(Math.max(...prices)) : null,
      };
    };
    return { all: summary(rows), SALE: summary(rows.filter((r) => r.deal === 'SALE')), RENT: summary(rows.filter((r) => r.deal === 'RENT')) };
  }

  /** Weighted counts of what this viewer liked (×3) and watched (×1, ×2 when watched through). */
  private async interestProfile(v: Viewer) {
    const counts = new Map<string, number>();
    const seen = new Set<string>();
    const liked = new Set<string>();
    const bump = (k: string, w: number) => counts.set(k, (counts.get(k) ?? 0) + w);
    const feed = (r: { city: string | null; neighborhood: string | null; category: string | null; deal: string | null; agentId: string | null; developerId: string | null }, w: number) => {
      if (r.neighborhood) bump(`n:${r.neighborhood.toLowerCase()}`, w);
      if (r.city) bump(`c:${r.city.toLowerCase()}`, w);
      if (r.category) bump(`k:${r.category}`, w);
      if (r.deal) bump(`d:${r.deal}`, w);
      const o = r.agentId ?? r.developerId;
      if (o) bump(`o:${o}`, w);
    };
    const sel = { city: true, neighborhood: true, category: true, deal: true, agentId: true, developerId: true } as const;
    const since = new Date(Date.now() - 60 * 86_400_000);
    const who: Prisma.ReelViewWhereInput | null = v.userId ? { userId: v.userId } : v.visitorId ? { visitorId: v.visitorId } : null;
    if (who) {
      const views = await this.prisma.reelView.findMany({
        where: { ...who, createdAt: { gte: since } }, orderBy: { createdAt: 'desc' }, take: 300,
        select: { reelId: true, watchedMs: true, reel: { select: { ...sel, durationSec: true } } },
      });
      for (const x of views) {
        seen.add(x.reelId);
        const through = x.reel.durationSec ? x.watchedMs >= x.reel.durationSec * 800 : x.watchedMs >= 8000;
        if (x.watchedMs >= 3000) feed(x.reel, through ? 2 : 1);
      }
    }
    if (v.userId) {
      const likes = await this.prisma.reelLike.findMany({
        where: { userId: v.userId }, orderBy: { createdAt: 'desc' }, take: 200, select: { reelId: true, reel: { select: sel } },
      });
      for (const l of likes) { liked.add(l.reelId); feed(l.reel, 3); }
    }
    // What they asked the advisor about while watching reels: as strong as a like.
    const asked: Prisma.InterestSignalWhereInput | null = v.userId ? { userId: v.userId } : v.visitorId ? { visitorId: v.visitorId } : null;
    if (asked) {
      const signals = await this.prisma.interestSignal.findMany({
        where: { ...asked, createdAt: { gte: since } }, orderBy: { createdAt: 'desc' }, take: 100,
        select: { city: true, neighborhood: true, category: true, deal: true, ownerId: true, tags: true },
      });
      for (const x of signals) {
        feed({ city: x.city, neighborhood: x.neighborhood, category: x.category, deal: x.deal, agentId: x.ownerId, developerId: null }, 3);
        for (const t of x.tags) bump(`t:${t}`, 2);
      }
    }
    const max: Record<string, number> = {};
    for (const [k, n] of counts) { const t = k[0]; max[t] = Math.max(max[t] ?? 0, n); }
    return {
      seen, liked,
      /** How well a reel's features match the ones they asked about, 0–1. */
      features: (tags: string[]) => {
        if (!max.t || !tags.length) return 0;
        return Math.min(1, tags.reduce((a, t) => a + (counts.get(`t:${t}`) ?? 0), 0) / max.t);
      },
      score: (t: 'n' | 'c' | 'k' | 'd' | 'o', val: string | null | undefined) => {
        if (!val || !max[t]) return 0;
        const k = `${t}:${t === 'n' || t === 'c' ? val.toLowerCase() : val}`;
        return (counts.get(k) ?? 0) / max[t];
      },
    };
  }

  private shape(r: ReelRow, likedByMe: boolean) {
    const link = r.property
      ? { deal: 'SALE' as const, slug: r.property.slug, name: r.property.name, priceFrom: r.property.priceFrom, currency: r.property.currency, href: `/${r.property.slug}` }
      : r.rentListing
        ? { deal: 'RENT' as const, slug: r.rentListing.slug, name: r.rentListing.name, priceFrom: r.rentListing.priceFrom, currency: r.rentListing.currency, href: `/rent/${r.rentListing.slug}` }
        : null;
    const owner = r.agent
      ? { kind: 'AGENT' as const, id: r.agent.id, name: r.agent.displayName, imageUrl: r.agent.photoUrl ?? r.agent.logoUrl, href: `/agents/${r.agent.id}`, verified: r.agent.kybStatus === 'APPROVED' && !r.agent.badgeRemovedAt }
      : r.developer
        ? { kind: 'DEVELOPER' as const, id: r.developer.id, name: r.developer.companyName, imageUrl: r.developer.logoUrl, href: `/developers/${r.developer.id}`, verified: r.developer.kybStatus === 'APPROVED' && !r.developer.badgeRemovedAt }
        : r.owner?.role === 'LANDLORD'
          ? { kind: 'LANDLORD' as const, id: r.owner.id, name: `${r.owner.firstName} · Landlord`, imageUrl: r.owner.avatarUrl, href: link?.href ?? '/rent', verified: false }
          : null;
    return {
      id: r.id, videoUrl: deliveryUrl(r.videoUrl), hlsUrl: hlsUrl(deliveryUrl(r.videoUrl)), thumbnailUrl: r.thumbnailUrl, title: r.title, caption: r.caption, hashtags: r.hashtags, durationSec: r.durationSec,
      trimStartSec: r.videoUrl.includes('res.cloudinary.com') ? null : r.trimStartSec,
      city: r.city, neighborhood: r.neighborhood, status: r.status, removedReason: r.removedReason,
      likeCount: r.likeCount, commentCount: r.commentCount, viewCount: r.viewCount,
      createdAt: r.createdAt, likedByMe, link, owner,
      tags: r.tags, moments: (r.moments as { tag: string; sec: number }[] | null) ?? [],
    };
  }

  async one(id: string, viewer: Viewer) {
    const r = await this.prisma.reel.findUnique({ where: { id }, include: OWNER_SELECT });
    if (!r || r.status !== 'PUBLISHED') throw new NotFoundException('Reel not found');
    const liked = viewer.userId ? !!(await this.prisma.reelLike.findUnique({ where: { reelId_userId: { reelId: id, userId: viewer.userId } } })) : false;
    return this.shape(r, liked);
  }

  // ─── Public: views, likes, comments ───────────────────────────────────────

  async view(id: string, viewer: Viewer, watchedMs = 0) {
    if (!viewer.userId && !viewer.visitorId) return { ok: true };
    const r = await this.prisma.reel.findUnique({ where: { id }, select: { id: true, status: true } });
    if (!r || r.status !== 'PUBLISHED') return { ok: true };
    const [, after] = await this.prisma.$transaction([
      this.prisma.reelView.create({ data: { reelId: id, userId: viewer.userId ?? null, visitorId: viewer.visitorId ?? null, watchedMs } }),
      this.prisma.reel.update({ where: { id }, data: { viewCount: { increment: 1 } }, select: { viewCount: true, ownerUserId: true, title: true, caption: true } }),
    ]);
    if (VIEW_MILESTONES.includes(after.viewCount)) void this.tellOwnerOfViews(id, after).catch(() => undefined);
    return { ok: true };
  }

  async like(id: string, userId: string, on: boolean) {
    const r = await this.prisma.reel.findUnique({ where: { id }, select: { status: true } });
    if (!r || r.status !== 'PUBLISHED') throw new NotFoundException('Reel not found');
    const existing = await this.prisma.reelLike.findUnique({ where: { reelId_userId: { reelId: id, userId } } });
    if (on && !existing) {
      await this.prisma.$transaction([
        this.prisma.reelLike.create({ data: { reelId: id, userId } }),
        this.prisma.reel.update({ where: { id }, data: { likeCount: { increment: 1 } } }),
      ]);
      void this.tellOwnerOfLike(id, userId).catch(() => undefined);
    } else if (!on && existing) {
      await this.prisma.$transaction([
        this.prisma.reelLike.delete({ where: { reelId_userId: { reelId: id, userId } } }),
        this.prisma.reel.update({ where: { id }, data: { likeCount: { decrement: 1 } } }),
      ]);
    }
    const fresh = await this.prisma.reel.findUnique({ where: { id }, select: { likeCount: true } });
    return { liked: on, likeCount: fresh?.likeCount ?? 0 };
  }

  async comments(id: string, viewerUserId?: string | null) {
    const r = await this.prisma.reel.findUnique({
      where: { id },
      select: {
        ownerUserId: true, propertyId: true, rentListingId: true,
        agent: { select: { displayName: true, photoUrl: true, logoUrl: true } },
        developer: { select: { companyName: true, logoUrl: true } },
      },
    });
    if (!r) throw new NotFoundException('Reel not found');
    // The owner replies as their business: their agent photo or logo, and
    // that name, when their own account has no picture.
    const ownerImage = r.agent?.photoUrl ?? r.agent?.logoUrl ?? r.developer?.logoUrl ?? null;
    const ownerName = r.agent?.displayName ?? r.developer?.companyName ?? null;
    const user = { select: { id: true, firstName: true, lastName: true, avatarUrl: true } } as const;
    const rows = await this.prisma.reelComment.findMany({
      where: { reelId: id, parentId: null, hiddenAt: null },
      orderBy: { createdAt: 'desc' }, take: 200,
      include: { user, replies: { where: { hiddenAt: null }, orderBy: { createdAt: 'asc' }, include: { user } } },
    });
    const shapeC = (c: { id: string; body: string; createdAt: Date; userId: string; user: { firstName: string; lastName: string; avatarUrl: string | null } }) => {
      const byOwner = c.userId === r.ownerUserId;
      const personal = [c.user.firstName, c.user.lastName?.[0] ? `${c.user.lastName[0]}.` : ''].filter(Boolean).join(' ');
      return {
      id: c.id, body: c.body, createdAt: c.createdAt,
      author: {
        name: byOwner && ownerName ? ownerName : personal,
        avatarUrl: byOwner ? (ownerImage ?? c.user.avatarUrl) : c.user.avatarUrl,
      },
      byOwner,
      mine: !!viewerUserId && c.userId === viewerUserId,
      };
    };
    // Common questions (price, where, sizes, when) get an answer from the listing until the owner replies.
    const facts = rows.length ? await this.listingFacts(r) : null;
    return {
      canReply: !!viewerUserId && viewerUserId === r.ownerUserId,
      items: rows.map((c) => {
        const replies = c.replies.map(shapeC);
        const ownerReplied = replies.some((x) => x.byOwner);
        return { ...shapeC(c), replies, answer: c.userId !== r.ownerUserId && !ownerReplied ? answerFor(c.body, facts) : null };
      }),
    };
  }

  async comment(id: string, userId: string, dto: CommentDto) {
    const body = dto.body.trim();
    if (!body) throw new BadRequestException('Write something first');
    const r = await this.prisma.reel.findUnique({ where: { id }, select: { id: true, status: true, ownerUserId: true, caption: true } });
    if (!r || r.status !== 'PUBLISHED') throw new NotFoundException('Reel not found');
    let parent: { id: string; userId: string } | null = null;
    if (dto.parentId) {
      if (userId !== r.ownerUserId) throw new ForbiddenException('Only the reel owner can reply to comments');
      parent = await this.prisma.reelComment.findFirst({ where: { id: dto.parentId, reelId: id, parentId: null }, select: { id: true, userId: true } });
      if (!parent) throw new NotFoundException('Comment not found');
    }
    const c = await this.prisma.$transaction(async (tx) => {
      const created = await tx.reelComment.create({ data: { reelId: id, userId, body, parentId: parent?.id ?? null } });
      await tx.reel.update({ where: { id }, data: { commentCount: { increment: 1 } } });
      return created;
    });
    const label = r.caption ? `“${r.caption.slice(0, 40)}${r.caption.length > 40 ? '…' : ''}”` : 'your reel';
    if (parent && parent.userId !== userId) {
      void this.notifications.createNotification(parent.userId, 'GENERAL', 'Reply to your comment', body.slice(0, 140), id, 'Reel', `/reels?start=${id}`).catch(() => undefined);
    } else if (!parent && r.ownerUserId !== userId) {
      const link = await this.ownerReelsPage(r.ownerUserId);
      const lead = await this.investorLead(userId);
      // An investor commenting may be a buyer: say who, and how to reach them.
      // Anyone else stays unnamed.
      void (lead
        ? this.notifications.createNotification(r.ownerUserId, 'GENERAL', `${lead.name}, an investor, commented on ${label}`, `“${body.slice(0, 110)}” · ${lead.contact}`, id, 'Reel', link)
        : this.notifications.createNotification(r.ownerUserId, 'GENERAL', `New comment on ${label}`, body.slice(0, 140), id, 'Reel', link)
      ).catch(() => undefined);
    }
    return { id: c.id };
  }

  // ─── Telling the owner about likes and comments ────────────────────────────

  private async ownerReelsPage(ownerUserId: string) {
    const isAgent = !!(await this.prisma.agentProfile.findUnique({ where: { userId: ownerUserId }, select: { id: true } }));
    return isAgent ? '/agent/reels' : '/dashboard/reels';
  }

  /** An investor's name and a way to reach them; null for every other role. */
  private async investorLead(userId: string) {
    const u = await this.prisma.user.findUnique({ where: { id: userId }, select: { role: true, firstName: true, lastName: true, phone: true, email: true } });
    if (!u || u.role !== 'INVESTOR') return null;
    return { name: `${u.firstName} ${u.lastName}`.trim() || 'An investor', contact: u.phone || u.email };
  }

  /**
   * A new like. An investor may be a lead, so the owner hears who it was and
   * how to reach them (once per investor and reel). Anyone else is counted
   * into a single unnamed "liked your reel" notice for that reel.
   */
  /** "Your reel reached 100 views", once per milestone. */
  private async tellOwnerOfViews(reelId: string, r: { viewCount: number; ownerUserId: string; title: string | null; caption: string | null }) {
    const title = `Your reel reached ${r.viewCount.toLocaleString('en-US')} views`;
    if (await this.prisma.notification.findFirst({ where: { userId: r.ownerUserId, resourceId: reelId, title }, select: { id: true } })) return;
    const name = r.title ?? (r.caption ? (r.caption.length > 60 ? `${r.caption.slice(0, 60).trim()}…` : r.caption) : 'Your reel');
    await this.notifications.createNotification(r.ownerUserId, 'GENERAL', title, `${name}. See how it’s doing on your reels page.`, reelId, 'Reel', await this.ownerReelsPage(r.ownerUserId));
  }

  private async tellOwnerOfLike(reelId: string, userId: string) {
    const r = await this.prisma.reel.findUnique({ where: { id: reelId }, select: { ownerUserId: true, caption: true } });
    if (!r || r.ownerUserId === userId) return;
    const label = r.caption ? `“${r.caption.slice(0, 40)}${r.caption.length > 40 ? '…' : ''}”` : 'your reel';
    const link = await this.ownerReelsPage(r.ownerUserId);
    const lead = await this.investorLead(userId);
    const mine = { userId: r.ownerUserId, resourceType: 'Reel', resourceId: reelId };
    if (lead) {
      const title = `${lead.name}, an investor, liked ${label}`;
      if (await this.prisma.notification.findFirst({ where: { ...mine, title }, select: { id: true } })) return;
      await this.notifications.createNotification(r.ownerUserId, 'GENERAL', title,
        `They may be interested. Reach them on ${lead.contact}.`, reelId, 'Reel', link);
      return;
    }
    const title = `New like on ${label}`;
    const open = await this.prisma.notification.findFirst({ where: { ...mine, title, read: false }, orderBy: { createdAt: 'desc' } });
    if (open) {
      const n = (Number(open.body.match(/^(\d+) people/)?.[1]) || 1) + 1;
      await this.prisma.notification.update({ where: { id: open.id }, data: { body: `${n} people liked your reel.`, createdAt: new Date() } });
      return;
    }
    await this.notifications.createNotification(r.ownerUserId, 'GENERAL', title, 'Someone liked your reel.', reelId, 'Reel', link);
  }

  async deleteComment(commentId: string, userId: string, isAdmin: boolean) {
    const c = await this.prisma.reelComment.findUnique({ where: { id: commentId }, include: { reel: { select: { ownerUserId: true } }, _count: { select: { replies: true } } } });
    if (!c) throw new NotFoundException('Comment not found');
    if (!isAdmin && c.userId !== userId && c.reel.ownerUserId !== userId) throw new ForbiddenException('You cannot delete this comment');
    await this.prisma.$transaction([
      this.prisma.reelComment.delete({ where: { id: commentId } }),
      this.prisma.reel.update({ where: { id: c.reelId }, data: { commentCount: { decrement: 1 + c._count.replies } } }),
    ]);
    return { ok: true };
  }

  // ─── Admin ────────────────────────────────────────────────────────────────

  async adminList(status?: 'PUBLISHED' | 'HIDDEN' | 'REMOVED', q?: string, page = 1) {
    const take = 30;
    const where: Prisma.ReelWhereInput = {
      ...(status && { status }),
      ...(q && {
        OR: [
          { caption: { contains: q, mode: 'insensitive' } },
          { agent: { displayName: { contains: q, mode: 'insensitive' } } },
          { developer: { companyName: { contains: q, mode: 'insensitive' } } },
          { neighborhood: { contains: q, mode: 'insensitive' } },
        ],
      }),
    };
    const [rows, total, counts] = await Promise.all([
      this.prisma.reel.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * take, take, include: OWNER_SELECT }),
      this.prisma.reel.count({ where }),
      this.prisma.reel.groupBy({ by: ['status'], _count: { _all: true } }),
    ]);
    return {
      items: rows.map((r) => this.shape(r, false)),
      total, page, totalPages: Math.max(1, Math.ceil(total / take)),
      counts: Object.fromEntries(counts.map((c) => [c.status, c._count._all])),
      price: await this.fee(), currency: await this.pricing.platformCurrency(),
    };
  }

  /** Listings the public can open, for linking any reel to the home it shows. */
  async adminLinkable(q: string) {
    const name = q ? { name: { contains: q, mode: 'insensitive' as const } } : {};
    const sel = { id: true, slug: true, name: true, city: true, neighborhood: true, category: true, heroImageUrl: true } as const;
    const [sale, rentals] = await Promise.all([
      this.prisma.property.findMany({ where: { ...name, status: { in: ['ACTIVE', 'OFF_PLAN', 'SOLD_OUT'] } }, select: sel, orderBy: { name: 'asc' }, take: 20 }),
      this.prisma.rentListing.findMany({
        where: { ...name, status: { notIn: ['ARCHIVED', 'PENDING_PAYMENT'] } }, select: { ...sel, property: { select: { category: true } } }, orderBy: { name: 'asc' }, take: 20,
      }),
    ]);
    return this.shapeLinkable(sale, rentals);
  }

  async adminLink(id: string, dto: AdminReelLinkDto) {
    if (dto.propertyId && dto.rentListingId) throw new BadRequestException('Link a property or a rental, not both');
    if (!(await this.prisma.reel.findUnique({ where: { id }, select: { id: true } }))) throw new NotFoundException('Reel not found');
    const sel = { city: true, neighborhood: true, category: true } as const;
    const sale = dto.propertyId
      ? await this.prisma.property.findFirst({ where: { id: dto.propertyId, status: { in: ['ACTIVE', 'OFF_PLAN', 'SOLD_OUT'] } }, select: sel }) : null;
    const rent = dto.rentListingId
      ? await this.prisma.rentListing.findFirst({ where: { id: dto.rentListingId, status: { notIn: ['ARCHIVED', 'PENDING_PAYMENT'] } }, select: { ...sel, property: { select: { category: true } } } }) : null;
    if ((dto.propertyId && !sale) || (dto.rentListingId && !rent)) throw new NotFoundException('Listing not found, or not public');
    const place = sale ?? rent;
    const row = await this.prisma.reel.update({
      where: { id }, include: OWNER_SELECT,
      data: {
        propertyId: sale ? dto.propertyId : null, rentListingId: rent ? dto.rentListingId : null,
        deal: sale ? 'SALE' : rent ? 'RENT' : null,
        ...(place && { city: place.city, neighborhood: place.neighborhood, category: place.category ?? rent?.property?.category ?? null }),
      },
    });
    return this.shape(row, false);
  }

  async adminSetStatus(id: string, status: 'PUBLISHED' | 'REMOVED', reason?: string) {
    const r = await this.prisma.reel.findUnique({ where: { id }, select: { ownerUserId: true, caption: true } });
    if (!r) throw new NotFoundException('Reel not found');
    const updated = await this.prisma.reel.update({ where: { id }, data: { status, removedReason: status === 'REMOVED' ? reason?.trim() || null : null } });
    if (status === 'REMOVED') {
      void this.notifications.createNotification(r.ownerUserId, 'GENERAL', 'A reel was taken down',
        reason?.trim() ? `Reason: ${reason.trim()}` : 'It did not meet e-resi content guidelines.', id, 'Reel').catch(() => undefined);
    }
    return updated;
  }
}

/** Reels play for at most this long; longer uploads are trimmed on delivery. */
export const REEL_MAX_SECONDS = 45;

/**
 * Served version of a reel: the 45-second window the owner chose (from
 * trimStart), never cropped — portrait stays portrait and landscape stays
 * landscape — capped at 1920px on the long side, Cloudinary's "good"
 * automatic quality and the best codec the browser supports, as MP4. Cuts a
 * phone video to well under half its size with no visible loss.
 * Already-transformed URLs pass through untouched.
 */
function deliveryUrl(url: string, trimStart = 0): string {
  if (!url.includes('res.cloudinary.com') || !url.includes('/video/upload/') || url.includes(`du_${REEL_MAX_SECONDS},`)) return url;
  const so = Math.max(0, Math.round(trimStart * 10) / 10);
  const t = `${so > 0 ? `so_${so},` : ''}du_${REEL_MAX_SECONDS},c_limit,w_1920,h_1920,q_auto:good,vc_auto`;
  return url.replace('/video/upload/', `/video/upload/${t}/`).replace(/\.[a-z0-9]+(\?.*)?$/i, '.mp4');
}

/**
 * Adaptive stream for a Cloudinary reel: the same 45-second window, as HLS
 * with Cloudinary's automatic ladder (several H.264 renditions; the player
 * switches between them as the connection changes). Null for files that are
 * not on Cloudinary, which play as plain MP4.
 */
function hlsUrl(storedUrl: string): string | null {
  const m = storedUrl.match(/^(https:\/\/res\.cloudinary\.com\/[^/]+\/video\/upload\/)([^/]*du_\d+[^/]*)\/(.+?)(?:\.[a-z0-9]+)?(\?.*)?$/i);
  if (!m) return null;
  const so = m[2].match(/(?:^|,)(so_[\d.]+)/)?.[1];
  return `${m[1]}${so ? `${so},` : ''}du_${REEL_MAX_SECONDS}/sp_auto/${m[3]}.m3u8`;
}

/** A poster frame from inside the chosen window, uncropped. */
function posterFor(videoUrl: string, trimStart = 0): string | null {
  if (!videoUrl.includes('res.cloudinary.com') || !videoUrl.includes('/video/upload/')) return null;
  const at = Math.round((trimStart + 1) * 10) / 10;
  return videoUrl.replace('/video/upload/', `/video/upload/so_${at},c_limit,w_720,h_720/`).replace(/\.[a-z0-9]+(\?.*)?$/i, '.jpg');
}

/** Stable 0..1 from a string: a per-viewer, per-day shuffle. */
function jitter(s: string): number {
  return parseInt(createHash('sha1').update(s).digest('hex').slice(0, 8), 16) / 0xffffffff;
}
