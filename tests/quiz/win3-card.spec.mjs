// WIN-3 — THE QUIZ CARD: on a locked story (ruling 87), and while an edition is open (ruling 88).
//
//   npm run test:quiz:card
import { test, expect } from '@playwright/test';
import { db, SLUG, R, DAY, WIDTHS, LONG_AGO, marker, seed, state, editionWindow, open, openSignedIn, signIn, seen } from './win3-harness.mjs';

test.beforeEach(() => { state.editions = []; state.storyDelay = 0; });

const LOCKED = 'The quiz opens with the story.';
const card = (page) => page.locator('#quiz-card');
const begin = (page) => page.getByText('Begin Quiz', { exact: true });
const read = (at) => ({ [`storyReads/${SLUG}/${R}`]: at });
const lastDay = () => new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', day: 'numeric', month: 'long' }).format(state.editions[0].closesAt - 1);
const COUNTS = () => `This quiz counts for the Winter edition, until ${lastDay()}.`;
const SCORE = (n) => `Your Winter 2026 score: ${n} points.`;
const taken = (at) => ({ hardballPassed: true, attemptIndex: 1, mcqAnswers: [0], essayAnswers: ['An essay answer long enough for the fixture.'], mcqScore: 0, essayScore: 1, totalPercent: 60, tier: 'bronze', pointsAwarded: 25, evaluator: 'claude-sonnet-4-6', fallback: false, submittedAt: at });

/** At each width: `fn`, and nothing on the card runs past its edge or the page's. */
async function everyWidth(page, fn) {
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 844 });
    await fn(width);
    const over = await card(page).evaluate((c) => {
      const box = c.querySelector('[data-quiz-state], .qz-head')?.getBoundingClientRect();
      const out = [...c.querySelectorAll('p, button, a')].map((e) => { const q = e.getBoundingClientRect(); const c = getComputedStyle(e); const inner = e.tagName === 'P' ? [parseFloat(c.paddingLeft), parseFloat(c.paddingRight)] : [0, 0]; return [e.textContent, { width: q.width, left: q.left + inner[0], right: q.right - inner[1] }]; }).filter(([, r]) => r.width && (r.left < box.left - 1 || r.right > innerWidth + 1)).map(([t, r]) => `${t}: ${r.left} to ${r.right}, card from ${box.left}`);
      return { out, sideways: document.scrollingElement.scrollWidth > innerWidth };
    });
    expect(over, `at ${width}`).toEqual({ out: [], sideways: false });
  }
}
async function answerIt(page) {
  await page.getByText('I understand — begin').click();
  await page.getByPlaceholder('Write your answer here…').first().fill('By the lantern at the harbour.');
  await page.getByText('Check my answer').click();
  await questions(page);
}
async function questions(page) {
  await page.getByText('Right one', { exact: true }).click();
  await page.getByPlaceholder('Write your answer here…').last().fill('An essay answer long enough for the fixture, about the tide.');
  await page.getByText('Submit Quiz').click();
}

