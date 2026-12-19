// GIFT-3 (ruling 22) — every gift link shares ONE preview: the cream gift tag on the night ground with
// "A story for you" and the Calvary Scribblings wordmark, 1200 × 630. Never a story's title.
//
//   node scripts/gifts/share-image.mjs      → public/gift-share.png
//
// Rendered once and committed, as scripts/fifty-to-one/share-image.mjs renders the competition's card:
// a headless browser draws this HTML with the house fonts from Google Fonts. Nothing else leaves the
// machine; nothing is written but the PNG.
import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const OUT = join(ROOT, 'public', 'gift-share.png');
const mark = `data:image/png;base64,${readFileSync(join(ROOT, 'public', 'cs-logo-512-v3.png')).toString('base64')}`;

const html = `<!doctype html><html><head><meta charset="utf-8">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Cinzel:wght@600&family=Cormorant+Garamond:ital,wght@0,600;1,500&display=block">
<style>
html,body{margin:0}
body{width:1200px;height:630px;overflow:hidden;background:#0c0918;position:relative;font-family:'Cormorant Garamond',Georgia,serif}
.glow{position:absolute;left:600px;top:300px;width:760px;height:760px;transform:translate(-50%,-50%);background:radial-gradient(circle,rgba(201,168,76,0.20),rgba(201,168,76,0) 60%)}
.violet{position:absolute;left:600px;bottom:-330px;width:1300px;height:640px;transform:translateX(-50%);background:radial-gradient(ellipse,rgba(107,47,173,0.34),rgba(107,47,173,0) 65%)}
.wrap{position:absolute;left:475px;top:150px;width:250px;transform:rotate(-4deg);transform-origin:125px 30px}
.cut{clip-path:polygon(42px 0,calc(100% - 42px) 0,100% 42px,100% 100%,0 100%,0 42px)}
.outer{background:linear-gradient(180deg,#f7f2ea,#ece4d3);padding:8px;height:300px;box-sizing:border-box;box-shadow:0 22px 50px rgba(0,0,0,0.45)}
.line{background:#9a7b35;padding:1px;height:284px;box-sizing:border-box;clip-path:polygon(38px 0,calc(100% - 38px) 0,100% 38px,100% 100%,0 100%,0 38px)}
.inner{background:linear-gradient(180deg,#f6f0e6,#ece4d3);height:282px;box-sizing:border-box;padding:96px 18px 0;text-align:center;clip-path:polygon(37px 0,calc(100% - 37px) 0,100% 37px,100% 100%,0 100%,0 37px)}
.eyebrow{margin:0;font-family:'Cinzel',Georgia,serif;font-weight:600;font-size:21px;letter-spacing:0.16em;line-height:1.45;color:#6b5520}
.rule{display:block;width:72px;height:1px;background:#9a7b35;margin:22px auto 0}
.deco{position:absolute;left:0;top:-78px;width:250px;height:124px;overflow:visible}
.brand{position:absolute;left:0;right:0;bottom:46px;display:flex;align-items:center;justify-content:center;gap:14px}
.brand span{font-family:'Cinzel',Georgia,serif;font-weight:600;font-size:22px;letter-spacing:0.22em;color:#cfc6b6}
</style></head><body>
<div class="glow"></div><div class="violet"></div>
<div class="wrap">
  <div class="outer cut"><div class="line"><div class="inner"><p class="eyebrow">A STORY<br>FOR YOU</p><span class="rule"></span></div></div></div>
  <svg class="deco" viewBox="0 -78 250 124">
    <circle cx="125" cy="30" r="7.5" fill="#0c0918" stroke="#c9a84c" stroke-width="2"/>
    <path d="M125 -20 C 119 0, 122 18, 123 30" fill="none" stroke="#c9a84c" stroke-width="2.6" stroke-linecap="round"/>
    <path d="M125 -20 C 131 0, 128 18, 127 30" fill="none" stroke="#b8963f" stroke-width="2.6" stroke-linecap="round"/>
    <path d="M125 -22 C 95 -62, 67 -30, 125 -22 Z" fill="none" stroke="#c9a84c" stroke-width="2.6" stroke-linejoin="round"/>
    <path d="M125 -22 C 155 -62, 183 -30, 125 -22 Z" fill="none" stroke="#c9a84c" stroke-width="2.6" stroke-linejoin="round"/>
    <path d="M123 -20 L 99 6" fill="none" stroke="#c9a84c" stroke-width="2.6" stroke-linecap="round"/>
    <path d="M127 -20 L 149 8" fill="none" stroke="#c9a84c" stroke-width="2.6" stroke-linecap="round"/>
    <circle cx="125" cy="-22" r="4.2" fill="#c9a84c"/>
  </svg>
</div>
<div class="brand"><img src="${mark}" width="34" height="36" alt="" style="object-fit:contain"><span>CALVARY SCRIBBLINGS</span></div>
</body></html>`;

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  await page.setContent(html, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: OUT, type: 'png' });
  console.log(`wrote ${OUT}`);
} finally {
  await browser.close();
}
