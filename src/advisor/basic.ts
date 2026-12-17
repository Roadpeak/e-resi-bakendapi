/**
 * The advisor without AI. It reads the question for what people usually ask
 * (an area, a budget, bedrooms, buy or rent, agents, developers, prices) and
 * runs the same searches the AI uses; anything else is matched against the
 * data room's written answers and the guide. When nothing fits, it says so
 * and the question is kept for the team to answer.
 */
import type { PrismaService } from '../prisma/prisma.service.js';
import { money, type AdvisorTools, type Card, type View } from './tools.js';
import { findWorkplace } from './places.js';

export interface Filters {
  deal?: 'buy' | 'rent';
  /** Only homes let straight by their landlord. */
  landlord?: boolean;
  areas?: string[];
  max?: number;
  min?: number;
  bedrooms?: number;
  stage?: 'off_plan' | 'ready';
  kind?: 'apartment' | 'house' | 'commercial' | 'land';
}
export interface BasicReply { text: string; cards: Card[]; matched: string | null; answered: boolean; filters?: Filters; view?: View }
export type Stage = 'journey' | 'area' | 'partner' | 'listing' | null;
export interface AnswerDoc { id: string; question: string; keywords: string[]; answer: string }

const STOP = new Set(('a an the and or of to in on for at by with from is are was be been it its this that these those i me my we our you your can could should would will do does did how what which who why when where there here as if about into than then so any some much many more most very please tell know want need get give find like just also up out kenya kenyan nairobi e resi eresi'
  + ' na ya wa kwa ni la za').split(' '));

/** Everyday words people use, mapped to the words the answers use. */
const SYNONYMS: [RegExp, string][] = [
  [/\b(home|house)\s+loans?\b|\bmkopo\b/g, ' mortgage '],
  [/\bcgt\b/g, ' capital gains '],
  [/\b(lawyer|lawyers|attorney|solicitor)s?\b/g, ' advocate '],
  [/\b(expat|expats|non[- ]citizens?|foreign nationals?)\b/g, ' foreigner '],
  [/\bnyumba\b/g, ' house home '],
  [/\b(kununua|nunua)\b/g, ' buy '],
  [/\b(kukodi|kukodisha|kodi|kupanga)\b/g, ' rent '],
  [/\bbei\b/g, ' price '],
  [/\b(shamba|ardhi|plot|plots)\b/g, ' land '],
  [/\bwakala\b/g, ' agent '],
  [/\btitle deeds?\b/g, ' title '],
  [/\bofficial search\b/g, ' search due diligence '],
];

const norm = (s: string) => {
  let t = ` ${s.toLowerCase().replace(/[’']/g, '')} `;
  for (const [re, to] of SYNONYMS) t = t.replace(re, to);
  return t.replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim();
};
const stem = (w: string) => (w.length > 4 && w.endsWith('ies') ? `${w.slice(0, -3)}y` : w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w);
const tokens = (s: string) => norm(s).split(' ').filter((w) => w.length > 1 && !STOP.has(w)).map(stem);

const NUM: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };

/** Areas people name, on top of the ones with live listings. */
const KNOWN_AREAS = [
  'Westlands', 'Kilimani', 'Kileleshwa', 'Lavington', 'Riverside', 'Upper Hill', 'Parklands', 'Karen', 'Langata', 'Runda', 'Muthaiga', 'Gigiri',
  'Spring Valley', 'Loresho', 'Nyari', 'Kitisuru', 'Ruaka', 'Ruiru', 'Juja', 'Thika', 'Syokimau', 'Mlolongo', 'Athi River', 'Kitengela', 'Ongata Rongai',
  'Rongai', 'Ngong', 'South B', 'South C', 'Embakasi', 'Kasarani', 'Roysambu', 'Garden City', 'Tatu City', 'Kiambu Road', 'Hurlingham', 'Valley Arcade',
  'Brookside', 'Mountain View', 'Nyali', 'Bamburi', 'Shanzu', 'Diani', 'Watamu', 'Kilifi', 'Malindi', 'Mombasa', 'Kisumu', 'Nakuru', 'Eldoret', 'Naivasha',
];

export class BasicAdvisor {
  private areaCache: { at: number; names: string[] } | null = null;
  private listingCache: { at: number; rows: { ref: string; key: string; words: string[] }[] } | null = null;

  /** Live listings by name, so "tell me about Symphony Residence" finds it. */
  private async listings() {
    if (this.listingCache && Date.now() - this.listingCache.at < 10 * 60_000) return this.listingCache.rows;
    const [p, r] = await Promise.all([
      this.prisma.property.findMany({ where: { status: { in: ['ACTIVE', 'OFF_PLAN'] } }, select: { slug: true, name: true } }),
      this.prisma.rentListing.findMany({ where: { status: { in: ['AVAILABLE', 'PARTIALLY_AVAILABLE'] } }, select: { slug: true, name: true } }),
    ]);
    const GENERIC = new Set(['residence', 'residences', 'apartments', 'apartment', 'gardens', 'garden', 'heights', 'towers', 'tower', 'homes', 'home', 'estate', 'court', 'park', 'place', 'suites', 'villas', 'villa', 'the', 'by', 'at', 'phase', 'bedroom', 'bed']);
    const rows = [...p.map((x) => ({ ref: `home:${x.slug}`, name: x.name })), ...r.map((x) => ({ ref: `rental:${x.slug}`, name: x.name }))].map((x) => {
      const key = x.name.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
      return { ref: x.ref, key, words: key.split(' ').filter((w) => w.length > 2 && !GENERIC.has(w)) };
    }).filter((x) => x.key.length >= 4);
    this.listingCache = { at: Date.now(), rows };
    return rows;
  }

