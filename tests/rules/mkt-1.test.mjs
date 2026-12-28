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
