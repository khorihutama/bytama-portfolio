// Test helpers: every test builds into a throwaway copy of the repo, never into dist/ or src/.
import { mkdtemp, cp, rm, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ROOT, build } from '../scripts/build.mjs';

export { ROOT };
export const quiet = () => {};

/** Copy src/ (and package.json) into a temp root. Returns { root, dist, cleanup }. */
export async function sandbox() {
  const root = await mkdtemp(join(tmpdir(), 'bytama-test-'));
  await cp(join(ROOT, 'src'), join(root, 'src'), { recursive: true });
  await cp(join(ROOT, 'package.json'), join(root, 'package.json'));
  return { root, dist: join(root, 'dist'), cleanup: () => rm(root, { recursive: true, force: true }) };
}

export async function buildIn(box, opts = {}) {
  return build({ root: box.root, out: box.dist, offline: true, log: quiet, ...opts });
}

export const readJson = async (p) => JSON.parse(await readFile(p, 'utf8'));
export const writeJson = (p, v) => writeFile(p, `${JSON.stringify(v, null, 2)}\n`);
export const read = (p) => readFile(p, 'utf8');
