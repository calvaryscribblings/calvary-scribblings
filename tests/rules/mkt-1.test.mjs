// MKT-1 — the founders read the whole read ledger, and nobody else does (emulator).
//
// /admin/analytics reads `storyReads` in one go. Reads were allowed only under $slug, so that read
// was refused and every active-reader card failed with it.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, seed, assertFails, assertSucceeds, OWNER, STRANGER, FOUNDER_A, FOUNDER_B } from './helpers.mjs';

const SLUG = 'probe-story';
let env;
const as = (uid) => env.authenticatedContext(uid).database();
before(async () => {
  env = await makeEnv();
  await env.clearDatabase();
  await seed(env, { [`storyReads/${SLUG}/${STRANGER}`]: 1_790_000_000_000 });
});
after(async () => { await env?.cleanup(); });

describe('MKT-1 · storyReads, the whole node', () => {
  for (const uid of [FOUNDER_A, FOUNDER_B]) {
    test('a founder reads it', async () => {
      assert.ok((await assertSucceeds(as(uid).ref('storyReads').get())).child(SLUG).exists());
    });
  }
  test('a reader, and a visitor, are still refused', async () => {
    await assertFails(as(OWNER).ref('storyReads').get());
    await assertFails(env.unauthenticatedContext().database().ref('storyReads').get());
  });
  test('one story’s ledger reads as it did, and nobody writes it, founders included', async () => {
    await assertSucceeds(env.unauthenticatedContext().database().ref(`storyReads/${SLUG}`).get());
    for (const uid of [OWNER, FOUNDER_A]) await assertFails(as(uid).ref(`storyReads/${SLUG}/${uid}`).set(1));
  });
});

describe('MKT-1 · users_private/{uid}/newsletter', () => {
  const at = `users_private/${OWNER}/newsletter`;
  const YES = { answer: true, at: Date.now() - 1000, place: 'sign-up', words: 'Send me the Friday newsletter' };
  test('its owner keeps an answer, then marks it joined; they and the founders read it, nobody else does', async () => {
    await assertSucceeds(as(OWNER).ref(at).set(YES));
    await assertSucceeds(as(OWNER).ref(`${at}/joined`).set(Date.now() - 500));
    await assertSucceeds(as(OWNER).ref(at).get());
    await assertSucceeds(as(FOUNDER_A).ref(at).get());
    await assertFails(as(STRANGER).ref(at).get());
    await assertFails(env.unauthenticatedContext().database().ref(at).get());
  });
  test('nobody else writes it, and it holds these fields only', async () => {
    await assertFails(as(STRANGER).ref(at).set(YES));
    await assertFails(as(FOUNDER_A).ref(at).set(YES));
    for (const bad of [{ ...YES, extra: 1 }, { ...YES, answer: 'yes' }, { ...YES, place: 'Not A Place' }, { ...YES, at: Date.now() + 3600000 }, { ...YES, words: 'x'.repeat(301) }, { answer: true }, { ...YES, answer: false, joined: 1 }]) {
      await assertFails(as(OWNER).ref(at).set(bad));
    }
  });
  test('deleting the private node takes it too', async () => {
    await assertSucceeds(as(OWNER).ref(at).set(YES));
    await assertSucceeds(as(OWNER).ref(`users_private/${OWNER}`).set(null));
  });
});

describe('MKT-1 · source_labels, arrivals, signup_sources', () => {
  const at = () => Date.now() - 1000;
  const visitor = () => env.unauthenticatedContext().database();
  before(async () => { await seed(env, { 'source_labels/lynda': { at: 1_790_000_000_000 }, 'arrivals/lynda/2026-12-28': 3 }); });
  test('founders make a label once and read them; nobody else reads or makes one', async () => {
    await assertSucceeds(as(FOUNDER_A).ref('source_labels/spring-fair').set({ at: at() }));
    await assertFails(as(FOUNDER_B).ref('source_labels/spring-fair').set({ at: at() }));
    await assertFails(as(FOUNDER_A).ref('source_labels/spring-fair').remove());
    for (const bad of ['Lynda', 'two--dashes', '-x', 'share', 'gift', 'x'.repeat(33)]) await assertFails(as(FOUNDER_A).ref(`source_labels/${bad}`).set({ at: at() }));
    await assertFails(as(FOUNDER_A).ref('source_labels/more').set({ at: at(), note: 'x' }));
    await assertSucceeds(as(FOUNDER_B).ref('source_labels').get());
    for (const d of [as(OWNER), visitor()]) { await assertFails(d.ref('source_labels').get()); await assertFails(d.ref('source_labels/mine').set({ at: at() })); }
  });
  test('arrivals: founders read, no client writes', async () => {
    await assertSucceeds(as(FOUNDER_A).ref('arrivals').get());
    for (const d of [as(OWNER), visitor()]) await assertFails(d.ref('arrivals/lynda').get());
    for (const d of [as(FOUNDER_A), as(OWNER), visitor()]) await assertFails(d.ref('arrivals/lynda/2026-12-28').set(9));
  });
  test('a reader’s record is made once, by them, and only founders read it', async () => {
    const mine = `signup_sources/${OWNER}`;
    for (const bad of [{ label: 'nobody-made-this', at: at() }, { label: 'LYNDA', at: at() }, { label: 'lynda', site: 'direct', at: at() }, { at: at() }, { label: 'lynda' },
      { site: 'example.com/a/path', at: at() }, { site: 'https://example.com', at: at() }, { site: 'words', at: at() }, { site: 'direct', at: at(), email: 'x' }, { site: 'direct', at: Date.now() - 7200000 }]) {
      await assertFails(as(OWNER).ref(mine).set(bad));
    }
    await assertFails(as(STRANGER).ref(mine).set({ label: 'lynda', at: at() }));
    await assertFails(as(FOUNDER_A).ref(mine).set({ label: 'lynda', at: at() }));
    await assertSucceeds(as(OWNER).ref(mine).set({ label: 'lynda', at: at() }));
    await assertFails(as(OWNER).ref(mine).set({ label: 'share', at: at() }));
    await assertFails(as(OWNER).ref(`${mine}/label`).set('share'));
    await assertFails(as(OWNER).ref(mine).remove());
    for (const d of [as(OWNER), as(STRANGER), visitor()]) await assertFails(d.ref(mine).get());
    await assertSucceeds(as(FOUNDER_A).ref('signup_sources').get());
    for (const rec of [{ label: 'share' }, { label: 'gift' }, { site: 'direct' }, { site: 'unknown' }, { site: 'news.example.co.uk' }]) {
      await env.withSecurityRulesDisabled((c) => c.database().ref(`signup_sources/${STRANGER}`).remove());
      await assertSucceeds(as(STRANGER).ref(`signup_sources/${STRANGER}`).set({ ...rec, at: at() }));
    }
  });
});
