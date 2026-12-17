/**
 * What the advisor knows about places to live: a general profile of each
 * neighbourhood (scored 1–5 on what people weigh when choosing where to live)
 * and the places people commonly work, so it can estimate a commute.
 *
 * The scores are e-resi's general guide from what is widely known about each
 * area, not official statistics. Live prices never come from here: they come
 * from listings on e-resi. Keep that split when editing.
 */

export const FACTORS = ['commute', 'budget', 'security', 'roads', 'amenities', 'schools', 'community', 'environment', 'lifestyle', 'quality'] as const;
export type Factor = (typeof FACTORS)[number];
export const FACTOR_LABEL: Record<Factor, string> = {
  commute: 'Commute', budget: 'Budget fit', security: 'Security', roads: 'Roads and lighting', amenities: 'Amenities',
  schools: 'Schools', community: 'Community', environment: 'Green and quiet', lifestyle: 'Social life', quality: 'House quality',
};

type Scores = Record<Exclude<Factor, 'commute' | 'budget'>, number>;
export interface Place {
  name: string;
  aliases?: string[];
  lat: number;
  lng: number;
  region: 'nairobi' | 'coast' | 'west' | 'rift';
  scores: Scores;
  climate: string;
  summary: string;
  bestFor: string;
  watch: string;
  /**
   * Rough typical range for a 2-bedroom home: monthly rent and price to buy,
   * in KES. Used only to judge whether a budget is realistic for an area when
   * e-resi has no live listing there; never shown or quoted as a price.
   */
  band: { rent: [number, number]; buy: [number, number] };
}

const s = (security: number, roads: number, amenities: number, schools: number, community: number, environment: number, lifestyle: number, quality: number): Scores =>
  ({ security, roads, amenities, schools, community, environment, lifestyle, quality });

const NAIROBI_CLIMATE = 'Mild all year (about 12–27°C), two rainy seasons (March–May, October–December).';
const HIGHER = 'Cooler and greener than central Nairobi, with chilly mornings in June and July.';
const PLAINS = 'Warmer, drier and dustier than Nairobi on the Athi plains; windy in the dry months.';
const COAST = 'Hot and humid all year (about 23–32°C), long rains April to June.';

