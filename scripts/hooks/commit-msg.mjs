#!/usr/bin/env node
// commit-msg hook: rejects non-semantic subjects, co-author/bot trailers, and banned names.
// Installed into .git/hooks/commit-msg by `npm run hooks`.
import { readFileSync } from 'node:fs';
import { commitMessageProblems } from '../lib/rules.mjs';

const file = process.argv[2];
if (!file) { console.error('commit-msg: missing message file argument'); process.exit(1); }
const problems = commitMessageProblems(readFileSync(file, 'utf8'));
if (problems.length) {
  console.error(`commit rejected:\n  - ${problems.join('\n  - ')}`);
  process.exit(1);
}
