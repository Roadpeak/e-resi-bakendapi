/**
 * Nearest-first ordering for the public property list.
 *
 * Two kinds of position come in. An exact one, from the visitor's device,
 * orders by real distance. A rough one, from their internet address, is only
 * good to a city (Kenyan networks often report Nairobi), so it only groups
 * listings into wide rings and leaves the usual order inside each.
 */
export interface NearPoint { lat: number; lng: number; exact: boolean }

interface Placed { id: string; latitude: number | null; longitude: number | null; neighborhood: string | null; isFeatured: boolean }

/** Beyond this the visitor is not near anything we list (abroad, say), so "near you" means nothing. */
const REACH_KM = 100;
/** Ring width for a rough position. */
const RING_KM = 40;
/** Featured is a paid place at the top, kept for visitors who are actually close. */
const FEATURED_KM = 10;
/** Close enough to a listing to say the visitor is in its area. */
const SAME_AREA_KM = 1.5;

export function distanceKm(aLat: number, aLng: number, bLat: number, bLng: number) {
  const rad = Math.PI / 180;
  const h = Math.sin(((bLat - aLat) * rad) / 2) ** 2
    + Math.cos(aLat * rad) * Math.cos(bLat * rad) * Math.sin(((bLng - aLng) * rad) / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function parseNear(near: string | undefined, approx: string | undefined): NearPoint | null {
  if (!near) return null;
  const [lat, lng] = near.split(',').map(Number);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng, exact: approx !== 'true' };
}

/**
 * The same rows, nearest first, each with its distance. `rows` arrive in the
 * list's normal order, which breaks ties. Null when nothing is within reach.
 */
export function orderByDistance<T extends Placed>(rows: T[], at: NearPoint) {
  const placed = rows.map((row, i) => {
    // 0,0 is how an unset pin is stored by some older listings.
    const has = row.latitude != null && row.longitude != null && (row.latitude !== 0 || row.longitude !== 0);
    const km = has ? distanceKm(at.lat, at.lng, row.latitude as number, row.longitude as number) : Infinity;
    return { row, i, km };
  });
  const closest = placed.reduce<(typeof placed)[number] | null>((m, p) => (!m || p.km < m.km ? p : m), null);
  if (!closest || closest.km > REACH_KM) return null;

  const rank = (p: (typeof placed)[number]) => {
    if (!at.exact) return Number.isFinite(p.km) ? Math.floor(p.km / RING_KM) : Infinity;
    return p.row.isFeatured && p.km <= FEATURED_KM ? -1 : p.km;
  };
  const compare = (a: number, b: number) => (a === b ? 0 : a < b ? -1 : 1);
  placed.sort((a, b) => compare(rank(a), rank(b)) || a.i - b.i);
  return {
    order: placed.map((p) => ({ id: p.row.id, km: Number.isFinite(p.km) ? p.km : null, ring: rank(p) })),
    area: at.exact && closest.km <= SAME_AREA_KM ? closest.row.neighborhood : null,
  };
}
