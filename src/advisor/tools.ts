/**
 * What the advisor can look up on e-resi. Every tool only reads public
 * information: live listings, listed agents and the public developer pages.
 * Nothing private (an agent's phone or email, leads, owners' details) is ever
 * returned. Each result carries `ref` keys the model may link with
 * [[ref]], and the matching cards the visitor sees.
 */
import type Anthropic from '@anthropic-ai/sdk';
import { Prisma, type PropertyCategory } from '@prisma/client';
import { z } from 'zod';
import type { PrismaService } from '../prisma/prisma.service.js';
import { publicDevelopers } from '../users/public-developers.js';
import { reelContext } from './reel-context.js';
import { FACTORS, FACTOR_LABEL, PLACES, bandScore, commuteMinutes, commuteScore, findPlace, findWorkplace, type Factor, type Place } from './places.js';

/** A picture the chat draws from a result: a smart-journey match or an area profile. */
export type View =
  | {
    kind: 'journey';
    brief: { work: string | null; deal: 'buy' | 'rent' | null; budget: string | null; bedrooms: number | null; household: string | null; priorities: string[] };
    factors: { key: Factor; label: string }[];
    areas: { name: string; fit: number; commute: string | null; scores: Partial<Record<Factor, number>>; why: string[]; homes: number; from: string | null; summary: string; refs: string[] }[];
    partner: { ref: string; kind: 'agent' | 'developer'; title: string; verified: boolean; reasons: string[]; area?: string | null } | null;
  }
  | {
    kind: 'compare';
    items: {
      ref: string; url: string; name: string; image: string | null; area: string | null; price: string | null; rent: boolean;
      bedrooms: string | null; stage: string | null; tours: string[]; features: number; verified: boolean | null;
      scores: Partial<Record<Factor, number>>;
    }[];
    factors: { key: Factor; label: string }[];
  }
  | {
    kind: 'listing';
    ref: string; url: string; name: string; area: string | null; price: string | null; rent: boolean;
    stage: string | null; completion: string | null; tours: string[]; by: string | null;
    units: { name: string; price: string | null }[]; features: string[];
    images: { url: string; thumb: string | null }[];
    reels: { id: string; video: string; poster: string | null; caption: string | null; start: number | null }[];
  }
  | {
    kind: 'area';
    name: string; summary: string; climate: string; bestFor: string; watch: string;
    factors: { key: Factor; label: string }[]; scores: Partial<Record<Factor, number>>;
    live: { sale: number; rent: number; saleFrom: string | null; rentFrom: string | null };
  };

export interface Card {
  ref: string;
  kind: 'home' | 'rental' | 'agent' | 'developer';
  title: string;
  subtitle: string | null;
  price: string | null;
  image: string | null;
  url: string;
  verified?: boolean;
}

const LIVE_SALE = { status: { in: ['ACTIVE' as const, 'OFF_PLAN' as const] } };
const LIVE_RENT = { status: { in: ['AVAILABLE' as const, 'PARTIALLY_AVAILABLE' as const] } };
const CATEGORY: Record<string, PropertyCategory[]> = {
  apartment: ['APARTMENT', 'PENTHOUSE'], house: ['VILLA', 'TOWNHOUSE'], commercial: ['OFFICE', 'COMMERCIAL'], land: ['LAND'],
};

const n = (v: number) => Math.round(v).toLocaleString('en-US');
export function money(v: number | null | undefined, cur = 'KES') {
  if (!v) return null;
  if (v >= 1_000_000) return `${cur} ${(v / 1_000_000).toFixed(v >= 10_000_000 ? 0 : 1).replace(/\.0$/, '')}M`;
  if (v >= 10_000) return `${cur} ${Math.round(v / 1_000)}K`;
  return `${cur} ${n(v)}`;
}
const range = (from: number | null, to: number | null, cur: string) =>
  from && to && to > from ? `${money(from, cur)} – ${money(to, cur)}` : from ? `from ${money(from, cur)}` : null;
/** What stage a development is at, without guessing when the listing doesn't say. */
const stageOf = (status: string, completion: Date | null) =>
  status === 'OFF_PLAN' || (completion && completion > new Date()) ? 'off-plan'
    : completion ? 'ready' : 'not stated (check the listing description)';
/** The hero first, then the gallery, without repeats. */
const mediaList = (hero: string | null, media: { url: string; thumbnailUrl: string | null }[]) => {
  const out: { url: string; thumb: string | null }[] = hero ? [{ url: hero, thumb: null }] : [];
  for (const m of media) if (!out.some((o) => o.url === m.url)) out.push({ url: m.url, thumb: m.thumbnailUrl });
  return out.slice(0, 12);
};
/** Let straight by its owner, with no agent. */
const isLandlord = (r: { managerKind: string; ownerId: string | null; managingAgentId: string | null }) => r.managerKind === 'OWNER' && !!r.ownerId && !r.managingAgentId;
const short = (s: string | null | undefined, max: number) => (s ? (s.length > max ? `${s.slice(0, max).trim()}…` : s) : null);
const areaFilter = (areas?: string[]) =>
  areas?.length ? areas.map((a) => ({ neighborhood: { contains: a.trim(), mode: 'insensitive' as const } })) : null;

// ─── Inputs ──────────────────────────────────────────────────────────────────

const Areas = z.array(z.string().max(60)).max(6).optional();
const Limit = z.number().int().min(1).max(8).optional();
const SaleInput = z.object({
  areas: Areas, city: z.string().max(60).optional(),
  min_price: z.number().nonnegative().optional(), max_price: z.number().positive().optional(),
  min_bedrooms: z.number().int().min(0).max(10).optional(),
  stage: z.enum(['off_plan', 'ready', 'any']).optional(),
  kind: z.enum(['apartment', 'house', 'commercial', 'land', 'any']).optional(),
  text: z.string().max(80).optional(), limit: Limit,
});
const RentInput = z.object({
  areas: Areas, city: z.string().max(60).optional(),
  min_rent: z.number().nonnegative().optional(), max_rent: z.number().positive().optional(),
  min_bedrooms: z.number().int().min(0).max(10).optional(),
  furnished: z.enum(['furnished', 'unfurnished', 'any']).optional(),
  landlord_only: z.boolean().optional(),
  text: z.string().max(80).optional(), limit: Limit,
});
const DetailInput = z.object({ ref: z.string().max(200) });
const ReelInput = z.object({ reel_id: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/) });
const AgentInput = z.object({
  area: z.string().max(60).optional(),
  focus: z.enum(['buying_apartments', 'renting_apartments', 'buying_houses', 'renting_houses', 'commercial', 'land', 'any']).optional(),
  name: z.string().max(80).optional(), limit: Limit,
});
const DeveloperInput = z.object({ name: z.string().max(80).optional(), area: z.string().max(60).optional(), limit: Limit });
const AreaInput = z.object({ area: z.string().min(2).max(60) });
const PRIORITY = ['commute', 'security', 'roads', 'amenities', 'schools', 'community', 'environment', 'lifestyle', 'quality'] as const;
const MatchInput = z.object({
  work_place: z.string().max(80).optional(),
  region: z.enum(['nairobi', 'coast', 'west', 'rift']).optional(),
  deal: z.enum(['buy', 'rent']).optional(),
  max_budget: z.number().positive().optional(),
  min_budget: z.number().nonnegative().optional(),
  bedrooms: z.number().int().min(0).max(10).optional(),
  priorities: z.array(z.enum(PRIORITY)).max(9).optional(),
  household: z.enum(['single', 'couple', 'family']).optional(),
  limit: z.number().int().min(1).max(5).optional(),
});
const CompareInput = z.object({ refs: z.array(z.string().regex(/^(home|rental):[A-Za-z0-9_-]+$/)).min(2).max(4) });
const PartnerInput = z.object({
  area: z.string().max(60).optional(),
  deal: z.enum(['buy', 'rent']).optional(),
  kind: z.enum(['apartment', 'house', 'commercial', 'land', 'any']).optional(),
  max_budget: z.number().positive().optional(),
});

