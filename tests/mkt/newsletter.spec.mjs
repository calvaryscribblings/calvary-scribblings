// MKT-1 part 4 — the newsletter when someone joins, in the real sign-up form and completion step.
import { test, expect } from '@playwright/test';
import { NEWSLETTER_ASK } from '../../app/lib/newsletterAccount.js';
import { SLUG, answerOf, cookies, db, auth, fence, fillSignUp, noOverflow, openSignUp, popup, reader, reset, signIn, uidOf } from './harness.mjs';

const tick = (page) => page.getByRole('checkbox', { name: /Send me the Friday newsletter/ });
const create = (modal) => modal.getByRole('button', { name: 'Create account' }).click();

test('sign-up by email: empty to start; a yes is kept, and joins only once the address is confirmed', async ({ page }) => {
  await reset();
  const { asked } = await fence(page);
  await page.goto('/about'); await cookies(page);
  const modal = await openSignUp(page);
  await expect(tick(page)).not.toBeChecked();
  await expect(modal).toContainText(NEWSLETTER_ASK.tick);
  await expect(modal).toContainText(NEWSLETTER_ASK.under);
  const [t, b] = [await tick(page).boundingBox(), await modal.getByRole('button', { name: 'Create account' }).boundingBox()];
  expect(t.y).toBeLessThan(b.y);
  expect((await page.locator('.nt label').boundingBox()).height).toBeGreaterThanOrEqual(44);
  await fillSignUp(modal, { email: 'new@example.test', handle: 'newreader' });
  await tick(page).check();
  await create(modal);
  await expect(modal).toContainText('Check your inbox.');
  const uid = await uidOf('new@example.test');
  await expect.poll(() => answerOf(uid)).toMatchObject({ answer: true, place: 'sign-up', words: `${NEWSLETTER_ASK.tick} ${NEWSLETTER_ASK.under}` });
  await page.waitForTimeout(3500);                 // one round of the verification poll
  expect(asked).toEqual([]);
  expect((await answerOf(uid)).joined).toBeUndefined();
  await auth.updateUser(uid, { emailVerified: true });
  await expect.poll(async () => (await answerOf(uid)).joined, { timeout: 15000 }).toBeGreaterThan(0);
  expect(asked).toEqual([{ email: 'new@example.test', name: 'Ada Fixture', place: 'sign-up' }]);
});

test('left empty, nothing is kept and nobody joins', async ({ page }) => {
  await reset();
  const { asked } = await fence(page);
  await page.goto('/about'); await cookies(page);
  const modal = await openSignUp(page);
  await fillSignUp(modal, { email: 'quiet@example.test', handle: 'quietreader' });
  await create(modal);
  await expect(modal).toContainText('Check your inbox.');
  const uid = await uidOf('quiet@example.test');
  await auth.updateUser(uid, { emailVerified: true });
  await expect(modal).toHaveCount(0, { timeout: 15000 });
  expect(await answerOf(uid)).toBeNull();
  expect(asked).toEqual([]);
});

