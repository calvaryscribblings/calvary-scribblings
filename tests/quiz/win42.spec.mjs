// WIN-4.2, rulings 101 and 105 — the screens inside the quiz: readable, the strip and the tiers on their own
// lines, Cancel as wide as Begin, the old exercise's box, and a quiz cut from fifteen questions to ten. Measured
// on the drawn pixels, in the real faces; the real /api/quiz answers (win3-harness). Invented words only.
//
//   npm run test:quiz:card
import { test, expect } from '@playwright/test';
import { db, SLUG, R, DAY, LONG_AGO, seed, state, marker, editionWindow, open, openSignedIn } from './win3-harness.mjs';
import { settle, contrasts } from './pixels.mjs';

test.use({ viewport: { width: 390, height: 844 } });
test.beforeEach(() => { state.editions = []; state.storyDelay = 0; marker.hardball = true; });

const mcqs = (n) => Array.from({ length: n }, (_, i) => ({ question: `Fixture question ${i + 1}?`, options: ['Wrong one', 'Right one', 'Wrong two', 'Wrong three'] }));
const quiz = (n, essays = ['What does the lantern do here?']) => ({
  [`cms_quizzes/${SLUG}/mcqs`]: mcqs(n), [`cms_quiz_answers/${SLUG}/mcqs`]: mcqs(n).map(() => ({ correctAnswer: 1 })),
  [`cms_quizzes/${SLUG}/essays`]: essays.map((question) => ({ question })), [`cms_quiz_answers/${SLUG}/essays`]: essays.map(() => ({ keywordPool: ['tide'], requiredMatches: 1 })),
  [`storyReads/${SLUG}/${R}`]: Date.now(),
});
const TWO = ['What does the lantern do here?', 'What does the gull do here?'];
const ESSAY = 'The lantern keeps the harbour awake, long enough for the fixture.';
const taken = (extra) => ({ hardballPassed: true, attemptIndex: 1, mcqAnswers: [0], essayAnswers: [ESSAY], totalPercent: 82, tier: 'silver', pointsAwarded: 40, submittedAt: Date.now() - 5 * DAY, ...extra });
const box = (page) => page.getByPlaceholder('Write your answer here…');

async function readable(page, name, selector = '#quiz-card', skip = null, animations) {
  const all = await contrasts(page, selector, skip, animations);
  expect(all.length, `${name}: words were measured`).toBeGreaterThan(1);
  if (process.env.WIN42_LOG) console.log(`CONTRAST ${name}: ${all.map(([t, c]) => `${c} ${t}`).join(' | ')}`);
  expect.soft(all.filter(([, c]) => c < 4.5), name).toEqual([]);
}
/** Where each run of `words` is drawn inside `selector`: its box, and how many lines it takes. */
const drawn = (page, selector, words) => page.locator(selector).evaluate((root, want) => {
  const nodes = []; let all = ''; const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) if (!n.parentElement.closest('style')) { nodes.push([n, all.length]); all += n.data; }
  const at = (i) => { const [n, from] = nodes.findLast(([, f]) => f <= i); return [n, i - from]; };
  return want.map((t) => {
    const i = all.indexOf(t); if (i < 0) return null;
    const g = document.createRange(); g.setStart(...at(i)); const [n, o] = at(i + t.length - 1); g.setEnd(n, o + 1);
    const rs = [...g.getClientRects()].filter((r) => r.width > 0);
    const l = Math.min(...rs.map((r) => r.left)), top = Math.min(...rs.map((r) => r.top)), b = Math.max(...rs.map((r) => r.bottom));
    return { l, r: Math.max(...rs.map((r) => r.right)), t: top, b, lines: b - top > 1.6 * Math.min(...rs.map((r) => r.height)) ? 2 : 1 };
  });
}, words);

