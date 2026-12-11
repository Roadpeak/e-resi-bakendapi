import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Anthropic from '@anthropic-ai/sdk';
import { createHash } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service.js';

/** The languages the site can be read in, by the name Claude is asked for. */
export const LANGUAGES: Record<string, string> = {
  zh: 'Simplified Chinese', de: 'German', fr: 'French', es: 'Spanish', pt: 'Portuguese',
  ar: 'Arabic', ru: 'Russian', ja: 'Japanese', sw: 'Swahili',
};

const MODEL = 'claude-opus-5-5';
/** Per call to Claude: enough to fill a page, small enough to answer quickly. */
const CHUNK_STRINGS = 80;
const CHUNK_CHARS = 12_000;
/** New text one address may have translated per day, and the whole site per day. */
const PER_VISITOR_DAY = 60_000;
const SITE_DAY = 4_000_000;

const SYSTEM = (language: string) => `You translate the website of e-resi, a Kenyan property platform (homes for sale and rent, off-plan developments, agents, developers, 3D tours), from English into ${language}.

You receive a JSON array of strings: menu items, buttons, labels, headings, sentences and property descriptions. Reply with only a JSON object {"t": [...]} holding the translations, the same number of strings in the same order.

Rules:
- Natural, concise ${language} as a good property website would use. Keep the tone and punctuation style.
- Do not translate: the brand e-resi; names of people, companies, developments and buildings (e.g. Spectre Residences, Amani Heights); Kenyan place names (Kilimani, Westlands, Karen, Nairobi); currency codes and amounts (KES 9.7M); units (sqm, m²); URLs, emails and phone numbers; placeholders in braces such as {count}.
- A string that is only a name, number, code or already in ${language} comes back unchanged.
- Never add notes, explanations or extra strings.`;

const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const day = () => new Date().toISOString().slice(0, 10);

@Injectable()
export class TranslateService {
  private readonly logger = new Logger(TranslateService.name);
  private readonly client: Anthropic | null;
  /** The same text asked for twice at once is translated once. */
  private readonly inflight = new Map<string, Promise<string | null>>();
  private spent = { day: '', site: 0, byVisitor: new Map<string, number>() };
  /** The last thing that went wrong, for the status check. */
  lastError: { at: string; message: string } | null = null;

  constructor(private readonly prisma: PrismaService, config: ConfigService) {
    const key = config.get<string>('ANTHROPIC_API_KEY');
    this.client = key ? new Anthropic({ apiKey: key }) : null;
  }

  status() { return { ready: !!this.client, lastError: this.lastError }; }

  /** Each text in the language, in order. Anything not translated comes back as it was. */
  async translate(lang: string, texts: string[], visitor: string): Promise<string[]> {
    const unique = [...new Set(texts)];
    const hashes = new Map(unique.map((s) => [s, sha(s)]));
    const rows = await this.prisma.translation.findMany({ where: { lang, hash: { in: [...hashes.values()] } }, select: { hash: true, text: true } });
    const known = new Map(rows.map((r) => [r.hash, r.text]));
    const done = new Map<string, string>();
    const missing: string[] = [];
    for (const s of unique) {
      const t = known.get(hashes.get(s)!);
      if (t !== undefined) done.set(s, t); else missing.push(s);
    }

    if (missing.length && this.client) {
      const allowed = this.allow(visitor, missing);
      const fresh: string[] = [];
      const waits: Promise<void>[] = [];
      for (const s of allowed) {
        const key = `${lang}:${hashes.get(s)}`;
        const running = this.inflight.get(key);
        if (running) waits.push(running.then((t) => { if (t !== null) done.set(s, t); }));
        else fresh.push(s);
      }
      // Chunks run a few at a time.
      const chunks: string[][] = [];
      let cur: string[] = []; let size = 0;
      for (const s of fresh) {
        if (cur.length && (cur.length >= CHUNK_STRINGS || size + s.length > CHUNK_CHARS)) { chunks.push(cur); cur = []; size = 0; }
        cur.push(s); size += s.length;
      }
      if (cur.length) chunks.push(cur);
      for (const chunk of chunks) {
        const job = this.translateChunk(lang, chunk);
        chunk.forEach((s, i) => {
          const p = job.then((out) => out?.[i] ?? null);
          const key = `${lang}:${hashes.get(s)}`;
          this.inflight.set(key, p);
          waits.push(p.then((t) => { if (t !== null) done.set(s, t); }).finally(() => this.inflight.delete(key)));
        });
      }
      await Promise.all(waits);
      const saved = fresh.filter((s) => done.has(s)).map((s) => ({ lang, hash: hashes.get(s)!, source: s, text: done.get(s)! }));
      if (saved.length) await this.prisma.translation.createMany({ data: saved, skipDuplicates: true }).catch((e) => this.logger.warn(`Could not store translations: ${e}`));
    }
    return texts.map((s) => done.get(s) ?? s);
  }

  /** The texts this visitor may still have translated today; the rest stay in English. */
  private allow(visitor: string, texts: string[]): string[] {
    if (this.spent.day !== day()) this.spent = { day: day(), site: 0, byVisitor: new Map() };
    let mine = this.spent.byVisitor.get(visitor) ?? 0;
    const out: string[] = [];
    for (const s of texts) {
      if (mine + s.length > PER_VISITOR_DAY || this.spent.site + s.length > SITE_DAY) break;
      mine += s.length; this.spent.site += s.length; out.push(s);
    }
    this.spent.byVisitor.set(visitor, mine);
    return out;
  }

  private async translateChunk(lang: string, chunk: string[]): Promise<string[] | null> {
    try {
      // Streamed: the SDK will not wait on a long answer otherwise.
      const res = await this.client!.messages.stream({
        model: MODEL,
        max_tokens: 32000,
        system: SYSTEM(LANGUAGES[lang]),
        messages: [{ role: 'user', content: JSON.stringify(chunk) }],
      }).finalMessage();
      const text = res.content.map((b) => (b.type === 'text' ? b.text : '')).join('');
      const json = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)) as { t?: unknown };
      const t = json.t;
      if (!Array.isArray(t) || t.length !== chunk.length || t.some((x) => typeof x !== 'string')) {
        this.lastError = { at: new Date().toISOString(), message: `malformed reply: ${text.slice(0, 200)}` };
        this.logger.warn(`Translation to ${lang} came back malformed for ${chunk.length} strings`);
        return null;
      }
      return t as string[];
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      this.lastError = { at: new Date().toISOString(), message: message.slice(0, 300) };
      this.logger.warn(`Translation to ${lang} failed: ${message}`);
      return null;
    }
  }
}
