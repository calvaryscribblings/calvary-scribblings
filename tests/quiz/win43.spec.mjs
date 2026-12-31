// WIN-4.3, ruling 108 — the sheet before a quiz says who marks the answers, in its foot, above Begin: whole and in
// sight at every size, with both buttons, while the words above still scroll. Real faces, drawn pixels.
//
//   npm run test:quiz:card
import { test, expect } from '@playwright/test';
import { db, SLUG, R, DAY, seed, state, editionWindow, openSignedIn } from './win3-harness.mjs';
import { settle, contrasts } from './pixels.mjs';

const LINE = 'Claude, an AI made by Anthropic, marks your written answers. It’s sent your answers and the story, never your name or account. By pressing Begin, you agree to that.';
const SIZES = [[320, 568], [360, 640], [390, 844], [820, 1180], [667, 375]];
const SHEET = '[data-quiz-overlay="guidelines"]';
test.beforeEach(() => { state.editions = []; state.storyDelay = 0; });

async function look(page, name) {
  await settle(page);
  for (const [width, height] of SIZES) {
    await page.setViewportSize({ width, height });
    const m = await page.locator(SHEET).evaluate((root, words) => {
      const line = [...root.querySelectorAll('p')].find((e) => e.textContent === words); if (!line) return null;
      const [begin, cancel] = ['I understand — begin', 'Cancel'].map((t) => [...root.querySelectorAll('button')].find((b) => b.textContent.trim() === t));
      const foot = begin.parentElement; const above = [...root.querySelectorAll('div')].find((d) => /auto|scroll/.test(getComputedStyle(d).overflowY));
      const box = (e) => e.getBoundingClientRect(); const sheet = box(foot.parentElement); const f = box(foot); const fc = getComputedStyle(foot);
      const g = document.createRange(); g.selectNodeContents(line);
      // On screen: inside the window and the sheet, and nothing drawn over it, at every edge of every line (a button's corners are round).
      const clear = (e, rs) => rs.every((r) => [[r.left + 2, (r.top + r.bottom) / 2], [r.right - 2, (r.top + r.bottom) / 2], [(r.left + r.right) / 2, r.top + 2], [(r.left + r.right) / 2, r.bottom - 2]].every(([x, y]) => { const hit = document.elementFromPoint(x, y); return r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth && r.top >= sheet.top && r.bottom <= sheet.bottom && !!hit && (hit === e || e.contains(hit)); }));
      above.scrollTop = 1e6; const last = [...above.querySelectorAll('p')].at(-1); const a = box(above);
      const out = {
        whole: clear(line, [...g.getClientRects()]) && line.scrollHeight <= line.clientHeight + 1, lines: g.getClientRects().length,
        buttons: clear(begin, [box(begin)]) && clear(cancel, [box(cancel)]), inFoot: foot.contains(line) && !above.contains(line) && parseFloat(fc.borderTopWidth) > 0,
        order: box(line).top >= f.top + 1 && box(line).bottom <= box(begin).top, full: Math.abs(box(line).width - (f.width - parseFloat(fc.paddingLeft) - parseFloat(fc.paddingRight))) <= 1,
        scrolls: above.scrollHeight > above.clientHeight ? above.scrollTop > 0 : 'fits', end: box(last).bottom <= a.bottom + 1, rows: a.height / parseFloat(getComputedStyle(above).lineHeight),
        size: parseFloat(getComputedStyle(line).fontSize), face: getComputedStyle(line).fontFamily === getComputedStyle(above).fontFamily, sideways: document.scrollingElement.scrollWidth > innerWidth,
      };
      above.scrollTop = 0; return out;
    }, LINE);
    const at = `${name} at ${width}x${height}`;
    if (process.env.WIN43_LOG) console.log(`SHEET ${at}: ${JSON.stringify(m)}`);
    expect.soft(m, `${at}: the line is there`).toBeTruthy();
    if (!m) continue;
    expect.soft([m.whole, m.buttons, m.inFoot, m.order, m.full, m.face, m.end, m.sideways], `${at}: whole, buttons, in the foot, above Begin, full width, the sheet’s face, the end reached, sideways`).toEqual([true, true, true, true, true, true, true, false]);
    expect.soft(m.size, `${at}: size`).toBeGreaterThanOrEqual(15);
    if (height < 1000) expect.soft(m.scrolls, `${at}: the words above scroll`).toBe(true);
    expect.soft(m.rows, `${at}: two lines of them in sight at least`).toBeGreaterThanOrEqual(2);
    const [, c] = (await contrasts(page, SHEET)).find(([t]) => LINE.startsWith(t)) || [null, 0];
    if (process.env.WIN43_LOG) console.log(`CONTRAST ${at}: ${c}`);
    expect.soft(c, `${at}: contrast`).toBeGreaterThanOrEqual(4.5);
  }
  await page.setViewportSize({ width: 390, height: 844 });
}

test('the sheet says who marks the answers: a story’s quiz, a long read’s, and an attempt for the edition', async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seed({ more: { [`storyReads/${SLUG}/${R}`]: Date.now() } });
  await openSignedIn(page, context);
  await page.getByText('Begin Quiz', { exact: true }).click({ timeout: 180000 });
  await look(page, 'a story’s quiz');
  await db.ref(`cms_quizzes/${SLUG}/mode`).set('reader');
  await page.reload();
  await page.getByText('Begin Quiz', { exact: true }).click();
  await expect(page.getByText('Long-form stories carry larger rewards.')).toBeVisible();
  await look(page, 'a long read’s quiz');
  await db.ref().update({ [`cms_quizzes/${SLUG}/mode`]: 'story', [`quiz_submissions/${R}/${SLUG}`]: { hardballPassed: true, attemptIndex: 1, mcqAnswers: [1], essayAnswers: ['An essay.'], totalPercent: 82, tier: 'silver', pointsAwarded: 40, submittedAt: Date.now() - 5 * DAY } });
  state.editions = editionWindow(-1, 10);
  await page.addInitScript((e) => { window.__QUIZ_EDITIONS__ = e; }, state.editions);
  await page.reload();
  await page.getByText('Take it for the edition').click();
  await look(page, 'for the edition');
});