async function begin(page, label = 'Begin Quiz') {
  await page.getByText(label, { exact: true }).click({ timeout: 180000 });
  await page.getByText('I understand — begin').click();
  await box(page).first().fill('By the lantern.');
}
async function toTheQuestions(page, label) {
  await begin(page, label);
  await page.getByText('Check my answer').click();
  await expect(page.getByText('Submit Quiz')).toBeVisible();
}
async function send(page, right) {
  for (const b of await page.getByText(right ? 'Right one' : 'Wrong one', { exact: true }).all()) await b.click();
  const boxes = box(page); const n = await boxes.count();
  for (let i = 1; i <= n; i++) if (await boxes.nth(n - i).isEnabled()) await boxes.nth(n - i).fill(ESSAY);
  await page.getByText('Submit Quiz').click();
}
/** The result holds still at its last frame, instead of closing itself after two seconds. */
const holdTheResult = (page) => page.addInitScript(() => { const st = window.setTimeout; window.setTimeout = (f, ms, ...a) => st(f, ms === 11500 ? 1e8 : ms, ...a); });

test('inside the quiz, every word is 4.5:1 or better: the check, a wrong try, the check failed, nothing answered', async ({ page, context }) => {
  await seed({ more: quiz(2, TWO) });
  marker.hardball = false;
  await openSignedIn(page, context);
  await page.getByText('Begin Quiz', { exact: true }).click({ timeout: 180000 });
  await settle(page);
  await readable(page, 'before you begin', '[data-quiz-overlay="guidelines"]');
  await page.getByText('Take your time.').scrollIntoViewIfNeeded();
  await readable(page, 'before you begin, at its end', '[data-quiz-overlay="guidelines"]');
  await page.getByText('I understand — begin').click();
  await readable(page, 'the check');
  await box(page).fill('By the gull.');
  await page.getByText('Check my answer').click();
  await expect(page.getByText('One more try.')).toBeVisible();
  await readable(page, 'a wrong first try');
  await page.evaluate(() => { const st = window.setTimeout; window.setTimeout = (f, ms, ...a) => st(f, ms === 6000 ? 1e8 : ms, ...a); });
  await page.getByText('Check my answer').click();
  await expect(page.getByText('enough close reading')).toBeVisible();
  await readable(page, 'the check failed');
  const red = await page.getByText('HARDBALL — Comprehension Check').evaluate((e) => getComputedStyle(e).color);
  expect(red, 'the failed check’s heading stays red').toBe('rgb(248, 113, 113)');

  marker.hardball = true;
  await seed({ more: quiz(2, TWO) });
  await page.reload();
  await toTheQuestions(page);
  await settle(page);
  await readable(page, 'the questions');
  await page.getByText('Submit Quiz').click();
  await expect(page.getByText('Please write at least 30 characters.')).toHaveCount(2);
  await readable(page, 'the questions, sent with nothing answered');
  expect(await page.getByText('Please write at least 30 characters.').first().evaluate((e) => getComputedStyle(e).color)).toBe('rgb(248, 113, 113)');
  for (const n of ['Q1', 'Essay 1']) await expect(page.getByText(n, { exact: true })).toBeVisible();
});

