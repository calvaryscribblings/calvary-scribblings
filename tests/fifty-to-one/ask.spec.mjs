// FTO-6 §6 — THE PAGES ASK THEIR OWN QUESTIONS, in Chromium and WebKit, against the emulators. On iOS Safari,
// after a swipe back on a page that uses history.pushState, window.confirm() shows nothing and answers false.
// So here it is stubbed to do exactly that before the page loads, and every action must still ask, and work.
//
//   npm run test:fto:watermark   (this file runs in the same two-engine job)

import { test, expect, chromium, webkit } from '@playwright/test';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { ENV, PROJECT, install, put, wipe, tokenFor, clearAccounts } from './harness.mjs';
import { tables, J5 } from './judges-tables.mjs';
import { handleAdmin } from '../../functions/api/fifty-to-one/admin.js';
import { handleList } from '../../functions/api/fifty-to-one/list.js';
import { FTO_PATHS } from '../../app/lib/fiftyToOneEntry.js';
import { OPENS_MS } from '../../app/lib/fiftyToOne.js';
import { FOUNDER_UIDS } from '../../app/lib/founders.js';

const LOCAL = /^(localhost|127\.0\.0\.1|fonts\.googleapis\.com|fonts\.gstatic\.com)$/;
const ENGINES = { chromium: [chromium, { args: ['--disable-dev-shm-usage', '--no-sandbox', '--disable-gpu'] }], webkit: [webkit, { args: [], env: { ...process.env, LIBGL_ALWAYS_SOFTWARE: '1', GALLIUM_DRIVER: 'softpipe' } }] };
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true };
const CLIENT_DB = `http://${process.env.FIREBASE_DATABASE_EMULATOR_HOST || '127.0.0.1:9000'}`;

let admin;
test.beforeAll(() => { install(); admin = initializeApp({ projectId: PROJECT }, 'fto-ask'); });
test.afterAll(async () => { await deleteApp(admin); await wipe(); await clearAccounts(); });
test.beforeEach(async () => { await wipe(); await clearAccounts(); });

/** A page in `engine`, confirm() answering false unseen as Safari's does; any pop-up that does open is kept. */
async function withPage(engine, baseURL, options, fn) {
  const [type, launch] = ENGINES[engine];
  const browser = await type.launch(launch);
  try {
    const page = await (await browser.newContext({ baseURL, serviceWorkers: 'block', ...options })).newPage();
    const popups = [];
    page.on('dialog', (d) => { popups.push(d.message()); d.dismiss().catch(() => {}); });
    await page.addInitScript(() => { window.__asked = []; window.confirm = (m) => { window.__asked.push(m); return false; }; try { localStorage.setItem('cs_cookie_consent', 'declined'); } catch { /* no storage yet */ } });
    await page.route('**/*', (r) => (LOCAL.test(new URL(r.request().url()).hostname) ? r.continue() : r.abort()));
    await fn(page);
    expect(popups, 'a browser pop-up opened').toEqual([]);
    expect(await page.evaluate(() => window.__asked), 'window.confirm was called').toEqual([]);
  } finally { await browser.close(); }
}
async function signIn(page, uid) {
  const seed = (path, v) => fetch(`${CLIENT_DB}/${path}.json?ns=calvary-scribblings-default-rtdb`, { method: 'PUT', headers: { Authorization: 'Bearer owner' }, body: JSON.stringify(v) });
  await seed(`users/${uid}/displayName`, 'Ever Obi'); await seed(`users/${uid}/handle`, `reader${uid.slice(0, 6).toLowerCase()}`); await seed(`users_private/${uid}/dob`, '1990-01-01');
  await page.waitForFunction(() => !!window.__FB_EMULATOR_SIGNIN__, null, { timeout: 120_000 });
  await page.evaluate((t) => window.__FB_EMULATOR_SIGNIN__(t), await getAuth(admin).createCustomToken(uid));
}

