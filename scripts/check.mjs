#!/usr/bin/env node
// Verify a built dist/ against budgets, SEO, integrity, and content rules.
// Exits 1 on any failure. Run after `npm run build`.
import { readFile, readdir, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, relative, dirname, resolve, posix, sep } from 'node:path';
import { gzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { ROOT } from './build.mjs';
import { pngSize } from './lib/png.mjs';
import { FORBIDDEN, OLD_BRAND, JS_BUDGET, HOME_BUDGET, BOT_TRAILERS, PRIVATE } from './lib/rules.mjs';
import { parseHeaders } from './serve.mjs';

/** JSON with // line comments (as used in wrangler.jsonc). */
export const parseJsonc = (text) => JSON.parse(text.replace(/^\s*\/\/.*$/gm, ''));

const gz = (buf) => gzipSync(buf, { level: 9 }).length;
const toPosix = (p) => p.split(sep).join('/');

async function walk(dir) {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...await walk(p)); else out.push(p);
  }
  return out;
}

const attrs = (html, name) => [...html.matchAll(new RegExp(`\\s${name}="([^"]*)"`, 'g'))].map((m) => m[1]);
const meta = (html, prop) => (html.match(new RegExp(`<meta (?:property|name)="${prop}" content="([^"]*)"`)) || [])[1];

