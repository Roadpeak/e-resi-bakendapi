import { distanceKm, orderByDistance, parseNear } from './near.util.js';

const row = (id: string, latitude: number | null, longitude: number | null, isFeatured = false) =>
  ({ id, latitude, longitude, neighborhood: id, isFeatured });
// In the list's normal order: newest first.
const rows = [
  row('Upper Hill', -1.2928, 36.8076), row('Unpinned', null, null), row('Zero', 0, 0),
  row('Westlands', -1.2663, 36.8057), row('Kilimani', -1.2942, 36.7818), row('Mombasa', -4.0435, 39.6682),
];
const ids = (r: ReturnType<typeof orderByDistance>) => r?.order.map((o) => o.id);

describe('nearest-first ordering', () => {
  it('orders by real distance, with unpinned listings last', () => {
    const r = orderByDistance(rows, { lat: -1.2935, lng: 36.7830, exact: true });
    expect(ids(r)).toEqual(['Kilimani', 'Upper Hill', 'Westlands', 'Mombasa', 'Unpinned', 'Zero']);
    expect(r?.area).toBe('Kilimani');
    expect(r?.order[0].km).toBeLessThan(0.3);
    expect(r?.order.at(-1)?.km).toBeNull();
  });

  it('puts Mombasa first for someone in Mombasa', () => {
    expect(ids(orderByDistance(rows, { lat: -4.05, lng: 39.67, exact: true }))?.[0]).toBe('Mombasa');
  });

  it('keeps the normal order within a city for a rough position', () => {
    const r = orderByDistance(rows, { lat: -1.2833, lng: 36.8167, exact: false });
    expect(ids(r)).toEqual(['Upper Hill', 'Westlands', 'Kilimani', 'Mombasa', 'Unpinned', 'Zero']);
    expect(r?.area).toBeNull();
  });

  it('does nothing for a visitor abroad', () => {
    expect(orderByDistance(rows, { lat: 51.5, lng: -0.12, exact: true })).toBeNull();
    expect(orderByDistance([], { lat: -1.28, lng: 36.8, exact: true })).toBeNull();
  });

  it('holds a featured listing at the top only for visitors close to it', () => {
    const f = [...rows, row('Paid', -1.2556, 36.8021, true)];
    expect(ids(orderByDistance(f, { lat: -1.2935, lng: 36.7830, exact: true }))?.[0]).toBe('Paid');
    expect(ids(orderByDistance(f, { lat: -4.05, lng: 39.67, exact: true }))?.[0]).toBe('Mombasa');
  });

  it('reads the query and refuses nonsense', () => {
    expect(parseNear('-1.28,36.8', undefined)).toEqual({ lat: -1.28, lng: 36.8, exact: true });
    expect(parseNear('-1.28,36.8', 'true')?.exact).toBe(false);
    for (const bad of [undefined, '', 'a,b', '91,0', '1', '0,181']) expect(parseNear(bad, undefined)).toBeNull();
    expect(distanceKm(-1.2833, 36.8167, -4.0435, 39.6682)).toBeCloseTo(440, -1);
  });
});