const areasProp = { type: 'array', items: { type: 'string' }, description: 'Neighbourhoods, e.g. ["Kilimani", "Lavington"]. Leave out to search everywhere.' };
const limitProp = { type: 'integer', minimum: 1, maximum: 8, description: 'How many to return (default 4).' };

export const TOOLS: Anthropic.Tool[] = [
  {
    name: 'search_homes_for_sale',
    description: 'Search live developments and homes for sale on e-resi. Returns name, area, price range, stage (off-plan or ready), bedroom options, developer, and a ref to link it.',
    eager_input_streaming: true,
    input_schema: {
      type: 'object',
      properties: {
        areas: areasProp,
        city: { type: 'string', description: 'City or town, e.g. Nairobi, Mombasa.' },
        min_price: { type: 'number', description: 'Lowest price in KES.' },
        max_price: { type: 'number', description: 'Highest price in KES. A unit must start at or below this.' },
        min_bedrooms: { type: 'integer', description: 'At least this many bedrooms.' },
        stage: { type: 'string', enum: ['off_plan', 'ready', 'any'] },
        kind: { type: 'string', enum: ['apartment', 'house', 'commercial', 'land', 'any'] },
        text: { type: 'string', description: 'A word in the name or description, e.g. "pool", "Riverside Gardens".' },
        limit: limitProp,
      },
    },
  },
  {
    name: 'search_rentals',
    description: 'Search homes to rent on e-resi. Returns name, area, monthly rent, bedrooms, furnishing, who lets it (a landlord directly, an agent, or the developer), and a ref to link it. Set landlord_only for homes let straight by their owner, with no agent.',
    eager_input_streaming: true,
    input_schema: {
      type: 'object',
      properties: {
        areas: areasProp,
        city: { type: 'string' },
        min_rent: { type: 'number', description: 'Lowest monthly rent in KES.' },
        max_rent: { type: 'number', description: 'Highest monthly rent in KES.' },
        min_bedrooms: { type: 'integer' },
        furnished: { type: 'string', enum: ['furnished', 'unfurnished', 'any'] },
        landlord_only: { type: 'boolean', description: 'Only homes let directly by their landlord (no agent).' },
        text: { type: 'string' },
        limit: limitProp,
      },
    },
  },
  {
    name: 'listing_details',
    description: 'Full details of one listing found earlier (ref like "home:riverside-gardens" or "rental:kilimani-2-bed"): description, unit types and prices, features, completion date, building progress, nearby places, who lists it.',
    eager_input_streaming: true,
    input_schema: { type: 'object', properties: { ref: { type: 'string' } }, required: ['ref'] },
  },
  {
    name: 'reel_details',
    description: 'Everything about the reel the visitor is watching: its title, caption, hashtags and place, what the video shows and when, what others asked under it, the listing it links to, listings and neighbourhoods its words name, and who posted it (profile, verification, rating and recent reviews, their other listings). Call it first whenever the visitor is watching a reel.',
    eager_input_streaming: true,
    input_schema: { type: 'object', properties: { reel_id: { type: 'string' } }, required: ['reel_id'] },
  },
  {
    name: 'search_agents',
    description: 'Find verified agents listed on e-resi, ranked by how many live listings they have, reviews and experience. Returns name, areas served, specialties, years of experience, rating, live listings, and a ref to link their profile.',
    eager_input_streaming: true,
    input_schema: {
      type: 'object',
      properties: {
        area: { type: 'string', description: 'A neighbourhood they serve.' },
        focus: { type: 'string', enum: ['buying_apartments', 'renting_apartments', 'buying_houses', 'renting_houses', 'commercial', 'land', 'any'] },
        name: { type: 'string' },
        limit: limitProp,
      },
    },
  },
  {
    name: 'search_developers',
    description: 'Find developers with live projects on e-resi: company, whether verified by e-resi, year founded, completed projects, their live developments and areas, and a ref to link their page.',
    eager_input_streaming: true,
    input_schema: { type: 'object', properties: { name: { type: 'string' }, area: { type: 'string' }, limit: limitProp } },
  },
  {
    name: 'area_snapshot',
    description: 'Live numbers for one neighbourhood from e-resi listings: how many developments for sale and rentals, the lowest and typical starting prices and rents, how many are off-plan. Use this for any price question about an area instead of guessing.',
    eager_input_streaming: true,
    input_schema: { type: 'object', properties: { area: { type: 'string' } }, required: ['area'] },
  },
  {
    name: 'match_neighbourhoods',
    description: 'The smart journey: ranks neighbourhoods for one person by everything they care about (commute to where they work, budget, security, roads and lighting, amenities, schools, community, green and quiet surroundings, social life, house quality), counts live homes on e-resi in their budget in each, shows a few, and suggests the best agent or developer for the top area. Use it whenever someone asks where to live, buy or rent, mentions where they work or study, or describes their life or family. Scores are e-resi\'s general guide to each area; commute is a rough rush-hour estimate.',
    eager_input_streaming: true,
    input_schema: {
      type: 'object',
      properties: {
        work_place: { type: 'string', description: 'Where they work or study, e.g. "Westlands", "UN Gigiri", "JKIA", "Upper Hill".' },
        region: { type: 'string', enum: ['nairobi', 'coast', 'west', 'rift'], description: 'Only when no work place is given. Default nairobi.' },
        deal: { type: 'string', enum: ['buy', 'rent'] },
        max_budget: { type: 'number', description: 'KES: the price to buy, or the monthly rent.' },
        min_budget: { type: 'number' },
        bedrooms: { type: 'integer' },
        priorities: { type: 'array', items: { type: 'string', enum: [...PRIORITY] }, description: 'What matters most to them.' },
        household: { type: 'string', enum: ['single', 'couple', 'family'] },
        limit: { type: 'integer', minimum: 1, maximum: 5, description: 'How many areas (default 3).' },
      },
    },
  },
  {
    name: 'neighbourhood_profile',
    description: 'What it is like to live in one neighbourhood: a summary, who it suits, what to watch out for, the climate, scores for security, roads and lighting, amenities, schools, community, green and quiet, social life and house quality, plus live listing numbers on e-resi.',
    eager_input_streaming: true,
    input_schema: { type: 'object', properties: { area: { type: 'string' } }, required: ['area'] },
  },
  {
    name: 'compare_listings',
    description: 'Compares two to four listings side by side (refs like "home:slug" or "rental:slug"): price, area, bedrooms, stage, tours, features, verification, and how their areas score for security, roads and lighting, amenities and quiet. The chat draws the comparison; summarise the trade-offs in a few lines.',
    eager_input_streaming: true,
    input_schema: { type: 'object', properties: { refs: { type: 'array', items: { type: 'string' }, minItems: 2, maxItems: 4 } }, required: ['refs'] },
  },
  {
    name: 'recommend_partner',
    description: 'Finds the best agent and, for buyers, the best developer to help in an area, judged by trust (verified by e-resi, reviews), experience (years, deals, completed projects) and fit (live listings in that area and budget). Returns the reasons for each.',
    eager_input_streaming: true,
    input_schema: {
      type: 'object',
      properties: {
        area: { type: 'string' }, deal: { type: 'string', enum: ['buy', 'rent'] },
        kind: { type: 'string', enum: ['apartment', 'house', 'commercial', 'land', 'any'] }, max_budget: { type: 'number' },
      },
    },
  },
];

