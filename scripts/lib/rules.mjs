// Shared rules for check.mjs and the commit-msg hook.

// The banned name (and its "ex-" / "-wfh" variants, which all contain it) must never appear
// in the site, code, or commit messages. It is assembled at runtime so no file here contains it.
const BANNED = ['d', 'e', 'x', 'a'].join('');
export const FORBIDDEN = new RegExp(BANNED, 'i');

// Private or retired details that must never be published (resume data and build output).
// Literals are assembled at runtime so this file does not itself contain them.
const j = (...parts) => parts.join('');
export const PRIVATE = [
  { what: 'Indonesian phone number', re: /\+62|(?<![\w-])628\d{2}|(?<![\w-])08\d{2}/ },
  { what: 'personal Gmail address', re: new RegExp(j('@', 'gmail', '\\.com'), 'i') },
  { what: 'Google Drive link', re: new RegExp(j('drive', '\\.google', '\\.com'), 'i') },
  { what: 'resume link placeholder', re: new RegExp(j('YOUR', '_DRIVE', '_PDF', '_LINK')) },
  { what: 'former messaging vendor name', re: new RegExp(j('\\bA', 'mity\\b'), 'i') },
];

// Old brand that the hub replaces.
export const OLD_BRAND = /khori\.dev/i;

// Budgets (bytes). JS is first-party JavaScript per page after gzip -9; the home page budget is the
// initial load: index.html, site.css and site.js gzipped plus both WOFF2 fonts as shipped.
export const JS_BUDGET = 20 * 1024; // must stay strictly below
export const HOME_BUDGET = 120217; // 117.4 KiB, must not exceed

// Commit messages: semantic prefix, no co-author or bot trailers.
export const SEMANTIC = /^(feat|fix|docs|style|refactor|perf|test|build|ci|chore|revert)(\([a-z0-9/._-]+\))?!?: \S/;
export const BOT_TRAILERS = [
  /^co-authored-by:/im,
  /^[a-z-]+-by:.*\b(bot|openbot|claude|anthropic|copilot|chatgpt|codex|gemini)\b/im,
  /generated (with|by) .*\b(claude|openbot|copilot|chatgpt|codex|gemini|ai)\b/i,
  /\[bot\]/i,
];

export function commitMessageProblems(message) {
  const body = message.split('\n').filter((l) => !l.startsWith('#')).join('\n').trim();
  const problems = [];
  if (!SEMANTIC.test(body.split('\n')[0] || '')) problems.push('subject must be a semantic commit, e.g. "feat(build): add sitemap"');
  if (BOT_TRAILERS.some((re) => re.test(body))) problems.push('co-author or bot attribution trailers are not allowed');
  if (FORBIDDEN.test(body)) problems.push('message contains a banned internal name');
  return problems;
}
