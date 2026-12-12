import type { DraftListing } from './batch-1.js';

/**
 * Eight developments from the December prospect list whose developer publishes
 * its own site: Oak Group (3), Anno Real Estate (3), HomeFor and Gesi
 * Properties. Read on 12 December 2026: the developer's site and brochure
 * first, Block (block.ke) project sheets for prices the developer leaves out.
 */
const list = (...items: string[]) => items.map((i) => `• ${i}`).join('\n');
const ON = '12 Dec 2026';

const OAK = {
  ownerName: 'Oak Group (The Oak Residences)', email: 'info@oakgroup.co.ke', phone: '+254110378960', whatsapp: '+254110378960', website: 'https://oakgroup.co.ke',
  about: 'Oak Group builds apartment towers in Kilimani, Lavington and Westlands under the Oak Residences name, including Luna Oak, Oak Breeze, Oak West, Crystal Oak and Venus Oak.',
  showContact: true, emailsEnabled: true,
};

const ANNO = {
  ownerName: 'Anno Real Estate Investments', email: 'info@annodevelopers.com', phone: '+254705669214', website: 'https://annodevelopers.com',
  about: 'Anno Real Estate Investments (Anno Developers) builds apartments in Kilimani, including Tsavorite Gardens, Emerald Residences, Njemwa Residence and Padmore Residences. Its earlier Marcus Garden project of 164 homes was handed over in 2020. It also manages property and furnished rentals.',
  showContact: true, emailsEnabled: true,
};

const HOMEFOR = {
  ownerName: 'HomeFor (Luster Arbor Residency)', email: 'luster@homefor.co.ke', phone: '+254704777777', website: 'https://homefor.co.ke',
  about: 'HomeFor is the developer behind Luster Arbor Residency in Kileleshwa. Its sales office is on Vihiga Road, Kileleshwa, open Monday to Friday 8am to 5pm and Saturday 9am to 1pm.',
  showContact: true, emailsEnabled: true,
};

const GESI = {
  ownerName: 'Gesi Properties', email: 'info@gesiproperties.com', phone: '+254702585899', whatsapp: '+254702585899', website: 'https://www.gesiproperties.com',
  about: 'Gesi Properties develops apartments in Parklands, including Sultana Residency, Akshar Heights, Lulu Residency and Riyada Apartments. Its office is on the 7th floor of Diamond Plaza 2, 4th Parklands Avenue.',
  showContact: true, emailsEnabled: true,
};