export const TOOL_LABEL: Record<string, string> = {
  search_homes_for_sale: 'Looking at homes for sale…',
  search_rentals: 'Looking at rentals…',
  listing_details: 'Reading the listing…',
  reel_details: 'Watching the reel…',
  search_agents: 'Finding agents…',
  search_developers: 'Looking up developers…',
  area_snapshot: 'Checking area prices…',
  match_neighbourhoods: 'Scoring neighbourhoods for you…',
  neighbourhood_profile: 'Reading the neighbourhood…',
  recommend_partner: 'Finding the right agent and developer…',
  compare_listings: 'Comparing them side by side…',
};
/** Tools whose results the chat draws as a picture, and the thinking animation each gets. */
export const TOOL_STAGE: Record<string, 'journey' | 'area' | 'partner' | 'listing'> = {
  listing_details: 'listing', compare_listings: 'listing', match_neighbourhoods: 'journey', neighbourhood_profile: 'area', recommend_partner: 'partner',
};

export interface ToolOutcome { content: string; cards: Card[]; error?: boolean; view?: View }

// ─── Running them ────────────────────────────────────────────────────────────

export class AdvisorTools {
  constructor(private readonly prisma: PrismaService, private readonly app: string) {}

  async run(name: string, input: unknown): Promise<ToolOutcome> {
    try {
      switch (name) {
        case 'search_homes_for_sale': return await this.sale(SaleInput.parse(input));
        case 'search_rentals': return await this.rent(RentInput.parse(input));
        case 'listing_details': return await this.detail(DetailInput.parse(input));
        case 'reel_details': {
          const { reel_id } = ReelInput.parse(input);
          return (await reelContext(this.prisma, this.app, reel_id)) ?? { content: 'That reel is not available any more.', cards: [], error: true };
        }
        case 'search_agents': return await this.agents(AgentInput.parse(input));
        case 'search_developers': return await this.developers(DeveloperInput.parse(input));
        case 'area_snapshot': return await this.area(AreaInput.parse(input));
        case 'match_neighbourhoods': return await this.match(MatchInput.parse(input));
        case 'neighbourhood_profile': return await this.profile(AreaInput.parse(input));
        case 'recommend_partner': return await this.partner(PartnerInput.parse(input));
        case 'compare_listings': return await this.compare(CompareInput.parse(input));
        default: return { content: `Unknown tool ${name}`, cards: [], error: true };
      }
    } catch (e) {
      const msg = e instanceof z.ZodError ? `Invalid input: ${e.issues.map((i) => `${i.path.join('.')} ${i.message}`).join('; ')}` : 'The search failed. Try again with simpler filters.';
      return { content: msg, cards: [], error: true };
    }
  }

  private homeCard(p: { slug: string; name: string; neighborhood: string | null; city: string; heroImageUrl: string | null; priceFrom: number | null; priceTo: number | null; currency: string; status: string }): Card {
    return {
      ref: `home:${p.slug}`, kind: 'home', title: p.name,
      subtitle: [p.neighborhood, p.city].filter(Boolean).join(', ') + (p.status === 'OFF_PLAN' ? ' · Off-plan' : ''),
      price: range(p.priceFrom, p.priceTo, p.currency), image: p.heroImageUrl, url: `${this.app}/${p.slug}`,
    };
  }

  private async sale(q: z.infer<typeof SaleInput>): Promise<ToolOutcome> {
    const and: Prisma.PropertyWhereInput[] = [LIVE_SALE];
    const areas = areaFilter(q.areas); if (areas) and.push({ OR: areas });
    if (q.city) and.push({ city: { contains: q.city, mode: 'insensitive' } });
    if (q.max_price) and.push({ OR: [{ priceFrom: { lte: q.max_price } }, { unitTypes: { some: { priceFrom: { lte: q.max_price } } } }] });
    if (q.min_price) and.push({ OR: [{ priceTo: { gte: q.min_price } }, { priceFrom: { gte: q.min_price } }] });
    if (q.min_bedrooms) and.push({ unitTypes: { some: { bedrooms: { gte: q.min_bedrooms } } } });
    if (q.stage === 'off_plan') and.push({ OR: [{ status: 'OFF_PLAN' }, { completionDate: { gt: new Date() } }] });
    if (q.stage === 'ready') and.push({ status: 'ACTIVE', OR: [{ completionDate: null }, { completionDate: { lte: new Date() } }] });
    if (q.kind && q.kind !== 'any') and.push({ category: { in: CATEGORY[q.kind] } });
    if (q.text) and.push({ OR: [{ name: { contains: q.text, mode: 'insensitive' } }, { description: { contains: q.text, mode: 'insensitive' } }, { features: { has: q.text } }] });
    const rows = await this.prisma.property.findMany({
      where: { AND: and }, take: q.limit ?? 4, orderBy: [{ isFeatured: 'desc' }, { updatedAt: 'desc' }],
      select: {
        slug: true, name: true, neighborhood: true, city: true, heroImageUrl: true, priceFrom: true, priceTo: true, currency: true, status: true,
        completionDate: true, has3DTour: true, hasVRTour: true, hasCinematicTour: true, tagline: true, developerName: true,
        unitTypes: { select: { name: true, bedrooms: true, priceFrom: true, availableCount: true }, orderBy: { bedrooms: 'asc' } },
        developer: { select: { companyName: true, kybStatus: true, badgeRemovedAt: true } }, listedByAgent: { select: { displayName: true } },
        managed: { select: { ownerName: true } },
      },
    });
    const total = await this.prisma.property.count({ where: { AND: and } });
    return {
      cards: rows.map((r) => this.homeCard(r)),
      content: JSON.stringify({
        total_matching: total,
        homes: rows.map((r) => ({
          ref: `home:${r.slug}`, name: r.name, tagline: r.tagline, area: r.neighborhood, city: r.city,
          price: range(r.priceFrom, r.priceTo, r.currency), stage: stageOf(r.status, r.completionDate),
          completion: r.completionDate?.toISOString().slice(0, 7) ?? null,
          units: r.unitTypes.map((u) => `${u.name}${u.priceFrom ? ` from ${money(u.priceFrom, r.currency)}` : ''}`).slice(0, 6),
          developer: r.developer?.companyName ?? r.managed?.ownerName ?? r.developerName ?? null,
          developer_verified: r.developer?.kybStatus === 'APPROVED' && !r.developer?.badgeRemovedAt,
          listed_by_agent: r.listedByAgent?.displayName ?? null,
          tours: [r.has3DTour && '3D', r.hasVRTour && 'VR', r.hasCinematicTour && 'video'].filter(Boolean),
        })),
      }),
    };
  }

