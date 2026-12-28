// THE SHARED-LINK PICTURE (SHARE-1, approved by Ikenna 28 Dec 2026) — a story in, a 1200 × 630 JPEG out:
// its best line, its writer and its whole cover, on the story's own livery.
//
//   const { jpeg, plan } = await renderShareCard({ title, author, quote, category }, coverPng);
//
// It keeps render.mjs's determinism contract (no network, the pinned canvas, the vendored faces) and
// shares its faces, liveries and glyph placement. Text is measured by the engine that draws it.
//
// The cover is shrunk by sharp, because drawImage loses the small type. The lock
// (share-lock.mjs) hashes the drawing before that step and before the JPEG encoder, so it does not depend
// on which machine's sharp ran.
//
// CHANGE ANYTHING HERE THAT MOVES A PIXEL → raise CARD_VERSION. It is in every picture's key, so raising it
// is what makes the job draw them all again; share-lock.mjs refuses to record a moved design without it.
import { readFileSync } from 'node:fs';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { isLight, liveryFor, IMPRINT_EYEBROW } from './liveries.mjs';
import { registerFonts, FACES, FONT_DIR, FONTS } from './render.mjs';
import { caps, drawTracked, trackedWidth } from './text.mjs';
import { quoted } from '../../app/lib/storyMeta.js';
import { SHARE_CARD } from '../../app/lib/shareCard.js';

export const CARD_VERSION = 1;
export const JPEG_QUALITY = 90;
export const MAX_BYTES = 300 * 1024;
export const CARD = Object.freeze({
  w: SHARE_CARD.width, h: SHARE_CARD.height,
  imprint: { px: 29, tracking: 0.22, x: 72, y: 74 },
  box: { x: 72, y: 100, w: 660, h: 400 },
  quote: { sizes: [76, 68, 60, 52, 46, 42], leading: 1.1, hang: 0.03 },
  title: { sizes: [104, 88, 74, 62, 52], leading: 1.06, tracking: 0.06 },
  rule: { w: 96, h: 3, above: 30, below: 18 },
  writer: { px: 46, leading: 1.15 },
  cover: { x: 776, y: 45, w: 360, h: 540 },
});