test('the result, every word 4.5:1 or better: a tier, none, and for the edition only', async ({ page, context }) => {
  await holdTheResult(page);
  await seed({ more: quiz(1) });
  await openSignedIn(page, context);
  const overlay = '[data-quiz-overlay="result"]';
  const atTheEnd = async (name, words) => {
    await expect(page.locator(overlay).getByText(words)).toBeVisible({ timeout: 60000 });
    await settle(page);
    await readable(page, name, overlay);
  };
  await toTheQuestions(page);
  await send(page, true);
  await expect(page.locator(overlay)).toBeVisible({ timeout: 60000 });
  // "Marking your answers…": the light that crosses it, at its darkest on each letter.
  const marking = await page.getByText('Marking your answers…').evaluate((e) => getComputedStyle(e).backgroundImage.match(/rgba?\([^)]+\)/g).map((c) => { const [r, g, b, a = 1] = c.match(/[\d.]+/g).map(Number); const f = (x) => { x = (x * a + 10 * (1 - a)) / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }; return (0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b) + 0.05) / 0.053; }));
  expect(Math.min(...marking), 'Marking your answers…').toBeGreaterThanOrEqual(4.5);
  await atTheEnd('the result: a tier', 'Added to your wallet');
  await page.getByText('Skip', { exact: true }).hover();
  await page.waitForTimeout(300);
  await readable(page, 'the result, a pointer over Skip', overlay);

  // The tier's name breathes: Bronze, the darkest, at its faintest.
  await db.ref().update({ [`quiz_submissions/${R}/${SLUG}`]: null, [`quiz_attempts/${R}/${SLUG}`]: null, ...quiz(5, TWO) });
  await page.reload();
  await toTheQuestions(page);
  for (const b of (await page.getByText('Right one', { exact: true }).all()).slice(1)) await b.click();
  await page.getByText('Wrong one', { exact: true }).first().click();
  for (const i of [-2, -1]) { const n = await box(page).count(); await box(page).nth(n + i).fill(ESSAY); }
  await page.getByText('Submit Quiz').click();                       // four of five, and the stand-in passes one essay: 71%
  await expect(page.locator(overlay).getByText('Bronze', { exact: true })).toBeVisible({ timeout: 60000 });
  await page.addStyleTag({ content: '[data-quiz-overlay] *{transition:none!important}' });
  await page.evaluate(() => { for (const a of document.getAnimations()) if (a.animationName === 'qra-glow-pulse') { a.pause(); a.currentTime = 0; } });
  await page.waitForTimeout(700);
  await readable(page, 'the result: Bronze at its faintest', overlay, null, 'allow');

  await db.ref().update({ [`quiz_submissions/${R}/${SLUG}`]: null, [`quiz_attempts/${R}/${SLUG}`]: null, ...quiz(2) });
  await page.reload();
  await toTheQuestions(page);
  await send(page, false);
  await atTheEnd('the result: no tier', 'Keep reading. Keep growing.');

  await db.ref().update({ [`quiz_submissions/${R}/${SLUG}`]: taken(), [`quiz_attempts/${R}/${SLUG}`]: null, ...quiz(1) });
  state.editions = editionWindow(-1, 10);
  await page.addInitScript((e) => { window.__QUIZ_EDITIONS__ = e; }, state.editions);
  await page.reload();
  await toTheQuestions(page, 'Take it for the edition');
  await send(page, true);
  await atTheEnd('the result: for the edition only', 'Added to your edition score');
});