test.describe('ruling 87: a locked story', () => {
  test('signed out: the locked look, its line and no button; nothing about the edition', async ({ page, context }) => {
    await seed({ at: LONG_AGO });
    state.editions = editionWindow(-1, 10);
    await open(page, context);
    await expect(card(page).getByText(LOCKED)).toBeVisible({ timeout: 180000 });
    await everyWidth(page, async () => {
      await expect(card(page).getByText(LOCKED)).toBeVisible();
      await expect(card(page).locator('button, a')).toHaveCount(0);
      await expect(card(page).getByText(/Winter/)).toHaveCount(0);
    });
    expect(await seen(page)).toEqual(['locked']);
  });

  test('a reader who isn’t a member: twelve seconds on the preview writes the read, and the quiz stays shut; the endpoint refuses, writes nothing and never calls Claude', async ({ page, context }) => {
    await seed({ at: LONG_AGO });
    state.editions = editionWindow(-1, 10);
    marker.calls = 0;
    const { calls } = await openSignedIn(page, context);
    await expect(card(page).getByText(LOCKED)).toBeVisible({ timeout: 180000 });
    await expect.poll(async () => (await db.ref(`storyReads/${SLUG}/${R}`).get()).val(), { timeout: 60000 }).toBeGreaterThan(0);
    expect(calls.filter((c) => c === 'hit')).toEqual(['hit']);
    await page.waitForTimeout(1500);
    await everyWidth(page, async () => {
      await expect(card(page).getByText(LOCKED)).toBeVisible();
      await expect(card(page).locator('button, a')).toHaveCount(0);
      await expect(card(page).getByText(/Winter/)).toHaveCount(0);
    });
    expect(await seen(page), 'Begin was offered').toEqual(['locked']);

    const snap = async () => { const d = (await db.ref().get()).val(); delete d.rate_limits; delete d.ops; return d; };
    const was = await snap();
    const token = await page.evaluate(() => new Promise((ok) => { const r = indexedDB.open('firebaseLocalStorageDb'); r.onsuccess = () => { const g = r.result.transaction('firebaseLocalStorage').objectStore('firebaseLocalStorage').getAll(); g.onsuccess = () => ok(g.result[0].value.stsTokenManager.accessToken); }; }));
    for (const body of [{ action: 'hardball', answer: 'By the lantern.' }, { action: 'submit', mcqAnswers: [1], essayAnswers: ['An essay answer long enough for the fixture.'] }]) {
      const r = await page.evaluate(async ([t, b]) => { const x = await fetch('/api/quiz', { method: 'POST', headers: { Authorization: `Bearer ${t}` }, body: JSON.stringify(b) }); return [x.status, (await x.json()).code]; }, [token, { ...body, slug: SLUG }]);
      expect(r).toEqual([403, 'unread']);
    }
    expect(await snap()).toEqual(was);
    expect(marker.calls).toBe(0);
  });

  const OPENS = {
    'a read from the story’s own free week': read(LONG_AGO + 60000),
    'a member': { ...read(Date.now()), [`users/${R}/membership`]: 'gold', [`memberships/${R}`]: { tier: 'gold' } },
    'a day-pass holder': { ...read(Date.now()), [`memberships/${R}`]: { pass: { tier: 'gold', kind: 'day', expiresAt: Date.now() + DAY } } },
    'a gift’s receiver': { ...read(Date.now()), [`gift_grants/${R}/${SLUG}`]: { giftId: 'A'.repeat(22), at: 1 } },
  };
  for (const [who, more] of Object.entries(OPENS)) {
    test(`${who}: Begin Quiz, and never the locked line, however slow the gate`, async ({ page, context }) => {
      await seed({ at: LONG_AGO, more });
      state.storyDelay = 3000;
      await openSignedIn(page, context);
      await expect(begin(page)).toBeVisible({ timeout: 180000 });
      expect(await seen(page)).toEqual(['ready']);
    });
  }

  test('a slow gate that says no: Begin Quiz never appears and then goes', async ({ page, context }) => {
    await seed({ at: LONG_AGO, more: read(Date.now()) });
    state.storyDelay = 4000;
    await openSignedIn(page, context);
    await expect(page.locator('h1', { hasText: 'Card Fixture' })).toBeVisible({ timeout: 180000 });
    expect(await card(page).getByText('Take the Quiz').count(), 'no card yet').toBe(0);
    await expect(card(page).getByText(LOCKED)).toBeVisible({ timeout: 60000 });
    expect(await seen(page)).toEqual(['locked']);
  });

  test('a member who signs in on the page: the signed-out answer never stands for them; no card until theirs comes', async ({ page, context }) => {
    // Not read yet: with a read, the endpoint's own answer would put the card right by itself.
    await seed({ at: LONG_AGO, more: { [`users/${R}/membership`]: 'gold', [`memberships/${R}`]: { tier: 'gold' } } });
    await open(page, context);
    await expect(card(page).getByText(LOCKED)).toBeVisible({ timeout: 180000 });
    state.storyDelay = 6000;
    await signIn(page);
    await page.waitForTimeout(2500);   // their read and submission have answered by now, and the gate hasn't
    expect(await card(page).getByText('Take the Quiz').count(), 'no card yet').toBe(0);
    await expect(card(page).getByText('Read the story first to unlock the quiz.')).toBeVisible();
    expect(await seen(page)).toEqual(['locked', 'unread']);
  });

  test('a quiz already taken keeps its result; the edition isn’t offered on it', async ({ page, context }) => {
    await seed({ at: LONG_AGO, more: { ...read(Date.now()), [`quiz_submissions/${R}/${SLUG}`]: taken(Date.now() - 5 * DAY) } });
    state.editions = editionWindow(-1, 10);
    await openSignedIn(page, context);
    const D = page.locator('[data-quiz-state="D"]');
    await expect(D.getByText('Bronze', { exact: true })).toBeVisible({ timeout: 180000 });
    await page.waitForTimeout(1500);
    await expect(card(page).locator('button, a')).toHaveCount(0);
    await expect(card(page).getByText(/Winter|edition/i)).toHaveCount(0);
  });

  test('a quiz begun before the story locked: the card opens it at the questions, and it is marked', async ({ page, context }) => {
    await seed({ at: LONG_AGO, more: { ...read(Date.now()), [`quiz_attempts/${R}/${SLUG}`]: { key: '-Ofixture', startedAt: 1, stage: 'main', tries: 1, passedOnTry: 1 } } });
    await openSignedIn(page, context);
    await begin(page).click({ timeout: 180000 });
    await page.getByText('I understand — begin').click();
    await questions(page);
    await expect(page.getByText('+50 Scribbles')).toBeVisible();
    expect(await seen(page)).toEqual(['ready']);
  });
});

