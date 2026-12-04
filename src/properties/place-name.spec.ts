import { pickPlace } from './place-name.service.js';

const f = (name: string, osm_value: string, lat: number, lng: number, city?: string) => ({ geometry: { coordinates: [lng, lat] as [number, number] }, properties: { name, osm_value, city } });

describe('the name of a place', () => {
  const westlands = f('Westlands', 'suburb', -1.2648, 36.8018, 'Nairobi');
  const nairobi = f('Nairobi', 'city', -1.2864, 36.8172);
  it('is the nearest suburb in a city', () => expect(pickPlace(-1.268, 36.806, [nairobi, westlands])).toEqual({ name: 'Westlands', city: 'Nairobi' }));
  it('is the city itself in its centre', () => expect(pickPlace(-1.286, 36.817, [westlands, nairobi])).toEqual({ name: 'Nairobi', city: null }));
  it('is the town rather than a part of it few people know', () => expect(pickPlace(-1.352, 36.656, [f('Shade zone', 'suburb', -1.354, 36.663, 'Ngong ward'), f('Ngong', 'town', -1.3612, 36.6566, 'Ngong ward')])).toEqual({ name: 'Ngong', city: null }));
  it('is nothing far from anywhere', () => expect(pickPlace(0, 0, [westlands])).toBeNull());
});
