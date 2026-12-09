import type { DraftRental } from './batch-1.js';

/**
 * Rentals, read on 9 December 2026 from the letting party's own site.
 * Mi Vida lets homes in estates it built (developer). VAAL lets homes for
 * their owners (agency): it is not the developer of these buildings.
 * No portals (BuyRentKenya, Property24, Block) are used as owner contacts.
 */
const list = (...items: string[]) => items.map((i) => `• ${i}`).join('\n');
const ON = '9 Dec 2026';

const MI_VIDA = {
  ownerKind: 'DEVELOPER' as const,
  ownerName: 'Mi Vida Homes', email: 'info@mividahomes.com', phone: '+254722123000', whatsapp: '+254748588488', website: 'https://mividahomes.com',
  about: 'Mi Vida Homes builds and lets apartments around Nairobi, including Amaiya and 237 at Garden City and the KEZA estates in Riruta and Ruaka. Its office is at the Business Park, Garden City, off Exit 7 of the Thika Superhighway.',
  showContact: true, emailsEnabled: true,
};
const VAAL = {
  ownerKind: 'AGENCY' as const,
  ownerName: 'VAAL Real Estate', email: 'info@vaal.co.ke', phone: '+254725111444', whatsapp: '+254725111444', website: 'https://vaal.co.ke',
  about: 'VAAL Real Estate is a property agency that sells, lets and manages homes in Nairobi, with offices in Kenya, Uganda, Ghana and Turkey. Its office is at Keystone Park, 95 Riverside Drive.',
  showContact: true, emailsEnabled: true,
};

const MI_VIDA_RENT_NOTE = 'RENTS are Mi Vida’s published guide (“figures are estimates”). Ask which homes are free now and update the units before publishing.';

