// Minimal RSS 2.0 reader: no dependencies, enough for <item> title/link/description/pubDate.

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

function decode(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === '#') {
      const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

function text(block, tag, html = false) {
  const m = block.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'i'));
  if (!m) return '';
  const raw = m[1].trim();
  const cdata = raw.match(/^<!\[CDATA\[([\s\S]*?)\]\]>$/);
  const value = cdata ? cdata[1] : decode(raw);
  // descriptions may carry HTML; keep plain text only. Titles are text, even inside CDATA.
  const plain = html ? decode(value.replace(/<[^>]+>/g, '')) : value;
  return plain.replace(/\s+/g, ' ').trim();
}

/** Parse an RSS 2.0 document. Items keep feed order. Throws when nothing usable is found. */
export function parseRss(xml) {
  if (typeof xml !== 'string' || !/<rss[\s>]/i.test(xml)) throw new Error('not an RSS document');
  const items = [];
  for (const m of xml.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi)) {
    const block = m[1];
    const title = text(block, 'title');
    const link = text(block, 'link');
    const date = new Date(text(block, 'pubDate'));
    if (!title || !/^https:\/\//.test(link) || Number.isNaN(date.getTime())) continue;
    items.push({ title, link, description: text(block, 'description', true), published: date.toISOString() });
  }
  if (!items.length) throw new Error('RSS feed has no usable items');
  return items;
}

/** Fetch and parse a feed. Rejects on network error, timeout, non-200, or unreadable XML. */
export async function fetchRss(url, timeoutMs = 8000) {
  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs), headers: { accept: 'application/rss+xml, application/xml;q=0.9' } });
  if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
  return parseRss(await res.text());
}
