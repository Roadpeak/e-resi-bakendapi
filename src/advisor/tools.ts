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
  text: z.string().max(80).optional(), limit: Limit,
});
const DetailInput = z.object({ ref: z.string().max(200) });
const AgentInput = z.object({
  area: z.string().max(60).optional(),
  focus: z.enum(['buying_apartments', 'renting_apartments', 'buying_houses', 'renting_houses', 'commercial', 'land', 'any']).optional(),
  name: z.string().max(80).optional(), limit: Limit,
});
const DeveloperInput = z.object({ name: z.string().max(80).optional(), area: z.string().max(60).optional(), limit: Limit });
const AreaInput = z.object({ area: z.string().min(2).max(60) });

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
    description: 'Search homes to rent on e-resi. Returns name, area, monthly rent, bedrooms, furnishing, and a ref to link it.',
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
];

export const TOOL_LABEL: Record<string, string> = {
  search_homes_for_sale: 'Looking at homes for sale…',
  search_rentals: 'Looking at rentals…',
  listing_details: 'Reading the listing…',
  search_agents: 'Finding agents…',
  search_developers: 'Looking up developers…',
  area_snapshot: 'Checking area prices…',
};

export interface ToolOutcome { content: string; cards: Card[]; error?: boolean }

// ─── Running them ────────────────────────────────────────────────────────────

export class AdvisorTools {
  constructor(private readonly prisma: PrismaService, private readonly app: string) {}

  async run(name: string, input: unknown): Promise<ToolOutcome> {
    try {
      switch (name) {
        case 'search_homes_for_sale': return await this.sale(SaleInput.parse(input));
        case 'search_rentals': return await this.rent(RentInput.parse(input));
        case 'listing_details': return await this.detail(DetailInput.parse(input));
        case 'search_agents': return await this.agents(AgentInput.parse(input));
        case 'search_developers': return await this.developers(DeveloperInput.parse(input));
        case 'area_snapshot': return await this.area(AreaInput.parse(input));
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
    if (q.text) and.push({ OR: [{ name: { contains: q.text, mode: 'insensitive' } }, { description: { contains: q.text, mode: 'insensitive' } }] });
    const rows = await this.prisma.rentListing.findMany({
      where: { AND: and }, take: q.limit ?? 4, orderBy: [{ isFeatured: 'desc' }, { updatedAt: 'desc' }],
      select: {
        slug: true, name: true, neighborhood: true, city: true, heroImageUrl: true, priceFrom: true, priceTo: true, currency: true,
        furnishing: true, availableFrom: true, minLeaseTerm: true, hideExactLocation: true,
        rentUnits: { select: { label: true, bedrooms: true, pricePerMonth: true, available: true }, orderBy: { pricePerMonth: 'asc' }, take: 6 },
      },
    });
    const total = await this.prisma.rentListing.count({ where: { AND: and } });
    return {
      cards: rows.map((r) => ({
        ref: `rental:${r.slug}`, kind: 'rental' as const, title: r.name, subtitle: [r.neighborhood, r.city].filter(Boolean).join(', '),
        price: r.priceFrom ? `${money(r.priceFrom, r.currency)} / month` : null, image: r.heroImageUrl, url: `${this.app}/rent/${r.slug}`,
      })),
      content: JSON.stringify({
        total_matching: total,
        rentals: rows.map((r) => ({
          ref: `rental:${r.slug}`, name: r.name, area: r.neighborhood, city: r.city,
          rent_per_month: range(r.priceFrom, r.priceTo, r.currency), furnishing: r.furnishing.toLowerCase().replace('_', '-'),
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
        },
      });
      if (!p) return { content: 'That listing is not live on e-resi.', cards: [], error: true };
      return {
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
          how_to_act: 'On the listing page people can take the tour, send an enquiry, chat, or book a viewing.',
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
        },
      });
      if (!r) return { content: 'That rental is not available on e-resi.', cards: [], error: true };
      return {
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
    return { content: 'Use a ref from a search result, like "home:slug" or "rental:slug".', cards: [], error: true };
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
}