/** The judging room's Function, invented: two entries, and every call that writes. `fail` refuses the next submit. */
async function room(page, id = 'one') {
  const calls = [], scored = {}, state = { fail: false };
  const round = { id, name: id === 'two' ? 'Round two' : 'Round one', cut: 5_000, due: 'Sunday 24 January', dueLong: '23:59 London time on Sunday 24 January', thirdDue: 'Tuesday 26 January' };
  let left = ['F2O-014', 'F2O-015'];
  await page.route('**/api/fifty-to-one/judging', async (route) => {
    const b = JSON.parse(route.request().postData());
    const say = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (!['pile', 'read'].includes(b.action)) calls.push([b.action, b.entryNo, b.score].filter((x) => x !== undefined).join(' '));
    if (b.action === 'pile') return say({ judge: { name: 'Ever Obi' }, round, pile: { done: Object.keys(scored).length, total: left.length, thirds: [], toScore: left.filter((n) => !scored[n]).map((no) => ({ no, title: 'An Invented Title', state: 'to_read', kind: 'first' })), scored: left.filter((n) => scored[n]).map((no) => ({ no, title: 'An Invented Title', state: 'scored', score: scored[no], submittedAt: 1, kind: 'first' })) } });
    if (b.action === 'read') return say({ judge: { name: 'Ever Obi' }, round, title: 'An Invented Title', words: 600, synopsis: 'An invented synopsis.', paragraphs: Array.from({ length: 6 }, () => ({ k: 'p', runs: [{ t: `${'word '.repeat(99)}end.` }] })), score: null, note: '', savedAt: null, submittedAt: null, endsAt: null });
    if (b.action === 'save') return say({ savedAt: 1_800_000_000_000 });
    if (b.action === 'submit') { if (state.fail) { state.fail = false; return say({ error: 'An invented failure.' }, 503); } scored[b.entryNo] = b.score; return say({ submittedAt: 1_800_000_000_000 }); }
    left = left.filter((n) => n !== b.entryNo); return say({ ok: true });
  });
  return { calls, state };
}
const q = (page) => page.locator('[data-question]');
const yes = (page) => q(page).locator('button').first(), no = (page) => q(page).locator('button').last();
const focused = (page, loc) => expect.poll(() => loc.evaluate((e) => e === document.activeElement)).toBe(true);

