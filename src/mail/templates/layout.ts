/**
 * The one look every e-resi email shares: the mark top left, a big bold
 * heading with an icon bubble, short grey lines, rounded rows for numbers and
 * homes, one full-width button, and a quiet footer.
 *
 * Tables and inline styles only: Gmail drops <style> in many places, Outlook
 * draws with Word, and neither knows flex or grid. Icons are the site's line
 * icons as small PNGs (public/email/icons on the web app), since SVG rarely shows.
 */

export const ICONS = ['bell', 'message', 'calendar', 'verified', 'video', 'tour', 'lock', 'key', 'mail', 'user', 'globe', 'partner', 'home', 'reserve', 'alert', 'card', 'eye', 'phone', 'heart', 'camera', 'team', 'link', 'building', 'palette', 'idea', 'progress', 'clock', 'compass', 'search', 'chart', 'refresh', 'sparkle'] as const;
export type Icon = (typeof ICONS)[number];
const ICON_BASE = 'https://e-resi.com/email/icons';
/** A line icon; `muted` is the grey version. */
export const icon = (name: string, size: number, muted = false) =>
  `<img src="${ICON_BASE}/${(ICONS as readonly string[]).includes(name) ? name : 'bell'}${muted ? '-muted' : ''}.png" width="${size}" height="${size}" alt="" style="display:block;width:${size}px;height:${size}px;border:0;">`;

export const C = {
  ink: '#111214', text: '#2b2c31', muted: '#6b6c72', faint: '#9a9ba1',
  line: '#ececee', tile: '#f6f6f7', ground: '#f2f3f5', red: '#fe2c55', blue: '#2c5bc9', logo: '#4a80f5',
};
export const FONT = "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;";

export const esc = (v: string) => String(v)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

export type Block =
  /** Ready HTML (already escaped). */
  | { type: 'html'; html: string }
  /** Plain text: blank lines split paragraphs. */
  | { type: 'text'; text: string }
  | { type: 'image'; url: string; alt?: string; href?: string }
  /** Rounded rows: an icon, a big number, what it counts, and where it goes. */
  | { type: 'stats'; rows: { icon: Icon; value: string; label: string; url?: string }[] }
  /** A list like job alerts: a picture, a linked title, a line under it and a tag. */
  | { type: 'items'; items: { title: string; url: string; meta?: string; tag?: string; image?: string | null }[] }
  | { type: 'code'; value: string; note?: string }
  | { type: 'callout'; tone: 'info' | 'warn' | 'danger' | 'good'; text: string };

export interface Email {
  /** The page title; usually the subject. */
  title: string;
  /** The grey line inbox lists show after the subject. */
  preheader?: string | null;
  heading: string;
  /** A short grey line under the heading. */
  sub?: string | null;
  /** The bubble beside the heading: a line icon, and a red count on it. */
  badge?: { icon: Icon; count?: number | null } | null;
  /** A small grey button top right, e.g. "Open e-resi". */
  top?: { label: string; url: string } | null;
  hero?: { url: string; href?: string | null } | null;
  blocks?: Block[];
  cta?: { label: string; url: string } | null;
  /** A quieter link under the button. */
  secondary?: { label: string; url: string } | null;
  /** Why they got it, and how to stop. */
  footer: { why: string; unsubscribe?: string | null; unsubscribeLabel?: string };
  /** An open-tracking pixel, added last. */
  pixel?: string | null;
}

const TONE = {
  info: { bg: '#eef3ff', fg: '#1f4bb0' }, warn: { bg: '#fff6e0', fg: '#8a5300' },
  danger: { bg: '#ffeef1', fg: '#b3123a' }, good: { bg: '#e9f8ef', fg: '#156c3a' },
};