export const PLACES: Place[] = [
  { name: 'Westlands', band: { rent: [90000, 180000], buy: [12000000, 25000000] }, lat: -1.2649, lng: 36.8028, region: 'nairobi', scores: s(4, 4, 5, 3, 3, 2, 5, 4), climate: NAIROBI_CLIMATE,
    summary: 'Nairobi’s second business hub: offices, malls such as Sarit and Westgate, restaurants and nightlife, with many new apartment towers.',
    bestFor: 'Young professionals, people working in Westlands or Parklands, short-let investors.', watch: 'Traffic at peak hours and noise near the nightlife strips.' },
  { name: 'Kilimani', band: { rent: [70000, 150000], buy: [9000000, 20000000] }, lat: -1.2900, lng: 36.7840, region: 'nairobi', scores: s(4, 3, 5, 3, 3, 2, 5, 3), climate: NAIROBI_CLIMATE,
    summary: 'Central and lively, packed with apartments near Yaya Centre and Prestige Plaza; very popular to rent.',
    bestFor: 'Professionals who want to be central, and buy-to-let investors.', watch: 'Dense building, traffic and some flooding on low roads in the rains.' },
  { name: 'Kileleshwa', band: { rent: [80000, 150000], buy: [11000000, 22000000] }, lat: -1.2790, lng: 36.7860, region: 'nairobi', scores: s(4, 4, 4, 4, 4, 3, 3, 4), climate: NAIROBI_CLIMATE,
    summary: 'A calmer residential neighbour to Kilimani, with mid-rise apartments and leafy streets.',
    bestFor: 'Couples and young families who still want to be central.', watch: 'Prices have risen with new towers; parking can be tight.' },
  { name: 'Lavington', band: { rent: [100000, 200000], buy: [14000000, 30000000] }, lat: -1.2780, lng: 36.7690, region: 'nairobi', scores: s(5, 4, 4, 5, 4, 4, 3, 5), climate: NAIROBI_CLIMATE,
    summary: 'Leafy and upmarket, with townhouses, boutique apartments and well-known schools nearby.',
    bestFor: 'Families and buyers who want quiet streets close to the city.', watch: 'Higher prices; James Gichuru Road gets busy at peak times.' },
  { name: 'Riverside', band: { rent: [130000, 250000], buy: [16000000, 35000000] }, lat: -1.2700, lng: 36.8070, region: 'nairobi', scores: s(5, 4, 4, 3, 3, 4, 4, 5), climate: NAIROBI_CLIMATE,
    summary: 'Small and upscale, between Westlands and the CBD, near embassies and offices on Riverside Drive.',
    bestFor: 'Executives and diplomats working in Westlands, the CBD or Upper Hill.', watch: 'Limited supply and premium prices.' },
  { name: 'Upper Hill', band: { rent: [90000, 170000], buy: [12000000, 25000000] }, lat: -1.2990, lng: 36.8150, region: 'nairobi', scores: s(4, 4, 4, 3, 2, 2, 3, 4), climate: NAIROBI_CLIMATE,
    summary: 'Business district with banks, offices and major hospitals, and a growing number of apartment towers.',
    bestFor: 'People working in Upper Hill, the CBD or the hospitals.', watch: 'Quiet in the evenings and weekends; heavy weekday traffic.' },
  { name: 'Parklands', band: { rent: [60000, 120000], buy: [9000000, 18000000] }, lat: -1.2600, lng: 36.8150, region: 'nairobi', scores: s(4, 3, 4, 4, 4, 3, 3, 3), climate: NAIROBI_CLIMATE,
    summary: 'Established area next to Westlands, close to the Aga Khan hospital and schools, with many apartments.',
    bestFor: 'Families and professionals who want an established community near Westlands.', watch: 'Older buildings in places, and congestion around schools.' },
  { name: 'Hurlingham', band: { rent: [60000, 120000], buy: [9000000, 17000000] }, lat: -1.2960, lng: 36.7960, region: 'nairobi', scores: s(4, 3, 4, 3, 3, 3, 3, 3), climate: NAIROBI_CLIMATE,
    summary: 'Small, central pocket between Kilimani and Upper Hill, with apartments and hospitals close by.',
    bestFor: 'People who work in Upper Hill, Kilimani or the CBD.', watch: 'Busy roads around Argwings Kodhek.' },
  { name: 'Karen', band: { rent: [120000, 300000], buy: [20000000, 80000000] }, lat: -1.3190, lng: 36.7090, region: 'nairobi', scores: s(5, 3, 4, 5, 4, 5, 3, 5), climate: HIGHER,
    summary: 'Low-density and green, with large plots and houses, international schools and a village feel.',
    bestFor: 'Families wanting space and quiet; people working in Karen or Langata.', watch: 'Long commute to Westlands and the CBD; you will need a car.' },
  { name: 'Langata', band: { rent: [50000, 120000], buy: [10000000, 25000000] }, lat: -1.3540, lng: 36.7550, region: 'nairobi', scores: s(4, 3, 3, 4, 4, 4, 2, 4), climate: HIGHER,
    summary: 'Residential and green, near the National Park and Wilson Airport, with gated estates and houses.',
    bestFor: 'Families who want houses with gardens at lower prices than Karen.', watch: 'Langata Road traffic at peak times.' },
  { name: 'Runda', band: { rent: [250000, 500000], buy: [50000000, 150000000] }, lat: -1.2180, lng: 36.8100, region: 'nairobi', scores: s(5, 4, 3, 5, 4, 5, 2, 5), climate: HIGHER,
    summary: 'Exclusive gated estate of large homes near Gigiri and the UN complex.',
    bestFor: 'Diplomats, UN staff and families wanting high security and space.', watch: 'Premium prices and few shops within walking distance.' },
  { name: 'Muthaiga', band: { rent: [300000, 600000], buy: [80000000, 250000000] }, lat: -1.2470, lng: 36.8320, region: 'nairobi', scores: s(5, 4, 3, 4, 3, 5, 2, 5), climate: NAIROBI_CLIMATE,
    summary: 'Old-money Nairobi: large homes on big plots close to the city centre.',
    bestFor: 'High-end buyers who want space close to the CBD.', watch: 'Very high prices; little for sale at any time.' },
  { name: 'Gigiri', band: { rent: [150000, 300000], buy: [20000000, 40000000] }, lat: -1.2340, lng: 36.8030, region: 'nairobi', scores: s(5, 4, 4, 4, 3, 4, 3, 5), climate: HIGHER,
    summary: 'Home of the UN offices and several embassies, with Village Market and upmarket apartments.',
    bestFor: 'UN and embassy staff.', watch: 'Premium rents driven by diplomatic demand.' },
  { name: 'Spring Valley', band: { rent: [150000, 300000], buy: [25000000, 60000000] }, lat: -1.2520, lng: 36.7880, region: 'nairobi', scores: s(5, 4, 3, 4, 4, 5, 2, 5), climate: NAIROBI_CLIMATE,
    summary: 'Quiet, leafy and upscale, between Westlands and Loresho.', bestFor: 'Families working in Westlands or Gigiri.', watch: 'Limited public transport.' },
  { name: 'Loresho', band: { rent: [120000, 250000], buy: [25000000, 50000000] }, lat: -1.2520, lng: 36.7550, region: 'nairobi', scores: s(4, 3, 3, 4, 4, 5, 2, 4), climate: HIGHER,
    summary: 'Hilly, green and residential, with houses and townhouses.', bestFor: 'Families wanting gardens near Westlands.', watch: 'Narrow roads in parts.' },
  { name: 'Kitisuru', band: { rent: [200000, 400000], buy: [40000000, 120000000] }, aliases: ['Nyari'], lat: -1.2290, lng: 36.7730, region: 'nairobi', scores: s(5, 3, 3, 4, 4, 5, 2, 5), climate: HIGHER,
    summary: 'Low-density, high-end and very green, with large homes and gated estates.', bestFor: 'Families who want space and security.', watch: 'Car-dependent; fewer shops nearby.' },
  { name: 'Ruaka', band: { rent: [35000, 65000], buy: [5000000, 9000000] }, lat: -1.2070, lng: 36.7820, region: 'nairobi', scores: s(3, 2, 4, 3, 3, 2, 4, 3), climate: HIGHER,
    summary: 'Fast-growing satellite town past Gigiri, full of new apartments at lower prices, with Two Rivers Mall nearby.',
    bestFor: 'First-time buyers and renters working in Westlands or Gigiri.', watch: 'Congested roads, patchy drainage and water supply in places.' },
  { name: 'Kiambu Road', band: { rent: [60000, 120000], buy: [9000000, 25000000] }, aliases: ['Ridgeways', 'Thindigua'], lat: -1.2050, lng: 36.8400, region: 'nairobi', scores: s(4, 3, 4, 4, 4, 4, 3, 4), climate: HIGHER,
    summary: 'Corridor of gated estates and townhouses running north from Muthaiga, with malls along the road.',
    bestFor: 'Families who want a house in an estate within reach of the city.', watch: 'Kiambu Road traffic at peak times.' },
  { name: 'Ruiru', band: { rent: [20000, 45000], buy: [4000000, 8000000] }, lat: -1.1460, lng: 36.9600, region: 'nairobi', scores: s(3, 3, 3, 3, 3, 3, 2, 3), climate: HIGHER,
    summary: 'Large, affordable town on the Thika Superhighway, with estates, land and new apartments.',
    bestFor: 'Families on a tighter budget and people working along Thika Road.', watch: 'Long commute into Nairobi; services vary by estate.' },
  { name: 'Tatu City', band: { rent: [60000, 120000], buy: [10000000, 20000000] }, lat: -1.1530, lng: 36.9270, region: 'nairobi', scores: s(5, 5, 3, 4, 4, 4, 2, 4), climate: HIGHER,
    summary: 'A planned city inside a Special Economic Zone, with homes, schools, offices and factories.',
    bestFor: 'Families who want a planned, secure community, and people working there.', watch: 'Still building out; far from central Nairobi.' },
  { name: 'Juja', band: { rent: [15000, 35000], buy: [3000000, 6000000] }, lat: -1.1020, lng: 37.0140, region: 'nairobi', scores: s(3, 3, 3, 3, 3, 3, 3, 2), climate: HIGHER,
    summary: 'University town on Thika Road, with affordable apartments and land.', bestFor: 'Students, staff and budget buyers of land.', watch: 'Long commute into Nairobi.' },
  { name: 'Thika', band: { rent: [15000, 35000], buy: [3000000, 7000000] }, lat: -1.0330, lng: 37.0690, region: 'nairobi', scores: s(3, 3, 3, 3, 3, 3, 3, 3), climate: HIGHER,
    summary: 'An industrial town at the end of the Thika Superhighway, with lower prices and its own jobs.', bestFor: 'People working in Thika and land buyers.', watch: 'An hour or more to central Nairobi at peak times.' },
  { name: 'Syokimau', band: { rent: [30000, 55000], buy: [5000000, 9000000] }, lat: -1.3600, lng: 36.9300, region: 'nairobi', scores: s(3, 3, 3, 3, 3, 3, 2, 3), climate: PLAINS,
    summary: 'Growing estates near JKIA along Mombasa Road, linked to the city by the Expressway and commuter train.',
    bestFor: 'People working near the airport, Industrial Area or Mombasa Road.', watch: 'Dust in the dry months; water supply varies.' },
  { name: 'Athi River', band: { rent: [25000, 50000], buy: [4000000, 8000000] }, aliases: ['Mlolongo'], lat: -1.4560, lng: 36.9780, region: 'nairobi', scores: s(3, 3, 3, 3, 3, 3, 2, 3), climate: PLAINS,
    summary: 'Industrial town and estates on the Athi plains, with an Export Processing Zone and affordable homes.',
    bestFor: 'People working in the EPZ or along Mombasa Road, and budget buyers.', watch: 'Heat, dust and wind; long commute to Westlands.' },
  { name: 'Kitengela', band: { rent: [25000, 45000], buy: [4000000, 8000000] }, lat: -1.4760, lng: 36.9600, region: 'nairobi', scores: s(3, 3, 3, 3, 3, 3, 3, 3), climate: PLAINS,
    summary: 'Busy, affordable town on Namanga Road with many maisonettes and plots.', bestFor: 'Families wanting a house and garden on a budget.', watch: 'Heavy traffic on Namanga Road and the Mombasa Road junction.' },
  { name: 'Ongata Rongai', band: { rent: [20000, 40000], buy: [4000000, 7000000] }, aliases: ['Rongai'], lat: -1.3960, lng: 36.7600, region: 'nairobi', scores: s(3, 2, 3, 3, 3, 3, 3, 2), climate: HIGHER,
    summary: 'Large, affordable town south of Langata, popular with renters and students.', bestFor: 'Budget renters working in Karen, Langata or south Nairobi.', watch: 'Magadi Road traffic and uneven roads.' },
  { name: 'Ngong', band: { rent: [25000, 50000], buy: [5000000, 10000000] }, lat: -1.3530, lng: 36.6670, region: 'nairobi', scores: s(3, 3, 3, 3, 4, 4, 2, 3), climate: HIGHER,
    summary: 'Hillside town past Karen with views of the Ngong Hills, land and family homes.', bestFor: 'Families and land buyers who like space and views.', watch: 'Ngong Road traffic into the city.' },
  { name: 'South B', band: { rent: [40000, 70000], buy: [6000000, 11000000] }, lat: -1.3110, lng: 36.8370, region: 'nairobi', scores: s(4, 3, 4, 4, 4, 3, 3, 3), climate: NAIROBI_CLIMATE,
    summary: 'Established middle-income estate near the CBD and Industrial Area.', bestFor: 'Families working in the CBD, Upper Hill or Industrial Area.', watch: 'Older housing stock in parts.' },
  { name: 'South C', band: { rent: [45000, 80000], buy: [7000000, 12000000] }, lat: -1.3200, lng: 36.8250, region: 'nairobi', scores: s(4, 3, 4, 4, 4, 3, 3, 3), climate: NAIROBI_CLIMATE,
    summary: 'Settled residential area with apartments and maisonettes, close to Mombasa Road.', bestFor: 'Families wanting a community feel near town.', watch: 'Mombasa Road traffic.' },
  { name: 'Embakasi', band: { rent: [25000, 45000], buy: [4000000, 8000000] }, lat: -1.3200, lng: 36.9000, region: 'nairobi', scores: s(3, 3, 3, 3, 3, 2, 3, 2), climate: PLAINS,
    summary: 'Large eastern area near JKIA with many affordable estates.', bestFor: 'Budget renters working near the airport or Industrial Area.', watch: 'Uneven services between estates.' },
  { name: 'Kasarani', band: { rent: [30000, 60000], buy: [5000000, 9000000] }, aliases: ['Roysambu', 'Garden City'], lat: -1.2210, lng: 36.8980, region: 'nairobi', scores: s(3, 4, 4, 3, 3, 2, 3, 3), climate: NAIROBI_CLIMATE,
    summary: 'Along Thika Road, with malls like Garden City and TRM, many apartments and the stadium.', bestFor: 'Renters and buyers working along Thika Road or in the CBD.', watch: 'Busy at peak times; dense in places.' },
  { name: 'Nyali', band: { rent: [50000, 120000], buy: [8000000, 20000000] }, lat: -4.0350, lng: 39.7200, region: 'coast', scores: s(4, 4, 5, 4, 4, 4, 4, 4), climate: COAST,
    summary: 'Mombasa’s upmarket mainland suburb, with beaches, malls and schools.', bestFor: 'Families and professionals working in Mombasa.', watch: 'Nyali Bridge traffic into the island.' },
  { name: 'Bamburi', band: { rent: [35000, 80000], buy: [6000000, 14000000] }, aliases: ['Shanzu'], lat: -3.9970, lng: 39.7240, region: 'coast', scores: s(3, 3, 4, 3, 3, 4, 4, 3), climate: COAST,
    summary: 'Beachside area north of Nyali with hotels, apartments and holiday homes.', bestFor: 'Holiday homes and short-let investors.', watch: 'Seasonal demand for short lets.' },
  { name: 'Diani', band: { rent: [60000, 150000], buy: [10000000, 30000000] }, lat: -4.3200, lng: 39.5800, region: 'coast', scores: s(4, 3, 4, 3, 3, 5, 4, 4), climate: COAST,
    summary: 'A celebrated beach south of Mombasa, with villas, apartments and resorts.', bestFor: 'Holiday homes, remote workers and short-let investors.', watch: 'The Likoni ferry crossing adds time to Mombasa.' },
  { name: 'Kisumu', band: { rent: [30000, 70000], buy: [6000000, 12000000] }, aliases: ['Milimani'], lat: -0.1000, lng: 34.7600, region: 'west', scores: s(4, 3, 4, 4, 4, 4, 3, 3), climate: 'Warm (about 18–30°C), near Lake Victoria; rain spread through the year.',
    summary: 'Lakeside city, with Milimani and Riat Hills among its sought-after areas.', bestFor: 'People working in Kisumu and western Kenya.', watch: 'Smaller market: fewer listings to compare.' },
  { name: 'Nakuru', band: { rent: [30000, 60000], buy: [5000000, 10000000] }, lat: -0.3031, lng: 36.0800, region: 'rift', scores: s(4, 4, 4, 4, 4, 4, 3, 3), climate: 'Mild (about 10–28°C), drier than Nairobi.',
    summary: 'A city since 2021 and one of Kenya’s fastest-growing, with Milimani and Section 58 popular to live in.', bestFor: 'People working in Nakuru and the Rift Valley.', watch: 'Prices rising fast in popular areas.' },
];

