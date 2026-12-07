/**
 * Turns an admin-written email into HTML and text. The body takes a little
 * markdown: blank lines between paragraphs, "- " for list items, **bold** and
 * [text](https://link). Every link goes through `track` so clicks are counted.
 */

export interface EmailParts {
  subject: string; preheader?: string | null; heading: string; body: string;
  ctaLabel?: string | null; ctaUrl?: string | null; imageUrl?: string | null;
}
export interface Person {
  firstName?: string | null; name?: string | null; company?: string | null; email: string;
  /** Extra personal details for automatic emails ({{views}}, {{homes}}...). */
  vars?: Record<string, string>;
}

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
    .replace(/\*\*(.+?)\*\*/g, '<strong style="color:#000000;">$1</strong>')
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, label: string, url: string) => {
      const raw = url.replace(/&amp;/g, '&');
      return safeUrl(raw) ? `<a href="${esc(track(raw))}" style="color:#000000;font-weight:600;text-decoration:underline;">${label}</a>` : m;
    });
}

function blocks(body: string, track: (url: string) => string) {
  const out: string[] = [];
  for (const chunk of body.replace(/\r/g, '').split(/\n{2,}/)) {
    const lines = chunk.split('\n').filter((l) => l.trim());
    if (!lines.length) continue;
    const items = lines.filter((l) => /^\s*[-•*]\s+/.test(l));
    const text = lines.filter((l) => !/^\s*[-•*]\s+/.test(l));
    if (text.length) out.push(`<p style="margin:0 0 16px;">${text.map((l) => inline(l, track)).join('<br>')}</p>`);
    if (items.length) out.push(`<ul style="margin:0 0 16px;padding-left:20px;">${items.map((l) => `<li style="margin:0 0 6px;">${inline(l.replace(/^\s*[-•*]\s+/, ''), track)}</li>`).join('')}</ul>`);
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
  const cta = parts.ctaLabel && parts.ctaUrl && safeUrl(parts.ctaUrl)
    ? `<tr><td style="padding:8px 40px 8px;"><a href="${esc(opts.track(parts.ctaUrl))}" style="display:inline-block;background:#fe2c55;color:#ffffff;font-family:Helvetica,Arial,sans-serif;font-size:16px;font-weight:700;text-decoration:none;padding:14px 30px;border-radius:999px;">${esc(fill(parts.ctaLabel, p))}</a></td></tr>`
    : '';
  const image = parts.imageUrl && /^https:\/\//.test(parts.imageUrl)
    ? `<tr><td style="padding:0 0 8px;"><img src="${esc(parts.imageUrl)}" alt="" width="600" style="display:block;width:100%;max-width:600px;height:auto;border-radius:20px 20px 0 0;"></td></tr>`
    : '';
  const why = opts.notice
    ? 'You’re getting this because you have an e-resi account. It’s about your account or our service.'
    : 'You’re getting this because you use or asked to hear from e-resi.';
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(fill(parts.subject, p))}</title></head>
<body style="margin:0;padding:0;background:#f2f2f2;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(pre)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f2f2f2;"><tr><td align="center" style="padding:28px 12px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background:#ffffff;border-radius:20px;">
${image}
<tr><td style="padding:${image ? '24px' : '36px'} 40px 0;font-family:Helvetica,Arial,sans-serif;font-size:20px;font-weight:700;color:#000000;">e-resi</td></tr>
<tr><td style="padding:20px 40px 4px;font-family:Helvetica,Arial,sans-serif;font-size:28px;line-height:1.2;font-weight:800;color:#000000;">${esc(heading)}</td></tr>
<tr><td style="padding:14px 40px 8px;font-family:Helvetica,Arial,sans-serif;font-size:16px;line-height:1.6;color:#2b2c31;">${blocks(body, opts.track)}</td></tr>
${cta}
<tr><td style="padding:28px 40px 32px;font-family:Helvetica,Arial,sans-serif;font-size:12.5px;line-height:1.6;color:#6f7076;border-top:1px solid #ebebec;">${why}${opts.unsubscribe ? ` <a href="${esc(opts.unsubscribe)}" style="color:#6f7076;text-decoration:underline;">Unsubscribe</a>` : ''}<br>e-resi · Nairobi, Kenya</td></tr>
</table></td></tr></table>${opts.pixel ? `<img src="${esc(opts.pixel)}" width="1" height="1" alt="" style="display:block;border:0;">` : ''}
</body></html>`;
  const text = `${heading}\n\n${body.replace(/\*\*/g, '').replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1 ($2)')}${parts.ctaLabel && parts.ctaUrl ? `\n\n${fill(parts.ctaLabel, p)}: ${parts.ctaUrl}` : ''}\n\n${why}${opts.unsubscribe ? `\nUnsubscribe: ${opts.unsubscribe}` : ''}`;
  return { subject: fill(parts.subject, p), html, text };
}
