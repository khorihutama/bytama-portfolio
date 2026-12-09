// HTML templates. Pure functions: (data) -> string. No inline style or event attributes,
// so the Content-Security-Policy can stay at style-src 'self' with one hashed inline script.
import { esc, inline, humanDate, isoDay, bareUrl, jsonLd } from './html.mjs';
import { jsonHtml } from './json-html.mjs';

// Runs before first paint to avoid a theme flash. Its SHA-256 goes into the CSP.
export const THEME_SCRIPT = "(function(){var t;try{t=localStorage.getItem('theme')}catch(e){}if(t!=='light'&&t!=='dark')t=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';var r=document.documentElement;r.setAttribute('data-theme',t);r.className+=' js';document.querySelector('meta[name=theme-color]').content=t==='dark'?'#0B0F14':'#F5F7FA'})()";

export const FONTS = ['inter-latin-var.woff2', 'jetbrains-mono-latin-var.woff2'];

const ICON_GITHUB = '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z"/></svg>';
const ICON_LINKEDIN = '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M3.6 5.4H.5V15h3.1V5.4ZM2.05 4.1a1.8 1.8 0 1 0 0-3.6 1.8 1.8 0 0 0 0 3.6ZM15.5 15h-3.1V9.9c0-1.22-.44-2.05-1.53-2.05-.83 0-1.33.56-1.55 1.1-.08.19-.1.46-.1.73V15H6.1s.04-8.66 0-9.56h3.1v1.36c.41-.64 1.15-1.54 2.8-1.54 2.04 0 3.5 1.34 3.5 4.2V15Z"/></svg>';
const THEME_BTN = '<button class="icon-btn" id="theme" type="button" hidden aria-pressed="false" aria-label="Switch to dark mode"><span aria-hidden="true">&#9790;</span></button>';

export const pageUrl = (site, slug) => `${site.origin}/projects/${slug}/`;
const personRef = (site) => ({ '@type': 'Person', name: site.name, url: `${site.origin}/` });

// ---------- shared layout ----------