  private async rent(q: z.infer<typeof RentInput>): Promise<ToolOutcome> {
    const and: Prisma.RentListingWhereInput[] = [LIVE_RENT];
    const areas = areaFilter(q.areas); if (areas) and.push({ OR: areas });
    if (q.city) and.push({ city: { contains: q.city, mode: 'insensitive' } });
    if (q.max_rent) and.push({ OR: [{ priceFrom: { lte: q.max_rent } }, { rentUnits: { some: { pricePerMonth: { lte: q.max_rent } } } }] });
    if (q.min_rent) and.push({ OR: [{ priceTo: { gte: q.min_rent } }, { priceFrom: { gte: q.min_rent } }] });
    if (q.min_bedrooms) and.push({ rentUnits: { some: { bedrooms: { gte: q.min_bedrooms } } } });
    if (q.furnished === 'furnished') and.push({ OR: [{ furnishing: { in: ['FURNISHED', 'SEMI_FURNISHED'] } }, { rentUnits: { some: { furnishing: { in: ['FURNISHED', 'SEMI_FURNISHED'] } } } }] });
    if (q.furnished === 'unfurnished') and.push({ furnishing: 'UNFURNISHED' });
    if (q.landlord_only) and.push({ managerKind: 'OWNER', ownerId: { not: null }, managingAgentId: null });
    if (q.text) and.push({ OR: [{ name: { contains: q.text, mode: 'insensitive' } }, { description: { contains: q.text, mode: 'insensitive' } }] });
    const rows = await this.prisma.rentListing.findMany({
      where: { AND: and }, take: q.limit ?? 4, orderBy: [{ isFeatured: 'desc' }, { updatedAt: 'desc' }],
      select: {
        slug: true, name: true, neighborhood: true, city: true, heroImageUrl: true, priceFrom: true, priceTo: true, currency: true,
        furnishing: true, availableFrom: true, minLeaseTerm: true, hideExactLocation: true, managerKind: true, ownerId: true, managingAgentId: true,
        rentUnits: { select: { label: true, bedrooms: true, pricePerMonth: true, available: true }, orderBy: { pricePerMonth: 'asc' }, take: 6 },
      },
    });
    const total = await this.prisma.rentListing.count({ where: { AND: and } });
    return {
      cards: rows.map((r) => ({
        ref: `rental:${r.slug}`, kind: 'rental' as const, title: r.name, subtitle: [r.neighborhood, r.city].filter(Boolean).join(', ') + (isLandlord(r) ? ' · Landlord' : ''),
        price: r.priceFrom ? `${money(r.priceFrom, r.currency)} / month` : null, image: r.heroImageUrl, url: `${this.app}/rent/${r.slug}`,
      })),
      content: JSON.stringify({
        total_matching: total,
        rentals: rows.map((r) => ({
          ref: `rental:${r.slug}`, name: r.name, area: r.neighborhood, city: r.city,
          rent_per_month: range(r.priceFrom, r.priceTo, r.currency),
          let_by: isLandlord(r) ? 'the landlord directly (no agent)' : r.managerKind === 'AGENT' ? 'an agent' : 'the developer or their team', furnishing: r.furnishing.toLowerCase().replace('_', '-'),
          available_from: r.availableFrom?.toISOString().slice(0, 10) ?? 'now', min_lease_months: r.minLeaseTerm,
          units: r.rentUnits.map((u) => `${u.label}: ${u.bedrooms} bed, ${money(u.pricePerMonth, r.currency)}/month${u.available ? '' : ' (let)'}`),
        })),
      }),
    };
  }

