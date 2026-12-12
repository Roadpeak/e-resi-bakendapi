import type { DraftListing } from './batch-1.js';

/**
 * Riara Oasis and Metricon Oasis (Oasisquorra Homes, the Avana Oasis
 * developer) and Atreus Brookside (Sunmon Group, the Balkis developer).
 * Read on 12 December 2026 from each project's own site and brochure;
 * Block (block.ke) for completion dates and Atreus prices.
 */
const list = (...items: string[]) => items.map((i) => `• ${i}`).join('\n');
const ON = '12 Dec 2026';

const OASIS_ABOUT = 'Oasisquorra Homes is a Chinese-owned developer building homes in Nairobi: Urban Oasis, Perry West Residency, 108 Riverside, Riara One, City Oasis, Riara Oasis, Metricon Oasis, Mogotio Oasis and Avana Oasis.';

export const BATCH: DraftListing[] = [
  {
    name: 'Riara Oasis Residency',
    tagline: 'Mini 1, 1, 2 and 3 bedroom apartments on Riara Road, from KES 5.5M. Three towers around a heated pool courtyard. Due December 2027.',
    description: `Riara Oasis Residency is three apartment towers arranged around a shared pool courtyard on Riara Road, by the developer of Riara One. It is close to The Junction, leading schools and hospitals, with easy reach of Kilimani, Lavington, Karen and Westlands.

The homes

${list(
  'Mini 1 bedroom, 50 to 52 sqm, KES 5.5M to 6.6M',
  '1 bedroom, 60 to 72 sqm, four layouts, KES 7.7M to 8.8M',
  '2 bedroom, 88 sqm, KES 10.2M to 10.8M',
  '2 bedroom, 104 sqm, KES 11.5M to 12.1M',
  '2 bedroom, 128 sqm, KES 14.2M to 14.8M',
  '3 bedroom, 120 sqm, KES 13.2M to 13.8M',
  '3 bedroom, 135 sqm, KES 15M to 15.6M',
)}

Every home has a balcony, and each comes with its own water purifier.

Shared spaces

${list(
  'Heated swimming pool in the courtyard',
  'Fully equipped gym',
  'Children’s play area',
  'Residents’ lounge and rooftop terrace with barbecue',
  'Conference room',
  'Four levels of parking',
  'High-speed lifts, backup generator, borehole, intercom and CCTV',
)}

Paying for it

20% on signing the letter of offer, then the balance through construction. Completion is planned for December 2027.`,
    category: 'APARTMENT', addressLine: 'Riara Road', neighborhood: 'Lavington', researchedOn: ON,
    latitude: -1.2968, longitude: 36.7790,
    priceFrom: 5_500_000, priceTo: 15_600_000, completion: '2027-12', stage: 'Under construction', parking: 'Four levels of parking',
    paymentPlans: ['20% on signing the letter of offer', 'Balance during construction'],
    features: ['Swimming pool', 'Heated pool', 'Gym', 'Playground', 'Residents’ lounge', 'Rooftop terrace', 'Barbecue area', 'Meeting rooms', 'Elevator', 'Backup generator', 'Borehole', 'Intercom', 'CCTV', '24/7 guards'],
    unitFeatures: ['Balcony', 'Water purifier in every home', 'Laundry area'],
    areaDescription: 'Riara Road runs between Lavington and Kilimani, near The Junction, Riara and Brookhouse schools, Nairobi Hospital and Ngong Road, with easy reach of Karen and Westlands.',
    units: [
      { name: 'Mini 1 Bedroom 50 sqm', bedrooms: 1, bathrooms: 1, sqm: 50, priceFrom: 5_500_000, priceTo: 6_100_000 },
      { name: 'Mini 1 Bedroom 52 sqm', bedrooms: 1, bathrooms: 1, sqm: 52, priceFrom: 6_000_000, priceTo: 6_600_000 },
      { name: '1 Bedroom 60 sqm', bedrooms: 1, bathrooms: 1, sqm: 60, priceFrom: 7_700_000, priceTo: 8_300_000 },
      { name: '1 Bedroom 65 sqm', bedrooms: 1, bathrooms: 1, sqm: 65, priceFrom: 7_900_000, priceTo: 8_500_000 },
      { name: '1 Bedroom 68 sqm', bedrooms: 1, bathrooms: 1, sqm: 68, priceFrom: 8_000_000, description: 'Few left, on the lower floors.' },
      { name: '1 Bedroom 72 sqm', bedrooms: 1, bathrooms: 1, sqm: 72, priceFrom: 8_200_000, priceTo: 8_800_000 },
      { name: '2 Bedroom 88 sqm', bedrooms: 2, sqm: 88, priceFrom: 10_200_000, priceTo: 10_800_000, description: 'Two bedroom suites.' },
      { name: '2 Bedroom 104 sqm', bedrooms: 2, sqm: 104, priceFrom: 11_500_000, priceTo: 12_100_000 },
      { name: '2 Bedroom 128 sqm', bedrooms: 2, sqm: 128, priceFrom: 14_200_000, priceTo: 14_800_000 },
      { name: '3 Bedroom 120 sqm', bedrooms: 3, sqm: 120, priceFrom: 13_200_000, priceTo: 13_800_000 },
      { name: '3 Bedroom 135 sqm', bedrooms: 3, sqm: 135, priceFrom: 15_000_000, priceTo: 15_600_000 },
    ],
    contact: {
      ownerName: 'Oasisquorra Homes (Riara Oasis)', email: 'sales@riaraoasis.co.ke', phone: '+254116333444', website: 'https://www.riaraoasis.co.ke',
      about: OASIS_ABOUT, showContact: true, emailsEnabled: true,
    },
    notes: [
      'PRICES are the project site’s ranges by floor. Block quotes lower, older prices (studio 5.2M, 1 bed 6.9M to 7.7M, 2 bed from 9.7M).',
      'COMPLETION December 2027 and the 20% plan are from Block. The site reads the date from its own database, which we could not reach.',
      'AREA: the site says Riara Road, Kilimani; Block and Oasisquorra’s other sites say Lavington. Filed under Lavington.',
      'NEMA proponent: Riara Oasis Ltd (EIA 2264).',
      'PHOTOS: only the tower render (from Oasisquorra’s Metricon and Avana sites). The project site’s own gallery and floor plans are on a storage host we could not download from; add them from riaraoasis.co.ke.',
      'BATHROOMS for 2 and 3 bedroom homes are not published.',
    ],
    sources: ['https://www.riaraoasis.co.ke/', 'https://metricon.co.ke/', 'https://block.ke/property/studios1-2-3-bedroom-apartments-for-sale-in-lavington-at-riara-oasis/'],
  },
  {
    name: 'Metricon Oasis',
    tagline: '1, 2 and 3 bedroom apartments on Mbaazi Road, Lavington, from KES 6.5M. Three 17-floor towers, heated pool, clubhouse. Due December 2027.',
    description: `Metricon Oasis is three 17-floor towers on a 1.1-acre gated site on Mbaazi Road, Lavington, by Oasisquorra Homes. It is minutes from Valley Arcade and The Junction, schools and hospitals, with Westlands and the city centre close by.

The homes

${list(
  '1 bedroom, 60 sqm, from KES 6,500,000',
  '1 bedroom, 65 to 70 sqm, from KES 7,000,000',
  '2 bedroom, 85 sqm, from KES 9,200,000',
  '2 bedroom, 90 or 95 sqm, from KES 9,500,000',
  '2 bedroom, 110 sqm, from KES 13,000,000',
  '3 bedroom, 115 sqm, from KES 13,500,000',
  '3 bedroom, 145 sqm, from KES 16,500,000',
)}

Homes come with fitted burners, a water purifier and a water heater.

Shared spaces

${list(
  'Heated swimming pool',
  'Clubhouse and library',
  'Fully equipped gym',
  'Children’s play court',
  'More than 420 parking spaces, with electric car charging',
  'Borehole, full backup generator and CCTV',
)}

Paying for it

20% deposit, then flexible instalments until completion in December 2027.`,
    category: 'APARTMENT', addressLine: 'Mbaazi Road', neighborhood: 'Lavington', researchedOn: ON,
    latitude: -1.2803, longitude: 36.7712,
    priceFrom: 6_500_000, priceTo: 16_500_000, completion: '2027-12', stage: 'Under construction', parking: 'More than 420 spaces',
    paymentPlans: ['20% deposit', 'Balance in flexible instalments until completion'],
    features: ['Swimming pool', 'Heated pool', 'Clubhouse', 'Library', 'Gym', 'Playground', 'EV charging', 'Ample parking', 'Gated community', 'Borehole', 'Backup generator', 'Elevator', 'CCTV', '24/7 guards'],
    unitFeatures: ['Fitted burners', 'Water purifier', 'Water heater', 'Balcony'],
    areaDescription: 'Mbaazi Road is a quiet, leafy road in Lavington, minutes from Valley Arcade, The Junction, top schools and hospitals, with Westlands and the city centre a short drive away.',
    units: [
      { name: '1 Bedroom 60 sqm', bedrooms: 1, bathrooms: 1, sqm: 60, priceFrom: 6_500_000 },
      { name: '1 Bedroom 65–70 sqm', bedrooms: 1, bathrooms: 1, sqm: 65, priceFrom: 7_000_000, description: '65, 68 and 70 sqm layouts.' },
      { name: '2 Bedroom 85 sqm', bedrooms: 2, sqm: 85, priceFrom: 9_200_000 },
      { name: '2 Bedroom 90–95 sqm', bedrooms: 2, sqm: 90, priceFrom: 9_500_000, description: '90 and 95 sqm layouts.' },
      { name: '2 Bedroom 110 sqm', bedrooms: 2, sqm: 110, priceFrom: 13_000_000 },
      { name: '3 Bedroom 115 sqm', bedrooms: 3, sqm: 115, priceFrom: 13_500_000 },
      { name: '3 Bedroom 145 sqm', bedrooms: 3, sqm: 145, priceFrom: 16_500_000 },
    ],
    contact: {
      ownerName: 'Oasisquorra Homes (Metricon Oasis)', email: 'metriconoasis@gmail.com', phone: '+254114777888', website: 'https://metricon.co.ke',
      about: OASIS_ABOUT, showContact: true, emailsEnabled: true,
    },
    notes: [
      'PRICES: the site’s table starts at 6.5M; its text says “from KES 7.6 million”. Table used.',
      'SITE has leftover template text (a restaurant menu) under its amenities; ignore it if a buyer mentions it.',
      'FLOOR PLANS A1–C4 are the site’s; it does not say which size each is.',
      'BATHROOMS for 2 and 3 bedroom homes are not published.',
      'EMAIL is a gmail address published on the site.',
    ],
    sources: ['https://metricon.co.ke/', 'https://www.avana.co.ke/'],
  },
  {
    name: 'Atreus Brookside',
    tagline: '1, 2 and 3 bedroom apartments on Brookside Grove, Westlands, from KES 8.5M. Rooftop infinity pool, sauna, café and mini mart. Due June 2027.',
    description: `Atreus Brookside is an apartment tower on Brookside Grove in Westlands, by Sunmon Group Properties. A rooftop garden and infinity pool look out over Brookside, and the malls and offices of Westlands are minutes away.

The homes

${list(
  '1 bedroom, 65 sqm, from KES 8,500,000',
  '1 bedroom with study, 73 sqm, from KES 9,500,000',
  '2 bedroom compact, 88 sqm, from KES 11,500,000',
  '2 bedroom, 101 sqm, from KES 13,000,000',
  '2 bedroom plus, 105 sqm, every bedroom with a balcony, from KES 13,500,000',
  '2 bedroom with study, 112 sqm, from KES 14,500,000',
  '2 bedroom with DSQ, 132 sqm, three balconies, from KES 16,500,000',
  '3 bedroom with DSQ, 169 sqm, 2.4-metre balcony and detached DSQ, from KES 22,500,000',
)}

Every home has an open-plan kitchen and its own laundry room.

Shared spaces

${list(
  'Rooftop garden, lounge and infinity pool',
  'Fully equipped gym and sauna',
  'Game room and kids’ activity area',
  'Café and mini mart',
  'Grand entrance hall and relaxation areas',
  'High-speed lifts, backup generator, borehole, intercom and 24/7 security',
)}

Completion is planned for June 2027.`,
    category: 'APARTMENT', addressLine: 'Brookside Grove', neighborhood: 'Westlands', researchedOn: ON,
    latitude: -1.2593, longitude: 36.7955,
    priceFrom: 8_500_000, priceTo: 22_500_000, completion: '2027-06', stage: 'Under construction',
    paymentPlans: [],
    features: ['Swimming pool', 'Infinity pool', 'Rooftop terrace', 'Gym', 'Sauna', 'Games room', 'Playground', 'Café', 'Minimart', 'Residents’ lounge', 'Ample parking', 'Elevator', 'Backup generator', 'Borehole', 'Intercom', 'CCTV', '24/7 guards'],
    unitFeatures: ['Open-plan kitchen', 'Laundry room', 'Balcony', 'En-suite main bedroom in 2 bedroom homes'],
    areaDescription: 'Brookside Grove is a quiet road in Westlands’ Brookside area, minutes from Westgate, Sarit Centre, the Westlands offices and the Nairobi Expressway.',
    units: [
      { name: '1 Bedroom', bedrooms: 1, bathrooms: 1, sqm: 65, priceFrom: 8_500_000, description: 'An unusually large bedroom with a relaxation corner.' },
      { name: '1 Bedroom + Study', bedrooms: 1, bathrooms: 1, sqm: 73, priceFrom: 9_500_000 },
      { name: '2 Bedroom Compact', bedrooms: 2, bathrooms: 2, sqm: 88, priceFrom: 11_500_000 },
      { name: '2 Bedroom', bedrooms: 2, bathrooms: 2, sqm: 101, priceFrom: 13_000_000 },
      { name: '2 Bedroom Plus', bedrooms: 2, bathrooms: 2, sqm: 105, priceFrom: 13_500_000, description: 'Every bedroom has a balcony.' },
      { name: '2 Bedroom + Study', bedrooms: 2, bathrooms: 2, sqm: 112, priceFrom: 14_500_000 },
      { name: '2 Bedroom + DSQ', bedrooms: 2, bathrooms: 2, sqm: 132, priceFrom: 16_500_000, description: 'Three balconies; DSQ off the laundry balcony.' },
      { name: '3 Bedroom + DSQ', bedrooms: 3, sqm: 169, priceFrom: 22_500_000, description: '2.4-metre balcony and a detached DSQ with its own bathroom.' },
    ],
    contact: {
      ownerName: 'Sunmon Group Properties (Atreus Brookside)', email: 'tina@atreusbrookside.com', phone: '+254769777666', website: 'https://www.atreusbrookside.com',
      about: 'Sunmon Group Properties develops residences in Nairobi, including Atreus Brookside, Balkis Residences Riverside, Sky Vally Residences and Lesto Residences.',
      showContact: true, emailsEnabled: true,
    },
    notes: [
      'PRICES and completion (June 2027) are from Block; the project site gives sizes and features only. Sizes are gross.',
      'PHONE: the site gives +254 769 777 666, the brochure +254 768 999 000.',
      'PAYMENT PLAN not published (Block: “staged off-plan structure”).',
      'BATHROOMS for the 3 bedroom are not given.',
    ],
    sources: ['https://www.atreusbrookside.com/', 'https://www.atreusbrookside.com/_files/ugd/d6465f_ca2f59b05809479fb3b94495473db58c.pdf', 'https://block.ke/property/3-bedroom-apartments-for-sale-at-atreus-brookside-westlands/'],
  },
];
