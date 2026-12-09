import type { DraftListing } from './batch-1.js';

/** Spectre Residences, Westlands. Read on 9 December 2026 from spectre.ke, the project's own site. */
const list = (...items: string[]) => items.map((i) => `• ${i}`).join('\n');

export const BATCH: DraftListing[] = [
  {
    name: 'Spectre Residences',
    tagline: '1 and 2 bedroom apartments on Westlands Road, from KES 9.7M. Heated infinity pool, sky lounges, cinema, spa and valet parking. 20% down, 36 months to pay.',
    description: `Spectre Residences is a tower of 1 and 2 bedroom apartments on Westlands Road, by AYA Real Estate. It is designed for understated luxury, with an 11th-floor sky terrace, a 21st-floor sky lounge and a heated infinity pool high above the city.

The homes

${list(
  '1 bedroom, 50 sqm, from KES 9,700,000',
  '1 bedroom, 65 sqm, from KES 12,400,000',
  '2 bedroom, 100 sqm, from KES 18,400,000',
)}

Each home has a fitted kitchen and a utility room, with floor-to-ceiling windows over Westlands.

Shared spaces

${list(
  'Heated infinity pool',
  '11th-floor sky terrace and 21st-floor sky lounge',
  'Residents’ lounge, garden lounge and upper-level bar',
  'Private cinema and play lounge',
  'Fitness centre, spa and sauna, yoga and wellness room',
  'Fine dining and a meeting room',
  'Concierge and valet parking',
)}

Buying off-plan

A KES 100,000 reservation fee secures a home, then 20% when the sale agreement is signed and the balance in 36 monthly instalments.`,
    category: 'APARTMENT', addressLine: 'Westlands Road', neighborhood: 'Westlands', researchedOn: '9 Dec 2026',
    latitude: -1.2668, longitude: 36.8112,
    priceFrom: 9_700_000, priceTo: 18_400_000, stage: 'Off-plan', parking: 'Valet parking',
    paymentPlans: ['KES 100,000 reservation fee', '20% on signing the sale agreement', 'Balance over 36 monthly instalments'],
    features: ['Swimming pool', 'Infinity pool', 'Rooftop terrace', 'Residents’ lounge', 'Cinema', 'Gym', 'Spa', 'Sauna', 'Yoga studio', 'Restaurant', 'Meeting rooms', 'Concierge', 'Valet parking', 'Elevator', 'CCTV', '24/7 guards'],
    unitFeatures: ['Fitted kitchen', 'Utility room', 'Floor-to-ceiling windows', 'City views'],
    areaDescription: 'Westlands Road runs between Museum Hill and the heart of Westlands, close to Sarit Centre, Westgate, The Mall, GTC and the Nairobi Expressway, with the Aga Khan, MP Shah and Nairobi hospitals and international schools nearby.',
    units: [
      { name: '1 Bedroom', bedrooms: 1, bathrooms: 1, sqm: 50, priceFrom: 9_700_000 },
      { name: '1 Bedroom Large', bedrooms: 1, bathrooms: 1, sqm: 65, priceFrom: 12_400_000 },
      { name: '2 Bedroom', bedrooms: 2, bathrooms: 2, sqm: 100, priceFrom: 18_400_000 },
    ],
    contact: {
      ownerKind: 'DEVELOPER',
      ownerName: 'AYA Real Estate', email: 'info@ayarealestateltd.com', phone: '+254140000444', website: 'https://www.ayarealestateltd.com',
      about: 'AYA Real Estate builds modern residences in Nairobi with a focus on design, quality and location. Spectre Residences in Westlands is one of its projects.',
      showContact: true, emailsEnabled: true,
    },
    notes: [
      'SALES: Karim Exclusives (karimexclusives.com) is the exclusive sales partner: sales@karimexclusives.com, +254 140 000 700. It is an agency, not the developer.',
      'PRICES are the 3rd-floor prices on the site; its share image says “from KES 8.8M”. Confirm the current list.',
      'RETURNS: the site advertises 10 to 30% yields (Airbnb). Left off the page.',
      'COMPLETION, number of homes and floors are not published (the site mentions 11th and 21st-floor lounges).',
      'BROCHURE: the site’s download button gives no direct file; ask AYA for it.',
      'BATHROOMS for the 2 bedroom are an estimate.',
      'TEAM: structural engineer Metrix Integrated Consultancy LLP; advocates Miller & Company.',
    ],
    sources: ['https://spectre.ke/'],
  },
];
