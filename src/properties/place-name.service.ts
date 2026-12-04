import { Injectable, Logger } from '@nestjs/common';
import { distanceKm } from './near.util.js';

export interface PlaceName { name: string; city: string | null }
interface Feature { geometry: { coordinates: [number, number] }; properties: { name?: string; osm_value?: string; city?: string; county?: string } }

/** About 500 m: close enough for a neighbourhood, and nobody's exact spot leaves the server. */
const STEP = 0.005;
const KEEP_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_KEPT = 5000;
/** The map data often has a ward where the city should be. */
const CITIES = new Set(['Nairobi', 'Mombasa', 'Kisumu', 'Nakuru', 'Eldoret']);

/**
 * The name people use for where a point is, such as Kilimani or Ngong, from
 * open map data. In a city that is the nearest suburb; around a town it is the
 * town, whose own parts few people know.
 */
export function pickPlace(lat: number, lng: number, features: Feature[]): PlaceName | null {
  const near = features
    .filter((f) => f.properties.name?.trim())
    .map((f) => ({ name: f.properties.name!.trim(), kind: f.properties.osm_value, city: f.properties.city ?? null, km: distanceKm(lat, lng, f.geometry.coordinates[1], f.geometry.coordinates[0]) }))
    .sort((a, b) => a.km - b.km);
  const nearest = (kind: string, within: number) => near.find((p) => p.kind === kind && p.km <= within);
  const place = nearest('city', 0.7) ?? nearest('town', 2.5) ?? nearest('suburb', 4) ?? nearest('town', 8) ?? nearest('city', 8);
  return place ? { name: place.name, city: place.city && place.city !== place.name && CITIES.has(place.city) ? place.city : null } : null;
}

@Injectable()
export class PlaceNameService {
  private readonly logger = new Logger(PlaceNameService.name);
  private readonly kept = new Map<string, { at: number; place: Promise<PlaceName | null> }>();

  at(latitude: number, longitude: number): Promise<PlaceName | null> {
    const lat = Math.round(latitude / STEP) * STEP;
    const lng = Math.round(longitude / STEP) * STEP;
    const key = `${lat.toFixed(3)},${lng.toFixed(3)}`;
    const hit = this.kept.get(key);
    if (hit && Date.now() - hit.at < KEEP_MS) return hit.place;
    if (this.kept.size >= MAX_KEPT) this.kept.delete(this.kept.keys().next().value as string);
    const place = this.ask(lat, lng).catch((err: Error) => {
      // Not remembered, so the next visitor there tries again.
      this.kept.delete(key);
      this.logger.warn(`Place name lookup failed: ${err.message}`);
      return null;
    });
    this.kept.set(key, { at: Date.now(), place });
    return place;
  }

  private async ask(lat: number, lng: number): Promise<PlaceName | null> {
    const q = new URLSearchParams({ lat: lat.toFixed(3), lon: lng.toFixed(3), lang: 'en', radius: '8', limit: '12' });
    for (const kind of ['suburb', 'town', 'city']) q.append('osm_tag', `place:${kind}`);
    const res = await fetch(`https://photon.komoot.io/reverse?${q}`, { headers: { 'User-Agent': 'e-resi/1.0' }, signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw new Error(`photon returned ${res.status}`);
    return pickPlace(lat, lng, ((await res.json()) as { features?: Feature[] }).features ?? []);
  }
}
