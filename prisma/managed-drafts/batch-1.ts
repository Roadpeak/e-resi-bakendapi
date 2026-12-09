import type { PropertyCategory } from '@prisma/client';

/**
 * First batch of developments e-resi lists on a developer's behalf.
 *
 * Researched 2 December 2026. The developer's own site or the NEMA filing wins
 * over agents; where sources disagree, `notes` says so for the team. Anything
 * not published is left empty: the page then says "on request" instead of
 * showing a guess. Unit counts are the planned totals, never availability.
 */
export interface DraftUnit {
  name: string; bedrooms: number; bathrooms?: number; sqm?: number;
  priceFrom?: number; priceTo?: number; description?: string; features?: string[];
}

export interface DraftListing {
  name: string; tagline: string; description: string;
  category: PropertyCategory;
  /** What every price is in. Shillings unless the developer sells in something else. */
  currency?: 'USD';
  addressLine: string; neighborhood: string;
  /** Outside Nairobi (Ruiru, say): the town and county. Nairobi when left out. */
  city?: string; county?: string;
  /** Day the facts were read, for the private notes. 2 Dec 2026 when left out. */
  researchedOn?: string;
  /** Pin. `exactPin` only when the developer or a filing published it. */
  latitude: number; longitude: number; exactPin?: boolean;
  priceFrom?: number; priceTo?: number;
  completion?: string;
  stage: 'Off-plan' | 'Under construction' | 'Nearing completion' | 'Completed';
  numberOfUnits?: string; parking?: string; paymentPlans: string[];
  features: string[]; unitFeatures: string[]; areaDescription: string;
  units: DraftUnit[];
  contact: {
    /** Agencies and agents take the listing into an agent account. Developer when left out. */
    ownerKind?: 'DEVELOPER' | 'AGENCY' | 'AGENT' | 'LANDLORD';
    ownerName: string; email: string; phone: string; whatsapp?: string; website?: string;
    about: string; showContact: boolean; emailsEnabled: boolean;
  };
  notes: string[];
  sources: string[];
}

/** A home or building to let, listed on its own (no development page). */
export interface DraftRentUnit {
  label: string; unitType: string; bedrooms: number; bathrooms: number; sqm?: number;
  pricePerMonth: number; furnishing?: 'FURNISHED' | 'SEMI_FURNISHED' | 'UNFURNISHED'; features?: string[];
}
export interface DraftRental {
  kind: 'RENT';
  name: string; tagline: string; description: string;
  category: PropertyCategory;
  neighborhood: string; city?: string; county?: string; researchedOn?: string;
  latitude: number; longitude: number; exactPin?: boolean;
  /** Show only the area until a tenant gets in touch (a single house, say). */
  hideExactLocation?: boolean;
  furnishing: 'FURNISHED' | 'SEMI_FURNISHED' | 'UNFURNISHED';
  minLeaseTerm?: number;
  features: string[];
  units: DraftRentUnit[];
  contact: DraftListing['contact'];
  notes: string[];
  sources: string[];
}

const GY = {
  ownerName: 'GY Group Real Estate', email: 'info@gygroup.ke', phone: '+254768699999', whatsapp: '+254768699999',
  website: 'https://gygroup.ke',
  about: 'GY Group Real Estate builds residential towers in Westlands and Kilimani, including Emerald, Amethyst and Zephyr. It is backed by Sichuan Gaoyu Group, a construction and infrastructure company founded in 1993. Its office is at Euro Towers, Muthithi Road, Westlands.',
  showContact: true, emailsEnabled: true,
};

const WONDER = {
  ownerName: 'Wonder Properties Kenya', email: 'info@wonderpropertykenya.com', phone: '+254116100600', whatsapp: '+254116100600',
  website: 'https://wonderpropertykenya.com',
  about: 'Established in 2015, Wonder Properties builds and sells apartments in Kilimani, Kileleshwa and Westlands. Alina Harbour, Alina Ridge and Ndemi Gardens are complete; Gaia Brookside, Diplomat Residences and Alina Valley are on sale. Its office is on Kirichwa Road, off Argwings Kodhek Road, Kilimani.',
  showContact: true, emailsEnabled: true,
};

const list = (...items: string[]) => items.map((i) => `• ${i}`).join('\n');