export const BATCH: DraftListing[] = [
  {
    name: 'Oak Breeze Residency',
    tagline: '1 and 2 bedroom apartments in a cul-de-sac off Wood Avenue, Kilimani, by Oak Group, from KES 5.65M. Rooftop pool, gym, spa and café. 20% down, due June 2028.',
    description: `Oak Breeze Residency is two apartment blocks in a quiet cul-de-sac off Wood Avenue in Kilimani, by Oak Group. It offers 1 and 2 bedroom homes close to Yaya Centre, embassies and Kilimani’s restaurants, with a rooftop pool and garden.

The homes

${list(
  '1 bedroom, 45 sqm, from KES 5,850,000 (floors 10 to 16)',
  '1 bedroom, 50 sqm, two layouts, from KES 6,250,000',
  '1 bedroom, 59 sqm, from KES 7,400,000',
  '2 bedroom, 91 sqm, corner home, from KES 11,400,000',
  '2 bedroom, 95 sqm, larger lounge, from KES 11,900,000',
  '2 bedroom, 96 sqm, both bedrooms en-suite, from KES 12,000,000',
)}

Every home has a balcony, an open-plan kitchen and a laundry area.

Shared spaces

${list(
  'Rooftop swimming pool and rooftop garden',
  'Fully fitted gym and spa',
  'Coffee lounge and a minimart in the building',
  'Indoor children’s play area',
  'Conference room and ground-floor reception',
  'Three lifts in each block, backup generator and borehole water',
)}

Paying for it

20% on booking, then the balance in monthly instalments through construction, about 33 months. Completion is planned for June 2028.`,
    category: 'APARTMENT', addressLine: 'Off Wood Avenue', neighborhood: 'Kilimani', researchedOn: ON,
    latitude: -1.2908, longitude: 36.7869,
    priceFrom: 5_650_000, priceTo: 12_000_000, completion: '2028-06', stage: 'Off-plan',
    paymentPlans: ['20% deposit on booking', 'Balance in monthly instalments over about 33 months'],
    features: ['Swimming pool', 'Rooftop pool', 'Rooftop terrace', 'Gym', 'Spa', 'Café', 'Minimart', 'Playground', 'Meeting rooms', 'Concierge', 'Elevator', 'Backup generator', 'Borehole', 'CCTV', '24/7 guards'],
    unitFeatures: ['Balcony', 'Open-plan kitchen', 'Laundry area', 'All en-suite 96 sqm 2 bedroom'],
    areaDescription: 'Wood Avenue runs through the heart of Kilimani, a short walk from Yaya Centre and Kilimani Mall, with Argwings Kodhek Road, Ngong Road, embassies, banks and international schools close by.',
    units: [
      { name: '1 Bedroom 45 sqm', bedrooms: 1, bathrooms: 1, sqm: 45, priceFrom: 5_850_000, priceTo: 6_100_000, description: 'KES 5.85M on floors 10 to 16, KES 6.1M on floors 17 to 24.' },
      { name: '1 Bedroom 50 sqm', bedrooms: 1, bathrooms: 1, sqm: 50, priceFrom: 6_250_000 },
      { name: '1 Bedroom 59 sqm', bedrooms: 1, bathrooms: 1, sqm: 59, priceFrom: 7_400_000 },
      { name: '2 Bedroom 91 sqm', bedrooms: 2, sqm: 91, priceFrom: 11_400_000, description: 'Corner home with windows on two sides.' },
      { name: '2 Bedroom 95 sqm', bedrooms: 2, sqm: 95, priceFrom: 11_900_000 },
      { name: '2 Bedroom 96 sqm', bedrooms: 2, bathrooms: 2, sqm: 96, priceFrom: 12_000_000, description: 'Both bedrooms en-suite.' },
    ],
    contact: OAK,
    notes: [
      'DEVELOPER: Oak Group’s site lists the project; Block says it is managed by DMIS Company Limited, which filed the NEMA notice for 320 homes off Wood Avenue. The brochure gives dmiscompanyltd@gmail.com and two other numbers; we used Oak Group’s main line.',
      'PRICES: the site says “from KES 5,650,000”; the unit prices are Block’s (floor-dependent). Confirm the current list.',
      'COMPLETION June 2028 and the 33-month plan are from Block; the developer’s site gives no date.',
      'BATHROOMS for the 91 and 95 sqm 2 bedrooms are not published; the plans show two.',
      'SIZES are gross, from the brochure.',
    ],
    sources: ['https://oakgroup.co.ke/properties/oak-breeze/', 'https://oakgroup.co.ke/wp-content/uploads/2025/09/OAK-BREEZE-BROCHURE.pdf', 'https://block.ke/property/oak-breeze-residences-wood-avenue-kilimani/'],
  },
  {
    name: 'Brookside Oak Residency',
    tagline: '1, 2 and 3 bedroom apartments on Muguga Green, Westlands, next to Safaricom, by Oak Group, from KES 8.2M. Rooftop padel court and heated pools. Due June 2029.',
    description: `Brookside Oak Residency is a 26-floor development of three towers on Muguga Green Road in Westlands, inside the UN blue zone and next door to Safaricom’s headquarters. It is built by Oak Group.

Homes run from the 5th to the 26th floor. Blocks A and B hold the 1 and 2 bedroom homes, with six lifts, and Block C the 3 bedroom homes, with four.

The homes

${list(
  '1 bedroom, 65 sqm, from KES 8,800,000',
  '1 bedroom, 70 sqm, with a guest cloakroom and bath, from KES 9,500,000',
  '1 bedroom, 75 sqm, with a larger laundry, from KES 10,000,000',
  '1 bedroom with study space, 89 sqm, walk-in closet, from KES 12,000,000',
  '2 bedroom, 100 sqm, two layouts, from KES 13,500,000',
  '2 bedroom, 118 sqm, twin en-suite bedrooms and a kitchen island, from KES 16,000,000',
  '3 bedroom, 142 to 145 sqm, from KES 19,200,000',
  '3 bedroom with DSQ, 172 to 200 sqm, four layouts, from KES 23,200,000',
)}

Shared spaces

${list(
  'Rooftop padel court, sky lounge, garden chill zone and heated pool',
  'Indoor heated pools, fitness centre and sauna on the 4th floor',
  'Residents’ clubhouse, cinema and a home working hub',
  'Indoor children’s play area and landscaped garden',
  'Two receptions with concierge desks, café and minimart',
  'Six levels of parking',
)}

Paying for it

KES 500,000 or 1,000,000 to book, 20% as the down payment, then 10 to 15% every six months until completion. Construction runs from February 2026 to June 2029.`,
    category: 'APARTMENT', addressLine: 'Muguga Green Road', neighborhood: 'Westlands', researchedOn: ON,
    latitude: -1.2566, longitude: 36.7929,
    priceFrom: 8_200_000, priceTo: 27_000_000, completion: '2029-06', stage: 'Under construction', parking: 'Six levels of parking',
    paymentPlans: ['KES 500,000 or 1,000,000 to book', '20% down payment', '10 to 15% every six months until completion'],
    features: ['Swimming pool', 'Heated pool', 'Rooftop terrace', 'Padel court', 'Gym', 'Sauna', 'Spa', 'Yoga studio', 'Cinema', 'Clubhouse', 'Co-working space', 'Playground', 'Landscaped gardens', 'Café', 'Minimart', 'Concierge', 'Elevator', 'CCTV', '24/7 guards'],
    unitFeatures: ['Balcony', 'En-suite main bedroom with bath and shower', 'Walk-in closet in larger homes', 'DSQ in the larger 3 bedroom homes'],
    areaDescription: 'Muguga Green sits in Westlands’ Brookside area, inside the UN blue zone, seven minutes from Sarit Centre and MP Shah Hospital, nine from Nairobi International School and about sixteen from Village Market and the UN offices in Gigiri.',
    units: [
      { name: '1 Bedroom 65 sqm', bedrooms: 1, bathrooms: 1, sqm: 65, priceFrom: 8_800_000 },
      { name: '1 Bedroom 70 sqm', bedrooms: 1, bathrooms: 1, sqm: 70, priceFrom: 9_500_000, description: 'Guest cloakroom; bath and shower in the en-suite.' },
      { name: '1 Bedroom 75 sqm', bedrooms: 1, bathrooms: 1, sqm: 75, priceFrom: 10_000_000 },
      { name: '1 Bedroom + Study 89 sqm', bedrooms: 1, bathrooms: 1, sqm: 89, priceFrom: 12_000_000, description: 'Study space, dining island and walk-in closet.' },
      { name: '2 Bedroom 100 sqm', bedrooms: 2, bathrooms: 2, sqm: 100, priceFrom: 13_500_000 },
      { name: '2 Bedroom 118 sqm', bedrooms: 2, bathrooms: 2, sqm: 118, priceFrom: 16_000_000, description: 'Twin en-suite bedrooms, guest cloakroom and kitchen island.' },
      { name: '3 Bedroom 142 sqm', bedrooms: 3, bathrooms: 3, sqm: 142, priceFrom: 19_200_000 },
      { name: '3 Bedroom 145 sqm', bedrooms: 3, sqm: 145, priceFrom: 19_600_000 },
      { name: '3 Bedroom + DSQ 172 sqm', bedrooms: 3, bathrooms: 3, sqm: 172, priceFrom: 23_200_000 },
      { name: '3 Bedroom + DSQ 186 sqm', bedrooms: 3, bathrooms: 3, sqm: 186, priceFrom: 25_000_000 },
      { name: '3 Bedroom + Study + DSQ 200 sqm', bedrooms: 3, bathrooms: 3, sqm: 200, priceFrom: 27_000_000 },
    ],
    contact: OAK,
    notes: [
      'PRICES: the site says “from KES 8,200,000”; the brochure’s cheapest home is 8.8M. Unit prices are from the brochure.',
      'SERVICE CHARGE (brochure): KES 9,000 a month for 1 bedroom, 11,000 for 2, 14,000 for 3, 17,000 for 3 + DSQ.',
      'PAYMENT: the brochure asks for the 20% “by February 2026”, now passed; confirm the current terms.',
      'RETURNS: the brochure has ROI sheets and “10% appreciation”; left off the page.',
      'BROCHURE is 36 MB, too large to attach; floor plans are taken from it. Its site link: oakgroup.co.ke/wp-content/uploads/2017/12/BrooksideOak-Presentation.pdf.',
      'BATHROOMS for the 145 sqm 3 bedroom are not given.',
    ],
    sources: ['https://oakgroup.co.ke/properties/brookside-oak/', 'https://oakgroup.co.ke/wp-content/uploads/2017/12/BrooksideOak-Presentation.pdf', 'https://block.ke/property/brookside-oak-residency-1-2-3-bed-luxury-apartments-in-the-un-blue-zone-muguga-green-westlands/'],
  },
  {
    name: 'Crystal Oak Residency',
    tagline: '3, 4 and 5 bedroom apartments, all en-suite with a DSQ, on Othaya Road, by Oak Group, from KES 24M. Heated pool, restaurant, café. Only 150 homes.',
    description: `Crystal Oak Residency is a 23-floor development of only 150 homes on Othaya Road, a minute from Valley Arcade and Quickmart Lavington. It is built by Oak Group and planned for families who want space.

The homes

${list(
  '3 bedroom, 205 sqm, all en-suite with a DSQ, from KES 24,000,000',
  '4 bedroom, 228 sqm, all en-suite with a DSQ, from KES 26,000,000',
  '4 bedroom with study, 275 sqm, all en-suite with a DSQ, from KES 31,000,000',
  '5 bedroom with study, 367 sqm, with a private lift opening into the home, from KES 41,000,000',
)}

Shared spaces

About 1,200 sqm of them:

${list(
  'Heated swimming pool',
  'Gym and yoga room',
  'Restaurant and café',
  'Large children’s play area',
  'Multifunctional hall for events',
)}

Paying for it

20% to reserve, then the balance in instalments until completion, planned for May 2027. A show apartment is ready to view.`,
    category: 'APARTMENT', addressLine: 'Othaya Road', neighborhood: 'Kileleshwa', researchedOn: ON,
    latitude: -1.2829, longitude: 36.7788,
    priceFrom: 24_000_000, priceTo: 41_000_000, completion: '2027-05', stage: 'Under construction', numberOfUnits: '150',
    paymentPlans: ['20% deposit', 'Balance in instalments until completion'],
    features: ['Swimming pool', 'Heated pool', 'Gym', 'Yoga studio', 'Restaurant', 'Café', 'Playground', 'Function hall', 'Elevator', 'CCTV', '24/7 guards'],
    unitFeatures: ['All en-suite bedrooms', 'DSQ in every home', 'Study in the larger homes', 'Private lift in the 5 bedroom homes', 'Wide balconies'],
    areaDescription: 'Othaya Road runs between Kileleshwa and Lavington. Valley Arcade and Quickmart Lavington are a minute away, Riara, Rusinga, Brookhouse and Cavina schools about three minutes, Lavington Mall three and The Junction five.',
    units: [
      { name: '3 Bedroom + DSQ', bedrooms: 3, bathrooms: 3, sqm: 205, priceFrom: 24_000_000 },
      { name: '4 Bedroom + DSQ', bedrooms: 4, bathrooms: 4, sqm: 228, priceFrom: 26_000_000 },
      { name: '4 Bedroom + Study + DSQ', bedrooms: 4, bathrooms: 4, sqm: 275, priceFrom: 31_000_000 },
      { name: '5 Bedroom + Study + DSQ', bedrooms: 5, bathrooms: 5, sqm: 367, priceFrom: 41_000_000, description: 'A private lift opens directly into the home.' },
    ],
    contact: OAK,
    notes: [
      'AREA: the site says Lavington, the brochure says Kileleshwa; Othaya Road is the border. Filed under Kileleshwa.',
      'PRICES and the May 2027 date are from Block; the developer’s site gives “from KES 24,000,000” only.',
      'BROCHURE contacts: a separate sales email and numbers on the cover; we used Oak Group’s main line. The brochure is 13 MB and not attached.',
      'BATHROOMS: all bedrooms are en-suite, so bathrooms equal bedrooms, not counting the DSQ or guest toilet.',
      'SIZES are gross.',
    ],
    sources: ['https://oakgroup.co.ke/properties/crystal-oak/', 'https://oakgroup.co.ke/wp-content/uploads/2025/12/Crystal-oak-brochure.pdf', 'https://block.ke/property/crystal-oak-residency-luxury-living-on-othaya-road/'],
  },
  {
    name: 'Tsavorite Gardens',
    tagline: '1, 2 and 3 bedroom apartments on Wood Garden Road off Wood Avenue, Kilimani, by Anno, from KES 5.9M. Heated pool, sky lounge, show flats open. Due December 2026.',
    description: `Tsavorite Gardens is an apartment development by Anno Real Estate on Wood Garden Road, off Wood Avenue in Kilimani, about 400 metres from Yaya Centre. Furnished show apartments are open by appointment.

The homes

${list(
  '1 bedroom, 50 sqm, from KES 5,900,000',
  '1 bedroom, 55 sqm, from KES 6,500,000',
  '1 bedroom, 60 sqm, from KES 6,900,000',
  '2 bedroom, 92 sqm, from KES 9,500,000',
  '2 bedroom, 102 sqm, from KES 10,500,000',
  '2 bedroom, 112 sqm, from KES 11,500,000',
  '3 bedroom, 125 sqm, three bathrooms and a guest toilet, from KES 13,500,000',
)}

Every 1 bedroom is en-suite.

Shared spaces

${list(
  'Heated swimming pool',
  'Gym of about 400 sqm with a yoga corner',
  'Children’s play area of about 400 sqm',
  'Central garden, rooftop garden and sky lounge',
  'Three basement parking levels',
)}

Paying for it

Cash, a 20% deposit with instalments, or a 30% deposit with a mortgage for the balance (cash price plus KES 1M). Completion is planned for December 2026.`,
    category: 'APARTMENT', addressLine: 'Wood Garden Road, off Wood Avenue', neighborhood: 'Kilimani', researchedOn: ON,
    latitude: -1.2918, longitude: 36.7858,
    priceFrom: 5_900_000, priceTo: 13_500_000, completion: '2026-12', stage: 'Nearing completion', parking: 'Three basement levels',
    paymentPlans: ['Cash', '20% deposit, balance in instalments', '30% deposit with a mortgage for the balance (cash price plus KES 1M)'],
    features: ['Swimming pool', 'Heated pool', 'Gym', 'Yoga studio', 'Playground', 'Landscaped gardens', 'Rooftop terrace', 'Residents’ lounge', 'Basement parking', 'Elevator', 'CCTV', '24/7 guards'],
    unitFeatures: ['En-suite 1 bedroom homes', 'Balcony', 'Laundry area', 'Fitted kitchen'],
    areaDescription: 'Wood Garden Road is a quiet street off Wood Avenue in Kilimani, about 400 metres from Yaya Centre, with Kilimani’s schools, hospitals, restaurants and Argwings Kodhek Road nearby.',
    units: [
      { name: '1 Bedroom 50 sqm', bedrooms: 1, bathrooms: 1, sqm: 50, priceFrom: 5_900_000 },
      { name: '1 Bedroom 55 sqm', bedrooms: 1, bathrooms: 1, sqm: 55, priceFrom: 6_500_000 },
      { name: '1 Bedroom 60 sqm', bedrooms: 1, bathrooms: 1, sqm: 60, priceFrom: 6_900_000 },
      { name: '2 Bedroom 92 sqm', bedrooms: 2, bathrooms: 2, sqm: 92, priceFrom: 9_500_000 },
      { name: '2 Bedroom 102 sqm', bedrooms: 2, sqm: 102, priceFrom: 10_500_000 },
      { name: '2 Bedroom 112 sqm', bedrooms: 2, sqm: 112, priceFrom: 11_500_000 },
      { name: '3 Bedroom 125 sqm', bedrooms: 3, bathrooms: 3, sqm: 125, priceFrom: 13_500_000, description: 'Three bathrooms and a guest toilet.' },
    ],
    contact: ANNO,
    notes: [
      'SOURCES: Anno’s own page has no prices, sizes or dates; all of those are from Block. Anno’s page is dated March 2024.',
      'OFFER: Block lists the 92 sqm 2 bedroom at KES 8.5M as a limited offer (from 9.5M). Left off the page.',
      'NUMBER OF HOMES: Block says 560; a 2023 Standard article says “over 300”. Left blank.',
      'FLOORS: Block says a 17-storey tower; Anno’s render shows two towers. Left off the page.',
      'BATHROOMS for the 102 and 112 sqm homes are not given.',
      'ANNO also lists 0112488888 and admin@annodevelopers.com.',
    ],
    sources: ['https://annodevelopers.com/property/tsavorite-gardens/', 'https://block.ke/property/tsavorite-gardens-kilimani-1-2-3-bedroom-apartments-for-sale/', 'https://citizen.digital/news/anno-developers-to-launch-its-latest-project-tsavorite-gardens-n330154'],
  },
  {
    name: 'Emerald Residences',
    tagline: 'Hotel-style studio, 1 and 2 bedroom apartments on Menelik Road, Kilimani, by Anno, from KES 5.3M. Sky garden, clubhouse, pool and gym. Completing 2026.',
    description: `Emerald Residences is a hotel-style apartment tower of 128 homes on Menelik Road in Kilimani, by Anno Real Estate. It has a sky garden, a clubhouse and a pool, and is a minute’s walk from Quickmart Kilimani and the Nairobi Women’s Hospital.

The homes

${list(
  'Studio, 45 sqm, from KES 5,300,000',
  '1 bedroom, 55, 65 or 70 sqm, from KES 6,000,000',
  '2 bedroom, 80, 85, 95 or 100 sqm, from KES 8,500,000',
)}

Shared spaces

${list(
  'Rooftop sky garden and lounge',
  'Clubhouse',
  'Swimming pool and gym',
  'Parking',
)}

Paying for it

Cash buyers pay 50% and the balance within 90 days. Instalment buyers pay 20% and the balance before completion, planned for July 2026.`,
    category: 'APARTMENT', addressLine: 'Menelik Road', neighborhood: 'Kilimani', researchedOn: ON,
    latitude: -1.2955, longitude: 36.7838,
    priceFrom: 5_300_000, priceTo: 10_500_000, completion: '2026-07', stage: 'Nearing completion', numberOfUnits: '128',
    paymentPlans: ['Cash: 50% deposit, balance within 90 days', 'Instalments: 20% deposit, balance before completion'],
    features: ['Swimming pool', 'Gym', 'Clubhouse', 'Rooftop terrace', 'Landscaped gardens', 'Secure parking', 'Elevator', 'CCTV', '24/7 guards'],
    unitFeatures: ['Balcony', 'Fitted kitchen', 'Air conditioning'],
    areaDescription: 'Menelik Road links Kilimani Road and Ngong Road. Quickmart Kilimani and the Nairobi Women’s Hospital are a minute’s walk, and Prestige Plaza, Adlife Plaza and Yaya Centre about five minutes’ drive.',
    units: [
      { name: 'Studio', bedrooms: 0, bathrooms: 1, sqm: 45, priceFrom: 5_300_000 },
      { name: '1 Bedroom 55 sqm', bedrooms: 1, bathrooms: 1, sqm: 55, priceFrom: 6_000_000 },
      { name: '1 Bedroom 65 sqm', bedrooms: 1, bathrooms: 1, sqm: 65, priceFrom: 7_000_000 },
      { name: '1 Bedroom 70 sqm', bedrooms: 1, bathrooms: 1, sqm: 70, priceFrom: 7_500_000 },
      { name: '2 Bedroom 80 sqm', bedrooms: 2, sqm: 80, priceFrom: 8_500_000 },
      { name: '2 Bedroom 85 sqm', bedrooms: 2, sqm: 85, priceFrom: 9_000_000 },
      { name: '2 Bedroom 95 sqm', bedrooms: 2, sqm: 95, priceFrom: 10_000_000 },
      { name: '2 Bedroom 100 sqm', bedrooms: 2, sqm: 100, priceFrom: 10_500_000 },
    ],
    contact: ANNO,
    notes: [
      'COMPLETION was July 2026 per Block, now past. Check whether it is finished or still selling before publishing; switch the stage to Completed if so.',
      'STUDIOS: Anno says 1 and 2 bedroom only; Block also lists a 45 sqm studio. Confirm.',
      'PRICES and sizes are Block’s; Anno’s page has none.',
      'BATHROOMS for the 2 bedrooms are not given; the plan shows two.',
    ],
    sources: ['https://annodevelopers.com/property/emerald-residences/', 'https://block.ke/property/2-bedroom-apartments-for-sale-in-kilimani-nairobi-emerald-residences/'],
  },
  {
    name: 'Njemwa Residence',
    tagline: '1, 2 and 3 bedroom apartments off Wood Avenue, Kilimani, two minutes’ walk from Yaya Centre, by Anno. KES 4.7M to 12.7M. Pool, gym and clubhouse.',
    description: `Njemwa Residence (also called Njemwa Gardens) is an apartment building by Anno Real Estate in Kilimani, two minutes’ walk from Yaya Centre. It offers 1, 2 and 3 bedroom homes priced from KES 4.7M to 12.7M.

The homes

Kitchens come fitted with a built-in oven, hob, hood, microwave and fridge.

Shared spaces

${list(
  'Swimming pool',
  'Fully equipped fitness centre',
  'Clubhouse and reception',
  'Children’s play zone',
  'High-speed lifts and ample parking',
  'Backup generator and borehole',
  'CCTV, access control and a management team on site day and night',
)}`,
    category: 'APARTMENT', addressLine: 'Off Wood Avenue, near Yaya Centre', neighborhood: 'Kilimani', researchedOn: ON,
    latitude: -1.2922, longitude: 36.7880,
    priceFrom: 4_700_000, priceTo: 12_700_000, completion: '2026-05', stage: 'Nearing completion',
    paymentPlans: [],
    features: ['Swimming pool', 'Gym', 'Clubhouse', 'Playground', 'Concierge', 'Elevator', 'Ample parking', 'Backup generator', 'Borehole', 'CCTV', 'Access control', '24/7 guards'],
    unitFeatures: ['Built-in oven and hob', 'Kitchen hood', 'Microwave', 'Fridge', 'Plaster ceilings'],
    areaDescription: 'The building is two minutes’ walk from Yaya Centre in Kilimani, about 15 minutes from Westlands, 20 from the city centre and 30 from JKIA.',
    units: [
      { name: '1 Bedroom', bedrooms: 1, bathrooms: 1, priceFrom: 4_700_000 },
      { name: '2 Bedroom', bedrooms: 2 },
      { name: '3 Bedroom', bedrooms: 3, priceTo: 12_700_000 },
    ],
    contact: ANNO,
    notes: [
      'SOURCE: Anno’s page only (March 2024): price range 4.7M–12.7M and completion May 2026, now past. Check status before publishing.',
      'NAME: your list paired it with “Skyline Wood Avenue”. Block’s Skyline pages (18 storeys, 1 bed + study 75 sqm from 8M, 2 bed 100 sqm from 10.9M, late 2026) do not name Anno, so they were not used. Confirm with Anno whether they are the same building.',
      'SIZES, unit prices, floors, number of homes and payment plan are not published.',
      'MAP PIN is near Yaya Centre, not the plot.',
    ],
    sources: ['https://annodevelopers.com/property/njemwa-residence/'],
  },
  {
    name: 'Luster Arbor Residency',
    tagline: 'Studio to 4 bedroom apartments on Vihiga Road, Kileleshwa, from KES 3.45M. Pool, sauna, cinema, yoga and reading rooms. 20% down, due October 2027.',
    description: `Luster Arbor Residency is two 22-floor towers on Vihiga Road in Kileleshwa, with nine homes a floor. It is built by HomeFor, whose sales office is on the same road.

The homes

${list(
  'Mini 1 bedroom, 35 sqm, from KES 3,450,000',
  'Mini 1 bedroom, 48 sqm, from KES 4,600,000',
  '1 bedroom, 63 sqm, from KES 5,850,000',
  '1 bedroom, 72 sqm, from KES 6,700,000',
  '2 bedroom, 85 to 97 sqm, six layouts, from KES 7,900,000',
  '3 bedroom, 120 sqm, from KES 11,200,000',
  '4 bedroom with DSQ, 196 sqm, four bathrooms and a walk-in closet, from KES 18,000,000',
)}

Shared spaces

${list(
  'Swimming pool',
  'Fitness room, yoga room, sauna and steam room',
  'Private media room',
  'Children’s playroom and activity centre',
  'Reading room and residents’ dining area',
  'Terrace garden and landscaped entrance',
  'Underground parking and 24-hour security',
)}

Paying for it

20% on booking, then the balance in quarterly or twice-yearly instalments during construction. Completion is planned for October 2027.`,
    category: 'APARTMENT', addressLine: 'Vihiga Road', neighborhood: 'Kileleshwa', researchedOn: ON,
    latitude: -1.2812, longitude: 36.7838,
    priceFrom: 3_450_000, priceTo: 18_000_000, completion: '2027-10', stage: 'Under construction', parking: 'Underground parking',
    paymentPlans: ['20% on booking', 'Balance in quarterly or twice-yearly instalments during construction'],
    features: ['Swimming pool', 'Gym', 'Yoga studio', 'Sauna', 'Steam room', 'Cinema', 'Playground', 'Library', 'Residents’ lounge', 'Landscaped gardens', 'Rooftop terrace', 'Basement parking', 'Elevator', 'CCTV', '24/7 guards'],
    unitFeatures: ['Fitted kitchen', 'Cross ventilation', 'Smart-home ready', 'Walk-in closet in the 4 bedroom'],
    areaDescription: 'Vihiga Road is in Kileleshwa near Lavington and Kilimani, close to Yaya Centre, Valley Arcade and the schools and hospitals along Argwings Kodhek and Othaya roads.',
    units: [
      { name: 'Mini 1 Bedroom 35 sqm', bedrooms: 1, bathrooms: 1, sqm: 35, priceFrom: 3_450_000 },
      { name: 'Mini 1 Bedroom 48 sqm', bedrooms: 1, bathrooms: 1, sqm: 48, priceFrom: 4_600_000 },
      { name: '1 Bedroom 63 sqm', bedrooms: 1, bathrooms: 1, sqm: 63, priceFrom: 5_850_000 },
      { name: '1 Bedroom 72 sqm', bedrooms: 1, bathrooms: 1, sqm: 72, priceFrom: 6_700_000 },
      { name: '2 Bedroom 85 sqm', bedrooms: 2, sqm: 85, priceFrom: 7_900_000 },
      { name: '2 Bedroom 88 sqm', bedrooms: 2, sqm: 88, priceFrom: 8_150_000 },
      { name: '2 Bedroom 89 sqm', bedrooms: 2, sqm: 89, priceFrom: 8_250_000 },
      { name: '2 Bedroom 90 sqm', bedrooms: 2, sqm: 90, priceFrom: 8_300_000 },
      { name: '2 Bedroom 95 sqm', bedrooms: 2, sqm: 95, priceFrom: 8_800_000 },
      { name: '2 Bedroom 97 sqm', bedrooms: 2, sqm: 97, priceFrom: 9_000_000 },
      { name: '3 Bedroom 120 sqm', bedrooms: 3, sqm: 120, priceFrom: 11_200_000, description: 'Two of the bedrooms are en-suite.' },
      { name: '4 Bedroom + DSQ 196 sqm', bedrooms: 4, bathrooms: 4, sqm: 196, priceFrom: 18_000_000, description: 'Separate living and dining, walk-in closet.' },
    ],
    contact: HOMEFOR,
    notes: [
      'PRICES are the developer’s; Block’s are a little higher (e.g. 4 bed 18.3M, 2 bed 83 sqm 8M). Block calls the 48 sqm home a studio.',
      'TOWERS: two 22-floor blocks with nine homes a floor is Block’s; the site does not say.',
      'PROGRESS: the site’s 4 bedroom page says 5% complete (undated).',
      'DEVELOPER name: the site is homefor.co.ke; Block names HomeFor Real Estate as the developer of Limerence Arbor on Ngong Road too.',
      'PHONE: the contact page gives +254 704 777 777; its footer shows a placeholder +254 700 123 456.',
      'FLOOR PLANS on the site are unlabelled; matched to home types by bedrooms only.',
    ],
    sources: ['https://homefor.co.ke/', 'https://homefor.co.ke/4-bedroom-dsq-196-sqm/', 'https://homefor.co.ke/contact-us/', 'https://block.ke/property/luster-arbor-residency-studio-1-2-3-4-bedroom-apartments-for-sale-on-vihiga-road-kileleshwa/'],
  },
  {
    name: 'Sultana Residency',
    tagline: '2, 3 and 4 bedroom apartments, each with a DSQ, on 3rd Parklands Avenue, by Gesi Properties, from USD 100,000. Two parking bays per home.',
    description: `Sultana Residency is an apartment building on 3rd Parklands Avenue by Gesi Properties. Every home is a single-floor simplex with a DSQ, and each comes with two parking bays.

The homes

${list(
  '2 bedroom with DSQ, 115 sqm, from USD 100,000',
  '3 bedroom with DSQ, 165 sqm, from USD 140,000',
  '4 bedroom with DSQ, 223 sqm, from USD 160,000',
)}

Shared spaces

${list(
  'Reception lobby with concierge',
  'Fully fitted gym',
  'Children’s play zone and residents’ social hall',
  'Rooftop lounge',
  'High-speed lifts and smart access control',
  'Two parking bays per home plus visitor parking',
  'Borehole and backup generator',
  'Manned gatehouse, electric fence and CCTV day and night',
)}

Paying for it

15% on booking, 50% over 18 months and 35% on completion, with no interest. Buyers who pay in full within 18 months get 10% off. A 360° virtual tour is available from the developer.`,
    category: 'APARTMENT', currency: 'USD', addressLine: '3rd Parklands Avenue', neighborhood: 'Parklands', researchedOn: ON,
    latitude: -1.2617, longitude: 36.8178,
    priceFrom: 100_000, priceTo: 160_000, completion: '2028-12', stage: 'Off-plan', parking: 'Two bays per home plus visitor parking',
    paymentPlans: ['15% on booking', '50% over 18 months', '35% on completion', 'No interest; 10% off for paying in full within 18 months'],
    features: ['Gym', 'Playground', 'Function hall', 'Rooftop terrace', 'Concierge', 'Elevator', 'Access control', 'Visitor parking', 'Borehole', 'Backup generator', 'Electric fence', 'CCTV', '24/7 guards'],
    unitFeatures: ['DSQ in every home', 'Single-floor simplex layout', 'Fitted kitchen', 'Balcony'],
    areaDescription: '3rd Parklands Avenue is in the heart of Parklands, near the Aga Khan University Hospital, MP Shah Hospital, Diamond Plaza and Westlands, with Limuru Road and the Expressway close by.',
    units: [
      { name: '2 Bedroom + DSQ', bedrooms: 2, sqm: 115, priceFrom: 100_000 },
      { name: '3 Bedroom + DSQ', bedrooms: 3, sqm: 165, priceFrom: 140_000 },
      { name: '4 Bedroom + DSQ', bedrooms: 4, sqm: 223, priceFrom: 160_000 },
    ],
    contact: GESI,
    notes: [
      'PRICES are the developer’s, in USD. Block quotes lower: 2 bed about USD 95,000 (KES 12.2M, and without a DSQ), 3 bed USD 130,000, 4 bed USD 140,000.',
      'COMPLETION Q4 2028 per Block; an agent page says Q2 2028 in one place and Q4 in another. The developer gives no date.',
      'PAYMENT PLAN is from the brochure, which also offers early buyers a USD 1,000 interior design consultation and a USD 1,000 furniture voucher. Bathrooms, floors and number of homes are not published.',
      'ALSO gesiproperties@gmail.com on the site.',
    ],
    sources: ['https://www.gesiproperties.com/sultana', 'https://www.gesiproperties.com/_files/ugd/11ed9d_4297d2b09fdd498baff9643d98b80a6e.pdf', 'https://block.ke/property/sultana-residency-parklands-2-3-4-bedroom-apartments-for-sale/'],
  },
];