  private async detail({ ref }: z.infer<typeof DetailInput>): Promise<ToolOutcome> {
    const [kind, slug] = ref.split(':');
    if (kind === 'home') {
      const p = await this.prisma.property.findFirst({
        where: { slug, ...LIVE_SALE },
        select: {
          slug: true, name: true, tagline: true, description: true, neighborhood: true, city: true, heroImageUrl: true, priceFrom: true, priceTo: true,
          currency: true, status: true, completionDate: true, features: true, unitFeatures: true, areaDescription: true, petsAllowed: true, developerName: true,
          has3DTour: true, hasVRTour: true, hasCinematicTour: true,
          unitTypes: { select: { name: true, bedrooms: true, bathrooms: true, sqm: true, priceFrom: true, priceTo: true, availableCount: true }, orderBy: { bedrooms: 'asc' } },
          amenities: { select: { name: true, type: true, distance: true }, take: 8 },
          constructionUpdates: { select: { title: true, percentComplete: true, date: true }, orderBy: { date: 'desc' }, take: 2 },
          developer: { select: { id: true, companyName: true, kybStatus: true, badgeRemovedAt: true } }, listedByAgent: { select: { id: true, displayName: true } },
          managed: { select: { ownerName: true } }, rentListings: { where: LIVE_RENT, select: { slug: true, name: true, priceFrom: true, currency: true }, take: 3 },
          media: { where: { type: { in: ['PHOTO', 'DRONE_PHOTO'] } }, select: { url: true, thumbnailUrl: true }, orderBy: [{ isFeatured: 'desc' }, { order: 'asc' }], take: 12 },
          reels: { where: { status: 'PUBLISHED' }, select: { id: true, videoUrl: true, thumbnailUrl: true, caption: true, trimStartSec: true }, orderBy: { likeCount: 'desc' }, take: 6 },
        },
      });
      if (!p) return { content: 'That listing is not live on e-resi.', cards: [], error: true };
      const tours = [p.has3DTour && '3D tour', p.hasVRTour && 'VR tour', p.hasCinematicTour && 'Cinematic tour'].filter((x): x is string => !!x);
      const view: View = {
        kind: 'listing', ref, url: `${this.app}/${p.slug}`, name: p.name, area: [p.neighborhood, p.city].filter(Boolean).join(', ') || null,
        price: range(p.priceFrom, p.priceTo, p.currency), rent: false, stage: stageOf(p.status, p.completionDate), completion: p.completionDate?.toISOString().slice(0, 7) ?? null,
        tours, by: p.developer?.companyName ?? p.managed?.ownerName ?? p.developerName ?? p.listedByAgent?.displayName ?? null,
        units: p.unitTypes.slice(0, 6).map((u) => ({ name: u.name, price: range(u.priceFrom, u.priceTo, p.currency) })),
        features: [...p.features, ...p.unitFeatures].slice(0, 8),
        images: mediaList(p.heroImageUrl, p.media),
        reels: p.reels.map((r) => ({ id: r.id, video: r.videoUrl, poster: r.thumbnailUrl, caption: r.caption, start: r.trimStartSec })),
      };
      return {
        view,
        cards: [this.homeCard(p)],
        content: JSON.stringify({
          ref, name: p.name, tagline: p.tagline, area: p.neighborhood, city: p.city, price: range(p.priceFrom, p.priceTo, p.currency),
          stage: stageOf(p.status, p.completionDate), completion: p.completionDate?.toISOString().slice(0, 7) ?? null,
          description: short(p.description, 1200), area_notes: short(p.areaDescription, 500),
          units: p.unitTypes.map((u) => ({ name: u.name, bedrooms: u.bedrooms, bathrooms: u.bathrooms, size_sqm: u.sqm, price: range(u.priceFrom, u.priceTo, p.currency) })),
          features: [...p.features, ...p.unitFeatures].slice(0, 20), pets_allowed: p.petsAllowed,
          nearby: p.amenities.map((a) => `${a.name} (${a.type.toLowerCase()}${a.distance ? `, ${a.distance}` : ''})`),
          building_progress: p.constructionUpdates.map((c) => `${c.date.toISOString().slice(0, 10)}: ${c.title} (${c.percentComplete}%)`),
          tours: [p.has3DTour && '3D', p.hasVRTour && 'VR', p.hasCinematicTour && 'video'].filter(Boolean),
          developer: p.developer ? { name: p.developer.companyName, verified: p.developer.kybStatus === 'APPROVED' && !p.developer.badgeRemovedAt, ref: `developer:${p.developer.id}` } : (p.managed?.ownerName ?? p.developerName ?? null),
          listed_by_agent: p.listedByAgent ? { name: p.listedByAgent.displayName, ref: `agent:${p.listedByAgent.id}` } : null,
          rentals_in_building: p.rentListings.map((r) => ({ ref: `rental:${r.slug}`, name: r.name, rent: money(r.priceFrom, r.currency) })),
          photos_shown: view.images.length, reels_shown: view.reels.length,
          how_to_act: 'On the listing page people can take the tour, send an enquiry, chat, or book a viewing. The chat already shows its photos and reels under your answer, so do not list image links.',
        }),
      };
    }
    if (kind === 'rental') {
      const r = await this.prisma.rentListing.findFirst({
        where: { slug, ...LIVE_RENT },
        select: {
          slug: true, name: true, description: true, neighborhood: true, city: true, heroImageUrl: true, priceFrom: true, currency: true, furnishing: true,
          availableFrom: true, minLeaseTerm: true, features: true, hideExactLocation: true,
          rentUnits: { select: { label: true, bedrooms: true, bathrooms: true, sqm: true, pricePerMonth: true, available: true, furnishing: true } },
          property: { select: { slug: true, name: true, features: true } },
          media: { where: { type: { in: ['PHOTO', 'DRONE_PHOTO'] } }, select: { url: true, thumbnailUrl: true }, orderBy: [{ isFeatured: 'desc' }, { order: 'asc' }], take: 12 },
          reels: { where: { status: 'PUBLISHED' }, select: { id: true, videoUrl: true, thumbnailUrl: true, caption: true, trimStartSec: true }, orderBy: { likeCount: 'desc' }, take: 6 },
        },
      });
      if (!r) return { content: 'That rental is not available on e-resi.', cards: [], error: true };
      const view: View = {
        kind: 'listing', ref, url: `${this.app}/rent/${r.slug}`, name: r.name, area: [r.neighborhood, r.city].filter(Boolean).join(', ') || null,
        price: r.priceFrom ? `${money(r.priceFrom, r.currency)} / month` : null, rent: true, stage: null, completion: null, tours: [], by: null,
        units: r.rentUnits.slice(0, 6).map((u) => ({ name: `${u.label} · ${u.bedrooms} bed`, price: u.pricePerMonth ? `${money(u.pricePerMonth, r.currency)} / month` : null })),
        features: [...r.features, ...(r.property?.features ?? [])].slice(0, 8),
        images: mediaList(r.heroImageUrl, r.media),
        reels: r.reels.map((x) => ({ id: x.id, video: x.videoUrl, poster: x.thumbnailUrl, caption: x.caption, start: x.trimStartSec })),
      };
      return {
        view,
        cards: [{ ref, kind: 'rental', title: r.name, subtitle: [r.neighborhood, r.city].filter(Boolean).join(', '), price: r.priceFrom ? `${money(r.priceFrom, r.currency)} / month` : null, image: r.heroImageUrl, url: `${this.app}/rent/${r.slug}` }],
        content: JSON.stringify({
          ref, name: r.name, area: r.neighborhood, city: r.city, description: short(r.description, 1000), furnishing: r.furnishing.toLowerCase(),
          available_from: r.availableFrom?.toISOString().slice(0, 10) ?? 'now', min_lease_months: r.minLeaseTerm,
          units: r.rentUnits.map((u) => ({ label: u.label, bedrooms: u.bedrooms, bathrooms: u.bathrooms, size_sqm: u.sqm, rent: money(u.pricePerMonth, r.currency), available: u.available > 0 })),
          features: [...r.features, ...(r.property?.features ?? [])].slice(0, 20),
          in_development: r.property ? { ref: `home:${r.property.slug}`, name: r.property.name } : null,
        }),
      };
    }
    if (kind === 'developer') {
      const d = (await publicDevelopers(this.prisma)).find((x) => x.id === slug);
      if (!d) return { content: 'That developer has no live developments on e-resi.', cards: [], error: true };
      return {
        cards: [{ ref, kind: 'developer', title: d.companyName, verified: d.verified, subtitle: [...new Set(d.properties.map((p) => p.neighborhood).filter(Boolean))].slice(0, 3).join(', ') || null, price: `${d.properties.length} live development${d.properties.length === 1 ? '' : 's'}`, image: d.logoUrl, url: `${this.app}/developers/${d.id}` }],
        content: JSON.stringify({
          ref, name: d.companyName, verified_by_eresi: d.verified, founded: d.establishedYear, completed_projects: d.completedProjects || null,
          about: short(d.description, 900),
          building_now_and_selling: d.properties.map((p) => ({ ref: `home:${p.slug}`, name: p.name, area: p.neighborhood, city: p.city, price: range(p.priceFrom, p.priceTo, p.currency) })),
          note: 'Completed projects are what the developer reports. Before buying off-plan, visit finished projects and have an advocate check approvals.',
        }),
      };
    }
    if (kind === 'agent') {
      const a = await this.prisma.agentProfile.findFirst({
        where: { id: slug, kybStatus: 'APPROVED', isListed: true, suspendedAt: null },
        select: {
          id: true, displayName: true, kind: true, bio: true, photoUrl: true, logoUrl: true, yearsExperience: true, serviceAreas: true, specialties: true,
          ratingAverage: true, ratingCount: true, dealsCompleted: true, badgeRemovedAt: true,
          ownedListings: { where: LIVE_SALE, select: { slug: true, name: true, neighborhood: true }, take: 8 },
          listedRentListings: { where: LIVE_RENT, select: { slug: true, name: true, neighborhood: true }, take: 8 },
        },
      });
      if (!a) return { content: 'That agent is not listed on e-resi.', cards: [], error: true };
      return {
        cards: [{ ref, kind: 'agent', title: a.displayName, verified: !a.badgeRemovedAt, subtitle: a.serviceAreas.slice(0, 3).join(', ') || null, price: null, image: a.photoUrl ?? a.logoUrl, url: `${this.app}/agents/${a.id}` }],
        content: JSON.stringify({
          ref, name: a.displayName, type: a.kind === 'COMPANY' ? 'agency' : 'individual agent', bio: short(a.bio, 600), years_experience: a.yearsExperience,
          areas: a.serviceAreas, specialties: a.specialties.map((x) => x.toLowerCase().replace(/_/g, ' ')),
          rating: a.ratingCount ? `${a.ratingAverage.toFixed(1)} from ${a.ratingCount} reviews` : 'no reviews yet', deals_completed: a.dealsCompleted || null, verified_badge: !a.badgeRemovedAt,
          for_sale: a.ownedListings.map((p) => ({ ref: `home:${p.slug}`, name: p.name, area: p.neighborhood })),
          to_rent: a.listedRentListings.map((p) => ({ ref: `rental:${p.slug}`, name: p.name, area: p.neighborhood })),
        }),
      };
    }
    return { content: 'Use a ref from a search result, like "home:slug", "rental:slug", "agent:id" or "developer:id".', cards: [], error: true };
  }

