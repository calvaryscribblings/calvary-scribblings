// WIN-4's measures, shared with WIN-4.2: the real faces, and the contrast of words as they are drawn. An empty
// box's own words count; a disabled button is exempt.
import { readFileSync } from 'node:fs';

const face = (family, file, weight) => `@font-face{font-family:'${family}';font-weight:${weight};src:url(data:font/woff2;base64,${readFileSync(new URL(`../fixtures/fonts/${file}`, import.meta.url)).toString('base64')}) format('woff2')}`;
export const FACES = face('Cinzel', 'cinzel-subset.woff2', '400 700') + face('Cormorant Garamond', 'cormorant-subset.woff2', '300 700');
/** What app/globals.css and Tailwind's base set under every page: without the 1.5 the rows' words sit elsewhere. */
export const BASE = 'html{line-height:1.5}*,*::before,*::after{box-sizing:border-box;margin:0;padding:0}ul{list-style:none}img{max-width:100%;display:block}';
export const settle = async (page) => {
  await page.addStyleTag({ content: `${FACES} nextjs-portal,[data-story-bar]{display:none!important} *{animation:none!important;transition:none!important}` });
  await page.evaluate(async () => { await Promise.all(['400 16px "Cormorant Garamond"', '700 16px "Cormorant Garamond"', '500 16px Cinzel'].map((f) => document.fonts.load(f))); await document.fonts.ready; });
};

/**
 * Every run of words inside `selector`, with its contrast against what is behind it, off the drawn pixels:
 * the ground is the commonest colour in the run's box, the ink the colour furthest from it. Rounded
 * down, so 4.49 is never taken for 4.5.
 */
export async function contrasts(page, selector, skip = null, animations = 'disabled') {
  const box = page.locator(selector);
  await box.scrollIntoViewIfNeeded();
  // The picture and the words' places must be of the same moment: just after a resize they may not be, and the
  // measure falls on bare ground. So: two pictures alike, and nothing moved between them. A pulse is let run.
  const places = () => box.evaluate((root) => { const g = document.createRange(); g.selectNodeContents(root); return [root.getBoundingClientRect(), ...g.getClientRects()].map((r) => [r.x, r.y, r.width, r.height].map(Math.round).join()).join(' '); });
  let png = null;
  for (let i = 0, was = null; i < 12; i++) {
    const before = await places();
    png = (await box.screenshot({ animations })).toString('base64');
    if (animations !== 'disabled') break;
    const now = `${before}|${png}`;
    if (now === was && before === await places()) break;
    was = now;
  }
  return box.evaluate(async (root, { b64, skip }) => {
    const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
    const cv = new OffscreenCanvas(img.width, img.height); const cx = cv.getContext('2d', { willReadFrequently: true }); cx.drawImage(img, 0, 0);
    const at = root.getBoundingClientRect(); const k = img.width / at.width;
    const lum = (r, g, b) => { const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
    const out = [];
    const runs = [];
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      if (!n.data.trim() || n.parentElement.closest('style, script, textarea, button:disabled') || (skip && n.parentElement.closest(skip))) continue;
      // React cuts "Q1" into "Q" and "1": words that stand together in one element are one run.
      const g = document.createRange(); g.setStart(n, 0); let last = n; let words = n.data;
      while (last.nextSibling?.nodeType === 3) { last = last.nextSibling; words += last.data; }
      g.setEnd(last, last.data.length); if (last !== n) walk.currentNode = last;
      const rs = [...g.getClientRects()].filter((x) => x.width > 2 && x.height > 2);
      const r = rs.length > 1 && rs.every((x) => Math.abs(x.top - rs[0].top) < 2) ? new DOMRect(rs[0].x, rs[0].y, rs.at(-1).right - rs[0].x, rs[0].height) : rs[0];
      // Scrolled out of sight inside a box that scrolls: not drawn, so not measured.
      let s = n.parentElement; while (s && s !== root && !/auto|scroll/.test(getComputedStyle(s).overflowY)) s = s.parentElement;
      const seen = s && s !== root ? s.getBoundingClientRect() : null;
      if (r && !(seen && (r.top < seen.top || r.bottom > seen.bottom))) runs.push([words.trim(), r]);
    }
    // An empty box's own words are drawn, but they are no text node.
    for (const e of root.querySelectorAll('textarea, input')) if (!e.value && e.placeholder) runs.push([`(in the box) ${e.placeholder}`, e.getBoundingClientRect()].map((v, i) => (i ? new DOMRect(v.x + 4, v.y + 4, v.width - 8, v.height - 8) : v)));
    for (const [words, r] of runs) {
      const x = Math.max(0, Math.round((r.left - at.left) * k)); const y = Math.max(0, Math.round((r.top - at.top) * k));
      const w = Math.min(cv.width - x, Math.round(r.width * k)); const h = Math.min(cv.height - y, Math.round(r.height * k));
      if (w < 1 || h < 1) continue;
      const d = cx.getImageData(x, y, w, h).data; const count = new Map();
      for (let i = 0; i < d.length; i += 4) { const c = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2]; count.set(c, (count.get(c) || 0) + 1); }
      const L = (c) => lum(c >> 16, (c >> 8) & 255, c & 255);
      const ground = L([...count].sort((a, b) => b[1] - a[1])[0][0]);
      let best = 1; for (const c of count.keys()) { const l = L(c); best = Math.max(best, (Math.max(l, ground) + 0.05) / (Math.min(l, ground) + 0.05)); }
      out.push([words.slice(0, 48), Math.floor(best * 10) / 10]);
    }
    return out;
  }, { b64: png, skip });
}
