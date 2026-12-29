// MKT-1 — what the stage-two browser specs share: the seed, the fence, signing in, the newsletter
// Worker's stand-in. Invented people and stories only.
import { expect } from '@playwright/test';
import { getDatabase } from 'firebase-admin/database';
import { getAuth } from 'firebase-admin/auth';
import { adminApp, FOUNDER_A } from '../series/harness.mjs';
import { SUBSCRIBE_URL } from '../../app/lib/newsletter.js';

export { FOUNDER_A };
export const app = adminApp('mkt-1');
export const db = getDatabase(app);
export const auth = getAuth(app);
export const SLUG = 'mkt1-invented-tale';
export const TITLE = 'The Invented Tale';
export const PICTURE = 'https://firebasestorage.googleapis.com/v0/b/invented.test/o/share-cards%2Fmkt1-invented-tale-pictured%2F0123456789ab.jpg?alt=media&token=invented';
export const QUOTE = 'The tide keeps what the town forgets.';
const para = (n) => Array.from({ length: n }, (_, i) => `<p>An invented paragraph ${i + 1}. ${'The tide came in over the stones and went out again. '.repeat(5)}</p>`).join('');
const cover = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="20" height="30"><rect width="20" height="30" fill="#2a3a5a"/></svg>')}`;

export async function reset(extra = {}) {
  const at = Date.now() - 60000;
  const rec = { title: TITLE, author: 'Ada Fixture', authorUid: 'mkt1author', category: 'short', categoryName: 'Short Stories', subcategory: '', cover, trailerQuote: QUOTE, published: true, publishAt: new Date(at).toISOString(), publishedAtMs: at, date: new Date(at).toDateString() };
  await db.ref().set({
    // SHARE-1: two more, in the catalogue only (no index row, so no list shows them). They are here from the
    // start because a story's layout reads the catalogue once for the life of the server, as a build does.
    cms_stories: { [SLUG]: { ...rec, content: para(6) }, [`${SLUG}-pictured`]: { ...rec, shareCard: PICTURE }, [`${SLUG}-elsewhere`]: { ...rec, shareCard: 'https://elsewhere.example.test/x.jpg' } }, story_bodies: { [SLUG]: { content: para(6) } },
    cms_stories_index: { [SLUG]: { ...rec, url: `/stories/${SLUG}` } },
    ...extra,
  });
  const { users } = await auth.listUsers(1000);
  if (users.length) await auth.deleteUsers(users.map((u) => u.uid));
}
/** An account with a finished profile. */
export async function reader(uid, { email = `${uid}@example.test`, verified = true, days = 0, ...profile } = {}) {
  if (days) {
    const r = await auth.importUsers([{ uid, email, emailVerified: verified, displayName: 'Ada Fixture', metadata: { creationTime: new Date(Date.now() - days * 86400000).toUTCString() } }]);
    if (r.failureCount) throw r.errors[0].error;
  } else await auth.createUser({ uid, email, emailVerified: verified, displayName: 'Ada Fixture' });
  await db.ref(`users/${uid}`).set({ displayName: 'Ada Fixture', handle: uid, username: uid, createdAt: Date.now() - 86400000, ...profile });
  await db.ref(`users_private/${uid}/dob`).set('1990-01-01');
}

/** Localhost only. The newsletter Worker is answered here: `answer(body)` → a status or 'abort'. */
export async function fence(page, answer = () => 200) {
  await page.addInitScript(() => {
    const hide = () => { const st = document.createElement('style'); st.textContent = 'nextjs-portal { display: none !important; }'; (document.head || document.documentElement).appendChild(st); };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', hide); else hide();
  });
  const asked = [], refused = [];
  await page.context().route('**/*', async (route) => {
    const u = new URL(route.request().url());
    if (u.href === SUBSCRIBE_URL) {
      asked.push(JSON.parse(route.request().postData()));
      const r = await answer(asked.at(-1));
      return r === 'abort' ? route.abort('failed') : route.fulfill({ status: r, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: '{}' });
    }
    if (process.env.MKT_SHOTS && /^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname) && route.request().method() === 'GET') return route.continue();
    if (u.hostname !== 'localhost' && u.hostname !== '127.0.0.1') { refused.push(u.hostname); return route.abort(); }
    if (u.pathname.startsWith('/api/auth/')) return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' });
    if (u.pathname.startsWith('/api/')) return route.fulfill({ status: 404, contentType: 'application/json', body: '{"code":"not_found"}' });
    return route.continue();
  });
  return { asked, refused };
}
export async function signIn(page, uid) {
  await page.waitForFunction(() => !!window.__FB_EMULATOR_SIGNIN__, null, { timeout: 120000 });
  await page.evaluate((t) => window.__FB_EMULATOR_SIGNIN__(t), await auth.createCustomToken(uid));
}
export async function cookies(page, choice = 'Decline') {
  const b = page.getByRole('button', { name: new RegExp(`^${choice}$`, 'i') });
  await b.click({ timeout: 15000 });
  await expect(b).toHaveCount(0);
}
/** The next provider sign-in on this page answers with these claims (app/lib/firebase.js). */
export const popup = (page, claims) => page.evaluate((c) => { window.__FB_EMULATOR_POPUP__ = (id) => window.__FB_EMULATOR_IDP__(id, c); }, claims);
export const answerOf = async (uid) => (await db.ref(`users_private/${uid}/newsletter`).get()).val();
export const uidOf = async (email) => (await auth.getUserByEmail(email)).uid;
export async function openSignUp(page) {
  await page.locator('.cs-signin-btn').click();
  const modal = page.locator('.auth-backdrop');
  await modal.getByRole('button', { name: /Create one/ }).click();
  return modal;
}
export async function fillSignUp(modal, { email, handle }) {
  await modal.getByPlaceholder('Your name').fill('Ada Fixture');
  await modal.locator('#auth-handle').fill(handle);
  await modal.getByPlaceholder('you@example.com').fill(email);
  for (const p of await modal.locator('input[type=password]').all()) await p.fill('invented-pass');
  await modal.locator('input[type=date]').fill('1990-01-01');
}
export const noOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth <= 0);
