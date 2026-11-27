#!/usr/bin/env node
// Install the commit-msg hook into .git/hooks (run once after cloning: npm run hooks).
import { writeFileSync, chmodSync, existsSync, mkdirSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const dir = join(ROOT, '.git', 'hooks');
if (!existsSync(join(ROOT, '.git'))) { console.error('hooks: not a git repository'); process.exit(1); }
mkdirSync(dir, { recursive: true });
const hook = join(dir, 'commit-msg');
writeFileSync(hook, '#!/bin/sh\nexec node "$(git rev-parse --show-toplevel)/scripts/hooks/commit-msg.mjs" "$1"\n');
chmodSync(hook, 0o755);
console.log(`hooks: installed ${hook}`);
