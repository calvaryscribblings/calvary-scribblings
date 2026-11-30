// QUIZ-2 — the edition's two jobs, through the real guard, against the database and Storage emulators:
//   scripts/editions/board.mjs   the public board, rebuilt during the edition
//   scripts/editions/close.mjs   the capture at the close, and the final board
// Invented records only.
//
//   npm run test:edition:emulator
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { openGuard, BACKUP_BUCKET } from '../../scripts/safety/guard.mjs';
import { runBoard } from '../../scripts/editions/board.mjs';
import { runClose } from '../../scripts/editions/close.mjs';
import { rankKey } from '../../app/lib/quizEditions.js';
import { auditEdition } from '../../app/lib/editionAudit.js';
import { FOUNDER_UIDS } from '../../app/lib/founders.js';

process.env.FIREBASE_DATABASE_EMULATOR_HOST ||= '127.0.0.1:9000';
process.env.FIREBASE_STORAGE_EMULATOR_HOST ||= '127.0.0.1:9199';
const NS = process.env.GCLOUD_PROJECT || 'demo-calvary-edition';
process.env.GUARD_DB_NAMESPACE = NS;
const DB = `http://${process.env.FIREBASE_DATABASE_EMULATOR_HOST}`;
const ST = `http://${process.env.FIREBASE_STORAGE_EMULATOR_HOST}`;
const OWNER = { Authorization: 'Bearer owner' };
const rget = async (p) => (await fetch(`${DB}/${p}.json?ns=${NS}`, { headers: OWNER })).json();
const rpatch = async (v) => fetch(`${DB}/.json?ns=${NS}`, { method: 'PATCH', headers: OWNER, body: JSON.stringify(v) });
const backups = async (name) => {
  const r = await fetch(`${ST}/storage/v1/b/${BACKUP_BUCKET}/o?prefix=${encodeURIComponent(`guard/${name}/`)}`, { headers: OWNER });
  return r.ok ? ((await r.json()).items || []).length : 0;
};

const DAY = 86400000;
const OPENS = Date.UTC(2026, 11, 1);
const ED = { id: 'winter-2026', opensAt: OPENS, closesAt: OPENS + 14 * DAY };
const DURING = OPENS + 3 * DAY;
const CLOSE = ED.closesAt;
// Invented uids, shaped like Firebase's.
const U = { ada: 'edAdaReader000000000000000001', bea: 'edBeaReader000000000000000002', cy: 'edCyReader0000000000000000003', free: 'edFreeReader00000000000000004', due: 'edPastDueReader0000000000005', test: 'edTestReader00000000000000006', lapse: 'edLapsesReader000000000000007', ghost: 'edGhostReader0000000000000008' };
const FOUNDER = FOUNDER_UIDS[0];
const sc = (points, reachedAt, key) => ({ points, reachedAt, rankKey: rankKey(points, reachedAt, OPENS), attemptKey: key });
const m = (o = {}) => ({ tier: 'gold', interval: 'monthly', rail: 'stripe', status: 'active', currentPeriodEnd: CLOSE + 10 * DAY, cancelAtPeriodEnd: false, stripeSubscriptionId: 'sub_invented', stripeCustomerId: 'cus_invented', ...o });