for (const [name, provider, claims] of [
  ['Google', /Continue with Google/, { sub: 'g-1', email: 'g@example.test', email_verified: true, name: 'Ada Fixture' }],
  ['Apple', /Apple/, { sub: 'a-1', email: 'a@example.test', email_verified: true }],
]) {
  test(`${name}: the completion step asks, and joins at once; a failed join leaves the account complete and is tried again next visit`, async ({ page }) => {
    await reset();
    const answers = [500, 409];
    const { asked } = await fence(page, () => answers.shift());
    await page.goto('/about'); await cookies(page);
    await popup(page, claims);
    await page.locator('.cs-signin-btn').click();
    await page.locator('.auth-backdrop').getByRole('button', { name: provider }).click();
    const step = page.locator('.pc-backdrop');
    await expect(step).toBeVisible();
    await expect(tick(page)).not.toBeChecked();
    await step.locator('#pc-name').fill('Ada Fixture');
    await step.locator('#pc-dob').fill('1990-01-01');
    await step.locator('#pc-handle').fill('provided');
    await tick(page).check();
    await step.getByRole('button', { name: 'Continue' }).click();
    await expect(step).toHaveCount(0);
    const uid = await uidOf(claims.email);
    await expect.poll(() => asked.length).toBe(1);
    expect(asked[0]).toEqual({ email: claims.email, name: 'Ada Fixture', place: 'completion' });
    expect((await db.ref(`users/${uid}/handle`).get()).val()).toBe('provided');
    expect((await answerOf(uid)).joined).toBeUndefined();
    await page.reload();                             // the next visit; already on the list counts as done
    await expect.poll(async () => (await answerOf(uid)).joined, { timeout: 20000 }).toBeGreaterThan(0);
    expect(asked.length).toBe(2);
    await page.reload();
    await page.waitForTimeout(4000);
    expect(asked.length).toBe(2);
  });
}

test('the story-end box asks a visitor and a reader with no answer, and not an account that said yes', async ({ page }) => {
  await reset();
  await reader('asked1'); await reader('yes1'); await reader('no1');
  await db.ref('users_private/no1/newsletter').set({ answer: false, at: 1, place: 'library-card', words: 'x' });
  await db.ref('users_private/yes1/newsletter').set({ answer: true, at: 1, place: 'sign-up', words: 'x', joined: 1 });
  const { asked } = await fence(page);
  const box = page.locator('.nli-panel');
  await page.goto(`/stories/${SLUG}`); await cookies(page);
  await expect(box).toHaveCount(1);
  await signIn(page, 'yes1');
  await expect(box).toHaveCount(0);
  await signIn(page, 'asked1');
  await expect(box).toHaveCount(1);
  await signIn(page, 'no1');
  await expect(box).toHaveCount(0);
  await signIn(page, 'asked1');
  await expect(box).toHaveCount(1);
  await page.locator('#nli-email').fill('other@example.test');
  await page.getByRole('button', { name: 'Send me stories' }).click();
  await expect(box).toContainText('You’re on the list.');
  expect(asked).toEqual([{ email: 'other@example.test', name: 'Ada Fixture', place: 'story-end' }]);
});

test('the library card: asked once, from 30 days on, the answer kept', async ({ page }) => {
  await reset();
  await reader('card1', { days: 31 }); await reader('card2', { days: 31 }); await reader('card3', { days: 31, verified: false }); await reader('card4', { days: 29 });
  const { asked } = await fence(page);
  const card = page.locator('[data-newsletter-card]');
  await page.goto('/public-library'); await cookies(page);
  await expect(card).toHaveCount(0);
  await signIn(page, 'card1');
  await expect(card).toContainText('Want the Friday newsletter?');
  for (const b of await card.getByRole('button').all()) expect((await b.boundingBox()).height).toBeGreaterThanOrEqual(44);
  expect(await noOverflow(page)).toBe(true);
  await card.getByRole('button', { name: 'Yes please' }).click();
  await expect(card).toContainText('You’re on the list. See you on Friday.');
  expect(asked).toEqual([{ email: 'card1@example.test', name: 'Ada Fixture', place: 'library-card' }]);
  await signIn(page, 'card2');
  await card.getByRole('button', { name: 'No thanks' }).click();
  await expect(card).toHaveCount(0);
  await expect.poll(() => answerOf('card2')).toMatchObject({ answer: false, place: 'library-card' });
  await page.reload();
  await page.waitForTimeout(5000);
  await expect(card).toHaveCount(0);
  await signIn(page, 'card3');                       // not confirmed: not asked yet
  await page.waitForTimeout(2000);
  await expect(card).toHaveCount(0);
  await signIn(page, 'card4');                       // not yet 30 days
  await page.waitForTimeout(2000);
  await expect(card).toHaveCount(0);
  expect(asked.length).toBe(1);
});
