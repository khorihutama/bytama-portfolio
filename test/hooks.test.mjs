import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { commitMessageProblems } from '../scripts/lib/rules.mjs';
import { ROOT } from './helpers.mjs';

const banned = ['d', 'e', 'x', 'a'].join('');

test('commit message rules', () => {
  assert.deepEqual(commitMessageProblems('feat(build): add sitemap\n\nBody text.\n'), []);
  assert.deepEqual(commitMessageProblems('docs: describe the RSS fallback\n# comment lines are ignored\n'), []);
  assert.ok(commitMessageProblems('added stuff').length, 'non-semantic subject');
  assert.ok(commitMessageProblems('feat: x\n\nCo-authored-by: Someone <a@b.c>').length, 'co-author trailer');
  assert.ok(commitMessageProblems('feat: x\n\nSigned-off-by: openbot <bot@x>').length, 'bot sign-off');
  assert.ok(commitMessageProblems('feat: x\n\nGenerated with Claude Code').length, 'generated-with trailer');
  assert.ok(commitMessageProblems(`feat: port ${banned.toUpperCase()}-wfh notes`).length, 'banned name');
});

test('commit-msg hook script exits 1 on a bad message and 0 on a good one', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'hook-'));
  try {
    const run = async (msg) => {
      const f = join(dir, 'MSG');
      await writeFile(f, msg);
      return spawnSync(process.execPath, [join(ROOT, 'scripts/hooks/commit-msg.mjs'), f], { encoding: 'utf8' }).status;
    };
    assert.equal(await run('fix(check): count sitemap URLs\n'), 0);
    assert.equal(await run('fix: x\n\nCo-authored-by: Bot <bot@example.com>\n'), 1);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
