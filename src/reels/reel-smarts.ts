/**
 * The advisor's help inside reels: what a reel shows (tags and moments), why
 * it is in someone's feed, quick answers to questions in comments, and tips
 * for the agent or developer who posted it.
 *
 * Everything here works without AI. When an Anthropic key with credit is
 * present, `tagWithVision` also looks at frames of the video to find what's
 * in it and when (a pool at 0:12, the kitchen at 0:20).
 */
import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';

/** The things buyers filter by. Keep short and concrete. */
export const TAGS = {
  pool: 'Pool', gym: 'Gym', view: 'City view', sea: 'Sea view', balcony: 'Balcony', garden: 'Garden', rooftop: 'Rooftop',
  kitchen: 'Open kitchen', furnished: 'Furnished', parking: 'Parking', security: 'Gated and secure', playground: 'Kids’ play area',
  lift: 'Lift', backup: 'Backup power', solar: 'Solar', ensuite: 'En-suite', study: 'Study', dsq: 'DSQ', fireplace: 'Fireplace',
} as const;
export type Tag = keyof typeof TAGS;
export const isTag = (t: string): t is Tag => t in TAGS;

const WORDS: [Tag, RegExp][] = [
  ['pool', /\bpool|swimming\b/i], ['gym', /\bgym|fitness\b/i], ['view', /\b(city|skyline|panoramic|views?)\b/i], ['sea', /\b(sea|ocean|beach)\b/i],
  ['balcony', /\bbalcon(y|ies)|terrace\b/i], ['garden', /\bgarden|lawn|green space\b/i], ['rooftop', /\brooftop|roof ?top|sky ?lounge|sky ?deck\b/i],
  ['kitchen', /\bopen[- ]?plan|open kitchen|kitchen island\b/i], ['furnished', /\b(fully |semi[- ])?furnished\b/i], ['parking', /\bparking|garage\b/i],
  ['security', /\b(24|twenty[- ]four)\s?\/?\s?7? ?(hour )?security|gated|cctv|guarded\b/i], ['playground', /\bplay ?(area|ground)|kids\b/i],
  ['lift', /\blifts?|elevators?\b/i], ['backup', /\bback ?up (power|generator)|generator\b/i], ['solar', /\bsolar\b/i], ['ensuite', /\ben[- ]?suite\b/i],
  ['study', /\bstudy|home office\b/i], ['dsq', /\bdsq|servant'?s? quarters?\b/i], ['fireplace', /\bfire ?place\b/i],
];

/** Tags from the linked listing's features and the caption: no AI needed. */
export function tagsFrom(texts: (string | null | undefined)[]): Tag[] {
  const all = texts.filter(Boolean).join(' · ');
  return WORDS.filter(([, re]) => re.test(all)).map(([t]) => t);
}

// ─── Why it's in the feed ───────────────────────────────────────────────────

export interface ReasonInput {
  area: string | null; price: number | null; ageDays: number; likes: number; views: number;
  preferAreas: string[]; preferMax?: number; owner: string | null;
  interest: { area: number; owner: number };
  filtered: boolean; features: string[];
}
const short = (n: number) => (n >= 1_000_000 ? `KES ${Number((n / 1_000_000).toFixed(1))}M` : `KES ${Math.round(n / 1000)}K`);
const k = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/** One honest line: the strongest thing that put this reel here. */
export function reasonFor(r: ReasonInput): string | null {
  if (r.area && r.preferAreas.some((a) => k(a) === k(r.area!))) return `In ${r.area}, one of your best-fit areas`;
  if (r.preferMax && r.price && r.price <= r.preferMax) return `Fits your budget of ${short(r.preferMax)}`;
  if (r.features.length) return `Shows ${r.features.map((f) => (isTag(f) ? TAGS[f].toLowerCase() : f)).join(' and ')}`;
  if (r.filtered) return null;
  if (r.area && r.interest.area >= 0.5) return `Because you watch homes in ${r.area}`;
  if (r.owner && r.interest.owner >= 0.5) return `More from ${r.owner}, whose reels you watch`;
  if (r.ageDays < 3) return 'New this week';
  if (r.likes >= 10 || r.views >= 300) return r.area ? `Popular in ${r.area}` : 'Popular right now';
  return null;
}

// ─── Quick answers in comments ──────────────────────────────────────────────

export interface ListingFacts {
  name: string; href: string; area: string | null; price: string | null; rent: boolean;
  units: { name: string; price: string | null; available?: number | null }[];
  completion: string | null; offPlan: boolean;
}

/**
 * Answers the questions people ask under every reel (price, where, sizes,
 * availability, completion) from the listing itself. Null when the comment
 * isn't one of those, so the owner answers it.
 */
export function answerFor(body: string, l: ListingFacts | null): string | null {
  if (!l) return null;
  const t = body.toLowerCase();
  if (!/[?]|^\s*(how much|price|bei|where|location|wapi|how many|is it|is this|are there|when|available|still|ready)\b|\b(pm|inbox|dm)\b/.test(t)) return null;
  const out: string[] = [];
  if (/\b(price|how much|cost|bei|pm|inbox|dm|rent|deposit)\b/.test(t) && l.price) out.push(`${l.name} is ${l.rent ? 'from ' : ''}${l.price}${l.rent ? '' : ''}.`);
  if (/\b(where|location|wapi|area|located|address)\b/.test(t) && l.area) out.push(`It's in ${l.area}.`);
  if (/\b(bed|bedroom|bedrooms|size|sqm|units?|types?|studio)\b/.test(t) && l.units.length) out.push(`Units: ${l.units.slice(0, 4).map((u) => `${u.name}${u.price ? ` from ${u.price}` : ''}`).join(', ')}.`);
  if (/\b(available|still|left|sold|taken)\b/.test(t)) {
    const left = l.units.reduce((n, u) => n + (u.available ?? 0), 0);
    out.push(left ? `${left} unit${left === 1 ? ' is' : 's are'} still available.` : 'Ask the owner which units are still available.');
  }
  if (/\b(when|ready|complet\w*|handover|finish\w*)\b/.test(t)) out.push(l.offPlan ? `It's off-plan${l.completion ? `, with completion set for ${l.completion}` : ''}.` : 'It’s ready to move into.');
  if (!out.length) return null;
  return `${out.join(' ')} See photos, the tour and book a viewing on the listing.`;
}

// ─── Coach for the owner ────────────────────────────────────────────────────

export interface CoachInput {
  caption: string | null; durationSec: number | null; linked: boolean; listing: ListingFacts | null; tags: string[];
  landscape?: boolean; views: number; likes: number; comments: number; ageDays: number; status: string;
  averageViews: number;
}
export interface CoachTip { level: 'fix' | 'improve' | 'good'; text: string }

/** Plain advice on one reel, most important first, plus a caption to start from. */
export function coach(c: CoachInput): { score: number; tips: CoachTip[]; caption: string | null } {
  const tips: CoachTip[] = [];
  if (!c.linked) tips.push({ level: 'fix', text: 'Tag the listing this reel shows. Tagged reels open straight to the home, and buyers can enquire from the reel.' });
  if (!c.caption || c.caption.trim().length < 20) tips.push({ level: 'fix', text: 'Write a caption: the area, the price and one thing that stands out. Search and the advisor read it.' });
  else if (c.caption.length > 300) tips.push({ level: 'improve', text: 'Shorten the caption. Only the first two lines show over the video.' });
  else if (!/\d/.test(c.caption)) tips.push({ level: 'improve', text: 'Put the price or the number of bedrooms in the caption. Numbers make people stop.' });
  if (c.durationSec !== null && c.durationSec < 8) tips.push({ level: 'improve', text: 'Make it longer. Reels under 8 seconds rarely show enough to earn an enquiry.' });
  if (c.durationSec !== null && c.durationSec > 45) tips.push({ level: 'improve', text: 'Only the first 45 seconds play. Put the best room in the first three seconds.' });
  if (c.landscape) tips.push({ level: 'improve', text: 'Film upright. Vertical reels fill the phone screen and are watched for longer.' });
  if (c.tags.length < 2) tips.push({ level: 'improve', text: 'Show the features buyers filter by, like the pool, the view or the kitchen, and mention them in the caption.' });
  if (c.status === 'PUBLISHED' && c.ageDays >= 3 && c.averageViews > 0 && c.views < c.averageViews * 0.5) tips.push({ level: 'improve', text: 'This reel is getting fewer views than your others. Try a new opening shot or a clearer caption.' });
  if (c.comments > 0) tips.push({ level: 'improve', text: 'Reply to comments. Buyers who get an answer are far more likely to book a viewing.' });
  if (c.linked && c.caption && c.caption.length >= 20 && c.tags.length >= 2) tips.push({ level: 'good', text: 'Tagged, captioned and showing features buyers look for. Nice work.' });
  const score = Math.max(10, 100 - tips.filter((t) => t.level === 'fix').length * 30 - tips.filter((t) => t.level === 'improve').length * 10);
  const l = c.listing;
  const caption = l ? [
    `${l.name}${l.area ? `, ${l.area}` : ''}.`,
    l.units.length ? `${l.units.slice(0, 3).map((u) => u.name).join(', ')}${l.price ? ` ${l.price}` : ''}.` : l.price ? `${l.price.charAt(0).toUpperCase()}${l.price.slice(1)}.` : null,
    c.tags.length ? `${c.tags.slice(0, 3).map((t) => (isTag(t) ? TAGS[t] : t)).join(', ')}.` : null,
    l.offPlan ? `Off-plan${l.completion ? `, ready ${l.completion}` : ''}.` : null,
    'Tap the listing to take the tour and book a viewing.',
  ].filter(Boolean).join(' ') : null;
  return { score, tips, caption };
}

// ─── Looking at the video (AI) ──────────────────────────────────────────────

/** A still from a Cloudinary video at a given second; null for other hosts. */
export function frameAt(videoUrl: string, sec: number) {
  if (!videoUrl.includes('res.cloudinary.com') || !videoUrl.includes('/video/upload/')) return null;
  const [head, tail] = videoUrl.split('/video/upload/');
  const path = tail.replace(/^([a-z]{1,3}_[^/]+\/)+/, '').replace(/\.[a-z0-9]+(\?.*)?$/i, '.jpg');
  return `${head}/video/upload/so_${sec.toFixed(1)},w_640,c_limit,q_auto/${path}`;
}

const Vision = z.object({
  tags: z.array(z.string()).max(12),
  moments: z.array(z.object({ tag: z.string(), sec: z.number().min(0).max(600) })).max(12),
  summary: z.string().max(600).optional(),
});

/**
 * Looks at frames of the reel and says what it shows and when. Returns null
 * when it can't (no key, no credit, not a Cloudinary video); callers keep
 * the tags they have.
 */
export async function tagWithVision(client: Anthropic | null, videoUrl: string, durationSec: number | null, start = 0) {
  if (!client) return null;
  const length = Math.min(Math.max(durationSec ?? 30, 6), 45);
  const secs = Array.from({ length: 6 }, (_, i) => Math.round((start + (length * (i + 0.5)) / 6) * 10) / 10);
  const frames = secs.map((s) => ({ s, url: frameAt(videoUrl, s) })).filter((f): f is { s: number; url: string } => !!f.url);
  if (frames.length < 3) return null;
  const vocab = Object.entries(TAGS).map(([k2, v]) => `${k2} (${v})`).join(', ');
  const msg = await client.messages.create({
    model: 'claude-haiku-5-5',
    max_tokens: 1500,
    messages: [{
      role: 'user',
      content: [
        ...frames.flatMap((f) => [{ type: 'text' as const, text: `Frame at ${f.s}s:` }, { type: 'image' as const, source: { type: 'url' as const, url: f.url } }]),
        { type: 'text' as const, text: `These are frames from a short property video in Kenya. Using only these tag keys: ${vocab}, list the tags clearly visible, and for each the second it first appears. Also write "summary": two plain sentences on what the video shows (the rooms, finishes, outside spaces, views, whether it is finished or under construction, furnished or empty), only what is clearly visible. Reply with JSON only: {"tags":["pool"],"moments":[{"tag":"pool","sec":12}],"summary":"..."}. Leave out anything you are not sure of.` },
      ],
    }],
  });
  const text = msg.content.filter((b): b is Anthropic.TextBlock => b.type === 'text').map((b) => b.text).join('');
  const json = text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1);
  // A malformed or cut-off reply is this reel's problem only: skip it, never pause tagging for everyone.
  const parsed = Vision.safeParse(readJson(json));
  if (!parsed.success) return null;
  return {
    tags: [...new Set(parsed.data.tags.filter(isTag))],
    moments: parsed.data.moments.filter((m) => isTag(m.tag)).sort((a, b) => a.sec - b.sec),
    summary: parsed.data.summary?.trim() || null,
  };
}