  /** The listing a question names, if any: the full name, or all its distinctive words. */
  private async namedListing(text: string) {
    const t = ` ${text.replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ')} `;
    let best: { ref: string; score: number } | null = null;
    for (const l of await this.listings()) {
      const score = t.includes(` ${l.key} `) ? 100 + l.key.length : l.words.length && l.words.every((w) => t.includes(` ${w} `)) ? l.words.join('').length : 0;
      if (score > (best?.score ?? 0)) best = { ref: l.ref, score };
    }
    return best && best.score >= 5 ? best.ref : null;
  }

  constructor(private readonly prisma: PrismaService, private readonly tools: AdvisorTools) {}

  private async areas() {
    if (this.areaCache && Date.now() - this.areaCache.at < 10 * 60_000) return this.areaCache.names;
    const [p, r] = await Promise.all([
      this.prisma.property.findMany({ where: { status: { in: ['ACTIVE', 'OFF_PLAN'] }, neighborhood: { not: null } }, select: { neighborhood: true }, distinct: ['neighborhood'] }),
      this.prisma.rentListing.findMany({ where: { status: { in: ['AVAILABLE', 'PARTIALLY_AVAILABLE'] }, neighborhood: { not: null } }, select: { neighborhood: true }, distinct: ['neighborhood'] }),
    ]);
    const names = new Map<string, string>();
    for (const n of [...KNOWN_AREAS, ...p.map((x) => x.neighborhood!), ...r.map((x) => x.neighborhood!)]) {
      const clean = n.replace(/\b(ward|estate|area)\b/gi, '').trim();
      if (clean.length > 2) names.set(clean.toLowerCase(), clean);
    }
    this.areaCache = { at: Date.now(), names: [...names.values()].sort((a, b) => b.length - a.length) };
    return this.areaCache.names;
  }

  // ─── Reading the question ─────────────────────────────────────────────────

