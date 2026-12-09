# bytama-portfolio

Source for **https://bytama.my.id** — the portfolio hub of Khori Hutama, Backend Engineer & AppSec Practitioner.

A static 2D site styled as a REST API console. One Node.js build script turns two JSON files into HTML, with zero npm dependencies. Output goes to `dist/`, which is ready for Cloudflare Pages.

## Requirements

- Node.js 22 or newer. Nothing to install: `package.json` has no dependencies.

## Commands

| Command | What it does |
|---|---|
| `npm run build` | Builds `dist/` from `src/`. Fetches the blog feed; if that fails, uses the saved snapshot. |
| `RSS_OFFLINE=1 npm run build` | Builds without touching the network (snapshot only). |
| `npm run check` | Checks the last build against budgets, SEO, links, and content rules. Exits 1 on any failure. |
| `npm test` | Runs the `node:test` suites. Each test builds into a temporary copy; `src/` and `dist/` are not touched. |
| `npm run serve` | Serves `dist/` on `http://127.0.0.1:8080` (`PORT` to change) with gzip, clean URLs, `404.html`, and the headers from `dist/_headers`. |
| `npm run hooks` | Installs the `commit-msg` hook into `.git/hooks`. |
| `npm run og` | Regenerates `src/static/og.png` (1200×630) with a local Chrome or Edge. Optional; the build only copies the PNG. |

Typical loop: `npm run build && npm run check && npm run serve`.

## Layout

```
src/
  data/site.json          identity, sections, metrics, playground samples, architecture diagram
  data/projects.json      every project: category, card text, links, and case-study content
  data/resume.json        resume content for /resume/ (public details only)
  data/rss-snapshot.json  last successful read of the blog feed (dated)
  figures/*.svg           diagrams used by case-study pages (no inline styles)
  assets/                 site.css, site.js, self-hosted WOFF2 fonts
  static/                 copied as-is to the site root (favicon.svg, og.png)
scripts/
  build.mjs               build pipeline; derives everything from the data files
  check.mjs               quality gate for dist/
  serve.mjs               local server that mimics Cloudflare Pages
  lib/                    templates, RSS reader, JSON highlighter, shared rules
  hooks/commit-msg.mjs    commit message rules
test/                     node:test suites and fixtures
dist/                     build output (git-ignored)
```

## One data source

`src/data/projects.json` is the only place a project is described. The build derives all of these from it:

- the project cards and the `ALL / LIVE APPS / APPSEC / NDA / OPEN SOURCE / API` filter counts
- the hero metric "Live apps" and the playground sample `GET /projects?status=live`
- the end-to-end matrix in Projects: one row per entry with a `matrix` object (domain, proof links, state, status); NDA entries cannot have one
- one case-study page at `/projects/<slug>/` for every entry that has a `page` object
- `sitemap.xml` (home, `/resume/`, and every case-study page)
- the project links on `/resume/` (the resume lists projects by `slug`)

To add a project, add one entry and rebuild. Nothing else needs editing. `npm run check` fails if the HTML and the data disagree, and `npm test` covers the add-a-project case.

Categories are `live`, `nda`, and `oss`. NDA entries must not link to code or deployments, and their case studies stay at the sanitized summary level.

## Resume

`/resume/` is built from `src/data/resume.json`, with contact links from `site.json`. It is plain, ATS-friendly HTML. The **Print / Save PDF** button (wired in `site.js`, no inline handlers) opens the browser print dialog. The print stylesheet lays the page out on A4 with a white background and hides navigation and buttons.

The resume carries public contact details only. `npm run check` fails if `src/data/` or `dist/` contains a phone number, a personal Gmail address, a Google Drive link, or a link placeholder.

## Blog feed and snapshot fallback

The Writing section shows the 4 newest posts from `https://blog.bytama.my.id/rss.xml`, in feed order.

1. On `npm run build`, the feed is fetched (8 s timeout) and parsed with a small built-in RSS reader.
2. If that works, `src/data/rss-snapshot.json` is rewritten with the posts and today's date, but only when something changed.
3. If the fetch fails (network error, timeout, non-200, unreadable XML), or `RSS_OFFLINE=1` is set, the build does **not** fail. It renders the snapshot instead. A `#feed-stale` notice appears above the posts with the snapshot date and a link to the blog.

The feed is only as fresh as the last build, so production needs a scheduled rebuild (for example a Cloudflare Pages deploy hook).

## Security headers and CSP

The build writes `dist/_headers` for Cloudflare Pages: `Content-Security-Policy`, `Strict-Transport-Security`, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, plus cache rules for `/assets/*`.

- The only inline script is the theme bootstrap in `<head>`. Its SHA-256 is computed during the build and placed in `script-src`. JSON-LD blocks are data, not script.
- There are no inline `style` attributes or `<style>` elements, so `style-src 'self'` holds. SVG colours come from classes in `site.css`.
- HSTS deliberately leaves out `includeSubDomains`, so other `bytama.my.id` subdomains are not affected.
- CSS and JS file names carry a content hash, so they can be cached as immutable.

## What `npm run check` enforces

- First-party JS per page (site.js plus inline scripts, gzip -9) is **below 20 KB**.
- Initial home-page load (HTML, CSS, and JS gzip -9, plus both WOFF2 fonts) is **at most 117.4 KB** (120,217 B).
- Every page has exactly one `<h1>`, no `noindex`, a canonical URL that matches `og:url`, and an absolute `og:image`.
- No broken internal links, missing `#fragments`, missing assets, inline styles, or inline handlers.
- `og.png` is 1200×630, and `_headers`, `robots.txt`, and `sitemap.xml` exist and are consistent.
- Project counts, the hero metric, the playground sample, the case-study pages, and the sitemap all match `projects.json`.
- Banned internal names are absent from `src/`, `scripts/`, `test/`, `dist/`, `README.md`, and the git log; the old brand is absent from `dist/`.

## Commits

Semantic commit messages in English (`feat(build): …`, `fix: …`, `docs: …`). The `commit-msg` hook rejects messages that are not semantic, messages with `Co-authored-by` or bot trailers, and messages with banned names.
