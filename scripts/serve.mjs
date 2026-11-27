#!/usr/bin/env node
// Serve dist/ like Cloudflare Pages: clean URLs, 404.html, headers from dist/_headers,
// and gzip when the client accepts it.   PORT=8080 node scripts/serve.mjs
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, extname, normalize, sep } from 'node:path';
import { gzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { ROOT } from './build.mjs';

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2',
  '.xml': 'application/xml', '.txt': 'text/plain; charset=utf-8',
};
const COMPRESSIBLE = new Set(['.html', '.css', '.js', '.json', '.svg', '.xml', '.txt']);

/**
 * Parse a Cloudflare _headers file: a path pattern line followed by indented "Name: value" lines.
 * Like Cloudflare, every matching rule applies in file order, the same header from several rules is
 * joined with ", ", and an indented "! Name" line detaches (removes) that header set by earlier rules.
 */
export function parseHeaders(text) {
  const rules = [];
  let cur = null;
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    if (/^\s/.test(line)) {
      if (!cur) continue;
      const t = line.trim();
      if (t.startsWith('!')) { cur.headers.push([t.slice(1).trim(), null]); continue; }
      const i = t.indexOf(':');
      if (i > 0) cur.headers.push([t.slice(0, i).trim(), t.slice(i + 1).trim()]);
    } else {
      const re = new RegExp(`^${line.trim().replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`);
      cur = { re, headers: [] };
      rules.push(cur);
    }
  }
  return (path) => {
    const out = {};
    for (const r of rules) {
      if (!r.re.test(path)) continue;
      for (const [k, v] of r.headers) {
        const key = k.toLowerCase();
        if (v === null) delete out[key];
        else out[key] = key in out ? `${out[key]}, ${v}` : v;
      }
    }
    return out;
  };
}

export async function createSiteServer(dist = join(ROOT, 'dist')) {
  const headersFor = parseHeaders(existsSync(join(dist, '_headers')) ? await readFile(join(dist, '_headers'), 'utf8') : '');

  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      let path = decodeURIComponent(url.pathname);
      const file = normalize(join(dist, path));
      if (!file.startsWith(dist + sep) && file !== dist) { res.writeHead(400).end(); return; }

      // Pages-style clean URLs: /x/index.html -> /x/, /x -> /x/ when x is a folder
      if (path.endsWith('/index.html')) return redirect(res, path.slice(0, -'index.html'.length) + url.search);
      let target = file, status = 200;
      if (existsSync(target) && (await stat(target)).isDirectory()) {
        if (!path.endsWith('/')) return redirect(res, `${path}/${url.search}`);
        target = join(target, 'index.html');
      }
      if (!existsSync(target) || path === '/_headers') { target = join(dist, '404.html'); status = 404; path = '/404.html'; }

      let body = await readFile(target);
      const ext = extname(target);
      const headers = { ...headersFor(path), 'content-type': TYPES[ext] || 'application/octet-stream', vary: 'Accept-Encoding' };
      if (COMPRESSIBLE.has(ext) && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) {
        body = gzipSync(body, { level: 9 });
        headers['content-encoding'] = 'gzip';
      }
      headers['content-length'] = body.length;
      res.writeHead(status, headers);
      res.end(req.method === 'HEAD' ? undefined : body);
    } catch (err) {
      res.writeHead(500, { 'content-type': 'text/plain' }).end(String(err.message));
    }
  });
}

function redirect(res, location) {
  res.writeHead(308, { location }).end();
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dist = join(ROOT, 'dist');
  if (!existsSync(join(dist, 'index.html'))) { console.error('serve: no build found — run npm run build first'); process.exit(1); }
  const port = Number(process.env.PORT || 8080);
  (await createSiteServer(dist)).listen(port, '127.0.0.1', () => console.log(`serve: http://127.0.0.1:${port}/ (dist/, _headers applied, gzip on)`));
}
