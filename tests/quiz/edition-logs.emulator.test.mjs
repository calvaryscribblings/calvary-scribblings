// QUIZ-2.1 — WHAT THE EDITION JOBS PRINT. This repository is public, so the logs of its Actions runs
// are too (W12). The board, the close and the audit run here as the workflow and a founder run them,
// as whole processes, against the database and Storage emulators, on fixture readers whose names,
// uids and emails are planted in every record the jobs read. If any of them reaches the output, on
// stdout or stderr, a dry run or a write, a first run or a second, the test fails. The output is
// checked RAW, before scripts/ops/log-guard.mjs would mask it: the guard is the second layer, and a
// slip it caught would still be a red run. Then the same output goes through the log guard, which
// must pass it unmasked.
//
// Where each job's guard backup goes (never to a log, never to an artifact):
//   board  gs://calvary-scribblings-default-rtdb-backups/guard/edition-board/<stamp>/batch-N.json
//   close  gs://calvary-scribblings-default-rtdb-backups/guard/edition-close/<stamp>/batch-N.json
//   audit  none: it is read-only (readOnlyDb) and writes nothing
// The log prints only that location, which carries a timestamp and no reader.
//
//   npm run test:edition:emulator
import { test, describe, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { rankKey } from '../../app/lib/quizEditions.js';
import { londonMidnight, WINTER_2026 } from '../../app/lib/leaderboards.js';

const LENGTH_DAYS = WINTER_2026.lengthDays;   // QUIZ-2.2: the entry's own length (15)
import { findIdentifiers } from '../../scripts/ops/redact.mjs';
import { BACKUP_BUCKET } from '../../scripts/safety/guard.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
process.env.FIREBASE_DATABASE_EMULATOR_HOST ||= '127.0.0.1:9000';
process.env.FIREBASE_STORAGE_EMULATOR_HOST ||= '127.0.0.1:9199';
const NS = process.env.GCLOUD_PROJECT || 'demo-calvary-edition';
const DB = `http://${process.env.FIREBASE_DATABASE_EMULATOR_HOST}`;
const ST = `http://${process.env.FIREBASE_STORAGE_EMULATOR_HOST}`;
const OWNER = { Authorization: 'Bearer owner' };
const rget = async (p) => (await fetch(`${DB}/${p}.json?ns=${NS}`, { headers: OWNER })).json();
const rpatch = async (v) => fetch(`${DB}/.json?ns=${NS}`, { method: 'PATCH', headers: OWNER, body: JSON.stringify(v) });
const DAY = 86400000;
const ED = 'winter-2026';

/** 00:00 London, `daysAgo` London days before today. */
function midnightDaysAgo(daysAgo) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: 'numeric', day: 'numeric' })
    .formatToParts(new Date()).filter((x) => x.type !== 'literal').map((x) => [x.type, Number(x.value)]));
  return londonMidnight(p.year, p.month, p.day - daysAgo);
}

// Fixture readers: uids shaped like Firebase's (28 mixed-case letters and digits), names, emails.
const R = [
  { uid: 'Fx7qLm2PzR9tVb4KwN8cYd3HsJ1e', name: 'Philippa Fixturewell', email: 'philippa.fixturewell@example.org', points: 140, tier: 'gold' },
  { uid: 'Qa2WsX3EdC4RfV5TgB6YhN7UjM8i', name: 'Barnaby Inventedson', email: 'barnaby@fixture-mail.example', points: 120, tier: 'platinum' },
  { uid: 'Zk9Lp8Oi7Uy6Tr5Ee4Ww3Qq2Aa1s', name: 'Cordelia Madeup', email: 'cordelia.madeup@example.net', points: 90, tier: 'gold', hidden: true },
  { uid: 'Mn3Bv4Cx5Zl6Kj7Hg8Fd9Sa0Pq1w', name: 'Desmond Notreal', email: 'desmond.notreal@example.com', points: 400, tier: 'free' },
  { uid: 'Hy6Gt5Fr4De3Sw2Aq1Zx0Cv9Bn8m', name: 'Eulalia Testcase', email: 'eulalia@testcase.example', points: 300, tier: 'gold', test: true },
];
const SECRETS = R.flatMap((r) => [r.uid, r.name, r.email, r.name.split(' ')[0], r.name.split(' ')[1], r.email.split('@')[0]]);

async function seed(opensAt) {
  await fetch(`${DB}/.json?ns=${NS}`, { method: 'DELETE', headers: OWNER });
  const closesAt = opensAt + LENGTH_DAYS * DAY + 3600000 * 2;   // past any clock change; only "after the close" matters here
  const scores = {}, attempts = {}, memberships = {}, leaderboard = {}, users = {};
  R.forEach((r, i) => {
    const at = opensAt + (i + 1) * 60000;
    const key = `-OFixture${i}`;
    scores[r.uid] = { points: r.points, reachedAt: at, rankKey: rankKey(r.points, at, opensAt), attemptKey: key };
    attempts[r.uid] = { 'quiz-fixture': { key, at, points: r.points } };
    memberships[r.uid] = { tier: r.tier, interval: 'monthly', rail: 'stripe', status: r.tier === 'free' ? 'cancelled' : 'active', currentPeriodEnd: closesAt + 30 * DAY, cancelAtPeriodEnd: false, stripeSubscriptionId: `sub_${r.uid}`, stripeCustomerId: `cus_${r.uid}`, email: r.email };
    leaderboard[r.uid] = { displayName: r.name, ...(r.hidden ? { leaderboardVisible: false } : {}) };
    users[r.uid] = { displayName: r.name, email: r.email, username: r.name.toLowerCase().replace(/\W/g, '') };
  });
  await rpatch({
    [`editions/${ED}/scores`]: scores, [`editions/${ED}/attempts`]: attempts, memberships, leaderboard, users,
    'ops/edition_test_accounts': { [R.find((r) => r.test).uid]: true },
  });
}

