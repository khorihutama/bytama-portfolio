#!/usr/bin/env node
// Build the static site from src/ into dist/.
//   node scripts/build.mjs            fetch the blog feed, fall back to the snapshot on failure
//   RSS_OFFLINE=1 node scripts/build.mjs   use the snapshot without touching the network
// Everything that counts projects (cards, filter counts, hero metric, playground sample,
// case-study pages, sitemap) is derived from src/data/projects.json here.
import { readFile, writeFile, mkdir, rm, copyFile, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { homePage, projectPage, resumePage, notFoundPage, THEME_SCRIPT, FONTS, pageUrl } from './lib/templates.mjs';
import { fetchRss } from './lib/rss.mjs';
import { jsonHtml } from './lib/json-html.mjs';
import { isoDay } from './lib/html.mjs';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CATEGORIES = ['live', 'nda', 'oss'];

const sha = (buf, enc = 'hex') => createHash('sha256').update(buf).digest(enc);
const readJson = async (p) => JSON.parse(await readFile(p, 'utf8'));

/** Fail fast on data mistakes: the build is the only place data is turned into pages. */
export function validate(site, projects) {
  const errors = [];
  const slugs = new Set();
  projects.forEach((p, i) => {
    const at = `projects[${i}]${p.slug ? ` (${p.slug})` : ''}`;
    for (const k of ['slug', 'category', 'catLabel', 'name', 'title', 'summary']) if (!p[k]) errors.push(`${at}: missing ${k}`);
    if (p.slug && !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(p.slug)) errors.push(`${at}: slug must be lowercase-kebab`);
    if (slugs.has(p.slug)) errors.push(`${at}: duplicate slug`);
    slugs.add(p.slug);
    if (!CATEGORIES.includes(p.category)) errors.push(`${at}: category must be one of ${CATEGORIES.join(', ')}`);
    if (p.category === 'oss' && !p.links?.repos?.length) errors.push(`${at}: open-source entries need links.repos`);
    if (p.category === 'nda' && (p.links?.live || p.links?.github || p.links?.repos)) errors.push(`${at}: NDA entries must not link to code or deployments`);
    if (p.category === 'nda' && !p.ndaNote) errors.push(`${at}: NDA entries need ndaNote`);
    if (p.category === 'live' && !p.links?.live) errors.push(`${at}: live entries need links.live`);
    if (p.matrix) {
      if (p.category === 'nda') errors.push(`${at}: NDA entries stay out of the end-to-end matrix (no public proof)`);
      for (const k of ['domain', 'state', 'status']) if (!p.matrix[k]) errors.push(`${at}: matrix.${k} missing`);
      if (!p.matrix.proof?.length || p.matrix.proof.some((x) => !x.label || !/^https:\/\//.test(x.url || ''))) errors.push(`${at}: matrix.proof needs labelled https links`);
    }
    if (p.page) {
      for (const k of ['description', 'ogDescription', 'role', 'lead', 'facts', 'sections', 'schema']) if (!p.page[k]) errors.push(`${at}: page.${k} missing`);
      if (p.page.schema?.type === 'SoftwareApplication' && !p.links?.live) errors.push(`${at}: SoftwareApplication pages need links.live`);
    }
  });
  const cats = site.categories.map((c) => c.id);
  if (cats[0] !== 'all' || CATEGORIES.some((c) => !cats.includes(c))) errors.push('site.categories must be all + live, nda, oss');
  if (site.nav.length !== 8) errors.push('site.nav must list the 8 sections in DOM order');
  if (errors.length) throw new Error(`Invalid data:\n  - ${errors.join('\n  - ')}`);
}

/** The resume is public: required sections only, and every project must exist in projects.json. */
export function validateResume(r, projects) {
  const errors = [];
  for (const k of ['name', 'alternateName', 'role', 'headline', 'updated', 'page', 'summary', 'experience', 'skills', 'projects', 'education', 'certifications', 'languages']) {
    if (!r?.[k] || (Array.isArray(r[k]) && !r[k].length)) errors.push(`resume.${k} missing`);
  }
  for (const x of r?.projects || []) if (!projects.some((p) => p.slug === x.slug)) errors.push(`resume project "${x.slug}" is not in projects.json`);
  for (const x of r?.experience || []) for (const k of ['title', 'org', 'location', 'start', 'end', 'bullets']) if (!x[k]) errors.push(`resume.experience ${x.org || '?'}: ${k} missing`);
  if (errors.length) throw new Error(`Invalid resume data:\n  - ${errors.join('\n  - ')}`);
}

/** Load the blog feed. Never throws: a failed fetch falls back to the dated snapshot. */
export async function loadFeed({ site, snapshotPath, offline, rssUrl, now, log }) {
  const snapshot = existsSync(snapshotPath) ? await readJson(snapshotPath) : null;
  const fromSnapshot = (reason) => {
    if (!snapshot?.items?.length) throw new Error(`blog feed unavailable (${reason}) and no snapshot at ${snapshotPath}`);
    log(`feed: using snapshot from ${snapshot.fetchedAt} (${reason})`);
    return { items: snapshot.items, total: snapshot.total ?? snapshot.items.length, date: snapshot.fetchedAt, stale: true, reason };
  };
  if (offline) return fromSnapshot('RSS_OFFLINE=1');
  const url = rssUrl || site.rss.url;
  try {
    const items = await fetchRss(url, site.rss.timeoutMs);
    const next = { fetchedAt: isoDay(now), source: site.rss.url, total: items.length, items };
    const changed = JSON.stringify(next) !== JSON.stringify(snapshot);
    if (changed) await writeFile(snapshotPath, `${JSON.stringify(next, null, 2)}\n`);
    log(`feed: fetched ${items.length} posts from ${url}; snapshot ${changed ? 'updated' : 'unchanged'}`);
    return { items, total: items.length, date: next.fetchedAt, stale: false };
  } catch (err) {
    return fromSnapshot(`fetch failed: ${err.message}`);
  }
}

/** Everything derived from projects.json lives here so templates never count by hand. */
export function deriveModel(site, projects, feed) {
  const counts = { all: projects.length };
  for (const c of CATEGORIES) counts[c] = projects.filter((p) => p.category === c).length;
  const live = projects.filter((p) => p.category === 'live');
  const derived = {
    'projects.live': () => ({ count: live.length, data: live.map((p) => ({ name: p.name, url: p.links.live })) }),
    writing: (e) => ({ source: site.rss.url, data: feed.items.slice(0, e.limit).map((x) => ({ title: x.title, published: isoDay(x.published) })) }),
  };
  const endpoints = site.playground.endpoints.map((e) => {
    const body = e.derive ? derived[e.derive](e) : e.body;
    if (!body) throw new Error(`playground endpoint ${e.id} has no body`);
    return { ...e, body, html: jsonHtml(body, e.http) };
  });
  const metric = (m) => {
    if (!m.derive) return m.value;
    if (m.derive === 'projects.live') return String(live.length);
    throw new Error(`unknown metric source ${m.derive}`);
  };
  return { projects, counts, endpoints, metric, pages: projects.filter((p) => p.page) };
}

function headersFile(scriptHashes) {
  const csp = [
    "default-src 'self'",
    `script-src 'self' ${scriptHashes.map((h) => `'sha256-${h}'`).join(' ')}`,
    "style-src 'self'", "img-src 'self' data:", "font-src 'self'", "connect-src 'none'",
    "base-uri 'self'", "form-action 'none'", "frame-ancestors 'none'", "object-src 'none'",
  ].join('; ');
  return `/*
  Content-Security-Policy: ${csp}
  Strict-Transport-Security: max-age=31536000
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=()
  Cross-Origin-Opener-Policy: same-origin

/assets/*
  Cache-Control: public, max-age=31536000, immutable

/assets/fonts/*
  ! Cache-Control
  Cache-Control: public, max-age=2592000
`;
}

export async function build(opts = {}) {
  const root = opts.root ?? ROOT;
  const out = opts.out ?? join(root, 'dist');
  const log = opts.log ?? console.log;
  const now = opts.now ?? new Date();
  const offline = opts.offline ?? process.env.RSS_OFFLINE === '1';
  const src = join(root, 'src');

  const site = await readJson(join(src, 'data', 'site.json'));
  const projects = await readJson(join(src, 'data', 'projects.json'));
  validate(site, projects);
  const resume = await readJson(join(src, 'data', 'resume.json'));
  validateResume(resume, projects);
  const feed = await loadFeed({ site, snapshotPath: join(src, 'data', 'rss-snapshot.json'), offline, rssUrl: opts.rssUrl ?? process.env.RSS_URL, now, log });
  const model = deriveModel(site, projects, feed);

  const figures = {};
  for (const f of await readdir(join(src, 'figures'))) if (f.endsWith('.svg')) figures[f.slice(0, -4)] = await readFile(join(src, 'figures', f), 'utf8');
  for (const p of model.pages) for (const s of p.page.sections) if (s.figure && !figures[s.figure]) throw new Error(`${p.slug}: figure "${s.figure}" not found in src/figures`);

  await rm(out, { recursive: true, force: true });
  await mkdir(join(out, 'assets', 'fonts'), { recursive: true });

  // fingerprinted CSS/JS so they can be cached as immutable
  const assets = {};
  for (const [kind, file] of [['css', 'site.css'], ['js', 'site.js']]) {
    const buf = await readFile(join(src, 'assets', file));
    const name = file.replace(/\.(css|js)$/, `.${sha(buf).slice(0, 10)}.$1`);
    await writeFile(join(out, 'assets', name), buf);
    assets[kind] = `/assets/${name}`;
  }
  for (const f of FONTS) await copyFile(join(src, 'assets', 'fonts', f), join(out, 'assets', 'fonts', f));
  for (const f of await readdir(join(src, 'static'))) await copyFile(join(src, 'static', f), join(out, f));

  const write = async (rel, html) => { await mkdir(dirname(join(out, rel)), { recursive: true }); await writeFile(join(out, rel), html); };
  await write('index.html', homePage({ site, assets, model, feed }));
  for (const p of model.pages) await write(`projects/${p.slug}/index.html`, projectPage({ site, assets, project: p, figures }));
  await write('resume/index.html', resumePage({ site, assets, resume, projects }));
  await write('404.html', notFoundPage({ site, assets }));

  const urls = [`${site.origin}/`, `${site.origin}/resume/`, ...model.pages.map((p) => pageUrl(site, p.slug))];
  await write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${u}</loc></url>`).join('\n')}\n</urlset>\n`);
  await write('robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${site.origin}/sitemap.xml\n`);
  const scriptHash = sha(THEME_SCRIPT, 'base64');
  await write('_headers', headersFile([scriptHash]));

  const summary = {
    projects: model.counts, pages: 1 + 1 + model.pages.length + 1, caseStudies: model.pages.map((p) => p.slug),
    sitemapUrls: urls.length, feed: { stale: feed.stale, date: feed.date, shown: Math.min(site.rss.show, feed.items.length), total: feed.total },
    scriptHash, assets,
  };
  log(`build: ${summary.pages} pages (home, resume, ${model.pages.length} case studies, 404) · projects all=${model.counts.all} live=${model.counts.live} nda=${model.counts.nda} oss=${model.counts.oss} · sitemap ${urls.length} URLs`);
  log(`build: writing ${summary.feed.shown} of ${summary.feed.total} posts (${feed.stale ? 'snapshot' : 'live'} ${feed.date}) · CSP script hash sha256-${scriptHash}`);
  log(`build: output ${out}`);
  return summary;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  build().catch((err) => { console.error(`build failed: ${err.message}`); process.exit(1); });
}
