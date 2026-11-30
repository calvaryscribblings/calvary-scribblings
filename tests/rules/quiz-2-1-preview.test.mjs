// QUIZ-2.1 · founder_preview/{uid}/edition — the founder preview of a quiz edition, on the account.
//
// The node the web and the app already share (W4b: founder_preview/{uid} = true, the archive
// preview). The edition preview is one child of it, `edition: true`, so the app's edition round can
// follow the same flag. The archive preview's leaf `true` stays valid: the live code still writes it.
// Only that founder may read or write their own flag; the only value is true; nobody else can read
// it, write it, or plant one on a founder.

import { test, before, after, beforeEach, describe } from 'node:test';
import { makeEnv, seed, assertFails, assertSucceeds, OWNER, FOUNDER_A, FOUNDER_B } from './helpers.mjs';
import { editionPreviewPath } from '../../app/lib/editionPreviewPolicy.js';
import { founderPreviewPath } from '../../app/lib/gatePreviewPolicy.js';

let env, founderA, founderB, reader, anon;
before(async () => {
  env = await makeEnv();
  founderA = env.authenticatedContext(FOUNDER_A).database();
  founderB = env.authenticatedContext(FOUNDER_B).database();
  reader = env.authenticatedContext(OWNER).database();
  anon = env.unauthenticatedContext().database();
});
after(async () => { await env?.cleanup(); });
beforeEach(async () => { await env.clearDatabase(); });

describe('QUIZ-2.1 · founder_preview/{uid}/edition — the founder alone, and only ever true', () => {
  test('the path is a child of the shared node', () => {
    if (editionPreviewPath(FOUNDER_A) !== `founder_preview/${FOUNDER_A}/edition`) throw new Error(editionPreviewPath(FOUNDER_A));
  });

  test('LEGITIMATE: a founder turns their own edition preview on, reads it, and turns it off', async () => {
    await assertSucceeds(founderA.ref(editionPreviewPath(FOUNDER_A)).set(true));
    await assertSucceeds(founderA.ref(editionPreviewPath(FOUNDER_A)).get());
    await assertSucceeds(founderA.ref(founderPreviewPath(FOUNDER_A)).get());
    await assertSucceeds(founderA.ref(editionPreviewPath(FOUNDER_A)).remove());
  });

  test('the live code still works: the archive preview\'s leaf true, and its removal', async () => {
    await assertSucceeds(founderA.ref(founderPreviewPath(FOUNDER_A)).set(true));
    await assertSucceeds(founderA.ref(founderPreviewPath(FOUNDER_A)).remove());
  });

  test('turning the edition preview on over the archive leaf, and off again', async () => {
    await seed(env, { [founderPreviewPath(FOUNDER_A)]: true });
    await assertSucceeds(founderA.ref(editionPreviewPath(FOUNDER_A)).set(true));
    await assertSucceeds(founderA.ref(editionPreviewPath(FOUNDER_A)).remove());
  });

  test('the only value is true, and edition is the only child', async () => {
    await assertFails(founderA.ref(editionPreviewPath(FOUNDER_A)).set(false));
    await assertFails(founderA.ref(editionPreviewPath(FOUNDER_A)).set('1'));
    await assertFails(founderA.ref(editionPreviewPath(FOUNDER_A)).set({ on: true }));
    await assertFails(founderA.ref(founderPreviewPath(FOUNDER_A)).set({ edition: true, other: true }));
    await assertFails(founderA.ref(founderPreviewPath(FOUNDER_A)).set({ on: true }));
    await assertFails(founderA.ref(`${founderPreviewPath(FOUNDER_A)}/archive`).set(true));
  });

  test('a founder cannot touch the other founder\'s edition flag', async () => {
    await seed(env, { [editionPreviewPath(FOUNDER_B)]: true });
    await assertFails(founderA.ref(editionPreviewPath(FOUNDER_B)).get());
    await assertFails(founderA.ref(editionPreviewPath(FOUNDER_B)).remove());
    await assertFails(founderA.ref(editionPreviewPath(FOUNDER_B)).set(true));
    await assertSucceeds(founderB.ref(editionPreviewPath(FOUNDER_B)).get());
  });

  test('a reader cannot give themselves one, plant one on a founder, or read one', async () => {
    await assertFails(reader.ref(editionPreviewPath(OWNER)).set(true));
    await assertFails(reader.ref(editionPreviewPath(FOUNDER_A)).set(true));
    await assertFails(anon.ref(editionPreviewPath(FOUNDER_A)).set(true));
    await seed(env, { [editionPreviewPath(FOUNDER_A)]: true });
    await assertFails(reader.ref(editionPreviewPath(FOUNDER_A)).get());
    await assertFails(anon.ref(editionPreviewPath(FOUNDER_A)).get());
  });
});
