// Pretty-print a value as syntax-highlighted JSON for the API playground.
import { escText as esc } from './html.mjs';

const prim = (v) => {
  if (typeof v === 'string') return `<span class="s">${esc(JSON.stringify(v))}</span>`;
  if (typeof v === 'number' || typeof v === 'boolean' || v === null) return `<span class="n">${esc(String(v))}</span>`;
  return null;
};
const plainLen = (v) => JSON.stringify(v).length;
const isPrim = (v) => v === null || typeof v !== 'object';

function fmt(v, ind) {
  const p = prim(v);
  if (p !== null) return p;
  const pad = '  '.repeat(ind + 1), end = '  '.repeat(ind);
  if (Array.isArray(v)) {
    if (!v.length) return '[]';
    if (v.every(isPrim) && plainLen(v) <= 64) return `[${v.map(prim).join(', ')}]`;
    if (v.every(isPrim)) {
      // wrap long primitive arrays a few per line
      const lines = [];
      for (let i = 0; i < v.length; i += 3) lines.push(pad + v.slice(i, i + 3).map(prim).join(', '));
      return `[\n${lines.join(',\n')}\n${end}]`;
    }
    return `[\n${v.map((x) => pad + fmtInline(x, ind + 1)).join(',\n')}\n${end}]`;
  }
  const keys = Object.keys(v);
  if (!keys.length) return '{}';
  return `{\n${keys.map((k) => `${pad}<span class="k">${esc(JSON.stringify(k))}</span>: ${fmt(v[k], ind + 1)}`).join(',\n')}\n${end}}`;
}

// objects inside arrays stay on one line when short, like the sample responses
function fmtInline(v, ind) {
  if (v && typeof v === 'object' && !Array.isArray(v) && Object.values(v).every(isPrim) && plainLen(v) <= 110) {
    return `{ ${Object.keys(v).map((k) => `<span class="k">${esc(JSON.stringify(k))}</span>: ${prim(v[k])}`).join(', ')} }`;
  }
  return fmt(v, ind);
}

export const jsonHtml = (value, http = 200) =>
  `<span class="h">HTTP/2 <span class="ok">${http}</span> · content-type: application/json</span>\n${fmt(value, 0)}`;
