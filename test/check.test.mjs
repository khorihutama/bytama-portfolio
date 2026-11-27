// Every gate in check.mjs must actually fail when its rule is broken.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { readdir, writeFile, rm, readFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { check } from '../scripts/check.mjs';
import { sandbox, buildIn, read } from './helpers.mjs';

const banned = ['d', 'e', 'x', 'a'].join('');

async function broken(name, mutate, expect) {
  test(`check fails: ${name}`, async () => {
    const box = await sandbox();
    try {
      await buildIn(box);
      await mutate(box);
      const { errors } = await check({ root: box.root, dist: box.dist, git: false });
      assert.ok(errors.some((e) => expect.test(e)), `expected ${expect} in:\n${errors.join('\n')}`);
    } finally { await box.cleanup(); }
  });
}

const edit = async (box, rel, fn) => writeFile(join(box.dist, rel), fn(await read(join(box.dist, rel))));
const jsFile = async (box) => (await readdir(join(box.dist, 'assets'))).find((f) => f.endsWith('.js'));

test('check passes on a clean build', async () => {
  const box = await sandbox();
  try {
    await buildIn(box);
    const res = await check({ root: box.root, dist: box.dist, git: false });
    assert.deepEqual(res.errors, []);
    assert.ok(res.stats.homeBytes <= 120217);
    assert.ok(Math.max(...res.stats.jsPerPage.map((p) => p.bytes)) < 20480);
  } finally { await box.cleanup(); }
});

broken('first-party JS at or above 20 KB gzip', async (box) => {
  const f = join(box.dist, 'assets', await jsFile(box));
  await writeFile(f, `${await read(f)}\n/*${randomBytes(24000).toString('base64')}*/`);
}, /first-party JS .* budget/);

broken('home initial load above 117.4 KB', async (box) => {
  await writeFile(join(box.dist, 'assets/fonts/inter-latin-var.woff2'), randomBytes(90000));
}, /home initial load/);

broken('banned name in dist', (box) => edit(box, 'index.html', (h) => h.replace('</main>', `<p>${banned.toUpperCase()}</p></main>`)), /banned internal name/);
broken('banned name in src', (box) => writeFile(join(box.root, 'src/data/notes.txt'), `ex-${banned}`), /banned internal name found in src/);
broken('banned name in README', (box) => writeFile(join(box.root, 'README.md'), `${banned}-wfh`), /banned internal name found in README/);
broken('old brand khori.dev in dist', (box) => edit(box, '404.html', (h) => h.replace('</main>', '<p>khori.dev</p></main>')), /old brand/);
broken('two <h1> on a page', (box) => edit(box, 'projects/gaji-art/index.html', (h) => h.replace('</main>', '<h1>again</h1></main>')), /2 <h1>/);
broken('noindex on a page', (box) => edit(box, 'projects/ambulansku/index.html', (h) => h.replace('<head>', '<head><meta name="robots" content="noindex">')), /noindex/);
broken('broken internal link', (box) => edit(box, 'index.html', (h) => h.replace('</main>', '<a href="/projects/missing/">x</a></main>')), /broken link/);
broken('link to a missing #fragment', (box) => edit(box, 'index.html', (h) => h.replace('</main>', '<a href="#nowhere">x</a></main>')), /missing #nowhere/);
broken('inline style attribute', (box) => edit(box, 'index.html', (h) => h.replace('<main id="main"', '<main style="color:red" id="main"')), /inline style/);
broken('inline script not in the CSP', (box) => edit(box, 'index.html', (h) => h.replace('</body>', '<script>console.log(1)</script></body>')), /hash .* missing from _headers/);
broken('og.png with the wrong size', async (box) => {
  const png = await readFile(join(box.dist, 'og.png'));
  png.writeUInt32BE(600, 20);
  await writeFile(join(box.dist, 'og.png'), png);
}, /og\.png is 1200x600/);
broken('og.png missing', (box) => rm(join(box.dist, 'og.png')), /missing dist\/og\.png/);
broken('_headers missing', (box) => rm(join(box.dist, '_headers')), /missing dist\/_headers/);
broken('robots.txt missing', (box) => rm(join(box.dist, 'robots.txt')), /missing dist\/robots\.txt/);
broken('sitemap.xml missing', (box) => rm(join(box.dist, 'sitemap.xml')), /missing dist\/sitemap\.xml/);
broken('sitemap out of sync', (box) => edit(box, 'sitemap.xml', (x) => x.replace(/ {2}<url><loc>[^<]*gaji-art[^<]*<\/loc><\/url>\n/, '')), /sitemap has/);
broken('canonical and og:url disagree', (box) => edit(box, 'projects/gaji-art/index.html', (h) => h.replace('<meta property="og:url" content="https://bytama.my.id/projects/gaji-art/">', '<meta property="og:url" content="https://bytama.my.id/">')), /og:url/);
broken('font Cache-Control not detached', (box) => edit(box, '_headers', (h) => h.replace('  ! Cache-Control\n', '')), /conflicting Cache-Control/);
broken('wrangler.jsonc without 404-page handling', (box) => writeFile(join(box.root, 'wrangler.jsonc'), '{ "name": "x", "assets": { "directory": "./dist" } }\n'), /not_found_handling/);
broken('CSP loosened with unsafe-inline', (box) => edit(box, '_headers', (h) => h.replace("style-src 'self'", "style-src 'self' 'unsafe-inline'")), /unsafe-inline/);
