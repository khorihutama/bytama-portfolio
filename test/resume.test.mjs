// /resume/ is generated from src/data/resume.json; project links come from projects.json.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { validateResume } from '../scripts/build.mjs';
import { check } from '../scripts/check.mjs';
import { PRIVATE } from '../scripts/lib/rules.mjs';
import { sandbox, buildIn, read, readJson, writeJson, ROOT } from './helpers.mjs';

test('resume page: indexed, one h1, canonical, JSON-LD, CSP-safe print button', async () => {
  const box = await sandbox();
  try {
    await buildIn(box);
    const html = await read(join(box.dist, 'resume/index.html'));
    const resume = await readJson(join(box.root, 'src/data/resume.json'));
    assert.equal((html.match(/<h1[\s>]/g) || []).length, 1);
    assert.match(html, /<link rel="canonical" href="https:\/\/bytama\.my\.id\/resume\/">/);
    assert.match(html, /<meta property="og:url" content="https:\/\/bytama\.my\.id\/resume\/">/);
    assert.match(html, /<meta property="og:image" content="https:\/\/bytama\.my\.id\/og\.png">/);
    assert.doesNotMatch(html, /noindex|\sstyle="|\son[a-z]+="|<style/i);
    assert.match(html, /<button class="btn primary" type="button" data-print hidden>Print \/ Save PDF<\/button>/);
    const ld = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
    assert.equal(ld['@graph'][0]['@type'], 'ProfilePage');
    assert.equal(ld['@graph'][0].mainEntity.name, resume.name);
    for (const x of resume.experience) assert.ok(html.includes(`${x.title} — ${x.org}`), x.title);
    assert.match(html, /href="mailto:khori@bytama\.my\.id"/);
    assert.match(await read(join(box.dist, 'sitemap.xml')), /<loc>https:\/\/bytama\.my\.id\/resume\/<\/loc>/);
    assert.match(await read(join(box.dist, 'index.html')), /href="https:\/\/bytama\.my\.id\/resume\/">Resume</);
  } finally { await box.cleanup(); }
});

test('resume project links follow projects.json (single source)', async () => {
  const box = await sandbox();
  try {
    const file = join(box.root, 'src/data/projects.json');
    const projects = await readJson(file);
    projects.find((p) => p.slug === 'viewfinder-go').links.repos[0].url = 'https://github.com/example/viewfinder-moved';
    await writeJson(file, projects);
    await buildIn(box);
    assert.match(await read(join(box.dist, 'resume/index.html')), /href="https:\/\/github\.com\/example\/viewfinder-moved"/);
  } finally { await box.cleanup(); }
});

test('resume data in the repo has no private details', async () => {
  const text = await read(join(ROOT, 'src/data/resume.json'));
  for (const { what, re } of PRIVATE) assert.doesNotMatch(text, re, what);
});

test('validateResume rejects unknown projects and missing sections', async () => {
  const projects = await readJson(join(ROOT, 'src/data/projects.json'));
  const resume = await readJson(join(ROOT, 'src/data/resume.json'));
  assert.doesNotThrow(() => validateResume(resume, projects));
  assert.throws(() => validateResume({ ...resume, projects: [{ slug: 'nope', name: 'x', meta: 'x', bullets: [] }] }, projects), /not in projects\.json/);
  assert.throws(() => validateResume({ ...resume, summary: '' }, projects), /resume\.summary missing/);
});

// every private-detail rule must fail the check, in data and in build output
const j = (...p) => p.join('');
const leaks = [
  ['phone with +62', j('+', '62 812 0000 0000'), /phone number/],
  ['phone starting 08', j('0', '812-0000-0000'), /phone number/],
  ['phone starting 628', j('6', '28120000000'), /phone number/],
  ['personal Gmail', j('someone', '@', 'gmail.com'), /Gmail/],
  ['Google Drive link', j('https://drive', '.google', '.com/file/d/x'), /Google Drive/],
  ['resume placeholder', j('YOUR', '_DRIVE_PDF', '_LINK'), /placeholder/],
  ['former vendor name', j('Migrated from A', 'mity'), /vendor/],
];
for (const [name, value, expect] of leaks) {
  test(`check fails: ${name} in resume.json`, async () => {
    const box = await sandbox();
    try {
      await buildIn(box);
      const file = join(box.root, 'src/data/resume.json');
      const r = await readJson(file);
      r.summary += ` ${value}`;
      await writeJson(file, r);
      const { errors } = await check({ root: box.root, dist: box.dist, git: false });
      assert.ok(errors.some((e) => expect.test(e) && e.includes('resume.json')), errors.join('\n'));
    } finally { await box.cleanup(); }
  });
}

test('check fails: private detail in dist and a resume without the print button', async () => {
  const box = await sandbox();
  try {
    await buildIn(box);
    const f = join(box.dist, 'resume/index.html');
    const { writeFile } = await import('node:fs/promises');
    await writeFile(f, (await read(f)).replace('data-print hidden', 'hidden').replace('</main>', `<p>${j('+', '62 812 0000 0000')}</p></main>`));
    const { errors } = await check({ root: box.root, dist: box.dist, git: false });
    assert.ok(errors.some((e) => /phone number found in dist\/resume\/index\.html/.test(e)), errors.join('\n'));
    assert.ok(errors.some((e) => /data-print/.test(e)), errors.join('\n'));
  } finally { await box.cleanup(); }
});
