// GIFT-3 (ruling 22) — every gift link shares ONE preview: the cream gift tag on the night ground with
// "A story for you" and the Calvary Scribblings wordmark, 1200 × 630. Never a story's title.
//
//   node scripts/gifts/share-image.mjs      → public/gift-share.png
//
// Rendered once and committed, as scripts/fifty-to-one/share-image.mjs renders the competition's card:
// a headless browser draws this HTML with the house fonts from Google Fonts. Nothing else leaves the
// machine; nothing is written but the PNG.
import { chromium } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const OUT = join(ROOT, 'public', 'gift-share.png');
const mark = `data:image/png;base64,${readFileSync(join(ROOT, 'public', 'cs-logo-512-v3.png')).toString('base64')}`;

// GIFT-4 (ruling 29) enlarged the tag; GIFT-5b (ruling 30, Ikenna, 19 Dec 2026) sets the layout as it now
// stands. The wordmark is one line, centred under the tag: the logo at 32px, then CALVARY SCRIBBLINGS in
// Cinzel 600 at 20px, tracked 0.2em, #cfc6b6, 12px between them, 32px tall in all. An equal 32px sits
// above the bow, between the tag and the wordmark, and below the wordmark. The tag (its bow and its −4°
// turn included) is scaled to fill what is left, "A STORY FOR YOU" with it, and both the tag's bounding
// box and the wordmark are centred on x 600.
//
// THE MEASURE IS THE PIXELS. Each pass renders the card, finds the tag's and the wordmark's inked
// extents in the PNG itself (anything brighter than the night ground), and moves and scales to the
// targets; it stops when every edge is within a quarter pixel, and prints the measurements.
import sharp from 'sharp';

const CARD = { w: 1200, h: 630 };
const GAP = 32;                                 // above the bow, tag to wordmark, below the wordmark
const MARK_H = 32;                              // the wordmark's height (the logo's)
const MARK_TOP = CARD.h - GAP - MARK_H;         // 566
const TAG_TOP = GAP;                            // 32: the bow's top
const TAG_BOTTOM = MARK_TOP - GAP;              // 534: the tag's lowest corner, turned
const CENTRE = CARD.w / 2;                      // 600
const EYE_PER_S = 52 / 1.5;                     // GIFT-4's 52px at 1.5×: the words scale with the tag
const INK = 110;                                // a pixel is ink when a channel exceeds this (the ground behind the tag stays under ~80)
const MARK_INK = 85;                            // …and under the wordmark, where the ground is 65–71, so the logo's soft edges count

const px = (n) => `${Math.round(n * 1000) / 1000}px`;
const cut = (c) => `polygon(${px(c)} 0,calc(100% - ${px(c)}) 0,100% ${px(c)},100% 100%,0 100%,0 ${px(c)})`;

function html({ S, TOP, CX, DX }) {
  const W = 250 * S, H = 300 * S, HOLE = 30 * S, EYE = EYE_PER_S * S;
  return `<!doctype html><html><head><meta charset="utf-8">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Cinzel:wght@600&family=Cormorant+Garamond:ital,wght@0,600;1,500&display=block">
<style>
html,body{margin:0}
body{width:${CARD.w}px;height:${CARD.h}px;overflow:hidden;background:#0c0918;position:relative;font-family:'Cormorant Garamond',Georgia,serif}
.glow{position:absolute;left:${CENTRE}px;top:${px(TOP + H / 2)};width:${px(684 * S)};height:${px(684 * S)};transform:translate(-50%,-50%);background:radial-gradient(circle,rgba(201,168,76,0.20),rgba(201,168,76,0) 60%)}
.violet{position:absolute;left:600px;bottom:-330px;width:1300px;height:640px;transform:translateX(-50%);background:radial-gradient(ellipse,rgba(107,47,173,0.34),rgba(107,47,173,0) 65%)}
.wrap{position:absolute;left:${px(CX - W / 2)};top:${px(TOP)};width:${px(W)};transform:rotate(-4deg);transform-origin:${px(W / 2)} ${px(HOLE)}}
.cut{clip-path:${cut(42 * S)}}
.outer{background:linear-gradient(180deg,#f7f2ea,#ece4d3);padding:${px(8 * S)};height:${px(H)};box-sizing:border-box;box-shadow:0 22px 50px rgba(0,0,0,0.45)}
.line{background:#9a7b35;padding:1px;height:100%;box-sizing:border-box;clip-path:${cut(38 * S)}}
.inner{background:linear-gradient(180deg,#f6f0e6,#ece4d3);height:100%;box-sizing:border-box;padding:${px(HOLE + 7.5 * S)} ${px(14 * S)} 0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;clip-path:${cut(37 * S)}}
.eyebrow{margin:0;font-family:'Cinzel',Georgia,serif;font-weight:600;font-size:${px(EYE)};letter-spacing:0.12em;line-height:1.32;color:#6b5520;padding-left:0.12em}
.rule{display:block;width:${px(72 * S)};height:${px(Math.max(1, 1.2 * S))};background:#9a7b35;margin:${px(EYE * 0.62)} auto 0}
.deco{position:absolute;left:0;top:${px(-78 * S)};width:${px(W)};height:${px(124 * S)};overflow:visible}
.brand{position:absolute;top:${MARK_TOP}px;left:${px(CENTRE + DX)};transform:translateX(-50%);height:${MARK_H}px;display:flex;align-items:center;gap:12px;white-space:nowrap}
.brand img{height:${MARK_H}px;width:auto;display:block}
.brand span{font-family:'Cinzel',Georgia,serif;font-weight:600;font-size:20px;letter-spacing:0.2em;margin-right:-0.2em;color:#cfc6b6;line-height:${MARK_H}px}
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
<div class="brand"><img src="${mark}" alt=""><span>CALVARY SCRIBBLINGS</span></div>
</body></html>`;
}

