import { orderByPrice, priceRange } from './price.util.js';

const rates = new Map([['KES', 1], ['USD', 129]]);

describe('prices in more than one currency', () => {
  const rows = [
    { id: 'tower', priceFrom: 175_000, currency: 'USD' }, // 22.6M
    { id: 'small', priceFrom: 5_500_000, currency: 'KES' },
    { id: 'ask', priceFrom: null, currency: 'KES' },
    { id: 'large', priceFrom: 25_300_000, currency: 'KES' },
    { id: 'odd', priceFrom: 1, currency: 'XYZ' },
  ];

  it('orders by value, not by the number', () => {
    expect(orderByPrice(rows, 'asc', rates)).toEqual(['small', 'tower', 'large', 'ask', 'odd']);
    expect(orderByPrice(rows, 'desc', rates)).toEqual(['large', 'tower', 'small', 'ask', 'odd']);
  });

  it('converts the range into each currency', () => {
    expect(priceRange(12_900_000, 25_800_000, rates)).toEqual({ OR: [
      { currency: 'KES', priceFrom: { gte: 12_900_000, lte: 25_800_000 } },
      { currency: 'USD', priceFrom: { gte: 100_000, lte: 200_000 } },
    ] });
    expect(priceRange(undefined, 12_900_000, rates).OR).toContainEqual({ currency: 'USD', priceFrom: { lte: 100_000 } });
  });
});