test.describe('ruling 88: the card says it counts', () => {
  const WINDOWS = { 'before the edition': [1, 10], during: [-1, 10], 'after it': [-10, -1] };
  const line = async (page, text) => {
    await expect(card(page).locator('[data-edition-counts], [data-edition-score]')).toHaveCount(text ? 1 : 0);
    if (!text) return;
    const p = card(page).locator('[data-edition-counts], [data-edition-score]');
    await expect(p).toHaveText(text);
    await expect(p.locator('a')).toHaveAttribute('href', '/leaderboard/winter-2026');
  };
  for (const [when, w] of Object.entries(WINDOWS)) {
    const during = when === 'during';
    test(`${when}: signed out, unread, ready, taken before, and used`, async ({ page, context }) => {
      await seed();
      state.editions = editionWindow(...w);
      const counts = during ? COUNTS() : null;
      const { calls } = await open(page, context);
      await expect(page.getByText('Sign in to take quiz')).toBeVisible({ timeout: 180000 });
      await everyWidth(page, () => line(page, counts));
      if (during) await expect(card(page).getByRole('link', { name: 'Winter edition', exact: true })).toBeVisible();
      await signIn(page);
      await expect(page.getByText('Read the story first to unlock the quiz.')).toBeVisible();
      await everyWidth(page, () => line(page, counts));
      await db.ref().update(read(Date.now()));
      await expect(begin(page)).toBeVisible();
      await everyWidth(page, () => line(page, counts));

      await db.ref(`quiz_submissions/${R}/${SLUG}`).set(taken(Date.now() - 5 * DAY));
      await expect(page.locator('[data-quiz-state="D"]')).toBeVisible();
      await everyWidth(page, () => line(page, counts));
      await expect(page.getByText('Your Winter edition attempt is open.')).toHaveCount(during ? 1 : 0);

      await db.ref().update({ [`editions/winter-2026/attempts/${R}/${SLUG}`]: { key: '-Oa', at: Date.now(), points: 40, tier: 'silver' }, [`editions/winter-2026/scores/${R}`]: { points: 120, reachedAt: 1, rankKey: 1, attemptKey: '-Oa' } });
      await page.reload();
      await expect(page.locator('[data-quiz-state="D"]')).toBeVisible();
      await everyWidth(page, () => line(page, during ? SCORE(120) : null));
      await expect(page.getByText('Your Winter edition attempt is open.')).toHaveCount(0);
      if (!during) expect(calls.filter((c) => c === 'status'), 'nothing extra is asked').toEqual([]);
    });
  }

  test('a first attempt during the edition scores for both, and says so; then the card shows the score', async ({ page, context }) => {
    await seed({ more: read(Date.now()) });
    state.editions = editionWindow(-1, 10);
    await openSignedIn(page, context);
    await begin(page).click({ timeout: 180000 });
    await answerIt(page);
    const over = page.locator('[data-quiz-overlay="result"]');
    await expect(over.getByText('Added to your wallet')).toBeVisible();
    await expect(over.locator('[data-also-edition]')).toHaveText('and 50 points for the Winter edition');
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 844 });
      const [a, b] = await over.evaluate((o) => { const w = [...o.querySelectorAll('div')].filter((d) => d.textContent === 'Added to your wallet').at(-1).getBoundingClientRect(); const e = o.querySelector('[data-also-edition]').getBoundingClientRect(); return [w.bottom <= e.top + 1, e.left >= 0 && e.right <= innerWidth && e.bottom <= innerHeight]; });
      expect([a, b], `at ${width}`).toEqual([true, true]);
    }
    await page.getByText('Skip', { exact: true }).click();
    await expect(page.locator('[data-edition-score]')).toHaveText(SCORE(50));
  });

  test('an edition-only attempt keeps today’s words', async ({ page, context }) => {
    await seed({ more: { ...read(Date.now()), [`quiz_submissions/${R}/${SLUG}`]: taken(Date.now() - 5 * DAY) } });
    state.editions = editionWindow(-1, 10);
    await openSignedIn(page, context);
    await page.getByRole('button', { name: /take it for the edition/i }).click({ timeout: 180000 });
    await answerIt(page);
    await expect(page.getByText('Added to your edition score')).toBeVisible();
    // Looked at once, while it is up: a check that retried would pass when the result closes itself.
    const words = await page.locator('[data-quiz-overlay="result"]').innerText();
    expect(words).toMatch(/edition score/i);
    expect(words).not.toMatch(/Winter|wallet/i);
  });
});
