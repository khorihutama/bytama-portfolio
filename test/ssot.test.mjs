// Single source of truth: one edit to projects.json changes every derived place, with no drift.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { existsSync } from 'node:fs';
import { check } from '../scripts/check.mjs';
import { validate } from '../scripts/build.mjs';
import { sandbox, buildIn, read, readJson, writeJson } from './helpers.mjs';

const liveProject = {
  slug: 'example-live-app',
  category: 'live',
  catLabel: 'Live app',
  name: 'ExampleApp',
  title: 'ExampleApp — added by a test',
  summary: 'A project added only inside the test sandbox.',
  tags: ['Test'],
  links: { live: 'https://example.test/app/', github: 'https://github.com/example/app' },
  page: {
    description: 'Test case study.', ogDescription: 'Test case study.', role: '// case study · live app',
    lead: 'Lead.', schema: { type: 'SoftwareApplication', applicationCategory: 'UtilitiesApplication' },
    facts: [['Type', 'Test']],
    sections: [{ step: '01 · Problem', title: 'Problem', lead: 'Problem text.' }],
  },
};

const counts = (home) => Object.fromEntries([...home.matchAll(/data-cat="(\w+)" data-label="[^"]*">[^<]*<span class="n">(\d+)</g)].map((m) => [m[1], Number(m[2])]));

test('adding one live project to projects.json updates cards, counts, metric, playground, page, and sitemap', async () => {
  const box = await sandbox();
  try {
    await buildIn(box);
    const before = await read(join(box.dist, 'index.html'));
    const base = counts(before);

    const file = join(box.root, 'src/data/projects.json');
    const projects = await readJson(file);
    projects.push(liveProject);
    await writeJson(file, projects);
    await buildIn(box);

    const home = await read(join(box.dist, 'index.html'));
    assert.deepEqual(counts(home), { ...base, all: base.all + 1, live: base.live + 1 });
    assert.match(home, new RegExp(`<dt>Live apps</dt><dd>${base.live + 1}</dd>`));
    assert.match(home, new RegExp(`"count"</span>: <span class="n">${base.live + 1}</span>`));
    assert.match(home, /"ExampleApp"/);
    assert.match(home, /id="p-example-live-app"/);
    assert.match(home, new RegExp(`Showing ${base.all + 1} of ${base.all + 1} projects`));
    assert.ok(existsSync(join(box.dist, 'projects/example-live-app/index.html')));
    const sitemap = await read(join(box.dist, 'sitemap.xml'));
    assert.match(sitemap, /<loc>https:\/\/bytama\.my\.id\/projects\/example-live-app\/<\/loc>/);
    assert.equal((sitemap.match(/<loc>/g) || []).length, projects.filter((p) => p.page).length + 2); // home + resume + case studies
    assert.deepEqual((await check({ root: box.root, dist: box.dist, git: false })).errors, []);
  } finally { await box.cleanup(); }
});

test('adding an open-source entry updates counts but not the sitemap', async () => {
  const box = await sandbox();
  try {
    await buildIn(box);
    const base = counts(await read(join(box.dist, 'index.html')));
    const urls = ((await read(join(box.dist, 'sitemap.xml'))).match(/<loc>/g) || []).length;
    const file = join(box.root, 'src/data/projects.json');
    const projects = await readJson(file);
    projects.push({ slug: 'example-oss', category: 'oss', catLabel: 'Open source', name: 'example-oss', title: 'example-oss', summary: 'Test.', tags: [], links: { repos: [{ label: 'example-oss', url: 'https://github.com/example/oss' }] } });
    await writeJson(file, projects);
    await buildIn(box);
    const home = await read(join(box.dist, 'index.html'));
    assert.deepEqual(counts(home), { ...base, all: base.all + 1, oss: base.oss + 1 });
    assert.equal(((await read(join(box.dist, 'sitemap.xml'))).match(/<loc>/g) || []).length, urls);
    assert.deepEqual((await check({ root: box.root, dist: box.dist, git: false })).errors, []);
  } finally { await box.cleanup(); }
});

test('check catches drift when the built HTML no longer matches projects.json', async () => {
  const box = await sandbox();
  try {
    await buildIn(box);
    const file = join(box.root, 'src/data/projects.json');
    const projects = await readJson(file);
    projects.push(liveProject);
    await writeJson(file, projects); // data changed, dist not rebuilt
    const { errors } = await check({ root: box.root, dist: box.dist, git: false });
    assert.ok(errors.some((e) => /project cards/.test(e)), errors.join('\n'));
    assert.ok(errors.some((e) => /sitemap/.test(e)), errors.join('\n'));
    assert.ok(errors.some((e) => /Live apps/.test(e)), errors.join('\n'));
  } finally { await box.cleanup(); }
});

test('validate rejects bad data before anything is written', async () => {
  const box = await sandbox();
  try {
    const site = await readJson(join(box.root, 'src/data/site.json'));
    const projects = await readJson(join(box.root, 'src/data/projects.json'));
    assert.throws(() => validate(site, [...projects, projects[0]]), /duplicate slug/);
    assert.throws(() => validate(site, [{ ...projects[3], links: { github: 'https://github.com/x/y' } }]), /NDA entries must not link/);
    assert.throws(() => validate(site, [{ ...projects[0], category: 'other' }]), /category must be/);
    const nda = projects.find((p) => p.category === 'nda');
    assert.throws(() => validate(site, [{ ...nda, matrix: { domain: 'x', state: 'x', status: 'x', proof: [] } }]), /NDA entries stay out of the end-to-end matrix/);
    const withMatrix = projects.find((p) => p.matrix);
    assert.throws(() => validate(site, [{ ...withMatrix, matrix: { ...withMatrix.matrix, proof: [{ label: 'Repo', url: 'http://x' }] } }]), /labelled https links/);
  } finally { await box.cleanup(); }
});

test('the end-to-end matrix has one row per project with a matrix entry, in data order', async () => {
  const box = await sandbox();
  try {
    await buildIn(box);
    const home = await read(join(box.dist, 'index.html'));
    const projects = await readJson(join(box.root, 'src/data/projects.json'));
    const rows = [...home.matchAll(/<tr id="m-([a-z0-9-]+)">/g)].map((m) => m[1]);
    assert.deepEqual(rows, projects.filter((p) => p.matrix).map((p) => p.slug));
    for (const slug of rows) assert.match(home, new RegExp(`<th scope="row"><a href="#p-${slug}">`));
    assert.ok(!projects.some((p) => p.category === 'nda' && p.matrix));
  } finally { await box.cleanup(); }
});
