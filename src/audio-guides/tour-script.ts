/**
 * What the smart audio guide says inside the 3D and VR tours.
 *
 * Built from the listing and from what the owner wrote about each room
 * (TwinWaypoint.guide). Same rule as the page guide: every sentence states
 * something we were told. A question is only offered when there is an answer
 * to it, and anything else a visitor asks is answered from these facts or
 * honestly left for the seller.
 */
import { list, sentences, spokenPrice, type GuideFacts } from './guide-script.js';

export interface RoomGuide {
  size?: string;
  flooring?: string;
  light?: string;
  storage?: string;
  included?: string;
  notes?: string;
  qa?: { q: string; a: string }[];
}

export const ROOM_FIELDS = ['size', 'flooring', 'light', 'storage', 'included', 'notes'] as const;

export interface TourLine {
  text: string;
  audioUrl?: string;
  /** Hash of the words its audio was made from. */
  audioKey?: string;
}

/** One question a visitor can tap, or that a typed question is matched to. */
export interface TourAnswer {
  id: string;
  label: string;
  /** Words that point at this answer when someone types or says a question. */
  keys: string[];
  line: TourLine;
}

export interface TourStopScript {
  id: string;
  label: string;
  /** "This is the living room…" */
  intro: TourLine;
  /** "Any questions about the living room? … Or shall we move on to the kitchen?" */
  ask: TourLine;
  answers: TourAnswer[];
  /** Said on the way here when the guide walks the visitor (3D). */
  walk: TourLine;
  /** Said on the way here when the visitor walks (VR): "Follow me to the kitchen." */
  follow: TourLine;
  /** Exploring alone and walking in: "This is the kitchen. Shall I tell you about it?" */
  offer: TourLine;
}

export interface TourTwinScript {
  twinId: string;
  label: string;
  welcome: TourLine;
  start: TourLine;
  /** About this home as a whole: its type, size and price, when the listing says. */
  answers: TourAnswer[];
  stops: TourStopScript[];
  outro: TourLine;
}

export interface TourScript {
  twins: TourTwinScript[];
  /** About the development, asked from any room. */
  general: TourAnswer[];
  alone: TourLine;
  resume: TourLine;
}

export interface TourTwinFacts {
  id: string;
  label: string;
  kind: string;
  stops: { id: string; label: string; caption: string | null; pos: [number, number, number]; floor: number; guide: RoomGuide | null }[];
  tags: { title: string; body: string | null; pos: [number, number, number]; floor: number }[];
}

export interface HomeType { name: string; bedrooms: number; bathrooms: number; sqm: number | null; priceFrom: number | null; left: number }

const KEYS = {
  size: ['size', 'big', 'large', 'small', 'square', 'sqm', 'metres', 'meters', 'dimension', 'dimensions', 'measure', 'spacious', 'wide', 'long'],
  flooring: ['floor', 'flooring', 'tile', 'tiles', 'tiled', 'wood', 'wooden', 'marble', 'finish', 'finishes', 'carpet', 'granite', 'material'],
  light: ['light', 'sun', 'sunlight', 'window', 'windows', 'bright', 'dark', 'face', 'facing', 'view', 'views', 'ventilation', 'air'],
  storage: ['storage', 'wardrobe', 'wardrobes', 'cupboard', 'cupboards', 'closet', 'cabinet', 'cabinets', 'shelves', 'shelf', 'built'],
  included: ['included', 'include', 'includes', 'comes', 'appliance', 'appliances', 'fitted', 'fittings', 'furniture', 'furnished', 'oven', 'fridge', 'cooker'],
  notes: ['special', 'about', 'tell', 'more', 'else', 'features', 'feature'],
  price: ['price', 'cost', 'costs', 'much', 'pay', 'afford', 'payment', 'deposit', 'expensive', 'cheap', 'budget', 'shillings', 'kes'],
  home: ['bedroom', 'bedrooms', 'bathroom', 'bathrooms', 'ensuite', 'type', 'whole', 'unit', 'apartment', 'house', 'home', 'total'],
  completion: ['ready', 'complete', 'completion', 'completed', 'handover', 'move', 'finished', 'when', 'built', 'construction'],
  pets: ['pet', 'pets', 'dog', 'dogs', 'cat', 'cats'],
  location: ['where', 'location', 'located', 'neighbourhood', 'neighborhood', 'near', 'nearby', 'school', 'schools', 'hospital', 'mall', 'shops', 'commute', 'road', 'town'],
  amenities: ['amenities', 'amenity', 'pool', 'gym', 'parking', 'security', 'lift', 'elevator', 'backup', 'generator', 'water', 'borehole', 'playground', 'facilities'],
  available: ['available', 'left', 'sold', 'units', 'remaining', 'many'],
  viewing: ['visit', 'viewing', 'book', 'appointment', 'agent', 'contact', 'call', 'seller', 'developer', 'person', 'physically'],
} as const;

