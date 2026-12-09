import type { DraftListing } from './batch-1.js';

/** Bomexa 6 Towers, Ruiru. Read on 9 December 2026 from Bomexa's own site, its content feed and its brochure. */
const list = (...items: string[]) => items.map((i) => `• ${i}`).join('\n');
const sqm = (sqft: number) => Math.round(sqft * 0.092903 * 10) / 10;

export const BATCH: DraftListing[] = [
  {
    name: 'Bomexa 6 Towers',
    tagline: 'Studios, 1 and 2 bedroom apartments in six towers off Thika Road, Ruiru, from KES 2.99M. Pool, gym, shops and co-working on site. Due December 2029.',
    description: `Bomexa 6 Towers is six apartment towers going up in Ruiru, behind Zetech University and just off the Thika Superhighway. It has studios and 1 and 2 bedroom homes, some offered furnished, with a retail plaza, shops and everyday services on the lower floors.

The homes

${list(
  'Studio, 366 sq ft (34 sqm), from KES 2,995,000',
  '1 bedroom with a balcony, 539 sq ft (50 sqm), from KES 4,850,000',
  '2 bedroom with two bathrooms and a balcony, 808 sq ft (75 sqm), from KES 6,900,000',
)}

Shared spaces

${list(
  'Swimming pool in a landscaped courtyard between the towers',
  'Gym, residents’ lounges and a movie theatre',
  'Co-working space and meeting rooms',
  'Restaurants, a grocery store, mini-mart, butchery and pharmacy',
  'Laundry room',
  'High-speed lifts, uninterrupted water supply and Wi-Fi',
  'Smart access, CCTV, a security control room and guards day and night',
  'Electric car charging and a residents’ shuttle',
)}

Buying off-plan

A 20% deposit secures a home, and the rest is paid over 30 months with no interest. Cash buyers are welcome. Four people can also buy one home together, each paying a share. Handover is planned for December 2029.`,
    category: 'APARTMENT', addressLine: 'Off Thika Superhighway, behind Zetech University', neighborhood: 'Ruiru',
    city: 'Ruiru', county: 'Kiambu County', researchedOn: '9 Dec 2026',
    latitude: -1.155809, longitude: 36.964049, exactPin: true,
    priceFrom: 2_995_000, priceTo: 6_900_000, completion: '2029-12', stage: 'Off-plan',
    paymentPlans: ['20% deposit, balance over 30 months with no interest', 'Cash', 'Group purchase: four buyers share one home'],
    features: ['Swimming pool', 'Gym', 'Residents’ lounge', 'Cinema', 'Co-working space', 'Meeting rooms', 'Restaurant', 'Supermarket', 'Shops on site', 'Pharmacy', 'Laundry', 'Landscaped gardens', 'Elevator', 'Uninterrupted water supply', 'Wi-Fi', 'EV charging', 'Shuttle service', 'CCTV', 'Access control', '24/7 guards', 'Ample parking'],
    unitFeatures: ['Balcony in 1 and 2 bedroom homes', 'Furnished option', 'Open-plan kitchen with island', 'Washing machine space', 'Large windows'],
    areaDescription: 'Ruiru sits on the Thika Superhighway, about 20 minutes from Nairobi CBD and 30 minutes from JKIA by the Eastern Bypass. Zetech University, Kenyatta University and JKUAT are close by, with Carrefour, Naivas, Quickmart, the Rainbow Ruiru Resort and Unicity Mall a few minutes away.',
    units: [
      { name: 'Studio', bedrooms: 0, bathrooms: 1, sqm: sqm(366), priceFrom: 2_995_000, description: '366 sq ft, open plan with a bathroom with a bath.' },
      { name: '1 Bedroom', bedrooms: 1, bathrooms: 1, sqm: sqm(539), priceFrom: 4_850_000, description: '539 sq ft, with a kitchen island, laundry space and balcony.', features: ['Balcony', 'Washing machine space'] },
      { name: '2 Bedroom', bedrooms: 2, bathrooms: 2, sqm: sqm(808), priceFrom: 6_900_000, description: '808 sq ft, with two bathrooms, a kitchen island and balcony.', features: ['Balcony', 'Two bathrooms'] },
    ],
    contact: {
      ownerName: 'Bomexa Ltd', email: 'sales@bomexa.com', phone: '+254746000400', whatsapp: '+254746000400', website: 'https://bomexa.com',
      about: 'Bomexa Ltd is a Kenyan private company, and Bomexa 6 Towers in Ruiru is its first development. Its parent company is Milescoop Ventures Ltd and its chairman is Peter Njagi. Its office is the Bomexa Design Center, 4th floor, 8 Tausi Lane, off Muthithi Road, Nairobi.',
      showContact: true, emailsEnabled: true,
    },
    notes: [
      'PRICES are from Bomexa’s own site data (price table and group plans, updated 20 Nov 2026): 2,995,000 / 4,850,000 / 6,900,000. Its brochure and the text the page shows before loading still say 3.9M / 5.8M / 7.9M. Confirm the current list with Bomexa.',
      'PAYMENT: 20% deposit, then 30 monthly payments, no interest (studio: 599,000 then 79,867 a month). Group buying: four people per home, about 5% deposit each.',
      'RETURNS: Bomexa advertises 9 to 11% yields and 25% growth by completion. Left off the page: e-resi does not promise returns.',
      'DESIGN: the brochure shows an earlier all-white design. The photos used are the newer renders with the Retail Plaza.',
      'PHOTOS: most of Bomexa’s gallery is launch-event pictures of people, so they were left out. The site works photos are from its gallery (April 2026).',
      'NOT PUBLISHED: number of homes, floors, parking and service charge.',
      'APPROVALS: the brochure says the land is titled and held in a project company, approvals are in place and money goes to a bank escrow account. Ask for NCA, NEMA and county approvals before publishing.',
      'CONTACT: second line 0705 333 000; also info@bomexa.com. Office hours Mon to Fri 8 to 6, Sat 9 to 4.',
    ],
    sources: ['https://bomexa.com/', 'https://bomexa.com/about', 'https://bomexa.com/contact', 'https://bomexa.com/site', 'https://api.bomexa.com/api/v1/cms/public/project-overview', 'https://api.bomexa.com/api/v1/cms/public/pricing-table', 'https://api.bomexa.com/api/v1/cms/public/group-units', 'https://drive.google.com/file/d/1UPVRZmIl8jvIazvnjHTHS288nqd8ZqiZ/view'],
  },
];