// ─── Writing a reel (AI, with a plain fallback) ─────────────────────────────

export interface SuggestInput {
  listing: (ListingFacts & { features: string[] }) | null;
  poster: string | null; area: string | null; draft: string | null; title: string | null;
  frames: string[];
}
export interface Suggestion {
  title: string; caption: string; hashtags: string[]; tags: string[]; summary: string | null; tips: string[]; ai: boolean;
}
const Suggested = z.object({
  title: z.string().max(90), caption: z.string().max(600), hashtags: z.array(z.string().max(40)).max(10),
  tags: z.array(z.string()).max(12).optional(), summary: z.string().max(600).optional(), tips: z.array(z.string().max(200)).max(4).optional(),
});
const hash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/** Title, caption and hashtags from the listing alone, for when AI is off. */
export function plainSuggestion(i: SuggestInput): Suggestion {
  const l = i.listing;
  const area = l?.area?.split(',')[0] ?? i.area ?? null;
  const tags = tagsFrom([i.draft, i.title, ...(l?.features ?? [])]);
  const lead = l?.units[0]?.name;
  const title = (l ? `${l.name}${area ? `, ${area}` : ''}` : area ? `New home in ${area}` : 'A home worth seeing').slice(0, 90);
  const caption = [
    i.draft?.trim() || null,
    !i.draft && l ? `${lead ? `${l.units.slice(0, 3).map((u) => u.name).join(', ')}` : l.name}${l.price ? ` ${l.price}` : ''}${area ? ` in ${area}` : ''}.` : null,
    !i.draft && tags.length ? `${tags.slice(0, 3).map((t) => (isTag(t) ? TAGS[t] : t)).join(', ')}.` : null,
    !i.draft && l?.offPlan ? `Off-plan${l.completion ? `, ready ${l.completion}` : ''}.` : null,
    l ? 'Tap the listing to take the tour and book a viewing.' : null,
  ].filter(Boolean).join(' ');
  const hashtags = [...new Set([
    area && hash(area), area && `${hash(area)}homes`, l?.rent ? 'nairobirentals' : 'nairobirealestate', l && hash(l.name),
    l?.rent ? 'houseforrent' : l?.offPlan ? 'offplan' : 'homeforsale', 'eresi', ...tags.slice(0, 2).map((t) => (t === 'view' ? 'cityview' : t)),
  ].filter((h): h is string => !!h && h.length >= 2 && h.length <= 40))].slice(0, 8);
  const tips = [
    !l ? 'Link the listing this reel shows, so viewers can open it and enquire from the reel.' : null,
    'Open on the best room or view: the first three seconds decide if people keep watching.',
  ].filter((t): t is string => !!t);
  return { title, caption: caption.slice(0, 600), hashtags, tags, summary: null, tips, ai: false };
}

