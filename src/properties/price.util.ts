import type { Prisma } from '@prisma/client';

/**
 * Comparing prices in different currencies.
 *
 * Buyers filter in shillings, but some developments are sold in dollars. Each
 * listing is compared at the day's rate; what it shows and stores never changes.
 * A currency we have no rate for cannot be compared, so it drops out of price
 * ranges and goes last in price order.
 */
export type ShillingRates = ReadonlyMap<string, number>;

/** Filters each currency against the range converted into it. */
export function priceRange(min: number | undefined, max: number | undefined, rates: ShillingRates): Prisma.PropertyWhereInput {
  return {
    OR: [...rates].map(([currency, rate]) => ({
      currency,
      priceFrom: { ...(min !== undefined && { gte: min / rate }), ...(max !== undefined && { lte: max / rate }) },
    })),
  };
}

/** Ids by price in shillings. Listings without a price, or a rate, go last either way. */
export function orderByPrice(
  rows: { id: string; priceFrom: number | null; currency: string }[], direction: 'asc' | 'desc', rates: ShillingRates,
): string[] {
  const priced = rows.map((r, i) => ({ id: r.id, i, kes: r.priceFrom ? r.priceFrom * (rates.get(r.currency) ?? NaN) : NaN }));
  return priced
    .sort((a, b) => {
      if (Number.isNaN(a.kes) || Number.isNaN(b.kes)) return Number(Number.isNaN(a.kes)) - Number(Number.isNaN(b.kes)) || a.i - b.i;
      return (direction === 'asc' ? a.kes - b.kes : b.kes - a.kes) || a.i - b.i;
    })
    .map((r) => r.id);
}