async function seedEdition() {
  await fetch(`${DB}/.json?ns=${NS}`, { method: 'DELETE', headers: OWNER });
  await rpatch({
    [`editions/${ED.id}/scores`]: {
      [U.ada]: sc(90, OPENS + 5000, '-Oada'), [U.bea]: sc(90, OPENS + 4000, '-Obea'), [U.cy]: sc(120, OPENS + 9000, '-Ocy'),
      [U.free]: sc(500, OPENS + 100, '-Ofree'), [U.due]: sc(400, OPENS + 100, '-Odue'), [U.test]: sc(300, OPENS + 100, '-Otest'),
      [U.lapse]: sc(200, OPENS + 100, '-Olapse'), [U.ghost]: sc(0, OPENS + 100, '-Oghost'), [FOUNDER]: sc(999, OPENS + 100, '-Ofounder'),
    },
    [`editions/${ED.id}/attempts`]: {
      [U.ada]: { s1: { key: '-Oada', at: OPENS + 5000, points: 90 } }, [U.bea]: { s1: { key: '-Obea', at: OPENS + 4000, points: 90 } },
      [U.cy]: { s1: { key: '-Ocy', at: OPENS + 9000, points: 120 } }, [U.free]: { s1: { key: '-Ofree', at: OPENS + 100, points: 500 } },
      [U.due]: { s1: { key: '-Odue', at: OPENS + 100, points: 400 } }, [U.test]: { s1: { key: '-Otest', at: OPENS + 100, points: 300 } },
      [U.lapse]: { s1: { key: '-Olapse', at: OPENS + 100, points: 200 } }, [U.ghost]: { s1: { key: '-Oghost', at: OPENS + 100, points: 0 } },
      [FOUNDER]: { s1: { key: '-Ofounder', at: OPENS + 100, points: 999 } },
    },
    memberships: {
      [U.ada]: m(), [U.bea]: m({ tier: 'platinum', interval: 'annual' }), [U.cy]: m({ cancelAtPeriodEnd: true, currentPeriodEnd: CLOSE + DAY }),
      [U.free]: m({ tier: 'free', status: 'cancelled' }), [U.due]: m({ status: 'past_due' }), [U.test]: m(),
      [U.lapse]: m({ cancelAtPeriodEnd: true, currentPeriodEnd: DURING + DAY }), [FOUNDER]: m(),
    },
    leaderboard: { [U.ada]: { displayName: 'Ada Invented' }, [U.bea]: { displayName: 'Bea Invented', leaderboardVisible: false } },
    [`users/${U.cy}/displayName`]: 'Cy Invented',
    'ops/edition_test_accounts': { [U.test]: true },
  });
}
const quiet = () => { const lines = []; return { lines, log: (s) => lines.push(String(s)) }; };
const noUids = (lines) => { for (const l of lines) for (const u of [...Object.values(U), FOUNDER]) assert.equal(l.includes(u), false, `a uid was printed: ${l}`); };
const guard = (name, apply, log) => openGuard(name, { argv: apply ? ['node', 'x', '--apply'] : ['node', 'x'], log });

beforeEach(seedEdition);

describe('QUIZ-2 · the board job', () => {
  test('no edition dated, or not open yet: nothing read, nothing written', async () => {
    const q = quiet();
    const g = await guard('edition-board', true, q.log);
    assert.equal((await runBoard(g, { edition: null, now: DURING, log: q.log })).action, 'none');
    assert.equal((await runBoard(g, { edition: ED, now: OPENS - 1, log: q.log })).action, 'not-open');
    assert.equal(await rget(`editions/${ED.id}/board`), null);
  });
  test('during the edition: eligible readers only, ranked, as things stand; written once, then left alone while unchanged', async () => {
    const q = quiet();
    const before = await backups('edition-board');
    const r = await runBoard(await guard('edition-board', true, q.log), { edition: ED, now: DURING, log: q.log });
    assert.equal(r.action, 'written');
    const b = await rget(`editions/${ED.id}/board`);
    assert.equal(b.as, 'live');
    assert.equal(b.at, DURING);
    // free, past-due, test, founder and the 0-pointer are off; lapse is still paid up DURING, so on.
    // Bea hid herself from leaderboards: ranked, unnamed. The lapsing reader has no name on file: 'Reader'.
    assert.deepEqual(b.rows.map((x) => [x.rank, x.name, x.points]), [[1, 'Reader', 200], [2, 'Cy Invented', 120], [3, '', 90], [4, 'Ada Invented', 90]]);
    assert.equal(b.eligible, 4);
    for (const row of b.rows) assert.deepEqual(Object.keys(row).sort(), ['name', 'points', 'rank', 'reachedAt']);
    assert.ok((await backups('edition-board')) > before, 'backed up before the write');
    const again = await runBoard(await guard('edition-board', true, q.log), { edition: ED, now: DURING + 60000, log: q.log });
    assert.equal(again.action, 'unchanged');
    assert.equal((await rget(`editions/${ED.id}/board`)).at, DURING, 'nothing rewritten');
    noUids(q.lines);
  });
  test('dry by default: the board it would write, counted, and nothing written', async () => {
    const q = quiet();
    const r = await runBoard(await guard('edition-board', false, q.log), { edition: ED, now: DURING, log: q.log });
    assert.equal(r.action, 'dry');
    assert.equal(await rget(`editions/${ED.id}/board`), null);
    noUids(q.lines);
  });
  test('after the close it never writes a live board: the close settles it', async () => {
    const q = quiet();
    const r = await runBoard(await guard('edition-board', true, q.log), { edition: ED, now: CLOSE, log: q.log });
    assert.equal(r.action, 'closed');
    assert.equal(await rget(`editions/${ED.id}/board`), null);
  });
});