export const BATCH: DraftRental[] = [
  {
    kind: 'RENT',
    name: 'Amaiya, Garden City',
    tagline: '1 and 2 bedroom duplexes and 3 bedroom homes with a DSQ to rent at Garden City, Thika Road, from KES 89,000. Heated pool, gym and a 1-acre park.',
    description: `Amaiya is Mi Vida’s completed estate at Garden City on the Thika Superhighway, with homes around a landscaped one-acre park. It is built to the IFC EDGE green standard.

Homes to rent

${list(
  '1 bedroom duplex, 72 sqm, from KES 89,000 a month',
  '2 bedroom duplex, 96 sqm, from KES 119,000 a month',
  '3 bedroom with DSQ, 115 sqm, from KES 129,000 a month',
)}

Shared spaces

${list(
  'Heated swimming pool and clubhouse',
  'Commercial-size indoor gym and a yoga deck',
  'One-acre park with botanical gardens and a jogging track',
  'Multi-purpose sports court and children’s play area',
  'Barbecue deck with a fitted kitchen',
)}

Garden City mall, offices and the Thika Superhighway are at the gate; the Expressway is about 20 minutes away and the CBD about 30.`,
    category: 'APARTMENT', neighborhood: 'Garden City', researchedOn: ON,
    latitude: -1.2318, longitude: 36.8782,
    furnishing: 'UNFURNISHED',
    features: ['Swimming pool', 'Gym', 'Clubhouse', 'Jogging track', 'Sports court', 'Playground', 'Landscaped gardens', 'Barbecue area', 'Elevator', 'Secure parking', '24/7 guards'],
    units: [
      { label: '1 Bedroom Duplex', unitType: '1 Bedroom Duplex', bedrooms: 1, bathrooms: 1, sqm: 72, pricePerMonth: 89_000 },
      { label: '2 Bedroom Duplex', unitType: '2 Bedroom Duplex', bedrooms: 2, bathrooms: 2, sqm: 96, pricePerMonth: 119_000 },
      { label: '3 Bedroom + DSQ', unitType: '3 Bedroom + DSQ', bedrooms: 3, bathrooms: 3, sqm: 115, pricePerMonth: 129_000, features: ['DSQ'] },
    ],
    contact: MI_VIDA,
    notes: [MI_VIDA_RENT_NOTE, 'BATHROOMS are estimates.', 'MAP PIN is at Garden City, not the block.'],
    sources: ['https://mividahomes.com/rent/', 'https://mividahomes.com/developments/amaiya-block-c/'],
  },
  {
    kind: 'RENT',
    name: 'KEZA Riruta',
    tagline: 'Studios, 1 and 2 bedroom apartments to rent at KEZA Riruta, off Naivasha Road, from KES 19,500. Pool, clubhouse and gardens around a 400-year-old fig tree.',
    description: `KEZA Riruta is Mi Vida’s completed estate on 4.5 acres, 100 metres from the Ndwaru and Naivasha Road junction. At its heart is Mugumo Park, around a 400-year-old fig tree, where residents gather for movie nights and children play.

Homes to rent

${list(
  'Standard studio, from KES 19,500 a month',
  'Premium studio, from KES 22,500 a month',
  '1 bedroom, from KES 39,000 a month',
  '2 bedroom, from KES 49,000 a month',
)}

Shared spaces

${list(
  'Swimming pool and clubhouse',
  'Mugumo Park and botanical gardens',
  'Children’s play area',
  'Security day and night',
)}

Naivas Riruta, Lenana School, Junction Mall, Lavington Mall and the Ngong Road Forest are a short drive away.`,
    category: 'APARTMENT', neighborhood: 'Riruta', researchedOn: ON,
    latitude: -1.2866, longitude: 36.7312,
    furnishing: 'UNFURNISHED',
    features: ['Swimming pool', 'Clubhouse', 'Landscaped gardens', 'Playground', '24/7 guards', 'Elevator', 'Secure parking'],
    units: [
      { label: 'Standard Studio', unitType: 'Studio', bedrooms: 0, bathrooms: 1, pricePerMonth: 19_500 },
      { label: 'Premium Studio', unitType: 'Premium Studio', bedrooms: 0, bathrooms: 1, pricePerMonth: 22_500 },
      { label: '1 Bedroom', unitType: '1 Bedroom', bedrooms: 1, bathrooms: 1, pricePerMonth: 39_000 },
      { label: '2 Bedroom', unitType: '2 Bedroom', bedrooms: 2, bathrooms: 1, pricePerMonth: 49_000 },
    ],
    contact: MI_VIDA,
    notes: [MI_VIDA_RENT_NOTE, 'SIZES are not published. Bathrooms are estimates.', 'Phase 1 has 154 homes, handed over in 2025; Phase 2 is selling.', 'MAP PIN is near the Naivasha Road junction, not the block.'],
    sources: ['https://mividahomes.com/rent/', 'https://mividahomes.com/developments/keza-riruta-phase-1/'],
  },
  {
    kind: 'RENT',
    name: '237 Garden City',
    tagline: 'Studios, 1 and 2 bedroom apartments to rent at 237 Garden City, Thika Road, from KES 25,000, beside Garden City Mall and its offices.',
    description: `237 Garden City is Mi Vida’s completed block inside Garden City, a short walk from the mall, offices and the Thika Superhighway, with easy commutes to Gigiri, Kasarani, Westlands and the CBD.

Homes to rent

${list(
  'Standard studio, from KES 25,000 a month',
  'Premium studio, from KES 30,000 a month',
  '1 bedroom, 40 sqm, from KES 45,000 a month',
  '2 bedroom, 60 sqm, from KES 55,000 a month',
)}

Shared spaces

${list(
  'Children’s play area',
  'Secure parking',
  'High-speed lifts',
  'Backup generator and security day and night',
)}`,
    category: 'APARTMENT', neighborhood: 'Garden City', researchedOn: ON,
    latitude: -1.2329, longitude: 36.8794,
    furnishing: 'UNFURNISHED',
    features: ['Playground', 'Secure parking', 'Elevator', 'Backup generator', '24/7 guards'],
    units: [
      { label: 'Standard Studio', unitType: 'Studio', bedrooms: 0, bathrooms: 1, pricePerMonth: 25_000 },
      { label: 'Premium Studio', unitType: 'Premium Studio', bedrooms: 0, bathrooms: 1, pricePerMonth: 30_000 },
      { label: '1 Bedroom', unitType: '1 Bedroom', bedrooms: 1, bathrooms: 1, sqm: 40, pricePerMonth: 45_000 },
      { label: '2 Bedroom', unitType: '2 Bedroom', bedrooms: 2, bathrooms: 1, sqm: 60, pricePerMonth: 55_000 },
    ],
    contact: MI_VIDA,
    notes: [MI_VIDA_RENT_NOTE, 'BATHROOMS are estimates.', 'MAP PIN is at Garden City, not the block.'],
    sources: ['https://mividahomes.com/rent/', 'https://mividahomes.com/developments/237-garden-city-phase-1/'],
  },
  {
    kind: 'RENT',
    name: 'Wilma Towers',
    tagline: 'Furnished, serviced studios, 1 and 2 bedroom apartments to rent on Elgeyo Marakwet Road, Kilimani, from KES 115,000 with Wi-Fi, cleaning and bills included.',
    description: `Wilma Towers is a residential tower on Elgeyo Marakwet Road in Kilimani, with furnished and serviced homes let through VAAL Real Estate. A management office is on site.

Homes to rent

${list(
  'Furnished studio, from KES 115,000 a month',
  'Furnished 1 bedroom, from KES 135,000 a month',
  'Furnished 2 bedroom with two bathrooms, from KES 180,000 a month',
)}

Rent includes unlimited Wi-Fi, cleaning twice a week, water, cooking gas and electricity. Kitchens come with an oven, cooker and hood, and homes have fitted wardrobes, a laundry area and balconies.

Shared spaces

${list(
  'Heated swimming pool and jogging track',
  'Fully equipped gym, sauna and steam room',
  'Indoor and outdoor residents’ lounges',
  'Outdoor barbecue area',
  'Full backup generator',
)}`,
    category: 'APARTMENT', neighborhood: 'Kilimani', researchedOn: ON,
    latitude: -1.2908, longitude: 36.7863,
    furnishing: 'FURNISHED', minLeaseTerm: 1,
    features: ['Swimming pool', 'Jogging track', 'Gym', 'Sauna', 'Steam room', 'Residents’ lounge', 'Barbecue area', 'Wi-Fi', 'Cleaning service', 'Backup generator', 'Elevator', 'Secure parking', 'CCTV'],
    units: [
      { label: 'Furnished Studio', unitType: 'Studio', bedrooms: 0, bathrooms: 1, pricePerMonth: 115_000 },
      { label: 'Furnished 1 Bedroom', unitType: '1 Bedroom', bedrooms: 1, bathrooms: 1, pricePerMonth: 135_000 },
      { label: 'Furnished 2 Bedroom', unitType: '2 Bedroom', bedrooms: 2, bathrooms: 2, pricePerMonth: 180_000 },
    ],
    contact: VAAL,
    notes: [
      'AGENCY: VAAL lets these homes for their owners. The developer of Wilma Towers is not named; do not list VAAL as the developer.',
      'RENTS from VAAL’s listings (studios 115,000 and 120,000 on different floors). Ask what is free now.',
      'LEASE: minimum term set to 1 month as these are serviced; confirm with VAAL.',
      'MAP PIN is on Elgeyo Marakwet Road, not the building.',
    ],
    sources: ['https://vaal.co.ke/wilma-towers/', 'https://vaal.co.ke/apartments/wilma-towers-fully-furnished-2-bedroom-apartment-to-let/', 'https://vaal.co.ke/apartments/wilma-towers-fully-furnished-bedroom-apartment-to-let/', 'https://vaal.co.ke/apartments/wilma-towers-fully-furnished-and-serviced-studio-to-let/'],
  },
  {
    kind: 'RENT',
    name: 'Moon Valley Apartments',
    tagline: '2 and 3 bedroom apartments to rent in Kileleshwa, all en-suite, from KES 95,000. Heated pool, gym, games room and play area.',
    description: `Moon Valley Apartments is a newly completed building in Kileleshwa with 2 and 3 bedroom homes let through VAAL Real Estate.

Homes to rent

${list(
  '2 bedroom, two bathrooms, from KES 95,000 a month',
  '3 bedroom, three bathrooms, from KES 165,000 a month',
)}

Bedrooms are en-suite, kitchens are fully fitted and homes come with parking and balconies.

Shared spaces

${list(
  'Heated swimming pool',
  'Fully equipped gym and games room',
  'Children’s play area',
  'Barbecue area and outdoor lounge',
  'High-speed lifts and basement parking',
)}`,
    category: 'APARTMENT', neighborhood: 'Kileleshwa', researchedOn: ON,
    latitude: -1.2786, longitude: 36.7853,
    furnishing: 'UNFURNISHED',
    features: ['Swimming pool', 'Gym', 'Games room', 'Playground', 'Barbecue area', 'Residents’ lounge', 'Elevator', 'Secure parking', 'CCTV'],
    units: [
      { label: '2 Bedroom', unitType: '2 Bedroom', bedrooms: 2, bathrooms: 2, pricePerMonth: 95_000 },
      { label: '3 Bedroom', unitType: '3 Bedroom', bedrooms: 3, bathrooms: 3, pricePerMonth: 165_000 },
    ],
    contact: VAAL,
    notes: [
      'AGENCY: VAAL lets these homes; the developer is not named. Do not list VAAL as the developer.',
      'ADDRESS: VAAL gives only “Kileleshwa”. Ask for the road.',
      'SIZES are not published.',
      'MAP PIN is in Kileleshwa, not the building.',
    ],
    sources: ['https://vaal.co.ke/apartments/moonvalley-apartments-kileleshwa-2-bedroom-apartment-for-rent/', 'https://vaal.co.ke/apartments/moonvalley-apartments-kileleshwa-3-bedroom-apartment-for-rent/'],
  },
  {
    kind: 'RENT',
    name: '5 Bedroom Villa off Othaya Road, Lavington',
    tagline: 'A 5 bedroom villa to rent off Othaya Road, Lavington, near Valley Arcade, for KES 250,000 a month. All en-suite, with a DSQ and ample parking.',
    description: `An unfurnished five-bedroom villa in a gated compound off Othaya Road in Lavington, near Valley Arcade, let through VAAL Real Estate.

The home

${list(
  'Five bedrooms, all with their own bathrooms',
  'Living room with a fireplace and parquet floors',
  'Fitted kitchen with built-in oven',
  'Detached staff quarters',
  'Ample parking',
)}

Security is on site day and night, with CCTV. Rent is KES 250,000 a month.`,
    category: 'VILLA', neighborhood: 'Lavington', researchedOn: ON,
    latitude: -1.2829, longitude: 36.7695, hideExactLocation: true,
    furnishing: 'UNFURNISHED',
    features: ['DSQ', 'Gated community', 'CCTV', '24/7 guards', 'Ample parking', 'Fireplace'],
    units: [
      { label: '5 Bedroom Villa', unitType: '5 Bedroom Villa', bedrooms: 5, bathrooms: 5, pricePerMonth: 250_000, features: ['DSQ'] },
    ],
    contact: VAAL,
    notes: [
      'AGENCY: VAAL lets this house for its owner. Exact spot hidden publicly until a tenant gets in touch.',
      'SIZE and plot not published.',
    ],
    sources: ['https://vaal.co.ke/apartments/lavington-5-bedroom-villa-for-rent/'],
  },
];
