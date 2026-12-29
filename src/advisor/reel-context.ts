/**
 * Everything the advisor needs to answer questions about one reel: every word
 * on it (title, caption, hashtags, place), what the video shows, who posted
 * it (their profile, reviews and other listings), the listing it is linked
 * to, and listings and neighbourhoods the reel mentions by name even when
 * nothing is linked ("Cheval Riverside" in a caption finds Cheval Riverside).
 *
 * Only public information, like the other advisor tools.
 */
import type { PrismaService } from '../prisma/prisma.service.js';
import { PLACES } from './places.js';
import type { Card } from './tools.js';
import { money } from './tools.js';

const LIVE_SALE = { status: { in: ['ACTIVE' as const, 'OFF_PLAN' as const] } };
const LIVE_RENT = { status: { in: ['AVAILABLE' as const, 'PARTIALLY_AVAILABLE' as const] } };

/** Words that describe a kind of building rather than name one. */
const GENERIC = new Set([
  'the', 'apartments', 'apartment', 'residence', 'residences', 'residency', 'homes', 'home', 'villas', 'villa', 'suites', 'suite', 'towers', 'tower',
  'heights', 'court', 'gardens', 'estate', 'park', 'phase', 'block', 'house', 'houses', 'flats', 'studio', 'studios', 'by', 'at', 'in', 'of', 'and', 'for',
  'sale', 'rent', 'to', 'let', 'bed', 'bedroom', 'bedrooms', 'one', 'two', 'three', 'four', 'luxury', 'new', 'nairobi',
]);
export const words = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9#]+/g, ' ').replace(/#/g, ' ').trim();
const core = (name: string) => words(name).split(' ').filter((w) => w && !GENERIC.has(w) && !/^\d+$/.test(w));

/** Does `text` name this listing? Its distinctive words, in order, as a phrase. */
export function names(text: string, name: string) {
  const c = core(name);
  if (!c.length || c.join('').length < 4) return false;
  // "Riverside Gardens" is not named by a reel that only says "Riverside": one word that is also a place isn't enough.
  if (c.length === 1 && PLACE_WORDS.has(c[0])) return false;
  const t = ` ${words(text)} `;
  return t.includes(` ${c.join(' ')} `) || (c.length > 1 && t.includes(` ${c.join('')} `));
}
const PLACE_WORDS = new Set(PLACES.flatMap((p) => words(p.name).split(' ')));

const short = (s: string | null | undefined, max: number) => (s ? (s.length > max ? `${s.slice(0, max).trim()}…` : s) : null);

