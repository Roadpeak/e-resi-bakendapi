import { areasIn, matches, priceOf, type FilterableReel } from './reel-filter';

const rates = new Map([['KES', 1], ['USD', 130]]);
const listing = (neighborhood: string | null, priceFrom: number | null, currency = 'KES') => ({ neighborhood, city: 'Nairobi', priceFrom, currency });
const reel = (id: string, p: Partial<FilterableReel>): FilterableReel =>
  ({ id, deal: null, city: null, neighborhood: null, property: null, rentListing: null, ...p });

const upper = reel('a', { deal: 'SALE', neighborhood: 'Upperhill', property: listing('Upper Hill', 100_000, 'USD') });
const typed = reel('b', { neighborhood: 'upperhill' });
const rent = reel('c', { deal: 'RENT', rentListing: listing('Kilimani', 85_000) });

describe('reel filters', () => {
  it('treats spellings of one place as one, and shows the listing\'s', () => {
    expect(areasIn([typed, upper, rent])).toEqual([{ name: 'Upper Hill', count: 2 }, { name: 'Kilimani', count: 1 }]);
    expect(matches(typed, { areas: ['Upper Hill'] }, rates)).toBe(true);
    expect(matches(rent, { areas: ['Upper Hill', 'Westlands'] }, rates)).toBe(false);
  });

  it('compares dollar prices in shillings', () => {
    expect(priceOf(upper, rates)).toBe(13_000_000);
    expect(matches(upper, { minPrice: 10_000_000, maxPrice: 15_000_000 }, rates)).toBe(true);
    expect(matches(upper, { maxPrice: 12_000_000 }, rates)).toBe(false);
  });

  it('leaves out reels without a price only when a price is asked for', () => {
    expect(matches(typed, { minPrice: 1 }, rates)).toBe(false);
    expect(matches(typed, {}, rates)).toBe(true);
    expect(matches(reel('d', { property: listing('Karen', 5, 'XYZ') }), { minPrice: 1 }, rates)).toBe(false);
  });
});