/** The e-resi mark in table cells, so it shows even when images are blocked. */
export function mark() {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td style="width:34px;height:34px;background:${C.logo};border-radius:10px;text-align:center;vertical-align:middle;${FONT}font-size:19px;font-weight:700;color:#ffffff;line-height:34px;">e</td>
<td style="padding-left:9px;${FONT}font-size:21px;font-weight:700;color:${C.ink};letter-spacing:-0.4px;">e<span style="color:${C.logo};">-</span>resi</td>
</tr></table>`;
}

/** A full-width button that also works in Outlook. */
export function button(label: string, url: string, color = C.red) {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
<td align="center" bgcolor="${color}" style="border-radius:12px;background:${color};">
<a href="${esc(url)}" style="display:block;padding:16px 20px;${FONT}font-size:17px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:12px;">${esc(label)}</a>
</td></tr></table>`;
}

function paragraphs(text: string) {
  return text.replace(/\r/g, '').split(/\n{2,}/).map((p) => p.trim()).filter(Boolean)
    .map((p) => `<p style="margin:0 0 16px;${FONT}font-size:16px;line-height:1.6;color:${C.text};">${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
}

function block(b: Block): string {
  switch (b.type) {
    case 'html': return b.html;
    case 'text': return paragraphs(b.text);
    case 'image': {
      const img = `<img src="${esc(b.url)}" alt="${esc(b.alt ?? '')}" width="520" style="display:block;width:100%;max-width:520px;height:auto;border:0;border-radius:18px;">`;
      return `<div style="margin:4px 0 20px;">${b.href ? `<a href="${esc(b.href)}">${img}</a>` : img}</div>`;
    }
    case 'stats':
      return b.rows.map((r) => {
        const inner = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${C.tile};border-radius:18px;"><tr>
<td width="44" style="padding:18px 0 18px 20px;">${icon(r.icon, 24)}</td>
<td style="padding:18px 8px;${FONT}color:${C.ink};"><span style="font-size:30px;font-weight:800;letter-spacing:-0.5px;">${esc(r.value)}</span> <span style="font-size:16px;color:${C.text};">${esc(r.label)}</span></td>
${r.url ? `<td width="34" align="right" style="padding:18px 20px 18px 0;${FONT}font-size:26px;color:${C.faint};">&rsaquo;</td>` : ''}
</tr></table>`;
        return `<div style="margin:0 0 10px;">${r.url ? `<a href="${esc(r.url)}" style="text-decoration:none;display:block;">${inner}</a>` : inner}</div>`;
      }).join('') + '<div style="height:10px;"></div>';
    case 'items':
      return b.items.map((it) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 22px;"><tr>
${it.image ? `<td width="76" valign="top" style="padding-right:16px;"><a href="${esc(it.url)}"><img src="${esc(it.image)}" alt="" width="72" height="72" style="display:block;width:72px;height:72px;object-fit:cover;border-radius:14px;border:0;"></a></td>` : ''}
<td valign="top" style="${FONT}">
<a href="${esc(it.url)}" style="font-size:18px;font-weight:700;line-height:1.3;color:${C.blue};text-decoration:none;">${esc(it.title)}</a>
${it.meta ? `<div style="font-size:14.5px;line-height:1.45;color:${C.text};padding-top:4px;">${esc(it.meta)}</div>` : ''}
${it.tag ? `<div style="padding-top:8px;"><span style="display:inline-block;background:${C.tile};border-radius:8px;padding:5px 10px;font-size:13px;color:${C.muted};">${esc(it.tag)}</span></div>` : ''}
</td></tr></table>`).join('');
    case 'code':
      return `<div style="margin:4px 0 20px;background:${C.tile};border-radius:18px;padding:22px;text-align:center;">
<div style="${FONT}font-size:38px;font-weight:800;letter-spacing:10px;color:${C.ink};">${esc(b.value)}</div>
${b.note ? `<div style="${FONT}font-size:14px;color:${C.muted};padding-top:8px;">${esc(b.note)}</div>` : ''}</div>`;
    case 'callout':
      return `<div style="margin:4px 0 20px;background:${TONE[b.tone].bg};border-radius:14px;padding:14px 16px;${FONT}font-size:14.5px;line-height:1.55;color:${TONE[b.tone].fg};">${esc(b.text)}</div>`;
  }
}

export function renderEmail(e: Email): string {
  const badge = e.badge
    ? `<td width="92" align="right" valign="top" style="padding-left:12px;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td width="72" height="72" align="center" valign="middle" style="width:72px;height:72px;background:${C.tile};border-radius:36px;"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td>${icon(e.badge.icon, 30)}</td></tr></table></td>
${e.badge.count ? `<td valign="top" style="padding:0;"><div style="margin-left:-22px;background:${C.red};color:#ffffff;border:3px solid #ffffff;border-radius:14px;min-width:16px;padding:1px 6px;${FONT}font-size:13px;font-weight:700;line-height:18px;text-align:center;">${e.badge.count > 99 ? '99+' : e.badge.count}</div></td>` : ''}
</tr></table></td>`
    : '';
  const top = e.top
    ? `<td align="right" valign="middle"><a href="${esc(e.top.url)}" style="display:inline-block;background:${C.tile};border-radius:10px;padding:10px 16px;${FONT}font-size:14px;font-weight:700;color:${C.ink};text-decoration:none;">${esc(e.top.label)}</a></td>`
    : '';
  const hero = e.hero
    ? `<tr><td style="padding:0 32px 8px;">${e.hero.href ? `<a href="${esc(e.hero.href)}">` : ''}<img src="${esc(e.hero.url)}" alt="" width="536" style="display:block;width:100%;max-width:536px;height:auto;border:0;border-radius:20px;">${e.hero.href ? '</a>' : ''}</td></tr>`
    : '';
  const unsub = e.footer.unsubscribe
    ? ` <a href="${esc(e.footer.unsubscribe)}" style="color:${C.muted};text-decoration:underline;">${esc(e.footer.unsubscribeLabel ?? 'Unsubscribe')}</a>`
    : '';
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="x-apple-disable-message-reformatting"><meta name="color-scheme" content="light"><title>${esc(e.title)}</title></head>
<body style="margin:0;padding:0;background:${C.ground};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(e.preheader ?? '')}&#8199;&#65279;&#847;&#8199;&#65279;&#847;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${C.ground};"><tr><td align="center" style="padding:24px 10px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background:#ffffff;border-radius:24px;">
<tr><td style="padding:30px 32px 8px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td valign="middle">${mark()}</td>${top}</tr></table></td></tr>
<tr><td style="padding:26px 32px 6px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
<td valign="top" style="${FONT}font-size:30px;line-height:1.16;font-weight:800;letter-spacing:-0.6px;color:${C.ink};">${esc(e.heading)}</td>${badge}
</tr></table></td></tr>
${e.sub ? `<tr><td style="padding:6px 32px 4px;${FONT}font-size:17px;line-height:1.5;color:${C.muted};">${esc(e.sub)}</td></tr>` : ''}
<tr><td style="height:18px;line-height:18px;font-size:0;">&nbsp;</td></tr>
${hero}
<tr><td style="padding:8px 32px 0;">${(e.blocks ?? []).map(block).join('')}</td></tr>
${e.cta ? `<tr><td style="padding:8px 32px 0;">${button(e.cta.label, e.cta.url)}</td></tr>` : ''}
${e.secondary ? `<tr><td align="center" style="padding:16px 32px 0;${FONT}font-size:15px;"><a href="${esc(e.secondary.url)}" style="color:${C.blue};font-weight:600;text-decoration:none;">${esc(e.secondary.label)}</a></td></tr>` : ''}
<tr><td style="padding:32px 32px 0;"><div style="border-top:2px dashed ${C.line};height:0;line-height:0;font-size:0;">&nbsp;</div></td></tr>
<tr><td align="center" style="padding:22px 40px 30px;${FONT}font-size:12.5px;line-height:1.65;color:${C.muted};">${esc(e.footer.why)}${unsub}<br>e-resi · Nairobi, Kenya</td></tr>
</table></td></tr></table>${e.pixel ? `<img src="${esc(e.pixel)}" width="1" height="1" alt="" style="display:block;border:0;">` : ''}
</body></html>`;
}
