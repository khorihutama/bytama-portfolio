#!/usr/bin/env node
// Regenerate src/static/og.png (1200x630) from site.json with a local Chrome/Edge in headless mode.
// Maintenance tool only: the build copies the committed PNG and never needs a browser.
//   node scripts/render-og.mjs            (set CHROME_PATH if the browser is not found)
import { readFile, writeFile, mkdtemp, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
import { ROOT } from './build.mjs';
import { esc } from './lib/html.mjs';
import { pngSize } from './lib/png.mjs';

const candidates = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean);
const chrome = candidates.find((p) => existsSync(p));
if (!chrome) { console.error('render-og: no Chrome/Edge found; set CHROME_PATH'); process.exit(1); }

const site = JSON.parse(await readFile(join(ROOT, 'src/data/site.json'), 'utf8'));
const font = (f) => pathToFileURL(join(ROOT, 'src/assets/fonts', f)).href;
// only values that never drift from the build: no project counts in the image
const about = site.playground.endpoints.find((e) => e.id === 'about').body;
const arr = (a) => `[${a.map((x) => `<span class="q">"${esc(x)}"</span>`).join(', ')}]`;

const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
@font-face{font-family:Inter;src:url(${font('inter-latin-var.woff2')}) format("woff2");font-weight:400 700}
@font-face{font-family:JBM;src:url(${font('jetbrains-mono-latin-var.woff2')}) format("woff2");font-weight:400 700}
*{margin:0;box-sizing:border-box}
html,body{width:1200px;height:630px;overflow:hidden;background:#0B0F14}
body{padding:48px 56px;font-family:Inter,sans-serif;color:#E7ECF2}
.win{height:534px;border:1px solid #232B35;border-radius:18px;background:#12181F;overflow:hidden;display:flex;flex-direction:column}
.bar{display:flex;align-items:center;gap:10px;padding:18px 26px;border-bottom:1px solid #232B35;font:600 22px JBM}
.bar i{width:14px;height:14px;border-radius:50%;background:#5D6A79;display:inline-block}
.bar .s{margin-left:auto;color:#4CD39C;font-weight:500;font-size:20px}
.in{padding:34px 40px;display:flex;flex-direction:column;gap:18px;flex:1}
.ey{font:500 22px JBM;color:#8592A1;display:flex;gap:14px;align-items:center}
.v{color:#7AA8FF;background:#152238;padding:3px 10px;border-radius:6px;font-weight:700}
h1{font-size:64px;line-height:1.08;font-weight:700;letter-spacing:-.02em}
.role{font:600 30px JBM;color:#7AA8FF}
.cmd{margin-top:auto;font:500 22px JBM;color:#8592A1}
.json{font:400 22px/1.5 JBM;color:#A3AFBD}
.k{color:#E0A27A}.q{color:#4CD39C}.n{color:#7AA8FF}
</style></head><body><div class="win">
<div class="bar"><i></i><i></i><i></i><span>&nbsp;${esc(site.brand)}</span><span class="s">● ${esc(site.status)}</span></div>
<div class="in">
<div class="ey"><span class="v">GET</span>/about<span>· 200 OK</span></div>
<h1>${esc(site.name)}</h1>
<div class="role">${esc(site.role)}</div>
<div class="cmd">$ curl -s ${esc(site.origin)}/about</div>
<div class="json">{ <span class="k">"focus"</span>: ${arr(about.focus)}, <span class="k">"stack"</span>: ${arr(about.stack)} }</div>
</div></div></body></html>`;

const dir = await mkdtemp(join(tmpdir(), 'og-'));
try {
  const page = join(dir, 'og.html');
  const out = join(ROOT, 'src/static/og.png');
  await writeFile(page, html);
  execFileSync(chrome, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1',
    '--window-size=1200,630', '--virtual-time-budget=3000', `--user-data-dir=${join(dir, 'profile')}`,
    `--screenshot=${out}`, pathToFileURL(page).href], { stdio: 'ignore' });
  const size = pngSize(await readFile(out));
  if (size.width !== 1200 || size.height !== 630) throw new Error(`og.png is ${size.width}x${size.height}, expected 1200x630`);
  console.log(`render-og: wrote ${out} (${size.width}x${size.height})`);
} finally {
  await rm(dir, { recursive: true, force: true });
}