/** Places people commonly work, for a commute estimate. Any neighbourhood above works too. */
export const WORKPLACES: { name: string; aliases: string[]; lat: number; lng: number; region: Place['region'] }[] = [
  { name: 'Nairobi CBD', aliases: ['cbd', 'town', 'city centre', 'city center', 'downtown', 'nairobi cbd'], lat: -1.2864, lng: 36.8172, region: 'nairobi' },
  { name: 'Industrial Area', aliases: ['industrial area', 'enterprise road'], lat: -1.3090, lng: 36.8500, region: 'nairobi' },
  { name: 'JKIA', aliases: ['jkia', 'the airport', 'airport', 'jomo kenyatta'], lat: -1.3192, lng: 36.9278, region: 'nairobi' },
  { name: 'Mombasa Road', aliases: ['mombasa road', 'mombasa rd'], lat: -1.3300, lng: 36.8800, region: 'nairobi' },
  { name: 'UN Gigiri', aliases: ['un', 'unon', 'united nations', 'un gigiri', 'un offices'], lat: -1.2340, lng: 36.8030, region: 'nairobi' },
  { name: 'Thika Road', aliases: ['thika road', 'thika rd'], lat: -1.2320, lng: 36.8780, region: 'nairobi' },
  { name: 'Ngong Road', aliases: ['ngong road', 'ngong rd'], lat: -1.3000, lng: 36.7800, region: 'nairobi' },
  { name: 'Mombasa', aliases: ['mombasa town', 'mombasa island', 'mombasa cbd', 'mombasa'], lat: -4.0435, lng: 39.6682, region: 'coast' },
];