  private async agents(q: z.infer<typeof AgentInput>): Promise<ToolOutcome> {
    const focus: Record<string, string[]> = {
      buying_apartments: ['APARTMENT_PURCHASE'], renting_apartments: ['APARTMENT_RENTAL'], buying_houses: ['VILLA_PURCHASE'],
      renting_houses: ['VILLA_RENTAL'], commercial: ['COMMERCIAL_RENTAL', 'COMMERCIAL_PURCHASE'], land: ['LAND_SALE'],
    };
    const rows = await this.prisma.agentProfile.findMany({
      where: {
        kybStatus: 'APPROVED', isListed: true, suspendedAt: null,
        ...(q.name && { displayName: { contains: q.name, mode: 'insensitive' } }),
        ...(q.focus && q.focus !== 'any' && { specialties: { hasSome: focus[q.focus] as never } }),
      },
      select: {
        id: true, displayName: true, kind: true, photoUrl: true, logoUrl: true, bio: true, yearsExperience: true, specialties: true, serviceAreas: true,
        ratingAverage: true, ratingCount: true, dealsCompleted: true, badgeRemovedAt: true,
        _count: { select: { ownedListings: { where: LIVE_SALE }, listedRentListings: { where: LIVE_RENT }, managedRentListings: { where: LIVE_RENT } } },
      },
      take: 200,
    });
    const area = q.area?.trim().toLowerCase();
    const scored = rows
      .map((a) => {
        const live = a._count.ownedListings + a._count.listedRentListings + a._count.managedRentListings;
        const serves = !area || a.serviceAreas.some((s) => s.toLowerCase().includes(area) || area.includes(s.toLowerCase()));
        const score = live * 3 + a.ratingAverage * Math.min(a.ratingCount, 20) + (a.yearsExperience ?? 0) + a.dealsCompleted;
        return { a, live, serves, score };
      })
      .filter((x) => x.serves)
      .sort((x, y) => y.score - x.score)
      .slice(0, q.limit ?? 4);
    return {
      cards: scored.map(({ a, live }) => ({
        ref: `agent:${a.id}`, kind: 'agent' as const, title: a.displayName, verified: !a.badgeRemovedAt,
        subtitle: [a.serviceAreas.slice(0, 3).join(', '), a.yearsExperience ? `${a.yearsExperience} yrs` : null].filter(Boolean).join(' · ') || null,
        price: live ? `${live} live listing${live === 1 ? '' : 's'}` : null, image: a.photoUrl ?? a.logoUrl, url: `${this.app}/agents/${a.id}`,
      })),
      content: JSON.stringify({
        note: 'Every agent here passed e-resi’s identity checks. verified_badge false means e-resi has asked them for more proof (a licence, link or document) and the blue badge is off until they provide it. Contact details are on their profile page.',
        agents: scored.map(({ a, live }) => ({
          ref: `agent:${a.id}`, name: a.displayName, type: a.kind === 'COMPANY' ? 'agency' : 'individual agent',
          areas: a.serviceAreas.slice(0, 8), specialties: a.specialties.map((s) => s.toLowerCase().replace(/_/g, ' ')),
          years_experience: a.yearsExperience, rating: a.ratingCount ? `${a.ratingAverage.toFixed(1)} from ${a.ratingCount} reviews` : 'no reviews yet',
          live_listings: live, deals_completed: a.dealsCompleted || undefined, bio: short(a.bio, 240), verified_badge: !a.badgeRemovedAt,
        })),
      }),
    };
  }

  private async developers(q: z.infer<typeof DeveloperInput>): Promise<ToolOutcome> {
    const name = q.name?.toLowerCase(); const area = q.area?.toLowerCase();
    const all = await publicDevelopers(this.prisma);
    const hits = all.filter((d) => (!name || d.companyName.toLowerCase().includes(name))
      && (!area || d.properties.some((p) => (p.neighborhood ?? '').toLowerCase().includes(area) || p.city.toLowerCase().includes(area))))
      .slice(0, q.limit ?? 4);
    return {
      cards: hits.map((d) => ({
        ref: `developer:${d.id}`, kind: 'developer' as const, title: d.companyName, verified: d.verified,
        subtitle: [...new Set(d.properties.map((p) => p.neighborhood).filter(Boolean))].slice(0, 3).join(', ') || null,
        price: `${d.properties.length} live development${d.properties.length === 1 ? '' : 's'}`, image: d.logoUrl, url: `${this.app}/developers/${d.id}`,
      })),
      content: JSON.stringify({
        developers: hits.map((d) => ({
          ref: `developer:${d.id}`, name: d.companyName,
          verified_by_eresi: d.verified, note: d.verified ? undefined : d.account ? 'Checked account, but e-resi has asked for more proof and the blue badge is paused until they provide it.' : 'Listed by the e-resi team for this developer; the developer has not joined or been checked yet.',
          founded: d.establishedYear, completed_projects: d.completedProjects || null, about: short(d.description, 300),
          live_developments: d.properties.slice(0, 6).map((p) => ({ ref: `home:${p.slug}`, name: p.name, area: p.neighborhood, price: range(p.priceFrom, p.priceTo, p.currency) })),
        })),
      }),
    };
  }

  private async area({ area }: z.infer<typeof AreaInput>): Promise<ToolOutcome> {
    const where = { neighborhood: { contains: area.trim(), mode: 'insensitive' as const } };
    const [sale, rent, offPlan] = await Promise.all([
      this.prisma.property.findMany({ where: { ...where, ...LIVE_SALE }, select: { priceFrom: true, currency: true, neighborhood: true } }),
      this.prisma.rentListing.findMany({ where: { ...where, ...LIVE_RENT }, select: { priceFrom: true, currency: true } }),
      this.prisma.property.count({ where: { ...where, status: 'OFF_PLAN' } }),
    ]);
    const stats = (vals: number[]) => {
      const s = vals.filter((v) => v > 0).sort((a, b) => a - b);
      return s.length ? { lowest: s[0], median: s[Math.floor(s.length / 2)], highest: s[s.length - 1] } : null;
    };
    const kes = (rows: { priceFrom: number | null; currency: string }[]) => rows.filter((r) => r.currency === 'KES').map((r) => r.priceFrom ?? 0);
    const s = stats(kes(sale)); const r = stats(kes(rent));
    return {
      cards: [],
      content: JSON.stringify({
        area, source: 'Live listings on e-resi today, not the whole market.',
        names_matched: [...new Set(sale.map((x) => x.neighborhood).filter(Boolean))].slice(0, 5),
        for_sale: { developments: sale.length, off_plan: offPlan, starting_prices_kes: s && { lowest: money(s.lowest), typical: money(s.median), highest: money(s.highest) } },
        to_rent: { listings: rent.length, monthly_rent_from_kes: r && { lowest: money(r.lowest), typical: money(r.median), highest: money(r.highest) } },
        priced_in_other_currencies: sale.filter((x) => x.currency !== 'KES').length || undefined,
      }),
    };
  }

  // ─── Smart journey ──────────────────────────────────────────────────────────

  /** Every live home and rental, with what's needed to place it, price it and show it. */
  private async liveStock() {
    const [sale, rent] = await Promise.all([
      this.prisma.property.findMany({
        where: LIVE_SALE,
        select: {
          slug: true, name: true, neighborhood: true, city: true, heroImageUrl: true, priceFrom: true, priceTo: true, currency: true, status: true, updatedAt: true,
          unitTypes: { select: { bedrooms: true, priceFrom: true } },
        },
      }),
      this.prisma.rentListing.findMany({
        where: LIVE_RENT,
        select: {
          slug: true, name: true, neighborhood: true, city: true, heroImageUrl: true, priceFrom: true, priceTo: true, currency: true, updatedAt: true,
          rentUnits: { select: { bedrooms: true, pricePerMonth: true } },
        },
      }),
    ]);
    return { sale, rent };
  }

