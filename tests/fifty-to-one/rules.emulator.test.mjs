// FTO-2.1 — the Fifty to One nodes are closed to every client, founders included.
//
//   npm run test:fto:emulator
//   (firebase emulators:exec --only database,storage --project demo-calvary-fto … tests/fifty-to-one/*.emulator.test.mjs)
//
//   fifty_to_one/**              the switch, the tally, the claims, the entries, the mail ledger, test entries
//   fifty_to_one_identities/**   the only join of a person to an entry
//
// Every actor: signed out, a reader, the reader whose own uid keys a claim, and both founders.
// Reads of each node, each child and each parent; set, update, push and remove on each. Only the
// entry and admin Functions read or write these, with the service account's OAuth token, which these
// rules do not bind. Real database rules (database.rules.json), the database emulator, a demo- project.

import { test, before, after, beforeEach } from 'node:test';
import { makeEnv, seed, assertFails, OWNER, STRANGER, FOUNDER_A, FOUNDER_B } from '../rules/helpers.mjs';
import { FTO_PATHS } from '../../app/lib/fiftyToOneEntry.js';

let env;
const actors = {};

before(async () => {
  env = await makeEnv({ projectId: 'demo-calvary-fto' });
  actors.anon = env.unauthenticatedContext().database();
  actors.reader = env.authenticatedContext(STRANGER).database();
  actors.claimant = env.authenticatedContext(OWNER).database();
  actors.founderA = env.authenticatedContext(FOUNDER_A).database();
  actors.founderB = env.authenticatedContext(FOUNDER_B).database();
});
after(async () => { await env?.cleanup(); });
beforeEach(async () => {
  await env.clearDatabase();
  await seed(env, {
    [FTO_PATHS.control]: { mode: 'auto', latched: false, changedAt: 1, changedBy: FOUNDER_A },
    [FTO_PATHS.tally]: { issued: 3, standing: 3 },
    [FTO_PATHS.claim(OWNER)]: { state: 'entered', at: 1, entryNo: 'F2O-001' },
    [FTO_PATHS.entry('F2O-001')]: { title: 'A Novel', wordCount: 72000, receivedAt: 1, country: 'GB', state: 'standing' },
    [FTO_PATHS.mail('F2O-001')]: { sent: true, at: 1 },
    [FTO_PATHS.identity('F2O-001')]: { uid: OWNER, fullName: 'A Writer', penName: null, email: 'writer@example.test' },
    [FTO_PATHS.testEntry('T-001')]: { title: 'A Test', wordCount: 50000, receivedAt: 1, country: 'NG' },
  });
});

const READS = [
  'fifty_to_one', FTO_PATHS.control, FTO_PATHS.tally, 'fifty_to_one/claims', FTO_PATHS.claim(OWNER),
  'fifty_to_one/entries', FTO_PATHS.entry('F2O-001'), `${FTO_PATHS.entry('F2O-001')}/title`,
  'fifty_to_one/mail', FTO_PATHS.mail('F2O-001'), 'fifty_to_one/test', FTO_PATHS.testEntry('T-001'),
  'fifty_to_one_identities', FTO_PATHS.identity('F2O-001'), `${FTO_PATHS.identity('F2O-001')}/email`,
];

const WRITES = [
  [FTO_PATHS.control, { mode: 'open', latched: false, changedAt: 2, changedBy: 'x' }],
  [FTO_PATHS.tally, { issued: 50, standing: 0 }],
  [`${FTO_PATHS.tally}/standing`, 0],
  [FTO_PATHS.claim(OWNER), null],
  [FTO_PATHS.claim(STRANGER), { state: 'entered', at: 2, entryNo: 'F2O-002' }],
  [FTO_PATHS.entry('F2O-002'), { title: 'Mine', wordCount: 60000, receivedAt: 2, country: 'GB' }],
  [`${FTO_PATHS.entry('F2O-001')}/eligibility`, { status: 'eligible' }],
  [FTO_PATHS.mail('F2O-002'), { sent: true }],
  [FTO_PATHS.identity('F2O-002'), { uid: STRANGER }],
  [FTO_PATHS.testEntry('T-002'), { title: 'x' }],
];

for (const [who] of [['anon'], ['reader'], ['claimant'], ['founderA'], ['founderB']]) {
  test(`${who}: reads nothing under either node`, async () => {
    for (const path of READS) await assertFails(actors[who].ref(path).get());
  });

  test(`${who}: writes nothing under either node`, async () => {
    const db = actors[who];
    for (const [path, value] of WRITES) {
      await assertFails(db.ref(path).set(value));
      if (value && typeof value === 'object') await assertFails(db.ref(path).update(value));
      await assertFails(db.ref(path).remove());
    }
    await assertFails(db.ref('fifty_to_one/entries').push({ title: 'x' }));
    await assertFails(db.ref('fifty_to_one').set(null));
    await assertFails(db.ref('fifty_to_one_identities').set(null));
    await assertFails(db.ref().update({ [FTO_PATHS.tally]: { issued: 0, standing: 0 } }));
  });
}