const norm = (t: string) => t.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

export function findPlace(name: string): Place | null {
  const n = norm(name);
  if (!n) return null;
  return PLACES.find((p) => norm(p.name) === n || p.aliases?.some((a) => norm(a) === n))
    ?? PLACES.find((p) => n.includes(norm(p.name)) || norm(p.name).includes(n) || p.aliases?.some((a) => n.includes(norm(a))))
    ?? null;
}

export function findWorkplace(name: string) {
  const n = norm(name);
  const w = WORKPLACES.find((x) => x.aliases.some((a) => n === a || n.includes(a)));
  if (w) return { name: w.name, lat: w.lat, lng: w.lng, region: w.region };
  const p = findPlace(name);
  return p ? { name: p.name, lat: p.lat, lng: p.lng, region: p.region } : null;
}

/** Straight-line distance in km. */
function km(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const r = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}

/** A rough rush-hour drive in minutes: roads wind, and short trips crawl. */
export function commuteMinutes(from: { lat: number; lng: number }, to: { lat: number; lng: number }) {
  const road = km(from, to) * 1.35;
  const speed = road < 8 ? 16 : road < 20 ? 22 : 30;
  return Math.max(5, Math.round((road / speed) * 60 / 5) * 5);
}

/** 5 for a short commute, falling to 1 at about 75 minutes. */
export const commuteScore = (min: number) => Math.max(1, Math.min(5, 5 - (min - 15) / 15));

/**
 * How well a budget suits an area (1–5) from its rough typical band, scaled
 * for bedrooms. Only used when no live listing on e-resi shows the answer.
 */
export function bandScore(place: Place, deal: 'buy' | 'rent', budget: number, bedrooms?: number) {
  const scale = bedrooms === undefined ? 1 : bedrooms <= 1 ? 0.75 : bedrooms === 2 ? 1 : bedrooms === 3 ? 1.35 : 1.7;
  const [lo, hi] = place.band[deal].map((v) => v * scale);
  if (budget >= (lo + hi) / 2) return 4.5;
  if (budget >= lo) return 3.5;
  if (budget >= lo * 0.8) return 2;
  return 0.5;
}
