/**
 * The words of a listing's audio guide, worked out from the listing alone.
 *
 * Every sentence states something the listing itself says. Nothing is
 * guessed: no yields, no "fast-growing area", no promises. A part with
 * nothing to say is left out, and questions are only asked about things the
 * page really has (no "see the 3D tour?" without a 3D tour).
 */

export type GuideAction =
  | 'next' | 'persona:home' | 'persona:invest' | 'restart' | 'end'
  | 'book' | 'chat' | 'advisor'
  | `goto:${string}` | `open:${string}`;

export interface GuideOption { label: string; action: GuideAction }

export interface GuideSegment {
  id: string;
  /** Id of the page section it talks about; null when it belongs to no part. */
  section: string | null;
  text: string;
  /** Only heard by people buying to live in, or to invest. */
  for?: 'home' | 'invest';
  /** Choices shown when it finishes. Without them it moves on by itself. */
  options?: GuideOption[];
  audioUrl?: string;
  /** Hash of the words its audio was made from, so unchanged words keep their recording. */
  audioKey?: string;
}

export interface GuideFacts {
  slug: string;
  name: string;
  tagline: string | null;
  description: string | null;
  category: string;
  status: string;
  city: string | null;
  neighborhood: string | null;
  areaDescription: string | null;
  priceFrom: number | null;
  priceTo: number | null;
  currency: string;
  completionDate: Date | null;
  features: string[];
  unitFeatures: string[];
  photos: number;
  tours: { film: boolean; three: boolean; vr: boolean; street: boolean };
  homes: { name: string; bedrooms: number; priceFrom: number | null; left: number }[];
  availableUnits: number;
  floorPlans: number;
  construction: { title: string; date: Date } | null;
  amenities: { name: string; type: string; distance: string | null }[];
  seller: { name: string; agent: boolean } | null;
  petsAllowed: boolean | null;
}

const CURRENCY_WORDS: Record<string, [string, string]> = {
  KES: ['shilling', 'shillings'], USD: ['dollar', 'dollars'], GBP: ['pound', 'pounds'], EUR: ['euro', 'euros'],
};

const trim = (n: number) => (Math.round(n * 10) / 10).toString().replace(/\.0$/, '');

/** A price as it is said aloud: "12.5 million shillings". */
export function spokenPrice(n: number, currency = 'KES'): string {
  const [one, many] = CURRENCY_WORDS[currency.toUpperCase()] ?? [currency, currency];
  if (n >= 1e9) return `${trim(n / 1e9)} billion ${many}`;
  if (n >= 1e6) return `${trim(n / 1e6)} million ${many}`;
  if (n >= 1e3) return `${trim(n / 1e3)} thousand ${many}`;
  return `${Math.round(n)} ${n === 1 ? one : many}`;
}

const words = (s: string) => s.replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();

/** "a, b and c" */
export function list(xs: string[]): string {
  const v = xs.filter(Boolean);
  if (v.length <= 1) return v[0] ?? '';
  return `${v.slice(0, -1).join(', ')} and ${v[v.length - 1]}`;
}