test('/quizzes: every word outside the rows is 4.5:1 or better: loading, empty, signed out, the archive', async ({ page, context }) => {
  const list = '[data-quizzes]'; const rows = '.qzr, .qzs-banner';
  const mark = () => page.getByRole('heading', { name: 'Quizzes', exact: true }).evaluate((h) => h.parentElement.parentElement.setAttribute('data-quizzes', ''));
  await seed({ at: LONG_AGO });
  // A database that never answers, on the first page load only.
  await page.addInitScript(() => { 
    if (sessionStorage.getItem('answers')) return;
    const Real = window.WebSocket; class Silent extends EventTarget { send() {} close() {} }
    window.WebSocket = function WebSocket(url, ...rest) { return /:9000\//.test(url) ? new Silent() : new Real(url, ...rest); };
  });
  await open(page, context, { path: '/quizzes' });
  await expect(page.locator('[data-quizzes-loading]')).toBeVisible({ timeout: 180000 });
  await expect(page.getByRole('heading', { name: 'Quizzes', exact: true })).toBeVisible();
  await settle(page); await mark();
  await readable(page, 'loading', list, rows);
  await page.evaluate(() => sessionStorage.setItem('answers', '1'));
  await page.reload();
  await expect(page.getByText('Sign in to track your progress')).toBeVisible({ timeout: 60000 });
  await expect(page.locator('[data-quizzes-archive]')).toBeVisible();
  await settle(page); await mark();
  await readable(page, 'signed out, with the archive', list, rows);
  await openSignedIn(page, context, { to: '/quizzes' });
  await page.getByRole('button', { name: 'Completed' }).click({ timeout: 60000 });
  await expect(page.getByText('No completed quizzes yet')).toBeVisible();
  await settle(page); await mark();
  await readable(page, 'nothing completed', list, rows);
});

test('the strip: two lines from one left edge under 600, one line from 600 up', async ({ page, context }) => {
  await seed({ more: quiz(10) });
  await openSignedIn(page, context);
  await begin(page);
  await settle(page);
  const look = async (second) => {
    await page.evaluate(() => { [...document.querySelectorAll('#quiz-card span')].find((e) => e.textContent === 'Quiz in progress').parentElement.id = 'strip'; });
    for (const width of [320, 360, 390, 430, 599, 600, 820]) {
      await page.setViewportSize({ width, height: 844 });
      const [a, b] = await drawn(page, '#strip', ['Quiz in progress', second]);
      const edge = await page.locator('#strip').evaluate((e) => { const r = e.getBoundingClientRect(); return { l: r.left, r: r.right, p: parseFloat(getComputedStyle(e).paddingRight) + 1 }; });
      const at = `${second} at ${width}`;
      expect.soft([a.lines, b.lines], `${at}: each on one line`).toEqual([1, 1]);
      expect.soft(b.r, `${at}: inside`).toBeLessThanOrEqual(edge.r - edge.p + 1);
      if (width < 600) {
        expect.soft(b.t, `${at}: under it`).toBeGreaterThanOrEqual(a.b - 4);
        expect.soft(Math.abs(b.l - a.l), `${at}: the same left edge`).toBeLessThanOrEqual(1);
      } else {
        expect.soft(Math.abs((a.t + a.b) - (b.t + b.b)), `${at}: side by side`).toBeLessThanOrEqual(4);
        expect.soft(Math.abs(b.r - (edge.r - edge.p)), `${at}: at the right`).toBeLessThanOrEqual(1.5);
      }
    }
  };
  await look('Comprehension check');
  await page.getByText('Check my answer').click();
  await expect(page.getByText('Submit Quiz')).toBeVisible();
  await look('10 questions + 1 essay');
});

test('before you begin: a line for each tier at every width; Cancel as wide as Begin when it is under it', async ({ page, context }) => {
  await seed({ more: quiz(10) });
  await openSignedIn(page, context);
  const G = '[data-quiz-overlay="guidelines"]';
  for (const [mode, tiers] of [['story', ['100% = Platinum (50 Scribbles)', '90% = Gold (45)', '80% = Silver (40)', '60% = Bronze (25)']], ['reader', ['100% = Platinum (100 Scribbles)', '90% = Gold (90)', '80% = Silver (80)', '60% = Bronze (70)']]]) {
    await page.setViewportSize({ width: 390, height: 844 });
    await db.ref(`cms_quizzes/${SLUG}/mode`).set(mode);
    await page.reload();
    await page.getByText('Begin Quiz', { exact: true }).click({ timeout: 180000 });
    await settle(page);
    for (const width of [320, 360, 390, 430, 599, 600, 820, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      const lines = await drawn(page, G, ['Your answers are scored:', ...tiers, 'Below 60% = no tier']);
      expect.soft(lines.map((l) => l?.lines), `${mode} at ${width}: one line each`).toEqual([1, 1, 1, 1, 1, 1]);
      for (let i = 1; i < lines.length; i++) if (lines[i] && lines[i - 1]) {
        expect.soft(lines[i].t, `${mode} at ${width}: line ${i} is under the one before`).toBeGreaterThan(lines[i - 1].t + 8);
        expect.soft(Math.abs(lines[i].l - lines[0].l), `${mode} at ${width}: line ${i}’s left edge`).toBeLessThanOrEqual(1);
      }
      expect.soft(await page.locator(G).innerText()).not.toContain('·');
      const at = async (name) => page.locator(G).getByRole('button', { name }).boundingBox();
      const go = await at('I understand — begin'), no = await at('Cancel');
      const under = no.y >= go.y + go.height;
      if (width <= 390) expect.soft(under, `Cancel is under Begin at ${width}`).toBe(true);
      if (under) expect.soft(Math.abs(no.width - go.width) + Math.abs(no.x - go.x), `Cancel at ${width}: ${no.width} to Begin’s ${go.width}`).toBeLessThanOrEqual(1);
      else expect.soft(no.width, `beside Begin at ${width}, Cancel keeps its own width`).toBeLessThan(140);
    }
  }
});

test('the old exercise: "Essay pending review" is 32 high, its icon and words in the middle', async ({ page, context }) => {
  await seed({ more: {
    [`story_exercises/${SLUG}/questions`]: [{ type: 'essay', question: 'Fixture exercise?', points: 20 }],
    [`exercise_submissions/${R}/${SLUG}`]: { status: 'pending_review', submittedAt: Date.now(), totalScore: 0, answers: [{ type: 'essay', questionIndex: 0, question: 'Fixture exercise?', response: 'Fixture.', maxPoints: 20, marked: false, awardedPoints: 0 }] },
  } });
  await openSignedIn(page, context);
  const words = page.getByText('Essay pending review');
  await expect(words).toBeVisible({ timeout: 180000 });
  await settle(page);
  for (const width of [390, 820]) {
    await page.setViewportSize({ width, height: 844 });
    const m = await words.evaluate((e) => {
      let b = e; while (!parseFloat(getComputedStyle(b).borderTopWidth)) b = b.parentElement;
      const mid = (r) => r.top + r.height / 2; const o = b.getBoundingClientRect();
      const g = document.createRange(); g.selectNodeContents([...e.childNodes].find((n) => n.nodeType === 3 && n.data.trim()));
      return { h: o.height, icon: mid(b.querySelector('svg').getBoundingClientRect()) - mid(o), words: mid(g.getBoundingClientRect()) - mid(o), lines: g.getClientRects().length };
    });
    if (process.env.WIN42_LOG) console.log(`EXERCISE ${width}: ${JSON.stringify(m)}`);
    expect.soft([m.h, m.lines], `at ${width}: height, lines`).toEqual([32, 1]);
    expect.soft(Math.abs(m.icon), `at ${width}: the icon is off by ${m.icon}`).toBeLessThanOrEqual(0.5);
    expect.soft(Math.abs(m.words), `at ${width}: the words are off by ${m.words}`).toBeLessThanOrEqual(0.5);
  }
});

test('a page opened while the quiz had fifteen questions still submits after it has ten', async ({ page, context }) => {
  await seed({ more: quiz(15) });
  await openSignedIn(page, context);
  await toTheQuestions(page);
  await expect(page.getByText('Fixture question 15?')).toBeVisible();
  await db.ref().update(quiz(10));
  await send(page, true);
  await page.getByText('Skip', { exact: true }).click({ timeout: 60000 });
  const saved = async () => (await db.ref(`quiz_submissions/${R}/${SLUG}`).get()).val();
  await expect.poll(async () => (await saved())?.tier).toBe('platinum');
  expect((await saved()).mcqAnswers).toEqual(Array(10).fill(1));
});

test('an old result of fifteen answers still shows, with the slips among the ten that are left', async ({ page, context }) => {
  // Wrong at the 2nd and the 10th, which stay, and at the 13th, which went.
  const mcqAnswers = Array.from({ length: 15 }, (_, i) => ([1, 9, 12].includes(i) ? 0 : 1));
  await seed({ more: { ...quiz(10), [`quiz_submissions/${R}/${SLUG}`]: taken({ mcqAnswers, mcqScore: 12, essayScore: 1, totalPercent: 81.25 }) } });
  await openSignedIn(page, context);
  const card = page.locator('#quiz-card');
  await expect(card.getByText('Silver', { exact: true })).toBeVisible({ timeout: 180000 });
  await expect(card.getByText(/You scored 81\.3% — /)).toBeVisible();
  await expect(card.getByText('Where you slipped')).toBeVisible();
  await expect(card.getByText(/^Fixture question \d+\?$/)).toHaveText(['Fixture question 2?', 'Fixture question 10?']);
});
