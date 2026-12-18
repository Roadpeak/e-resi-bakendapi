import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import Anthropic from '@anthropic-ai/sdk';
import { createHash } from 'node:crypto';
import { Prisma, type Invoice, type UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { PricingService } from '../admin/pricing.service.js';
import { InvoicesService } from '../billing/invoices.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { StorageService } from '../media/storage.service.js';
import { canManageProperty, OWNER_INCLUDE, ownerUserId } from '../properties/property-owner.js';
import { buildScript, numbersIn, type GuideFacts, type GuideSegment } from './guide-script.js';
import { DEFAULT_VOICE_ID, DEFAULT_VOICE_MODEL, speak, VoiceError } from './voice.js';

/**
 * The smart audio guide: a spoken walk through a listing's page.
 *
 * Paid per listing by its owner (one-time), at a price admin sets. Admin can
 * switch charging off for everyone, or make it free for one account; free
 * accounts (chargesWaived) and listings e-resi runs itself never pay.
 */

const NOTE = 'audio-guide:';
const SETTINGS = [
  { key: 'audio_guide_fee', value: '1500', valueType: 'number', group: 'billing', label: 'Audio guide — unlock fee per listing', description: 'One-time fee to turn the smart audio guide on for one listing.' },
  { key: 'audio_guide_charging', value: 'true', valueType: 'boolean', group: 'billing', label: 'Audio guide — charge for it', description: 'Off makes the audio guide free on every listing.' },
  { key: 'audio_guide_voice_id', value: DEFAULT_VOICE_ID, valueType: 'string', group: 'audio-guide', label: 'Audio guide — voice', description: 'ElevenLabs voice id the guide speaks with.' },
];
const MODEL = 'claude-opus-5-5';

type Viewer = { id: string; role: UserRole | string };
type FreeReason = 'pricing-off' | 'free-account' | 'admin-free' | 'eresi' | null;

const LISTING_INCLUDE = {
  ...OWNER_INCLUDE,
  audioGuide: true,
  unitTypes: { orderBy: [{ order: 'asc' }, { createdAt: 'asc' }], include: { units: { select: { status: true } } } },
  units: { select: { bedrooms: true, price: true, status: true, unitTypeId: true } },
  floorPlans: { select: { imageUrl: true } },
  media: { where: { type: { in: ['PHOTO', 'DRONE_PHOTO'] } }, select: { url: true, title: true } },
  amenities: { select: { name: true, type: true, distance: true } },
  constructionUpdates: { orderBy: { date: 'desc' }, take: 1, select: { title: true, date: true } },
} satisfies Prisma.PropertyInclude;
type Listing = Prisma.PropertyGetPayload<{ include: typeof LISTING_INCLUDE }>;

const km = (d: string | null) => { const n = parseFloat(d ?? ''); return Number.isFinite(n) ? n : 99; };

@Injectable()
export class AudioGuidesService implements OnModuleInit {
  private readonly logger = new Logger(AudioGuidesService.name);
  private readonly ai: Anthropic | null;
  private readonly voiceKey: string | null;
  private aiPausedUntil = 0;
  /** Set when the voice service refused (no credit, quota used, bad key): the device voice is used until then. */
  private voicePausedUntil = 0;
  private voiceRefusal: string | null = null;
  private readonly building = new Set<string>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly pricing: PricingService,
    private readonly invoices: InvoicesService,
    private readonly notifications: NotificationsService,
    private readonly storage: StorageService,
    config: ConfigService,
  ) {
    const key = config.get<string>('ANTHROPIC_API_KEY');
    this.ai = key ? new Anthropic({ apiKey: key }) : null;
    this.voiceKey = config.get<string>('ELEVENLABS_API_KEY') || null;
  }

  async onModuleInit() {
    for (const { group, ...s } of SETTINGS) {
      await this.prisma.platformSetting.upsert({ where: { key: s.key }, update: {}, create: { ...s, group } })
        .catch((e) => this.logger.warn(`Setting ${s.key}: ${(e as Error).message}`));
    }
    this.invoices.onPaid('AUDIO_GUIDE', (inv) => this.fulfil(inv));
  }

  get naturalVoice() { return !!this.voiceKey; }
  private get voiceUsable() { return !!this.voiceKey && Date.now() >= this.voicePausedUntil; }

  // ─── Price ─────────────────────────────────────────────────────────────────

  private async settings() {
    const [fee, charging, currency] = await Promise.all([
      this.pricing.getSetting('audio_guide_fee', '1500'),
      this.pricing.getSetting('audio_guide_charging', 'true'),
      this.pricing.platformCurrency(),
    ]);
    const n = Number(fee);
    return { fee: Number.isFinite(n) && n > 0 ? n : 0, charging: charging !== 'false', currency };
  }

  /** What one owner pays for one listing, and why it is free when it is. */
  private async priceFor(ownerId: string | null): Promise<{ price: number; currency: string; free: FreeReason }> {
    const s = await this.settings();
    if (!ownerId) return { price: 0, currency: s.currency, free: 'eresi' };
    if (!s.charging || s.fee === 0) return { price: 0, currency: s.currency, free: 'pricing-off' };
    const u = await this.prisma.user.findUnique({ where: { id: ownerId }, select: { audioGuideFree: true } });
    if (u?.audioGuideFree) return { price: 0, currency: s.currency, free: 'admin-free' };
    if (await this.pricing.chargesWaived(ownerId)) return { price: 0, currency: s.currency, free: 'free-account' };
    return { price: s.fee, currency: s.currency, free: null };
  }

  // ─── Loading ───────────────────────────────────────────────────────────────

  private async listing(slug: string): Promise<Listing> {
    const p = await this.prisma.property.findUnique({ where: { slug }, include: LISTING_INCLUDE });
    if (!p) throw new NotFoundException('Listing not found');
    return p;
  }

  private async managed(slug: string, viewer: Viewer) {
    const p = await this.listing(slug);
    if (!canManageProperty(p, viewer.id, viewer.role)) throw new ForbiddenException('Not your listing');
    return p;
  }

  private facts(p: Listing): GuideFacts {
    const homes = p.unitTypes.length
      ? p.unitTypes.map((t) => {
        const linked = t.units.length;
        const left = linked ? t.units.filter((u) => u.status === 'AVAILABLE').length : t.availableCount;
        return { name: t.name, bedrooms: t.bedrooms, priceFrom: t.priceFrom ?? null, left };
      })
      : [...new Map(p.units.map((u) => [u.bedrooms, u])).keys()].sort((a, b) => a - b).map((beds) => {
        const of = p.units.filter((u) => u.bedrooms === beds);
        const prices = of.map((u) => u.price).filter((n): n is number => typeof n === 'number' && n > 0);
        return { name: beds === 0 ? 'Studios' : `${beds}-bedroom homes`, bedrooms: beds, priceFrom: prices.length ? Math.min(...prices) : null, left: of.filter((u) => u.status === 'AVAILABLE').length };
      });
    const loose = p.unitTypes.length ? p.units.filter((u) => !u.unitTypeId) : p.units;
    const availableUnits = loose.filter((u) => u.status === 'AVAILABLE').length
      + p.unitTypes.reduce((n, t) => n + (t.units.length ? t.units.filter((u) => u.status === 'AVAILABLE').length : t.availableCount), 0);
    const photos = new Set([p.heroImageUrl, ...p.media.filter((m) => m.title !== '__logo__' && m.title !== '__area__').map((m) => m.url)].filter(Boolean)).size;
    const sellerName = p.listedByAgent?.displayName ?? p.developer?.companyName ?? null;
    return {
      slug: p.slug, name: p.name, tagline: p.tagline, description: p.description, category: p.category, status: p.status,
      city: p.city, neighborhood: p.neighborhood, areaDescription: p.areaDescription,
      priceFrom: p.priceFrom, priceTo: p.priceTo, currency: p.currency,
      completionDate: p.completionDate, features: p.features, unitFeatures: p.unitFeatures,
      photos, tours: { film: p.hasCinematicTour, three: p.has3DTour, vr: p.hasVRTour, street: p.latitude != null && p.longitude != null },
      homes, availableUnits, floorPlans: p.floorPlans.filter((f) => f.imageUrl).length,
      construction: p.constructionUpdates[0] ?? null,
      amenities: [...p.amenities].sort((a, b) => km(a.distance) - km(b.distance)),
      seller: sellerName ? { name: sellerName, agent: !!p.listedByAgent } : null,
      petsAllowed: p.petsAllowed,
    };
  }

  private hashOf(f: GuideFacts) {
    return createHash('sha256').update(JSON.stringify({ ...f, v: 1 })).digest('hex').slice(0, 32);
  }

  // ─── Owner ─────────────────────────────────────────────────────────────────

  private async ownerState(listing: Listing) {
    let p = listing;
    const owner = ownerUserId(p);
    const { price, currency, free } = await this.priceFor(owner);
    // Made free after they were invoiced: they are in.
    if (p.audioGuide && !p.audioGuide.unlockedAt && price === 0 && p.audioGuide.invoiceId) {
      await this.invoices.cancel(p.audioGuide.invoiceId).catch(() => undefined);
      await this.markUnlocked(p.id, 'FREE');
      p = await this.listing(p.slug);
    }
    const g = p.audioGuide;
    const invoice = g && !g.unlockedAt && g.invoiceId
      ? await this.prisma.invoice.findFirst({ where: { id: g.invoiceId, status: { in: ['ISSUED', 'OVERDUE'] } }, select: { id: true, number: true, total: true, currency: true, status: true } })
      : null;
    const segments = ((g?.script as { segments?: GuideSegment[] } | null)?.segments ?? []);
    return {
      unlocked: !!g?.unlockedAt, unlockedBy: g?.unlockedBy ?? null,
      price, currency, free, invoice,
      enabled: g?.enabled ?? true,
      status: g?.status ?? 'NONE', error: g?.error ?? null, builtAt: g?.builtAt ?? null,
      voice: g?.voice ?? (this.naturalVoice ? 'natural' : 'browser'),
      stale: !!g?.unlockedAt && g.sourceHash !== this.hashOf(this.facts(p)),
      segments: segments.map(({ id, section, text, for: who, options, audioUrl }) => ({ id, section, text, for: who ?? null, options: options ?? [], audioUrl: audioUrl ?? null })),
      stats: { plays: g?.plays ?? 0, finishes: g?.finishes ?? 0, actions: (g?.actions as Record<string, number> | null) ?? {} },
    };
  }

  async manage(slug: string, viewer: Viewer) {
    return this.ownerState(await this.managed(slug, viewer));
  }

  async unlock(slug: string, viewer: Viewer) {
    const p = await this.managed(slug, viewer);
    if (p.audioGuide?.unlockedAt) return this.ownerState(p);
    const owner = ownerUserId(p);
    const { price, currency } = await this.priceFor(owner);
    if (price === 0) {
      await this.markUnlocked(p.id, viewer.role === 'ADMIN' && owner ? 'ADMIN' : 'FREE');
      return this.ownerState(await this.listing(slug));
    }
    if (p.audioGuide?.invoiceId) {
      const open = await this.prisma.invoice.findFirst({ where: { id: p.audioGuide.invoiceId, status: { in: ['ISSUED', 'OVERDUE'] } }, select: { id: true } });
      if (open) return this.ownerState(p);
    }
    const inv = await this.invoices.create({
      userId: owner!, kind: 'AUDIO_GUIDE', currency, sendNow: true,
      lines: [{ description: `Smart audio guide — ${p.name}`, quantity: 1, unitAmount: price, amount: price }],
      dueAt: new Date(Date.now() + 7 * 86_400_000),
      notes: `${NOTE}${p.id}`,
    });
    await this.prisma.audioGuide.upsert({ where: { propertyId: p.id }, update: { invoiceId: inv.id }, create: { propertyId: p.id, invoiceId: inv.id } });
    return this.ownerState(await this.listing(slug));
  }

  async setEnabled(slug: string, viewer: Viewer, enabled: boolean) {
    const p = await this.managed(slug, viewer);
    if (!p.audioGuide) throw new BadRequestException('Turn the audio guide on first');
    await this.prisma.audioGuide.update({ where: { propertyId: p.id }, data: { enabled } });
    return this.ownerState(await this.listing(slug));
  }

  async rebuildNow(slug: string, viewer: Viewer) {
    const p = await this.managed(slug, viewer);
    if (!p.audioGuide?.unlockedAt) throw new BadRequestException('Turn the audio guide on first');
    await this.build(p.id, true);
    return this.ownerState(await this.listing(slug));
  }

  private async markUnlocked(propertyId: string, by: 'PAID' | 'FREE' | 'ADMIN', invoiceId?: string) {
    await this.prisma.audioGuide.upsert({
      where: { propertyId },
      update: { unlockedAt: new Date(), unlockedBy: by, ...(invoiceId && { invoiceId }) },
      create: { propertyId, unlockedAt: new Date(), unlockedBy: by, invoiceId },
    });
    void this.build(propertyId).catch((e) => this.logger.warn(`Audio guide ${propertyId}: ${(e as Error).message}`));
  }

  private async fulfil(inv: Invoice) {
    const id = (inv.notes?.split(NOTE)[1] ?? '').trim().split(/\s/)[0];
    if (!id) return;
    await this.markUnlocked(id, 'PAID', inv.id).catch((e) => this.logger.warn(`Audio guide unlock ${id}: ${(e as Error).message}`));
    const p = await this.prisma.property.findUnique({ where: { id }, include: OWNER_INCLUDE });
    const owner = p && ownerUserId(p);
    if (p && owner) {
      const base = p.listedByAgent ? '/agent/listings' : '/dashboard/properties';
      void this.notifications.createNotification(owner, 'GENERAL', `Smart audio guide on for ${p.name}`,
        'Visitors can now listen to a guided walk through your listing. It takes a few minutes to record.', p.id, 'Property', `${base}/${p.slug}/audio-guide`).catch(() => undefined);
    }
  }

  // ─── Building the script and the voice ─────────────────────────────────────

  /** Write the words, then record them. Unchanged words keep their recording. */
  async build(propertyId: string, force = false) {
    if (this.building.has(propertyId)) return;
    this.building.add(propertyId);
    try {
      const p = await this.prisma.property.findUnique({ where: { id: propertyId }, include: LISTING_INCLUDE });
      if (!p?.audioGuide?.unlockedAt) return;
      const facts = this.facts(p);
      const hash = this.hashOf(facts);
      if (!force && p.audioGuide.status === 'READY' && p.audioGuide.sourceHash === hash) return;
      await this.prisma.audioGuide.update({ where: { propertyId }, data: { status: 'BUILDING', error: null } });

      const plain = buildScript(facts);
      const segments = await this.polish(plain);
      const before = new Map(((p.audioGuide.script as { segments?: GuideSegment[] } | null)?.segments ?? []).filter((s) => s.audioUrl && s.audioKey).map((s) => [s.audioKey!, s.audioUrl!]));

      let voice: 'natural' | 'browser' = 'browser';
      let error: string | null = null;
      if (this.voiceKey && !this.voiceUsable) error = `Natural voice paused: ${this.voiceRefusal ?? 'the voice service refused'}`;
      if (this.voiceUsable) {
        const voiceId = await this.pricing.getSetting('audio_guide_voice_id', DEFAULT_VOICE_ID);
        try {
          for (const s of segments) {
            const key = createHash('sha256').update(`${voiceId}|${DEFAULT_VOICE_MODEL}|${s.text}`).digest('hex').slice(0, 24);
            s.audioKey = key;
            s.audioUrl = before.get(key) ?? (await this.storage.upload('tours', `guide-${p.slug}-${s.id}-${key.slice(0, 8)}.mp3`,
              await speak(s.text, { apiKey: this.voiceKey!, voiceId, model: DEFAULT_VOICE_MODEL }), 'audio/mpeg')).url;
          }
          voice = 'natural';
        } catch (e) {
          // Recording failed part way: the browser voice reads all of it instead.
          error = e instanceof VoiceError ? e.message : `Recording failed: ${(e as Error).message}`;
          // Refused for money or access: stop asking for a while, the device voice covers it.
          if (e instanceof VoiceError && e.status && [401, 402, 403, 429].includes(e.status)) {
            this.voicePausedUntil = Date.now() + 6 * 3_600_000;
            this.voiceRefusal = e.message.slice(0, 160);
          }
          for (const s of segments) { delete s.audioUrl; delete s.audioKey; }
          this.logger.warn(`Audio guide voice ${p.slug}: ${error}`);
        }
      }
      await this.prisma.audioGuide.update({
        where: { propertyId },
        data: { status: 'READY', error, voice, sourceHash: hash, builtAt: new Date(), script: { segments } as unknown as Prisma.InputJsonValue },
      });
    } catch (e) {
      await this.prisma.audioGuide.update({ where: { propertyId }, data: { status: 'FAILED', error: (e as Error).message.slice(0, 300) } }).catch(() => undefined);
      throw e;
    } finally {
      this.building.delete(propertyId);
    }
  }

  /**
   * Claude makes the words sound like a person talking, without adding a fact:
   * a rewrite carrying any number the original did not is thrown away.
   */
  private async polish(segments: GuideSegment[]): Promise<GuideSegment[]> {
    if (!this.ai || Date.now() < this.aiPausedUntil) return segments;
    try {
      const res = await this.ai.messages.create({
        model: MODEL,
        max_tokens: 8000,
        system: 'You edit the spoken script of an audio guide that walks a home buyer through a property listing in Kenya. Make each part sound like a warm, natural, confident human guide talking, not a brochure. Keep every fact exactly as given; add no facts, numbers, claims or adjectives about quality that are not in the original. Keep each part about the same length or shorter. Keep the questions at the end of a part as questions. Prices stay written in words exactly as given. Reply with JSON only: {"<id>": "<text>", ...} with every id.',
        messages: [{ role: 'user', content: JSON.stringify(Object.fromEntries(segments.map((s) => [s.id, s.text]))) }],
      });
      const text = res.content.map((b) => (b.type === 'text' ? b.text : '')).join('');
      const json = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)) as Record<string, unknown>;
      return segments.map((s) => {
        const t = json[s.id];
        if (typeof t !== 'string' || t.length < 20 || t.length > s.text.length * 1.4) return s;
        const allowed = numbersIn(s.text);
        if ([...numbersIn(t)].some((n) => !allowed.has(n))) return s;
        if (s.options?.length && !t.includes('?')) return s;
        return { ...s, text: t.trim() };
      });
    } catch (e) {
      // No credit, refused key, bad JSON: the plain words are fine.
      this.aiPausedUntil = Date.now() + 30 * 60_000;
      this.logger.warn(`Audio guide polish skipped: ${(e as Error).message.slice(0, 160)}`);
      return segments;
    }
  }

  /** Listings change: guides whose listing changed are written again. */
  @Cron(CronExpression.EVERY_6_HOURS, { name: 'audio-guide-refresh' })
  async refresh() {
    const rows = await this.prisma.audioGuide.findMany({ where: { unlockedAt: { not: null } }, select: { propertyId: true }, take: 2000 });
    for (const r of rows) await this.build(r.propertyId).catch((e) => this.logger.warn(`Audio guide refresh ${r.propertyId}: ${(e as Error).message}`));
  }

  // ─── Public ────────────────────────────────────────────────────────────────

  async publicGuide(slug: string) {
    const p = await this.prisma.property.findUnique({ where: { slug }, select: { id: true, status: true, audioGuide: { select: { unlockedAt: true, enabled: true, status: true, script: true, voice: true } } } });
    const g = p?.audioGuide;
    if (!p || !g?.unlockedAt || !g.enabled || !g.script || !['ACTIVE', 'OFF_PLAN', 'SOLD_OUT'].includes(p.status)) return { available: false as const };
    const segments = ((g.script as { segments?: GuideSegment[] }).segments ?? []).map(({ audioKey: _k, ...s }) => s);
    return { available: true as const, voice: g.voice ?? 'browser', segments };
  }

  /** Counts only: how many listened, finished, and what they chose. */
  async record(slug: string, type: string, action?: string) {
    const p = await this.prisma.property.findUnique({ where: { slug }, select: { id: true, audioGuide: { select: { id: true, actions: true } } } });
    const g = p?.audioGuide;
    if (!g) return { ok: true };
    if (type === 'play') await this.prisma.audioGuide.update({ where: { id: g.id }, data: { plays: { increment: 1 } } });
    else if (type === 'finish') await this.prisma.audioGuide.update({ where: { id: g.id }, data: { finishes: { increment: 1 } } });
    else if (type === 'action' && action && /^[a-z0-9:/_-]{1,60}$/i.test(action)) {
      const key = action.replace(/^open:\/[^/]+\/tour\//, 'tour:');
      const counts = { ...((g.actions as Record<string, number> | null) ?? {}) };
      counts[key] = (counts[key] ?? 0) + 1;
      await this.prisma.audioGuide.update({ where: { id: g.id }, data: { actions: counts } });
    }
    return { ok: true };
  }

  // ─── Admin ─────────────────────────────────────────────────────────────────

  async adminOverview() {
    const s = await this.settings();
    const voiceId = await this.pricing.getSetting('audio_guide_voice_id', DEFAULT_VOICE_ID);
    const [guides, freeOwners] = await Promise.all([
      this.prisma.audioGuide.findMany({
        where: { OR: [{ unlockedAt: { not: null } }, { invoiceId: { not: null } }] },
        orderBy: { updatedAt: 'desc' }, take: 300,
        select: {
          unlockedAt: true, unlockedBy: true, enabled: true, status: true, voice: true, error: true, plays: true, finishes: true, invoiceId: true,
          property: { select: { slug: true, name: true, heroImageUrl: true, developer: { select: { companyName: true } }, listedByAgent: { select: { displayName: true } } } },
        },
      }),
      this.prisma.user.findMany({
        where: { audioGuideFree: true },
        select: { id: true, email: true, firstName: true, lastName: true, role: true, developerProfile: { select: { companyName: true } }, agentProfile: { select: { displayName: true } } },
      }),
    ]);
    return {
      fee: s.fee, charging: s.charging, currency: s.currency,
      naturalVoice: this.naturalVoice, voicePaused: this.naturalVoice && !this.voiceUsable ? this.voiceRefusal : null, voiceId, defaultVoiceId: DEFAULT_VOICE_ID, polish: !!this.ai,
      guides: guides.map((g) => ({
        slug: g.property.slug, name: g.property.name, image: g.property.heroImageUrl,
        owner: g.property.developer?.companyName ?? g.property.listedByAgent?.displayName ?? 'e-resi',
        unlocked: !!g.unlockedAt, unlockedBy: g.unlockedBy, awaitingPayment: !g.unlockedAt && !!g.invoiceId,
        enabled: g.enabled, status: g.status, voice: g.voice, error: g.error, plays: g.plays, finishes: g.finishes,
      })),
      freeOwners: freeOwners.map((u) => ({ id: u.id, email: u.email, role: u.role, name: u.developerProfile?.companyName ?? u.agentProfile?.displayName ?? [u.firstName, u.lastName].filter(Boolean).join(' ') })),
    };
  }

  /** Developers and agents to make free, by name or email. */
  async adminOwners(q: string) {
    if (q.length < 2) return [];
    const rows = await this.prisma.user.findMany({
      where: {
        role: { in: ['DEVELOPER', 'AGENT'] },
        OR: [
          { email: { contains: q, mode: 'insensitive' } },
          { developerProfile: { companyName: { contains: q, mode: 'insensitive' } } },
          { agentProfile: { displayName: { contains: q, mode: 'insensitive' } } },
        ],
      },
      take: 12,
      select: { id: true, email: true, role: true, audioGuideFree: true, developerProfile: { select: { companyName: true } }, agentProfile: { select: { displayName: true } } },
    });
    return rows.map((u) => ({ id: u.id, email: u.email, role: u.role, free: u.audioGuideFree, name: u.developerProfile?.companyName ?? u.agentProfile?.displayName ?? u.email }));
  }

  /** Free for one account: open audio-guide bills are withdrawn and those guides switched on. */
  async adminSetFree(userId: string, free: boolean) {
    const u = await this.prisma.user.update({ where: { id: userId }, data: { audioGuideFree: free }, select: { id: true, developerProfile: { select: { id: true } }, agentProfile: { select: { id: true } } } });
    if (free) {
      const waiting = await this.prisma.audioGuide.findMany({
        where: { unlockedAt: null, invoiceId: { not: null }, property: { OR: [{ developerId: u.developerProfile?.id ?? '-' }, { listedByAgentId: u.agentProfile?.id ?? '-' }] } },
        select: { propertyId: true, invoiceId: true },
      });
      for (const w of waiting) {
        await this.invoices.cancel(w.invoiceId!).catch(() => undefined);
        await this.markUnlocked(w.propertyId, 'ADMIN');
      }
      void this.notifications.createNotification(userId, 'GENERAL', 'The smart audio guide is free for you',
        'Turn it on for any of your listings at no cost: open a listing and choose Smart audio guide.', undefined, undefined, '/dashboard/properties').catch(() => undefined);
    }
    return { ok: true };
  }

  /** Switch a listing's guide on at no cost, or off again. */
  async adminGrant(slug: string, on: boolean) {
    const p = await this.listing(slug);
    if (on) {
      if (p.audioGuide?.invoiceId && !p.audioGuide.unlockedAt) await this.invoices.cancel(p.audioGuide.invoiceId).catch(() => undefined);
      await this.markUnlocked(p.id, 'ADMIN');
    } else if (p.audioGuide) {
      await this.prisma.audioGuide.update({ where: { propertyId: p.id }, data: { unlockedAt: null, unlockedBy: null } });
    }
    return { ok: true };
  }

  async adminRebuild(slug: string) {
    const p = await this.listing(slug);
    if (!p.audioGuide?.unlockedAt) throw new BadRequestException('This listing has no audio guide');
    await this.build(p.id, true);
    return { ok: true };
  }
}
