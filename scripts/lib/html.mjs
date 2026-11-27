// Escaping helpers. Every string from src/data is treated as text; the only markup
// allowed in data is a Markdown-style link: [label](href).

const MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => MAP[c]);

/** Escape for text nodes only (quotes stay readable, e.g. in JSON samples). */
export const escText = (v) => String(v ?? '').replace(/[&<>]/g, (c) => MAP[c]);

/** Escape text, then turn [label](href) into links. External links get rel="noopener". */
export function inline(text) {
  return esc(text).replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, href) => {
    const ext = /^https?:/.test(href) ? ' rel="noopener"' : '';
    return `<a href="${href}"${ext}>${label}</a>`;
  });
}

/** Human date like "27 Nov 2026" from an ISO date (UTC). */
export function humanDate(iso) {
  const d = new Date(iso);
  const m = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getUTCMonth()];
  return `${d.getUTCDate()} ${m} ${d.getUTCFullYear()}`;
}

export const isoDay = (iso) => new Date(iso).toISOString().slice(0, 10);

/** "https://github.com/x/y/" -> "github.com/x/y" */
export const bareUrl = (u) => u.replace(/^https?:\/\//, '').replace(/\/$/, '');

/** JSON for <script type="application/ld+json">; "<" is escaped so the block cannot be closed early. */
export const jsonLd = (obj) => JSON.stringify(obj).replace(/</g, '\\u003c');