export async function reelContext(prisma: PrismaService, app: string, id: string): Promise<{ content: string; cards: Card[] } | null> {
  const r = await prisma.reel.findFirst({
    where: { id, status: 'PUBLISHED' },
    select: {
      id: true, title: true, caption: true, hashtags: true, aiSummary: true, tags: true, moments: true, city: true, neighborhood: true, deal: true,
      durationSec: true, likeCount: true, commentCount: true, viewCount: true, createdAt: true, propertyId: true, rentListingId: true, agentId: true, developerId: true,
      property: { select: { slug: true, name: true, neighborhood: true, priceFrom: true, currency: true, status: true, heroImageUrl: true } },
      rentListing: { select: { slug: true, name: true, neighborhood: true, priceFrom: true, currency: true, status: true, heroImageUrl: true } },
      owner: { select: { firstName: true, role: true } },
      comments: { where: { parentId: null }, select: { body: true }, orderBy: { createdAt: 'desc' }, take: 6 },
    },
  });
  if (!r) return null;
  const cards: Card[] = [];
  const text = [r.title, r.caption, r.hashtags.join(' '), r.neighborhood, r.city].filter(Boolean).join(' · ');

  // ── Who posted it ──
  let creator: Record<string, unknown> | null = null;
  if (r.agentId) {
    const a = await prisma.agentProfile.findUnique({
      where: { id: r.agentId },
      select: {
        id: true, displayName: true, kind: true, bio: true, photoUrl: true, logoUrl: true, yearsExperience: true, serviceAreas: true, specialties: true,
        ratingAverage: true, ratingCount: true, dealsCompleted: true, kybStatus: true, badgeRemovedAt: true,
        reviews: { where: { comment: { not: null } }, select: { rating: true, comment: true }, orderBy: { createdAt: 'desc' }, take: 4 },
        ownedListings: { where: LIVE_SALE, select: { slug: true, name: true, neighborhood: true, priceFrom: true, currency: true }, take: 6, orderBy: { updatedAt: 'desc' } },
        listedRentListings: { where: LIVE_RENT, select: { slug: true, name: true, neighborhood: true, priceFrom: true, currency: true }, take: 6, orderBy: { updatedAt: 'desc' } },
        _count: { select: { ownedListings: { where: LIVE_SALE }, listedRentListings: { where: LIVE_RENT }, reels: { where: { status: 'PUBLISHED' } } } },
      },
    });
    if (a) {
      cards.push({ ref: `agent:${a.id}`, kind: 'agent', title: a.displayName, subtitle: a.serviceAreas.slice(0, 3).join(', ') || null, price: null, image: a.photoUrl ?? a.logoUrl, url: `${app}/agents/${a.id}`, verified: a.kybStatus === 'APPROVED' && !a.badgeRemovedAt });
      creator = {
        ref: `agent:${a.id}`, type: a.kind === 'COMPANY' ? 'agency' : 'agent', name: a.displayName,
        verified_by_eresi: a.kybStatus === 'APPROVED' && !a.badgeRemovedAt, about: short(a.bio, 400), years_experience: a.yearsExperience,
        areas: a.serviceAreas.slice(0, 8), specialties: a.specialties.map((s) => s.toLowerCase().replace(/_/g, ' ')),
        rating: a.ratingCount ? `${a.ratingAverage.toFixed(1)} out of 5 from ${a.ratingCount} review${a.ratingCount === 1 ? '' : 's'}` : 'no reviews yet',
        recent_reviews: a.reviews.map((v) => ({ stars: v.rating, said: short(v.comment, 200) })),
        deals_completed: a.dealsCompleted || undefined,
        live_listings: { for_sale: a._count.ownedListings, to_rent: a._count.listedRentListings, reels: a._count.reels },
        other_listings: [
          ...a.ownedListings.map((p) => ({ ref: `home:${p.slug}`, name: p.name, area: p.neighborhood, price: money(p.priceFrom, p.currency) && `from ${money(p.priceFrom, p.currency)}` })),
          ...a.listedRentListings.map((x) => ({ ref: `rental:${x.slug}`, name: x.name, area: x.neighborhood, price: money(x.priceFrom, x.currency) && `${money(x.priceFrom, x.currency)} a month` })),
        ].filter((l) => l.ref !== (r.property ? `home:${r.property.slug}` : r.rentListing ? `rental:${r.rentListing.slug}` : '')).slice(0, 8),
        profile: `${app}/agents/${a.id}`,
      };
    }
  } else if (r.developerId) {
    const d = await prisma.developerProfile.findUnique({
      where: { id: r.developerId },
      select: {
        id: true, companyName: true, description: true, logoUrl: true, establishedYear: true, completedProjects: true, kybStatus: true, badgeRemovedAt: true,
        properties: { where: LIVE_SALE, select: { slug: true, name: true, neighborhood: true, priceFrom: true, currency: true, status: true }, take: 8, orderBy: { updatedAt: 'desc' } },
        _count: { select: { properties: { where: LIVE_SALE }, reels: { where: { status: 'PUBLISHED' } } } },
      },
    });
    if (d) {
      cards.push({ ref: `developer:${d.id}`, kind: 'developer', title: d.companyName, subtitle: `${d._count.properties} live development${d._count.properties === 1 ? '' : 's'}`, price: null, image: d.logoUrl, url: `${app}/developers/${d.id}`, verified: d.kybStatus === 'APPROVED' && !d.badgeRemovedAt });
      creator = {
        ref: `developer:${d.id}`, type: 'developer', name: d.companyName, verified_by_eresi: d.kybStatus === 'APPROVED' && !d.badgeRemovedAt,
        about: short(d.description, 400), founded: d.establishedYear, completed_projects: d.completedProjects || null,
        live_developments: d._count.properties, reels: d._count.reels,
        other_developments: d.properties.filter((p) => p.slug !== r.property?.slug).slice(0, 8)
          .map((p) => ({ ref: `home:${p.slug}`, name: p.name, area: p.neighborhood, stage: p.status === 'OFF_PLAN' ? 'off-plan' : undefined, price: money(p.priceFrom, p.currency) && `from ${money(p.priceFrom, p.currency)}` })),
        page: `${app}/developers/${d.id}`,
        reviews: 'Developers have no reviews on e-resi. Point to completed projects and verification instead.',
      };
    }
  } else if (r.owner?.role === 'LANDLORD') {
    creator = { type: 'landlord', name: `${r.owner.firstName} (a landlord letting their own home, no agent)` };
  }

  // ── The listing it links to ──
  const linked = r.property
    ? { ref: `home:${r.property.slug}`, name: r.property.name, area: r.property.neighborhood, price: money(r.property.priceFrom, r.property.currency) && `from ${money(r.property.priceFrom, r.property.currency)}`, live: ['ACTIVE', 'OFF_PLAN'].includes(r.property.status) }
    : r.rentListing
      ? { ref: `rental:${r.rentListing.slug}`, name: r.rentListing.name, area: r.rentListing.neighborhood, price: money(r.rentListing.priceFrom, r.rentListing.currency) && `${money(r.rentListing.priceFrom, r.rentListing.currency)} a month`, live: ['AVAILABLE', 'PARTIALLY_AVAILABLE'].includes(r.rentListing.status) }
      : null;

  // ── Listings the reel names, linked or not ──
  const mentioned: { ref: string; name: string; area: string | null; price: string | null; kind: 'for sale' | 'to rent' }[] = [];
  if (text.trim()) {
    const [sales, rents] = await Promise.all([
      prisma.property.findMany({ where: LIVE_SALE, select: { slug: true, name: true, neighborhood: true, priceFrom: true, currency: true, heroImageUrl: true }, take: 2000 }),
      prisma.rentListing.findMany({ where: LIVE_RENT, select: { slug: true, name: true, neighborhood: true, priceFrom: true, currency: true, heroImageUrl: true }, take: 2000 }),
    ]);
    for (const p of sales) if (names(text, p.name) && `home:${p.slug}` !== linked?.ref) {
      mentioned.push({ ref: `home:${p.slug}`, name: p.name, area: p.neighborhood, price: money(p.priceFrom, p.currency) && `from ${money(p.priceFrom, p.currency)}`, kind: 'for sale' });
      cards.push({ ref: `home:${p.slug}`, kind: 'home', title: p.name, subtitle: p.neighborhood, price: money(p.priceFrom, p.currency), image: p.heroImageUrl, url: `${app}/${p.slug}` });
    }
    for (const x of rents) if (names(text, x.name) && `rental:${x.slug}` !== linked?.ref) {
      mentioned.push({ ref: `rental:${x.slug}`, name: x.name, area: x.neighborhood, price: money(x.priceFrom, x.currency) && `${money(x.priceFrom, x.currency)} a month`, kind: 'to rent' });
      cards.push({ ref: `rental:${x.slug}`, kind: 'rental', title: x.name, subtitle: x.neighborhood, price: money(x.priceFrom, x.currency), image: x.heroImageUrl, url: `${app}/rent/${x.slug}` });
    }
  }
  const areas = [...new Set([
    ...(r.neighborhood ? [r.neighborhood] : []),
    ...PLACES.filter((pl) => ` ${words(text)} `.includes(` ${words(pl.name)} `)).map((pl) => pl.name),
  ])].slice(0, 3);

  const moments = (r.moments as { tag: string; sec: number }[] | null) ?? [];
  return {
    cards: cards.slice(0, 6),
    content: JSON.stringify({
      rule: 'The visitor is watching this reel. Keep every answer tied to it: the home it shows, the place, the person who posted it and what the video shows. You may go wider (the area, similar homes, prices nearby, buying or renting there) only as it relates to this reel, and say how it connects.',
      reel: {
        title: r.title, caption: r.caption, hashtags: r.hashtags.map((h) => `#${h}`), place: [r.neighborhood, r.city].filter(Boolean).join(', ') || null,
        deal: r.deal === 'SALE' ? 'for sale' : r.deal === 'RENT' ? 'to rent' : 'not stated',
        what_the_video_shows: r.aiSummary ?? (r.tags.length ? `Features seen: ${r.tags.join(', ')}` : 'not analysed yet'),
        features_seen: r.tags, moments: moments.map((m) => `${m.tag} at ${Math.floor(m.sec / 60)}:${String(Math.floor(m.sec % 60)).padStart(2, '0')}`),
        length_seconds: r.durationSec ? Math.round(r.durationSec) : null,
        posted: r.createdAt.toISOString().slice(0, 10), views: r.viewCount, likes: r.likeCount, comments: r.commentCount,
        what_people_asked: r.comments.map((c) => short(c.body, 140)),
      },
      linked_listing: linked ? { ...linked, next: `Call listing_details with ref "${linked.ref}" for prices, unit types, availability, completion and the tour.` } : 'none: the poster did not link a listing',
      mentioned_listings: mentioned.length ? { items: mentioned.slice(0, 4), next: 'These are named in the reel’s words. Use listing_details on the one they ask about.' } : undefined,
      areas: areas.length ? { names: areas, next: 'Use neighbourhood_profile or area_snapshot for what it is like to live there and prices nearby.' } : undefined,
      posted_by: creator ?? 'unknown',
      how_to_act: 'Suggest one clear next step tied to this reel: open the linked listing, book a viewing or take the tour there, message the poster from their profile, or see their other listings.',
    }),
  };
}