// ── THE WORDS ────────────────────────────────────────────────────────────────────────────
/** Straight marks, curled: opening at the start and after a space, a dash or an opening mark; closing elsewhere. */
export function curl(text) {
  return String(text ?? '').replace(/["']/g, (m, i, s) => {
    const opens = i === 0 || /[\s([{‘“—–]/.test(s[i - 1]);
    if (m === '"') return opens ? '“' : '”';
    return opens && !/\d/.test(s[i + 1] ?? '') ? '‘' : '’';   // ’90s
  });
}
export const quoteOf = (story) => curl(quoted(story.quote));

/** Words with "I" tied to the one after it, so a line never ends on it, and a dash to the one before it, so a
 *  line never starts with it. An "f" stands a hair space off a mark right after it: it is the one letter in
 *  the SemiBold that touches (SHARE-1.1). Here and not in quoteOf(), so the key comes from the stored quote. */
function words(text) {
  return text.replace(/(^|[\s‘“(])I (?=\S)/g, '$1I\u00a0').replace(/[ \t\r\n]+(?=[—–])/g, '\u00a0')
    .replace(/f(?=[’”!?)\]])/g, 'f\u200a').split(/[ \t\r\n]+/).filter(Boolean);
}

/** Every way to break `text` within `max`: the fewest lines, then the least sum of squared shortfalls.
 *  Null when a word is too wide on its own. `width` measures a line. */
export function evenLines(text, max, width) {
  const ws = words(text), n = ws.length;
  // best[i]: the best way to set words i… → { lines, cost, end }
  const best = Array(n + 1).fill(null);
  best[n] = { lines: 0, cost: 0, end: n };
  for (let i = n - 1; i >= 0; i--) {
    for (let j = i + 1; j <= n; j++) {
      const w = width(ws.slice(i, j).join(' '), i === 0);
      if (w > max) break;
      if (!best[j]) continue;
      const lines = best[j].lines + 1, cost = best[j].cost + (max - w) ** 2;
      if (!best[i] || lines < best[i].lines || (lines === best[i].lines && cost < best[i].cost)) best[i] = { lines, cost, end: j };
    }
  }
  if (!n || !best[0]) return null;
  const out = [];
  for (let i = 0; i < n; i = best[i].end) out.push(ws.slice(i, best[i].end).join(' '));
  return out;
}

// ── THE FACES' OWN METRICS (hhea), for baselines placed as CSS places them ───────────────
const metrics = {};
export function hhea(family) {
  if (metrics[family]) return metrics[family];
  const b = readFileSync(`${FONT_DIR}/${FACES.find((f) => f.family === family).file}`);
  const table = (tag) => {
    for (let i = 0; i < b.readUInt16BE(4); i++) if (b.toString('latin1', 12 + i * 16, 16 + i * 16) === tag) return b.readUInt32BE(12 + i * 16 + 8);
    throw new Error(`${family} has no ${tag} table`);
  };
  const em = b.readUInt16BE(table('head') + 18), h = table('hhea');
  return (metrics[family] = { ascent: b.readInt16BE(h + 4) / em, descent: -b.readInt16BE(h + 6) / em });
}
/** From the top of a line box to its baseline: half the leading, then the ascent. */
export function baselineIn(family, px, lineHeight) {
  const { ascent, descent } = hhea(family);
  return (lineHeight - (ascent + descent) * px) / 2 + ascent * px;
}

// ── THE PLAN ─────────────────────────────────────────────────────────────────────────────
const SEMIBOLD = 'Cormorant Garamond SemiBold', ITALIC = 'Cormorant Garamond Italic';
const OPENING = /^[‘“«]/;

/** Where everything goes. Throws when neither the quote nor the title can be set whole. */
export function planShareCard(ctx, story) {
  const { box, quote: Q, title: T, rule, writer: W } = CARD;
  const author = String(story.author ?? '').replace(/\s+/g, ' ').trim();
  let writerPx = W.px;
  ctx.font = FONTS.italic(writerPx);
  while (author && ctx.measureText(author).width > box.w && writerPx > 12) ctx.font = FONTS.italic(--writerPx);
  const foot = author ? rule.above + rule.h + rule.below + writerPx * W.leading : 0;

  const set = (sizes, leading, text, font, width) => {
    for (const size of sizes) {
      ctx.font = font(size);
      const lines = evenLines(text, box.w, width(size));
      if (lines && lines.length * size * leading + foot <= box.h) return { size, lines, lineHeight: size * leading };
    }
    return null;
  };
  const q = quoteOf(story), hung = q.match(OPENING)?.[0] ?? '';
  // the opening mark hangs outside the measure, so the first line is measured without it
  let body = q && set(Q.sizes, Q.leading, q, FONTS.title, () => (line, first) => ctx.measureText(first ? line.slice(hung.length) : line).width);
  const kind = body ? 'quote' : 'title';
  if (!body) {
    body = set(T.sizes, T.leading, caps(curl(story.title)), FONTS.title, (size) => (line) => trackedWidth(ctx, line, size * T.tracking));
    if (!body) throw new Error('neither the quote nor the title fits the picture');
  }
  const top = box.y + (box.h - (body.lines.length * body.lineHeight + foot)) / 2;
  const first = top + baselineIn(SEMIBOLD, body.size, body.lineHeight);
  const ruleY = top + body.lines.length * body.lineHeight + rule.above;
  return {
    kind, why: kind === 'quote' ? null : q ? 'the quote is too long' : 'no quote', livery: liveryFor(story.category),
    size: body.size, hung: kind === 'quote' ? hung : '',
    lines: body.lines.map((text, i) => ({ text, y: first + i * body.lineHeight })),
    rule: author ? { y: ruleY } : null,
    writer: author ? { text: author, px: writerPx, y: ruleY + rule.h + rule.below + baselineIn(ITALIC, writerPx, writerPx * W.leading) } : null,
  };
}

// ── THE DRAWING ──────────────────────────────────────────────────────────────────────────
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
/** a, moved t of the way to b. */
export const mix = (a, b, t) => `rgb(${rgb(a).map((v, i) => Math.round(v + (rgb(b)[i] - v) * t)).join(', ')})`;

function ground(ctx, { ground: g, glow }) {
  const e = glow
    ? { cx: 72, cy: 0, rx: 980, ry: 700, stops: [[0, mix(g, glow, 0.66)], [0.8, mix(g, glow, 0.14)], [1, mix(g, glow, 0.14)]] }
    : { cx: 504, cy: 277, rx: 1100, ry: 760, stops: [[0, mix(g, '#ffffff', 0.2)], [0.6, mix(g, '#ffffff', 0.06)], [1, mix(g, '#000000', 0.06)]] };
  ctx.save();
  ctx.translate(e.cx, e.cy); ctx.scale(e.rx, e.ry);
  const wash = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  for (const [at, colour] of e.stops) wash.addColorStop(at, colour);
  ctx.fillStyle = wash;
  ctx.fillRect(-e.cx / e.rx, -e.cy / e.ry, CARD.w / e.rx, CARD.h / e.ry);
  ctx.restore();
}

/** The whole picture on a canvas. `cover` is an image already at 360 × 540. */
export function drawShareCard(story, cover) {
  registerFonts();
  const { imprint, box, quote: Q, title: T, rule, cover: C } = CARD;
  const canvas = createCanvas(CARD.w, CARD.h), ctx = canvas.getContext('2d');
  const plan = planShareCard(ctx, story), L = plan.livery, light = isLight(L);
  ground(ctx, L);

  // text.mjs centres; these are set from the left
  const fromLeft = (text, x, y, tracking) => drawTracked(ctx, text, x + trackedWidth(ctx, text, tracking) / 2, y, tracking);
  ctx.fillStyle = L.keyline;
  ctx.font = FONTS.meta(imprint.px);
  fromLeft(IMPRINT_EYEBROW, imprint.x, imprint.y, imprint.px * imprint.tracking);

  ctx.fillStyle = L.title;
  ctx.font = FONTS.title(plan.size);
  ctx.textAlign = 'left';
  plan.lines.forEach(({ text, y }, i) => {
    if (plan.kind === 'title') { fromLeft(text, box.x, y, plan.size * T.tracking); ctx.textAlign = 'left'; return; }
    if (i === 0 && plan.hung) ctx.fillText(plan.hung, box.x - Q.hang * plan.size - ctx.measureText(plan.hung).width, y);
    ctx.fillText(i === 0 ? text.slice(plan.hung.length) : text, box.x, y);
  });
  if (plan.writer) {
    ctx.fillStyle = L.keyline;
    ctx.fillRect(box.x, plan.rule.y, rule.w, rule.h);
    ctx.fillStyle = L.title;
    ctx.font = FONTS.italic(plan.writer.px);
    ctx.fillText(plan.writer.text, box.x, plan.writer.y);
  }

  ctx.save();
  ctx.shadowColor = light ? 'rgba(60, 40, 20, 0.30)' : 'rgba(0, 0, 0, 0.55)';
  ctx.shadowOffsetY = light ? 20 : 22;
  ctx.shadowBlur = light ? 48 : 56;
  ctx.fillStyle = L.ground;
  ctx.fillRect(C.x, C.y, C.w, C.h);
  ctx.restore();
  ctx.drawImage(cover, C.x, C.y);
  ctx.strokeStyle = light ? 'rgba(78, 34, 118, 0.16)' : 'rgba(255, 255, 255, 0.07)';
  ctx.lineWidth = 1;
  ctx.strokeRect(C.x - 0.5, C.y - 0.5, C.w + 1, C.h + 1);   // outside it: the cover stays whole
  return { canvas, plan };
}

/** A story and its full-size cover → { jpeg, plan }, and the lossless `png` when asked for. */
export async function renderShareCard(story, coverPng, { png = false } = {}) {
  const sharp = (await import('sharp')).default;
  const small = await sharp(coverPng).resize(CARD.cover.w, CARD.cover.h, { fit: 'fill' }).png().toBuffer();
  const { canvas, plan } = drawShareCard(story, await loadImage(small));
  const jpeg = canvas.toBuffer('image/jpeg', JPEG_QUALITY);
  if (jpeg.length > MAX_BYTES) throw new Error(`the picture is ${Math.round(jpeg.length / 1024)} KB, over ${MAX_BYTES / 1024}`);
  return { jpeg, plan, ...(png ? { png: canvas.toBuffer('image/png') } : {}) };
}

/** What the picture is drawn from, off a cms_stories record. */
export const shareRecord = (s) => ({ title: s.title || '', author: s.author || '', quote: s.trailerQuote || '', category: s.category || '' });
