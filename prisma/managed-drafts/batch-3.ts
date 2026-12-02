import type { DraftListing } from './batch-1.js';

/**
 * 88 Nairobi, Upper Hill. Priced in US dollars, as the developer sells it.
 * Everything here is from the developer's own site, read on 2 December 2026.
 */
const list = (...items: string[]) => items.map((i) => `• ${i}`).join('\n');

export const BATCH: DraftListing[] = [
  {
    name: '88 Nairobi',
    tagline: 'Furnished studios to 3 bedroom Sky Suites in a 47-floor Upper Hill tower, from USD 175,000. Indoor pool, spa and club lounge. Ready July 2027.',
    description: `88 Nairobi is a 47-floor tower of serviced residences by Lordship Africa, on the corner of Bishop’s Road and 4th Ngong Avenue in Upper Hill. The structure has reached its full height and the interiors are being fitted out. Homes up to the Sky Suites are sold furnished, and every room faces north or south to stay cooler through the day.

The homes

${list(
  'Executive, floors 10 to 32: studios of about 33 sqm, 1 bedrooms of 48 to 66 sqm and 2 bedrooms of 99 to 102 sqm',
  'Executive Plus, floors 34 to 38: 1 and 2 bedrooms with air conditioning, full-height windows, higher-grade finishes and a dedicated parking space',
  'Sky Suites, floors 33 and 39 to 41: 2 and 3 bedrooms of 126 to 201 sqm, all en-suite, with two balconies, a jacuzzi and two parking bays',
  'Three penthouses at the top of the tower, sold unfurnished. Ask for details',
)}

Every Executive and Executive Plus home has a washer and dryer. Sizes are gross and include balconies.

Shared spaces

${list(
  '21-metre heated indoor pool and sunset terrace on floor 34',
  '24-hour gym, spa suites with sauna and steam, and a salon',
  '88 Club Lounge on floor 33',
  'Two restaurants, three bars, a coffee bar and a residents’ market',
  'Co-working, a business centre and six meeting rooms',
  'Gardens with fire pits, a yoga garden and a children’s play area',
  '24-hour reception and valet, seven high-speed lifts, full backup power and a borehole',
)}

Living in it or letting it

Owners can live in their home with the services they choose, let it through the tower’s management company, or place selected homes in a managed rental pool.

Buying

A reservation fee of USD 1,000 secures an Executive or Executive Plus home, and USD 10,000 a Sky Suite or penthouse. The fee is non-refundable, so have your advocate read the documents first. The payment plan is agreed with the sales team and written into the sale agreement. Completion is anticipated for July 2027 and may change.`,
    category: 'APARTMENT', currency: 'USD',
    addressLine: 'Corner of Bishop’s Road and 4th Ngong Avenue', neighborhood: 'Upper Hill',
    latitude: -1.2927685, longitude: 36.8075875, exactPin: true,
    priceFrom: 175_000, priceTo: 2_750_000, completion: '2027-07', stage: 'Nearing completion', numberOfUnits: '300+', parking: '500 spaces with 24-hour valet',
    paymentPlans: ['Reservation fee, then a payment plan agreed in the sale agreement'],
    features: ['Swimming pool', 'Indoor heated pool', 'Gym', 'Spa', 'Sauna', 'Steam room', 'Salon', 'Residents’ lounge', 'Club lounge', 'Restaurant', 'Bar', 'Café', 'Convenience store', 'Co-working space', 'Meeting room', 'Event hall', 'Yoga garden', 'Playground', 'Landscaped gardens', 'Rooftop terrace', 'Concierge', 'Valet parking', 'EV charging', 'Elevator', 'Borehole', 'Backup generator', 'Solar power', 'CCTV', 'Access control', '24/7 guards', 'Ample parking'],
    unitFeatures: ['Sold furnished', 'Washer and dryer', 'Fitted kitchen with appliances', 'Built-in wardrobes', 'Acoustic glass', 'App-controlled access', 'Sprinklers and smoke detectors'],
    areaDescription: 'Upper Hill is home to hospitals, banks, embassies and international offices. The Nairobi Hospital is 0.8 km away, and Uhuru Highway and the Nairobi Expressway are close by.',
    units: [
      { name: 'Executive Studio', bedrooms: 0, bathrooms: 1, sqm: 33, priceFrom: 175_000, description: 'Floors 12, 17 and 23.', features: ['Furnished', 'Washer and dryer'] },
      { name: 'Executive 1 Bedroom', bedrooms: 1, bathrooms: 1, sqm: 48, priceFrom: 190_000, description: '48 to 51 sqm, floors 11 to 32.', features: ['Furnished', 'Washer and dryer'] },
      { name: 'Executive Larger 1 Bedroom', bedrooms: 1, bathrooms: 1, sqm: 66, priceFrom: 223_580, description: 'Floors 11 to 25.', features: ['Furnished', 'Washer and dryer', 'Balcony'] },
      { name: 'Executive 2 Bedroom', bedrooms: 2, bathrooms: 2, sqm: 99, priceFrom: 281_400, description: '99 to 102 sqm, floors 11 to 32.', features: ['Furnished', 'Washer and dryer', 'Balcony'] },
      { name: 'Executive Plus 1 Bedroom', bedrooms: 1, bathrooms: 1, sqm: 48, priceFrom: 307_200, description: '48 to 51 sqm, floors 34 to 38.', features: ['Furnished', 'Air conditioning', 'Dedicated parking'] },
      { name: 'Executive Plus 2 Bedroom', bedrooms: 2, bathrooms: 2, sqm: 99, priceFrom: 481_669, description: '99 to 102 sqm, floors 35 to 38.', features: ['Furnished', 'Air conditioning', 'Dedicated parking', 'Balcony'] },
      { name: 'Executive Plus 2 Bedroom Split', bedrooms: 2, bathrooms: 2, sqm: 98, priceFrom: 493_486, description: 'A bedroom suite on each side of the living space, floors 35 to 38.', features: ['Furnished', 'Air conditioning', 'Dedicated parking', 'Balcony'] },
      { name: 'Ruby Sky Suite', bedrooms: 2, bathrooms: 2, sqm: 126, priceFrom: 1_850_000, priceTo: 2_500_000, description: 'Floors 39 and 40; from USD 2,500,000 on floor 41.', features: ['All en-suite', 'Two balconies', 'Jacuzzi', 'Two parking bays'] },
      { name: 'Emerald Sky Suite', bedrooms: 3, bathrooms: 3, sqm: 172, priceFrom: 2_250_000, priceTo: 2_750_000, description: 'Floors 39 and 40; from USD 2,750,000 on floor 41.', features: ['All en-suite', 'Two balconies', 'Jacuzzi', 'Two parking bays'] },
      { name: 'Sapphire Sky Suite', bedrooms: 3, bathrooms: 3, sqm: 198, priceFrom: 2_250_000, priceTo: 2_750_000, description: 'Floors 33, 39 and 40; from USD 2,750,000 on floor 41.', features: ['All en-suite', 'Two balconies', 'Jacuzzi', 'Two parking bays'] },
      { name: 'Diamond Sky Suite', bedrooms: 3, bathrooms: 3, sqm: 201, priceFrom: 2_250_000, priceTo: 2_750_000, description: 'Floors 33, 39 and 40; from USD 2,750,000 on floor 41.', features: ['All en-suite', 'Two balconies', 'Jacuzzi', 'Two parking bays'] },
    ],
    contact: {
      ownerName: 'Lordship Africa', email: 'sales@88nairobi.com', phone: '+254712288888', whatsapp: '+254712288888', website: 'https://88nairobi.com',
      about: 'Lordship Africa has worked in Kenya since 2007 and is part of Lordship EU, a developer with offices in Prague and Bratislava. The registered company for the tower is Eighty Eight Nairobi Limited.',
      showContact: true, emailsEnabled: true,
    },
    notes: [
      'APPROVED AGENTS: the developer tells buyers to use only agents on its approved list, who work from its official price list. Ask to be approved, and for permission to list and use the images, BEFORE publishing.',
      'PRICES are in US dollars, from the developer’s site on 2 Dec 2026. Older agent pages show other figures.',
      'STUDIOS: the site says three remain, on floors 12, 17 and 23.',
      'COMPLETION: July 2027 per the developer. Press reports said Q4 2026, and the original target was 2023, so expect buyers to ask.',
      'PENTHOUSES are only in the text, because bedroom counts are not published. East Wing USD 6,000,000, West Wing USD 6,500,000, Regal on request.',
      'SIZES of the standard 1 and 2 bedrooms are ranges; the smaller figure is used. Bathrooms are from the plans, or "all en-suite" for Sky Suites, without the guest cloakroom.',
      'SALES CLAIM left out: "Africa’s tallest high-end residential building".',
      'BROCHURE: the site has no file to download. Ask sales. It also has 360 tours you could ask to use.',
    ],
    sources: ['https://88nairobi.com/residences/', 'https://88nairobi.com/residences/floor-plans/', 'https://88nairobi.com/residences/sky-suites/', 'https://88nairobi.com/residences/penthouse/', 'https://88nairobi.com/buying/', 'https://88nairobi.com/life-inside/', 'https://88nairobi.com/progress/', 'https://thekenyatimes.com/latest-kenya-times-news/nairobis-88-tower-delay/'],
  },
];