export async function check({ root = ROOT, dist = join(root, 'dist'), git = true } = {}) {
  const errors = [];
  const fail = (msg) => errors.push(msg);
  if (!existsSync(join(dist, 'index.html'))) return { errors: [`no build found at ${dist} — run npm run build first`], sizes: [], stats: {} };

  const site = JSON.parse(await readFile(join(root, 'src/data/site.json'), 'utf8'));
  const projects = JSON.parse(await readFile(join(root, 'src/data/projects.json'), 'utf8'));
  const origin = site.origin;
  const files = await walk(dist);
  const rel = (f) => toPosix(relative(dist, f));
  const read = async (r) => readFile(join(dist, r));

  // ---------- required files ----------
  for (const r of ['index.html', 'resume/index.html', '404.html', 'og.png', '_headers', 'robots.txt', 'sitemap.xml', 'favicon.svg']) {
    if (!existsSync(join(dist, r))) fail(`missing dist/${r}`);
  }
  if (existsSync(join(dist, 'og.png'))) {
    try {
      const { width, height } = pngSize(await read('og.png'));
      if (width !== 1200 || height !== 630) fail(`og.png is ${width}x${height}, expected 1200x630`);
    } catch (e) { fail(`og.png: ${e.message}`); }
  }
  const robots = existsSync(join(dist, 'robots.txt')) ? (await read('robots.txt')).toString() : '';
  if (robots && !robots.includes(`Sitemap: ${origin}/sitemap.xml`)) fail('robots.txt does not point to the sitemap');
  if (/Disallow:\s*\/\s*$/m.test(robots)) fail('robots.txt blocks the whole site');

  // ---------- HTML pages ----------
  const htmlFiles = files.filter((f) => f.endsWith('.html')).map(rel);
  const pages = {};
  for (const r of htmlFiles) pages[r] = (await read(r)).toString();
  const idsOf = (html) => new Set(attrs(html, 'id'));
  const headers = existsSync(join(dist, '_headers')) ? (await read('_headers')).toString() : '';
  const csp = (headers.match(/Content-Security-Policy: (.+)/) || [])[1] || '';
  const jsPerPage = [];

  // map a URL or path to a dist file + fragment, or null when external
  const localTarget = (from, url) => {
    let u = url;
    if (u.startsWith(origin)) u = u.slice(origin.length) || '/';
    if (/^[a-z][a-z0-9+.-]*:/i.test(u) || u.startsWith('//')) return null;
    const [pathPart, frag] = u.split('#');
    let p = pathPart === '' ? `/${from}` : pathPart.startsWith('/') ? pathPart : posix.join('/', posix.dirname(from), pathPart);
    p = p.split('?')[0];
    if (p.endsWith('/')) p += 'index.html';
    return { file: p.slice(1), frag };
  };

  for (const [r, html] of Object.entries(pages)) {
    const h1 = (html.match(/<h1[\s>]/g) || []).length;
    if (h1 !== 1) fail(`${r}: ${h1} <h1> elements (expected 1)`);
    if (/noindex/i.test(html)) fail(`${r}: contains noindex`);
    if (/\sstyle="/i.test(html)) fail(`${r}: inline style attribute (blocked by CSP style-src 'self')`);
    if (/<style[\s>]/i.test(html)) fail(`${r}: inline <style> element (blocked by CSP)`);
    if (/\son[a-z]+="/i.test(html)) fail(`${r}: inline event handler attribute`);
    if (/javascript:/i.test(html)) fail(`${r}: javascript: URL`);

    // canonical / og:url / og:image
    const canonical = (html.match(/<link rel="canonical" href="([^"]+)"/) || [])[1];
    const expect = r === 'index.html' ? `${origin}/` : r.endsWith('/index.html') ? `${origin}/${r.slice(0, -'index.html'.length)}` : `${origin}/${r}`;
    if (canonical !== expect) fail(`${r}: canonical ${canonical} != ${expect}`);
    if (meta(html, 'og:url') !== canonical) fail(`${r}: og:url does not match canonical`);
    if (meta(html, 'og:image') !== `${origin}/og.png`) fail(`${r}: og:image must be ${origin}/og.png`);

    // scripts: JSON-LD must parse; executable inline scripts must be allowed by the CSP hash
    let inlineJs = '';
    for (const m of html.matchAll(/<script(\s[^>]*)?>([\s\S]*?)<\/script>/g)) {
      const a = m[1] || '', body = m[2];
      if (/type="application\/ld\+json"/.test(a)) {
        try { JSON.parse(body); } catch { fail(`${r}: JSON-LD is not valid JSON`); }
        continue;
      }
      if (/\ssrc="/.test(a)) continue;
      inlineJs += body;
      const h = createHash('sha256').update(body).digest('base64');
      if (!csp.includes(`'sha256-${h}'`)) fail(`${r}: inline script hash sha256-${h} missing from _headers CSP`);
    }
    let jsBytes = inlineJs ? gz(Buffer.from(inlineJs)) : 0;
    for (const src of [...html.matchAll(/<script[^>]*\ssrc="([^"]+)"/g)].map((m) => m[1])) {
      const t = localTarget(r, src);
      if (!t) { fail(`${r}: third-party script ${src}`); continue; }
      if (existsSync(join(dist, t.file))) jsBytes += gz(await read(t.file));
    }
    jsPerPage.push({ page: r, bytes: jsBytes });
    if (jsBytes >= JS_BUDGET) fail(`${r}: first-party JS ${jsBytes} B gzip >= ${JS_BUDGET} B budget`);

    // internal links and assets, including #fragments
    for (const url of [...attrs(html, 'href'), ...attrs(html, 'src'), ...attrs(html, 'content').filter((c) => c.startsWith(origin))]) {
      const t = localTarget(r, url.replace(/&amp;/g, '&'));
      if (!t) continue;
      if (!existsSync(join(dist, t.file))) { fail(`${r}: broken link ${url}`); continue; }
      if (t.frag) {
        const target = pages[t.file];
        if (target && !idsOf(target).has(t.frag)) fail(`${r}: link ${url} points to a missing #${t.frag}`);
      }
    }
  }

  // CSS url() references
  for (const f of files.filter((x) => x.endsWith('.css'))) {
    const css = (await readFile(f)).toString();
    for (const m of css.matchAll(/url\(([^)]+)\)/g)) {
      const u = m[1].replace(/["']/g, '');
      if (/^(data:|https?:)/.test(u)) continue;
      if (!existsSync(resolve(dirname(f), u))) fail(`${rel(f)}: missing url(${u})`);
    }
  }

  // ---------- security headers ----------
  for (const h of ['Content-Security-Policy', 'Strict-Transport-Security', 'X-Content-Type-Options: nosniff', 'Referrer-Policy: strict-origin-when-cross-origin', 'Permissions-Policy', 'X-Frame-Options: DENY']) {
    if (!headers.includes(h)) fail(`_headers is missing ${h}`);
  }
  for (const d of ["default-src 'self'", "style-src 'self'", "img-src 'self' data:", "font-src 'self'", "connect-src 'none'", "base-uri 'self'", "form-action 'none'", "frame-ancestors 'none'", "object-src 'none'"]) {
    if (!csp.includes(d)) fail(`CSP is missing ${d}`);
  }
  if (/unsafe-inline|unsafe-eval/.test(csp)) fail('CSP must not allow unsafe-inline or unsafe-eval');
  // headers as the host resolves them: matching rules merge, so a file must never get two cache policies
  const headersFor = parseHeaders(headers);
  for (const f of files) {
    const path = `/${rel(f)}`;
    const cc = headersFor(path)['cache-control'];
    if (cc && (cc.match(/max-age=/g) || []).length > 1) fail(`${path} resolves to conflicting Cache-Control "${cc}" — detach with "! Cache-Control"`);
  }

  // ---------- Workers Static Assets config ----------
  const wranglerPath = join(root, 'wrangler.jsonc');
  if (existsSync(wranglerPath)) {
    try {
      const cfg = parseJsonc(await readFile(wranglerPath, 'utf8'));
      if (cfg.assets?.directory !== './dist') fail('wrangler.jsonc: assets.directory must be "./dist"');
      if (cfg.assets?.not_found_handling !== '404-page') fail('wrangler.jsonc: assets.not_found_handling must be "404-page"');
    } catch (e) { fail(`wrangler.jsonc: ${e.message}`); }
  }

  // ---------- single source of truth ----------
  const home = pages['index.html'] || '';
  const liveCount = projects.filter((p) => p.category === 'live').length;
  const cards = [...home.matchAll(/<li data-cat="(\w+)"><article class="card pc" id="p-([a-z0-9-]+)"/g)];
  if (cards.length !== projects.length) fail(`home lists ${cards.length} project cards, projects.json has ${projects.length}`);
  for (const p of projects) {
    const c = cards.find((x) => x[2] === p.slug);
    if (!c) fail(`project ${p.slug} has no card on the home page`);
    else if (c[1] !== p.category) fail(`project ${p.slug} card category ${c[1]} != ${p.category}`);
  }
  for (const m of home.matchAll(/data-cat="(\w+)" data-label="[^"]*">[^<]*<span class="n">(\d+)<\/span>/g)) {
    const expect = m[1] === 'all' ? projects.length : projects.filter((p) => p.category === m[1]).length;
    if (Number(m[2]) !== expect) fail(`filter ${m[1]} shows ${m[2]}, data has ${expect}`);
  }
  const liveMetric = (home.match(/<dt>Live apps<\/dt><dd>(\d+)<\/dd>/) || [])[1];
  if (Number(liveMetric) !== liveCount) fail(`hero "Live apps" metric ${liveMetric} != ${liveCount}`);
  const tplProjects = (home.match(/<template id="t-projects"[\s\S]*?<\/template>/) || [''])[0];
  const tplCount = (tplProjects.match(/"count"<\/span>: <span class="n">(\d+)</) || [])[1];
  if (Number(tplCount) !== liveCount) fail(`playground /projects?status=live count ${tplCount} != ${liveCount}`);
  const sampleLinks = (tplProjects.match(/"url"<\/span>/g) || []).length;
  if (sampleLinks !== liveCount) fail(`playground /projects?status=live lists ${sampleLinks} apps, data has ${liveCount}`);

  const matrixRows = [...home.matchAll(/<tr id="m-([a-z0-9-]+)">/g)].map((m) => m[1]);
  const withMatrix = projects.filter((p) => p.matrix).map((p) => p.slug);
  if (JSON.stringify(matrixRows) !== JSON.stringify(withMatrix)) fail(`end-to-end matrix rows ${matrixRows.join(',')} != projects with matrix ${withMatrix.join(',')}`);

  const withPage = projects.filter((p) => p.page).map((p) => p.slug).sort();
  const built = htmlFiles.filter((r) => /^projects\/[^/]+\/index\.html$/.test(r)).map((r) => r.split('/')[1]).sort();
  if (JSON.stringify(built) !== JSON.stringify(withPage)) fail(`case-study pages ${built.join(',')} != projects with page ${withPage.join(',')}`);
  const sitemap = existsSync(join(dist, 'sitemap.xml')) ? (await read('sitemap.xml')).toString() : '';
  const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]).sort();
  const expectLocs = [`${origin}/`, `${origin}/resume/`, ...withPage.map((s) => `${origin}/projects/${s}/`)].sort();
  if (JSON.stringify(locs) !== JSON.stringify(expectLocs)) fail(`sitemap has ${locs.length} URLs, expected ${expectLocs.length} (${expectLocs.join(', ')})`);

  // feed: stale notice must date the snapshot and link to the blog
  const stale = (home.match(/<p class="feed-stale" id="feed-stale"[\s\S]*?<\/p>/) || [])[0];
  if (stale && !(/<time datetime="\d{4}-\d{2}-\d{2}">/.test(stale) && stale.includes(`href="${site.person.blog}"`))) fail('#feed-stale must show the snapshot date and link to the blog');
  const posts = (home.match(/<article class="card post">/g) || []).length;
  if (posts < 3 || posts > 5) fail(`writing shows ${posts} posts, expected 3–5`);

  // ---------- private details (phone, personal email, Drive links, retired vendor name) ----------
  const privateTargets = [...(await walk(join(root, 'src', 'data'))), ...files.filter((f) => /\.(html|json|xml|txt|css|js|svg)$|_headers$/.test(f))];
  for (const f of privateTargets) {
    const text = (await readFile(f)).toString('utf8');
    for (const { what, re } of PRIVATE) if (re.test(text)) fail(`${what} found in ${toPosix(relative(root, f))}`);
  }
  const resumeHtml = pages['resume/index.html'] || '';
  if (resumeHtml && !/<button[^>]*\sdata-print[\s>]/.test(resumeHtml)) fail('resume/index.html has no [data-print] button');

  // ---------- banned strings ----------
  const scanTargets = [dist, join(root, 'src'), join(root, 'scripts'), join(root, 'test'), join(root, 'README.md'), join(root, 'package.json')];
  for (const t of scanTargets) {
    if (!existsSync(t)) continue;
    const list = (await stat(t)).isDirectory() ? await walk(t) : [t];
    for (const f of list) {
      const text = (await readFile(f)).toString('latin1');
      if (FORBIDDEN.test(text)) fail(`banned internal name found in ${toPosix(relative(root, f))}`);
      if (f.startsWith(dist) && OLD_BRAND.test(text)) fail(`old brand khori.dev found in ${toPosix(relative(root, f))}`);
    }
  }
  if (git && existsSync(join(root, '.git'))) {
    let log = '';
    try { log = execFileSync('git', ['log', '--all', '--format=%an <%ae>%n%B%n---'], { cwd: root, encoding: 'utf8' }); } catch { /* no commits yet */ }
    if (FORBIDDEN.test(log)) fail('banned internal name found in git log');
    if (BOT_TRAILERS.some((re) => re.test(log))) fail('co-author or bot trailer found in git log');
  }

  // ---------- budgets + size table ----------
  const sizes = [];
  for (const f of files) {
    const buf = await readFile(f);
    const r = rel(f);
    sizes.push({ file: r, raw: buf.length, gzip: /\.(woff2|png)$/.test(r) ? null : gz(buf) });
  }
  const sizeOf = (r) => sizes.find((s) => s.file === r);
  const homeAssets = [...home.matchAll(/(?:href|src)="(\/assets\/[^"]+)"/g)].map((m) => m[1].slice(1));
  let homeBytes = sizeOf('index.html')?.gzip ?? 0;
  for (const a of new Set(homeAssets)) { const s = sizeOf(a); if (s) homeBytes += s.gzip ?? s.raw; }
  if (homeBytes > HOME_BUDGET) fail(`home initial load ${homeBytes} B > ${HOME_BUDGET} B budget`);

  return { errors, sizes, stats: { homeBytes, jsPerPage, pages: htmlFiles.length, projects: projects.length, caseStudies: withPage.length, sitemapUrls: locs.length } };
}

function table(rows) {
  const w = Math.max(...rows.map((r) => r.file.length), 4);
  const line = (a, b, c) => `${a.padEnd(w)}  ${String(b).padStart(8)}  ${String(c).padStart(8)}`;
  return [line('file', 'raw B', 'gzip-9 B'), ...rows.sort((a, b) => a.file.localeCompare(b.file)).map((r) => line(r.file, r.raw, r.gzip ?? '—'))].join('\n');
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { errors, sizes, stats } = await check();
  if (sizes.length) {
    console.log(table(sizes));
    const maxJs = Math.max(...stats.jsPerPage.map((p) => p.bytes));
    console.log(`\nfirst-party JS (gzip, max per page): ${maxJs} B / budget < ${JS_BUDGET} B`);
    console.log(`home initial load (html+css+js gzip, fonts raw): ${stats.homeBytes} B / budget <= ${HOME_BUDGET} B`);
    console.log(`pages: ${stats.pages} · projects: ${stats.projects} · case studies: ${stats.caseStudies} · sitemap URLs: ${stats.sitemapUrls}`);
  }
  if (errors.length) {
    console.error(`\ncheck FAILED (${errors.length}):\n  - ${errors.join('\n  - ')}`);
    process.exit(1);
  }
  console.log('\ncheck passed');
}
