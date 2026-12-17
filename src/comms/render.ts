/**
 * Turns an admin-written email into HTML and text. The body takes a little
 * markdown: blank lines between paragraphs, "- " for list items, **bold** and
 * [text](https://link). Every link goes through `track` so clicks are counted.
 */

export interface EmailParts {
  subject: string; preheader?: string | null; heading: string; body: string;
  ctaLabel?: string | null; ctaUrl?: string | null; imageUrl?: string | null;
  /** The line icon in the bubble beside the heading, and a red count on it. Picked from the words when left out. */
  icon?: Icon | null; count?: number | null;
}
export interface Person {
  firstName?: string | null; name?: string | null; company?: string | null; email: string;
  /** Extra personal details for automatic emails ({{views}}, {{homes}}...). */
  vars?: Record<string, string>;
}

import { C, FONT, renderEmail, type Icon } from '../mail/templates/layout.js';
import { iconFor } from '../mail/templates/document.js';

const esc = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** {{firstName}} and friends, with sensible stand-ins when unknown. Unknown names stay as typed. */
export function fill(text: string, p: Person) {
  const name = (p.name ?? '').trim();
  const first = (p.firstName ?? '').trim() || name.split(/\s+/)[0] || 'there';
  const vars: Record<string, string> = { ...p.vars, firstName: first, name: name || first, company: (p.company ?? '').trim() || 'your company', email: p.email };
  return text.replace(/\{\{\s*(\w+)\s*\}\}/g, (m, k: string) => vars[k] ?? m);
}

const safeUrl = (u: string) => /^(https?:\/\/|mailto:|tel:)/i.test(u.trim());

function inline(text: string, track: (url: string) => string) {
  return esc(text)
    .replace(/\*\*(.+?)\*\*/g, `<strong style="color:${C.ink};">$1</strong>`)
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, label: string, url: string) => {
      const raw = url.replace(/&amp;/g, '&');
      return safeUrl(raw) ? `<a href="${esc(track(raw))}" style="color:${C.blue};font-weight:600;text-decoration:none;">${label}</a>` : m;
    });
}

function blocks(body: string, track: (url: string) => string) {
  const out: string[] = [];
  for (const chunk of body.replace(/\r/g, '').split(/\n{2,}/)) {
    const lines = chunk.split('\n').filter((l) => l.trim());
    if (!lines.length) continue;
    const items = lines.filter((l) => /^\s*[-•*]\s+/.test(l));
    const text = lines.filter((l) => !/^\s*[-•*]\s+/.test(l));
    const p = `${FONT}font-size:16px;line-height:1.6;color:${C.text};`;
    if (text.length) out.push(`<p style="margin:0 0 16px;${p}">${text.map((l) => inline(l, track)).join('<br>')}</p>`);
    // List items as soft rounded rows, like the rest of the e-resi emails.
    if (items.length) out.push(items.map((l) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 8px;background:${C.tile};border-radius:14px;"><tr><td width="28" valign="top" style="padding:13px 0 13px 16px;${FONT}font-size:10px;line-height:26px;color:${C.ink};">&#9679;</td><td style="padding:12px 16px 12px 4px;${p}">${inline(l.replace(/^\s*[-•*]\s+/, ''), track)}</td></tr></table>`).join('') + '<div style="height:8px;"></div>');
  }
  return out.join('');
}

/** URLs the email links to, so the click counter only forwards to these. */
export function linksIn(parts: EmailParts): string[] {
  const urls = [...parts.body.matchAll(/\[[^\]]+\]\(([^)\s]+)\)/g)].map((m) => m[1]);
  if (parts.ctaUrl) urls.push(parts.ctaUrl);
  return urls.filter(safeUrl);
}

export function renderCampaign(parts: EmailParts, p: Person, opts: {
  track: (url: string) => string; pixel?: string; unsubscribe?: string; notice: boolean;
}) {
  const heading = fill(parts.heading, p);
  const body = fill(parts.body, p);
  const pre = parts.preheader ? fill(parts.preheader, p) : '';
  const why = opts.notice
    ? 'You’re getting this because you have an e-resi account. It’s about your account or our service.'
    : 'You’re getting this because you use or asked to hear from e-resi.';
  const [first, ...rest] = body.replace(/\r/g, '').split(/\n{2,}/);
  // A greeting line ("Hi Amina,") sits under the heading as the grey line.
  const greet = rest.length && /^(hi|hello|hey|dear|habari|jambo)\b/i.test(first.trim()) && first.length < 60;
  const html = renderEmail({
    title: fill(parts.subject, p), preheader: pre, heading, sub: greet ? first.trim() : null,
    badge: { icon: parts.icon || iconFor(`${heading} ${parts.subject}`), count: parts.count ?? null },
    top: { label: 'Open e-resi', url: 'https://e-resi.com' },
    hero: parts.imageUrl && /^https:\/\//.test(parts.imageUrl) ? { url: parts.imageUrl, href: parts.ctaUrl && safeUrl(parts.ctaUrl) ? opts.track(parts.ctaUrl) : null } : null,
    blocks: [{ type: 'html', html: blocks(greet ? rest.join('\n\n') : body, opts.track) }],
    cta: parts.ctaLabel && parts.ctaUrl && safeUrl(parts.ctaUrl) ? { label: fill(parts.ctaLabel, p), url: opts.track(parts.ctaUrl) } : null,
    footer: { why, unsubscribe: opts.unsubscribe ?? null },
    pixel: opts.pixel ?? null,
  });
  const text = `${heading}\n\n${body.replace(/\*\*/g, '').replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1 ($2)')}${parts.ctaLabel && parts.ctaUrl ? `\n\n${fill(parts.ctaLabel, p)}: ${parts.ctaUrl}` : ''}\n\n${why}${opts.unsubscribe ? `\nUnsubscribe: ${opts.unsubscribe}` : ''}`;
  return { subject: fill(parts.subject, p), html, text };
}