function layout({ site, assets, title, description, path, ogType, ogTitle, ogDescription, ld, header, nav, body, footer, mainClass = '' }) {
  const url = site.origin + path;
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta name="theme-color" content="${site.themeColor.light}">
<link rel="canonical" href="${url}">
<meta property="og:type" content="${ogType}">
<meta property="og:site_name" content="${esc(site.brand)}">
<meta property="og:url" content="${url}">
<meta property="og:title" content="${esc(ogTitle)}">
<meta property="og:description" content="${esc(ogDescription)}">
<meta property="og:image" content="${site.origin}/og.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<link rel="alternate" type="application/rss+xml" title="bytama — blog" href="${esc(site.rss.url)}">
${FONTS.map((f) => `<link rel="preload" href="/assets/fonts/${f}" as="font" type="font/woff2" crossorigin>`).join('\n')}
<script>${THEME_SCRIPT}</script>
<link rel="stylesheet" href="${assets.css}">
<script type="application/ld+json">${jsonLd(ld)}</script>
<script src="${assets.js}" defer></script>
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<div class="progress" aria-hidden="true"></div>

<header class="titlebar">
  <div class="wrap">
    <span class="dots" aria-hidden="true"><i></i><i></i><i></i></span>
    <a class="brand" href="/">${esc(site.brand)}</a>
    <span class="spacer"></span>
${header}
  </div>
</header>

${nav}

<main id="main" class="wrap${mainClass ? ` ${mainClass}` : ''}">
${body}
</main>

<footer>
  <div class="wrap">
    <p>${esc(site.brand)} · ${esc(site.name)} · ${esc(site.role)}</p>
    <p>${footer}</p>
  </div>
</footer>
</body>
</html>
`;
}

const eyebrow = (verb, path, code) =>
  `<div class="eyebrow"><span class="verb${verb === 'POST' ? ' post' : ''}">${verb}</span><span>${esc(path)}</span><span class="code">${esc(code)}</span></div>`;

const tags = (list) => (list && list.length ? `<ul class="tags">${list.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : '');

// ---------- home ----------

function heroSection(site, model) {
  const nav = site.nav[0];
  const metrics = site.hero.metrics.map((m) => `<div><dt>${esc(m.label)}</dt><dd>${esc(model.metric(m))}</dd></div>`).join('\n        ');
  const eps = model.endpoints;
  const first = eps[0];
  const tabs = eps.map((e, i) =>
    `<button class="pg-tab" role="tab" type="button" aria-selected="${i === 0}" aria-controls="pg-out"${i ? ' tabindex="-1"' : ''} data-tpl="t-${e.id}">${esc(e.label)}</button>`).join('\n        ');
  return `<section id="about" aria-labelledby="h-about">
  ${eyebrow(nav.verb, nav.path, nav.code)}
  <div class="hero">
    <div>
      <span class="role">${esc(site.roleLine)}</span>
      <h1 id="h-about">${esc(site.hero.h1)}</h1>
      <p class="lead">${inline(site.hero.lead)}</p>
      <div class="actions">
        <a class="btn primary" href="#projects">View projects</a>
        <a class="btn" href="${esc(site.person.resume)}">Resume</a>
        <a class="btn" href="#contact">Get in touch</a>
      </div>
      <dl class="metrics">
        ${metrics}
      </dl>
    </div>

    <div class="pg" id="pg" aria-labelledby="pg-title">
      <div class="pg-head"><span id="pg-title">${esc(site.playground.title)}</span><span class="pg-note">${esc(site.playground.note)}</span></div>
      <div class="pg-tabs" role="tablist" aria-label="Sample endpoints" hidden>
        ${tabs}
      </div>
      <div class="pg-req"><code id="pg-cmd">${esc(first.cmd)}</code><button class="btn pg-run" id="pg-run" type="button" hidden>Send ↵</button></div>
<pre class="pg-out" id="pg-out" role="tabpanel" aria-labelledby="pg-title" tabindex="0">${first.html}<span class="cursor" aria-hidden="true"></span></pre>
      <div class="pg-foot"><span id="pg-status" aria-live="polite">${esc(first.status)}</span><span class="js-only">← → to switch · Enter to send</span></div>
    </div>
  </div>
</section>

${eps.map((e) => `<template id="t-${e.id}" data-cmd="${esc(e.cmd)}" data-status="${esc(e.status)}">${e.html}</template>`).join('\n')}`;
}

function experienceSection(site) {
  const n = site.nav[1];
  return `<section id="experience" aria-labelledby="h-exp">
  ${eyebrow(n.verb, n.path, n.code)}
  <h2 id="h-exp">Experience</h2>
${site.experience.map((x) => `  <article class="card">
    <div class="exp-head"><h3>${esc(x.title)}</h3><span>${esc(x.org)}</span></div>
    <ul class="log">
${x.items.map((i) => `      <li>${inline(i)}</li>`).join('\n')}
    </ul>
  </article>`).join('\n')}
</section>`;
}

function securitySection(site) {
  const n = site.nav[2], s = site.security;
  return `<section id="security" aria-labelledby="h-sec">
  ${eyebrow(n.verb, n.path, n.code)}
  <h2 id="h-sec">Security</h2>
  <p class="lead">${inline(s.lead)}</p>
  <dl class="stats">
${s.stats.map((x) => `    <div><dd>${esc(x.value)}</dd><dt>${esc(x.label)}</dt></div>`).join('\n')}
  </dl>
  <div class="grid g3">
${s.cards.map((c) => `    <article class="card">
      <h3>${esc(c.title)} <span class="badge event">${esc(c.badge)}</span></h3>
      <p>${inline(c.text)}</p>
      ${tags(c.tags)}
    </article>`).join('\n')}
  </div>
</section>`;
}

function stackSection(site) {
  const n = site.nav[3];
  return `<section id="stack" aria-labelledby="h-stack">
  ${eyebrow(n.verb, n.path, n.code)}
  <h2 id="h-stack">Stack</h2>
  <div class="grid g3">
${site.stack.map((b) => `    <div class="card stack"><h3>${esc(b.title)}</h3><ul>${b.items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul></div>`).join('\n')}
  </div>
</section>`;
}

function projectCard(p) {
  const head = [];
  if (p.category === 'oss') {
    head.push(`<h3>${p.links.repos.map((r) => `<a href="${esc(r.url)}" rel="noopener">${esc(r.label)}</a>`).join(' · ')}</h3>`);
  } else {
    const badges = (p.badges || []).map((b) => `<span class="badge event">${esc(b)}</span>`);
    if (p.category === 'nda') badges.push('<span class="badge nda">Private — NDA</span>');
    if (p.links?.live) badges.push(`<a class="badge live" href="${esc(p.links.live)}" rel="noopener">Live demo ↗</a>`);
    if (p.links?.github) badges.push(`<a class="badge code" href="${esc(p.links.github)}" rel="noopener">GitHub ↗</a>`);
    head.push(`<div class="pc-head"><h3>${esc(p.title)}</h3><div class="pc-badges">${badges.join('')}</div></div>`);
  }
  const more = p.page
    ? `\n      <div class="more"><a class="btn" href="/projects/${p.slug}/" aria-label="Read case study: ${esc(p.name)}">Read case study →</a></div>` : '';
  const note = p.ndaNote ? `\n      <p class="nda-note">${esc(p.ndaNote)}</p>` : '';
  return `    <li data-cat="${p.category}"><article class="card pc" id="p-${p.slug}">
      <span class="cat">${esc(p.catLabel)}</span>
      ${head.join('')}
      <p>${inline(p.summary)}</p>
      ${tags(p.tags)}${note}${more}
    </article></li>`;
}

// End-to-end matrix: one scannable row per public project that has a `matrix` entry.
// Stacks into labelled cards on narrow screens (CSS reads data-label), so the page never scrolls sideways.
function matrixTable(projects) {
  const rows = projects.filter((p) => p.matrix);
  if (!rows.length) return '';
  const row = (p) => {
    const m = p.matrix;
    const proof = m.proof.map((x) => `<li><a href="${esc(x.url)}" rel="noopener">${esc(x.label)} ↗</a></li>`).join('');
    return `      <tr id="m-${p.slug}">
        <th scope="row"><a href="#p-${p.slug}">${esc(p.name)}</a></th>
        <td data-label="Domain">${esc(m.domain)}</td>
        <td data-label="Proof"><ul class="proof">${proof}</ul></td>
        <td data-label="End-to-end status"><span class="badge ${m.state === 'Live' ? 'live' : 'code'}">${esc(m.state)}</span> ${esc(m.status)}</td>
      </tr>`;
  };
  return `
  <h3 class="matrix-h" id="h-matrix">End-to-end matrix</h3>
  <p class="matrix-note">What each public project proves, and how far it runs. Live demos are listed only when they answer; private NDA work has no public proof and stays in the case studies below.</p>
  <table class="matrix" aria-labelledby="h-matrix">
    <thead><tr><th scope="col">Project</th><th scope="col">Domain</th><th scope="col">Proof</th><th scope="col">End-to-end status</th></tr></thead>
    <tbody>
${rows.map(row).join('\n')}
    </tbody>
  </table>`;
}

function projectsSection(site, model) {
  const n = site.nav[4];
  const total = model.projects.length;
  const tabs = site.categories.map((c, i) =>
    `<button class="ftab" role="tab" type="button" aria-selected="${i === 0}" aria-controls="plist"${i ? ' tabindex="-1"' : ''} data-cat="${c.id}" data-label="${esc(c.label)}">${esc(c.label)} <span class="n">${model.counts[c.id]}</span></button>`).join('\n    ');
  return `<section id="projects" aria-labelledby="h-proj">
  ${eyebrow(n.verb, n.path, n.code)}
  <h2 id="h-proj">Projects</h2>
  <p class="lead">${inline(site.projectsLead)}</p>${matrixTable(model.projects)}
  <div class="filter" id="pfilter" role="tablist" aria-label="Filter projects by category" hidden>
    ${tabs}
  </div>
  <p class="fstatus" id="pstatus" aria-live="polite">Showing ${total} of ${total} projects</p>

  <ul class="plist" id="plist" data-total="${total}">
${model.projects.map(projectCard).join('\n')}
  </ul>
  <div class="empty" id="pempty" hidden><p>No projects in this category yet.</p><button class="btn" id="pall" type="button">Show all projects</button></div>
</section>`;
}

function writingSection(site, feed) {
  const n = site.nav[5];
  const shown = feed.items.slice(0, site.rss.show);
  const date = humanDate(feed.date);
  const stale = feed.stale
    ? `\n  <p class="feed-stale" id="feed-stale" role="status">The blog feed was unreachable at the last build — showing the saved snapshot from <time datetime="${isoDay(feed.date)}">${date}</time>. <a href="${esc(site.person.blog)}">Read the latest posts on blog.bytama.my.id →</a></p>` : '';
  return `<section id="writing" aria-labelledby="h-writing">
  ${eyebrow(n.verb, n.path, n.code)}
  <h2 id="h-writing">Writing</h2>
  <p class="lead">${inline(site.writingLead)}</p>${stale}
  <ul class="posts">
${shown.map((p) => `    <li><article class="card post"><time datetime="${isoDay(p.published)}">${humanDate(p.published)}</time>
      <h3><a href="${esc(p.link)}">${esc(p.title)}</a></h3>
      <p>${esc(p.description)}</p></article></li>`).join('\n')}
  </ul>
  <div class="feed-meta"><span>From rss.xml · ${shown.length} of ${feed.total} posts · ${feed.stale ? 'snapshot' : 'fetched'} ${date}</span><a class="btn" href="${esc(site.person.blog)}">All posts on the blog →</a></div>
</section>`;
}

function architectureSection(site) {
  const n = site.nav[6], a = site.architecture;
  const zones = a.zones.map((z) => `        <g class="zone"><rect x="${z.x}" y="${z.y}" width="${z.w}" height="${z.h}" rx="8"/><text x="${z.x + 8}" y="${z.y + 14}">${esc(z.label)}</text></g>`).join('\n');
  const edges = a.edges.map((e) => `        <path class="edge" data-link="${e.from} ${e.to}" d="${e.d}" marker-end="url(#ah)"/>`).join('\n');
  const nodes = a.nodes.map((x) => {
    const cls = x.kind ? ` ${x.kind}` : '';
    const bold = x.kind ? ' font-weight="700"' : '';
    return `        <g class="node${cls}" data-node="${x.id}" aria-label="${esc(x.aria)}"><rect x="${x.x}" y="${x.y}" width="${x.w}" height="48" rx="8"/><text x="${x.x + x.w / 2}" y="${x.y + 28}"${bold}>${esc(x.label)}</text></g>`;
  }).join('\n');
  const details = a.nodes.map((x) => `      <article class="nd" id="nd-${x.id}"><h3>${esc(x.title)}</h3><dl>
        <div><dt>Role</dt><dd>${inline(x.role)}</dd></div>
        <div><dt>Flow</dt><dd>${inline(x.flow)}</dd></div>
        <div><dt>Trust boundary</dt><dd><span class="zone-chip">${esc(x.zone)}</span> ${inline(x.trust)}</dd></div>
        <div><dt>Controls</dt><dd><ul>${x.controls.map((c) => `<li>${inline(c)}</li>`).join('')}</ul></dd></div></dl></article>`).join('\n');
  return `<section id="architecture" aria-labelledby="h-arch">
  ${eyebrow(n.verb, n.path, n.code)}
  <h2 id="h-arch">${esc(a.title)}</h2>
  <p class="lead">${inline(a.lead)}<span class="js-only">${esc(a.hint)}</span></p>
  <div class="arch" id="arch" data-default="${a.default}">
    <figure class="arch-svg">
      <svg viewBox="${a.viewBox}" role="group" aria-label="Architecture diagram with ${a.zones.length} trust zones">
        <defs><marker id="ah" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto"><path class="f-arrow" d="M0,0 L8,4 L0,8 Z"/></marker></defs>
${zones}
${edges}
${nodes}
      </svg>
      <figcaption class="arch-help js-only">Click or Tab to a box · arrows move · Enter selects</figcaption>
    </figure>

    <div class="card arch-detail" aria-live="polite">
      <p class="nojs-h">Components</p>
${details}
    </div>
  </div>
</section>`;
}

function contactSection(site) {
  const n = site.nav[7], p = site.person;
  return `<section id="contact" aria-labelledby="h-contact">
  ${eyebrow(n.verb, n.path, n.code)}
  <h2 id="h-contact">Get in touch</h2>
  <div class="card contact">
    <div class="contact-req">${esc(site.contact.request)}</div>
    <dl class="rows">
      <div class="row"><dt>email</dt><dd><a href="mailto:${esc(p.email)}">${esc(p.email)}</a><button class="btn copy" id="copy" type="button" data-copy="${esc(p.email)}" hidden aria-describedby="copy-live">copy</button><span class="sr" id="copy-live" aria-live="polite"></span></dd></div>
      <div class="row"><dt>github</dt><dd><a href="${esc(p.github)}" rel="me noopener">${esc(bareUrl(p.github))}</a></dd></div>
      <div class="row"><dt>linkedin</dt><dd><a href="${esc(p.linkedin)}" rel="me noopener">${esc(bareUrl(p.linkedin))}</a></dd></div>
      <div class="row"><dt>resume</dt><dd><a href="${esc(p.resume)}">${esc(bareUrl(p.resume))}</a></dd></div>
      <div class="row"><dt>blog</dt><dd><a href="${esc(p.blog)}">${esc(bareUrl(p.blog))}</a></dd></div>
    </dl>
  </div>
</section>`;
}

export function homePage({ site, assets, model, feed }) {
  const p = site.person;
  const nav = `<nav class="endpoints" aria-label="Sections">
  <ul class="ep-list">
${site.nav.map((x) => `    <li><a class="ep" href="#${x.id}"><span class="verb${x.verb === 'POST' ? ' post' : ''}">${x.verb}</span>${esc(x.path)}</a></li>`).join('\n')}
    <li><a class="ep ext" href="${esc(p.blog)}">blog ↗</a></li>
  </ul>
</nav>`;
  const header = `    <span class="status"><span class="pip" aria-hidden="true"></span>${esc(site.status)}</span>
    <a class="icon-btn" href="${esc(p.github)}" rel="me noopener" aria-label="GitHub">${ICON_GITHUB}</a>
    <a class="icon-btn" href="${esc(p.linkedin)}" rel="me noopener" aria-label="LinkedIn">${ICON_LINKEDIN}</a>
    ${THEME_BTN}`;
  const ld = {
    '@context': 'https://schema.org', '@type': 'Person', name: site.name, url: `${site.origin}/`, jobTitle: site.role,
    email: `mailto:${p.email}`, image: `${site.origin}/og.png`, sameAs: [p.github, p.linkedin, p.blog], knowsAbout: p.knowsAbout,
  };
  const body = [heroSection(site, model), experienceSection(site), securitySection(site), stackSection(site),
    projectsSection(site, model), writingSection(site, feed), architectureSection(site), contactSection(site)].join('\n\n');
  return layout({
    site, assets, title: site.home.title, description: site.home.description, path: '/', ogType: 'website',
    ogTitle: site.home.ogTitle, ogDescription: site.home.ogDescription, ld, header, nav, body,
    footer: `<a href="${esc(p.blog)}">blog</a> · <a href="${esc(p.github)}" rel="me noopener">github</a> · <a href="${esc(p.compact)}">compact version</a>`,
  });
}

// ---------- case study ----------

export function projectPage({ site, assets, project: p, figures }) {
  const pg = p.page, path = `/projects/${p.slug}/`, url = site.origin + path;
  const checked = humanDate(site.linksCheckedOn);
  const actions = [];
  if (p.links?.live) actions.push(`<a class="btn primary" href="${esc(p.links.live)}" rel="noopener">Open live app ↗</a>`);
  if (p.links?.github) actions.push(`<a class="btn" href="${esc(p.links.github)}" rel="noopener">Source on GitHub ↗</a>`);

  const sections = pg.sections.map((s, i) => {
    const id = `h-s${i + 1}`;
    let inner = '';
    if (s.lead) inner += `\n  <p class="lead">${inline(s.lead)}</p>`;
    const paras = (s.paragraphs || []).map((t) => `      <p>${inline(t)}</p>`).join('\n');
    if (s.figure) {
      inner += `\n  <div class="grid g2">\n    <div>\n${paras}\n    </div>\n    <figure class="fig flush">\n${figures[s.figure].trim()}\n    </figure>\n  </div>`;
    } else if (paras) {
      inner += `\n  <div class="prose">\n${paras}\n  </div>`;
    }
    if (s.cards) {
      inner += `\n  <div class="grid${s.cards.length > 1 ? ' g2' : ''}">\n${s.cards.map((c) => `    <article class="card">
      <h3>${esc(c.title)}</h3>
      <ul class="log">
${c.items.map((t) => `        <li>${inline(t)}</li>`).join('\n')}
      </ul>
    </article>`).join('\n')}\n  </div>`;
    }
    return `<section aria-labelledby="${id}">
  <span class="cs-step">${esc(s.step)}</span>
  <h2 id="${id}">${esc(s.title)}</h2>${inner}
</section>`;
  });

  const n = String(pg.sections.length + 1).padStart(2, '0');
  const back = `<div class="actions"><a class="btn" href="/#projects">← All projects</a><a class="btn" href="/#contact">Get in touch</a></div>`;
  if (p.category === 'nda') {
    sections.push(`<section aria-labelledby="h-conf">
  <span class="cs-step">${n} · Confidentiality</span>
  <h2 id="h-conf">What is left out</h2>
  <p class="nda-note">${esc(p.ndaNote)}</p>
  ${back}
</section>`);
  } else {
    const links = [p.links?.live, p.links?.github].filter(Boolean);
    sections.push(`<section aria-labelledby="h-links">
  <span class="cs-step">${n} · Verified links</span>
  <h2 id="h-links">Verified links</h2>
  <ul class="links card">
${links.map((u) => `    <li><a href="${esc(u)}" rel="noopener">${esc(bareUrl(u))}</a><span class="check">HTTP 200 · checked ${checked}</span></li>`).join('\n')}
  </ul>
  ${back}
</section>`);
  }

  const main = { name: p.name, description: pg.description, author: personRef(site) };
  if (pg.schema.type === 'SoftwareApplication') {
    Object.assign(main, { '@type': 'SoftwareApplication', url: p.links.live, applicationCategory: pg.schema.applicationCategory, operatingSystem: 'Web' });
  } else {
    Object.assign(main, { '@type': 'CreativeWork', url, genre: 'Case study' });
  }
  const ld = { '@context': 'https://schema.org', '@graph': [main, {
    '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: site.brand, item: `${site.origin}/` },
      { '@type': 'ListItem', position: 2, name: 'Projects', item: `${site.origin}/#projects` },
      { '@type': 'ListItem', position: 3, name: p.name, item: url },
    ] }] };

  const nav = `<nav class="endpoints" aria-label="Breadcrumb">
  <ul class="ep-list">
    <li><a class="ep" href="/#projects"><span class="verb">GET</span>← /projects</a></li>
    <li><a class="ep" aria-current="page" href="${path}"><span class="verb">GET</span>/projects/${p.slug}</a></li>
  </ul>
</nav>`;
  const intro = `<section aria-labelledby="h1">
  ${eyebrow('GET', `/projects/${p.slug}`, '200 OK')}
  <span class="role">${esc(pg.role)}</span>
  <h1 id="h1">${esc(p.title)}</h1>
  <p class="lead">${inline(pg.lead)}</p>${actions.length ? `\n  <div class="actions">\n    ${actions.join('\n    ')}\n  </div>` : ''}
  <dl class="facts">
${pg.facts.map(([k, v]) => `    <div><dt>${esc(k)}</dt><dd>${inline(v)}</dd></div>`).join('\n')}
  </dl>${p.category === 'nda' ? `\n  <p><span class="badge nda">Private — NDA</span></p>` : ''}
</section>`;
  return layout({
    site, assets, title: `${p.title} · ${site.name}`, description: pg.description, path, ogType: 'article',
    ogTitle: p.title, ogDescription: pg.ogDescription, ld, header: `    ${THEME_BTN}`, nav,
    body: [intro, ...sections].join('\n\n'),
    footer: `<a href="/">home</a> · <a href="${esc(site.person.blog)}">blog</a> · <a href="${esc(site.person.github)}" rel="me noopener">github</a>`,
  });
}

// ---------- resume ----------

const cvItem = (title, meta, bullets, extra = '') => `  <article class="cv-item">
    <div class="cv-item-head"><h3>${title}</h3><p class="cv-meta">${esc(meta)}</p></div>${bullets?.length ? `
    <ul class="log">
${bullets.map((b) => `      <li>${inline(b)}</li>`).join('\n')}
    </ul>` : ''}${extra}
  </article>`;

const cvSection = (id, title, inner) => `<section aria-labelledby="h-${id}">
  <h2 id="h-${id}">${esc(title)}</h2>
${inner}
</section>`;

/** ATS-friendly resume: plain headings and lists, printable as A4. Project links come from projects.json. */
export function resumePage({ site, assets, resume: r, projects }) {
  const path = '/resume/', url = site.origin + path, p = site.person;
  const contacts = [
    ['email', `mailto:${p.email}`, p.email],
    ['web', `${site.origin}/`, bareUrl(`${site.origin}/`)],
    ['github', p.github, bareUrl(p.github)],
    ['linkedin', p.linkedin, bareUrl(p.linkedin)],
    ['blog', p.blog, bareUrl(p.blog)],
  ];
  const projectLinks = (slug) => {
    const pr = projects.find((x) => x.slug === slug);
    const links = [];
    if (pr.links?.live) links.push(pr.links.live);
    if (pr.links?.github) links.push(pr.links.github);
    for (const repo of pr.links?.repos || []) links.push(repo.url);
    if (pr.page) links.push(`${site.origin}/projects/${pr.slug}/`);
    return `\n    <p class="cv-links">${links.map((u) => `<a href="${esc(u)}"${u.startsWith(site.origin) ? '' : ' rel="noopener"'}>${esc(bareUrl(u))}</a>`).join(' · ')}</p>`;
  };

  const head = `<section class="cv-head" aria-labelledby="h1">
  ${eyebrow('GET', '/resume', '200 OK')}
  <span class="role">// resume · updated ${humanDate(r.updated)}</span>
  <h1 id="h1">${esc(r.name)}</h1>
  <p class="cv-sub">${esc(r.alternateName)} · ${esc(r.role)}</p>
  <p class="cv-headline">${esc(r.headline)}</p>
  <ul class="cv-contact">
${contacts.map(([k, href, label]) => `    <li><span class="cv-k">${k}</span> <a href="${esc(href)}"${k === 'email' || href.startsWith(site.origin) ? '' : ' rel="me noopener"'}>${esc(label)}</a></li>`).join('\n')}
  </ul>
  <div class="actions cv-actions">
    <button class="btn primary" type="button" data-print hidden>Print / Save PDF</button>
    <a class="btn" href="/">← ${esc(site.brand)}</a>
    <a class="btn" href="/#projects">Projects</a>
  </div>
</section>`;

  const body = [
    head,
    cvSection('summary', 'Summary', `  <p class="lead">${inline(r.summary)}</p>`),
    cvSection('experience', 'Experience', r.experience.map((x) =>
      cvItem(`${esc(x.title)} — ${esc(x.org)}`, `${x.start} – ${x.end} · ${x.location}`, x.bullets)).join('\n')),
    cvSection('skills', 'Skills', `  <dl class="cv-skills">
${r.skills.map((g) => `    <div><dt>${esc(g.group)}</dt><dd>${g.items.map(esc).join(', ')}</dd></div>`).join('\n')}
  </dl>`),
    cvSection('projects', 'Projects', r.projects.map((x) => cvItem(esc(x.name), x.meta, x.bullets, projectLinks(x.slug))).join('\n')),
    cvSection('education', 'Education', r.education.map((x) => cvItem(esc(x.school), `${x.degree} · ${x.start} – ${x.end}`, [])).join('\n')),
    cvSection('certifications', 'Certifications', `  <ul class="log">
${r.certifications.map((c) => `    <li>${esc(c.issuer)} — ${esc(c.name)} (${esc(c.date)})</li>`).join('\n')}
  </ul>`),
    cvSection('languages', 'Languages', `  <ul class="log">
${r.languages.map((l) => `    <li>${esc(l.name)} — ${esc(l.level)}</li>`).join('\n')}
  </ul>`),
  ].join('\n\n');

  const person = {
    '@type': 'Person', name: r.name, alternateName: r.alternateName, jobTitle: r.role, url: `${site.origin}/`,
    email: `mailto:${p.email}`, sameAs: [p.github, p.linkedin, p.blog],
    alumniOf: r.education.map((e) => ({ '@type': 'CollegeOrUniversity', name: e.school })),
    knowsAbout: r.skills.flatMap((g) => g.items).slice(0, 20),
  };
  const ld = { '@context': 'https://schema.org', '@graph': [
    { '@type': 'ProfilePage', name: r.page.title, url, dateModified: r.updated, mainEntity: person },
    { '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: site.brand, item: `${site.origin}/` },
      { '@type': 'ListItem', position: 2, name: 'Resume', item: url },
    ] },
  ] };
  const nav = `<nav class="endpoints" aria-label="Breadcrumb">
  <ul class="ep-list">
    <li><a class="ep" href="/"><span class="verb">GET</span>← /</a></li>
    <li><a class="ep" aria-current="page" href="${path}"><span class="verb">GET</span>/resume</a></li>
  </ul>
</nav>`;
  return layout({
    site, assets, title: r.page.title, description: r.page.description, path, ogType: 'profile',
    ogTitle: `${r.name} — ${r.role}`, ogDescription: r.page.ogDescription, ld, header: `    ${THEME_BTN}`, nav, body,
    mainClass: 'cv',
    footer: `<a href="/">home</a> · <a href="${esc(p.blog)}">blog</a> · <a href="${esc(p.github)}" rel="me noopener">github</a>`,
  });
}

// ---------- 404 ----------

export function notFoundPage({ site, assets }) {
  const ld = { '@context': 'https://schema.org', '@type': 'WebPage', name: 'Not found', url: `${site.origin}/404.html` };
  const body = `<section aria-labelledby="h1">
  ${eyebrow('GET', '/…', '404 Not Found')}
  <span class="role">// no route matched</span>
  <h1 id="h1">This page does not exist.</h1>
  <p class="lead">The link may be old or mistyped. Everything on this site starts from the home page.</p>
  <div class="actions"><a class="btn primary" href="/">Go to ${esc(site.brand)}</a><a class="btn" href="/#projects">Browse projects</a></div>
</section>`;
  return layout({
    site, assets, title: `Not found · ${site.brand}`, description: 'Page not found.', path: '/404.html', ogType: 'website',
    ogTitle: `Not found · ${site.brand}`, ogDescription: 'Page not found.', ld, header: `    ${THEME_BTN}`,
    nav: '', body, footer: `<a href="/">home</a> · <a href="${esc(site.person.blog)}">blog</a>`,
  });
}