/** The inked extent of rows [y0, y1) of the PNG, sub-pixel by coverage at each edge. */
async function inkBox(png, y0, y1, threshold = INK) {
  const { data, info } = await sharp(png).raw().toBuffer({ resolveWithObject: true });
  const ink = (x, y) => { const i = (y * info.width + x) * info.channels; return Math.max(data[i], data[i + 1], data[i + 2]) > threshold; };
  let top = null, bottom = null, left = info.width, right = -1;
  for (let y = y0; y < y1; y++) {
    for (let x = 0; x < info.width; x++) {
      if (!ink(x, y)) continue;
      if (top === null) top = y;
      bottom = y + 1;
      if (x < left) left = x;
      if (x + 1 > right) right = x + 1;
    }
  }
  return { top, bottom, left, right, cx: (left + right) / 2, height: bottom - top };
}

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: CARD.w, height: CARD.h }, deviceScaleFactor: 1 });
  let p = { S: 1.43, TOP: 105, CX: CENTRE, DX: 0 };
  let tag, mark, png;
  for (let pass = 1; pass <= 12; pass++) {
    await page.setContent(html(p), { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    png = await page.screenshot({ type: 'png' });
    tag = await inkBox(png, 0, MARK_TOP - 4);
    mark = await inkBox(png, MARK_TOP - 2, CARD.h, MARK_INK);
    const off = Math.max(Math.abs(tag.top - TAG_TOP), Math.abs(tag.bottom - TAG_BOTTOM), Math.abs(tag.cx - CENTRE), Math.abs(mark.cx - CENTRE));
    console.log(`pass ${pass}: S ${p.S.toFixed(4)} tag ${tag.top}–${tag.bottom} centre ${tag.cx} · wordmark ${mark.top}–${mark.bottom} centre ${mark.cx} · worst ${off}`);
    if (off <= 0.5) break;
    // the height scales with S; then the box is moved to its top and its centre line
    p = { ...p, S: p.S * (TAG_BOTTOM - TAG_TOP) / tag.height };
    p.TOP += TAG_TOP - tag.top;
    p.CX += CENTRE - tag.cx;
    p.DX += CENTRE - mark.cx;
  }
  const box = await page.evaluate(() => { const r = (q) => { const b = document.querySelector(q).getBoundingClientRect(); return { top: b.top, bottom: b.bottom, left: b.left, right: b.right }; }; return { logo: r('.brand img'), words: r('.brand span') }; });
  const m = { scale: p.S, box, eyebrowPx: EYE_PER_S * p.S, tag, wordmark: mark,
    margins: { aboveBow: tag.top, tagToWordmark: mark.top - tag.bottom, belowWordmark: CARD.h - mark.bottom } };
  console.log(JSON.stringify(m));
  writeFileSync(process.env.GIFT_SHARE_OUT || OUT, png);
  console.log(`wrote ${process.env.GIFT_SHARE_OUT || OUT}`);
} finally {
  await browser.close();
}