for (const engine of Object.keys(ENGINES)) {
  test(`FTO-6 in ${engine}: on a phone, back from one entry and into another, a score still asks and is sent once`, async ({ baseURL }) => {
    await withPage(engine, baseURL, PHONE, async (page) => {
      const r = await room(page);
      await page.goto('/fifty-to-one/judging'); await signIn(page, (await tokenFor()).uid);
      await page.locator('[data-pile-item="F2O-014"] button').tap();
      await expect(page.locator('[data-reading="F2O-014"]')).toBeVisible();
      await page.goBack();
      await page.locator('[data-pile-item="F2O-015"] button').tap();
      await expect(page.locator('[data-reading="F2O-015"]')).toBeVisible();
      const submit = page.getByRole('button', { name: 'Submit your score' });
      await page.getByRole('button', { name: '7, seven' }).tap();
      await expect(page.locator('[data-saved]')).toContainText('Saved at');
      await submit.tap();
      await expect(q(page).locator('p')).toHaveText('Submit 7? Once you submit, your score is locked.');
      await expect(yes(page)).toHaveText('Submit 7'); await expect(no(page)).toHaveText('Not yet');
      // the look: white, at most 380px, clear of the edges by 16px; each answer a 44px target
      const look = await q(page).evaluate((el) => { const c = getComputedStyle(el), b = el.getBoundingClientRect(), i = getComputedStyle(el.firstElementChild.nextElementSibling || el.firstElementChild); return { bg: c.backgroundColor, radius: c.borderRadius, border: c.borderTopColor, pad: i.padding, size: getComputedStyle(el.querySelector('p')).fontSize, left: b.left, right: innerWidth - b.right, width: b.width, moves: c.animationName + c.transitionDuration }; });
      expect(look).toMatchObject({ bg: 'rgb(255, 255, 255)', radius: '20px', border: 'rgb(228, 216, 239)', pad: '26px', size: '20px', moves: 'none0s' });
      expect(Math.min(look.left, look.right)).toBeGreaterThanOrEqual(16); expect(look.width).toBeLessThanOrEqual(380);
      for (const b of [yes(page), no(page)]) expect((await b.boundingBox()).height).toBeGreaterThanOrEqual(44);
      await yes(page).tap();
      await expect(page.locator('[data-locked]')).toContainText('Your score of 7 is locked.');
      expect(r.calls).toEqual(['save F2O-015 7', 'submit F2O-015 7']);
      // a question still open when the reader goes back is a no
      await page.goBack();
      await page.locator('[data-pile-item="F2O-014"] button').tap();
      await page.getByRole('button', { name: 'I recognise this entry' }).tap();
      await expect(q(page)).toBeVisible();
      await page.goBack();
      await expect(page.locator('[data-pile]')).toBeVisible();
      await expect(q(page)).toHaveCount(0);
      expect(r.calls).toHaveLength(2);
    });
  });

  test(`FTO-6 in ${engine}: “Not yet”, Escape and a press outside send nothing; Tab stays inside; a failure is said; stepping aside in both rounds`, async ({ baseURL }) => {
    await withPage(engine, baseURL, { viewport: { width: 1280, height: 900 } }, async (page) => {
      const r = await room(page);
      await page.goto('/fifty-to-one/judging?read=F2O-014'); await signIn(page, (await tokenFor()).uid);
      const submit = page.locator('.ftj-submit'), aside = page.locator('.ftj-recog');
      await page.getByRole('button', { name: '8, eight' }).click();
      await expect(page.locator('[data-saved]')).toContainText('Saved at');
      const outside = () => page.mouse.click(20, 450);
      for (const [button, answers, refuse] of [[submit, ['Submit 8', 'Not yet'], () => no(page).click()], [submit, ['Submit 8', 'Not yet'], () => page.keyboard.press('Escape')], [submit, ['Submit 8', 'Not yet'], outside], [aside, ['Step aside', 'Keep reading'], () => no(page).click()], [aside, ['Step aside', 'Keep reading'], () => page.keyboard.press('Escape')], [aside, ['Step aside', 'Keep reading'], outside]]) {
        await button.click();
        await expect(q(page).locator('button')).toHaveText(answers);
        await refuse();
        await expect(q(page)).toHaveCount(0);
        await focused(page, button);
      }
      expect(r.calls).toEqual(['save F2O-014 8']);
      // announced as a dialog named by its question; the page behind can't be pressed; Tab goes round the two answers
      await submit.click();
      await expect(page.getByRole('dialog', { name: 'Submit 8? Once you submit, your score is locked.' })).toBeVisible();
      expect(await q(page).evaluate((el) => el.matches(':modal'))).toBe(true);
      for (const [key, at] of [['Tab', yes], ['Tab', no], ['Tab', yes], ['Shift+Tab', no], ['Shift+Tab', yes]]) { await page.keyboard.press(key); await focused(page, at(page)); }
      // a press that ends outside but began on the question isn't an answer
      const b = await q(page).boundingBox();
      await page.mouse.move(b.x + 10, b.y + 10); await page.mouse.down(); await page.mouse.move(20, 450); await page.mouse.up();
      await expect(q(page)).toBeVisible();
      // refused by the server: said beside the button, and it can be pressed again; two presses in one frame send once
      r.state.fail = true;
      await yes(page).evaluate((e) => { e.click(); e.click(); });
      await expect(page.locator('[data-scoring] [role="alert"]')).toHaveText('An invented failure.');
      await submit.click(); await page.keyboard.press('Tab'); await page.keyboard.press('Enter');
      await expect(page.locator('[data-locked]')).toContainText('Your score of 8 is locked.');
      expect(r.calls).toEqual(['save F2O-014 8', 'submit F2O-014 8', 'submit F2O-014 8']);
      for (const [round, words] of [['one', 'Step aside on this entry? It goes to another judge, and leaves your pile.'], ['two', 'Step aside on this entry? It leaves your pile, and its mark comes from the other judges alone.']]) {
        await page.unroute('**/api/fifty-to-one/judging');
        const next = await room(page, round);
        await page.goto('/fifty-to-one/judging?read=F2O-015');
        await aside.click();
        await expect(q(page).locator('p')).toHaveText(words);
        await yes(page).click();
        await expect(page.locator('[data-pile]')).toBeVisible();
        await expect(page.locator('[data-pile-item="F2O-015"]')).toHaveCount(0);
        expect(next.calls).toEqual(['stepAside F2O-015']);
      }
    });
  });

  test(`FTO-6 in ${engine}: every action on the admin page that asked with a pop-up asks on the page, and works`, async ({ baseURL }) => {
    await withPage(engine, baseURL, { viewport: { width: 1280, height: 900 } }, async (page) => {
      const now = OPENS_MS - 86_400_000, sent = [];
      let which = 'panel', ready = {};
      const real = (h) => async (route) => { const r = route.request(); const res = await h({ env: ENV, request: new Request(r.url(), { method: 'POST', headers: new Headers(r.headers()), body: r.postDataBuffer() }) }, { now }); await route.fulfill({ status: res.status, contentType: 'application/json', body: await res.text() }); };
      page.on('request', (r) => { if (/\/api\/fifty-to-one\/(admin|rounds)$/.test(r.url())) { const b = JSON.parse(r.postData()); if (!['read', 'state'].includes(b.action)) sent.push(b.action); } });
      await page.route('**/api/fifty-to-one/admin', real(handleAdmin));
      await page.route('**/api/fifty-to-one/list', real(handleList));
      await page.route('**/api/fifty-to-one/rounds', (route) => { const d = tables(which, now); for (const k of ['round', 'roundTwo']) if (d[k]?.state === 'open') Object.assign(d[k], ready); return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(d) }); });
      const f = await tokenFor({ uid: FOUNDER_UIDS[0] }), k = await tokenFor();
      await put(FTO_PATHS.testEntry('T-001'), { state: 'standing', title: 'An Invented Title', wordCount: 72000 });
      await page.goto('/admin/fifty-to-one'); await signIn(page, f.uid);
      const panel = page.locator('[data-judging-admin]');
      /** Ask, refuse (nothing sent, the focus back), ask again, agree: one call. */
      const press = async (button, words, action, label) => {
        const own = label || (await button.textContent()), before = sent.length;
        await button.click();
        await expect(q(page).locator('p')).toHaveText(words);
        await expect(q(page).locator('button')).toHaveText([own, 'Not now']);
        await no(page).click();
        await expect(q(page)).toHaveCount(0);
        await focused(page, button);
        expect(sent.length).toBe(before);
        await button.click(); await yes(page).click();
        await expect.poll(() => sent.slice(before)).toEqual([action]);
        await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
      };
      const btn = (name, root = page) => root.getByRole('button', { name, exact: true }).first();
      await page.getByPlaceholder('Her account’s email address').fill(k.email);
      await btn('Grant access').click();
      await expect(page.locator('[data-keeper="granted"]')).toBeVisible();
      await press(btn('Remove access'), 'Remove names access? She will no longer see the list.', 'removeKeeper');
      await press(btn('Hold the deletion'), 'Hold the deletion? It won’t run until a founder releases the hold.', 'hold');
      await press(btn('Delete test entries'), 'Delete every test entry? Their records, files, claims and emails’ records go, and can’t be brought back.', 'clearTests');

      const show = async (state, more = {}) => {
        which = state; ready = more;
        await btn('Test round', panel).click(); await expect(panel).toHaveAttribute('data-test-round', 'on');
        await btn('The real round', panel).click(); await expect(panel).toHaveAttribute('data-test-round', 'off');
        await panel.locator(`[data-round-tab="${state.startsWith('two') || more.two ? 'two' : 'one'}"]`).click();
      };
      const name = J5[0][1], three = J5[2][1];
      await show('panel');
      await press(btn('Send the welcome', panel), `Send ${name} the judges’ welcome email?`, 'sendWelcome');
      await press(btn('Remove', panel), `Remove ${name} from the panel?`, 'removeJudge');
      await press(btn('Open round one', panel), 'Open round one? Each standing entry goes to two judges, and their piles open.', 'open');
      await show('one-open', { canClose: true });
      await press(btn('Hand over what’s left', panel), `Hand ${J5[1][1]}’s 13 unscored entries to the least busy judges?`, 'handover');
      await press(btn('Remind those still reading', panel), `Email a reminder now to ${three}?`, 'remind');
      await press(btn('Close round one', panel), 'Close round one? The marks are worked out and the longlist made.', 'close');
      await show('one-closed', { two: true });
      await press(btn('Open round two', panel), 'Open round two? Every judge gets every longlisted entry, bar any they stepped aside on in round one, and their piles open.', 'open');
      await show('two-open', { canClose: true, allIn: true });
      await press(btn('Remind those still reading', panel), `Email a reminder now to ${three}?`, 'remind');
      await press(btn('Close round two', panel), 'Close round two? The marks are worked out and the shortlist made.', 'close');
      await show('two-closed');
      const picks = panel.locator('[data-panel-pick]'), rec = btn('Record the panel’s choice', panel);
      const nos = [];
      for (let i = 0; i < await picks.count() && await rec.isDisabled(); i++) { await picks.nth(i).check(); nos.push(await picks.nth(i).getAttribute('data-panel-pick')); }
      await press(rec, `Record the panel’s choice: ${nos.join(' and ')}? The result then settles.`, 'recordPanel');
    });
  });
}