/**
 * A title, caption and hashtags for a reel about to be posted, written from
 * the linked listing, the poster's draft and stills from the video. Falls
 * back to the plain version when AI is off or fails.
 */
export async function suggestReel(client: Anthropic | null, i: SuggestInput): Promise<Suggestion> {
  const plain = plainSuggestion(i);
  if (!client) return plain;
  const l = i.listing;
  const facts = JSON.stringify({
    poster: i.poster, area: l?.area ?? i.area, draft_title: i.title, draft_caption: i.draft,
    listing: l && { name: l.name, deal: l.rent ? 'to rent' : 'for sale', price: l.price, units: l.units.slice(0, 6), off_plan: l.offPlan, completion: l.completion, features: l.features.slice(0, 20) },
  });
  const vocab = Object.keys(TAGS).join(', ');
  const msg = await client.messages.create({
    model: 'claude-haiku-5-5',
    max_tokens: 1200,
    messages: [{
      role: 'user',
      content: [
        ...i.frames.flatMap((f, n) => [{ type: 'text' as const, text: `Still ${n + 1} from the video:` }, { type: 'image' as const, source: { type: 'base64' as const, media_type: 'image/jpeg' as const, data: f.replace(/^data:image\/jpeg;base64,/, '') } }]),
        { type: 'text' as const, text: `You write short property reels for e-resi, a Kenyan property site. Facts (the only facts you may state): ${facts}

Write:
- "title": up to 60 characters, plain and specific (the home, the place, one standout). No clickbait, no emojis, no ALL CAPS.
- "caption": 1 to 3 short sentences, under 220 characters: what it is, where, the price if given, one or two things the video or listing shows. Keep the poster's own words and facts if they wrote a draft. End with a soft next step (tour, viewing). No emojis, no hashtags in the caption.
- "hashtags": 5 to 8, lower case, letters and digits only, no #: the area, the kind of home, sale or rent, the development name if any, Kenya property tags people search.
- "tags": features clearly visible in the stills, from: ${vocab}.
- "summary": two plain sentences on what the stills show.
- "tips": up to 2 short tips to make this reel do better (filming, opening shot, what to link).
Never invent a price, size, amenity or availability that is not in the facts or clearly visible. Reply with JSON only.` },
      ],
    }],
  });
  const text = msg.content.filter((b): b is Anthropic.TextBlock => b.type === 'text').map((b) => b.text).join('');
  const parsed = Suggested.safeParse(readJson(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)));
  if (!parsed.success) return plain;
  const d = parsed.data;
  return {
    title: d.title.trim() || plain.title, caption: d.caption.trim() || plain.caption,
    hashtags: [...new Set(d.hashtags.map(hash).filter((h) => h.length >= 2))].slice(0, 8),
    tags: [...new Set([...(d.tags ?? []).filter(isTag), ...plain.tags])],
    summary: d.summary?.trim() || null, tips: d.tips?.length ? d.tips : plain.tips, ai: true,
  };
}

function readJson(text: string): unknown {
  try { return JSON.parse(text || '{}'); } catch { return null; }
}