function run(script, args, opensAt) {
  const r = spawnSync(process.execPath, [script, ...args], {
    cwd: ROOT, encoding: 'utf8', timeout: 120000,
    env: { ...process.env, GUARD_DB_NAMESPACE: NS, GCLOUD_PROJECT: NS, EDITION_TEST_OPENS_AT: String(opensAt) },
  });
  return { code: r.status, out: `${r.stdout || ''}\n${r.stderr || ''}` };
}
function guarded(out) {
  const r = spawnSync(process.execPath, ['scripts/ops/log-guard.mjs'], { cwd: ROOT, input: out, encoding: 'utf8' });
  return { code: r.status, out: r.stdout };
}
// Any 6-character run of a fixture uid counts too: a prefix ("the first N characters") is a leak.
const UID_RUNS = R.flatMap((r) => Array.from({ length: r.uid.length - 5 }, (_, i) => r.uid.slice(i, i + 6)));
function clean(label, out) {
  for (const s of SECRETS) assert.equal(out.includes(s), false, `${label}: a fixture value reached the output (${s.length} chars)`);
  for (const s of UID_RUNS) assert.equal(out.includes(s), false, `${label}: part of a fixture uid reached the output`);
  assert.deepEqual(findIdentifiers(out).map((h) => h.kind), [], `${label}: something identifier-shaped reached the output`);
  for (const s of ['sub_', 'cus_']) assert.equal(out.includes(s), false, `${label}: a billing identifier reached the output`);
  const g = guarded(out);
  assert.equal(g.code, 0, `${label}: the log guard had to mask something`);
}
const backups = async (name) => {
  const r = await fetch(`${ST}/storage/v1/b/${BACKUP_BUCKET}/o?prefix=${encodeURIComponent(`guard/${name}/`)}`, { headers: OWNER });
  return r.ok ? ((await r.json()).items || []).map((o) => o.name) : [];
};

