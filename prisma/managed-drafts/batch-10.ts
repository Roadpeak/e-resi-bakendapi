import type { DraftListing } from './batch-1.js';

/**
 * Fourteen developments David asked for on 12 December 2026: Avana Oasis,
 * Longines Bay, Balkis, Riverside Azure, Coral Cove, Lilydale, ARIA Capital, Emerald
 * Springs and Canaan Developers' six projects still selling. Read that day:
 * each project's or developer's own site and brochure first, Block (block.ke)
 * for prices they leave out. Lilydale and ARIA have no developer source, so
 * their contact is hidden and emails are off until the team confirms one.
 */
const list = (...items: string[]) => items.map((i) => `• ${i}`).join('\n');
const ON = '12 Dec 2026';

const CANAAN = {
  ownerName: 'Canaan Developers', email: 'sales@canaandevelopers.com', phone: '+254719034024', website: 'https://canaandevelopers.com',
  about: 'Canaan Developers, part of the Canaaneast Group, designs, builds and sells apartments and villas in Nairobi. Its completed projects include Grand Riverside, Volaire, Escada, 719 Springs, Moments, Reflections and Altura. Office: One Padmore Place, 8th floor, George Padmore Road, Kilimani.',
  showContact: true, emailsEnabled: true,
};

/** No developer source found: hidden contact, no emails, until the team confirms who to call. */
const UNCONFIRMED = (ownerName: string, about: string) => ({
  ownerName, email: '', phone: '', about, showContact: false, emailsEnabled: false,
});

