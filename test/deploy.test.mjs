import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { parseJsonc } from '../scripts/check.mjs';
import { ROOT, read, readJson } from './helpers.mjs';

test('wrangler.jsonc serves dist/ as static assets with the 404 page', async () => {
  const cfg = parseJsonc(await read(join(ROOT, 'wrangler.jsonc')));
  assert.equal(cfg.name, 'bytama-portfolio');
  assert.match(cfg.compatibility_date, /^\d{4}-\d{2}-\d{2}$/);
  assert.deepEqual(cfg.assets, { directory: './dist', not_found_handling: '404-page' });
  assert.equal(cfg.main, undefined, 'assets-only: no Worker script');
});

test('package.json keeps zero dependencies (wrangler is not installed here)', async () => {
  const pkg = await readJson(join(ROOT, 'package.json'));
  assert.equal(pkg.dependencies, undefined);
  assert.equal(pkg.devDependencies, undefined);
});