export const BATCH: DraftListing[] = [
  {
    name: 'Zephyr Westlands',
    tagline: '1, 2 and 3 bedroom apartments off Westlands Road by GY Group, from KES 8.8M. Three pools, rooftop lounge and co-working. Planned for 2030.',
    description: `Zephyr is a new pair of residential towers planned off Westlands Road, opposite PrideInn and a short walk from the Global Trade Centre. It brings 1, 2 and 3 bedroom homes to the middle of Westlands, with shared spaces spread across the building rather than kept to one floor.

The homes

${list('1 bedroom, about 63 sqm', '2 bedroom, about 93, 105 or 116 sqm', '3 bedroom, about 146 sqm')}

Every 2 and 3 bedroom home has as many bathrooms as bedrooms. Planned finishes include fitted kitchens with quartz worktops, full-height wardrobes, smart door locks and private balconies.

Shared spaces

${list('Three swimming pools, including a rooftop infinity pool', 'Gym, yoga studio, spa and steam room', 'Private cinema, games lounge, café and restaurant', 'Co-working spaces, boardroom and creative studio', 'Indoor children’s playroom and garden courtyard')}

Buying off-plan

Buyers can pay 30% or 50% on signing with the balance in quarterly instalments during construction, or pay in full for the largest presale discount. Completion is planned for 2030. Amenities are as currently planned and may change.`,
    category: 'APARTMENT', addressLine: 'Off Westlands Road, opposite PrideInn Westlands', neighborhood: 'Westlands',
    latitude: -1.266329, longitude: 36.805679,
    priceFrom: 8_800_000, completion: '2030-12', stage: 'Off-plan', numberOfUnits: '679', parking: '587 parking bays planned',
    paymentPlans: ['30% on signing, balance in quarterly instalments', '50% on signing, balance in quarterly instalments', 'Full payment with presale discount'],
    features: ['Swimming pool', 'Rooftop infinity pool', 'Gym', 'Rooftop terrace', 'Clubhouse', 'Co-working space', 'Playground', 'Cinema', 'Spa and steam room', 'Yoga studio', 'Café and restaurant', 'Landscaped gardens', 'Elevator', 'Backup generator', '24/7 guards', 'CCTV', 'Access control'],
    unitFeatures: ['Fitted kitchen with quartz worktops', 'Built-in wardrobes', 'Private balcony', 'Smart door lock', 'Laundry area'],
    areaDescription: 'The centre of Westlands: offices, hotels, malls and restaurants within walking distance, and the Nairobi Expressway close by for the CBD and the airport.',
    units: [
      { name: '1 Bedroom', bedrooms: 1, bathrooms: 1, sqm: 63, priceFrom: 8_800_000 },
      { name: 'Premium 2 Bedroom', bedrooms: 2, bathrooms: 2, sqm: 93 },
      { name: 'Deluxe 2 Bedroom', bedrooms: 2, bathrooms: 2, sqm: 105 },
      { name: 'Executive 2 Bedroom', bedrooms: 2, bathrooms: 2, sqm: 116 },
      { name: 'Signature 3 Bedroom', bedrooms: 3, bathrooms: 3, sqm: 146 },
    ],
    contact: { ...GY },
    notes: [
      'PRICES: GY Group advertises "from KES 8.8M" for a 1 bedroom, used here. An agent (24 Nov 2026) lists lower prices for buyers paying 100% upfront: 1 bed 7.79M, 2 bed 93 sqm 11.66M, 105 sqm 13.08M, 116 sqm 14.05M, 3 bed 20.09M. Instalment prices for 2 and 3 beds are not published, so they show as on request. Ask GY for the list.',
      'COMPLETION: sources only say 2030; December 2030 is a placeholder month.',
      'Units (679), floors (two 32-storey towers) and parking come from an agent, not GY. The developer’s site mentions 27 residential floors.',
    ],
    sources: ['https://gygroup.ke/projects/zephyr', 'https://zephyr.ke/', 'https://realtors.co.ke/property/zephyr-residence-westlands/', 'https://block.ke/property/zephyr-residences-westlands-1-2-3-bed-apartments-for-sale/'],
  },
  {
    name: 'Amethyst Kilimani',
    tagline: '1 and 2 bedroom apartments off Dennis Pritt Road near State House, KES 6.2M to 13.2M. Heated pool, gym and rooftop garden. Ready 2028.',
    description: `Amethyst, also marketed as Amethyst Springs, is a GY Group development on Maalim Juma Road, off Dennis Pritt Road, in the quieter part of Kilimani near State House. It offers five layouts of 1 and 2 bedroom homes from 58 to 95 sqm.

The homes

${list('1 Bedroom, 58 sqm, 1st to 19th floors', 'Premium 1 Bedroom, 62 sqm, 1st to 16th floors', '2 Bedroom, 88 sqm, with corner views', 'Floating 2 Bedroom, 90 sqm, 10th to 19th floors', 'Premium 2 Bedroom, 95 sqm')}

Premium and Floating homes come with a TV, fridge and washing machine.

Shared spaces

${list('Heated swimming pool', 'Fully equipped gym', 'Rooftop garden and lounge', 'Children’s play area', 'Borehole water and full backup generator', '24/7 security and CCTV')}

Buying off-plan

A 20% deposit secures a home, with the balance paid during construction. Completion is scheduled for October 2028.`,
    category: 'APARTMENT', addressLine: 'Maalim Juma Road, off Dennis Pritt Road', neighborhood: 'Kilimani',
    latitude: -1.286089, longitude: 36.791578,
    priceFrom: 6_200_000, priceTo: 13_200_000, completion: '2028-10', stage: 'Under construction', numberOfUnits: '380',
    paymentPlans: ['20% deposit, balance during construction'],
    features: ['Swimming pool', 'Gym', 'Rooftop terrace', 'Playground', 'Borehole', 'Backup generator', '24/7 guards', 'CCTV', 'Elevator', 'Landscaped gardens'],
    unitFeatures: ['Fitted kitchen', 'Built-in wardrobes', 'Appliances included in Premium and Floating homes'],
    areaDescription: 'A diplomatic corner of Kilimani beside State House and the Arboretum, with Yaya Centre and the hospitals of Upper Hill a short drive away.',
    units: [
      { name: '1 Bedroom', bedrooms: 1, bathrooms: 1, sqm: 58, priceFrom: 6_200_000, priceTo: 7_900_000, description: '1st to 19th floors.' },
      { name: 'Premium 1 Bedroom', bedrooms: 1, bathrooms: 1, sqm: 62, priceFrom: 6_600_000, priceTo: 8_200_000, description: '1st to 16th floors.', features: ['TV', 'Fridge', 'Washing machine'] },
      { name: '2 Bedroom', bedrooms: 2, sqm: 88, priceFrom: 10_000_000, priceTo: 11_600_000, description: '1st to 19th floors, with corner views.' },
      { name: 'Floating 2 Bedroom', bedrooms: 2, sqm: 90, priceFrom: 12_300_000, priceTo: 13_200_000, description: '10th to 19th floors.', features: ['TV', 'Fridge', 'Washing machine'] },
      { name: 'Premium 2 Bedroom', bedrooms: 2, sqm: 95, priceFrom: 10_900_000, priceTo: 13_000_000, description: '1st to 19th floors.', features: ['TV', 'Fridge', 'Washing machine'] },
    ],
    contact: { ...GY },
    notes: [
      'PRICES are from GY Group’s own site. Agents still show older, higher starting prices (from 7.0M) and a 110 sqm 2 bedroom + study at 13.2M that GY no longer lists.',
      'COMPLETION: October 2028 per two agents and Q4 2028 per a third; GY’s site gives no date. The 380-unit total and the 20% deposit are also from agents.',
      'BATHROOMS for the 2 bedroom homes are not published; they default to 1, so check the floor plans.',
    ],
    sources: ['https://gygroup.ke/projects/amethyst', 'https://realtors.co.ke/property/amethyst-springs-apartment-for-sale-in-kilimaninairobi/', 'https://gna.co.ke/project/amethyst-springs-kilimani-1-and-2-beds-plus-study-room/'],
  },
  {
    name: 'Gaia Brookside',
    tagline: '3, 4 and 5 bedroom family homes in leafy Brookside, Westlands, from KES 25.3M. All en-suite with DSQ, pool, spa and rooftop courts.',
    description: `Gaia is a family development by Wonder Properties on Brookside Gardens, a green and quiet pocket of Westlands. It is designed around nature: stone, wood and glass finishes, wide windows and a planted garden at its centre.

The homes

${list('3 bedroom homes of 192, 210 and 219 sqm', '4 bedroom homes of 275 sqm', '5 bedroom homes of 365 and 387 sqm')}

Every bedroom is en-suite and every home has a DSQ.

Shared spaces

${list('Swimming pool, gym, yoga room and spa', 'Health centre, meeting room and coffee shop', 'Rooftop jogging track, tennis court and sky lounge', 'Children’s play area', 'High-speed lifts, smart home features and CCTV')}

Buying off-plan

A 20% deposit secures a home, with the balance in quarterly instalments to completion, scheduled for June 2028.`,
    category: 'APARTMENT', addressLine: 'Brookside Gardens, Brookside', neighborhood: 'Westlands',
    latitude: -1.255809, longitude: 36.788682,
    priceFrom: 25_300_000, priceTo: 55_280_000, completion: '2028-06', stage: 'Under construction', numberOfUnits: '217',
    paymentPlans: ['20% deposit, balance in quarterly instalments'],
    features: ['Swimming pool', 'Gym', 'Spa', 'Yoga studio', 'Health centre', 'Playground', 'Rooftop terrace', 'Jogging track', 'Tennis court', 'Coffee shop', 'Meeting room', 'Landscaped gardens', 'Elevator', 'CCTV', '24/7 guards'],
    unitFeatures: ['All bedrooms en-suite', 'DSQ', 'Smart home features', 'Balcony'],
    areaDescription: 'Brookside is one of the greener parts of Westlands, close to Karura Forest, with Westgate, Sarit Centre and the UN offices at Gigiri within easy reach.',
    units: [
      { name: '3 Bedroom + DSQ · 192 sqm', bedrooms: 3, bathrooms: 3, sqm: 192, priceFrom: 25_300_000, priceTo: 27_490_000 },
      { name: '3 Bedroom + DSQ · 210 sqm', bedrooms: 3, bathrooms: 3, sqm: 210, priceFrom: 27_600_000, priceTo: 29_990_000 },
      { name: '3 Bedroom + DSQ · 219 sqm', bedrooms: 3, bathrooms: 3, sqm: 219, priceFrom: 28_900_000, priceTo: 31_320_000 },
      { name: '4 Bedroom + DSQ · 275 sqm', bedrooms: 4, bathrooms: 4, sqm: 275, priceFrom: 36_300_000, priceTo: 39_330_000 },
      { name: '5 Bedroom + DSQ · 365 sqm', bedrooms: 5, bathrooms: 5, sqm: 365, priceFrom: 45_000_000, priceTo: 48_200_000 },
      { name: '5 Bedroom + DSQ · 387 sqm', bedrooms: 5, bathrooms: 5, sqm: 387, priceFrom: 51_000_000, priceTo: 55_280_000 },
    ].map((u) => ({ ...u, features: ['All en-suite', 'DSQ'] })),
    contact: { ...WONDER },
    notes: [
      'COMPLETION: one agent says June 2028 (updated Aug 2026, used here), two others say December 2027. Wonder’s site gives no date.',
      'PRICES and sizes are from agents; two agree on every starting price. Wonder publishes none.',
      'BATHROOMS are counted from "all en-suite", so guest cloakrooms and the DSQ bathroom are not included.',
    ],
    sources: ['https://wonderpropertykenya.com/projects/gaia', 'https://block.ke/property/gaia-brookside-westlands-3-4-5-bedroom-apartments/', 'https://realtors.co.ke/property/gaia-brookside-forest-luxury-apartments/'],
  },
  {
    name: 'Diplomat Residences',
    tagline: '1 and 2 bedroom serviced-style apartments on Peponi Road, steps from Westgate, from KES 5.5M. Rooftop pool and restaurant. Ready 2028.',
    description: `Diplomat Residences is a Wonder Properties development on Peponi Road, steps from Westgate Mall. It pairs compact 1 and 2 bedroom homes with hotel-style services, and the developer says a hospitality group will manage it.

The homes

${list('Mini 1 bedroom, 43 sqm', '1 bedroom, 52 sqm', '2 bedroom, 113 sqm')}

Shared spaces

${list('Rooftop pool and restaurant', 'Fitness centre and tennis court', 'Lounge, café and meeting room', 'Convenience store', 'Children’s playground and courtyard', 'Borehole, power backup and 24/7 security')}

Buying off-plan

A 20% deposit secures a home, with the balance in instalments to completion, scheduled for March 2028.`,
    category: 'APARTMENT', addressLine: 'Peponi Road, near Westgate Mall', neighborhood: 'Westlands',
    latitude: -1.255813, longitude: 36.802078,
    priceFrom: 5_500_000, priceTo: 17_300_000, completion: '2028-03', stage: 'Under construction',
    paymentPlans: ['20% deposit, balance in instalments to completion'],
    features: ['Swimming pool', 'Rooftop restaurant', 'Gym', 'Tennis court', 'Playground', 'Café', 'Convenience store', 'Meeting room', 'Residents’ lounge', 'Elevator', 'Borehole', 'Backup generator', '24/7 guards', 'Ample parking'],
    unitFeatures: ['Smart home features', 'Heated water', 'Fitted kitchen', 'Balcony'],
    areaDescription: 'Where Peponi Road meets Westlands: Westgate is next door, Sarit Centre is a few minutes away, and Karura Forest and the UN offices at Gigiri are up the road.',
    units: [
      { name: 'Mini 1 Bedroom · 43 sqm', bedrooms: 1, bathrooms: 1, sqm: 43, priceFrom: 5_500_000 },
      { name: '1 Bedroom · 52 sqm', bedrooms: 1, bathrooms: 1, sqm: 52, priceFrom: 6_750_000 },
      { name: '2 Bedroom · 113 sqm', bedrooms: 2, bathrooms: 2, sqm: 113, priceFrom: 14_600_000, priceTo: 17_300_000 },
    ],
    contact: { ...WONDER },
    notes: [
      'PRICES follow the most recent agent list (26 Nov 2026). Others still show the earlier prices: 43 sqm 5.0M, 52 sqm 6.1M, 113 sqm 13.2M.',
      'SOLD OUT on that list, so left out: 1 bed 76 sqm, 1 bed 88 sqm and 2 bed 142 sqm. An August list still had the 88 and 142 sqm. Confirm with Wonder.',
      'TOTAL UNITS: one agent says 125 units across 25 floors, which looks low, so it is left empty.',
    ],
    sources: ['https://wonderpropertykenya.com/diplomat', 'https://realtors.co.ke/property/diplomat-residencies-peponi-road-apartment-for-sale/', 'https://block.ke/property/diplomat-residencies-the-pinnacle-of-westlands-living/'],
  },
  {
    name: 'Alina Valley',
    tagline: '2, 3 and 4 bedroom apartments on Likoni Lane, Kilimani, from KES 11.1M. Pool, gym and rooftop football pitch. Ready 2027.',
    description: `Alina Valley is a Wonder Properties development on Likoni Lane, off Dennis Pritt Road. It is aimed at families: ten layouts from 2 to 4 bedrooms, several with a study or DSQ, and shared spaces for children as well as adults.

The homes

${list('2 bedroom homes from 100 to 127 sqm, with study or DSQ options', '3 bedroom homes of about 132 sqm', '4 bedroom homes from 147 to 211 sqm, most with DSQ')}

Shared spaces

${list('Swimming pool and gym', 'Rooftop football pitch and jogging track', 'Children’s playroom and reading room', 'Coffee house and events room', 'Zen garden', 'Fingerprint door locks, CCTV, borehole and backup generator')}

Buying off-plan

A 20% deposit secures a home, with 80% paid during construction. Completion is expected in the second quarter of 2027.`,
    category: 'APARTMENT', addressLine: 'Likoni Lane, off Dennis Pritt Road', neighborhood: 'Kilimani',
    latitude: -1.283331, longitude: 36.789983,
    priceFrom: 11_100_000, priceTo: 21_600_000, completion: '2027-06', stage: 'Under construction',
    paymentPlans: ['20% deposit, 80% during construction'],
    features: ['Swimming pool', 'Gym', 'Rooftop football pitch', 'Jogging track', 'Playground', 'Children’s reading room', 'Coffee house', 'Events room', 'Landscaped gardens', 'Elevator', 'Borehole', 'Backup generator', 'CCTV', 'Access control', 'Ample parking'],
    unitFeatures: ['Fingerprint door lock', 'Fitted kitchen', 'Smart home features'],
    areaDescription: 'A central Kilimani address between Dennis Pritt Road and Kileleshwa, close to State House, the Arboretum and Yaya Centre.',
    units: [
      { name: '2 Bedroom · 100 sqm', bedrooms: 2, bathrooms: 2, sqm: 100.4, priceFrom: 11_100_000 },
      { name: '2 Bedroom · 102 sqm', bedrooms: 2, bathrooms: 2, sqm: 102.4, priceFrom: 11_300_000 },
      { name: '2 Bedroom · 112 sqm', bedrooms: 2, bathrooms: 2, sqm: 112.5, priceFrom: 12_400_000, priceTo: 12_800_000 },
      { name: '2 Bedroom + Study · 119 sqm', bedrooms: 2, bathrooms: 2, sqm: 119.2, priceFrom: 13_200_000, priceTo: 13_600_000 },
      { name: '2 Bedroom + DSQ · 127 sqm', bedrooms: 2, bathrooms: 2, sqm: 127.4, priceFrom: 13_500_000 },
      { name: '3 Bedroom · 132 sqm', bedrooms: 3, bathrooms: 2, sqm: 131.9, priceFrom: 13_900_000, priceTo: 14_300_000 },
      { name: '4 Bedroom + DSQ · 147 sqm', bedrooms: 4, bathrooms: 3, sqm: 147.5, priceFrom: 14_800_000, priceTo: 15_200_000 },
      { name: '4 Bedroom · 156 sqm', bedrooms: 4, bathrooms: 3, sqm: 155.7, priceFrom: 15_600_000, priceTo: 16_000_000 },
      { name: '4 Bedroom + DSQ · 174 sqm', bedrooms: 4, bathrooms: 3, sqm: 174.2, priceFrom: 17_500_000, priceTo: 17_900_000 },
      { name: '4 Bedroom + DSQ · 211 sqm', bedrooms: 4, bathrooms: 4, sqm: 211, priceFrom: 21_200_000, priceTo: 21_600_000 },
    ],
    contact: { ...WONDER },
    notes: [
      'BATHROOMS are estimates for every layout: no source publishes them. Correct them from the floor plans before publishing.',
      'COMPLETION: Q2 2027 per one agent (June 2027 used), Q1 2027 per another. Wonder’s site gives no date.',
      'FLOORS: agents disagree (15 or 17), so left out. Service charge quoted by an agent: KES 12,000 a month.',
      'PRICES and sizes come from two agents who broadly agree. Wonder publishes none.',
    ],
    sources: ['https://wonderpropertykenya.com/projects/alina-valley', 'https://block.ke/property/alina-valley-apartments-kilimani-2-3-4-bedroom-apartments-for-sale/', 'https://gna.co.ke/project/alina-valley-apartments-kilimani-2-3-and-4-bedrooms/'],
  },
  {
    name: 'Alina Harbour',
    tagline: 'Completed 2 and 3 bedroom apartments on Kirichwa Road, Kilimani. Pool, gym, coffee house and rooftop football pitch.',
    description: `Alina Harbour is a completed Wonder Properties development on Kirichwa Road, near Argwings Kodhek Road in Kilimani. It has 2 bedroom and 3 bedroom homes, some with a DSQ, and the building is ready to live in.

The homes

${list('2 bedroom homes from 87 to 111 sqm, with one or two en-suite bedrooms', '3 bedroom homes of 122 sqm', '3 bedroom homes with DSQ of 127 and 139 sqm')}

Shared spaces

${list('Swimming pool and gym', 'Rooftop football pitch and recreation area', 'Coffee house and events room', 'Children’s playroom and library', 'Zen garden', 'Fingerprint door locks, CCTV, borehole and backup generator', 'Two basement parking levels')}

Ask for the homes currently available and their prices.`,
    category: 'APARTMENT', addressLine: 'Kirichwa Road, off Argwings Kodhek Road', neighborhood: 'Kilimani',
    latitude: -1.2942147, longitude: 36.7817814,
    priceFrom: 11_100_000, completion: '2025-08', stage: 'Completed', parking: 'Two basement parking levels',
    paymentPlans: [],
    features: ['Swimming pool', 'Gym', 'Rooftop football pitch', 'Clubhouse', 'Playground', 'Children’s library', 'Coffee house', 'Landscaped gardens', 'Elevator', 'Borehole', 'Backup generator', 'CCTV', 'Access control'],
    unitFeatures: ['Fingerprint door lock', 'Fitted kitchen'],
    areaDescription: 'The middle of Kilimani, minutes from Yaya Centre and Prestige Plaza, with schools, hospitals and Ngong Road close by.',
    units: [
      { name: '2 Bedroom (2 en-suite) · 105 sqm', bedrooms: 2, bathrooms: 2, sqm: 105, priceFrom: 11_100_000 },
      { name: '2 Bedroom (2 en-suite) · 108 sqm', bedrooms: 2, bathrooms: 2, sqm: 108, priceFrom: 11_400_000, priceTo: 12_200_000 },
      { name: '2 Bedroom (1 en-suite) · 111 sqm', bedrooms: 2, bathrooms: 2, sqm: 111.1, priceFrom: 11_700_000, priceTo: 12_400_000 },
      { name: '3 Bedroom · 122 sqm', bedrooms: 3, bathrooms: 3, sqm: 122 },
      { name: '3 Bedroom + DSQ · 127 sqm', bedrooms: 3, bathrooms: 3, sqm: 127 },
      { name: '3 Bedroom + DSQ · 139 sqm', bedrooms: 3, bathrooms: 3, sqm: 139 },
    ],
    contact: { ...WONDER },
    notes: [
      'NOT UPCOMING: Wonder’s own site marks Alina Harbour as Completed. Ask whether they still have homes to sell before publishing.',
      'PRICES: the most recent agent list (14 Oct 2026) starts at 11.1M and is used here. Wonder’s page still says "from 8.6M", which matches an older off-plan list.',
      'COMPLETION month is a placeholder; agents reported between March and August 2025. 3 bedroom + DSQ homes were reported sold out by one agent. Bathrooms partly inferred.',
    ],
    sources: ['https://wonderpropertykenya.com/projects/alina-harbour', 'https://realtors.co.ke/property/alina-harbour-apartments-for-sale-in-kilimani/', 'https://block.ke/property/alina-harbour-apartments-2-3-bedroom-homes-for-sale-in-kilimani-nairobi/'],
  },
  {
    name: 'Galaxy.ONE',
    tagline: '266 award-winning 1, 2 and 3 bedroom apartments at 147 Rhapta Road, Westlands, from KES 6M. Sky club with heated pool. Ready late 2027.',
    description: `Galaxy.ONE is a 19-storey development by Lionston Real Estate at 147 Rhapta Road, Westlands. Its 266 homes sit in two wings around green courtyards, with 3.15 metre ceilings and curved floor-to-ceiling glass.

It was recognised at the African Property Awards 2026-2027, including a five-star award for Best Residential High-rise Development, Kenya.

The homes

${list('1 bedroom, 57 and 60 sqm', '2 bedroom, 83 and 91 sqm', '3 bedroom, 142 sqm, with a 9.3 metre frontage and 270 degree views')}

Each floor has 14 homes: eight 1 bedroom, four 2 bedroom and two 3 bedroom.

Shared spaces

${list('1,093 sqm sky club with a heated infinity pool', 'Gym, yoga deck, spa and sauna', 'Family cinema and indoor mini-golf', 'Rooftop art garden')}

Construction and buying

The structure is close to topping out, and show houses for the 1 and 3 bedroom homes are open. A 10% deposit reserves a home, with instalment plans available. Completion is planned for late 2027.`,
    category: 'APARTMENT', addressLine: '147 Rhapta Road', neighborhood: 'Westlands',
    latitude: -1.264492, longitude: 36.789855,
    priceFrom: 6_000_000, priceTo: 19_000_000, completion: '2027-12', stage: 'Under construction', numberOfUnits: '266',
    paymentPlans: ['10% deposit to reserve', 'Instalments during construction', 'Cash payment'],
    features: ['Swimming pool', 'Sky club', 'Gym', 'Yoga deck', 'Spa and sauna', 'Cinema', 'Indoor mini-golf', 'Rooftop terrace', 'Landscaped gardens', 'Elevator'],
    unitFeatures: ['3.15 m ceilings', 'Floor-to-ceiling curved glass', 'Private balcony', 'Open-plan kitchen', 'Smart home technology'],
    areaDescription: 'Rhapta Road runs through the residential side of Westlands, lined with restaurants and serviced apartments and a short drive from Waiyaki Way, Sarit Centre and Westgate.',
    units: [
      { name: '1 Bedroom Type A', bedrooms: 1, bathrooms: 1, sqm: 57.08, priceFrom: 6_000_000, features: ['Open-plan living', 'Private balcony', 'City views'] },
      { name: '1 Bedroom Type B', bedrooms: 1, bathrooms: 1, sqm: 59.62, priceFrom: 6_000_000, features: ['Corner home', 'Dual aspect', 'Floor-to-ceiling glass'] },
      { name: '2 Bedroom Type A', bedrooms: 2, bathrooms: 2, sqm: 82.67, priceFrom: 11_040_000, features: ['Master en-suite', 'Open kitchen', 'Panoramic views'] },
      { name: '2 Bedroom Type B', bedrooms: 2, bathrooms: 2, sqm: 90.66, priceFrom: 12_100_000, features: ['Dual balconies', 'Walk-in closet'] },
      { name: '3 Bedroom', bedrooms: 3, bathrooms: 3, sqm: 142.43, priceFrom: 19_000_000, features: ['Master suite', '9.3 m frontage', '270 degree views'] },
    ],
    contact: {
      ownerName: 'Lionston Real Estate', email: 'marketing@lionston.co', phone: '+254117222999', whatsapp: '+254117222999',
      website: 'https://galaxyone.co',
      about: 'Lionston Real Estate is a Nairobi developer of modern residential buildings. Galaxy.ONE on Rhapta Road, Westlands, is its flagship project and won at the African Property Awards 2026-2027.',
      showContact: true, emailsEnabled: true,
    },
    notes: [
      'PRICES CONFLICT ON THE DEVELOPER’S OWN SITES. Used here: the Galaxy.ONE brochure’s instalment prices, which agents also quote for 2 and 3 beds. But the site’s floor-plan page says 2 bed 14.5M and 3 bed 22M, the brochure’s cash prices are lower (2 bed 8.35M and 9.16M, 3 bed 14.38M), and lionston.co says 1 beds start at 8M. Get the current price list before publishing.',
      'UNITS: 266 per the developer; many agents still say 210. COMPLETION: "late 2027" (December used).',
      'WHATSAPP is assumed to be the same as the phone number.',
    ],
    sources: ['https://galaxyone.co/', 'https://lionston.co/', 'https://block.ke/property/1-2-3-bedroom-apartments-for-sale-in-westlands-at-galaxy-one/', 'https://realtors.co.ke/property/galaxy-one-apartments-for-sale-in-westlands/'],
  },
  {
    name: 'Riverside Ripples',
    tagline: 'Proposed two-tower development on Riverside Drive: 263 apartments from 1 to 4 bedrooms, with a club floor, pools and restaurant.',
    description: `Riverside Ripples is a proposed development on Riverside Drive by Riverside Ripples Limited. The plans show two towers above four basement levels: one of 22 floors with mostly 3 and 4 bedroom homes, and one of 21 floors with 1 and 2 bedroom homes.

The homes

${list('100 one bedroom homes', '35 two bedroom homes', '47 three bedroom homes', '81 four bedroom homes')}

Planned shared spaces

${list('Swimming pools and gyms', 'Yoga room, indoor sports and children’s play area', 'Residents’ lounge, book lounge and private club', 'Café, restaurant and co-working space', 'Multi-function hall and meeting rooms', 'Four lifts in each tower', 'Solar power and water heating')}

Sizes, prices and the completion date have not been announced. Register your interest to hear when they are. Plans may change.`,
    category: 'APARTMENT', addressLine: 'Riverside Drive', neighborhood: 'Riverside',
    latitude: -1.2703, longitude: 36.799788, exactPin: true,
    stage: 'Off-plan', numberOfUnits: '263', parking: 'Four basement parking levels planned',
    paymentPlans: [],
    features: ['Swimming pool', 'Gym', 'Yoga room', 'Clubhouse', 'Co-working space', 'Playground', 'Café and restaurant', 'Meeting rooms', 'Landscaped gardens', 'Elevator', 'Backup generator', 'Solar hot water'],
    unitFeatures: [],
    areaDescription: 'Riverside Drive is a leafy, diplomatic address between Westlands and Kileleshwa, close to the Arboretum and the offices at 14 Riverside.',
    units: [
      { name: '1 Bedroom', bedrooms: 1, bathrooms: 1, description: '100 planned.' },
      { name: '2 Bedroom', bedrooms: 2, description: '35 planned.' },
      { name: '3 Bedroom', bedrooms: 3, description: '47 planned.' },
      { name: '4 Bedroom', bedrooms: 4, description: '81 planned.' },
    ],
    contact: {
      ownerName: 'Riverside Ripples Limited', email: 'jadeland254@gmail.com', phone: '0758890858',
      about: 'Riverside Ripples Limited is the company behind a proposed residential development on Riverside Drive, Nairobi.',
      showContact: false, emailsEnabled: false,
    },
    notes: [
      'EMAILS ARE OFF and the phone is hidden: the gmail address and number were not found in the NEMA report or anywhere else public, so they may belong to a consultant. Call first, then turn emails on.',
      'NAME is a working title taken from the company; no marketing name has been published.',
      'UNITS: the NEMA report (EIA 2553, Nov 2026) says 263 apartments (100 one bed, 35 two bed, 47 three bed, 81 four bed), not 256.',
      'NOT YET ON SALE as far as we can find. The report describes a proposal, estimates about 24 months of construction, and gives no prices, sizes or start date. Bathrooms default to 1 and need correcting.',
    ],
    sources: ['https://nema.go.ke/wp-content/uploads/2026/11/ENVIS-00773-EIA-2553_Residential-Development-riverside-Drive-Nairobi-County.pdf'],
  },
];
