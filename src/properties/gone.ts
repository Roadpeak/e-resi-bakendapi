/**
 * What a visitor sees when they open a link to a listing that has been taken
 * down (archived): its name, where it was, who listed it, and live homes like
 * it nearby, so an old link still leads somewhere useful instead of a 404.
 * Only public facts are returned; nothing about why it was taken down.
 */
import type { PrismaService } from '../prisma/prisma.service.js';

const LIVE_SALE = ['ACTIVE', 'OFF_PLAN'] as const;
const LIVE_RENT = ['AVAILABLE', 'PARTIALLY_AVAILABLE'] as const;

export interface GoneListing {
  kind: 'home' | 'rental';
  /** archived: taken down for good. paused: offline for now (a listing fee, or not yet live). */
  state: 'archived' | 'paused';
  slug: string; name: string; area: string | null; city: string | null; imageUrl: string | null;
  takenDownAt: string;
  /** The area's own page of homes, when e-resi has one. */
  areaHref: string | null;
  owner: { name: string; href: string } | null;
  similar: { slug: string; href: string; name: string; area: string | null; imageUrl: string | null; priceFrom: number | null; currency: string; rent: boolean }[];
}

const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/** The neighbourhood page for an area ("Upper Hill" and "Upperhill" are one place). */
async function areaPage(prisma: PrismaService, area: string | null, city: string | null, rent: boolean) {
  if (!area) return null;
  const rows = await prisma.neighborhood.findMany({ select: { slug: true, name: true, city: true }, take: 500 });
  const hit = rows.find((n) => key(n.name) === key(area) && (!city || key(n.city) === key(city))) ?? rows.find((n) => key(n.name) === key(area));
  return hit ? `/${rent ? 'rent' : 'properties'}/in/${hit.slug}` : null;
}

export async function goneListing(prisma: PrismaService, slug: string): Promise<GoneListing | null> {
  const p = await prisma.property.findUnique({
    where: { slug },
    select: {
      slug: true, name: true, neighborhood: true, city: true, heroImageUrl: true, status: true, updatedAt: true, priceFrom: true, category: true,
      developer: { select: { id: true, companyName: true } }, listedByAgent: { select: { id: true, displayName: true } },
    },
  });
  if (p) {
    if (!['ARCHIVED', 'PAUSED', 'PENDING_PAYMENT'].includes(p.status)) return null;
    const near = await prisma.property.findMany({
      where: {
        status: { in: [...LIVE_SALE] }, slug: { not: p.slug },
        OR: [...(p.neighborhood ? [{ neighborhood: { equals: p.neighborhood, mode: 'insensitive' as const } }] : []), ...(p.city ? [{ city: { equals: p.city, mode: 'insensitive' as const } }] : [])],
      },
      select: { slug: true, name: true, neighborhood: true, city: true, heroImageUrl: true, priceFrom: true, currency: true, category: true },
      take: 24,
    });
    // Same area first, then the same kind of home, then the closest price.
    const score = (x: (typeof near)[number]) => (x.neighborhood && p.neighborhood && x.neighborhood.toLowerCase() === p.neighborhood.toLowerCase() ? 4 : 0)
      + (x.category === p.category ? 2 : 0) + (p.priceFrom && x.priceFrom ? 2 - Math.min(2, Math.abs(Math.log(x.priceFrom / p.priceFrom))) : 0);
    return {
      kind: 'home', state: p.status === 'ARCHIVED' ? 'archived' : 'paused', slug: p.slug, name: p.name, area: p.neighborhood, city: p.city, imageUrl: p.heroImageUrl, takenDownAt: p.updatedAt.toISOString(), areaHref: await areaPage(prisma, p.neighborhood, p.city, false),
      owner: p.developer ? { name: p.developer.companyName, href: `/developers/${p.developer.id}` } : p.listedByAgent ? { name: p.listedByAgent.displayName, href: `/agents/${p.listedByAgent.id}` } : null,
      similar: near.sort((a, b) => score(b) - score(a)).slice(0, 6).map((x) => ({ slug: x.slug, href: `/${x.slug}`, name: x.name, area: x.neighborhood ?? x.city, imageUrl: x.heroImageUrl, priceFrom: x.priceFrom, currency: x.currency, rent: false })),
    };
  }
  const r = await prisma.rentListing.findUnique({
    where: { slug },
    select: {
      slug: true, name: true, neighborhood: true, city: true, heroImageUrl: true, status: true, updatedAt: true, priceFrom: true,
      developer: { select: { id: true, companyName: true } }, listedByAgent: { select: { id: true, displayName: true } }, managingAgent: { select: { id: true, displayName: true } },
    },
  });
  if (!r || r.status !== 'ARCHIVED') return null;
  const near = await prisma.rentListing.findMany({
    where: {
      status: { in: [...LIVE_RENT] }, slug: { not: r.slug },
      OR: [...(r.neighborhood ? [{ neighborhood: { equals: r.neighborhood, mode: 'insensitive' as const } }] : []), ...(r.city ? [{ city: { equals: r.city, mode: 'insensitive' as const } }] : [])],
    },
    select: { slug: true, name: true, neighborhood: true, city: true, heroImageUrl: true, priceFrom: true, currency: true },
    take: 24,
  });
  const score = (x: (typeof near)[number]) => (x.neighborhood && r.neighborhood && x.neighborhood.toLowerCase() === r.neighborhood.toLowerCase() ? 4 : 0)
    + (r.priceFrom && x.priceFrom ? 2 - Math.min(2, Math.abs(Math.log(x.priceFrom / r.priceFrom))) : 0);
  const agent = r.managingAgent ?? r.listedByAgent;
  return {
    kind: 'rental', state: 'archived', slug: r.slug, name: r.name, area: r.neighborhood, city: r.city, imageUrl: r.heroImageUrl, takenDownAt: r.updatedAt.toISOString(), areaHref: await areaPage(prisma, r.neighborhood, r.city, true),
    owner: agent ? { name: agent.displayName, href: `/agents/${agent.id}` } : r.developer ? { name: r.developer.companyName, href: `/developers/${r.developer.id}` } : null,
    similar: near.sort((a, b) => score(b) - score(a)).slice(0, 6).map((x) => ({ slug: x.slug, href: `/rent/${x.slug}`, name: x.name, area: x.neighborhood ?? x.city, imageUrl: x.heroImageUrl, priceFrom: x.priceFrom, currency: x.currency, rent: true })),
  };
}
