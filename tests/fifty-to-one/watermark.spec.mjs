// FTO-6 — the judge's name runs down the whole reading page, however long the entry: in Chromium and WebKit,
// at a phone's, an iPad's and a desktop's width, for 600, 5,000 and 15,000 words. Judged from SCREENSHOTS of
// the first, middle and last screens, never from the markup: the words are hidden, so what's left on the
// paper is the mark, and each screen's left, middle and right thirds must each hold about as much of it as
// the first screen of a short page always has (INK).
//
//   npm run test:fto:watermark

import { test, expect, chromium, webkit } from '@playwright/test';
import sharp from 'sharp';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { PROJECT, install, wipe, tokenFor, clearAccounts } from './harness.mjs';

const INK = 0.041;             // the share of a third's pixels the mark darkens
const LEAST = INK * 0.75, MOST = INK * 1.25;
const off = (n) => n < LEAST || n > MOST;
const SIZES = { phone: [390, 844], iPad: [820, 1180], desktop: [1440, 900] };
const LENGTHS = [600, 5_000, 15_000];
const LOCAL = /^(localhost|127\.0\.0\.1|fonts\.googleapis\.com|fonts\.gstatic\.com)$/;
const ENGINES = { chromium: [chromium, { args: ['--disable-dev-shm-usage', '--no-sandbox', '--disable-gpu'] }], webkit: [webkit, { args: [], env: { ...process.env, LIBGL_ALWAYS_SOFTWARE: '1', GALLIUM_DRIVER: 'softpipe' } }] };

let admin;
test.beforeAll(() => { install(); admin = initializeApp({ projectId: PROJECT }, 'fto-watermark'); });
test.afterAll(async () => { await deleteApp(admin); await wipe(); await clearAccounts(); });

const entry = (words) => ({
  judge: { name: 'Ever Obi' }, round: { id: 'one', name: 'Round one', cut: 5_000, due: 'Sunday 24 January' }, title: 'An Invented Title', words, synopsis: 'An invented synopsis.',
  paragraphs: [{ k: 'h', runs: [{ t: 'One' }] }, ...['The Harbour Office', 'before the boats came back'].map((t) => ({ k: 'p', c: true, runs: [{ t }] })), ...Array.from({ length: Math.round(words / 100) }, () => ({ k: 'p', runs: [{ t: `${'word '.repeat(99)}end.` }] }))],
  score: null, note: '', savedAt: null, submittedAt: null, endsAt: null,
});

/** The share of darkened pixels in the left, middle and right thirds of a screenshot. */
async function ink(png) {
  const { data, info } = await sharp(png).greyscale().raw().toBuffer({ resolveWithObject: true });
  const dark = [0, 0, 0], all = [0, 0, 0];
  for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) {
    const t = Math.min(2, Math.floor((x * 3) / info.width));
    all[t]++; if (data[(y * info.width + x) * info.channels] < 250) dark[t]++;
  }
  return dark.map((n, i) => n / all[i]);
}

for (const [engine, [browserType, launch]] of Object.entries(ENGINES)) {
  test(`FTO-6 in ${engine}: the judge’s name from the top of the page to its end, at every width and length`, async ({ baseURL }) => {
    const browser = await browserType.launch(launch);
    try {
      const page = await (await browser.newContext({ baseURL, serviceWorkers: 'block' })).newPage();
      await page.route('**/*', (r) => (LOCAL.test(new URL(r.request().url()).hostname) ? r.continue() : r.abort()));
      let words = LENGTHS[0];
      await page.route('**/api/fifty-to-one/judging', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(entry(words)) }));
      const judge = await tokenFor();
      await page.goto('/fifty-to-one/judging?read=F2O-014');
      await page.waitForFunction(() => !!window.__FB_EMULATOR_SIGNIN__, null, { timeout: 120_000 });
      await page.evaluate((t) => window.__FB_EMULATOR_SIGNIN__(t), await getAuth(admin).createCustomToken(judge.uid));
      const art = page.locator('[data-reading="F2O-014"]');
      const seen = [], wrong = [];
      for (words of LENGTHS) {
        if (words !== LENGTHS[0]) await page.reload();
        await expect(art.locator('[data-watermark]')).toContainText('EVER OBI · F2O-014');
        await page.evaluate(() => document.fonts.ready);
        if (words === LENGTHS[0]) {
          // ruling 79: a centred line is drawn centred, in the body face, with no indent; the prose after it starts afresh
          const drawn = await art.locator('[data-text] .ftj-p').evaluateAll((ps) => ps.slice(0, 4).map((p) => { const c = getComputedStyle(p); return [c.textAlign, c.textIndent, c.marginTop, c.fontSize === getComputedStyle(ps[3]).fontSize && c.fontFamily === getComputedStyle(ps[3]).fontFamily]; }));
          expect(drawn.slice(0, 3).map((x) => x.slice(0, 3))).toEqual([['center', '0px', '18px'], ['center', '0px', drawn[3][2]], [drawn[3][0], '0px', '18px']]);
          expect(drawn.every((x) => x[3])).toBe(true);
          expect(drawn[3][1]).not.toBe('0px');
        }
        // only the paper and the mark: everything else keeps its place, unseen
        await page.addStyleTag({ content: 'body *{visibility:hidden!important} .ftj-article,.ftj-wm,.ftj-wm *{visibility:visible!important} .ftj-article{border-color:#fff!important}' });
        for (const [size, [width, height]] of Object.entries(SIZES)) {
          await page.setViewportSize({ width, height });
          for (const at of ['first', 'middle', 'last']) {
            const clip = await art.evaluate((el, w) => {
              const r = el.getBoundingClientRect(), top = r.top + window.scrollY, H = window.innerHeight;
              window.scrollTo({ top: w === 'first' ? top : w === 'middle' ? top + (r.height - H) / 2 : top + r.height - H, behavior: 'instant' });
              const n = el.getBoundingClientRect(), y0 = Math.max(0, n.top) + 2, y1 = Math.min(H, n.bottom) - 2;
              return { x: n.left + 2, y: y0, width: n.width - 4, height: y1 - y0 };
            }, at);
            // a screen just scrolled to may still be painting: up to five seconds to settle
            let png, thirds, tries = 0;
            do {
              if (tries) await page.waitForTimeout(500);
              png = await page.screenshot({ clip });
              thirds = await ink(png);
            } while (thirds.some(off) && ++tries < 11);
            const line = `${engine} ${size} ${words} words, ${at}: ${thirds.map((n) => (n * 100).toFixed(1)).join(' ')}${tries ? ` (after ${tries * 500}ms)` : ''}`;
            seen.push(line);
            if (thirds.some(off)) wrong.push(line);
            if (process.env.FTO_WM_SHOTS) await sharp(png).toFile(`${process.env.FTO_WM_SHOTS}/${engine}-${size}-${words}-${at}.png`);
          }
        }
      }
      if (process.env.FTO_WM_SHOTS) console.log(seen.join('\n'));
      expect(wrong, 'every third of every screen holds the mark').toEqual([]);
    } finally { await browser.close(); }
  });
}