const line = (text: string): TourLine => ({ text: text.replace(/\s+/g, ' ').trim() });
const the = (label: string) => (/^(the|a|an|my|our)\s/i.test(label) ? label.toLowerCase() : `the ${label.toLowerCase()}`);
const clean = (s: string | undefined | null, max = 300) => (s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const end = (s: string) => (/[.!?]$/.test(s) ? s : `${s}.`);

/** The home type a model shows, read from its name: "2 Bed Show Unit" is the 2-bedroom type. */
export function homeTypeFor(label: string, homes: HomeType[]): HomeType | null {
  if (!homes.length) return null;
  const m = label.match(/(\d+)\s*-?\s*(bed|br|bedroom)/i);
  const studio = /studio/i.test(label);
  const want = studio ? 0 : m ? Number(m[1]) : null;
  if (want !== null) return homes.find((h) => h.bedrooms === want) ?? null;
  const named = homes.find((h) => label.toLowerCase().includes(h.name.toLowerCase()));
  return named ?? (homes.length === 1 ? homes[0] : null);
}

function roomAnswers(stop: TourTwinFacts['stops'][number]): TourAnswer[] {
  const g = stop.guide ?? {};
  const room = the(stop.label);
  const out: TourAnswer[] = [];
  const add = (id: keyof typeof KEYS, label: string, text: string) => out.push({ id, label, keys: [...KEYS[id]], line: line(text) });
  if (clean(g.size)) add('size', 'How big is it?', `${room[0].toUpperCase()}${room.slice(1)} measures ${end(clean(g.size))}`);
  if (clean(g.flooring)) add('flooring', 'Floor and finishes?', `In ${room}: ${end(clean(g.flooring))}`);
  if (clean(g.light)) add('light', 'Light and views?', end(clean(g.light)));
  if (clean(g.storage)) add('storage', 'Storage?', end(clean(g.storage)));
  if (clean(g.included)) add('included', 'What’s included?', `Included in ${room}: ${end(clean(g.included))}`);
  (g.qa ?? []).slice(0, 8).forEach((x, i) => {
    const q = clean(x.q, 120);
    const a = clean(x.a, 400);
    if (!q || !a) return;
    const keys = q.toLowerCase().match(/[a-z]{4,}/g)?.filter((w) => !['what', 'does', 'this', 'that', 'there', 'have', 'with', 'from', 'room', 'much', 'many', 'which', 'where', 'when', 'will'].includes(w)) ?? [];
    out.push({ id: `qa${i}`, label: q.length > 34 ? `${q.slice(0, 32).replace(/\s+\S*$/, '')}…` : q, keys, line: line(end(a)) });
  });
  return out;
}

const TOPIC: Record<string, string> = { size: 'its size', flooring: 'the floors and finishes', light: 'the light', storage: 'storage', included: 'what’s included' };

export function buildTourScript(f: GuideFacts & { homeTypes: HomeType[] }, twins: TourTwinFacts[]): TourScript {
  const seller = f.seller?.name ?? 'the seller';
  const place = [f.neighborhood?.replace(/ ward$/i, ''), f.city].filter(Boolean).join(', ');
  const readyIn = f.completionDate && !Number.isNaN(f.completionDate.getTime())
    ? f.completionDate.toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }) : null;

  // ── About the development, from any room ──
  const general: TourAnswer[] = [];
  const add = (id: keyof typeof KEYS, label: string, text: string) => { if (text) general.push({ id, label, keys: [...KEYS[id]], line: line(text) }); };
  if (f.priceFrom) {
    add('price', 'What does it cost?', f.priceTo && f.priceTo > f.priceFrom * 1.05
      ? `Prices at ${f.name} run from ${spokenPrice(f.priceFrom, f.currency)} to ${spokenPrice(f.priceTo, f.currency)}. ${seller} can take you through payment plans.`
      : `Prices at ${f.name} start from ${spokenPrice(f.priceFrom, f.currency)}. ${seller} can take you through payment plans.`);
  }
  if (f.status === 'OFF_PLAN' || readyIn) {
    add('completion', 'When is it ready?', f.status === 'OFF_PLAN'
      ? `It's being sold off-plan${readyIn ? `, with completion expected in ${readyIn}` : ''}. Ask ${seller} for the handover date in writing.`
      : f.completionDate && f.completionDate.getTime() < Date.now() ? `It was completed in ${readyIn}.` : `Completion is expected in ${readyIn}.`);
  }
  if (f.status !== 'SOLD_OUT' && f.availableUnits > 0) {
    add('available', 'How many are left?', `${f.availableUnits === 1 ? 'There is one home' : `There are ${f.availableUnits} homes`} still available right now.`);
  } else if (f.status === 'SOLD_OUT') add('available', 'Any still available?', 'Every home here has been sold.');
  const feats = f.features.slice(0, 8).map((x) => x.replace(/[-_]+/g, ' ').toLowerCase());
  if (feats.length) add('amenities', 'Amenities?', `${f.name} comes with ${list(feats)}${f.features.length > 8 ? ', and more' : ''}.`);
  const near = f.amenities.slice(0, 3).map((a) => `${a.name}${a.distance ? `, ${a.distance} away` : ''}`);
  if (place || near.length) add('location', 'Where is it?', [place ? `It's in ${place}.` : '', near.length ? `Close by: ${near.join('; ')}.` : ''].filter(Boolean).join(' '));
  if (f.petsAllowed !== null) add('pets', 'Are pets allowed?', f.petsAllowed ? 'Yes, pets are welcome here.' : 'Pets are not allowed here.');
  add('viewing', 'Can I see it in person?', `Yes. At the end of the tour you can book a viewing in person or on a video call, or chat with ${seller} straight away.`);

  const out: TourTwinScript[] = twins.map((t) => {
    const type = homeTypeFor(t.label, f.homeTypes);
    const answers: TourAnswer[] = [];
    if (type) {
      const parts = [
        `This is the ${type.name}${type.bedrooms ? `: ${type.bedrooms === 1 ? 'one bedroom' : `${type.bedrooms} bedrooms`}` : ', a studio'}${type.bathrooms ? ` and ${type.bathrooms === 1 ? 'one bathroom' : `${type.bathrooms} bathrooms`}` : ''}.`,
        type.sqm ? `In total it's about ${Math.round(type.sqm)} square metres.` : '',
        type.left === 0 ? 'This type is sold out.' : type.left > 0 ? `${type.left === 1 ? 'One is' : `${type.left} are`} still available.` : '',
      ];
      answers.push({ id: 'home', label: 'About this home', keys: [...KEYS.home], line: line(parts.filter(Boolean).join(' ')) });
      if (type.priceFrom) answers.push({ id: 'price', label: 'What does it cost?', keys: [...KEYS.price], line: line(`The ${type.name} starts from ${spokenPrice(type.priceFrom, f.currency)}. ${seller} can take you through payment plans.`) });
    }

    const stops = t.stops;
    const scripts: TourStopScript[] = stops.map((s, i) => {
      const room = the(s.label);
      const g = s.guide ?? {};
      const next = stops[i + 1];
      const tags = t.tags
        .filter((tag) => tag.floor === s.floor)
        .map((tag) => ({ tag, d: Math.hypot(tag.pos[0] - s.pos[0], tag.pos[2] - s.pos[2]) }))
        .filter(({ tag, d }) => d < 5 && stops.every((o) => o === s || o.floor !== tag.floor || Math.hypot(tag.pos[0] - o.pos[0], tag.pos[2] - o.pos[2]) >= d))
        .slice(0, 2).map(({ tag }) => `Notice the ${tag.title.toLowerCase()}${tag.body ? `: ${sentences(tag.body, 140).replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase())}` : '.'}`);
      const intro = [
        i === 0 ? `We're starting in ${room}.` : `This is ${room}.`,
        s.caption ? sentences(s.caption, 220) : '',
        clean(g.size) ? `It measures ${end(clean(g.size))}` : '',
        clean(g.light) ? end(clean(g.light)) : '',
        ...tags,
        clean(g.notes) ? sentences(g.notes, 240) : '',
      ].filter(Boolean).join(' ');
      const ans = roomAnswers(s);
      const topics = ans.filter((a) => TOPIC[a.id]).map((a) => TOPIC[a.id]);
      const ask = [
        `Do you have any questions about ${room}?`,
        topics.length ? `You can ask me about ${list(topics.slice(0, 3))}, or anything else.` : 'Ask me anything you’d like to know.',
        next ? `Or shall we move on to ${the(next.label)}?` : 'Or shall I wrap up the tour?',
      ].join(' ');
      return {
        id: s.id, label: s.label,
        intro: line(intro), ask: line(ask), answers: ans,
        walk: line(`Let's head to ${room}. I'll walk you there.`),
        follow: line(`Follow me to ${room}. Look for the glowing path on the floor.`),
        offer: line(`This is ${room}. Would you like me to tell you about it?`),
      };
    });

    return {
      twinId: t.id, label: t.label,
      welcome: line(`Welcome to ${t.label === 'Full building' ? f.name : `the ${t.label} at ${f.name}`}. I'm your smart audio guide. Would you like me to guide you through it, room by room, or would you rather walk through on your own?`),
      start: line(`Wonderful. ${stops.length > 1 ? `I'll show you ${stops.length} rooms, and you can ask me questions in each one.` : 'Let me show you round.'} You can pause me or take over at any time.`),
      answers, stops: scripts,
      outro: line(`That's the tour of ${t.label === 'Full building' ? f.name : `the ${t.label}`}. If you like what you've seen, the next step is to see it for yourself. Would you like to book a viewing, chat with ${seller}, go round again, or explore on your own?`),
    };
  });

  return {
    twins: out, general,
    alone: line('No problem. Explore at your own pace. When you walk into a room I’ll offer to tell you about it, and you can ask me anything at any time.'),
    resume: line('Welcome back. Shall we carry on with the tour?'),
  };
}