describe('QUIZ-2.1 · nothing from the edition jobs reaches a log', () => {
  const OPEN = midnightDaysAgo(2);        // open now
  const CLOSED = midnightDaysAgo(16);     // closed two days ago

  before(async () => { await seed(OPEN); });

  test('the fixture is what the jobs read: every planted value is in the database they run on', async () => {
    const u = await rget(`users/${R[0].uid}`);
    assert.equal(u.email, R[0].email);
    assert.equal((await rget(`leaderboard/${R[1].uid}`)).displayName, R[1].name);
    assert.equal((await rget(`memberships/${R[2].uid}`)).email, R[2].email);
  });

  test('the board, dry and then --apply, and again unchanged: no name, uid or email in the output', async () => {
    await seed(OPEN);
    const dry = run('scripts/editions/board.mjs', [], OPEN);
    assert.equal(dry.code, 0, dry.out);
    assert.match(dry.out, /DRY RUN/);
    clean('board (dry)', dry.out);
    const before = await backups('edition-board');
    const wet = run('scripts/editions/board.mjs', ['--apply'], OPEN);
    assert.equal(wet.code, 0, wet.out);
    clean('board (apply)', wet.out);
    const b = await rget(`editions/${ED}/board`);
    assert.equal(b.as, 'live');
    assert.ok(b.rows.some((x) => x.name === R[0].name), 'the board itself does carry names: it is public by design, and the log is not');
    const after = await backups('edition-board');
    assert.ok(after.length > before.length, 'backed up');
    assert.ok(after.every((n) => n.startsWith('guard/edition-board/')), 'the board\'s backups go to guard/edition-board/');
    assert.match(wet.out, /gs:\/\/calvary-scribblings-default-rtdb-backups\/guard\/edition-board\/[0-9TZ-]+-[0-9a-f]{6}\/batch-\d+\.json/, 'the log names where, and nothing else');
    const again = run('scripts/editions/board.mjs', ['--apply'], OPEN);
    assert.equal(again.code, 0, again.out);
    assert.match(again.out, /unchanged/);
    clean('board (unchanged)', again.out);
  });

  test('the close, dry, --apply, and a second run: no name, uid or email in the output', async () => {
    await seed(CLOSED);
    const dry = run('scripts/editions/close.mjs', [], CLOSED);
    assert.equal(dry.code, 0, dry.out);
    clean('close (dry)', dry.out);
    const wet = run('scripts/editions/close.mjs', ['--apply'], CLOSED);
    assert.equal(wet.code, 0, wet.out);
    clean('close (apply)', wet.out);
    const c = await rget(`editions/${ED}/close`);
    assert.ok(Number.isFinite(c.capturedAt), 'captured');
    assert.ok((await backups('edition-close')).every((n) => n.startsWith('guard/edition-close/')), 'the close\'s backups go to guard/edition-close/');
    const second = run('scripts/editions/close.mjs', ['--apply'], CLOSED);
    assert.equal(second.code, 0, second.out);
    assert.match(second.out, /already captured/);
    clean('close (second run)', second.out);
  });

  test('a stale claim fails the job, and still prints no reader', async () => {
    await seed(CLOSED);
    await rpatch({ [`editions/${ED}/close`]: { claim: { at: CLOSED + LENGTH_DAYS * DAY, run: 'f00d00' } } });
    const r = run('scripts/editions/close.mjs', ['--apply'], CLOSED);
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /STALE CLAIM/);
    clean('close (stale claim)', r.out);
  });

  test('the audit, during the edition and after the close: no name, uid or email in the output, and it writes nothing', async () => {
    await seed(OPEN);
    run('scripts/editions/board.mjs', ['--apply'], OPEN);
    const during = run('scripts/leaderboard-audit.mjs', [ED], OPEN);
    assert.match(during.out, /READ-ONLY/, during.out);
    clean('audit (during)', during.out);
    await seed(CLOSED);
    run('scripts/editions/close.mjs', ['--apply'], CLOSED);
    const closedState = JSON.stringify(await rget(`editions/${ED}`));
    const before = (await backups('')).length;
    const after = run('scripts/leaderboard-audit.mjs', [ED], CLOSED);
    assert.equal(after.code, 0, after.out);
    assert.match(after.out, /the close checks out/);
    clean('audit (closed)', after.out);
    assert.equal(JSON.stringify(await rget(`editions/${ED}`)), closedState, 'the audit wrote nothing');
    assert.equal((await backups('')).length, before, 'and made no backup');
  });

  test('the audit that finds problems prints checks and counts, never the readers', async () => {
    await seed(OPEN);
    // A score that no longer rebuilds from its attempts.
    await rpatch({ [`editions/${ED}/scores/${R[0].uid}/points`]: 999, [`editions/${ED}/scores/${R[1].uid}/reachedAt`]: OPEN - DAY });
    const r = run('scripts/leaderboard-audit.mjs', [ED], OPEN);
    assert.match(r.out, /check\(s\) failed/, r.out);
    assert.notEqual(r.code, 0, 'a failing audit exits non-zero');
    clean('audit (problems)', r.out);
  });

  test('a failing job prints no reader either: the close against an unreachable database', () => {
    const r = spawnSync(process.execPath, ['scripts/editions/close.mjs', '--apply'], {
      cwd: ROOT, encoding: 'utf8', timeout: 60000,
      env: { ...process.env, GUARD_DB_NAMESPACE: NS, EDITION_TEST_OPENS_AT: String(CLOSED), FIREBASE_DATABASE_EMULATOR_HOST: '127.0.0.1:9', FIREBASE_STORAGE_EMULATOR_HOST: '127.0.0.1:9' },
    });
    assert.notEqual(r.status, 0);
    clean('close (unreachable)', `${r.stdout}\n${r.stderr}`);
  });
});

describe('QUIZ-2.1 · the workflow sends nothing anywhere else', () => {
  const yml = readFileSync(new URL('../../.github/workflows/edition.yml', import.meta.url), 'utf8');
  test('no artifact is uploaded, no cache is saved, nothing is echoed from the database', () => {
    assert.equal(/upload-artifact|actions\/cache|GITHUB_STEP_SUMMARY/.test(yml), false);
  });
  test('every job it runs pipes stdout and stderr through the log guard, under pipefail', () => {
    const runs = [...yml.matchAll(/^\s*node scripts\/(?!ops\/log-guard)[^\n]+$/gm)].map((m) => m[0].trim());
    assert.ok(runs.length >= 2, runs.join('\n'));
    for (const line of runs) assert.match(line, /2>&1 \| node scripts\/ops\/log-guard\.mjs$/, line);
    const steps = yml.split(/\n\s*- name: /).filter((s) => /node scripts\/editions\//.test(s));
    for (const s of steps) assert.match(s, /shell: bash/, s.split('\n')[0]);
  });
  test('the test seam is ignored in production: EDITION_TEST_OPENS_AT works only with the database emulator', async () => {
    const { datedEditions, testEditionBoard } = await import('../../scripts/editions/data.mjs');
    const { QUIZ_EDITIONS } = await import('../../app/lib/quizEditions.js');
    assert.equal(testEditionBoard({ EDITION_TEST_OPENS_AT: String(midnightDaysAgo(2)) }), null);
    assert.equal(datedEditions({ EDITION_TEST_OPENS_AT: String(midnightDaysAgo(2)) }), QUIZ_EDITIONS);
    assert.equal(/EDITION_TEST_OPENS_AT/.test(yml), false, 'the workflow never sets it');
  });
});
