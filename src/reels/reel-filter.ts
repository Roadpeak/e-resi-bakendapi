import type { ShillingRates } from '../properties/price.util.js';

/** What narrowing down needs to know about a reel and the listing it shows. */
export interface FilterableReel {
  id: string;
  deal: string | null;
  city: string | null;
  neighborhood: string | null;
  property: { neighborhood: string | null; city: string | null; priceFrom: number | null; currency: string } | null;
  rentListing: { neighborhood: string | null; city: string | null; priceFrom: number | null; currency: string } | null;
}

export interface ReelFilter { areas?: string[]; minPrice?: number; maxPrice?: number }

/** "Upper Hill", "upperhill" and "Upper-Hill" are one place. */
const key = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/** The neighbourhood, or the town where none was given. The listing's own spelling wins. */
export function areaOf(r: FilterableReel): string | null {
  const l = r.property ?? r.rentListing;
  return [l?.neighborhood, r.neighborhood, l?.city, r.city].map((s) => s?.trim()).find(Boolean) ?? null;
}

/** The listing's price in shillings; null when there is none to compare. */
export function priceOf(r: FilterableReel, rates: ShillingRates): number | null {
  const l = r.property ?? r.rentListing;
  const rate = l && rates.get(l.currency);
  return l?.priceFrom && rate ? l.priceFrom * rate : null;
}

export function matches(r: FilterableReel, f: ReelFilter, rates: ShillingRates): boolean {
  if (f.areas?.length) {
    const area = areaOf(r);
    if (!area || !f.areas.some((a) => key(a) === key(area))) return false;
  }
  if (f.minPrice !== undefined || f.maxPrice !== undefined) {
    const price = priceOf(r, rates);
    if (price === null || price < (f.minPrice ?? 0) || price > (f.maxPrice ?? Infinity)) return false;
  }
  return true;
}

/** Every area with reels in it, the fullest first. */
export function areasIn(rows: FilterableReel[]): { name: string; count: number }[] {
  const found = new Map<string, { name: string; listed: boolean; count: number }>();
  for (const r of rows) {
    const name = areaOf(r);
    if (!name) continue;
    const listed = !!(r.property ?? r.rentListing)?.neighborhood;
    const hit = found.get(key(name));
    if (!hit) found.set(key(name), { name, listed, count: 1 });
    else { hit.count += 1; if (listed && !hit.listed) { hit.name = name; hit.listed = true; } }
  }
  return [...found.values()].map(({ name, count }) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}