/** Every line, by reference, for recording and rewriting. */
export function linesOf(t: TourScript): { id: string; line: TourLine }[] {
  const out: { id: string; line: TourLine }[] = [
    { id: 'alone', line: t.alone }, { id: 'resume', line: t.resume },
    ...t.general.map((a) => ({ id: `g-${a.id}`, line: a.line })),
  ];
  for (const w of t.twins) {
    out.push({ id: `${w.twinId}-welcome`, line: w.welcome }, { id: `${w.twinId}-start`, line: w.start }, { id: `${w.twinId}-outro`, line: w.outro });
    for (const a of w.answers) out.push({ id: `${w.twinId}-a-${a.id}`, line: a.line });
    for (const s of w.stops) {
      out.push({ id: `${s.id}-intro`, line: s.intro }, { id: `${s.id}-ask`, line: s.ask }, { id: `${s.id}-walk`, line: s.walk }, { id: `${s.id}-follow`, line: s.follow }, { id: `${s.id}-offer`, line: s.offer });
      for (const a of s.answers) out.push({ id: `${s.id}-a-${a.id}`, line: a.line });
    }
  }
  return out;
}

/** Plain word forms, so "floors" finds "floor" and "wardrobes" finds "wardrobe". */
const stem = (w: string) => (w.length > 4 && w.endsWith('es') && !w.endsWith('ies') ? w.slice(0, -2) : w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w);
const WORDS = (q: string) => (q.toLowerCase().replace(/[’']/g, '').match(/[a-z]+/g) ?? []).map(stem);

/** The best written answer for a typed or spoken question, or null. Room answers win ties. */
export function matchAnswer(q: string, groups: TourAnswer[][]): TourAnswer | null {
  const w = new Set(WORDS(q));
  const text = ` ${WORDS(q).join(' ')} `;
  let best: { a: TourAnswer; score: number } | null = null;
  groups.forEach((g, gi) => g.forEach((a) => {
    const hits = a.keys.filter((k) => (k.includes(' ') ? text.includes(` ${k} `) : w.has(stem(k)))).length;
    if (!hits) return;
    const score = hits + (groups.length - gi) * 0.1;
    if (!best || score > best.score) best = { a, score };
  }));
  return (best as { a: TourAnswer; score: number } | null)?.a ?? null;
}

/** Room details as stored, from whatever an owner sent: short strings only. */
export function cleanRoomGuide(raw: unknown): RoomGuide | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const g: RoomGuide = {};
  for (const k of ROOM_FIELDS) {
    const v = typeof r[k] === 'string' ? clean(r[k] as string, k === 'notes' ? 500 : 300) : '';
    if (v) g[k] = v;
  }
  const qa = Array.isArray(r.qa) ? r.qa : [];
  const pairs = qa.slice(0, 8).map((x) => ({ q: clean((x as { q?: string })?.q, 120), a: clean((x as { a?: string })?.a, 400) })).filter((x) => x.q && x.a);
  if (pairs.length) g.qa = pairs;
  return Object.keys(g).length ? g : null;
}
