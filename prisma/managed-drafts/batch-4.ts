import type { DraftListing } from './batch-1.js';

/** 1870 West and Santorini Residences, both Westlands. Read on 2 December 2026, developers' own material first. */
const list = (...items: string[]) => items.map((i) => `• ${i}`).join('\n');
const sqm = (sqft: number) => Math.round(sqft * 0.092903 * 10) / 10;

export const BATCH: DraftListing[] = [
  {
    name: '1870 West',
    tagline: '1, 2 and 3 bedroom apartments in a 30-level tower beside Sarit Centre, Westlands. Rooftop pool and lounges. Sold out by the developer; due Q1 2027.',
    description: `1870 West is a curved 30-level tower at the junction of Lower Kabete, Peponi and Karuna Roads, right beside Sarit Centre. It has 29 levels of homes, with the residents’ pool, gym and lounges on the top level.

The developer’s sales agent, HassConsult, lists every home as sold. Ask us about resales and lettings once owners take their keys.

The homes

${list(
  '1 bedroom, from 47 to 72 sqm',
  '1 bedroom plus, with a home office, from 73 to 91 sqm',
  '2 bedroom, 91 or 97 sqm, with two bathrooms',
  '2 bedroom plus, from 93 to 111 sqm, with both bedrooms en-suite and a cloakroom or study',
  '3 bedroom, 159 sqm, on levels 20 to 28, with a wide curved terrace',
)}

Kitchens have stone worktops and a built-in hob, oven and extractor. Terraces have glass balustrades, and floors are wood-effect porcelain.

Shared spaces

${list(
  'Heated rooftop pool, 15 metres long, with seating',
  'Indoor and outdoor gym and a yoga garden',
  'Double-height residents’ lounge with workspaces and a media room',
  'Home theatre and games room',
  'Courtyard with water features and a firepit',
  'Reception lounge, concierge and car wash',
  'Six high-speed lifts, full generator backup, borehole, CCTV and video intercom',
)}

Completion is planned for the first quarter of 2027.`,
    category: 'APARTMENT', addressLine: 'Lower Kabete Road at Peponi Road, beside Sarit Centre', neighborhood: 'Westlands',
    latitude: -1.25916, longitude: 36.8016126, exactPin: true,
    completion: '2027-03', stage: 'Nearing completion', parking: 'One space for 1 bedroom plus and 2 bedroom homes, two for 3 bedroom homes; shared parking for 1 bedrooms',
    paymentPlans: [],
    features: ['Swimming pool', 'Rooftop pool', 'Gym', 'Yoga garden', 'Residents’ lounge', 'Co-working space', 'Cinema', 'Games room', 'Firepit lounge', 'Landscaped gardens', 'Concierge', 'Elevator', 'Borehole', 'Backup generator', 'CCTV', 'Access control', '24/7 guards', 'Ample parking', 'Car wash'],
    unitFeatures: ['Built-in hob, oven and extractor', 'Stone kitchen worktops', 'Full-height wardrobes', 'Terrace', 'Video intercom', 'Laundry space'],
    areaDescription: 'Sarit Centre is next door and Westgate a short walk away, with restaurants, offices and the Nairobi Expressway close by.',
    units: [
      { name: '1 Bedroom', bedrooms: 1, bathrooms: 1, sqm: sqm(570), description: '506 to 775 sq ft (47 to 72 sqm); 570 sq ft is the most common size.', features: ['Terrace'] },
      { name: '1 Bedroom Plus', bedrooms: 1, bathrooms: 1, sqm: sqm(829), description: '785 to 979 sq ft (73 to 91 sqm), with a home office.', features: ['Study', 'Terrace', 'Parking space'] },
      { name: '2 Bedroom', bedrooms: 2, bathrooms: 2, sqm: sqm(1044), description: '979 or 1,044 sq ft (91 or 97 sqm).', features: ['Terrace', 'Parking space'] },
      { name: '2 Bedroom Plus', bedrooms: 2, bathrooms: 2, sqm: sqm(1194), description: '1,001 to 1,194 sq ft (93 to 111 sqm).', features: ['All en-suite', 'Cloakroom or study', 'Terrace', 'Parking space'] },
      { name: '3 Bedroom', bedrooms: 3, bathrooms: 3, sqm: sqm(1711), description: '1,711 sq ft, on levels 20 to 28.', features: ['Curved terrace', 'Yard', 'Two parking spaces'] },
    ],
    contact: {
      ownerName: 'HassConsult Real Estate', email: 'hello@hassconsult.com', phone: '+254709479000', website: 'https://www.hassconsult.com/1870west',
      about: 'HassConsult is the development consultant and sole selling agent for 1870 West, which is developed by 1870 West Limited. Its other projects include Enaki in Nyari, Ankori in Westlands and Coco in Brookside. Its office is at ABC Place, Waiyaki Way.',
      showContact: true, emailsEnabled: true,
    },
    notes: [
      'SOLD OUT per HassConsult’s own page. Publish only if you have resales or want the page for reference, and set the status to Sold out.',
      'RESALES AND LETTINGS: the developer’s information pack says its company, 1870 West Residences Ltd, has the exclusive right to let and resell homes here. Agree terms with HassConsult before taking any owner’s unit.',
      'LEASE: the pack says the head lease is 46 years 6 months from 1 September 1984, so it would end in early 2031, with an extension applied for. Ask for proof it was granted.',
      'PRICES are blank. Launch prices reported by others were 9.4M for a 1 bedroom and 16.3M for a 2 bedroom.',
      'COMPLETION: Q1 2027 per the developer, so March is a placeholder month. It was first planned for Q4 2025.',
      'TOTAL UNITS: one site says 225; not confirmed, so left blank.',
      'SERVICE CHARGE estimate per month from the pack: 1 bed 10,000, 2 bed 15,000, 3 bed 20,000. Not shown on the page.',
      'SALES LINE in the brochure: 0709 479 479.',
    ],
    sources: ['https://www.hassconsult.com/1870west', 'https://www.hassconsult.com/_files/ugd/1bb245_26b34ee87b954e91a7123d5308cf4c49.pdf', 'https://www.hassconsult.com/_files/ugd/2b71ec_ede51023150f48f9a8ab2fbea0cebb5a.pdf', 'https://goldstay.co.ke/insights/1870-west-westlands-handover-guide'],
  },
  {
    name: 'Santorini Residences',
    tagline: '1, 2 and 3 bedroom apartments and lofts on Lantana Road, Westlands, from KES 9.2M. Indoor sky pool, gym, cinema and supermarket. Planned for 2029.',
    description: `Santorini Residences is a pair of curved towers planned on Lantana Road in Westlands, with a design drawn from the movement of a sail. It has 328 homes, and it brings a supermarket, shops and restaurants into the same building.

The homes

Every home except one 2 bedroom layout (Type C) comes with an X Space, an extra room you can use as a study, guest room or home office.

${list(
  '1 bedroom + X Space, 64 sqm',
  '2 bedroom, from about 85 to 126 sqm in four layouts, most with an X Space',
  '3 bedroom + X Space, from 129 to 133 sqm',
  'Lofts on the 19th floor, from about 99 to 160 sqm, with 6-metre ceilings or a full second floor',
)}

Shared spaces

${list(
  'Temperature-controlled indoor pool and a 671 sqm fitness centre on the 20th floor',
  'Sky garden, sky restaurant and rooftop restaurant',
  'Library, cinema, entertainment room and children’s room',
  'Landscaped courtyard and hotel-style lobby',
  'Supermarket of about 600 sqm and shops on the lower ground floor',
  'Four underground parking levels with 302 bays',
)}

Buying off-plan

A 20% deposit secures a home, with the balance paid monthly, quarterly or twice a year during construction. Completion is planned for December 2029. Parking spaces are sold separately.`,
    category: 'APARTMENT', addressLine: '212 Lantana Road', neighborhood: 'Westlands',
    latitude: -1.2666062, longitude: 36.7963122, exactPin: true,
    priceFrom: 9_200_000, completion: '2029-12', stage: 'Off-plan', numberOfUnits: '328', parking: '302 bays on four underground levels, sold separately',
    paymentPlans: ['20% deposit, balance monthly, quarterly or twice a year'],
    features: ['Swimming pool', 'Indoor heated pool', 'Gym', 'Sky garden', 'Sky restaurant', 'Residents’ lounge', 'Cinema', 'Library', 'Playground', 'Children’s room', 'Landscaped gardens', 'Supermarket', 'Shops on site', 'Concierge', 'Elevator', 'Borehole', 'Backup generator', 'CCTV', '24/7 guards', 'Ample parking'],
    unitFeatures: ['X Space in most homes', 'Large insulated windows', 'Fitted kitchen', 'Balcony in selected homes'],
    areaDescription: 'Lantana Road links Westlands with Rhapta Road and Riverside, a few minutes from the Global Trade Centre, Sarit Centre and Waiyaki Way.',
    units: [
      { name: '1 Bedroom + X Space', bedrooms: 1, bathrooms: 1, sqm: 64, priceFrom: 9_200_000, description: 'Type A. 121 planned.', features: ['X Space'] },
      { name: '2 Bedroom + X Space · Type B', bedrooms: 2, bathrooms: 2, sqm: 101.25, description: '72 planned.', features: ['X Space'] },
      { name: '2 Bedroom + X Space · Type B1', bedrooms: 2, bathrooms: 2, sqm: 101.96, description: '37 planned.', features: ['X Space', '270 degree corner layout', 'En-suite'] },
      { name: '2 Bedroom · Types B2 and C', bedrooms: 2, bathrooms: 2, sqm: 84.6, priceFrom: 12_300_000, description: 'From 84.6 to 126.5 sqm. Type B2 has an X Space and is on floors 5 to 7 and 16 to 18; Type C has none. 44 planned.' },
      { name: '3 Bedroom + X Space', bedrooms: 3, bathrooms: 3, sqm: 129.1, priceFrom: 18_720_000, description: 'Type D, 129.1 to 133.3 sqm. 32 planned.', features: ['X Space'] },
      { name: 'Loft + X Space', bedrooms: 2, bathrooms: 2, sqm: 99.16, priceFrom: 22_810_000, description: '99 to 160 sqm on the 19th floor. Can be arranged with 2, 3 or 4 bedrooms. 22 planned.', features: ['X Space', '6-metre ceilings or full second floor'] },
    ],
    contact: {
      ownerName: 'LOVE HOMES (Olmaa Lands Limited)', email: 'hello@santoriniresidences.com', phone: '+254118666999', website: 'https://santoriniresidences.com',
      about: 'LOVE HOMES is the residential brand of Olmaa Lands Limited, the Kenyan subsidiary of Jiangsu Hetian Construction, a building company founded in Nanjing, China, in 2010. Santorini is its first project in Nairobi.',
      showContact: true, emailsEnabled: true,
    },
    notes: [
      'APPROVAL: the NEMA notice inviting public comment came out on 9 Oct 2026 (Gazette Notice 16189). That is an application, not a licence. Ask for the NEMA licence and county approval before publishing.',
      'WHICH SANTORINI: this is the new Westlands apartments, not the older Santorini Villas in Lavington.',
      'PRICES are from agents; the developer shares its list on request. Two agents (30 Oct and 16 Nov 2026) and Block agree on those used. A third (31 Oct) is higher: 1 bed 9.8M, 3 bed 19.75M, loft 28.75M. Get the official list.',
      '2 BEDROOM PRICE: agents give one "from" price for all 2 bedrooms, so it is on the smallest layouts only. Types B and B1 show as on request.',
      'BATHROOMS: B1 and the 3 bedroom are from an agent’s floor plans. The others are estimates.',
      'UNIT MIX: the NEMA notice says 121 one-beds and 207 two-beds; the developer also lists 3 bedrooms and lofts.',
      'BUILDING: construction was due to start in December 2026, per an agent.',
      'FLOOR PLANS AND BROCHURE: the site has none to download. Ask for the investment pack. Second phone: 0119 999 333.',
    ],
    sources: ['https://santoriniresidences.com/', 'https://santoriniresidences.com/residences', 'https://santoriniresidences.com/project-facts', 'https://santoriniresidences.com/company-profile', 'https://block.ke/property/santorini-residences-westlands-1-4-bed-apartments-lofts/', 'https://realtors.co.ke/property/santorini-residences-westlands-apartments-for-sale/', 'https://gna.co.ke/project/santorini-residences-1-2-and-3-beds-plus-extra-space/', 'https://businessradar.co.ke/nairobi-projects-tracker/'],
  },
];
