// MKT-1 part 2 — where readers come from, through the real sign-up forms.
import { test, expect } from '@playwright/test';
import { cookies, db, fence, fillSignUp, openSignUp, reset, uidOf } from './harness.mjs';

const made = { source_labels: { lynda: { at: Date.now() - 60000 } } };
const record = async (uid) => (await db.ref(`signup_sources/${uid}`).get()).val();
const kept = (page) => page.evaluate(() => localStorage.getItem('cs_source'));
/** The counting Function's stand-in: knows 'lynda', 'share' and 'gift'. */
async function counting(page) {
  const seen = [];
  await page.route('**/api/arrive', (route) => {
    const { via } = JSON.parse(route.request().postData()); seen.push(via);
    const known = ['lynda', 'share', 'gift'].includes(via);
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ known, counted: known }) });
  });
  return seen;
}
async function join(page, email, handle) {
  const modal = await openSignUp(page);
  await fillSignUp(modal, { email, handle });
  await modal.getByRole('button', { name: 'Create account' }).click();
  await expect(modal).toContainText('Check your inbox.');
  return uidOf(email);
}

test('declined: the label crosses a page, is recorded once, and nothing is ever on the device', async ({ page }) => {
  await reset(made); await fence(page);
  const seen = await counting(page);
  await page.goto('/about?via=lynda');
  await expect.poll(() => seen).toEqual(['lynda']);
  expect(await kept(page)).toBeNull();                 // before any answer
  await cookies(page, 'Decline');
  await page.reload();
  await page.waitForTimeout(1500);
  expect(seen).toEqual(['lynda']);                     // a reload is the same visit
  await page.evaluate(() => { location.href = '/terms'; });
  await page.waitForURL('**/terms');
  const uid = await join(page, 'one@example.test', 'readerone');
  await expect.poll(() => record(uid)).toMatchObject({ label: 'lynda' });
  expect(Object.keys(await record(uid)).sort()).toEqual(['at', 'label']);
  expect(seen).toEqual(['lynda']);
  expect(await kept(page)).toBeNull();
});

test('accepted: kept from that press, through any number of pages, the first label over a later one', async ({ page }) => {
  await reset(made); await fence(page); const seen = await counting(page);
  await page.goto('/about?via=lynda');
  await expect.poll(() => seen).toEqual(['lynda']);
  expect(await kept(page)).toBeNull();
  await cookies(page, 'Accept');
  await expect.poll(() => kept(page)).toBe('{"label":"lynda"}');
  await page.goto('/terms');
  await page.goto('/privacy?via=share');
  await expect.poll(() => seen).toEqual(['lynda', 'share']);
  const uid = await join(page, 'two@example.test', 'readertwo');
  await expect.poll(() => record(uid)).toMatchObject({ label: 'lynda' });
  await expect.poll(() => kept(page)).toBeNull();      // done with
});

test('a label nobody made is dropped; with none, the site they came from or direct', async ({ page }) => {
  await reset(made); await fence(page); const seen = await counting(page);
  await page.goto('/about?via=nobody', { referer: 'https://www.example.com/a/private/path' });
  await expect.poll(() => seen).toEqual(['nobody']);
  await cookies(page, 'Accept');
  await expect.poll(() => kept(page)).toBe('{"site":"example.com"}');
  const uid = await join(page, 'three@example.test', 'readerthree');
  await expect.poll(() => record(uid)).toMatchObject({ site: 'example.com' });
});

test('Google on a gift’s page counts as gift, once the completion step is done', async ({ page }) => {
  await reset(made); await fence(page); const seen = await counting(page);
  await page.goto('/gift?via=lynda');
  await expect.poll(() => seen).toEqual(['lynda']);
  await cookies(page);
  await page.waitForFunction(() => !!window.__FB_EMULATOR_IDP__);
  await page.evaluate((c) => window.__FB_EMULATOR_IDP__('google.com', c), { sub: 'g-9', email: 'g9@example.test', email_verified: true, name: 'Ada Fixture' });
  const step = page.getByRole('button', { name: /^Continue$/ });
  await expect(step).toBeVisible({ timeout: 20000 });
  const uid = await uidOf('g9@example.test');
  expect(await record(uid)).toBeNull();                // not complete yet
  await page.locator('#pc-handle').fill('gninereader');
  const dob = page.locator('input[type=date]'); if (await dob.count()) await dob.fill('1990-01-01');
  await step.click();
  await expect.poll(() => record(uid)).toMatchObject({ label: 'gift' });
});

test('a label the rules refuse, and a write that never lands, leave the sign-up as it was', async ({ page }) => {
  await reset(made); await fence(page);
  await page.route('**/api/arrive', (route) => route.abort('failed'));   // so the page can't learn it is unknown
  let drop = false; const sent = [];
  await page.routeWebSocket(/:9000\//, (ws) => {
    const server = ws.connectToServer();
    ws.onMessage((m) => { if (String(m).includes('signup_sources')) { sent.push(String(m)); if (drop) return; } server.send(m); });
  });
  await page.goto('/about?via=nobody'); await cookies(page);
  const uid = await join(page, 'four@example.test', 'readerfour');
  await expect.poll(() => record(uid)).toMatchObject({ site: 'unknown' });   // refused, then counted without it
  expect(sent.length).toBe(2);
  await page.context().clearCookies();
  await page.evaluate(() => new Promise((r) => { const q = indexedDB.deleteDatabase('firebaseLocalStorageDb'); q.onsuccess = q.onerror = q.onblocked = r; }));
  drop = true; sent.length = 0;
  await page.goto('/about?via=lynda');
  const two = await join(page, 'five@example.test', 'readerfive');
  await expect.poll(() => sent.length).toBeGreaterThan(0);
  expect((await db.ref(`users/${two}/handle`).get()).val()).toBe('readerfive');
  expect(await record(two)).toBeNull();
});
