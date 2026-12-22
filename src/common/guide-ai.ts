import { Logger } from '@nestjs/common';
import Anthropic from '@anthropic-ai/sdk';
import { LANGUAGES } from '../translate/translate.service.js';

const MODEL = 'claude-opus-5-5';
const DAY_MS = 86_400_000;

/**
 * The spoken guides on personal pages (claim links, partner invites): a short
 * Claude answer in the visitor's language, or null so the page answers from
 * its own written list. Pauses itself after a refusal (no credit, bad key),
 * and caps answers per personal link per day.
 */
export class GuideAi {
  private readonly logger: Logger;
  private readonly ai: Anthropic | null;
  private pausedUntil = 0;
  private used = new Map<string, { day: number; n: number }>();

  constructor(name: string, apiKey: string | undefined, private readonly perLinkDay = 40) {
    this.logger = new Logger(name);
    this.ai = apiKey ? new Anthropic({ apiKey }) : null;
  }

  static languageName(lang: string) { return lang === 'en' ? 'English' : (LANGUAGES[lang] ?? 'English'); }

  async answer(link: string, system: string, question: string, history: { q: string; a: string }[]): Promise<string | null> {
    if (!this.ai || Date.now() < this.pausedUntil) return null;
    const today = Math.floor(Date.now() / DAY_MS);
    const u = this.used.get(link);
    const n = u && u.day === today ? u.n : 0;
    if (n >= this.perLinkDay) return null;
    this.used.set(link, { day: today, n: n + 1 });
    if (this.used.size > 5000) this.used = new Map([...this.used].filter(([, v]) => v.day === today));
    try {
      const res = await this.ai.messages.create({
        model: MODEL,
        max_tokens: 600,
        system,
        messages: [
          ...history.slice(-4).flatMap((h) => [{ role: 'user' as const, content: h.q.slice(0, 600) }, { role: 'assistant' as const, content: h.a.slice(0, 1200) }]),
          { role: 'user', content: question },
        ],
      });
      return res.content.map((b) => (b.type === 'text' ? b.text : '')).join('').trim() || null;
    } catch (e) {
      // No credit, refused key, overloaded: the written answers cover it for a while.
      this.pausedUntil = Date.now() + 10 * 60_000;
      this.logger.warn(`Guide answer skipped: ${(e as Error).message.slice(0, 160)}`);
      return null;
    }
  }
}
