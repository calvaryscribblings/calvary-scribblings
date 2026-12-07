// FTO-1 — the Fifty to One share image (ruling 67): a 1200 x 630 PNG for link previews, built
// from the hero (both logos, A DEBUT NOVEL COMPETITION, the FIFTY TO ONE wordmark, SUBMISSIONS
// 5–11 JANUARY 2027, the laurels, the cream ground). Rendered once and committed as
// public/fifty-to-one-share.png; app/fifty-to-one/page.js points Open Graph and Twitter at it.
//
//   node scripts/fifty-to-one/share-image.mjs
//
// It draws with Chromium (Playwright's own), from the logos already in public/fifty-to-one-assets
// and the same three families the page uses, fetched from Google Fonts. Nothing else leaves the
// machine: every other request is refused. No database, no Storage.

import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const ASSETS = join(ROOT, 'public', 'fifty-to-one-assets');
const OUT = join(ROOT, 'public', 'fifty-to-one-share.png');
const IMAGES = JSON.parse(readFileSync(join(ROOT, 'app', 'lib', 'fiftyToOneImages.json'), 'utf8'));

const largest = (name) => {
  const w = IMAGES.logos[name].widths.at(-1);
  return `data:image/webp;base64,${readFileSync(join(ASSETS, `${name}-w${w}.webp`)).toString('base64')}`;
};

const LEAVES = [
  [42.9, 35.9, 17.8, 6.8, 66.6], [86.7, 27.4, 16.9, 6.5, -22.6], [108.9, 68.7, 15.9, 6.2, 79.7],
  [155.3, 74.1, 15.0, 5.8, -10.6], [174.5, 119.5, 14.1, 5.5, 90.5], [221.4, 138.5, 13.2, 5.2, -1.1],
  [239.5, 188.9, 12.2, 4.8, 98.8], [280.2, 213.3, 11.5, 4.6, 5.7],
];
const laurel = (side) => `<svg class="laurel ${side}" viewBox="0 0 300 260"><path d="M0 10 Q150 40 285 235" fill="none" stroke="#CDBBE3" stroke-width="3" stroke-linecap="round"/>${
  LEAVES.map(([cx, cy, rx, ry, r]) => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" transform="rotate(${r} ${cx} ${cy})" fill="#D9CCEA"/>`).join('')}</svg>`;

const HTML = `<!doctype html><html><head><meta charset="utf-8">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Archivo+Black&family=Cinzel:wght@700&family=Cormorant+Garamond:wght@600&display=block">
<style>
*{box-sizing:border-box}html,body{margin:0}
body{width:1200px;height:630px;overflow:hidden;background:#F5F0E8;position:relative;font-family:'Cormorant Garamond',Georgia,serif}
.laurel{position:absolute;top:-14px;width:330px;height:auto}.left{left:-24px}.right{right:-24px;transform:scaleX(-1)}
.inner{position:relative;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center}
.logos{display:flex;align-items:center;gap:26px}.cs{height:104px}.linea{height:80px}
.x{font-size:32px;font-weight:600;color:#6B2FAD;line-height:1}
.tag{margin:0;font-family:'Cinzel',Georgia,serif;font-weight:700;font-size:26px;line-height:1.25;letter-spacing:.08em;color:#3D1470}
.t1{margin-top:30px}.t2{margin-top:26px}
h1{margin:12px 0 0;font-family:'Archivo Black','Arial Black',sans-serif;font-weight:400;font-size:118px;line-height:.96;letter-spacing:-1px;color:#5B23A0;
text-shadow:1px 1px 0 #2A0B4F,2px 2px 0 #2A0B4F,3px 3px 0 #2A0B4F,4px 4px 0 #2A0B4F,5px 5px 0 #2A0B4F,6px 6px 0 #2A0B4F,9px 12px 16px rgba(42,11,79,.22)}
</style></head><body>
${laurel('left')}${laurel('right')}
<div class="inner">
<div class="logos"><img class="cs" src="${largest('calvary-scribblings-logo')}"><span class="x">×</span><img class="linea" src="${largest('linea-house-publishing-logo')}"></div>
<p class="tag t1">A DEBUT NOVEL COMPETITION</p>
<h1>FIFTY<br>TO ONE</h1>
<p class="tag t2">SUBMISSIONS 5–11 JANUARY 2027</p>
</div></body></html>`;

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  await page.route('**/*', (route) => {
    const host = new URL(route.request().url()).hostname;
    return host === 'fonts.googleapis.com' || host === 'fonts.gstatic.com' ? route.continue() : route.abort();
  });
  await page.setContent(HTML, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  const missing = await page.evaluate(() => ['Archivo Black', 'Cinzel', 'Cormorant Garamond']
    .filter((f) => !document.fonts.check(`40px "${f}"`)));
  if (missing.length) throw new Error(`fonts not loaded: ${missing.join(', ')}`);
  await page.screenshot({ path: OUT, type: 'png', clip: { x: 0, y: 0, width: 1200, height: 630 } });
  console.log('[fifty-to-one share] wrote public/fifty-to-one-share.png (1200 x 630)');
} finally {
  await browser.close();
}