describe('QUIZ-2 · the close', () => {
  test('before the close: nothing', async () => {
    const q = quiet();
    assert.equal((await runClose(await guard('edition-close', true, q.log), { edition: ED, now: CLOSE - 1, log: q.log })).action, 'not-closed');
    assert.equal(await rget(`editions/${ED.id}/close`), null);
  });
  test('dry by default: counts, nothing written', async () => {
    const q = quiet();
    const r = await runClose(await guard('edition-close', false, q.log), { edition: ED, now: CLOSE + 60000, log: q.log });
    assert.equal(r.action, 'dry');
    assert.deepEqual(r.counts, { candidates: 9, eligible: 3, founder: 1, test: 1, tier: 1, 'failed-payment': 1, lapsed: 1, eligibleWithoutPoints: 0, 'no-membership': 1 });
    assert.equal(await rget(`editions/${ED.id}/close`), null);
    noUids(q.lines);
  });
  test('--apply: each candidate\'s membership state and verdict at the close, the final standings, the final board, in one write', async () => {
    const q = quiet();
    const r = await runClose(await guard('edition-close', true, q.log), { edition: ED, now: CLOSE + 60000, log: q.log });
    assert.equal(r.action, 'captured');
    const c = await rget(`editions/${ED.id}/close`);
    assert.deepEqual([c.at, c.capturedAt, c.lateByMs], [CLOSE, CLOSE + 60000, 60000]);
    assert.deepEqual(Object.keys(c.standings).sort(), [...Object.values(U), FOUNDER].sort(), 'every reader with an edition score');
    assert.deepEqual([c.members[U.cy].eligible, c.members[U.cy].reason], [true, 'eligible'], 'cancelled, paid up past the close');
    assert.deepEqual([c.members[U.lapse].eligible, c.members[U.lapse].reason], [false, 'lapsed'], 'paid up during, not past the close');
    assert.deepEqual([c.members[U.due].reason, c.members[U.test].reason, c.members[FOUNDER].reason, c.members[U.free].reason], ['failed-payment', 'test', 'founder', 'tier']);
    assert.equal(JSON.stringify(c.members).includes('sub_invented') || JSON.stringify(c.members).includes('cus_invented'), false, 'no billing identifier is kept');
    const b = await rget(`editions/${ED.id}/board`);
    assert.equal(b.as, 'final');
    assert.deepEqual(b.rows.map((x) => [x.rank, x.points]), [[1, 120], [2, 90], [3, 90]]);
    noUids(q.lines);
    // The audit agrees with the capture.
    const a = auditEdition({ edition: ED, attempts: await rget(`editions/${ED.id}/attempts`), scores: await rget(`editions/${ED.id}/scores`), close: c, board: b, testAccounts: { [U.test]: true } });
    assert.deepEqual(a.problems, []);
  });
  test('it runs once: a second run stands down and changes nothing', async () => {
    const q = quiet();
    await runClose(await guard('edition-close', true, q.log), { edition: ED, now: CLOSE + 60000, log: q.log });
    const first = await rget(`editions/${ED.id}/close`);
    await rpatch({ [`memberships/${U.due}/status`]: 'active' });
    const r = await runClose(await guard('edition-close', true, q.log), { edition: ED, now: CLOSE + 120000, log: q.log });
    assert.equal(r.action, 'already');
    assert.deepEqual(await rget(`editions/${ED.id}/close`), first);
  });
  test('a late capture says how late, and says so in the log', async () => {
    const q = quiet();
    await runClose(await guard('edition-close', true, q.log), { edition: ED, now: CLOSE + 3 * 3600000, log: q.log });
    assert.equal((await rget(`editions/${ED.id}/close`)).lateByMs, 3 * 3600000);
    assert.ok(q.lines.some((l) => /LATE/.test(l)), q.lines.join('\n'));
  });
});
