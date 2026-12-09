import type { DraftListing } from './batch-1.js';

/**
 * Ten developments across Ruaka, Tatu City, Limuru Road, Karen, Lavington,
 * Westlands and Kilimani. Read on 9 December 2026: each developer's own site
 * or brochure first, Block (block.ke) project sheets second.
 */
const list = (...items: string[]) => items.map((i) => `• ${i}`).join('\n');
const ON = '9 Dec 2026';

const MI_VIDA = {
  ownerName: 'Mi Vida Homes', email: 'info@mividahomes.com', phone: '+254722123000', whatsapp: '+254748588488', website: 'https://mividahomes.com',
  about: 'Mi Vida Homes builds apartments for sale around Nairobi, including the KEZA estates in Riruta and Ruaka, Amaiya and Zena Park at Garden City, and 237 Lulu. Its office is on the 1st floor of the Business Park at Garden City, off Exit 7 of the Thika Superhighway.',
  showContact: true, emailsEnabled: true,
};
const TATU = {
  ownerName: 'Tatu City (Rendeavour)', email: 'JabaliSales@tatucity.com', phone: '+254709441111', website: 'https://www.tatucity.com',
  about: 'Tatu City is a 5,000-acre new city in Ruiru, Kiambu County, owned and developed by Rendeavour, a city builder working in several African countries. It has homes, schools, offices, factories and the Tatu Wildlife Sanctuary.',
  showContact: true, emailsEnabled: true,
};
const UNITY = {
  ownerName: 'Unity Homes', email: 'sales@unityhomes.co.ke', phone: '+254701550550', website: 'https://unityhomes.co.ke',
  about: 'Unity Homes, founded in 2014, builds residential communities in Tatu City: Unity One, Unity East and West, Unity Parkside and the Silver Hill townhouses.',
  showContact: true, emailsEnabled: true,
};
const WAFI = {
  ownerName: 'Wafi Investment', email: 'hello@wafiinvestment.com', phone: '+254706594108', website: 'https://www.wafiinvestment.com',
  about: 'Wafi Investment develops homes and offices in Nairobi, including Westridge, Wafi Square, Wafi Residence and Lumen. Its filings name the Lumen project company as Novolumen Nairobi Limited.',
  showContact: true, emailsEnabled: true,
};
const VAAL = {
  ownerKind: 'DEVELOPER' as const,
  ownerName: 'VAAL Real Estate', email: 'info@vaal.co.ke', phone: '+254725111444', whatsapp: '+254725111444', website: 'https://vaal.co.ke',
  about: 'VAAL Real Estate develops, sells and manages homes in Kenya, Uganda, Ghana and Turkey. Its Nairobi developments include Elite Residence, PAVO Riverside, CANTO Westlands, Symphony Residence, Wilma Towers, Moon Valley Apartments and the OSTREA Karen Villas. Its office is at Keystone Park, 95 Riverside Drive.',
  showContact: true, emailsEnabled: true,
};
const OAK = {
  ownerName: 'Oak Group (The Oak Residences)', email: 'info@oakgroup.co.ke', phone: '+254110378960', whatsapp: '+254110378960', website: 'https://oakgroup.co.ke',
  about: 'Oak Group builds apartment towers in Kilimani, Lavington and Westlands under the Oak Residences name, including Luna Oak, Oak Breeze, Oak West, Crystal Oak and Venus Oak.',
  showContact: true, emailsEnabled: true,
};