export const BATCH: DraftListing[] = [
  {
    name: 'Avana Oasis',
    tagline: '1 and 2 bedroom apartments on Riara Road, from KES 7.1M. Heated pool, sky garden, library, kids club and café. 20% to reserve, 36 months to pay.',
    description: `Avana Oasis is an apartment tower on Riara Road, opposite The Junction, by Oasisquorra Homes. It is designed around light, air and greenery, with a rooftop sky garden looking across Kilimani, Karen and Ngong Road Forest.

The homes

${list(
  '1 bedroom, 60 sqm, from KES 7,100,000',
  '1 bedroom, 70 sqm, from KES 8,400,000',
  '2 bedroom, 94 sqm, from KES 11,400,000',
  '2 bedroom with DSQ, 131 sqm, from KES 15,600,000',
)}

Some homes are duplexes with a double-height living room. Every home has a private balcony.

Shared spaces

${list(
  'Heated lounge pool with skyline views',
  'Rooftop sky garden and residents’ lounge',
  'Fitness gym and yoga and wellness studio',
  'Kids club and play lounge',
  'Library, café and fine dining',
  'Garden walk and garden lounge',
  'Concierge reception and valet parking',
)}

Paying for it

20% within two weeks of reserving, then the balance in quarterly instalments over 36 months.`,
    category: 'APARTMENT', addressLine: '521 Riara Road', neighborhood: 'Lavington', researchedOn: ON,
    latitude: -1.2985, longitude: 36.7797,
    priceFrom: 7_100_000, priceTo: 15_600_000, stage: 'Off-plan', parking: 'Valet parking',
    paymentPlans: ['20% within two weeks of reserving', 'Balance in quarterly instalments over 36 months'],
    features: ['Swimming pool', 'Heated pool', 'Rooftop terrace', 'Gym', 'Yoga studio', 'Playground', 'Library', 'Café', 'Restaurant', 'Residents’ lounge', 'Landscaped gardens', 'Concierge', 'Valet parking', 'Elevator', 'CCTV', '24/7 guards'],
    unitFeatures: ['Private balcony', 'Duplex homes with double-height living rooms', 'DSQ in the largest 2 bedroom'],
    areaDescription: 'Riara Road runs between Lavington and Kilimani, opposite The Junction and close to Yaya Centre, Riara and Brookhouse schools and Ngong Road.',
    units: [
      { name: '1 Bedroom 60 sqm', bedrooms: 1, bathrooms: 1, sqm: 60, priceFrom: 7_100_000 },
      { name: '1 Bedroom 70 sqm', bedrooms: 1, bathrooms: 1, sqm: 70, priceFrom: 8_400_000 },
      { name: '2 Bedroom 94 sqm', bedrooms: 2, sqm: 94, priceFrom: 11_400_000 },
      { name: '2 Bedroom + DSQ 131 sqm', bedrooms: 2, sqm: 131, priceFrom: 15_600_000 },
    ],
    contact: {
      ownerName: 'Oasisquorra Homes', email: 'info@avana.co.ke', phone: '+254707555222', whatsapp: '+254707555222', website: 'https://www.avana.co.ke',
      about: 'Oasisquorra Homes is a Chinese-owned developer building homes in Nairobi. Its projects include Urban Oasis, Perry West Residency, 108 Riverside, Riara One, City Oasis, Riara Oasis, Metricon Oasis (Lavington), Mogotio Oasis (Westlands) and Avana Oasis.',
      showContact: true, emailsEnabled: true,
    },
    notes: [
      'SAME DEVELOPER as Riara Oasis and Metricon Oasis on the December prospect list; their pages could be added from this contact.',
      'RETURNS: the site shows 12 to 18% yields. Left off the page.',
      'COMPLETION, floors and number of homes are not published. Duplex (Type B) prices are not published.',
      'BROCHURE is behind a form on the site; not taken.',
      'FLOOR PLANS A1 to A4 are the site’s layouts; it does not say which size each one is.',
      'AREA: Block says Riara Road, Nairobi; filed under Lavington (opposite The Junction).',
    ],
    sources: ['https://www.avana.co.ke/', 'https://block.ke/property/avana-oasis-riara-road-1-2-bedroom-apartments-for-sale/'],
  },
  {
    name: 'Longines Bay',
    tagline: 'Studios to 5 bedroom duplexes off Ngong Road, from KES 3.7M. Sky padel and golf, pool, cinemas, co-working and shops below. Handover 2029.',
    description: `Longines Bay is an 18-floor mixed-use development on Karbanet Road, off Ngong Road, on a 1.5-acre site. Sixteen floors of homes sit above two floors of shops and restaurants. It is the first African project of Nanchong International.

The homes

${list(
  'Studio, 39 to 48 sqm, from KES 3,700,000 (furnished options available)',
  '1 bedroom, 72 sqm, from KES 6,700,000',
  '2 bedroom, 87 to 94 sqm, from KES 8,500,000',
  '3 bedroom duplex, 132 sqm, from KES 16,100,000',
  '5 bedroom duplex, 176 to 179 sqm, from KES 21,000,000',
)}

Homes come fully finished with engineered oak floors, European kitchens with stone counters, marble bathrooms, floor-to-ceiling glazing, fingerprint door locks and smart-home wiring.

Shared spaces

${list(
  'Swimming pool on a landscaped deck',
  'Sky padel court and sky golf',
  'Indoor cinema with massage chairs and an outdoor cinema with barbecue',
  'Gym, co-working space and coffee lounge',
  'Pool room, indoor children’s playroom and pet park',
  'Hotel restaurant and a 24-hour laundry',
  'Supermarket, cafés and shops on the commercial floors',
)}

Shops of 27 to 180 sqm are also for sale. Handover is expected in 2029.`,
    category: 'APARTMENT', addressLine: 'Karbanet Road, off Ngong Road', neighborhood: 'Kilimani', researchedOn: ON,
    latitude: -1.2992, longitude: 36.7905,
    priceFrom: 3_700_000, priceTo: 21_000_000, completion: '2029-12', stage: 'Off-plan',
    paymentPlans: [],
    features: ['Swimming pool', 'Padel court', 'Golf simulator', 'Cinema', 'Gym', 'Co-working space', 'Café', 'Games room', 'Playground', 'Pet-friendly', 'Restaurant', 'Laundry', 'Supermarket', 'Shops', 'Concierge', 'Elevator', 'CCTV', '24/7 guards'],
    unitFeatures: ['Engineered oak floors', 'European kitchen with stone counters', 'Marble bathrooms', 'Floor-to-ceiling glazing', 'Fingerprint door locks', 'Smart-home wiring', 'Furnished options'],
    areaDescription: 'Karbanet Road is just off Ngong Road, about 3 minutes from The Nairobi Hospital, 5 from Prestige Plaza, 7 from Upper Hill, 8 from Yaya Centre and 15 from JKIA.',
    units: [
      { name: 'Studio', bedrooms: 0, bathrooms: 1, sqm: 39, priceFrom: 3_700_000, priceTo: 5_800_000, description: '39 sqm from KES 3.7M; furnished 40 sqm from 4.5M and 48 sqm from 5.3M.' },
      { name: '1 Bedroom', bedrooms: 1, bathrooms: 1, sqm: 72, priceFrom: 6_700_000, priceTo: 7_700_000 },
      { name: '2 Bedroom', bedrooms: 2, bathrooms: 2, sqm: 87, priceFrom: 8_500_000, priceTo: 10_900_000, description: '87, 89 and 94 sqm layouts; en-suite main bedroom, guest WC and utility room.' },
      { name: '3 Bedroom Duplex', bedrooms: 3, sqm: 132, priceFrom: 16_100_000 },
      { name: '5 Bedroom Duplex', bedrooms: 5, sqm: 176, priceFrom: 21_000_000 },
    ],
    contact: {
      ownerName: 'Nanchong International (Longines Bay)', email: 'longinesbay888@gmail.com', phone: '+254101666888', website: 'https://longinesbay.com',
      about: 'Longines Bay is Nanchong International’s first development in Africa, drawing on two decades of mixed-use building in China. Its sales gallery is on Karbanet Road, off Ngong Road.',
      showContact: true, emailsEnabled: true,
    },
    notes: [
      'HOTEL PROGRAMME: Block 2 is sold with hotel management, a “targeted 11% ROI” and 5 years’ guaranteed income. Left off the page.',
      'PRICES: the home page says from KES 4M, the residences page 3.7M. Block’s 2 bedroom ranges are slightly different.',
      'COMPLETION: the site says anticipated handover 2029; month set to December as a placeholder.',
      'ALSO 0730828890 on the site. Payment plan not published.',
    ],
    sources: ['https://longinesbay.com/', 'https://longinesbay.com/residences', 'https://longinesbay.com/amenities', 'https://block.ke/property/longines-bay-kilimani-apartments-for-sale-off-ngong-road/'],
  },
  {
    name: 'Balkis Residences Riverside',
    tagline: '1, 2 and 3 bedroom apartments at the end of Riverside Grove, from KES 7.86M. Rooftop infinity pool, padel court, zen garden. Due March 2028.',
    description: `Balkis Residences Riverside is an apartment development at the end of Riverside Grove, off Riverside Drive, by Sunmon Group Properties. It sits among embassies, expatriate homes and the Riverside office towers.

The homes

${list(
  '1 bedroom, 65 sqm, from KES 7,860,000',
  '1 bedroom with study, 84 sqm, from KES 9,850,000',
  '2 bedroom, 111 to 123 sqm, from KES 13,940,000',
  '2 bedroom with DSQ, 132 to 141 sqm, from KES 16,600,000',
  '2 bedroom with study and DSQ, 157 to 163 sqm, from KES 18,330,000',
  '3 bedroom with DSQ, 212 to 219 sqm, from KES 25,830,000',
)}

Shared spaces

${list(
  'Rooftop infinity pool and rooftop gardens',
  'Padel court and fully equipped gym',
  'Zen garden and landscaped courtyard',
  'Hotel-style lobby and residents’ lounge',
  'Restaurant and shop',
  'Children’s play area',
  'Borehole, backup generator, CCTV and ample parking',
)}

Paying for it

Special prices apply with 30% paid up front, then a flexible plan for the balance until completion in March 2028.`,
    category: 'APARTMENT', addressLine: 'End of Riverside Grove, off Riverside Drive', neighborhood: 'Riverside', researchedOn: ON,
    latitude: -1.2702, longitude: 36.7935,
    priceFrom: 7_860_000, priceTo: 25_830_000, completion: '2028-03', stage: 'Under construction',
    paymentPlans: ['30% up front for the special prices', 'Flexible balance plan until completion'],
    features: ['Swimming pool', 'Infinity pool', 'Rooftop terrace', 'Padel court', 'Gym', 'Landscaped gardens', 'Residents’ lounge', 'Restaurant', 'Shops', 'Playground', 'Concierge', 'Ample parking', 'Borehole', 'Backup generator', 'Elevator', 'CCTV', '24/7 guards'],
    unitFeatures: ['Balcony', 'Laundry room', 'DSQ in the larger homes', 'Study in some layouts'],
    areaDescription: 'Riverside Grove is a quiet lane off Riverside Drive, near embassies, Riverside Square, 14 Riverside and Westlands, with Kileleshwa and Lavington a short drive away.',
    units: [
      { name: '1 Bedroom', bedrooms: 1, bathrooms: 1, sqm: 65, priceFrom: 7_860_000 },
      { name: '1 Bedroom + Study', bedrooms: 1, bathrooms: 1, sqm: 84, priceFrom: 9_850_000 },
      { name: '2 Bedroom Classic', bedrooms: 2, sqm: 111, priceFrom: 13_940_000 },
      { name: '2 Bedroom Plus', bedrooms: 2, sqm: 117, priceFrom: 14_520_000 },
      { name: '2 Bedroom + DSQ', bedrooms: 2, sqm: 132, priceFrom: 16_600_000 },
      { name: '2 Bedroom Premium', bedrooms: 2, sqm: 135, priceFrom: 17_350_000 },
      { name: '2 Bedroom + Study + DSQ', bedrooms: 2, sqm: 157, priceFrom: 18_330_000 },
      { name: '3 Bedroom + DSQ', bedrooms: 3, sqm: 212, priceFrom: 25_830_000 },
    ],
    contact: {
      ownerName: 'Sunmon Group Properties (Balkis Riverside)', email: 'info@balkisriverside.com', phone: '+254798999111', website: 'https://balkisriverside.com',
      about: 'Sunmon Group Properties develops residences in Nairobi, including Balkis Residences Riverside, Atreus Brookside, Sky Vally Residences and Lesto Residences. The Balkis sales office is open Monday to Friday 9am to 5pm and Saturday 9am to 1pm.',
      showContact: true, emailsEnabled: true,
    },
    notes: [
      'PRICES and completion are from Block; the project site gives sizes only (“more details on call”).',
      'DEVELOPER: Sunmon Group Properties, from a slide on the project site. Atreus Brookside, also on the prospect list, is theirs.',
      'SIZES: the site gives one size per type (e.g. 2 bed 117 sqm, 2 bed + DSQ 163 sqm, 3 bed + DSQ 219 sqm); Block gives ranges.',
      'BROCHURE is behind a form; not taken.',
    ],
    sources: ['https://balkisriverside.com/', 'https://block.ke/property/balkis-residences-beyond-living-on-riverside-drive/'],
  },
  {
    name: 'Riverside Azure',
    tagline: '1, 2 and 3 bedroom apartments at 25 Riverside Drive, from KES 7.9M. Twin towers with a pool, gym and gardens. Due September 2028.',
    description: `Riverside Azure is a twin-tower apartment development at 25 Riverside Drive, by JNC Brothers. Homes have wide balconies looking over the Riverside treetops and the Westlands skyline.

The homes

${list(
  '1 bedroom, 65.6 to 69.6 sqm, KES 7.9M to 10.2M',
  '2 bedroom, 98 to 104.6 sqm, KES 11M to 15.2M',
  '3 bedroom, 141.95 sqm, KES 16.75M to 20.7M',
)}

Shared spaces

${list(
  'Swimming pool',
  'Fitness centre',
  'Landscaped garden',
  'Laundry room',
  'Parking, security and Wi-Fi',
)}

Paying for it

Flexible plans for local and overseas buyers, with a discount for cash. Completion is planned for September 2028.`,
    category: 'APARTMENT', addressLine: '25 Riverside Drive', neighborhood: 'Riverside', researchedOn: ON,
    latitude: -1.2718, longitude: 36.8005,
    priceFrom: 7_900_000, priceTo: 20_700_000, completion: '2028-09', stage: 'Under construction',
    paymentPlans: ['Cash, with a discount', 'Instalments on a deposit'],
    features: ['Swimming pool', 'Gym', 'Landscaped gardens', 'Laundry', 'Secure parking', 'Wi-Fi', 'Elevator', 'CCTV', '24/7 guards'],
    unitFeatures: ['Wide balconies', 'Fitted kitchen', 'Laundry area'],
    areaDescription: 'Riverside Drive links Westlands and Chiromo, close to Riverside Square, Merchant Square, 14 Riverside, embassies, the Arboretum and the University of Nairobi.',
    units: [
      { name: '1 Bedroom', bedrooms: 1, bathrooms: 1, sqm: 65.62, priceFrom: 7_900_000, priceTo: 10_200_000 },
      { name: '2 Bedroom', bedrooms: 2, sqm: 98, priceFrom: 11_000_000, priceTo: 15_200_000 },
      { name: '3 Bedroom', bedrooms: 3, sqm: 141.95, priceFrom: 16_750_000, priceTo: 20_700_000 },
    ],
    contact: {
      ownerName: 'JNC Brothers (Riverside Azure)', email: 'info@riversideazure.com', phone: '+254796529997', whatsapp: '+254796529997', website: 'https://www.riversideazure.co.ke',
      about: 'JNC Brothers Company Limited is the developer behind Riverside Azure at 25 Riverside Drive, Nairobi.',
      showContact: true, emailsEnabled: true,
    },
    notes: [
      'PRICES are the site’s ranges. Block quotes 1 bed from 10.55M (one 65.62 sqm unit on offer at 8M cash), 2 bed 14.86M, 3 bed 22.43M, up to 26.23M.',
      'PAYMENT: Block says 20% off for cash or 10% off on a 30% deposit plan; the site only says “flexible”.',
      'COMPLETION September 2028 per Block. The site shows a construction progress video.',
      'PRICE LIST PDF is behind the site’s request button; not taken.',
      'DEVELOPER name is from the site’s privacy policy and footer logo.',
    ],
    sources: ['https://www.riversideazure.co.ke/', 'https://block.ke/property/riverside-azure-apartments/'],
  },
  {
    name: 'Coral Cove Riverside Residences',
    tagline: '1, 2 and 3 bedroom apartments on Riverside Drive, by Hengbang, from KES 7.02M. Heated pool, sauna, jacuzzi, zen and rooftop gardens.',
    description: `Coral Cove Riverside Residences is an apartment tower on Riverside Drive, Westlands, by Hengbang. It has a hotel-style grand lobby with a concierge and a landscaped courtyard at its heart.

The homes

${list(
  '1 bedroom, 54 sqm, from KES 7,020,000',
  '1 bedroom with study, 69 to 75 sqm, from KES 8,970,000',
  '2 bedroom, 89.6 to 102.5 sqm, three layouts, KES 11.57M to 13.2M',
  'Largest home, 141.47 sqm, from KES 18,330,000',
)}

Shared spaces

${list(
  'Heated swimming pool',
  'Gym and yoga studio',
  'Sauna and jacuzzi',
  'Zen garden, rooftop garden and landscaped courtyard',
  'Children’s outdoor play area',
  'Hotel-style lobby with concierge',
  'Parking',
)}`,
    category: 'APARTMENT', addressLine: 'Riverside Drive', neighborhood: 'Riverside', researchedOn: ON,
    latitude: -1.2705, longitude: 36.7975,
    priceFrom: 7_020_000, priceTo: 18_330_000, stage: 'Off-plan',
    paymentPlans: [],
    features: ['Swimming pool', 'Heated pool', 'Gym', 'Yoga studio', 'Sauna', 'Jacuzzi', 'Landscaped gardens', 'Rooftop terrace', 'Playground', 'Concierge', 'Secure parking', 'Elevator', 'CCTV', '24/7 guards'],
    unitFeatures: ['Balcony', 'Fitted kitchen', 'Study in some 1 bedroom layouts'],
    areaDescription: 'Riverside Drive links Westlands and Chiromo, close to Riverside Square, 14 Riverside, embassies, the Arboretum and the University of Nairobi.',
    units: [
      { name: '1 Bedroom', bedrooms: 1, bathrooms: 1, sqm: 54, priceFrom: 7_020_000 },
      { name: '1 Bedroom + Study', bedrooms: 1, bathrooms: 1, sqm: 69.07, priceFrom: 8_970_000, description: 'Two layouts, 69.07 and 74.67 sqm.' },
      { name: '2 Bedroom', bedrooms: 2, sqm: 89.64, priceFrom: 11_570_000, priceTo: 13_200_000, description: 'Layouts of 89.64, 93.27 and 102.48 sqm.' },
      { name: '3 Bedroom', bedrooms: 3, sqm: 141.47, priceFrom: 18_330_000 },
    ],
    contact: {
      ownerName: 'Hengbang (Coral Cove)', email: 'info@coralcove.co.ke', phone: '+254141277777', website: 'https://coralcove.co.ke',
      about: 'Coral Cove Riverside Residences is developed by Hengbang. The Coral Cove team also offers property sales and leasing, property and facilities management, and interior design.',
      showContact: true, emailsEnabled: true,
    },
    notes: [
      'LARGEST HOME: the site’s price list calls the 141.47 sqm home “2 Bedroom + DSQ”; its floor plan and intro say 3 bedroom. Filed as 3 bedroom; confirm.',
      'DEVELOPER: “Coral Cove by Hengbang” per the site. The December prospects docx had a directory contact for “Henbon”; probably the same company.',
      'COMPLETION, floors, number of homes and payment plan are not published.',
      'ALSO 0141 377 777 on the site.',
    ],
    sources: ['https://coralcove.co.ke/'],
  },
  {
    name: 'Lilydale Residences',
    tagline: '1 and 2 bedroom apartments at 104 Riverside Drive, from KES 8.5M. Twin 17-floor towers with a rooftop infinity pool. Due September 2027.',
    description: `Lilydale Residences is two 17-floor apartment towers at 104 Riverside Drive, offering 1 and 2 bedroom homes, some with a DSQ.

The homes

${list(
  '1 bedroom, 73.45 sqm, from KES 8,500,000',
  '2 bedroom, 105.58 sqm, from KES 12,500,000',
  '2 bedroom with DSQ, 124.33 sqm, from KES 13,700,000',
  '2 bedroom with DSQ, 129.45 sqm, from KES 14,300,000',
)}

Shared spaces

${list(
  'Rooftop infinity pool over the Nairobi skyline',
  'Gym',
  'Yoga and meditation room',
  'Children’s outdoor play area',
)}

Paying for it

20% on signing the letter of offer, then 10% every quarter, with the balance spread over the 36-month build. Completion is planned for September 2027.`,
    category: 'APARTMENT', addressLine: '104 Riverside Drive', neighborhood: 'Riverside', researchedOn: ON,
    latitude: -1.2690, longitude: 36.7935,
    priceFrom: 8_500_000, priceTo: 14_800_000, completion: '2027-09', stage: 'Under construction',
    paymentPlans: ['20% on signing the letter of offer', '10% every quarter', 'Balance over the 36-month build'],
    features: ['Swimming pool', 'Infinity pool', 'Rooftop terrace', 'Gym', 'Yoga studio', 'Playground', 'Elevator', 'CCTV', '24/7 guards'],
    unitFeatures: ['DSQ in some 2 bedroom homes'],
    areaDescription: 'Riverside Drive links Westlands and Chiromo, close to Riverside Square, 14 Riverside, embassies and Westlands’ offices, schools and hospitals.',
    units: [
      { name: '1 Bedroom', bedrooms: 1, bathrooms: 1, sqm: 73.45, priceFrom: 8_500_000, priceTo: 9_000_000 },
      { name: '2 Bedroom', bedrooms: 2, sqm: 105.58, priceFrom: 12_500_000, priceTo: 12_800_000 },
      { name: '2 Bedroom + DSQ (Type A)', bedrooms: 2, sqm: 124.33, priceFrom: 13_700_000, priceTo: 14_800_000 },
      { name: '2 Bedroom + DSQ (Type B)', bedrooms: 2, sqm: 129.45, priceFrom: 14_300_000, priceTo: 14_800_000 },
    ],
    contact: UNCONFIRMED('Lilydale Residences (developer to confirm)', 'Lilydale Residences is a twin-tower apartment development at 104 Riverside Drive, Nairobi.'),
    notes: [
      'NO DEVELOPER SOURCE: Block says the developer is “confirmed at enquiry”; agents (Ravi Homes, CPK) sell it. Contact is hidden and emails are off; find the developer before publishing. No photos taken (only agents have them).',
      'PAYMENT: one agent says a 24-month plan instead of 36.',
      'All facts are from Block and agent listings.',
    ],
    sources: ['https://block.ke/property/lilydale-residences-modern-urban-living-on-riverside-drive/', 'https://block.ke/property/lilydale-riverside-1-2-bedroom-apartments-for-sale-from-kes-8-5m/', 'https://kenyapropertycentre.com/for-sale/flats-apartments/nairobi/westlands/71413-lilydale-at-riverside-apartments'],
  },
  {
    name: 'ARIA Capital Residency',
    tagline: '1, 2 and 3 bedroom apartments, all en-suite, on Mawensi Road, Upper Hill, from KES 6.9M. Rooftop heated pool and sky gym. Due December 2027.',
    description: `ARIA Capital Residency is two 24-floor towers of 200 homes on Mawensi Road in Upper Hill, with only five homes a floor. Every bedroom is en-suite.

The homes

${list(
  '1 bedroom, 70 sqm, from KES 6,900,000',
  '1 bedroom executive, 80 sqm, from KES 7,920,000',
  '1 bedroom with study, 92 sqm, from KES 9,100,000',
  '2 bedroom, 113 to 130 sqm, three layouts, from KES 11,220,000',
  '3 bedroom, 174.83 sqm, from KES 17,300,000',
  '3 bedroom premium with DSQ, 194.62 sqm, from KES 19,300,000',
)}

Shared spaces

${list(
  'Rooftop heated pool and sky gym',
  'Sauna and spa suites',
  'Rooftop cafeteria and terrace',
  'Children’s play area and games room',
  'Supermarket on the ground floor',
  'Two basement parking levels',
)}

Paying for it

20% to reserve, then the balance in instalments through construction until completion in December 2027.`,
    category: 'APARTMENT', addressLine: 'Mawensi Road', neighborhood: 'Upper Hill', researchedOn: ON,
    latitude: -1.2988, longitude: 36.8148,
    priceFrom: 6_900_000, priceTo: 23_150_000, completion: '2027-12', stage: 'Off-plan', numberOfUnits: '200', parking: 'Two basement levels',
    paymentPlans: ['20% deposit on reservation', 'Balance in instalments until completion'],
    features: ['Swimming pool', 'Heated pool', 'Rooftop terrace', 'Gym', 'Sauna', 'Spa', 'Café', 'Games room', 'Playground', 'Supermarket', 'Basement parking', 'Elevator', 'CCTV', '24/7 guards'],
    unitFeatures: ['All bedrooms en-suite', 'Several balconies in the larger homes', 'DSQ in the premium 3 bedroom'],
    areaDescription: 'Mawensi Road is in Upper Hill, minutes from The Nairobi Hospital, Kenyatta National Hospital, the University of Nairobi, Upper Hill’s offices and the city centre.',
    units: [
      { name: '1 Bedroom Standard', bedrooms: 1, bathrooms: 1, sqm: 70, priceFrom: 6_900_000, priceTo: 8_330_000 },
      { name: '1 Bedroom Executive', bedrooms: 1, bathrooms: 1, sqm: 80, priceFrom: 7_920_000, priceTo: 9_520_000 },
      { name: '1 Bedroom + Study', bedrooms: 1, bathrooms: 1, sqm: 92, priceFrom: 9_100_000, priceTo: 10_950_000 },
      { name: '2 Bedroom Type A', bedrooms: 2, bathrooms: 2, sqm: 113.36, priceFrom: 11_220_000, priceTo: 13_500_000 },
      { name: '2 Bedroom Type B', bedrooms: 2, bathrooms: 2, sqm: 126, priceFrom: 12_500_000, priceTo: 15_000_000 },
      { name: '2 Bedroom Type C', bedrooms: 2, bathrooms: 2, sqm: 129.8, priceFrom: 12_850_000, priceTo: 15_450_000 },
      { name: '3 Bedroom Standard', bedrooms: 3, bathrooms: 3, sqm: 174.83, priceFrom: 17_300_000, priceTo: 20_800_000 },
      { name: '3 Bedroom Premium + DSQ', bedrooms: 3, bathrooms: 3, sqm: 194.62, priceFrom: 19_300_000, priceTo: 23_150_000 },
    ],
    contact: UNCONFIRMED('Elemental Terra Developers (to confirm)', 'ARIA Capital Residency is a two-tower apartment development on Mawensi Road, Upper Hill, Nairobi.'),
    notes: [
      'NO DEVELOPER SOURCE: Block names Elemental Terra Developers; an agent says “the team behind Capital Rise in Kilimani”. No developer site found. Contact hidden, emails off; confirm before publishing. No photos taken.',
      'PRICES: Block’s ranges by floor. Other agents quote 1 bed from 7.9M and 1 bed + study from 8.3M; one Block page has 3 bed 19.8M–20.8M and 3 bed + DSQ 22M–23.2M.',
      'All facts are from Block and agent listings.',
    ],
    sources: ['https://block.ke/property/aria-capital-residency-the-crown-jewel-of-upper-hill/', 'https://commercialpropertykenya.com/properties/aria-capital-residency-in-upperhill-nairobi/'],
  },
  {
    name: 'Emerald Springs',
    tagline: '1 and 2 bedroom smart apartments on Westlands Road, from KES 7.8M. Pool, sky lounge, rooftop golf, gym, spa and café. Show house open.',
    description: `Emerald Springs is two towers of 450 apartments on Westlands Road, about 650 metres from GTC, by GY Group. Homes look out over Karura Forest, the city and the Expressway, and a furnished show house is open.

The homes

${list(
  '1 bedroom apartments, from KES 7,800,000',
  '2 bedroom apartments',
)}

Homes have smart-home technology, custom cabinetry, hardwood floors, marble finishes and private balconies.

Shared spaces

${list(
  'Large swimming pool in a landscaped courtyard',
  'Sky lounge and rooftop putting green',
  'Fully fitted gym, yoga room, spa and sauna',
  'Café, bar and co-working space',
  'Children’s play area and residents’ lounge',
  'Concierge reception and ample parking',
)}

Progress

The structure of both towers was finished in August 2025, and finishes, lifts and landscaping followed through 2026.`,
    category: 'APARTMENT', addressLine: '13 Westlands Road', neighborhood: 'Westlands', researchedOn: ON,
    latitude: -1.26278, longitude: 36.7973, exactPin: true,
    priceFrom: 7_800_000, completion: '2026-10', stage: 'Nearing completion', numberOfUnits: '450',
    paymentPlans: [],
    features: ['Swimming pool', 'Rooftop terrace', 'Golf simulator', 'Gym', 'Yoga studio', 'Spa', 'Sauna', 'Café', 'Bar', 'Co-working space', 'Playground', 'Residents’ lounge', 'Concierge', 'Ample parking', 'Elevator', 'CCTV', '24/7 guards'],
    unitFeatures: ['Smart-home technology', 'Custom cabinetry', 'Hardwood floors', 'Marble finishes', 'Private balcony'],
    areaDescription: 'Westlands Road runs from Museum Hill into Westlands, about 650 metres from GTC, close to Sarit Centre, MP Shah Hospital, Consolata School, the JW Marriott and Villa Rosa Kempinski.',
    units: [
      { name: '1 Bedroom', bedrooms: 1, bathrooms: 1, priceFrom: 7_800_000 },
      { name: '2 Bedroom', bedrooms: 2 },
    ],
    contact: {
      ownerName: 'GY Group Real Estate', email: 'info@gygroup.ke', phone: '+254768699999', whatsapp: '+254768699999', website: 'https://gygroup.ke',
      about: 'GY Group Real Estate builds residential towers in Westlands and Kilimani, including Emerald Springs, Amethyst and Zephyr. It is backed by Sichuan Gaoyu Group, a construction and infrastructure company founded in 1993.',
      showContact: true, emailsEnabled: true,
    },
    notes: [
      'SOLD OUT? GY’s own site said fully sold out on 2 December (why it was left out of batch 2). emerald.ke, run by the sales agents Proxima (sales@proxima.co.ke, +254 752 444 999) and Karim Exclusives, still sells from KES 7.8M. Confirm with GY before publishing.',
      'FLOORS: the brochure says 25 floors, the 2026 progress report 29 floors in two blocks.',
      'COMPLETION October 2026 per Block. Unit sizes and 2 bedroom prices are not published.',
      'PHOTOS and plans are from emerald.ke (the agents’ project site for GY).',
    ],
    sources: ['https://emerald.ke/', 'https://emerald.ke/assets/documents/emerald_brochure.pdf', 'https://emerald.ke/assets/documents/emerald_progress_report_2026.pdf', 'https://block.ke/property/emerald-springs-apartments-for-sale-in-westlands-1-2-bedroom/'],
  },
  {
    name: 'Aura Peponi',
    tagline: '1 and 2 bedroom duplex apartments on the Peponi corridor near Karura Forest, by Canaan, from USD 90,000. Heated rooftop pool. 24 months to pay.',
    description: `Aura Peponi is a small collection of 29 duplex apartments in Peponi, Westlands, by Canaan Developers. Every home is on two levels, with a double-height living room and the bedroom above, and the rooftop looks over Karura Forest.

The homes

${list(
  '1 bedroom duplex, 667 to 850 sq ft (62 to 79 sqm), from USD 90,000',
  '2 bedroom duplex, 1,431 to 1,603 sq ft (133 to 149 sqm)',
)}

Shared spaces

${list(
  'Heated rooftop pool and rooftop outdoor seating',
  'Fully fitted gym and residents’ lounge',
  'Mini cinema',
  'Mini-market, cafés and beauty services on the ground floor',
  'Borehole, backup generator and high-speed lifts',
  'Access control, video intercom, electric fence and guards',
)}

Paying for it

Over 24 months. Completion is planned for late 2028.`,
    category: 'APARTMENT', currency: 'USD', addressLine: 'Peponi Road', neighborhood: 'Westlands', researchedOn: ON,
    latitude: -1.24903, longitude: 36.79950, exactPin: true,
    priceFrom: 90_000, completion: '2028-12', stage: 'Off-plan', numberOfUnits: '29',
    paymentPlans: ['24-month payment plan'],
    features: ['Swimming pool', 'Heated pool', 'Rooftop terrace', 'Gym', 'Cinema', 'Residents’ lounge', 'Café', 'Minimart', 'Shops', 'Borehole', 'Backup generator', 'Elevator', 'Access control', 'Electric fence', 'CCTV', '24/7 guards'],
    unitFeatures: ['Duplex layout', 'Double-height living room', 'Floor-to-ceiling glazing', 'Forest views'],
    areaDescription: 'Peponi Road runs through leafy Westlands between Spring Valley and General Mathenge, in the UN blue zone near Karura Forest, the French Embassy, Westside Towers and restaurants along Peponi.',
    units: [
      { name: '1 Bedroom Duplex', bedrooms: 1, bathrooms: 1, sqm: 62, priceFrom: 90_000, description: '667 to 850 sq ft; the bedroom sits above a double-height living room.' },
      { name: '2 Bedroom Duplex', bedrooms: 2, sqm: 133, description: '1,431 to 1,603 sq ft over two levels.' },
    ],
    contact: CANAAN,
    notes: [
      'PRICES in USD per Canaan; Block shows about KES 11.9M (USD 91,900) for the 1 bed. 2 bedroom prices not published.',
      'COMPLETION Q4 2028 and the 24-month plan are from Block; Canaan’s page says “ongoing”.',
      'HOMES: 29 per the brochure’s floor plans (23 one-bed, 6 two-bed).',
      'BROCHURE: canaandevelopers.com/wp-content/uploads/2026/02/Aura-Peponi-Brochure.pdf (public link on Canaan’s page).',
    ],
    sources: ['https://canaandevelopers.com/aura-peponi/', 'https://canaandevelopers.com/wp-content/uploads/2026/02/Aura-Peponi-Brochure.pdf', 'https://block.ke/property/aura-peponi-where-nature-architecture-luxury-converge/'],
  },
  {
    name: 'Aura Riverside',
    tagline: '1 and 2 bedroom duplex apartments on Riverside Lane, off Riverside Drive, by Canaan, from USD 95,000. Rooftop infinity pool and cinema.',
    description: `Aura Riverside is a 20-floor tower of duplex apartments on Riverside Lane, off Riverside Drive, by Canaan Developers. Each home is on two levels, with a double-height living room and a statement stair.

The homes

${list(
  '1 bedroom duplex, 678 to 753 sq ft (63 to 70 sqm), from USD 95,000',
  '2 bedroom duplex, 1,302 to 1,646 sq ft (121 to 153 sqm)',
)}

Bedrooms have walk-in closets, and living rooms open onto terraces.

Shared spaces

On the 21st-floor rooftop:

${list(
  'Infinity-edge swimming pool',
  'Fully fitted gym and residents’ lounge',
  'Mini cinema and decked terraces',
  'Borehole, backup generator and high-speed lifts',
  'Access control, video intercom, electric fence and guards',
)}

Completion is planned about 24 months from now.`,
    category: 'APARTMENT', currency: 'USD', addressLine: 'Riverside Lane, off Riverside Drive', neighborhood: 'Riverside', researchedOn: ON,
    latitude: -1.27183, longitude: 36.79175, exactPin: true,
    priceFrom: 95_000, stage: 'Off-plan',
    paymentPlans: ['Standard plan through construction, or an accelerated plan'],
    features: ['Swimming pool', 'Infinity pool', 'Rooftop terrace', 'Gym', 'Cinema', 'Residents’ lounge', 'Borehole', 'Backup generator', 'Elevator', 'Access control', 'Electric fence', 'CCTV', '24/7 guards'],
    unitFeatures: ['Duplex layout', 'Double-height living room', 'Walk-in closets', 'Terrace'],
    areaDescription: 'Riverside Lane is a quiet road off Riverside Drive, near the Uganda Embassy and Zambia High Commission, Riverside Square and Westlands.',
    units: [
      { name: '1 Bedroom Duplex', bedrooms: 1, bathrooms: 1, sqm: 63, priceFrom: 95_000, description: '678 to 753 sq ft over two levels.' },
      { name: '2 Bedroom Duplex', bedrooms: 2, sqm: 121, description: '1,302 to 1,646 sq ft over two levels.' },
    ],
    contact: CANAAN,
    notes: [
      'COMPLETION: Canaan says “24 months to completion” without a date; left blank.',
      'NOT ON BLOCK. 2 bedroom prices not published.',
      'BROCHURE names an exclusive selling agent (text cut off in the PDF). Link: canaandevelopers.com/wp-content/uploads/2026/02/Aura-Riverside-Brochure.pdf.',
    ],
    sources: ['https://canaandevelopers.com/aura-riverside/', 'https://canaandevelopers.com/wp-content/uploads/2026/02/Aura-Riverside-Brochure.pdf'],
  },
  {
    name: 'Terreno',
    tagline: 'Compact 1 and 2 bedroom apartments off Riverside Drive, by Canaan, from USD 48,000. Sky gardens, heated infinity pool and rooftop restaurant.',
    description: `Terreno is a 20-floor tower on half an acre just off Riverside Drive, between the Arboretum and Westlands, by Canaan Developers. It is styled like a boutique hotel, with sky gardens up the building.

The homes

${list(
  '1 bedroom, 430 to 517 sq ft (40 to 48 sqm), from USD 48,000',
  '1 bedroom plus study, 517 to 689 sq ft (48 to 64 sqm)',
  '2 bedroom, 925 sq ft (86 sqm)',
  '2 bedroom plus study, 1,098 to 1,141 sq ft (102 to 106 sqm)',
)}

Homes have floor-to-ceiling windows and private terraces.

Shared spaces

${list(
  'Rooftop Sky Park with a heated infinity pool facing the Arboretum',
  'Fire-pit lounge, water cascades and landscaped seating',
  'Residents’ lounge and fully fitted gym',
  'Panoramic rooftop restaurant over the Westlands skyline',
  'Sky gardens',
  'Coffee shop and convenience store at ground level',
)}`,
    category: 'APARTMENT', currency: 'USD', addressLine: 'Off Riverside Drive', neighborhood: 'Riverside', researchedOn: ON,
    latitude: -1.2702, longitude: 36.7968,
    priceFrom: 48_000, stage: 'Off-plan',
    paymentPlans: ['Standard plan through construction, or an accelerated plan'],
    features: ['Swimming pool', 'Heated pool', 'Infinity pool', 'Rooftop terrace', 'Gym', 'Residents’ lounge', 'Restaurant', 'Café', 'Minimart', 'Landscaped gardens', 'Elevator', 'CCTV', '24/7 guards'],
    unitFeatures: ['Floor-to-ceiling windows', 'Private terrace', 'Study in some layouts', 'Utility area'],
    areaDescription: 'The tower is just off Riverside Drive between the Nairobi Arboretum and Westlands, minutes from Sarit Centre, Westgate and the Westlands business district.',
    units: [
      { name: '1 Bedroom', bedrooms: 1, bathrooms: 1, sqm: 40, priceFrom: 48_000, description: '430 or 517 sq ft.' },
      { name: '1 Bedroom + Study', bedrooms: 1, bathrooms: 1, sqm: 48, description: '517 to 689 sq ft.' },
      { name: '2 Bedroom', bedrooms: 2, bathrooms: 2, sqm: 86 },
      { name: '2 Bedroom + Study', bedrooms: 2, sqm: 102, description: '1,098 to 1,141 sq ft.' },
    ],
    contact: CANAAN,
    notes: [
      'PRICES: Canaan says from USD 48,000 (“mini 1 bedroom”); Block lists KES 6,215,059. Others not published.',
      'COMPLETION not published.',
      'SIZES and types are from the brochure’s typical floor (13 homes a floor).',
      'BROCHURE: canaandevelopers.com/wp-content/uploads/2026/05/Terreno-E-Brochure-1.pdf.',
    ],
    sources: ['https://canaandevelopers.com/terreno/', 'https://canaandevelopers.com/wp-content/uploads/2026/05/Terreno-E-Brochure-1.pdf', 'https://block.ke/property/terreno-where-architecture-meets-quiet-luxury-in-westlands/'],
  },
  {
    name: 'Altura',
    tagline: 'Completed studio, 1 and 2 bedroom apartments opposite The Nairobi Hospital, Upper Hill, by Canaan, from USD 63,000. 30th-floor infinity pool.',
    description: `Altura is a completed tower at the corner of Ralph Bunche Road and Argwings Kodhek Road in Upper Hill, opposite The Nairobi Hospital, by Canaan Developers. A furnished show house is open.

The homes

${list(
  'Mini 1 bedroom (studio), from USD 63,000',
  '1 bedroom',
  '2 bedroom',
)}

Kitchens have stone counters and premium appliances; floors are oak-effect and bathrooms marble-effect. Every home opens onto a balcony.

Shared spaces

${list(
  '30th-floor rooftop lounge with an infinity pool, gym and spa',
  '9th-floor landscaped zen garden',
  'Residents’ reception and a ground-floor shopping piazza with cafés and a supermarket',
  'Laundry room on every floor',
  'Borehole, backup generator and high-speed lifts',
  'Access control, electric fence and guards',
)}`,
    category: 'APARTMENT', currency: 'USD', addressLine: 'Corner of Ralph Bunche Road and Argwings Kodhek Road', neighborhood: 'Upper Hill', researchedOn: ON,
    latitude: -1.294899, longitude: 36.806130, exactPin: true,
    priceFrom: 63_000, stage: 'Completed',
    paymentPlans: ['Standard or accelerated plan'],
    features: ['Swimming pool', 'Infinity pool', 'Rooftop terrace', 'Gym', 'Spa', 'Landscaped gardens', 'Concierge', 'Laundry', 'Shops', 'Supermarket', 'Café', 'Borehole', 'Backup generator', 'Elevator', 'Access control', 'Electric fence', 'CCTV', '24/7 guards'],
    unitFeatures: ['Balcony', 'Stone kitchen counters', 'Premium appliances', 'Oak-effect floors'],
    areaDescription: 'Altura faces The Nairobi Hospital in Upper Hill, close to Upper Hill’s offices, Kenyatta National Hospital, Daystar University, Valley Road and Ngong Road.',
    units: [
      { name: 'Mini 1 Bedroom', bedrooms: 0, bathrooms: 1, priceFrom: 63_000 },
      { name: '1 Bedroom', bedrooms: 1, bathrooms: 1 },
      { name: '2 Bedroom', bedrooms: 2 },
    ],
    contact: CANAAN,
    notes: [
      'COMPLETED and still selling per Canaan (from USD 63,000); sizes and other prices not published.',
      'RENTALS: Block lists furnished studios (about 32 sqm) to let at KES 130,000 a month; that is an agent listing, not Canaan. Not added.',
      'RETURNS: the brochure talks up medical-tourism rental returns. Left off the page.',
      'BROCHURE: canaandevelopers.com/wp-content/uploads/2026/02/Altura-Brochure.pdf.',
    ],
    sources: ['https://canaandevelopers.com/altura/', 'https://canaandevelopers.com/wp-content/uploads/2026/02/Altura-Brochure.pdf'],
  },
  {
    name: 'Lumiere',
    tagline: '1, 2 and 3 bedroom apartments on School Lane, Brookside, by Canaan, from USD 150,000. Skydeck infinity pool, zen garden and café promenade.',
    description: `Lumiere is an apartment tower on School Lane in Brookside, Westlands, by Canaan Developers, with skyline views from floor-to-ceiling windows and private terraces.

The homes

${list(
  '1, 2 and 3 bedroom apartments, from 676 sq ft (63 sqm), from USD 150,000',
)}

Shared spaces

${list(
  'Skydeck with an infinity-edge pool',
  'Double-volume residents’ lounge with a covered terrace',
  'Fully fitted gym and an elevated zen garden',
  'Media and entertainment room',
  'Children’s play area',
  'Ground-floor retail promenade with cafés and boutiques',
)}

Completion is planned about 24 months from now.`,
    category: 'APARTMENT', currency: 'USD', addressLine: 'School Lane, Brookside', neighborhood: 'Westlands', researchedOn: ON,
    latitude: -1.2585, longitude: 36.7958,
    priceFrom: 150_000, stage: 'Off-plan',
    paymentPlans: ['Standard plan through construction, or an accelerated plan'],
    features: ['Swimming pool', 'Infinity pool', 'Rooftop terrace', 'Gym', 'Cinema', 'Residents’ lounge', 'Landscaped gardens', 'Playground', 'Café', 'Shops', 'Elevator', 'CCTV', '24/7 guards'],
    unitFeatures: ['Floor-to-ceiling windows', 'Private terrace', 'Open-plan living'],
    areaDescription: 'School Lane is in Brookside, Westlands, close to Brookside Drive, Westgate, Sarit Centre, the UN blue zone and international schools.',
    units: [
      { name: '1 Bedroom', bedrooms: 1, bathrooms: 1, sqm: 63, priceFrom: 150_000 },
      { name: '2 Bedroom', bedrooms: 2 },
      { name: '3 Bedroom', bedrooms: 3 },
    ],
    contact: CANAAN,
    notes: [
      'PRICES: only “from USD 150,000” (Block: KES 19,422,060). Unit sizes beyond “from 676 sq ft” not published; the brochure is image-only.',
      'COMPLETION: Canaan says “24 months to completion”; left blank.',
      'BROCHURE: canaandevelopers.com/wp-content/uploads/2026/02/Lumiere-brochure.pdf.',
    ],
    sources: ['https://canaandevelopers.com/lumiere/', 'https://canaandevelopers.com/wp-content/uploads/2026/02/Lumiere-brochure.pdf', 'https://block.ke/property/lumiere-live-the-high-life-in-brookside-westlands/'],
  },
  {
    name: 'Enchanting Oaks',
    tagline: '20 four-bedroom tri-level villas on Grevillea Grove, Spring Valley, by Canaan, from USD 698,500. Heated pool and double-height gym.',
    description: `Enchanting Oaks is a gated enclave of 20 villas on 2.1 acres in Grevillea Grove, Westlands, by Canaan Developers. Each villa is 5,229 sq ft (486 sqm) over three levels, with a private garden and parking for two cars.

The villa

${list(
  'Ground floor: grand foyer, floating stair over an indoor garden, double-height lounge, dining, executive kitchen with chef’s kitchen and pantry, veranda, laundry and staff quarters',
  'First floor: main suite with a private lounge, walk-in closet and bath, two more en-suite bedrooms and a study nook',
  'Top floor: a fourth en-suite bedroom with its own lounge and terraces',
)}

From USD 698,500 (about KES 90.4M).

Shared spaces

${list(
  'Heated swimming pool',
  'Double-height gym and jogging track',
  'Landscaped gardens',
  'Stone perimeter wall, electric fence, CCTV and controlled access',
)}

Paying for it

A deposit, then instalments up to completion, planned for late 2027.`,
    category: 'VILLA', currency: 'USD', addressLine: 'Grevillea Grove, Spring Valley', neighborhood: 'Westlands', researchedOn: ON,
    latitude: -1.2478, longitude: 36.7962,
    priceFrom: 698_500, completion: '2027-12', stage: 'Under construction', numberOfUnits: '20', parking: 'Two cars per villa',
    paymentPlans: ['Deposit, then instalments up to completion'],
    features: ['Swimming pool', 'Heated pool', 'Gym', 'Jogging track', 'Landscaped gardens', 'Gated community', 'Electric fence', 'Access control', 'CCTV', '24/7 guards'],
    unitFeatures: ['Four en-suite bedrooms', 'Staff quarters', 'Private garden', 'Double-height lounge', 'Chef’s kitchen and pantry', 'Main suite with private lounge'],
    areaDescription: 'Grevillea Grove is a quiet lane in Spring Valley, Westlands, close to Peponi Road, Karura Forest, the UN offices in Gigiri, Village Market and international schools.',
    units: [
      { name: '4 Bedroom Villa + DSQ', bedrooms: 4, bathrooms: 4, sqm: 486, priceFrom: 698_500, description: 'Three levels, 5,229 sq ft, private garden and two parking spaces.' },
    ],
    contact: CANAAN,
    notes: [
      'COMPLETION Q4 2027 per Block; Canaan says ongoing.',
      'SISTER PROJECT Whispering Oaks (Spring Valley) is sold out.',
      'BROCHURE: canaandevelopers.com/wp-content/uploads/2026/06/Enchanting-Oaks-Brochure.pdf.',
    ],
    sources: ['https://canaandevelopers.com/enchanting-oaks', 'https://canaandevelopers.com/wp-content/uploads/2026/06/Enchanting-Oaks-Brochure.pdf', 'https://block.ke/property/enchanting-oaks-spring-valley-luxury-4-bedroom-villas-in-westlands-nairobi/'],
  },
];
