import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { existsSync } from 'node:fs';
import { check } from '../scripts/check.mjs';
import { sandbox, buildIn, read, readJson, ROOT } from './helpers.mjs';

test('offline build (RSS_OFFLINE) uses the dated snapshot, shows #feed-stale, and passes every check', async () => {
  const box = await sandbox();
  try {
    const snap = await readJson(join(box.root, 'src/data/rss-snapshot.json'));
    const summary = await buildIn(box, { offline: true });
    assert.equal(summary.feed.stale, true);
    const home = await read(join(box.dist, 'index.html'));
    assert.match(home, /<p class="feed-stale" id="feed-stale" role="status">/);
    assert.match(home, new RegExp(`<time datetime="${snap.fetchedAt}">`));
    assert.match(home, /href="https:\/\/blog\.bytama\.my\.id\/">Read the latest posts/);
    assert.equal((home.match(/<article class="card post">/g) || []).length, 4);
    const res = await check({ root: box.root, dist: box.dist, git: false });
    assert.deepEqual(res.errors, []);
  } finally { await box.cleanup(); }
});

test('RSS_OFFLINE=1 from the environment is honoured', async () => {
  const box = await sandbox();
  const prev = process.env.RSS_OFFLINE;
  process.env.RSS_OFFLINE = '1';
  try {
    const { build } = await import('../scripts/build.mjs');
    const s = await build({ root: box.root, out: box.dist, log: () => {}, rssUrl: 'http://127.0.0.1:9/never-called.xml' });
    assert.equal(s.feed.stale, true);
  } finally {
    if (prev === undefined) delete process.env.RSS_OFFLINE; else process.env.RSS_OFFLINE = prev;
    await box.cleanup();
  }
});

test('online build renders the 4 newest posts in feed order and refreshes the snapshot', async () => {
  const xml = await read(join(ROOT, 'test/fixtures/feed.xml'));
  const server = createServer((_, res) => { res.writeHead(200, { 'content-type': 'application/rss+xml' }); res.end(xml); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const box = await sandbox();
  try {
    const url = `http://127.0.0.1:${server.address().port}/rss.xml`;
    const s = await buildIn(box, { offline: false, rssUrl: url, now: new Date('2026-12-01T00:00:00Z') });
    assert.equal(s.feed.stale, false);
    const home = await read(join(box.dist, 'index.html'));
    assert.doesNotMatch(home, /id="feed-stale"/);
    const titles = [...home.matchAll(/<article class="card post">[\s\S]*?<a href="[^"]+">([^<]+)<\/a>/g)].map((m) => m[1]);
    assert.deepEqual(titles, ['Fixture post one &amp; friends', 'Fixture post two &lt;with&gt; CDATA', 'Fixture post three', 'Fixture post four']);
    assert.match(home, /4 of 5 posts · fetched 1 Dec 2026/);
    // playground sample follows the same feed
    assert.match(home, /<template id="t-writing"[\s\S]*Fixture post one[\s\S]*Fixture post two[\s\S]*?<\/template>/);
    const snap = await readJson(join(box.root, 'src/data/rss-snapshot.json'));
    assert.equal(snap.fetchedAt, '2026-12-01');
    assert.equal(snap.total, 5);
  } finally { server.close(); await box.cleanup(); }
});

test('a failing feed (HTTP 500 or unreachable) never fails the build', async () => {
  const server = createServer((_, res) => { res.writeHead(500); res.end('boom'); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const box = await sandbox();
  try {
    for (const url of [`http://127.0.0.1:${server.address().port}/rss.xml`, 'http://127.0.0.1:9/rss.xml']) {
      const s = await buildIn(box, { offline: false, rssUrl: url });
      assert.equal(s.feed.stale, true, url);
      assert.match(await read(join(box.dist, 'index.html')), /id="feed-stale"/);
    }
  } finally { server.close(); await box.cleanup(); }
});

test('build output has the expected files and pages', async () => {
  const box = await sandbox();
  try {
    await buildIn(box);
    for (const f of ['index.html', 'resume/index.html', '404.html', 'og.png', '_headers', 'robots.txt', 'sitemap.xml', 'favicon.svg']) {
      assert.ok(existsSync(join(box.dist, f)), f);
    }
    const headers = await read(join(box.dist, '_headers'));
    assert.match(headers, /script-src 'self' 'sha256-[A-Za-z0-9+/=]{44}'; style-src 'self'/);
    assert.doesNotMatch(headers, /includeSubDomains/, 'HSTS must not cover other subdomains of bytama.my.id');
    assert.ok(headers.includes('/assets/fonts/*\n  ! Cache-Control\n  Cache-Control: public, max-age=2592000\n'), 'font block detaches the inherited Cache-Control');
  } finally { await box.cleanup(); }
});