export const BATCH: DraftListing[] = [
  {
    name: 'KEZA Laika',
    tagline: '1, 2 and 3 bedroom apartments in Ruaka by Mi Vida, from KES 6M, set in 3.7 acres of gardens with a fruit orchard. Under construction.',
    description: `KEZA Laika is Mi Vida's apartment estate in Ruaka, off Banana Raini Road, set on 3.7 acres of botanical gardens with a working orchard of mango, avocado and loquat trees. It is five minutes from Two Rivers and Rosslyn Riviera malls, with quick access to Westlands, Gigiri and the Northern Bypass.

The homes

${list(
  '1 bedroom, 50 sqm, from KES 6,000,000',
  '1 bedroom penthouse, 46 sqm, from KES 6,200,000',
  '2 bedroom, 79 sqm, from KES 8,400,000',
  '3 bedroom, 102 sqm, from KES 12,500,000',
)}

Every home is built to the IFC EDGE green standard, for lower power and water bills.

Shared spaces

${list(
  'Clubhouse and fully equipped gym',
  'Botanical gardens, an orchard and picnic lawns',
  'Central courtyard and outdoor co-working spots',
  'Children’s play area',
  'Secure parking',
)}

Paying for it

10% when you sign the offer letter, 10% at the sale agreement, and 80% spread over 30 months from the start of building. A five-year plan is open on a few homes, and cash buyers pay the 80% within 90 days of the sale agreement.`,
    category: 'APARTMENT', addressLine: 'Off Banana Raini Road, Ruaka', neighborhood: 'Ruaka', city: 'Ruaka', county: 'Kiambu County', researchedOn: ON,
    latitude: -1.2087, longitude: 36.7786,
    priceFrom: 6_000_000, priceTo: 12_500_000, stage: 'Under construction',
    paymentPlans: ['10% offer letter, 10% sale agreement, 80% over 30 months', '5-year plan on selected homes', 'Cash: 80% within 90 days of the sale agreement'],
    features: ['Clubhouse', 'Gym', 'Landscaped gardens', 'Fruit orchard', 'Co-working space', 'Playground', 'Secure parking', 'Access control', '24/7 guards'],
    unitFeatures: ['IFC EDGE certified', 'Open-plan living', 'Fitted kitchen', 'Balconies', 'Master en-suite in 2 and 3 bedroom homes'],
    areaDescription: 'Ruaka sits just past the Nairobi boundary on Limuru Road, with Two Rivers and Rosslyn Riviera malls five minutes away, Village Market 15 minutes, Karura Forest 17 minutes and the CBD about 30 minutes.',
    units: [
      { name: '1 Bedroom', bedrooms: 1, bathrooms: 1, sqm: 50, priceFrom: 6_000_000 },
      { name: '1 Bedroom Penthouse', bedrooms: 1, bathrooms: 1, sqm: 46, priceFrom: 6_200_000 },
      { name: '2 Bedroom', bedrooms: 2, bathrooms: 2, sqm: 79, priceFrom: 8_400_000, description: 'Master en-suite, a shared bathroom and two balconies.' },
      { name: '3 Bedroom', bedrooms: 3, bathrooms: 2, sqm: 102, priceFrom: 12_500_000, description: 'Master en-suite, open-plan living and two balconies.' },
    ],
    contact: MI_VIDA,
    notes: [
      'PRICES are from the developer’s page today. Its own FAQ and an agent still say from 5.9M for a 1 bedroom, the brochure 6.2M, and the agent 8.2M and 10.5M for 2 and 3 bedrooms. Confirm with the price sheet (May 2026).',
      'COMPLETION is not published. The site says under construction.',
      'RETURNS: the developer shows 8 to 10% rental yield and 17 to 25% growth. Left off the page.',
      'BATHROOMS for the 3 bedroom are an estimate; the 1 bedroom penthouse is smaller than the 1 bedroom, as the site lists it.',
      'MAP PIN is near Banana Raini Road, not the plot.',
    ],
    sources: ['https://mividahomes.com/developments/keza-laika/', 'https://mividahomes.com/contact-us/', 'https://mividahomes.com/wp-content/uploads/2026/11/keza-laika-ruaka-brochure.pdf', 'https://block.ke/property/3-bedroom-apartments-for-sale-at-keza-laika-ruaka/'],
  },
  {
    name: 'Porini Point',
    tagline: '1, 2 and 3 bedroom apartments beside the Tatu Wildlife Sanctuary in Tatu City, from KES 7.6M with parking included. First homes due early 2027.',
    description: `Porini Point is an estate of 570 apartments in 24 low-rise buildings of five levels, on a hillside at the edge of the Tatu Wildlife Sanctuary in Tatu City. It is built by Rendeavour, the developer of Tatu City, with schools, clinics, shops and offices inside the city.

The homes

${list(
  '1 bedroom, 54 sqm, from KES 7,610,000, one parking space',
  '2 bedroom, 90 sqm, from KES 11,290,000, one parking space',
  '3 bedroom, 145 sqm, from KES 17,950,000, with three bathrooms, a walk-in closet and two parking spaces',
)}

Kitchens come with modern appliances, and every home has a utility and laundry area.

Shared spaces

${list(
  'Clubhouse and swimming pool',
  'Children’s playground and barbecue area',
  'Concierge service',
  'Direct access to the Tatu Wildlife Sanctuary, due to open in 2027',
)}

Paying for it

A KES 200,000 booking fee and a 10% deposit, then the balance in full or over up to two years (at a higher price). Foreign buyers can own outright on a 99-year lease. Building began in January 2026; the first homes are due in the first quarter of 2027 and the estate in September 2029.`,
    category: 'APARTMENT', addressLine: 'Tatu City, beside the Tatu Wildlife Sanctuary', neighborhood: 'Tatu City', city: 'Tatu City', county: 'Kiambu County', researchedOn: ON,
    latitude: -1.1566, longitude: 36.9135,
    priceFrom: 7_610_000, priceTo: 17_950_000, completion: '2027-03', stage: 'Under construction', numberOfUnits: '570', parking: 'Included: one space for 1 and 2 bedroom homes, two for 3 bedroom homes',
    paymentPlans: ['KES 200,000 booking fee and 10% deposit', 'Balance in full or over up to 24 months (higher price)'],
    features: ['Swimming pool', 'Clubhouse', 'Playground', 'Barbecue area', 'Concierge', 'Wildlife sanctuary access', 'Landscaped gardens', 'Ample parking', 'CCTV', '24/7 guards'],
    unitFeatures: ['Modern kitchen appliances', 'Utility and laundry area', 'Balcony', 'Walk-in closet in 3 bedroom homes'],
    areaDescription: 'Tatu City is a planned city in Ruiru, about 35 minutes from Nairobi CBD and 30 minutes from Westlands and the UN, off the Thika Superhighway and the Northern and Eastern bypasses.',
    units: [
      { name: '1 Bedroom', bedrooms: 1, bathrooms: 1, sqm: 54, priceFrom: 7_610_000, description: 'One parking space included.' },
      { name: '2 Bedroom', bedrooms: 2, bathrooms: 2, sqm: 90, priceFrom: 11_290_000, description: 'One parking space included.' },
      { name: '3 Bedroom', bedrooms: 3, bathrooms: 3, sqm: 145, priceFrom: 17_950_000, description: 'Walk-in closet, en-suite second bedroom and two parking spaces.', features: ['Walk-in closet', 'Two parking spaces'] },
    ],
    contact: { ...TATU, emailsEnabled: false },
    notes: [
      'OWNER EMAIL: only the Jabali Towers sales address was found; owner emails are switched off until you have Porini Point’s own sales contact.',
      'PRICES are cash prices from agents (Nov 2026); Tatu City’s 2026 pack says from KES 7.5M, and two-year plan prices are 8.72M / 13.21M / 21.0M. Block also lists 11.41M and 18.13M. Confirm the current list.',
      '3 BEDROOM homes are made by joining a 1 and a 2 bedroom, so very few exist.',
      'RETURNS: Tatu City advertises up to 18% yield and 27% growth. Left off the page.',
      'MAP PIN is in Tatu City, not the exact block.',
    ],
    sources: ['https://www.tatucity.com/porini-point/', 'https://www.tatucity.com/wp-content/uploads/2026/08/Tatu-City-Overview-and-properties-Pack.pdf', 'https://hapakenya.com/2025/11/18/tatu-city-launches-porini-point-apartments-starting-from-ksh-7-5m', 'https://block.ke/property/3-bedroom-apartment-for-sale-in-tatu-city-porini-point/'],
  },
  {
    name: 'Jabali Towers',
    currency: 'USD',
    tagline: 'Twin towers of 1, 2 and 3 bedroom apartments in Tatu Central, Tatu City, from USD 130,200. Pool, sauna and co-working. Due December 2028.',
    description: `Jabali Towers is a pair of residential towers, 25 and 36 storeys high, in Tatu Central, the business and leisure district of Tatu City. It has about 370 apartments over shops and restaurants, built by Rendeavour with CRBC as main contractor.

The homes

${list(
  '1 bedroom, 66 to 84 sqm, from USD 130,200 (about KES 16.9M)',
  '2 bedroom, 107 to 147 sqm, from USD 183,800 (about KES 23.8M)',
  '3 bedroom, 163 to 207 sqm, from USD 296,700 (about KES 38.4M), with one parking bay',
  'Penthouses on request. Studios are sold out.',
)}

Homes have floor-to-ceiling windows, spacious balconies, floor-to-ceiling porcelain tiles and modern kitchen appliances.

Shared spaces

${list(
  'Infinity pools and a residential garden',
  'Clubhouse, sauna and gym',
  'Co-working space',
  'Concierge, CCTV and controlled access',
  'Shops and restaurants at street level',
)}

Paying for it

A KES 200,000 booking fee and a 10% deposit within 14 days of the offer letter, with the balance in instalments of up to three years. Homes are sold on a 99-year lease, foreign buyers are welcome and short-term letting is allowed. A parking bay costs USD 10,800 where it is not included.`,
    category: 'APARTMENT', addressLine: 'Tatu Central, Tatu City', neighborhood: 'Tatu City', city: 'Tatu City', county: 'Kiambu County', researchedOn: ON,
    latitude: -1.1608, longitude: 36.9062,
    priceFrom: 130_200, priceTo: 296_700, completion: '2028-12', stage: 'Under construction', numberOfUnits: '370', parking: 'One bay with 3 bedroom homes; others buy a bay for USD 10,800',
    paymentPlans: ['KES 200,000 booking fee and 10% deposit within 14 days', 'Balance in instalments of up to 3 years'],
    features: ['Swimming pool', 'Infinity pool', 'Gym', 'Sauna', 'Clubhouse', 'Co-working space', 'Landscaped gardens', 'Concierge', 'Shops on site', 'Restaurant', 'Elevator', 'CCTV', 'Access control'],
    unitFeatures: ['Floor-to-ceiling windows', 'Spacious balcony', 'Modern kitchen appliances', 'Luxurious bathrooms', 'Porcelain floors'],
    areaDescription: 'Tatu Central is the heart of Tatu City in Ruiru, about 35 minutes from Nairobi CBD, 30 minutes from Westlands and the UN, and 40 minutes from JKIA.',
    units: [
      { name: '1 Bedroom', bedrooms: 1, bathrooms: 1, sqm: 66, priceFrom: 130_200, description: '66 to 84 sqm. About KES 16.9M.' },
      { name: '2 Bedroom', bedrooms: 2, bathrooms: 2, sqm: 107, priceFrom: 183_800, description: '107 to 147 sqm. About KES 23.8M.' },
      { name: '3 Bedroom', bedrooms: 3, bathrooms: 3, sqm: 163, priceFrom: 296_700, description: '163 to 207 sqm, one parking bay included. About KES 38.4M.', features: ['Parking bay'] },
    ],
    contact: TATU,
    notes: [
      'PRICES are cash prices in US dollars from Tatu City’s pack and agents (2026). The 2026 pack’s “from USD 78,200” is the studio, now sold out.',
      'HEIGHT: the June 2026 announcement says 25 and 36 storeys; earlier brochures said 20 and 31.',
      'BATHROOMS are estimates; the brochure plans show the layouts.',
      'CO-INVESTOR: Mabani Aljazeera Group (Saudi Arabia) since July 2026.',
      'RETURNS: the developer advertises 13.5% growth in six months. Left off the page.',
      'MAP PIN is in Tatu Central, not the exact plot.',
    ],
    sources: ['https://www.tatucity.com/wp-content/uploads/2026/01/Jabali-Towers-Brochure_January-2026.pdf', 'https://www.tatucity.com/wp-content/uploads/2026/08/Tatu-City-Overview-and-properties-Pack.pdf', 'https://techtrendske.co.ke/2026/11/16/jabali-towers-rendeavour-investment-strategy/', 'https://block.ke/property/3-bedroom-apartments-for-sale-in-tatu-city-jabali-towers/'],
  },
  {
    name: 'Silver Hill',
    tagline: 'Georgian-style 3 and 4 bedroom townhouses on Crawford Road, Tatu City, by Unity Homes, from KES 38.5M. Pool and clubhouse. Phase 2 due 2028.',
    description: `Silver Hill is a gated community of 94 townhouses by Unity Homes on six acres along Crawford Road in Tatu City, near the Tatu Wildlife Sanctuary. The homes are built in a London-style Georgian design on quiet cul-de-sacs.

The homes

3 and 4 bedroom townhouses of 218 to 231 sqm (about 2,345 sq ft), each with its own landscaped yard of 53 to 92 sqm.

${list(
  'Open-plan living room with an electric fireplace and sliding doors to a terrace and lawn',
  'Kitchen with an island, sintered stone tops, built-in appliances and a pantry',
  'Utility room, cloakroom and an en-suite staff room on the ground floor',
  'Main suite with a private balcony and separate walk-in closets',
)}

Shared spaces

${list(
  'Resort-style pool and clubhouse',
  'Gym and children’s playground',
  'Landscaped gardens and walkways',
  'Gated entrance and security',
)}

Paying for it

Prices start at KES 38.5 million, with cash discounts of up to KES 7.2 million for earlier payment, or 24 and 36-month plans. Phase 1 is sold out; Phase 2 is selling, with completion planned for the second quarter of 2028. Homes are leasehold, and the show house is open daily from 8am to 6pm.`,
    category: 'TOWNHOUSE', addressLine: 'Crawford Road, Tatu City', neighborhood: 'Tatu City', city: 'Tatu City', county: 'Kiambu County', researchedOn: ON,
    latitude: -1.1653, longitude: 36.9192,
    priceFrom: 38_500_000, completion: '2028-06', stage: 'Under construction', numberOfUnits: '94',
    paymentPlans: ['Cash, with discounts of up to KES 7.2M', '24-month plan', '36-month plan'],
    features: ['Swimming pool', 'Clubhouse', 'Gym', 'Playground', 'Landscaped gardens', 'Gated community', 'CCTV', '24/7 guards', 'Ample parking'],
    unitFeatures: ['Electric fireplace', 'Kitchen island', 'Sintered stone worktops', 'Built-in appliances', 'Private garden', 'En-suite DSQ', 'Walk-in closets', 'Balcony'],
    areaDescription: 'Tatu City lies off the Thika Superhighway in Ruiru, about 35 minutes from Nairobi CBD, with Crawford International School, the Tatu sports park and the wildlife sanctuary nearby.',
    units: [
      { name: '3 Bedroom Townhouse', bedrooms: 3, sqm: 218, priceFrom: 38_500_000, description: '218 to 231 sqm with a private yard.', features: ['Private yard', 'DSQ'] },
      { name: '4 Bedroom Townhouse', bedrooms: 4, sqm: 231, description: 'About 231 sqm with a private yard. Price on request.', features: ['Private yard', 'DSQ'] },
    ],
    contact: UNITY,
    notes: [
      'PRICE: from 38.5M per Block (Phase 2). Other agents show 37M and 40.7M. Ask Unity Homes for the Phase 2 list and the 4 bedroom price.',
      'BATHROOMS are not published; fill them in from the brochure plans.',
      'UNITY’S SITE refused our reader; the contacts are from its brochure.',
      'MAP PIN is in Tatu City, not on Crawford Road exactly.',
    ],
    sources: ['https://resources.pamgolding.co.za/web/developments/5c5f395c-027c-4fcb-b300-e2f09d094136/Brochure/silver-hill-brochure.pdf', 'https://www.pamgolding.co.za/property-development/nairobi/silver-hill', 'https://block.ke/property/silver-hill-tatu-city-3-4-bedroom-townhouses-for-sale/'],
  },
  {
    name: 'Lumen',
    currency: 'USD',
    tagline: '1 and 2 bedroom apartments on Limuru Road at 6th Parklands with views of Karura Forest and the city, from USD 60,000. Rooftop pool. Due 2028.',
    description: `Lumen stands on Limuru Road at the 6th Parklands junction, looking over Karura Forest on one side and the city skyline on the other. The building faces east and west, so homes get morning light or the sunset, with open views both ways.

The homes

${list(
  '1 bedroom, forest facing, 70 sqm, from USD 60,000',
  '1 bedroom panorama, 70 sqm, from USD 70,000',
  '2 bedroom, city facing, 110 sqm, from USD 95,000',
  '2 bedroom, forest facing, 120 sqm, from USD 105,000',
)}

Floor-to-ceiling windows, open-plan kitchens and private balconies off the bedrooms, with en-suite bathrooms.

Shared spaces

${list(
  'Heated rooftop pool, rooftop terrace and restaurant',
  'Fully fitted gym and yoga studio',
  'Co-working space and residents’ concierge',
  'Children’s play area',
  'Full backup power, solar panels, borehole and high-speed lifts',
  'Video intercom, CCTV and ample parking',
)}

Completion is planned for June 2028.`,
    category: 'APARTMENT', addressLine: 'Limuru Road at 6th Parklands Avenue', neighborhood: 'Parklands', researchedOn: ON,
    latitude: -1.256595, longitude: 36.825964, exactPin: true,
    priceFrom: 60_000, priceTo: 105_000, completion: '2028-06', stage: 'Off-plan',
    paymentPlans: [],
    features: ['Swimming pool', 'Rooftop pool', 'Rooftop terrace', 'Restaurant', 'Gym', 'Yoga studio', 'Co-working space', 'Concierge', 'Playground', 'Elevator', 'Borehole', 'Backup generator', 'Solar power', 'CCTV', 'Ample parking'],
    unitFeatures: ['Floor-to-ceiling windows', 'Open-plan kitchen', 'Private balconies', 'En-suite bathrooms', 'Video intercom'],
    areaDescription: 'Limuru Road at 6th Parklands is a few minutes from Westlands, the Aga Khan Hospital and Karura Forest, with Gigiri and the UN up the road and the CBD about 15 minutes away.',
    units: [
      { name: '1 Bedroom Forest', bedrooms: 1, sqm: 70, priceFrom: 60_000, description: 'Forest facing.' },
      { name: '1 Bedroom Panorama', bedrooms: 1, sqm: 70, priceFrom: 70_000, description: 'Corner home with a wraparound balcony.' },
      { name: '2 Bedroom City', bedrooms: 2, bathrooms: 2, sqm: 110, priceFrom: 95_000, description: 'City facing.' },
      { name: '2 Bedroom Forest', bedrooms: 2, bathrooms: 2, sqm: 120, priceFrom: 105_000, description: 'Forest facing.' },
    ],
    contact: WAFI,
    notes: [
      'PRICES are the developer’s, in US dollars. Agents quote KES 7.8M to 9.8M (1 bed) and 12.5M to 14.5M (2 bed).',
      'PAYMENT PLAN is not published; ask Wafi.',
      'COMPLETION June 2028 is from an agent; the developer gives none.',
      'BATHROOMS for the 1 bedrooms: an agent says 2; the plans show one bathroom and a guest toilet. Check.',
      'AREA: Lumen is in Parklands on Limuru Road, not in Limuru town.',
      'SECOND PHONE from the brochure: 0720 000 082.',
    ],
    sources: ['https://www.wafiinvestment.com/lumen', 'https://www.wafiinvestment.com/_files/ugd/1d50a8_f05215c8ab2b4d00b3c47c52eb802251.pdf', 'https://www.buyrentkenya.com/project/lumen-parklands', 'https://block.ke/property/2-bedroom-apartments-for-sale-at-lumen-limuru-road-parklands/'],
  },
  {
    name: 'OSTREA Karen Villas',
    currency: 'USD',
    tagline: 'Twenty 5 bedroom smart villas off Karen Ridge Road, each with a guest lodge, two DSQs and 8 parking spaces, from USD 1.3M. Due late 2027.',
    description: `OSTREA is a gated cul-de-sac of 20 villas off Karen Ridge Road in Karen, a few minutes from Karen Country Club and The Karen Hospital. Each villa sits on about 0.4 acres among Karen’s old trees.

The villas

Five bedrooms and six bathrooms in about 703 sqm (7,564 sq ft), on a plot of about 1,582 sqm, with a one-bedroom guest lodge and two staff quarters.

${list(
  'Smart home control of lighting, climate, security and appliances by voice or app',
  'Double-height living room, sunken lounge and fireplace',
  'Private heated pool, rooftop barbecue area and lounge',
  'Indoor cinema and a prayer area',
  'Optional in-house lift',
  'Parking for eight cars',
)}

Paying for it

A 20 to 30% deposit, then the balance in equal quarterly instalments. Villas are from USD 1.3 million to 1.5 million (about KES 168.5M to 194M). Completion is targeted for late 2027.`,
    category: 'VILLA', addressLine: 'Off Karen Ridge Road', neighborhood: 'Karen', researchedOn: ON,
    latitude: -1.3425, longitude: 36.7195,
    priceFrom: 1_300_000, priceTo: 1_500_000, completion: '2027-12', stage: 'Off-plan', numberOfUnits: '20', parking: '8 spaces per villa',
    paymentPlans: ['20 to 30% deposit, balance in equal quarterly instalments'],
    features: ['Swimming pool', 'Gated community', 'Landscaped gardens', 'CCTV', 'Access control', '24/7 guards', 'Ample parking'],
    unitFeatures: ['Smart home system', 'Heated private pool', 'Indoor cinema', 'Rooftop barbecue and lounge', 'Sunken lounge', 'Fireplace', 'Guest lodge', 'Two DSQs', 'Optional lift', 'Prayer area'],
    areaDescription: 'Karen is Nairobi’s leafy south-west, with Karen Country Club, the Karen Blixen Museum, The Hub Karen, The Karen Hospital and several international schools close by.',
    units: [
      { name: '5 Bedroom Villa', bedrooms: 5, bathrooms: 6, sqm: 703, priceFrom: 1_300_000, priceTo: 1_500_000, description: 'About 703 sqm on a 1,582 sqm plot, with a one-bedroom lodge and two DSQs.', features: ['Guest lodge', 'Two DSQs', 'Private pool'] },
    ],
    contact: VAAL,
    notes: [
      'SALES: the developer said 12 of the 20 villas were sold (JamesEdition story). Ask how many remain.',
      'COMPLETION: VAAL targets late 2027; one agent says 2028. December 2027 is a placeholder.',
      'PRICES in US dollars from VAAL; one agent lists a 6 bedroom at KES 200M. Confirm whether a 6 bedroom option exists.',
      'MAP PIN is near Karen Ridge Road, not the plot.',
    ],
    sources: ['https://vaal.co.ke/ostrea-karen-villas/', 'https://www.jamesedition.com/stories/?p=51577', 'https://block.ke/property/ostrea-villas-the-pearl-of-karen/'],
  },
  {
    name: 'Symphony Residence',
    tagline: 'Studios, 1, 2 and 3 bedroom apartments on Riara Road in Thompson Estate, Lavington, by VAAL, from KES 6M. Pool and running track. Show house ready.',
    description: `Symphony Residence is a tower of studios and 1, 2 and 3 bedroom apartments in Thompson Estate on Riara Road, Lavington, next to Junction Mall. Its pastel facade and large windows let in plenty of daylight, and a furnished show house is ready to view.

The homes

${list(
  'Studio, about 41 sqm, from KES 6,000,000',
  '1 bedroom, about 42 sqm, from KES 6,120,000',
  '2 bedroom, about 109 sqm',
  '3 bedroom with three bathrooms and garage parking, 161 to 184 sqm, from KES 18,700,000',
)}

Shared spaces

${list(
  'Heated swimming pool and fully equipped gym',
  'Outdoor running track and rooftop lounge',
  'Games room and meeting rooms',
  'Children’s play area and concierge service',
  'High-speed lifts and solar water heating',
)}

Paying for it

Cash, or three and five-year payment plans direct from the developer.`,
    category: 'APARTMENT', addressLine: 'Riara Road, Thompson Estate, next to Junction Mall', neighborhood: 'Lavington', researchedOn: ON,
    latitude: -1.2986, longitude: 36.7628,
    priceFrom: 6_000_000, stage: 'Under construction',
    paymentPlans: ['Cash', '3-year payment plan', '5-year payment plan'],
    features: ['Swimming pool', 'Gym', 'Running track', 'Rooftop lounge', 'Games room', 'Meeting rooms', 'Playground', 'Concierge', 'Elevator', 'Solar water heating', 'Ample parking', 'CCTV'],
    unitFeatures: ['Fully fitted kitchen', 'En-suite bedrooms', 'Large windows', 'Garage parking with 3 bedroom homes'],
    areaDescription: 'Thompson Estate is a quiet part of Lavington off Riara Road, beside Junction Mall on Ngong Road, with Riara schools, Yaya Centre and Kilimani a few minutes away.',
    units: [
      { name: 'Studio', bedrooms: 0, bathrooms: 1, sqm: 40.7, priceFrom: 6_000_000 },
      { name: '1 Bedroom', bedrooms: 1, bathrooms: 1, sqm: 42, priceFrom: 6_120_000 },
      { name: '2 Bedroom', bedrooms: 2, bathrooms: 2, sqm: 108.8 },
      { name: '3 Bedroom', bedrooms: 3, bathrooms: 3, sqm: 161, priceFrom: 18_700_000, description: '161 to 184 sqm, with garage parking.' },
    ],
    contact: VAAL,
    notes: [
      'PRICES: 3 bedroom from 18.7M on VAAL’s page (its listing says USD 210,292). Studio and 1 bedroom from an agent (6.0M and 6.12M; another agent says from 6,156,000). 2 bedroom price not found.',
      'SIZES are from an agent; the 1 bedroom at 42 sqm is barely bigger than the studio. Check the floor plans.',
      'COMPLETION is not published; the show house is ready.',
      'MAP PIN is on Riara Road, not the plot.',
    ],
    sources: ['https://vaal.co.ke/symphony-residence/', 'https://vaal.co.ke/apartments/symphony-residence-lavington-3-bedrooms/', 'https://block.ke/property/symphony-residencepremium-studios-1-2-3-bedroom-luxury-apartments/'],
  },
  {
    name: 'CANTO Westlands',
    currency: 'USD',
    tagline: 'Studios and 1 bedroom apartments in a 25-storey tower on School Lane, Westlands, by VAAL, from USD 49,000. Infinity pool and rooftop golf.',
    description: `CANTO is a 25-storey tower of studios and one-bedroom apartments on School Lane in Westlands, with 11 homes a floor. VAAL builds it, then lets and manages homes for owners who want to rent them out.

The homes

${list(
  'Studio, 36 to 39 sqm, from USD 49,000',
  '1 bedroom, 56 to 57 sqm, from USD 68,000',
)}

Kitchens are built in, with hidden storage and en-suite bathrooms. Parking is included.

Shared spaces

${list(
  'Heated infinity pool',
  'Indoor cinema and games room',
  'Rooftop barbecue area, lounge, coffee bar and mini golf',
  'Fully equipped gym, and separate steam rooms and saunas for men and women',
  'Co-working space and a mini basketball court',
  'Prayer area and outdoor seating',
)}

Paying for it

A 20% booking payment, then cash or instalments of up to three years. Completion is planned for November 2028.`,
    category: 'APARTMENT', addressLine: 'School Lane', neighborhood: 'Westlands', researchedOn: ON,
    latitude: -1.2672, longitude: 36.8063,
    priceFrom: 49_000, priceTo: 68_000, completion: '2028-11', stage: 'Off-plan', parking: 'Included',
    paymentPlans: ['20% booking payment', 'Cash or instalments of up to 3 years'],
    features: ['Swimming pool', 'Infinity pool', 'Cinema', 'Games room', 'Rooftop terrace', 'Gym', 'Sauna', 'Steam room', 'Co-working space', 'Basketball court', 'Prayer area', 'Elevator', 'Ample parking', 'CCTV'],
    unitFeatures: ['Built-in kitchen', 'Concealed storage', 'En-suite bathroom'],
    areaDescription: 'School Lane runs off Waiyaki Way in the middle of Westlands, a short walk from Westgate, Sarit Centre, the Mall and the offices along Woodvale Grove.',
    units: [
      { name: 'Studio', bedrooms: 0, bathrooms: 1, sqm: 36, priceFrom: 49_000, description: '36 to 39 sqm.' },
      { name: '1 Bedroom', bedrooms: 1, bathrooms: 1, sqm: 56, priceFrom: 68_000, description: '56 to 57 sqm.' },
    ],
    contact: VAAL,
    notes: [
      'PRICES in US dollars from VAAL (listing prices today: studio USD 52,000, 1 bedroom USD 76,947).',
      'SIZES, floors and completion are from Block’s sheet; VAAL’s pages give none.',
      'SERVICE CHARGE: to be confirmed.',
      'MAP PIN is on School Lane, not the plot.',
    ],
    sources: ['https://vaal.co.ke/canto/', 'https://vaal.co.ke/apartments/canto-westlands-studio-apartment/', 'https://vaal.co.ke/apartments/canto-westlands-1-bedroom-apartment/', 'https://block.ke/property/1-bedroom-apartments-for-sale-in-westlands-at-canto/'],
  },
  {
    name: 'Oak West Residency',
    tagline: '1, 2 and 3 bedroom apartments on Mogotio Road, Westlands, by Oak Group, from KES 8.1M. Rooftop heated pool and clubhouse. Due November 2027.',
    description: `Oak West Residency is two apartment blocks on Mogotio Road in Westlands, five minutes from Westgate and Sarit Centre. It is built by Oak Group, the developer of the Oak Residences towers in Kilimani and Lavington.

The homes

${list(
  '1 bedroom, 58 sqm, from KES 8,100,000',
  '1 bedroom, larger layout, 84 sqm, from KES 10,000,000',
  '2 bedroom, all en-suite, 105 sqm, from KES 14,180,000',
  '3 bedroom, 150 sqm, from KES 19,500,000',
)}

Shared spaces

${list(
  'Rooftop heated pool open all year, with city views',
  'Clubhouse and gym',
  'Landscaped gardens',
  'Hotel-style reception',
  'Security day and night',
)}

Paying for it

A deposit on booking, then instalments through construction. Completion is planned for November 2027.`,
    category: 'APARTMENT', addressLine: 'Mogotio Road', neighborhood: 'Westlands', researchedOn: ON,
    latitude: -1.2641, longitude: 36.8124,
    priceFrom: 8_100_000, priceTo: 19_500_000, completion: '2027-11', stage: 'Under construction',
    paymentPlans: ['Deposit on booking, balance in instalments during construction'],
    features: ['Swimming pool', 'Rooftop pool', 'Clubhouse', 'Gym', 'Landscaped gardens', 'Concierge', 'Elevator', 'CCTV', '24/7 guards', 'Ample parking'],
    unitFeatures: ['All en-suite 2 bedroom homes', 'Open-plan living', 'Fitted kitchen', 'Balcony'],
    areaDescription: 'Mogotio Road is in the east of Westlands near Chiromo, five minutes from Westgate and Sarit Centre, with the Expressway, hotels and hospitals close by.',
    units: [
      { name: '1 Bedroom', bedrooms: 1, sqm: 58, priceFrom: 8_100_000 },
      { name: '1 Bedroom Large', bedrooms: 1, sqm: 84, priceFrom: 10_000_000 },
      { name: '2 Bedroom', bedrooms: 2, bathrooms: 2, sqm: 105, priceFrom: 14_180_000, description: 'Both bedrooms en-suite.' },
      { name: '3 Bedroom', bedrooms: 3, sqm: 150, priceFrom: 19_500_000 },
    ],
    contact: OAK,
    notes: [
      'PRICES: 1 bedroom from 8.1M on the developer’s site; others from agents. One agent lists the 3 bedroom at 16.9M and the 2 bedroom at 14.1M.',
      'BATHROOMS are not published except the 2 bedroom; fill them in from the brochure.',
      'COMPLETION November 2027 per Block.',
      'BLOCKS: two, with 7 homes a floor in A and 6 in B.',
      'MAP PIN is on Mogotio Road, not the plot.',
    ],
    sources: ['https://oakgroup.co.ke/properties/oak-west/', 'https://oakgroup.co.ke/contact-us/', 'https://block.ke/property/3-bedroom-apartments-for-sale-in-westlands-oak-west-residency/'],
  },
  {
    name: 'Luna Oak Residency',
    tagline: '3 and 4 bedroom apartments, all en-suite, in a 25-floor tower on Kilungu Road, Kilimani, by Oak Group, from KES 14.8M. Cinema and gardens. Due 2028.',
    description: `Luna Oak Residency is a 25-floor tower of 294 homes on Kilungu Road in Kilimani, off Argwings Kodhek Road and next to Cavina School. Homes run from the 3rd to the 25th floor.

The homes

${list(
  '3 bedroom, 153 sqm, all en-suite, with three balconies and a utility balcony, from KES 14,800,000',
  '3 bedroom with DSQ, 209 sqm, four bathrooms',
  '4 bedroom with DSQ, 247 to 256 sqm, five bathrooms, from KES 26,200,000',
)}

The larger homes have a walk-in closet and freestanding bath in the main suite and a chef’s kitchen.

Shared spaces

${list(
  'Residents’ lounge and cinema room',
  'Gym',
  'Landscaped courtyard with a fountain and garden walks',
  'Children’s play area',
  'Grand lobby and lifts',
)}

Paying for it

A 20% deposit, then instalments through construction. Completion is planned for 2028.`,
    category: 'APARTMENT', addressLine: 'Kilungu Road, off Argwings Kodhek Road, next to Cavina School', neighborhood: 'Kilimani', researchedOn: ON,
    latitude: -1.2953, longitude: 36.7838,
    priceFrom: 14_800_000, priceTo: 27_900_000, completion: '2028-12', stage: 'Off-plan', numberOfUnits: '294',
    paymentPlans: ['20% deposit, balance in instalments to completion'],
    features: ['Residents’ lounge', 'Cinema', 'Gym', 'Landscaped gardens', 'Playground', 'Concierge', 'Elevator', 'CCTV', '24/7 guards', 'Ample parking'],
    unitFeatures: ['All bedrooms en-suite', 'Panoramic balconies', 'Utility balcony', 'Walk-in closet', 'Freestanding bath', 'DSQ in larger homes'],
    areaDescription: 'Kilungu Road is a quiet street off Argwings Kodhek Road, a few minutes from Yaya Centre, Prestige Plaza and the Nairobi Hospital.',
    units: [
      { name: '3 Bedroom', bedrooms: 3, bathrooms: 3, sqm: 153, priceFrom: 14_800_000, description: 'All en-suite, three balconies and a utility balcony.' },
      { name: '3 Bedroom + DSQ', bedrooms: 3, bathrooms: 4, sqm: 209, description: 'All en-suite, with staff quarters.', features: ['DSQ'] },
      { name: '4 Bedroom + DSQ', bedrooms: 4, bathrooms: 5, sqm: 247, priceFrom: 26_200_000, priceTo: 27_900_000, description: '247 to 256 sqm. 27.1M on floors 3 to 7, 27.9M on floors 8 to 14; floors 15 to 25 sold out.', features: ['DSQ', 'Walk-in closet'] },
    ],
    contact: OAK,
    notes: [
      'PRICES: from 14.8M on the developer’s site (the 3 bedroom). 3 bedroom + DSQ price cut off in Block’s text (“from KES 22…”); confirm. 4 bedroom prices from Block.',
      'SOLD: 4 bedroom homes on floors 15 to 25 are sold out.',
      'COMPLETION: “2028” per Block; December is a placeholder.',
      'BLOCK names the developer “The OAK Collection”; the site is Oak Group Residences.',
      'MAP PIN is on Kilungu Road, not the plot.',
    ],
    sources: ['https://oakgroup.co.ke/properties/luna-oak-residency/', 'https://block.ke/property/luna-oak-residency-the-pinnacle-4-bedroom-dsq-estate-in-kilimani/'],
  },
];