  async read(raw: string) {
    const text = ` ${raw.toLowerCase().replace(/[’']/g, '').replace(/\s+/g, ' ')} `;
    const f: Filters = {};
    let rest = text;

    // Bedrooms first, so "3 bedroom" isn't read as a price.
    const bed = rest.match(/\b(\d|one|two|three|four|five|six)\s*-?\s*(?:bed(?:room)?s?|br|bd|bdr)\b/);
    if (bed) { f.bedrooms = NUM[bed[1]] ?? Number(bed[1]); rest = rest.replace(bed[0], ' '); }
    if (/\b(studio|bedsitter|bed sitter)\b/.test(rest)) f.bedrooms = 0;

    // Money: 15m, 15 million, KES 8.5M, 100k, 100,000, between X and Y.
    const amounts: { v: number; at: number; cue: string }[] = [];
    const re = /(?:(kes|ksh|kshs|sh|shs|usd|\$)\s*)?(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*(million|mil|mn|m|k|thousand|bn|billion|b)?\b/g;
    for (let m = re.exec(rest); m; m = re.exec(rest)) {
      const [, cur, digits, unit] = m;
      let v = Number(digits.replace(/,/g, ''));
      if (!unit && !cur && v >= 1990 && v <= 2100) continue; // a year
      if (unit && /^(m|mn|mil|million)$/.test(unit)) v *= 1_000_000;
      else if (unit && /^(k|thousand)$/.test(unit)) v *= 1_000;
      else if (unit && /^(b|bn|billion)$/.test(unit)) v *= 1_000_000_000;
      if (v < 1_000) continue; // bedrooms, floors, small numbers
      amounts.push({ v, at: m.index, cue: rest.slice(Math.max(0, m.index - 18), m.index) });
    }
    const between = rest.match(/between\s.+?\sand\s/);
    if (amounts.length >= 2 && between) { f.min = Math.min(amounts[0].v, amounts[1].v); f.max = Math.max(amounts[0].v, amounts[1].v); }
    else if (amounts.length) {
      const a = amounts[0];
      if (/(over|above|more than|at least|minimum|min|from)\s*$/.test(a.cue.trim() + ' ') || /(over|above|more than|at least|minimum|from)\s*(kes|ksh|sh)?\s*$/.test(a.cue)) f.min = a.v;
      else if (/(around|about|approx\w*|roughly|close to|near)\s*(kes|ksh|sh)?\s*$/.test(a.cue)) { f.max = Math.round(a.v * 1.15); f.min = Math.round(a.v * 0.7); }
      else f.max = a.v;
    }

    if (/\b(rent|rental|rentals|renting|to let|tenant|per month|a month|monthly|pm|kukodi\w*|kodi|kupanga)\b/.test(text)) f.deal = 'rent';
    else if (/\b(buy|buying|purchase|for sale|sale|own|invest\w*|off ?-?plan|mortgage|kununua|nunua)\b/.test(text)) f.deal = 'buy';
    // A big amount means buying; a small one means monthly rent.
    if (!f.deal && (f.max ?? f.min)) f.deal = (f.max ?? f.min)! >= 2_000_000 ? 'buy' : 'rent';

    if (/\b(landlords?|owners? directly|direct(ly)? from (the )?owners?|from the owner|no agents?|without (an )?agents?|no commission|mwenye nyumba)\b/.test(text)) { f.landlord = true; f.deal = 'rent'; }
    if (/\boff ?-?plan\b|under construction/.test(text)) f.stage = 'off_plan';
    else if (/\b(ready|completed|move in)\b/.test(text)) f.stage = 'ready';
    if (/\b(house|houses|villa|villas|townhouse|townhouses|maisonette|maisonettes|bungalow)\b/.test(text)) f.kind = 'house';
    else if (/\b(apartment|apartments|flat|flats|penthouse)\b/.test(text)) f.kind = 'apartment';
    else if (/\b(land|plot|plots|acre|acres|shamba)\b/.test(text)) f.kind = 'land';
    else if (/\b(office|offices|shop|shops|commercial|warehouse)\b/.test(text)) f.kind = 'commercial';

    const found: string[] = [];
    let scan = text;
    for (const a of await this.areas()) {
      const k = ` ${a.toLowerCase()} `;
      if (scan.includes(k) || scan.includes(` ${a.toLowerCase()}`)) { found.push(a); scan = scan.replace(a.toLowerCase(), ' '); }
      if (found.length >= 4) break;
    }
    if (found.length) f.areas = found;

    // Where they work or study, for the smart journey.
    const workAt = text.match(/\b(?:work(?:ing)?|job|office|employed|stud(?:y|ying)|campus|posted|based|starting)\b[a-z ]{0,20}?\b(?:in|at|near|around|on)\s+(?:the\s+)?([a-z][a-z .'-]{1,30}?)(?=[,.?!;]|\s(?:and|but|with|for|so|i|where|under|on|from|budget|a|my|which|what|can|should)\b|\s*$)/);
    const work = workAt ? findWorkplace(workAt[1]) : null;
    const priorities = ([
      [/\b(safe|safety|secure|security|crime)\b/, 'security'], [/\b(quiet|green|calm|peaceful|nature|trees|clean air|noise)\b/, 'environment'],
      [/\b(school|schools|kids|children)\b/, 'schools'], [/\b(nightlife|restaurants|social|fun|vibe|vibrant|lively|bars)\b/, 'lifestyle'],
      [/\b(roads?|lighting|street ?lights?|access|tarmac)\b/, 'roads'], [/\b(amenities|shops|shopping|malls?|hospitals?|gym)\b/, 'amenities'],
      [/\b(community|neighbou?rs|friendly)\b/, 'community'], [/\b(quality|finish|finishes|modern|well built|new build)\b/, 'quality'],
      [/\b(commute|close to (my )?(work|office)|near (my )?(work|office)|traffic)\b/, 'commute'],
    ] as [RegExp, string][]).filter(([re]) => re.test(text)).map(([, k]) => k);
    const household = /\b(family|kids|children|my son|my daughter)\b/.test(text) ? 'family' : /\b(wife|husband|partner|couple|spouse|fiance)\b/.test(text) ? 'couple' : /\b(alone|single|by myself|just me)\b/.test(text) ? 'single' : undefined;
    const journeyCue = /\b(where (should|can|do|would) (i|we) (live|stay|rent|buy|move|settle)|best (area|areas|place|places|neighbou?rhoods?|location|estate)s? (to|for)|which (area|areas|neighbou?rhood|part of|estate)|recommend (an? )?(area|neighbou?rhood|place|estate)|where to (live|stay|settle)|reloca\w*|moving to|move to|good area|ideal area|suits? me|fit for me|nikae wapi|niishi wapi)\b/.test(text);
    const homeWords = /\b(apartment|apartments|flat|flats|house|houses|home|homes|villa|villas|townhouse|maisonette|bedroom|bedrooms|bed|studio|bedsitter|penthouse|property|properties|unit|units|plot|land|office|shop|rental|rentals|listing|listings|nyumba|chumba|vyumba)\b/.test(text);
    const searchVerb = /\b(find|show|looking|look for|search|need|want|available|recommend|list|options|which|any|got|have|nataka|natafuta|tafuta|nipe|onyesha|kuna)\b/.test(text);
    const asking = /^\s*(how|what|why|is|are|can|should|do|does|when|explain|tell me about|whats)\b/.test(text);
    const areaQ = !!f.areas && f.areas.length === 1 && !(f.max ?? f.min) && f.bedrooms === undefined && !searchVerb
      && /\b(what is|whats|how is|hows|tell me about|is|describe|about)\b.*\b(like|safe|secure|good|nice|okay|ok|area|neighbou?rhood|live|living)\b|\b(living in|life in|lifestyle in)\b/.test(text);
    const partnerQ = /\b(agent|agents|agency|developer|developers|builder|wakala)\b/.test(text)
      && /\b(best|right|good|trusted|trustworthy|reliable|recommend\w*|who should|help me|honest|experienced|top)\b/.test(text);
    return {
      text, f, homeWords, searchVerb, asking, work, priorities, household, areaQ, partnerQ,
      journey: journeyCue || (!!work && (/\b(live|stay|rent|buy|move|house|home|apartment|place)\b/.test(text) || !!(f.max ?? f.min))),
      agents: !f.landlord && /\b(agent|agents|agency|agencies|broker|brokers|realtor|realtors|wakala)\b/.test(text),
      developers: /\b(developer|developers|builder|builders|construction compan\w*)\b/.test(text),
      prices: /\b(price|prices|cost|costs|how much|average|expensive|cheap|affordable|going rate|bei)\b/.test(text),
      greeting: /^\s*(hi|hello|hey|hallo|habari|mambo|niaje|sasa|good (morning|afternoon|evening)|jambo)\b[\s!.?]*$/.test(text),
      thanks: /^\s*(thanks|thank you|asante|cheers|ok|okay|great|nice|cool)\b[\s!.?]*$/.test(text),
    };
  }

  // ─── Matching written answers ─────────────────────────────────────────────

  /** Best written answer and best guide section, with how well each fits. */
  match(question: string, answers: AnswerDoc[], guide: string) {
    const q = tokens(question);
    const qn = ` ${norm(question)} `;
    if (!q.length) return null;
    const sections = guide.split(/\n(?=## )/).slice(1).map((s) => {
      const [head, ...lines] = s.split('\n');
      const items = lines.join('\n').split(/\n(?=- |\d+\. )|\n{2,}/).map((x) => x.trim()).filter((x) => x.length > 20);
      return { title: head.replace(/^##\s*\d*\.?\s*/, '').trim(), items };
    });
    // How rare each word is across everything, so "the" counts less than "stamp".
    const docs = [
      ...answers.map((a) => new Set(tokens(`${a.question} ${a.keywords.join(' ')} ${a.answer}`))),
      ...sections.flatMap((s) => s.items.map((i) => new Set(tokens(`${s.title} ${i}`)))),
    ];
    const idf = (t: string) => Math.log(1 + docs.length / (1 + docs.filter((d) => d.has(t)).length));

    let best: { a: AnswerDoc; score: number } | null = null;
    for (const a of answers) {
      const qt = new Set(tokens(a.question)); const kt = new Set(tokens(a.keywords.join(' '))); const at = new Set(tokens(a.answer));
      let score = 0;
      for (const t of new Set(q)) score += idf(t) * ((qt.has(t) ? 2 : 0) + (kt.has(t) ? 2 : 0) + (at.has(t) ? 0.4 : 0));
      for (const k of a.keywords) { const kn = norm(k); if (kn.length > 3 && qn.includes(` ${kn} `)) score += kn.includes(' ') ? 5 : 3; }
      if (!best || score > best.score) best = { a, score };
    }
    let bestSection: { title: string; items: string[]; score: number } | null = null;
    for (const s of sections) {
      const scored = s.items.map((i) => {
        const it = new Set(tokens(i)); const ht = new Set(tokens(s.title));
        let sc = 0; for (const t of new Set(q)) sc += idf(t) * ((it.has(t) ? 1 : 0) + (ht.has(t) ? 1 : 0));
        return { i, sc };
      }).filter((x) => x.sc > 0).sort((a, b) => b.sc - a.sc);
      const top = scored.slice(0, 3);
      const score = top.reduce((n, x) => n + x.sc, 0) / Math.max(1, Math.sqrt(top.length));
      if (top.length && (!bestSection || score > bestSection.score)) bestSection = { title: s.title, items: s.items.filter((i) => top.some((t) => t.i === i)), score };
    }
    return { answer: best, section: bestSection, size: q.length };
  }

  // ─── Answering ────────────────────────────────────────────────────────────

  /** A typed search turned into filters, for the reels feed. */
  async parse(text: string) {
    const r = await this.read(text);
    return { deal: r.f.deal ?? null, areas: r.f.areas ?? [], min: r.f.min ?? null, max: r.f.max ?? null, bedrooms: r.f.bedrooms ?? null, kind: r.f.kind ?? null };
  }

  /** Which thinking animation suits a question, before it is answered. */
  async stage(question: string): Promise<Stage> {
    const r = await this.read(question);
    return r.journey ? 'journey' : r.areaQ ? 'area' : r.partnerQ ? 'partner' : !r.partnerQ && (await this.namedListing(r.text)) ? 'listing' : null;
  }

  async reply(question: string, ctx: { answers: AnswerDoc[]; guide: string; previous?: Filters; about?: string; compare?: string[] }): Promise<BasicReply> {
    if (ctx.compare && ctx.compare.length >= 2) return this.compare(ctx.compare);
    const r = await this.read(question);
    if (r.greeting) return { text: GREETING, cards: [], matched: 'greeting', answered: true };
    if (r.thanks) return { text: 'You’re welcome! 😊 Ask me anything else about homes or property in Kenya.', cards: [], matched: 'thanks', answered: true };
    if (r.journey) return this.journey(r.f, r.work?.name, r.priorities, r.household);
    const named = !r.partnerQ ? await this.namedListing(r.text) : null;
    if (named) {
      const d = await this.tools.run('listing_details', { ref: named });
      if (!d.error) return this.describe(d.content, d.cards, d.view);
    }
    if (r.areaQ) return this.profile(r.f.areas![0]);
    if (r.partnerQ) return this.partner(r.f);

    const m = this.match(question, ctx.answers, ctx.guide);
    const answerScore = m?.answer?.score ?? 0;
    const strongAnswer = answerScore >= 7;
    const f = r.f;
    const strength = [!!f.areas, !!(f.max ?? f.min), f.bedrooms !== undefined, r.homeWords, r.searchVerb, !!f.kind].filter(Boolean).length;

    // About a listing they're looking at.
    if (ctx.about && /\b(this|it|here|the listing|this one|this home|this house|this apartment)\b/.test(r.text) && !strongAnswer) {
      const d = await this.tools.run('listing_details', { ref: ctx.about });
      if (!d.error) return this.describe(d.content, d.cards, d.view);
    }

    if (r.agents && !(r.asking && strongAnswer && !f.areas)) return this.agents(f, r.text);
    if (r.developers && !(r.asking && strongAnswer && !f.areas) && (f.areas || r.searchVerb || /\b(best|good|top|trusted|reliable|who)\b/.test(r.text))) return this.developers(f, r.text);
    // "Prices in Westlands": an area with no budget, and not a question about costs or taxes.
    if (r.prices && f.areas && !(f.max ?? f.min) && !r.searchVerb && f.bedrooms === undefined && !/\b(stamp|tax|legal|fee|fees|duty|mortgage)\b/.test(r.text)) return this.prices(f);

    // A follow-up like "what about rentals?" or "in Kilimani?" keeps the last search.
    const shortFollow = /^\s*(what about|how about|and|any|also|in|show|only|cheaper|bigger|smaller|more|same)\b/.test(r.text);
    const followUp = !!ctx.previous && strength >= 1 && question.trim().split(/\s+/).length <= 8 && (shortFollow || !strongAnswer);
    if (followUp) {
      const p = ctx.previous!;
      const switched = f.deal && p.deal && f.deal !== p.deal;
      Object.assign(f, { ...(switched ? { areas: p.areas, bedrooms: p.bedrooms } : p), ...Object.fromEntries(Object.entries(f).filter(([, v]) => v !== undefined)) });
    }
    if (followUp || (strength >= 2 && !(r.asking && strongAnswer && strength < 3))) return this.search(f);

    if (m && strongAnswer) return { text: m.answer!.a.answer, cards: [], matched: `answer:${m.answer!.a.id}`, answered: true };
    if (m?.section && m.section.score >= 5) {
      return {
        text: `Here’s what our guide says about **${m.section.title.toLowerCase()}**:\n\n${m.section.items.join('\n\n')}`,
        cards: [], matched: `guide:${m.section.title}`, answered: true,
      };
    }
    if (m && answerScore >= 4) return { text: m.answer!.a.answer, cards: [], matched: `answer:${m.answer!.a.id}`, answered: true };
    if (strength >= 1 && (r.homeWords || f.areas)) return this.search(f);
    return { text: NOT_SURE, cards: [], matched: null, answered: false };
  }

  private async journey(f: Filters, work: string | undefined, priorities: string[], household?: string): Promise<BasicReply> {
    const res = await this.tools.run('match_neighbourhoods', {
      work_place: work, deal: f.deal, max_budget: f.max, min_budget: f.min, bedrooms: f.bedrooms || undefined, priorities, household,
    });
    const v = res.view;
    if (res.error || !v || v.kind !== 'journey' || !v.areas.length) return { text: NOT_SURE, cards: [], matched: null, answered: false };
    const lines = v.areas.map((a, i) => `${i + 1}. **${a.name}**, ${a.fit}% fit${a.why.length ? `: ${a.why.join(', ').replace(/^./, (c) => c.toLowerCase())}` : ''}.${a.refs.length ? ` ${a.refs.map((x) => `[[${x}]]`).join(' ')}` : ''}`);
    const partner = v.partner ? `\n\nTo help you in **${v.partner.area ?? v.areas[0].name}**: **${v.partner.title}** [[${v.partner.ref}]], ${v.partner.reasons.slice(0, 3).join(', ').replace(/^./, (c) => c.toLowerCase())}.` : '';
    const missing = [!work && 'where you’ll work', !f.deal && 'whether you’ll buy or rent', !f.max && 'your budget'].filter(Boolean) as string[];
    const ask = missing.length ? `\n\nTell me ${missing.join(', ').replace(/, ([^,]*)$/, ' and $1')} and I’ll sharpen this.` : '';
    return {
      text: `Here are your best fits${v.brief.work ? ` for working in ${v.brief.work}` : ''} 🏡✨\n\n${lines.join('\n')}${partner}\n\nScores are e-resi’s general guide to each area and commutes are rough rush-hour estimates. Visit at rush hour and at night before you decide.${ask}`,
      cards: res.cards, matched: 'journey', answered: true, view: v, filters: { ...f, areas: [v.areas[0].name] },
    };
  }

  private async compare(refs: string[]): Promise<BasicReply> {
    const res = await this.tools.run('compare_listings', { refs: refs.slice(0, 4) });
    const v = res.view;
    if (res.error || !v || v.kind !== 'compare') return { text: 'I couldn’t compare those: fewer than two of them are still live on e-resi.', cards: res.cards, matched: 'compare', answered: true };
    const num = (p: string | null) => { const m = p?.match(/([\d.]+)\s*([MK])?/); return m ? Number(m[1]) * (m[2] === 'M' ? 1e6 : m[2] === 'K' ? 1e3 : 1) : Infinity; };
    const cheapest = [...v.items].sort((a, b) => num(a.price) - num(b.price))[0];
    const safest = [...v.items].filter((i) => i.scores.security !== undefined).sort((a, b) => (b.scores.security ?? 0) - (a.scores.security ?? 0))[0];
    const tours = [...v.items].sort((a, b) => b.tours.length - a.tours.length)[0];
    const lines = [
      cheapest?.price ? `- **${cheapest.name}** starts lowest, at ${cheapest.price}.` : null,
      safest && safest !== cheapest ? `- **${safest.name}** is in the area that scores best for security${safest.area ? ` (${safest.area.split(',')[0]})` : ''}.` : null,
      tours?.tours.length ? `- **${tours.name}** has the most tours (${tours.tours.join(', ')}), so you can see more before visiting.` : null,
    ].filter(Boolean);
    return {
      text: `Here they are side by side 👇\n\n${lines.join('\n')}\n\nOpen any of them to take the tour or book a viewing.`,
      cards: res.cards, matched: 'compare', answered: true, view: v,
    };
  }

  private async profile(area: string): Promise<BasicReply> {
    const res = await this.tools.run('neighbourhood_profile', { area });
    const v = res.view;
    if (!v || v.kind !== 'area') return this.prices({ areas: [area] });
    const live = [v.live.sale ? `${v.live.sale} for sale${v.live.saleFrom ? ` from ${v.live.saleFrom}` : ''}` : null, v.live.rent ? `${v.live.rent} to rent${v.live.rentFrom ? ` from ${v.live.rentFrom} a month` : ''}` : null].filter(Boolean);
    return {
      text: `📍 **${v.name}**: ${v.summary}\n\n- **Best for:** ${v.bestFor}\n- **Watch out for:** ${v.watch}\n- **Weather:** ${v.climate}${live.length ? `\n- **On e-resi now:** ${live.join(', ')}` : ''}\n\nAsk “show me homes in ${v.name}” to see them, or tell me where you work and I’ll compare it with other areas.`,
      cards: [], matched: 'area', answered: true, view: v, filters: { areas: [v.name] },
    };
  }

  private async partner(f: Filters): Promise<BasicReply> {
    const res = await this.tools.run('recommend_partner', { area: f.areas?.[0], deal: f.deal, kind: f.kind, max_budget: f.max });
    const d = JSON.parse(res.content) as { agents: { ref: string; name: string; why: string[] }[]; developers: { ref: string; name: string; why: string[] }[] };
    if (!d.agents.length && !d.developers.length) return { text: 'There are no verified agents or developers listed for that yet. Browse /agents and /developers, or ask our team in the help chat.', cards: [], matched: 'partner', answered: true };
    const row = (x: { ref: string; name: string; why: string[] }) => `- **${x.name}** [[${x.ref}]]: ${x.why.join(', ').replace(/^./, (c) => c.toLowerCase())}`;
    const where = f.areas?.[0] ? ` in ${f.areas[0]}` : '';
    return {
      text: [
        d.agents.length ? `🤝 **Agents**${where}, ranked by trust, experience and fit:\n\n${d.agents.map(row).join('\n')}` : null,
        d.developers.length ? `**Developers**${where}:\n\n${d.developers.map(row).join('\n')}` : null,
        'Meet them, ask for references and see their past work before you commit.',
      ].filter(Boolean).join('\n\n'),
      cards: res.cards, matched: 'partner', answered: true, filters: f,
    };
  }

  private describe(content: string, cards: Card[], view?: View): BasicReply {
    const d = JSON.parse(content) as { name: string; tagline?: string; area?: string; price?: string; rent_per_month?: string; stage?: string; completion?: string; units?: { name?: string; label?: string; price?: string; rent?: string }[]; features?: string[]; description?: string };
    const price = d.price ?? d.rent_per_month;
    const media = view?.kind === 'listing' ? [view.images.length && `${view.images.length} photo${view.images.length === 1 ? '' : 's'}`, view.reels.length && `${view.reels.length} reel${view.reels.length === 1 ? '' : 's'}`].filter(Boolean).join(' and ') : '';
    const lines = [
      `Here’s **${d.name}** 🏡${d.area ? ` in ${d.area}` : ''}${price ? `, ${price}` : ''}.${d.tagline ? ` ${d.tagline.trim().replace(/([^.!?])$/, '$1.')}` : ''}`,
      d.stage && d.stage !== 'not stated (check the listing description)' ? `🏗️ Stage: ${d.stage}${d.completion ? `, completion ${d.completion}` : ''}.` : null,
      d.units?.length ? `Units:\n${d.units.slice(0, 6).map((u) => `- ${u.name ?? u.label}${(u.price ?? u.rent) ? `: ${u.price ?? u.rent}` : ''}`).join('\n')}` : null,
      d.features?.length ? `✨ Features include ${d.features.slice(0, 6).join(', ')}.` : null,
      media ? `Have a look at the ${media} below 👇 Tap any to preview.` : null,
      'Take the tour, send an enquiry or book a viewing from the listing page.',
    ].filter(Boolean);
    return { text: lines.join('\n\n'), cards, matched: 'listing', answered: true, view };
  }

  private async search(f: Filters): Promise<BasicReply> {
    const rent = f.deal === 'rent';
    const tool = rent ? 'search_rentals' : 'search_homes_for_sale';
    const base = rent
      ? { areas: f.areas, min_bedrooms: f.bedrooms || undefined, landlord_only: f.landlord || undefined, limit: 4 }
      : { areas: f.areas, min_bedrooms: f.bedrooms || undefined, stage: f.stage, kind: f.kind, limit: 4 };
    const money = rent ? { min_rent: f.min, max_rent: f.max } : { min_price: f.min, max_price: f.max };
    const tries: [Record<string, unknown>, string | null][] = [
      [{ ...base, ...money }, null],
      ...(f.max || f.min ? [[{ ...base }, 'budget'] as [Record<string, unknown>, string]] : []),
      ...(f.areas ? [[{ ...base, areas: undefined, ...money }, 'area'] as [Record<string, unknown>, string]] : []),
      ...(f.bedrooms ? [[{ ...base, min_bedrooms: undefined, ...money }, 'bedrooms'] as [Record<string, unknown>, string]] : []),
      ...(!rent && (f.stage || f.kind) ? [[{ ...base, stage: undefined, kind: undefined, ...money }, 'kind'] as [Record<string, unknown>, string]] : []),
      ...(f.areas ? [[{ areas: f.areas, limit: 4 }, 'loose'] as [Record<string, unknown>, string]] : []),
    ];
    for (const [input, relaxed] of tries) {
      const res = await this.tools.run(tool, input);
      if (res.error) continue;
      const data = JSON.parse(res.content) as { total_matching: number; homes?: Row[]; rentals?: Row[] };
      const rows = (rent ? data.rentals : data.homes) ?? [];
      if (!rows.length) continue;
      const what = describeAsk(f, rent);
      const others = relaxed === 'budget' ? 'at other prices' : relaxed === 'area' ? 'in other areas' : relaxed === 'bedrooms' ? 'with other layouts' : relaxed === 'kind' ? 'of other kinds' : 'nearby';
      const intro = relaxed
        ? `I couldn’t find ${what} on e-resi right now. Here’s the closest, ${others}:`
        : `${what.charAt(0).toUpperCase()}${what.slice(1)} on e-resi${data.total_matching > rows.length ? `, ${data.total_matching} in total` : ''} 🏠`;
      const list = rows.map((h) => `- **${h.name}** [[${h.ref}]]${[h.area, rent ? h.rent_per_month && `${h.rent_per_month} a month` : h.price, !rent && h.stage === 'off-plan' ? 'off-plan' : null].filter(Boolean).map((x) => ` · ${x}`).join('')}`).join('\n');
      const more = data.total_matching > rows.length ? `\n\nSee them all at ${rent ? '/rent' : '/properties'}.` : '';
      return {
        text: `${intro}\n\n${list}\n\nTap one to see photos, take the tour or book a viewing.${more}`,
        cards: res.cards, matched: `search:${rent ? 'rent' : 'buy'}`, answered: true, filters: f,
      };
    }
    return {
      text: `I couldn’t find ${describeAsk(f, rent)} on e-resi yet 😕 New homes are added often. Try another area or a wider budget, or browse ${rent ? '/rent' : '/properties'}.`,
      cards: [], matched: `search:${rent ? 'rent' : 'buy'}`, answered: true, filters: f,
    };
  }

  private async agents(f: Filters, text: string): Promise<BasicReply> {
    const focus = f.deal === 'rent' ? (f.kind === 'house' ? 'renting_houses' : 'renting_apartments')
      : f.kind === 'land' ? 'land' : f.kind === 'commercial' ? 'commercial' : f.deal === 'buy' ? (f.kind === 'house' ? 'buying_houses' : 'buying_apartments') : undefined;
    const area = f.areas?.[0];
    let res = await this.tools.run('search_agents', { area, focus, limit: 4 });
    let rows = (JSON.parse(res.error ? '{"agents":[]}' : res.content) as { agents: AgentRow[] }).agents;
    let wider = false;
    if (!rows.length && (area || focus)) {
      res = await this.tools.run('search_agents', { limit: 4 }); wider = true;
      rows = (JSON.parse(res.error ? '{"agents":[]}' : res.content) as { agents: AgentRow[] }).agents;
    }
    if (!rows.length) return { text: 'There are no verified agents listed on e-resi yet for that. Browse /agents, or ask our team in the help chat.', cards: [], matched: 'agents', answered: true };
    const list = rows.map((a) => `- **${a.name}** [[${a.ref}]]${[a.areas.slice(0, 3).join(', ') || null, a.years_experience ? `${a.years_experience} yrs experience` : null, a.live_listings ? `${a.live_listings} live listings` : null, a.rating !== 'no reviews yet' ? a.rating : null].filter(Boolean).map((x) => ` · ${x}`).join('')}`).join('\n');
    const intro = wider ? `I couldn’t find a verified agent${area ? ` serving ${area}` : ''} for that yet. These verified agents are on e-resi:` : `Verified agents${area ? ` serving ${area}` : ''} on e-resi, most active first:`;
    void text;
    return { text: `${intro}\n\n${list}\n\nOpen a profile to see their listings, send an enquiry or chat.`, cards: res.cards, matched: 'agents', answered: true, filters: f };
  }

  private async developers(f: Filters, text: string): Promise<BasicReply> {
    const name = text.match(/\b(?:developer|builder)s?\s+(?:called|named)\s+([a-z0-9 &.-]{3,40})/)?.[1]?.trim();
    const res = await this.tools.run('search_developers', { area: f.areas?.[0], name, limit: 4 });
    const rows = (JSON.parse(res.error ? '{"developers":[]}' : res.content) as { developers: DevRow[] }).developers;
    if (!rows.length) return { text: 'I couldn’t find a developer for that on e-resi yet. Browse /developers to see them all.', cards: [], matched: 'developers', answered: true };
    const list = rows.map((d) => `- **${d.name}** [[${d.ref}]]${d.verified_by_eresi ? ' · verified by e-resi' : ''}${d.founded ? ` · since ${d.founded}` : ''} · ${d.live_developments.length} live development${d.live_developments.length === 1 ? '' : 's'}${d.live_developments.length ? ` (${d.live_developments.slice(0, 2).map((p) => p.name).join(', ')})` : ''}`).join('\n');
    return {
      text: `Developers${f.areas?.[0] ? ` building in ${f.areas[0]}` : ''} on e-resi:\n\n${list}\n\nBefore buying off-plan, visit the developer’s finished projects and have your advocate check approvals.`,
      cards: res.cards, matched: 'developers', answered: true, filters: f,
    };
  }

  private async prices(f: Filters): Promise<BasicReply> {
    const area = f.areas![0];
    const res = await this.tools.run('area_snapshot', { area });
    const d = JSON.parse(res.content) as { for_sale: { developments: number; off_plan: number; starting_prices_kes: { lowest: string; typical: string } | null }; to_rent: { listings: number; monthly_rent_from_kes: { lowest: string; typical: string } | null } };
    const parts = [
      d.for_sale.developments ? `**${d.for_sale.developments}** development${d.for_sale.developments === 1 ? '' : 's'} for sale${d.for_sale.starting_prices_kes ? `, starting from about ${d.for_sale.starting_prices_kes.lowest} (typically ${d.for_sale.starting_prices_kes.typical})` : ''}${d.for_sale.off_plan ? `; ${d.for_sale.off_plan} off-plan` : ''}` : null,
      d.to_rent.listings ? `**${d.to_rent.listings}** rental${d.to_rent.listings === 1 ? '' : 's'}${d.to_rent.monthly_rent_from_kes ? `, from about ${d.to_rent.monthly_rent_from_kes.lowest} a month (typically ${d.to_rent.monthly_rent_from_kes.typical})` : ''}` : null,
    ].filter(Boolean);
    const sample = await this.search({ ...f, deal: f.deal ?? (d.for_sale.developments ? 'buy' : 'rent') });
    const head = parts.length
      ? `On e-resi right now in **${area}**:\n\n${parts.map((p) => `- ${p}`).join('\n')}\n\nThese are e-resi’s live listings, not the whole market.`
      : `There’s nothing live on e-resi in ${area} yet.`;
    return { text: parts.length && sample.cards.length ? `${head}\n\n${sample.text}` : head, cards: sample.cards, matched: 'prices', answered: true, filters: sample.filters };
  }
}

interface Row { ref: string; name: string; area?: string | null; price?: string | null; rent_per_month?: string | null; stage?: string }
interface AgentRow { ref: string; name: string; areas: string[]; years_experience: number | null; rating: string; live_listings: number }
interface DevRow { ref: string; name: string; verified_by_eresi: boolean; founded: number | null; live_developments: { name: string }[] }

function describeAsk(f: Filters, rent: boolean) {
  const kind = rent ? (f.bedrooms ? 'homes' : 'rentals') : f.kind === 'house' ? 'houses' : f.kind === 'land' ? 'land' : f.kind === 'commercial' ? 'commercial spaces' : f.kind === 'apartment' ? 'apartments' : rent ? 'rentals' : 'homes';
  return [
    f.bedrooms ? `${f.bedrooms}-bedroom ${kind}` : f.bedrooms === 0 ? `studio ${kind}` : kind,
    rent ? (f.bedrooms ? 'to rent' : '') : f.stage === 'off_plan' ? 'off-plan' : 'for sale',
    f.landlord ? 'straight from landlords' : '',
    f.areas?.length ? `in ${f.areas.join(' or ')}` : '',
    f.min && f.max ? `between ${money(f.min)} and ${money(f.max)}${rent ? ' a month' : ''}` : f.max ? `up to ${money(f.max)}${rent ? ' a month' : ''}` : f.min ? `from ${money(f.min)}${rent ? ' a month' : ''}` : '',
  ].filter(Boolean).join(' ');
}

const GREETING = `Hi! 👋 I’m the e-resi Property Advisor. I can:

- **Find homes** to buy or rent: tell me the area, budget and bedrooms.
- **Find agents and developers** in an area.
- **Choose where to live:** tell me where you work, your budget and what matters to you, and I’ll score the neighbourhoods and find homes and the right agent.
- **Explain** buying, renting, mortgages, taxes, tours, and the checks to do before you pay.
- **Help agents and developers** sell faster and get found.

What are you looking for?`;

const NOT_SURE = `Hmm, I’m not sure about that one yet 🤔 I can help with:

- **Finding homes**, e.g. “2-bedroom in Kilimani under KES 15M” or “rentals in Westlands under 100K”.
- **Where to live**, e.g. “I work in Upper Hill, where should I rent for 80K?”
- **Agents and developers**, e.g. “best agent in Lavington”.
- **Buying, renting and mortgages**, e.g. “how much is stamp duty?” or “can foreigners buy property?”.

For anything else, our team can help through the help chat.`;
