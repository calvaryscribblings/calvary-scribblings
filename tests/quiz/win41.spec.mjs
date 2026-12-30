// WIN-4.1, ruling 103 — the card, the strip and the form with one essay; a page opened while the quiz still had
// two; and an old two-essay result on a quiz that has one now. The real /api/quiz answers (win3-harness).
//
//   npm run test:quiz:card
import { test, expect } from '@playwright/test';
import { db, SLUG, R, DAY, seed, state, editionWindow, openSignedIn } from './win3-harness.mjs';

test.use({ viewport: { width: 390, height: 844 } });
test.beforeEach(() => { state.editions = []; state.storyDelay = 0; });

const mcqs = Array.from({ length: 10 }, (_, i) => ({ question: `Fixture question ${i + 1}?`, options: ['Wrong one', 'Right one', 'Wrong two', 'Wrong three'] }));
const quiz = (essays) => ({
  [`cms_quizzes/${SLUG}/mcqs`]: mcqs, [`cms_quiz_answers/${SLUG}/mcqs`]: mcqs.map(() => ({ correctAnswer: 1 })),
  [`cms_quizzes/${SLUG}/essays`]: essays.map((question) => ({ question })), [`cms_quiz_answers/${SLUG}/essays`]: essays.map(() => ({ keywordPool: ['tide'], requiredMatches: 1 })),
  [`storyReads/${SLUG}/${R}`]: Date.now(),
});
const ONE = ['What does the lantern do here?'];
const TWO = [...ONE, 'What does the gull do here?'];
const card = (page) => page.locator('#quiz-card');
async function toTheQuestions(page) {
  await page.getByText('Begin Quiz', { exact: true }).click();
  await page.getByText('I understand — begin').click();
  await page.getByPlaceholder('Write your answer here…').first().fill('By the lantern.');
  await page.getByText('Check my answer').click();
  await expect(page.getByText('Fixture question 10?')).toBeVisible();
}
async function answer(page, words) {
  for (const b of await page.getByText('Right one', { exact: true }).all()) await b.click();
  const boxes = page.getByPlaceholder('Write your answer here…');
  const n = await boxes.count();
  for (let i = 0; i < words.length; i++) await boxes.nth(n - words.length + i).fill(words[i]);
  await page.getByText('Submit Quiz').click();
  await page.getByText('Skip', { exact: true }).click({ timeout: 60000 });
}
const FIRST = 'The lantern keeps the harbour awake, long enough for the fixture.';
const SECOND = 'The gull is only passing through, long enough for the fixture.';

test('one essay: the card, the strip and the form say so; three keep their own labels', async ({ page, context }) => {
  await seed({ more: quiz(ONE) });
  await openSignedIn(page, context);
  await expect(card(page).getByText('10 questions + 1 essay. One attempt.')).toBeVisible({ timeout: 180000 });
  await toTheQuestions(page);
  await expect(page.getByText('10 questions + 1 essay', { exact: true })).toBeVisible();
  await expect(page.getByText('1 Essay', { exact: true })).toBeVisible();
  await expect(page.getByText('Essay 1', { exact: true })).toHaveCount(0);
  await answer(page, [FIRST]);
  await expect.poll(async () => (await db.ref(`quiz_submissions/${R}/${SLUG}/tier`).get()).val()).toBe('platinum');

  await seed({ more: { ...quiz([...TWO, 'What does the tide do here?']), [`cms_quizzes/${SLUG}/mode`]: 'reader' } });
  await page.reload();
  await toTheQuestions(page);
  await expect(page.getByText('10 questions + 3 essays', { exact: true })).toBeVisible();
  for (const n of [1, 2, 3]) await expect(page.getByText(`Essay ${n}`, { exact: true })).toBeVisible();
});

test('a page opened while the quiz had two essays still submits after it has one', async ({ page, context }) => {
  await seed({ more: quiz(TWO) });
  await openSignedIn(page, context);
  await toTheQuestions(page);
  await expect(page.getByText(TWO[1])).toBeVisible();
  await db.ref().update(quiz(ONE));
  await answer(page, [FIRST, SECOND]);
  await expect.poll(async () => (await db.ref(`quiz_submissions/${R}/${SLUG}/essayAnswers`).get()).val()).toEqual([FIRST]);
});

test('an old result with two essays still shows, and its edition attempt is offered', async ({ page, context }) => {
  await seed({ more: { ...quiz(ONE), [`quiz_submissions/${R}/${SLUG}`]: { hardballPassed: true, attemptIndex: 1, mcqAnswers: [0, ...Array(9).fill(1)], essayAnswers: [FIRST, SECOND], mcqScore: 9, essayScore: 2, totalPercent: 91.67, tier: 'gold', pointsAwarded: 45, submittedAt: Date.now() - 5 * DAY } } });
  await openSignedIn(page, context);
  await expect(card(page).getByText('Gold', { exact: true })).toBeVisible({ timeout: 180000 });
  await expect(card(page).getByText('Where you slipped')).toBeVisible();
  state.editions = editionWindow(-1, 10);
  await page.addInitScript((e) => { window.__QUIZ_EDITIONS__ = e; }, state.editions);
  await page.reload();
  await expect(card(page).getByText('Your Winter edition attempt is open.')).toBeVisible();
  await expect(card(page).getByText('Gold', { exact: true })).toBeVisible();
});
