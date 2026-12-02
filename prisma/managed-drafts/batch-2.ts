import type { DraftListing } from './batch-1.js';

/**
 * Second batch: eight developments from the team's prospect list of 2 December 2026.
 *
 * Same rules as the first. Emerald Springs was on the list too but is left out:
 * GY Group's own site says it is fully sold out. Contacts were checked against
 * each project's own site, so some differ from the prospect list (see notes).
 */
const list = (...items: string[]) => items.map((i) => `• ${i}`).join('\n');
const live = { showContact: true, emailsEnabled: true };

export const BATCH: DraftListing[] = [
  {
    name: 'Seasons Riverside',
    tagline: '1 and 2 bedroom apartments and 2 and 4 bedroom duplexes on Riverside Drive, from KES 8.8M. Heated pool, sky garden and rooftop jacuzzi. Ready 2028.',
    description: `Seasons is a development of apartments and duplexes on Riverside Drive, close to Riverside Square and several embassies. Apartments and split-level duplexes sit around a planted courtyard, with a residents’ lounge and garden on the roof.

The homes

${list('1 bedroom, 64 sqm', '2 bedroom, 96 or 99 sqm', '2 bedroom duplex, 126 or 128 sqm, with living space below and en-suite bedrooms above', '4 bedroom duplex with DSQ, 214, 223 or 246 sqm')}

Shared spaces

${list('Heated pool and children’s pool', 'Gym and yoga studio facing the courtyard', 'Residents’ lounge, sky garden and jacuzzi on the roof', 'Co-working lounge and laundry suite', 'Children’s play area', 'Four express lifts, generator and CCTV')}

Buying off-plan

A 20% deposit secures a home, with the balance in monthly or quarterly instalments to completion, scheduled for December 2028.`,
    category: 'APARTMENT', addressLine: '66 Riverside Drive', neighborhood: 'Riverside',
    latitude: -1.2693333, longitude: 36.7901667, exactPin: true,
    priceFrom: 8_800_000, priceTo: 31_000_000, completion: '2028-12', stage: 'Under construction', numberOfUnits: '212', parking: 'Two basements and ground-floor parking',
    paymentPlans: ['20% deposit, balance in monthly or quarterly instalments'],
    features: ['Swimming pool', 'Children’s pool', 'Gym', 'Yoga studio', 'Rooftop terrace', 'Rooftop jacuzzi', 'Landscaped gardens', 'Residents’ lounge', 'Co-working space', 'Playground', 'Laundry', 'Elevator', 'Backup generator', 'CCTV', '24/7 guards', 'Ample parking'],
    unitFeatures: ['Fitted kitchen', 'Private balcony', 'En-suite bedrooms in duplexes', 'DSQ in 4 bedroom duplexes'],
    areaDescription: 'Riverside Drive is a calm diplomatic address with Riverside Square, offices and restaurants close by, and Westlands a few minutes away.',
    units: [
      { name: '1 Bedroom', bedrooms: 1, bathrooms: 1, sqm: 64, priceFrom: 8_800_000, priceTo: 9_700_000 },
      { name: '2 Bedroom · 96 sqm', bedrooms: 2, bathrooms: 1, sqm: 96, priceFrom: 12_000_000, priceTo: 12_900_000 },
      { name: '2 Bedroom · 99 sqm', bedrooms: 2, bathrooms: 2, sqm: 99, priceFrom: 12_800_000, priceTo: 13_700_000 },
      { name: '2 Bedroom Duplex · 126 sqm', bedrooms: 2, bathrooms: 3, sqm: 126, priceFrom: 15_600_000, priceTo: 16_400_000, features: ['Two levels', 'Both bedrooms en-suite', 'Guest washroom'] },
      { name: '2 Bedroom Duplex · 128 sqm', bedrooms: 2, bathrooms: 3, sqm: 128, priceFrom: 15_800_000, priceTo: 16_600_000, features: ['Two levels', 'Both bedrooms en-suite', 'Balconies on both levels'] },
      { name: '4 Bedroom Duplex + DSQ · 214 sqm', bedrooms: 4, bathrooms: 5, sqm: 214, priceFrom: 26_600_000, priceTo: 28_200_000, features: ['Two levels', 'DSQ', 'Guest washroom'] },
      { name: '4 Bedroom Duplex + DSQ · 223 sqm', bedrooms: 4, bathrooms: 5, sqm: 223, priceFrom: 27_600_000, priceTo: 29_200_000, features: ['Two levels', 'DSQ', 'Guest washroom'] },
      { name: '4 Bedroom Duplex + DSQ · 246 sqm', bedrooms: 4, bathrooms: 5, sqm: 246, priceFrom: 28_600_000, priceTo: 31_000_000, features: ['Two levels', 'DSQ', 'Large balconies'] },
    ],
    contact: {
      ownerName: 'KP Housing Development Ltd', email: 'sales@seasons.ke', phone: '+254119333888', website: 'https://www.seasons.ke',
      about: 'KP Housing Development Ltd is the developer of Seasons Riverside, a 212-home project of apartments and duplexes on Riverside Drive.', ...live,
    },
    notes: [
      '2 BEDROOM DUPLEXES: one agent marked both sizes sold out (8 Oct 2026); another still listed them on 22 Oct and the developer’s site still shows them. Ask, and remove them if gone.',
      'PRICES are from agents, who agree on every starting price. The developer publishes none.',
      'COMPLETION: 31 December 2028 per two agents; one page also says August 2028.',
      'STAGE: "under construction" is assumed from the sales material. Confirm it has started.',
      'UNITS: 212 is from the NEMA report, which also has two penthouses that nobody advertises. Bathrooms are from floor plans.',
      'OTHER PHONES on the site: 0118 333 777, 0117 366 666, 0713 005 555.',
    ],
    sources: ['https://www.seasons.ke/', 'https://realtors.co.ke/property/seasons-riverside-apartments-for-sale-in-riverside-nairobi/', 'https://gna.co.ke/project/seasons-riverside-apartments-duplexes-riverside-drive/', 'https://block.ke/property/4-bedroom-duplex-dsq-for-sale-at-seasons-riverside/', 'NEMA ENVIS-00504 / EIA 2455'],
  },
  {
    name: 'Luminara Westlands',
    tagline: '1 and 2 bedroom apartments on Mogotio Road, Westlands, from KES 6.83M. Rooftop infinity pool, sky garden, restaurant and hotel-style lobby.',
    description: `Luminara is a pair of 24-storey towers planned on Mogotio Road in Westlands. Its curved design gives the larger homes wraparound balconies, and a hotel-style lobby and café link the two towers.

The homes

${list('1 Bed Comfort, 56 sqm, with an enclosed balcony', '1 Bed Premium, 65 sqm, with a full-length balcony along the living room and bedroom', '1 Bed Luxury, 82 sqm, with a 270 degree balcony', '2 Bed Luxury, 113 sqm, two bathrooms and a 270 degree balcony')}

Shared spaces

${list('Temperature-controlled rooftop infinity pool', 'Rooftop gym, restaurant and sky garden', 'Executive reception, café and business lounge', 'Mini-mart on the ground floor', 'Four high-speed lifts, backup power and CCTV')}

Buying off-plan

A 20% deposit secures a home, with the balance in instalments during construction. Prices rise with the floor. Completion is expected in June 2028.`,
    category: 'APARTMENT', addressLine: '23 Mogotio Road', neighborhood: 'Westlands',
    latitude: -1.2677304, longitude: 36.8107746, exactPin: true,
    priceFrom: 6_830_000, priceTo: 13_030_000, completion: '2028-06', stage: 'Off-plan', numberOfUnits: '312',
    paymentPlans: ['20% deposit, balance in instalments during construction', 'Full payment upfront'],
    features: ['Swimming pool', 'Rooftop infinity pool', 'Gym', 'Rooftop terrace', 'Rooftop restaurant', 'Landscaped gardens', 'Café', 'Business lounge', 'Convenience store', 'Concierge', 'Elevator', 'Backup generator', 'CCTV', 'Access control'],
    unitFeatures: ['Open kitchen', 'Balcony', 'Floor-to-ceiling windows'],
    areaDescription: 'Mogotio Road is in central Westlands, within reach of Sarit Centre, the Global Trade Centre, Waiyaki Way and the Nairobi Expressway.',
    units: [
      { name: '1 Bed Comfort', bedrooms: 1, bathrooms: 1, sqm: 56, priceFrom: 6_830_000, priceTo: 7_230_000, features: ['Enclosed balcony'] },
      { name: '1 Bed Premium', bedrooms: 1, bathrooms: 1, sqm: 65, priceFrom: 7_630_000, priceTo: 8_430_000, features: ['Full-length balcony'] },
      { name: '1 Bed Luxury', bedrooms: 1, bathrooms: 1, sqm: 82, priceFrom: 8_730_000, priceTo: 9_530_000, features: ['270 degree balcony'] },
      { name: '2 Bed Luxury', bedrooms: 2, bathrooms: 2, sqm: 113, priceFrom: 12_230_000, priceTo: 13_030_000, features: ['270 degree balcony', 'Open kitchen'] },
    ],
    contact: {
      ownerName: 'Everwood Properties Limited', email: 'info@luminara.co.ke', phone: '+254117668888', website: 'https://www.luminara.co.ke',
      about: 'Everwood Properties Limited is the developer of Luminara, at 23 Mogotio Road, Westlands.', ...live,
    },
    notes: [
      'COMPLETION: June 2028 per an agent updated 9 Nov 2026, who gives December 2026 for groundbreaking. Another says Q4 2027. The developer gives no date.',
      'PRICES are from agents, by floor band. Two agree on every starting price. They may be full-payment prices, so ask for the instalment list.',
      'UNITS (312) and 24 storeys are from agents. Sizes, layouts and facilities are from the developer’s site.',
      'SECOND PHONE on the site: +254 117 669 999.',
    ],
    sources: ['https://www.luminara.co.ke/', 'https://realtors.co.ke/property/luminara-apartments-luxury-1-2-bedroom-apartments-for-sale-in-westlands-mogotio-road/', 'https://gna.co.ke/project/luminara-apartments-westlands-luxury-1-and-2-bedrooms/'],
  },
  {
    name: 'Pandora Residences',
    tagline: '3 and 4 bedroom family apartments with DSQ on Muthangari Drive, from KES 24.61M. Pools, spa, theatre and shops on site. Ready December 2028.',
    description: `Pandora is a large family development by A-One Corporation on Muthangari Drive, opposite The Address. Three blocks surround a central garden of about 3,000 sqm, with a parade of shops inside the development.

The homes

${list('3 bedroom with study and DSQ, 156 or 161 sqm', '4 bedroom with DSQ, 213 sqm')}

Homes have floor-to-ceiling windows, private balconies and smart controls for lighting and security.

Shared spaces

${list('Indoor and outdoor heated pools', 'Fitness club, yoga studio and residents’ spa with saunas', 'Theatre, book bar and residents’ lounge', 'Co-working space and meeting rooms', 'Restaurant and café for residents', 'Indoor and outdoor children’s play areas', 'Concierge, CCTV, borehole and full backup generator')}

Buying off-plan

A 20% deposit secures a home, with the balance in quarterly instalments to completion, scheduled for December 2028.`,
    category: 'APARTMENT', addressLine: 'Muthangari Drive, opposite The Address', neighborhood: 'Westlands',
    latitude: -1.260571, longitude: 36.780449,
    priceFrom: 24_610_000, priceTo: 37_270_000, completion: '2028-12', stage: 'Under construction', numberOfUnits: '466',
    paymentPlans: ['20% deposit, balance in quarterly instalments'],
    features: ['Swimming pool', 'Indoor heated pool', 'Gym', 'Yoga studio', 'Spa', 'Sauna', 'Cinema', 'Residents’ lounge', 'Reading lounge', 'Co-working space', 'Meeting room', 'Restaurant', 'Café', 'Shops on site', 'Playground', 'Landscaped gardens', 'Concierge', 'Elevator', 'Borehole', 'Backup generator', 'CCTV', '24/7 guards'],
    unitFeatures: ['Floor-to-ceiling windows', 'Smart home features', 'Private balcony', 'DSQ'],
    areaDescription: 'Muthangari Drive runs between Waiyaki Way and Lavington, with Westlands’ malls and offices on one side and Lavington’s schools on the other.',
    units: [
      { name: '3 Bedroom + Study + DSQ · 156 sqm', bedrooms: 3, bathrooms: 3, sqm: 155.82, priceFrom: 24_610_000, priceTo: 27_890_000, features: ['Study', 'DSQ'] },
      { name: '3 Bedroom + Study + DSQ · 161 sqm', bedrooms: 3, bathrooms: 3, sqm: 160.65, features: ['Study', 'DSQ'] },
      { name: '4 Bedroom + DSQ · 213 sqm', bedrooms: 4, bathrooms: 4, sqm: 213, priceFrom: 33_650_000, priceTo: 37_270_000, features: ['DSQ'] },
    ],
    contact: {
      ownerName: 'A-One Corporation', email: 'sales@pandora.co.ke', phone: '+254113111888', website: 'https://pandora.co.ke',
      about: 'A-One Corporation is the developer of Pandora Residences on Muthangari Drive.', ...live,
    },
    notes: [
      'BATHROOMS are counted from the developer’s floor plans, without the DSQ’s. The 4 bedroom plan is the 194 sqm home in Tower 2, so confirm the 213 sqm one.',
      '2 BEDROOMS (85 to 109 sqm) are left out: one agent marked them sold out (8 Oct 2026). Another still shows them from 11.69M, and the developer’s site still offers them. Ask.',
      'ALSO LEFT OUT: the 129 sqm 3 bedroom (17.69M to 19.62M) and 200 sqm 4 bedroom (27.33M to 30.33M), which only appear on an older list.',
      'PRICES are from agents. The 161 sqm price is blank because the only source repeats the 4 bedroom price there, and it prints the 4 bedroom top price as "307.27M", read here as 37.27M.',
      'UNITS: 466 homes in three blocks is from one agent, who says 20 storeys; another site says 17. Agents also call it "A-One Pandora".',
      'DEVELOPER: A-One Corporation is named on the project’s own site. One listing credits Hardvine Homes instead.',
    ],
    sources: ['https://pandora.co.ke/', 'https://gna.co.ke/project/a-one-pandora-westlands-2-3-and-4-beds-study-dsq/', 'https://realtors.co.ke/property/a-one-pandora-luxury-apartment-in-westlands/', 'https://block.ke/property/3-bedroom-study-dsq-apartment-for-sale-on-muthangari-drive-westlands-a-one-pandora/', 'https://propertybox.co.ke/developments/pandora-residences/'],
  },
  {
    name: 'Stellar Bay',
    tagline: 'Studio, 1 and 2 bedroom apartments on Mpaka Road, Westlands, from KES 6.46M. Infinity pool, seven sky gardens and shops below.',
    description: `Stellar Bay is a 106 metre landmark planned on Mpaka Road, between Westlands and Parklands. It brings 697 homes together with seven sky gardens, about 1,000 sqm of shops and a 600 sqm arrival lobby.

The homes

${list('Studio, 45 sqm, with its own entrance foyer and balcony', '1 bedroom, 65 to 69 sqm', '1.5 bedroom, 85 sqm, with a study bedroom', '2 bedroom, 91 or 93 sqm')}

Shared spaces

${list('Infinity pool and private club facilities', 'Seven sky gardens', 'Gym, spa and lounges', 'Shops and cafés on the lower floors', 'Concierge, smart access and 24/7 security')}

The team

The developer names Gensler as architect, China State Construction (CSCEC) as main contractor, Turner & Townsend as quantity surveyor and Knight Frank Kenya as property manager.

Buying off-plan

A booking fee of KES 100,000 reserves a home. Prices vary by floor. Ask for the current deposit, instalment schedule and completion date.`,
    category: 'APARTMENT', addressLine: 'Mpaka Road', neighborhood: 'Westlands',
    latitude: -1.260578, longitude: 36.808238,
    priceFrom: 6_460_000, priceTo: 13_640_000, stage: 'Off-plan', numberOfUnits: '697',
    paymentPlans: ['KES 100,000 booking fee, then deposit and instalments'],
    features: ['Swimming pool', 'Infinity pool', 'Gym', 'Spa', 'Sky gardens', 'Residents’ lounge', 'Meeting room', 'Playground', 'Shops on site', 'Café', 'Concierge', 'Elevator', 'Borehole', 'Backup generator', 'CCTV', 'Access control', '24/7 guards'],
    unitFeatures: ['Balcony', 'Open-plan kitchen', 'Smart access', 'Separate wet and dry bathroom areas'],
    areaDescription: 'Mpaka Road links Westlands and Parklands, close to Sarit Centre, the Global Trade Centre, MP Shah Hospital and the Nairobi Expressway.',
    units: [
      { name: 'Studio', bedrooms: 0, bathrooms: 1, sqm: 45, priceFrom: 6_460_000, priceTo: 6_890_000, features: ['Entrance foyer', 'Balcony'] },
      { name: '1 Bedroom', bedrooms: 1, bathrooms: 1, sqm: 65, priceFrom: 9_040_000, priceTo: 9_710_000, description: '65 to 69 sqm.' },
      { name: '1.5 Bedroom', bedrooms: 1, bathrooms: 2, sqm: 85, priceFrom: 11_160_000, priceTo: 11_740_000, description: 'One bedroom plus a smaller study bedroom.', features: ['Study bedroom', 'Walk-in closet', 'Long balcony'] },
      { name: '2 Bedroom · 91 sqm', bedrooms: 2, bathrooms: 2, sqm: 91, priceFrom: 12_030_000, priceTo: 13_050_000 },
      { name: '2 Bedroom · 93 sqm', bedrooms: 2, bathrooms: 2, sqm: 93, priceFrom: 13_190_000, priceTo: 13_640_000, features: ['Corner master bedroom', 'Two balconies'] },
    ],
    contact: {
      ownerName: 'Stellar Bay Limited', email: 'inquiries@stellarbayliving.com', phone: '+254118399999', whatsapp: '+254118399999', website: 'https://www.stellarbay.net',
      about: 'Stellar Bay Limited is the company behind Stellar Bay on Mpaka Road, Westlands.', ...live,
    },
    notes: [
      'APPROVAL: the NEMA notice inviting public comment came out on 2 Oct 2026 (Gazette Notice 15939). That is an application, not a licence. Ask for the NEMA licence and county approval before publishing.',
      'DEVELOPER: Stellar Bay Limited comes from that notice as reported by Business Radar; the project site names no company. Its "20+ years, 30+ projects" claim is unverified and left out.',
      'EMAIL: the site shows inquiries@stellarbayliving.com, used here. Its brochure shows inquiries@stellarbay.net instead, so try both. The brochure also says 741 homes, not 697.',
      'COMPLETION is blank: agents say Q2 2028, March 2029 and Q4 2029. One gives 28 Nov 2026 for groundbreaking.',
      'SIZE: 697 homes per the site and the notice (agents say 597). The notice says 30 storeys; the site says twin towers.',
      'PRICES are from two agents who agree. A third is rounder and higher (studio 7M, 2 bed 13M to 14M). Bathrooms are from an agent’s floor plans.',
    ],
    sources: ['https://www.stellarbay.net/', 'https://businessradar.co.ke/nairobi-projects-tracker/', 'https://block.ke/property/stellar-bay-studio-apartments-westlands/', 'https://realtors.co.ke/property/stellar-bay-apartments-for-sale-in-westlands-nairobi/', 'https://gna.co.ke/project/stellar-bay-westlands-parklands-studios-1-bed-plus-study-and-2-beds/'],
  },
  {
    name: 'Diamond Bay Residences',
    tagline: '1 and 2 bedroom apartments and 3 to 5 bedroom duplexes next to GTC, Westlands, from KES 8.84M. Heated pool, gym and café. Ready 2027.',
    description: `Diamond Bay Residences is Henbon’s development at 20 Westlands Road, next to the Global Trade Centre. Two towers hold 1 and 2 bedroom apartments, with a small collection of duplex penthouses at the top.

The homes

${list('1 bedroom, 68 sqm', '2 bedroom, all en-suite, 115 sqm', '2 bedroom with DSQ, all en-suite, 145 or 146 sqm', '3 bedroom duplex, 127 or 134 sqm', '4 bedroom duplex with study, 211 sqm, or 253 sqm with DSQ', '5 bedroom duplex with study and DSQ, 265 sqm')}

Kitchens come with a four-burner cooker, oven and extractor.

Shared spaces

${list('Heated pool, gym and yoga room', 'Residents’ lounge and café', 'Children’s play area', 'Supermarket and shop', 'Reception with concierge', 'Face-recognition access, CCTV and borehole', 'Three basement levels of parking')}

Buying off-plan

A 20% deposit secures a home, with the balance in instalments to completion, planned for September 2027. The prices shown are for cash buyers; instalment prices are higher.`,
    category: 'APARTMENT', addressLine: '20 Westlands Road, next to GTC', neighborhood: 'Westlands',
    latitude: -1.26736, longitude: 36.806717,
    priceFrom: 8_840_000, priceTo: 34_450_000, completion: '2027-09', stage: 'Under construction', numberOfUnits: '336', parking: 'Three basement levels',
    paymentPlans: ['20% deposit, balance in instalments to completion', 'Cash price'],
    features: ['Swimming pool', 'Gym', 'Yoga studio', 'Residents’ lounge', 'Café', 'Supermarket', 'Playground', 'Concierge', 'Elevator', 'Borehole', 'Backup generator', 'CCTV', 'Access control', '24/7 guards', 'Ample parking'],
    unitFeatures: ['Cooker, oven and extractor', 'Smart home features', 'En-suite bedrooms in 2 bedroom homes'],
    areaDescription: 'Beside the Global Trade Centre in the middle of Westlands, with offices, hotels and restaurants on foot and the Nairobi Expressway close by.',
    units: [
      { name: '1 Bedroom', bedrooms: 1, bathrooms: 1, sqm: 68, priceFrom: 8_840_000 },
      { name: '2 Bedroom', bedrooms: 2, bathrooms: 2, sqm: 115, priceFrom: 14_875_000, features: ['All en-suite'] },
      { name: '2 Bedroom Pro Max + DSQ', bedrooms: 2, bathrooms: 2, sqm: 145, priceFrom: 17_900_000, features: ['All en-suite', 'DSQ'] },
      { name: '2 Bedroom Gold + DSQ', bedrooms: 2, bathrooms: 2, sqm: 146, priceFrom: 18_020_000, features: ['All en-suite', 'DSQ'] },
      { name: '3 Bedroom Duplex Silver', bedrooms: 3, sqm: 127, priceFrom: 16_510_000, features: ['Two levels'] },
      { name: '3 Bedroom Duplex Gold', bedrooms: 3, sqm: 134, priceFrom: 17_420_000, features: ['Two levels'] },
      { name: '4 Bedroom Duplex + Study', bedrooms: 4, sqm: 211, priceFrom: 27_430_000, features: ['Two levels', 'Study'] },
      { name: '4 Bedroom Duplex + Study + DSQ', bedrooms: 4, sqm: 253, priceFrom: 32_890_000, features: ['Two levels', 'Study', 'DSQ'] },
      { name: '5 Bedroom Duplex + Study + DSQ', bedrooms: 5, sqm: 265, priceFrom: 34_450_000, features: ['Two levels', 'Study', 'DSQ'] },
    ],
    contact: {
      ownerName: 'Henbon Company Limited', email: 'marketing@henbon.co', phone: '+254716333355', website: 'https://henbon.co',
      about: 'Henbon has built homes in Nairobi since 2011. Its earlier projects include Kadeya Villas in Ngong, Mideya Gardens on Riara Lane, and Diamond Homes and Nandwa Ivy Residence on Othaya Road.', ...live,
    },
    notes: [
      'BATHROOMS for the 3, 4 and 5 bedroom duplexes are not published and default to 1. Fill them in before publishing. The 2 bedroom counts come from "all en-suite".',
      'CONTACT: Henbon’s own site gives marketing@henbon.co and +254 716 333 355, used here. The prospect list had wynee@henbon.co and 0714 440 912, from a directory.',
      'PRICES are cash prices from an agent (22 Oct 2026). Henbon’s site says from 8.84M overall, but 9.34M and 15.375M on its 1 and 2 bedroom pages: exactly 500,000 more, so probably the instalment prices. Confirm.',
      'OTHER 2 BEDROOM PRICES: another agent (6 Nov 2026) has 115 sqm from 14.375M, Gold from 16.35M and Pro Max from 17.4M.',
      'COMPLETION: September 2027 per Henbon; agents say August 2027.',
      'NAME: press coverage of the August 2025 launch calls it Diamond Bay Suites. 336 units is from a directory.',
    ],
    sources: ['https://henbon.co/', 'https://henbon.co/ongoing-projects', 'https://henbon.co/contact', 'https://block.ke/property/diamond-bay-residences-redefining-urban-luxury-on-westlands-road/', 'https://gna.co.ke/project/diamond-bay-residence-1-2-3-4-and-5-beds-dsq-and-duplexes/', 'https://nefroonhomes.com/developers/henbon-company-limited-developments-5dcc33ae'],
  },
  {
    name: 'Morvara Serviced Apartments',
    tagline: 'Hotel-style studios to 3 bedroom apartments on Muthithi Road, Westlands, from KES 6.5M. Heated rooftop pool, spa and restaurant. Ready 2028.',
    description: `Morvara is a 25-floor tower of hotel-style apartments on Muthithi Road in Westlands. The top two floors are given over to residents, with a heated pool, restaurant and gardens above the city.

The homes

${list('Studio, 48.5 sqm, with a balcony', '1 bedroom, 67 or 69 sqm, with two balconies', '2 bedroom, 102 or 118 sqm, two bathrooms', '3 bedroom with DSQ, 154 sqm')}

Kitchens come with a hood, oven and cooker, and every home has an intercom.

Shared spaces

${list('Heated rooftop pool, restaurant and bar on the 25th floor', 'Gym, yoga room, sauna and spa on the 24th floor', 'Games lounge and children’s playroom', 'Sky garden', 'Hotel-style reception, laundry and shop', 'Four levels of parking, borehole and backup generator')}

Buying off-plan

Pay 20% on signing, then 20%, 10%, 20% and 20% at six-month intervals, and the last 10% by completion, scheduled for December 2028. Construction started in January 2026.`,
    category: 'APARTMENT', addressLine: 'Muthithi Road', neighborhood: 'Westlands',
    latitude: -1.271686, longitude: 36.812826,
    priceFrom: 6_500_000, priceTo: 19_750_000, completion: '2028-12', stage: 'Under construction', parking: 'Two basements, ground floor and mezzanine',
    paymentPlans: ['20% deposit, then instalments every six months, final 10% by completion', '50% deposit at a lower price', 'Full payment at a lower price'],
    features: ['Swimming pool', 'Rooftop infinity pool', 'Gym', 'Yoga studio', 'Spa', 'Sauna', 'Rooftop restaurant', 'Rooftop terrace', 'Games room', 'Playground', 'Landscaped gardens', 'Laundry', 'Convenience store', 'Concierge', 'Elevator', 'Borehole', 'Backup generator', 'CCTV', 'Electric fence', '24/7 guards', 'Ample parking'],
    unitFeatures: ['Cooker, oven and hood', 'Intercom', 'Private balcony', 'Fibre internet ready'],
    areaDescription: 'Muthithi Road is a short walk from Broadwalk Mall and the Global Trade Centre, with Westlands’ hotels, offices and the Nairobi Expressway nearby.',
    units: [
      { name: 'Studio', bedrooms: 0, bathrooms: 1, sqm: 48.53, priceFrom: 6_500_000, features: ['Balcony'] },
      { name: '1 Bedroom B1', bedrooms: 1, bathrooms: 1, sqm: 67.31, priceFrom: 8_350_000, features: ['Two balconies'] },
      { name: '1 Bedroom B2', bedrooms: 1, bathrooms: 1, sqm: 68.99, priceFrom: 8_500_000, features: ['Two balconies'] },
      { name: '2 Bedroom C2', bedrooms: 2, bathrooms: 2, sqm: 102.16, priceFrom: 13_250_000, features: ['Three balconies'] },
      { name: '2 Bedroom C1', bedrooms: 2, bathrooms: 2, sqm: 117.89, priceFrom: 14_300_000 },
      { name: '3 Bedroom + DSQ', bedrooms: 3, bathrooms: 3, sqm: 154.25, priceFrom: 19_750_000, features: ['DSQ'] },
    ],
    contact: {
      ownerName: 'Western Palace Investment Ltd', email: 'sales@morvara.ke', phone: '+254112348888', whatsapp: '+254741676883', website: 'https://morvara.ke',
      about: 'Western Palace Investment Ltd is the developer of Morvara Serviced Apartments on Muthithi Road, Westlands.', ...live,
    },
    notes: [
      'EMAIL: sales@morvara.ke is used. The site also links sales@morvara.co.ke, but that domain has no mail records, so messages there may not arrive.',
      '118 SQM 2 BEDROOM: 14.3M per one agent (8 Oct 2026), used here; another says from 13.5M (9 Nov 2026). All other starting prices agree. The developer publishes none.',
      '3 BEDROOM BATHROOMS: one agent says 3, another 4, probably counting the DSQ.',
      'SERVICE CHARGE per month, from an agent: studio 7,000, 1 bed 10,000, 2 bed 12,000, 3 bed 15,000. Not shown on the page.',
      'TENURE: leasehold with sectional title, per an agent. Ask for the lease term.',
      'TRACK RECORD: an agent credits the same team with Smarthome and Amto View serviced apartments. Not shown on the page; add it if they confirm.',
    ],
    sources: ['https://morvara.ke/', 'https://block.ke/property/morvara-hotel-style-apartments-studio-1-2-3-bedroom-apartments-for-sale-in-westlands-nairobi-from-kes-6-5m/', 'https://realtors.co.ke/property/morvara-serviced-apartments/', 'https://gna.co.ke/project/morvara-serviced-apartments-studios-1-2-and-3-beds-plus-dsq/'],
  },
  {
    name: 'Le Mirage Residences',
    tagline: '2 and 3 bedroom apartments on Parklands Road, Westlands, from KES 19.05M, run with CityBlue Hotels. Rooftop pool, spa and courts. Ready 2027.',
    description: `Le Mirage is a residential tower by SMB Properties on Parklands Road in Westlands, managed in partnership with CityBlue Hotels. The developer plans more than 22 shared facilities, from a rooftop pool to squash and pickleball courts.

The homes

${list('2 bedroom, en-suite, 126 or 135 sqm', '3 bedroom with DSQ, 207 sqm', '3 bedroom, 210 or 266 sqm', '3 bedroom duplex')}

Homes have private balconies, open-plan kitchens and large windows.

Shared spaces

${list('Heated rooftop infinity pool and garden', 'Gym, yoga deck and spa', 'Squash, badminton and pickleball courts', 'Cinema, games area and restaurant', 'Children’s play area and barbecue space', 'Borehole, automatic power backup, CCTV and electric fence')}

Buying off-plan

A 30% deposit secures a home, with the balance in instalments to completion, expected in December 2027.`,
    category: 'APARTMENT', addressLine: 'Parklands Road', neighborhood: 'Westlands',
    latitude: -1.262096, longitude: 36.809433,
    priceFrom: 19_050_000, priceTo: 65_000_000, completion: '2027-12', stage: 'Under construction', parking: 'Multi-level parking',
    paymentPlans: ['30% deposit, balance in instalments to completion'],
    features: ['Swimming pool', 'Rooftop infinity pool', 'Gym', 'Yoga studio', 'Spa', 'Squash court', 'Badminton court', 'Pickleball court', 'Cinema', 'Games room', 'Restaurant', 'Rooftop terrace', 'Landscaped gardens', 'Barbecue area', 'Playground', 'Elevator', 'Borehole', 'Backup generator', 'CCTV', 'Access control', 'Electric fence', 'Ample parking'],
    unitFeatures: ['Private balcony', 'Open-plan kitchen', 'En-suite bedrooms', 'Built-in wardrobes'],
    areaDescription: 'Parklands Road sits between Westlands and Parklands, a few minutes from Sarit Centre, Westgate and Aga Khan University Hospital.',
    units: [
      { name: '2 Bedroom · 126 sqm', bedrooms: 2, bathrooms: 2, sqm: 125.6, priceFrom: 19_050_000, priceTo: 21_800_000, features: ['En-suite'] },
      { name: '2 Bedroom · 135 sqm', bedrooms: 2, bathrooms: 2, sqm: 134.9, priceFrom: 19_850_000, priceTo: 23_100_000, features: ['En-suite'] },
      { name: '3 Bedroom + DSQ · 207 sqm', bedrooms: 3, bathrooms: 3, sqm: 207.1, priceFrom: 30_400_000, priceTo: 34_600_000, features: ['DSQ'] },
      { name: '3 Bedroom · 210 sqm', bedrooms: 3, bathrooms: 3, sqm: 210, priceFrom: 35_000_000 },
      { name: '3 Bedroom · 266 sqm', bedrooms: 3, bathrooms: 3, sqm: 265.8, priceFrom: 44_350_000 },
      { name: '3 Bedroom Duplex', bedrooms: 3, bathrooms: 3, priceFrom: 65_000_000, features: ['Two levels'] },
    ],
    contact: {
      ownerName: 'SMB Properties', email: 'sales@smbproperties.co.ke', phone: '+254110052052', website: 'https://smbproperties.co.ke',
      about: 'SMB Properties is a family-led developer working in Nairobi and Mombasa. Its projects include SMB Suites in Kizingo and SMB Karura near Karura Forest.', ...live,
    },
    notes: [
      'DEPOSIT: 30% per two agents, used here; a third says 20%.',
      'PRICES are from agents (8 Oct 2026) and come from the developer’s price sheets. Another agent has the 207 sqm home from 30.15M.',
      'SOLD OUT, so left out: the 1 bedrooms (71 to 74 sqm). SMB’s own site still lists them, and its 2025 advert also mentions 4 bedrooms that no agent shows.',
      'BATHROOMS for the 3 bedroom homes come from one agent’s listing; the 210 and 266 sqm homes and the duplex are assumed the same. The duplex size is not published.',
      'COMPLETION: "late 2027"; agents read it as December.',
      'CONTACT is from SMB’s 2025 advert, which also has +254 729 888 338. SMB’s website shows +254 722 786 572 and gives the company as SMB Le Mirage Limited.',
      'HOTEL: ask how CityBlue’s management works, which floors are hotel-run and what it costs owners.',
    ],
    sources: ['https://smbproperties.co.ke/', 'https://cdnc.heyzine.com/files/uploaded/9a1b5a55caa1727b5fd5716ad263c7c780e21fd2.pdf (page 12)', 'https://gna.co.ke/project/le-mirage-westlands-1-2-and-3-beds-some-duplex-and-dsq/', 'https://block.ke/property/le-mirage-residences-westlands-2-3-bedroom-apartments/', 'https://realtors.co.ke/property/le-mirage-ressidential-apartments-for-sale-in-westlands/'],
  },
  {
    name: 'Grosvenor Residences',
    tagline: '1 and 2 bedroom apartments next to the GTC towers in Westlands, from KES 8.9M. Rooftop and courtyard pools, gym and lounges. Ready 2027.',
    description: `Grosvenor Residences is a 30-floor tower on Westlands Road, right next to the Global Trade Centre. It offers 1 and 2 bedroom homes, some with a study, and has one pool on the roof and another in the courtyard.

The homes

${list('1 bedroom, 56 or 69 sqm', '2 bedroom, 90 or 106 sqm')}

Kitchens come fitted with a cooker and hood, and doors have smart locks.

Shared spaces

${list('Rooftop pool and courtyard pool', 'Gym and yoga area', 'Business lounge and residents’ lounge', 'Café and games room', 'Children’s play area', 'Borehole, power backup, CCTV and 24/7 security')}

Buying off-plan

Choose a 20% deposit, or 40% for a bigger discount, with the balance in stages to completion, expected in the third quarter of 2027.`,
    category: 'APARTMENT', addressLine: '35 Westlands Road, next to GTC', neighborhood: 'Westlands',
    latitude: -1.269083, longitude: 36.808639, exactPin: true,
    priceFrom: 8_900_000, completion: '2027-09', stage: 'Under construction',
    paymentPlans: ['20% deposit, balance in stages to completion', '40% deposit with a bigger discount'],
    features: ['Swimming pool', 'Rooftop pool', 'Gym', 'Yoga studio', 'Business lounge', 'Residents’ lounge', 'Café', 'Games room', 'Playground', 'Landscaped gardens', 'Barbecue area', 'Elevator', 'Borehole', 'Backup generator', 'CCTV', 'Electric fence', '24/7 guards', 'Ample parking'],
    unitFeatures: ['Fitted kitchen with cooker and hood', 'Smart door lock', 'Balcony'],
    areaDescription: 'Next door to the Global Trade Centre, with its offices, hotel and shops, and a few minutes from Sarit Centre and the Nairobi Expressway.',
    units: [
      { name: '1 Bedroom · 56 sqm', bedrooms: 1, bathrooms: 1, sqm: 56, priceFrom: 8_900_000 },
      { name: '1 Bedroom · 69 sqm', bedrooms: 1, bathrooms: 1, sqm: 69 },
      { name: '2 Bedroom · 90 sqm', bedrooms: 2, bathrooms: 2, sqm: 90 },
      { name: '2 Bedroom · 106 sqm', bedrooms: 2, bathrooms: 2, sqm: 106 },
    ],
    contact: {
      ownerName: 'Pinecrest Paradise Investment Co Ltd', email: 'sales@pinecrestea.co.ke', phone: '+254795699999', whatsapp: '+254795699999', website: 'https://grosvenor.co.ke',
      about: 'Pinecrest Paradise Investment Co Ltd is the developer of Grosvenor Residences, designed by 3H Designs.', ...live,
    },
    notes: [
      '2 BEDROOMS: two agents marked them sold out (9 and 14 Oct 2026), but the developer’s site still offers them, so they are listed without a price. Ask, and remove them if gone.',
      'PRICE: the developer says from 8.9M, used here. Agents show less: 8.1M to 9.9M (Oct 2026), or 7.7M with a 40% deposit (Aug 2026).',
      'COMPLETION: Q3 2027 per three agents, so September is a placeholder month. Another says June 2027.',
      'LAYOUTS: the developer also offers 1 and 2 bedrooms with a study but does not say which sizes they are. The larger size of each is the likely one.',
      'SIZES, the 30 floors and the 35 Westlands Road address are from agents. The pin is from the developer’s own map.',
      'SECOND PHONE on the site: +254 797 222 888. It also shows sales@grosvenor.co.ke in its code.',
    ],
    sources: ['https://grosvenor.co.ke/', 'https://gna.co.ke/project/grosvenor-residences-westlands-1-and-2-bedrooms/', 'https://realtors.co.ke/property/grosvenor-residences-apartments-in-westlands-1-2-bed-for-sale/', 'https://block.ke/property/grosvenor-residences-1-2-bedroom-apartments-for-sale-in-westlands/', 'https://villawatchkenya.com/listing/grosvenor-residences-westlands-apartments-for-sale/'],
  },
];