  private async match(q: z.infer<typeof MatchInput>): Promise<ToolOutcome> {
    const work = q.work_place ? findWorkplace(q.work_place) : null;
    const region = work?.region ?? q.region ?? 'nairobi';
    const deal = q.deal ?? (q.max_budget ? (q.max_budget >= 1_500_000 ? 'buy' : 'rent') : null);
    const pri = new Set(q.priorities ?? []);
    const { sale, rent } = await this.liveStock();

    // What each live listing costs for the bedrooms asked, in KES.
    const saleRows = sale.filter((p) => p.currency === 'KES').map((p) => {
      const fit = p.unitTypes.filter((u) => q.bedrooms === undefined || u.bedrooms >= q.bedrooms).map((u) => u.priceFrom ?? 0).filter((v) => v > 0);
      const price = fit.length ? Math.min(...fit) : (q.bedrooms === undefined || !p.unitTypes.length ? p.priceFrom : null);
      return { place: findPlace(p.neighborhood ?? ''), price, card: this.homeCard(p), at: p.updatedAt };
    });
    const rentRows = rent.filter((r) => r.currency === 'KES').map((r) => {
      const fit = r.rentUnits.filter((u) => q.bedrooms === undefined || u.bedrooms >= q.bedrooms).map((u) => u.pricePerMonth ?? 0).filter((v) => v > 0);
      const price = fit.length ? Math.min(...fit) : (q.bedrooms === undefined || !r.rentUnits.length ? r.priceFrom : null);
      const card: Card = { ref: `rental:${r.slug}`, kind: 'rental', title: r.name, subtitle: [r.neighborhood, r.city].filter(Boolean).join(', '), price: r.priceFrom ? `${money(r.priceFrom, r.currency)} / month` : null, image: r.heroImageUrl, url: `${this.app}/rent/${r.slug}` };
      return { place: findPlace(r.neighborhood ?? ''), price, card, at: r.updatedAt };
    });
    const pool = deal === 'rent' ? rentRows : deal === 'buy' ? saleRows : [...saleRows, ...rentRows];

    const weight: Partial<Record<Factor, number>> = { security: 1, roads: 1, amenities: 1, schools: 0.6, community: 0.8, environment: 0.8, lifestyle: 0.6, quality: 1 };
    if (work) weight.commute = 2;
    if (q.max_budget) weight.budget = 3;
    if (q.household === 'family') { weight.schools = 2; weight.environment = 1.3; weight.security = 1.5; }
    if (q.household === 'single') { weight.lifestyle = 1.4; weight.amenities = 1.3; }
    if (q.household === 'couple') { weight.lifestyle = 1.1; }
    for (const p of pri) weight[p] = (weight[p] ?? 1) + 2.5;

    const ranked = PLACES.filter((p) => p.region === region).map((place) => {
      const mins = work ? commuteMinutes(place, work) : null;
      const here = pool.filter((r) => r.place?.name === place.name && r.price);
      const inBudget = here.filter((r) => (!q.max_budget || r.price! <= q.max_budget) && (!q.min_budget || r.price! >= q.min_budget * 0.8));
      // Live homes in budget settle it; otherwise the area's rough typical prices decide.
      const budget = !q.max_budget ? undefined
        : inBudget.length ? 5 : bandScore(place, deal ?? 'buy', q.max_budget, q.bedrooms);
      const scores: Partial<Record<Factor, number>> = { ...place.scores, ...(mins !== null && { commute: Math.round(commuteScore(mins) * 2) / 2 }), ...(budget !== undefined && { budget }) };
      let got = 0; let max = 0;
      for (const f of FACTORS) { const w = weight[f] ?? 0; const v = scores[f]; if (!w || v === undefined) continue; got += w * v; max += w * 5; }
      // A budget the area can't meet outweighs everything else.
      const fit = Math.round((got / max) * 100 * (budget !== undefined && budget < 2 ? 0.75 : 1));
      const why = this.reasons(place, scores, weight, mins, work?.name ?? null, inBudget.length, deal);
      const from = inBudget.length ? Math.min(...inBudget.map((r) => r.price!)) : null;
      return { place, fit, mins, scores, why, homes: inBudget.length, from, best: inBudget.sort((a, b) => +b.at - +a.at).slice(0, 2).map((r) => r.card) };
    }).sort((a, b) => b.fit - a.fit || b.homes - a.homes).slice(0, q.limit ?? 3);

    // The best person to help in the top area.
    let partner: Extract<View, { kind: 'journey' }>['partner'] = null;
    let partnerArea: string | null = null;
    const partnerCards: Card[] = [];
    for (const r of ranked) {
      if (partner) break;
      const p = await this.partner({ area: r.place.name, deal: deal ?? undefined, max_budget: q.max_budget });
      const data = JSON.parse(p.content) as { agents: { ref: string; name: string; verified_badge: boolean; why: string[] }[]; developers: { ref: string; name: string; verified_by_eresi: boolean; why: string[] }[] };
      const a = data.agents[0]; const d = data.developers[0];
      if (a) partner = { ref: a.ref, kind: 'agent', title: a.name, verified: a.verified_badge, reasons: a.why };
      else if (d) partner = { ref: d.ref, kind: 'developer', title: d.name, verified: d.verified_by_eresi, reasons: d.why };
      const c = partner && p.cards.find((x) => x.ref === partner!.ref); if (c) partnerCards.push(c);
      if (partner) partnerArea = r.place.name;
    }

    const factors = FACTORS.filter((f) => (weight[f] ?? 0) > 0).map((key) => ({ key, label: FACTOR_LABEL[key] }));
    const cards = [...ranked.flatMap((r) => r.best), ...partnerCards].slice(0, 6);
    const view: View = {
      kind: 'journey',
      brief: {
        work: work?.name ?? q.work_place ?? null, deal, budget: q.max_budget ? `${money(q.max_budget)}${deal === 'rent' ? ' a month' : ''}` : null,
        bedrooms: q.bedrooms ?? null, household: q.household ?? null, priorities: [...pri].map((p) => FACTOR_LABEL[p]),
      },
      factors,
      areas: ranked.map((r) => ({
        name: r.place.name, fit: r.fit, commute: r.mins !== null ? `About ${r.mins} min to ${work!.name} at rush hour` : null, scores: r.scores, why: r.why,
        homes: r.homes, from: r.from ? `${money(r.from)}${deal === 'rent' ? ' a month' : ''}` : null, summary: r.place.summary, refs: r.best.map((c) => c.ref),
      })),
      partner: partner && { ...partner, area: partnerArea },
    };
    return {
      cards, view,
      content: JSON.stringify({
        note: 'Area scores (1–5) are e-resi’s general guide, not official statistics. Commute is a rough rush-hour drive. Homes and prices are live on e-resi now. Present the top areas with their fit, the reasons, and the homes; mention the suggested partner. Do not repeat every score.',
        work_place: work?.name ?? (q.work_place ? `${q.work_place} (not recognised, commute not scored)` : null), deal,
        ranked_areas: ranked.map((r) => ({
          area: r.place.name, fit_percent: r.fit, commute_minutes: r.mins, reasons: r.why, watch_out: r.place.watch, best_for: r.place.bestFor,
          live_homes_in_budget: r.homes, cheapest_in_budget: r.from ? money(r.from) : null, homes: r.best.map((c) => ({ ref: c.ref, name: c.title, price: c.price })),
        })),
        suggested_partner: partner && { ...partner, area: partnerArea },
      }),
    };
  }

  private reasons(place: Place, scores: Partial<Record<Factor, number>>, weight: Partial<Record<Factor, number>>, mins: number | null, work: string | null, homes: number, deal: string | null) {
    const out: string[] = [];
    if (mins !== null && work) out.push(`about ${mins} min to ${work}`);
    if (homes) out.push(`${homes} home${homes === 1 ? '' : 's'} ${deal === 'rent' ? 'to rent' : 'for sale'} in budget on e-resi`);
    const strong = (Object.keys(place.scores) as Factor[])
      .filter((f) => (scores[f] ?? 0) >= 4).sort((a, b) => (weight[b] ?? 0) * (scores[b] ?? 0) - (weight[a] ?? 0) * (scores[a] ?? 0)).slice(0, 3);
    for (const f of strong) out.push(`strong on ${FACTOR_LABEL[f].toLowerCase()}`);
    return out.slice(0, 4);
  }

  private async profile({ area }: z.infer<typeof AreaInput>): Promise<ToolOutcome> {
    const place = findPlace(area);
    const live = JSON.parse((await this.area({ area: place?.name ?? area })).content) as {
      for_sale: { developments: number; starting_prices_kes: { lowest: string } | null }; to_rent: { listings: number; monthly_rent_from_kes: { lowest: string } | null };
    };
    const liveView = { sale: live.for_sale.developments, rent: live.to_rent.listings, saleFrom: live.for_sale.starting_prices_kes?.lowest ?? null, rentFrom: live.to_rent.monthly_rent_from_kes?.lowest ?? null };
    if (!place) return { cards: [], content: JSON.stringify({ area, profile: null, note: 'No written profile for this area yet; only live numbers.', live: liveView }) };
    const keys = Object.keys(place.scores) as Factor[];
    const view: View = {
      kind: 'area', name: place.name, summary: place.summary, climate: place.climate, bestFor: place.bestFor, watch: place.watch,
      factors: keys.map((key) => ({ key, label: FACTOR_LABEL[key] })), scores: place.scores, live: liveView,
    };
    return {
      cards: [], view,
      content: JSON.stringify({
        area: place.name, summary: place.summary, best_for: place.bestFor, watch_out: place.watch, climate: place.climate,
        scores_out_of_5: Object.fromEntries(keys.map((k) => [FACTOR_LABEL[k], place.scores[k as keyof typeof place.scores]])),
        live_on_eresi: liveView, note: 'Scores are e-resi’s general guide, not official statistics. Suggest visiting at rush hour and at night before deciding.',
      }),
    };
  }