/** Plain sentences from a description that may carry HTML or markdown, cut to about `max` characters. */
export function sentences(text: string | null | undefined, max = 320): string {
  if (!text) return '';
  const plain = text
    .replace(/<[^>]+>/g, ' ').replace(/[*_#>`~]+/g, ' ').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
  const parts = plain.match(/[^.!?]+[.!?]+(\s|$)/g) ?? [plain];
  let out = '';
  for (const p of parts) {
    if ((out + p).length > max && out) break;
    out += p;
  }
  out = out.trim();
  if (out.length > max + 80) out = `${out.slice(0, max).replace(/\s+\S*$/, '')}.`;
  return /[.!?]$/.test(out) ? out : `${out}.`;
}

const bedName = (n: number) => (n === 0 ? 'studios' : `${n}-bedroom homes`);

const CATEGORY: Record<string, string> = {
  APARTMENT: 'apartments', PENTHOUSE: 'penthouses', VILLA: 'villas', TOWNHOUSE: 'townhouses',
  OFFICE: 'offices', COMMERCIAL: 'commercial spaces', LAND: 'plots',
};

const AMENITY: Record<string, string> = {
  SCHOOL: 'school', HOSPITAL: 'hospital', MALL: 'shopping centre', SHOPPING: 'shopping centre', RESTAURANT: 'restaurant',
  PARK: 'park', TRANSPORT: 'transport link', GYM: 'gym', BANK: 'bank', CHURCH: 'place of worship', MOSQUE: 'place of worship',
};

const KEEP_GOING: GuideOption = { label: 'Keep going', action: 'next' };

export function buildScript(f: GuideFacts): GuideSegment[] {
  const place = [f.neighborhood?.replace(/ ward$/i, ''), f.city].filter(Boolean).join(', ');
  const what = CATEGORY[f.category] ?? 'homes';
  const seg: GuideSegment[] = [];
  const ready = f.completionDate && !Number.isNaN(f.completionDate.getTime()) ? f.completionDate : null;
  const readyIn = ready ? ready.toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }) : null;
  const future = ready ? ready.getTime() > Date.now() : false;

  // 1. Hello, and who is listening.
  seg.push({
    id: 'intro', section: 'top',
    text: `Hi, welcome to ${f.name}${place ? ` in ${place}` : ''}. ${f.tagline ? `${sentences(f.tagline, 140)} ` : ''}I'm your guide, and I'll take you through everything on this page. You can pause me, or skip ahead, at any time. First, so I can tell you what matters most to you: are you looking for a home to live in, or an investment?`,
    options: [
      { label: 'A home to live in', action: 'persona:home' },
      { label: 'An investment', action: 'persona:invest' },
      { label: 'Just looking', action: 'next' },
    ],
  });

  // 2. What it is and what it costs.
  const price = f.priceFrom
    ? f.priceTo && f.priceTo > f.priceFrom * 1.05
      ? `Prices run from ${spokenPrice(f.priceFrom, f.currency)} to ${spokenPrice(f.priceTo, f.currency)}.`
      : `Prices start from ${spokenPrice(f.priceFrom, f.currency)}.`
    : '';
  const stage = f.status === 'OFF_PLAN'
    ? `It's being sold off-plan${readyIn ? `, with completion expected in ${readyIn}` : ''}.`
    : f.status === 'SOLD_OUT' ? 'Every home here has been sold, but it is still worth a look for what this developer builds.'
      : readyIn && !future ? `It was completed in ${readyIn}.` : readyIn ? `Completion is expected in ${readyIn}.` : '';
  const left = f.status !== 'SOLD_OUT' && f.availableUnits > 0 ? `${f.availableUnits === 1 ? 'There is one home' : `There are ${f.availableUnits} homes`} still available.` : '';
  seg.push({
    id: 'overview', section: 'overview',
    text: [sentences(f.description) || `${f.name} offers ${what}${place ? ` in ${place}` : ''}.`, price, stage, left, f.seller ? `It's listed by ${f.seller.name}${f.seller.agent ? ', the agent selling it' : ''}.` : ''].filter(Boolean).join(' '),
  });
  if (f.status === 'OFF_PLAN') {
    seg.push({
      id: 'overview-invest', section: 'overview', for: 'invest',
      text: `Since you're investing: buying off-plan usually means paying in stages while it's built, often at a lower price than after completion. Ask the seller for the payment plan and the expected handover date in writing.`,
    });
  }

  // 3. Photos.
  if (f.photos > 3) {
    seg.push({ id: 'gallery', section: 'gallery', text: `Here are the photos. There are ${f.photos} of them. Tap any one to see it full size.` });
  }

  // 4. Tours: the one place we hand over to a tap.
  const tours: GuideOption[] = [
    ...(f.tours.three ? [{ label: 'Walk around in 3D', action: `open:/${f.slug}/tour/3d` as const }] : []),
    ...(f.tours.film ? [{ label: 'Watch the walk-through film', action: `open:/${f.slug}/tour/cinematic` as const }] : []),
    ...(f.tours.vr ? [{ label: 'Look around in 360°', action: `open:/${f.slug}/tour/vr` as const }] : []),
  ];
  if (tours.length) {
    const kinds = list([f.tours.three && 'a 3D walkthrough', f.tours.film && 'a walk-through film', f.tours.vr && 'a 360 degree view'].filter(Boolean) as string[]);
    seg.push({
      id: 'tours', section: 'tours',
      text: `This is one of the best parts. ${f.name} has ${kinds}, so you can look inside without travelling.${f.tours.three || f.tours.vr ? ` Inside, I'll walk you round room by room and answer your questions.` : ''} Would you like to try it now?`,
      options: [...tours, KEEP_GOING],
    });
  }

  // 5. The homes.
  if (f.homes.length) {
    const named = f.homes.slice(0, 4).map((h) => `${h.name}${h.priceFrom ? ` from ${spokenPrice(h.priceFrom, f.currency)}` : ''}${h.left === 0 ? ', sold out' : ''}`);
    const more = f.homes.length > 4 ? ` and ${f.homes.length - 4} more kinds` : '';
    seg.push({
      id: 'units', section: 'units',
      text: `Now the homes themselves. There ${f.homes.length === 1 ? 'is one kind' : `are ${f.homes.length} kinds`} to choose from: ${list(named)}${more}. Would you like to see the list of homes?`,
      options: [{ label: 'Show me the homes', action: 'goto:unit-list' }, KEEP_GOING],
    });
    const beds = [...new Set(f.homes.map((h) => h.bedrooms))].sort((a, b) => a - b);
    if (beds.length > 1) {
      seg.push({
        id: 'units-invest', section: 'units', for: 'invest',
        text: `For renting out, compare the price of the ${bedName(beds[0])} with the ${bedName(beds[beds.length - 1])}: smaller homes cost less to buy and are often easier to let. The AI Advisor at the end can compare rents in ${f.neighborhood || f.city || 'the area'} for you.`,
      });
      seg.push({
        id: 'units-home', section: 'units', for: 'home',
        text: `Think about how many bedrooms you need now, and in a few years. Each kind has its own page with photos and the layout.`,
      });
    }
  }

  // 6. Layouts.
  if (f.floorPlans > 0) {
    seg.push({ id: 'floorplans', section: 'floorplans', text: `Here ${f.floorPlans === 1 ? 'is the floor plan' : `are ${f.floorPlans} floor plans`}. Tap one to enlarge it and see how the rooms fit together.` });
  }

  // 7. Building progress.
  if (f.construction) {
    const when = f.construction.date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
    seg.push({ id: 'construction', section: 'construction', text: `This is how building is going. The latest update, from ${when}, is called ${sentences(f.construction.title, 120)}${readyIn && future ? ` Completion is expected in ${readyIn}.` : ''}` });
  }

  // 8. Where it is.
  const near = f.amenities.slice(0, 4).map((a) => `${a.name}${a.distance ? `, ${a.distance} away` : ''}`);
  if (place || near.length || f.areaDescription) {
    seg.push({
      id: 'location', section: 'location',
      text: [
        place ? `Let's look at where it is: ${place}.` : `Let's look at where it is.`,
        sentences(f.areaDescription, 260),
        near.length ? `Close by you'll find ${near.join('; ')}.` : '',
        f.tours.street ? 'You can also look at the street outside on the map.' : '',
      ].filter(Boolean).join(' '),
    });
    const schools = f.amenities.filter((a) => a.type === 'SCHOOL').slice(0, 2);
    if (schools.length) {
      seg.push({ id: 'location-home', section: 'location', for: 'home', text: `If you have children, the nearest school${schools.length > 1 ? 's are' : ' is'} ${list(schools.map((s) => s.name))}.` });
    }
    const types = [...new Set(f.amenities.map((a) => AMENITY[a.type]).filter(Boolean))];
    if (types.length > 1) {
      seg.push({ id: 'location-invest', section: 'location', for: 'invest', text: `Tenants look for what's within reach. Around here that includes ${list(types.slice(0, 4).map((t) => `a ${t}`))}.` });
    }
  }

  // 9. What comes with it.
  const feats = f.features.slice(0, 6).map(words);
  const homeFeats = f.unitFeatures.slice(0, 5).map(words);
  if (feats.length || homeFeats.length) {
    seg.push({
      id: 'amenities', section: 'amenities',
      text: [
        feats.length ? `The development comes with ${list(feats)}${f.features.length > 6 ? ', and more' : ''}.` : '',
        homeFeats.length ? `Inside, the homes have ${list(homeFeats)}.` : '',
        f.petsAllowed === true ? 'Pets are welcome.' : f.petsAllowed === false ? 'Pets are not allowed.' : '',
      ].filter(Boolean).join(' '),
    });
  }

  // 10. What next.
  seg.push({
    id: 'end', section: 'booking',
    text: `That's ${f.name}. If you like what you've seen, the best next step is to see it for yourself. You can book a viewing in person or on a video call, chat with ${f.seller?.name ?? 'the seller'}, or ask the AI Advisor anything about it. What would you like to do?`,
    options: [
      { label: 'Book a viewing', action: 'book' },
      { label: `Chat with ${f.seller?.agent ? 'the agent' : 'the seller'}`, action: 'chat' },
      { label: 'Ask the AI Advisor', action: 'advisor' },
      { label: 'Start again', action: 'restart' },
    ],
  });

  return seg;
}

/** Every number written in a piece of text, to check a rewrite added none. */
export const numbersIn = (s: string) => new Set((s.match(/\d+(?:[.,]\d+)?/g) ?? []).map((n) => n.replace(',', '.')));
