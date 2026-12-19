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

// GIFT-4 (ruling 29): the tag scaled up so that it and its bow fill about 85% of the card's height (S, the
// tag's scale against GIFT-3's 250 × 300), "A STORY FOR YOU" set larger and centred in the tag's body
// below the hole, the hairline under it. The bow, the ground and the wordmark kept; the wordmark moves to
// the lower left, since a tag that tall leaves no room under it. A tag body alone at 85% (535px) would put
// the bow 110px above it, 645px in all: more than the card has.
const S = Number(process.env.GIFT_TAG_SCALE || 1.5);
const W = 250 * S, H = 300 * S;            // the tag
const HOLE = 30 * S;                       // the hole's centre, from the tag's top
const TOP = Number(process.env.GIFT_TAG_TOP || 92);   // the tag's top edge on the card
const CX = Number(process.env.GIFT_TAG_CX || 640);    // the tag's centre line
const EYE = Number(process.env.GIFT_EYEBROW_PX || 52);
const px = (n) => `${Math.round(n * 100) / 100}px`;
const cut = (c) => `polygon(${px(c)} 0,calc(100% - ${px(c)}) 0,100% ${px(c)},100% 100%,0 100%,0 ${px(c)})`;

const html = `<!doctype html><html><head><meta charset="utf-8">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Cinzel:wght@600&family=Cormorant+Garamond:ital,wght@0,600;1,500&display=block">
<style>
html,body{margin:0}
body{width:1200px;height:630px;overflow:hidden;background:#0c0918;position:relative;font-family:'Cormorant Garamond',Georgia,serif}
.glow{position:absolute;left:${px(CX)};top:${px(TOP + H / 2)};width:${px(760 * S * 0.9)};height:${px(760 * S * 0.9)};transform:translate(-50%,-50%);background:radial-gradient(circle,rgba(201,168,76,0.20),rgba(201,168,76,0) 60%)}
.violet{position:absolute;left:600px;bottom:-330px;width:1300px;height:640px;transform:translateX(-50%);background:radial-gradient(ellipse,rgba(107,47,173,0.34),rgba(107,47,173,0) 65%)}
.wrap{position:absolute;left:${px(CX - W / 2)};top:${px(TOP)};width:${px(W)};transform:rotate(-4deg);transform-origin:${px(W / 2)} ${px(HOLE)}}
.cut{clip-path:${cut(42 * S)}}
.outer{background:linear-gradient(180deg,#f7f2ea,#ece4d3);padding:${px(8 * S)};height:${px(H)};box-sizing:border-box;box-shadow:0 22px 50px rgba(0,0,0,0.45)}
.line{background:#9a7b35;padding:1px;height:100%;box-sizing:border-box;clip-path:${cut(38 * S)}}
.inner{background:linear-gradient(180deg,#f6f0e6,#ece4d3);height:100%;box-sizing:border-box;padding:${px(HOLE + 7.5 * S)} ${px(14 * S)} 0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;clip-path:${cut(37 * S)}}
.eyebrow{margin:0;font-family:'Cinzel',Georgia,serif;font-weight:600;font-size:${px(EYE)};letter-spacing:0.12em;line-height:1.32;color:#6b5520;padding-left:0.12em}
.rule{display:block;width:${px(72 * S)};height:${px(Math.max(1, 1.2 * S))};background:#9a7b35;margin:${px(EYE * 0.62)} auto 0}
.deco{position:absolute;left:0;top:${px(-78 * S)};width:${px(W)};height:${px(124 * S)};overflow:visible}
.brand{position:absolute;left:56px;bottom:44px;display:flex;align-items:center;gap:14px}
.brand span{font-family:'Cinzel',Georgia,serif;font-weight:600;font-size:22px;letter-spacing:0.22em;color:#cfc6b6;line-height:1.5}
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
<div class="brand"><img src="${mark}" width="34" height="36" alt="" style="object-fit:contain"><span>CALVARY<br>SCRIBBLINGS</span></div>
</body></html>`;

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  await page.setContent(html, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  // the measurements the report quotes: the tag and its bow, the tag's body, the words, the hairline
  const m = await page.evaluate(() => {
    const r = (sel) => { const b = document.querySelector(sel).getBoundingClientRect(); return { top: b.top, bottom: b.bottom, left: b.left, right: b.right, height: b.height, width: b.width }; };
    const loops = [...document.querySelectorAll('.deco path')].map((p) => p.getBoundingClientRect());
    return { outer: r('.outer'), deco: { top: Math.min(...loops.map((b) => b.top)) }, eyebrow: r('.eyebrow'), rule: r('.rule'), brand: r('.brand'),
      hole: (() => { const b = document.querySelector('.deco circle').getBoundingClientRect(); return { cy: (b.top + b.bottom) / 2, bottom: b.bottom }; })() };
  });
  console.log(JSON.stringify(m));
  await page.screenshot({ path: process.env.GIFT_SHARE_OUT || OUT, type: 'png' });
  console.log(`wrote ${process.env.GIFT_SHARE_OUT || OUT}`);
} finally {
  await browser.close();
}