  private async partner(q: z.infer<typeof PartnerInput>): Promise<ToolOutcome> {
    const focus = q.deal === 'rent' ? (q.kind === 'house' ? 'renting_houses' : 'renting_apartments')
      : q.kind === 'land' ? 'land' : q.kind === 'commercial' ? 'commercial' : q.deal === 'buy' ? (q.kind === 'house' ? 'buying_houses' : 'buying_apartments') : 'any';
    let a = await this.agents({ area: q.area, focus, limit: 3 });
    if (!(JSON.parse(a.content) as { agents?: unknown[] }).agents?.length) a = await this.agents({ area: q.area, limit: 3 });
    const agents = ((JSON.parse(a.content) as { agents?: unknown[] }).agents ?? []) as { ref: string; name: string; years_experience: number | null; rating: string; live_listings: number; verified_badge: boolean; areas: string[]; deals_completed?: number }[];
    const d = q.deal === 'rent' ? null : await this.developers({ area: q.area, limit: 2 });
    const devs = (d ? (JSON.parse(d.content) as { developers?: unknown[] }).developers ?? [] : []) as { ref: string; name: string; verified_by_eresi: boolean; founded: number | null; completed_projects: number | null; live_developments: { area: string | null }[] }[];
    const year = new Date().getFullYear();
    return {
      cards: [...a.cards, ...(d?.cards ?? [])],
      content: JSON.stringify({
        area: q.area ?? null,
        agents: agents.map((x) => ({
          ...x,
          why: [
            x.verified_badge ? 'Verified by e-resi' : 'Identity checked by e-resi',
            x.years_experience ? `${x.years_experience} years in property` : null,
            x.rating !== 'no reviews yet' ? x.rating : null,
            x.live_listings ? `${x.live_listings} live listing${x.live_listings === 1 ? '' : 's'}` : null,
            q.area && x.areas.some((s) => s.toLowerCase().includes(q.area!.toLowerCase())) ? `Works in ${q.area}` : null,
          ].filter(Boolean),
        })),
        developers: devs.map((x) => ({
          ...x,
          why: [
            x.verified_by_eresi ? 'Verified by e-resi' : null,
            x.founded ? `Building since ${x.founded} (${year - x.founded} years)` : null,
            x.completed_projects ? `${x.completed_projects} completed projects` : null,
            `${x.live_developments.length} live development${x.live_developments.length === 1 ? '' : 's'}${q.area ? ` incl. ${q.area}` : ''}`,
          ].filter(Boolean),
        })),
        note: 'Ranked by trust (verification, reviews), experience and fit (live listings in the area). Suggest the person meets them and checks references.',
      }),
    };
  }

  private async compare({ refs }: z.infer<typeof CompareInput>): Promise<ToolOutcome> {
    const keys: Factor[] = ['security', 'roads', 'amenities', 'environment', 'schools'];
    const items: Extract<View, { kind: 'compare' }>['items'] = [];
    const cards: Card[] = [];
    for (const ref of [...new Set(refs)]) {
      const [kind, slug] = ref.split(':');
      if (kind === 'home') {
        const p = await this.prisma.property.findFirst({
          where: { slug, ...LIVE_SALE },
          select: { slug: true, name: true, neighborhood: true, city: true, heroImageUrl: true, priceFrom: true, priceTo: true, currency: true, status: true, completionDate: true,
            has3DTour: true, hasVRTour: true, hasCinematicTour: true, features: true, unitFeatures: true,
            unitTypes: { select: { bedrooms: true } }, developer: { select: { kybStatus: true, badgeRemovedAt: true } } },
        });
        if (!p) continue;
        const beds = p.unitTypes.map((u) => u.bedrooms);
        const place = findPlace(p.neighborhood ?? '');
        items.push({
          ref, url: `${this.app}/${p.slug}`, name: p.name, image: p.heroImageUrl, area: [p.neighborhood, p.city].filter(Boolean).join(', ') || null,
          price: range(p.priceFrom, p.priceTo, p.currency), rent: false,
          bedrooms: beds.length ? (Math.min(...beds) === Math.max(...beds) ? `${Math.min(...beds)} bed` : `${Math.min(...beds)}–${Math.max(...beds)} bed`) : null,
          stage: stageOf(p.status, p.completionDate) === 'off-plan' ? `Off-plan${p.completionDate ? ` · ${p.completionDate.toISOString().slice(0, 7)}` : ''}` : 'Ready',
          tours: [p.has3DTour && '3D', p.hasVRTour && 'VR', p.hasCinematicTour && 'Film'].filter((x): x is string => !!x),
          features: new Set([...p.features, ...p.unitFeatures]).size,
          verified: p.developer ? p.developer.kybStatus === 'APPROVED' && !p.developer.badgeRemovedAt : null,
          scores: place ? Object.fromEntries(keys.map((k) => [k, place.scores[k as keyof typeof place.scores]])) : {},
        });
        cards.push(this.homeCard(p));
      } else {
        const r = await this.prisma.rentListing.findFirst({
          where: { slug, ...LIVE_RENT },
          select: { slug: true, name: true, neighborhood: true, city: true, heroImageUrl: true, priceFrom: true, priceTo: true, currency: true, features: true, furnishing: true,
            rentUnits: { select: { bedrooms: true } } },
        });
        if (!r) continue;
        const beds = r.rentUnits.map((u) => u.bedrooms);
        const place = findPlace(r.neighborhood ?? '');
        items.push({
          ref, url: `${this.app}/rent/${r.slug}`, name: r.name, image: r.heroImageUrl, area: [r.neighborhood, r.city].filter(Boolean).join(', ') || null,
          price: r.priceFrom ? `${money(r.priceFrom, r.currency)} / month` : null, rent: true,
          bedrooms: beds.length ? (Math.min(...beds) === Math.max(...beds) ? `${Math.min(...beds)} bed` : `${Math.min(...beds)}–${Math.max(...beds)} bed`) : null,
          stage: r.furnishing === 'UNFURNISHED' ? 'Unfurnished' : 'Furnished', tours: [], features: r.features.length, verified: null,
          scores: place ? Object.fromEntries(keys.map((k) => [k, place.scores[k as keyof typeof place.scores]])) : {},
        });
        cards.push({ ref, kind: 'rental', title: r.name, subtitle: [r.neighborhood, r.city].filter(Boolean).join(', '), price: r.priceFrom ? `${money(r.priceFrom, r.currency)} / month` : null, image: r.heroImageUrl, url: `${this.app}/rent/${r.slug}` });
      }
    }
    if (items.length < 2) return { content: 'Fewer than two of those listings are live, so there is nothing to compare.', cards, error: true };
    const view: View = { kind: 'compare', items, factors: keys.map((key) => ({ key, label: FACTOR_LABEL[key] })) };
    return {
      cards, view,
      content: JSON.stringify({ note: 'Area scores are e-resi’s general guide. The chat shows the comparison table; give the main trade-offs, not every number.', listings: items.map(({ image: _i, url: _u, ...x }) => x) }),
    };
  }
}
