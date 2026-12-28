// MKT-1 — the figures on /admin/analytics, over invented records.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  TEST_READER_NAME, computeActivation, computeActives, computeCohorts, countMembers, extractActivity, fourthWeek,
  monthlyAccounts, platformSplit, testReaderUids, undatedAccounts, withoutReaders,
} from '../../app/lib/analyticsMetrics.js';

const DAY = 86400000;
const NOW = Date.parse('2026-12-20T12:00:00Z');
const ago = (d) => NOW - d * DAY;
const DEVICE = '0b9d6c3e-1111-4222-8333-944455556666';
const NO_PROFILE = 'NoProfileUid0000000000000001';
const raw = {
  users: {
    joined: { displayName: 'A', handle: 'a', joinDate: ago(60), membership: 'gold' },
    created: { displayName: 'B', handle: 'b', createdAt: ago(60), readStories: { old: true }, membership: 'platinum' },
    neither: { displayName: 'C', handle: 'c', membership: { tier: 'gold' } },
    fresh: { displayName: 'D', handle: 'd', joinDate: ago(3) },
    founder: { displayName: 'F', handle: 'f', joinDate: ago(200), membership: 'platinum' },
    tester: { displayName: TEST_READER_NAME, createdAt: ago(20) },
    namesake: { displayName: TEST_READER_NAME, handle: 'namesake', createdAt: ago(20) },
  },
  storyReads: { one: { joined: ago(59), founder: ago(1), tester: ago(1), [DEVICE]: ago(2), [NO_PROFILE]: ago(20) }, two: { joined: ago(30) } },
  comments: { one: { c1: { authorUid: 'founder', createdAt: ago(1) }, c2: { authorUid: 'created', createdAt: ago(5) } } },
  squarePosts: { p1: { authorUid: 'founder', createdAt: ago(1) } },
};

describe('who is left out', () => {
  test('the test reader is its name AND no handle; a namesake with a handle is a reader', () => {
    assert.deepEqual(testReaderUids(raw.users), ['tester']);
    assert.match(readFileSync('tests/live/test-reader.mjs', 'utf8'), new RegExp(`TEST_READER_NAME = '${TEST_READER_NAME}'`));
  });
  test('they go from every node, and nothing is changed in place', () => {
    const r = withoutReaders(raw, ['founder', 'tester']);
    assert.doesNotMatch(JSON.stringify(r), /founder|"tester"/);
    assert.ok(raw.users.founder && raw.comments.one.c1);
    assert.ok(r.comments.one.c2);
  });
});

const r = withoutReaders(raw, ['founder', 'tester']);
const act = extractActivity(r);

test('signed in and signed out: a device is out; an account with no profile record is in', () => {
  const a = computeActives(act.byIdentity, NOW, act.isAccount);
  assert.deepEqual([a.wau, a.wauIn, a.wauOut], [2, 1, 1]);
  assert.deepEqual([a.mau, a.mauIn, a.mauOut], [3, 2, 1]);
});

test('an account is dated by joinDate, then createdAt; the ones with neither are counted', () => {
  assert.equal(undatedAccounts(r.users), 1);
  const c = computeCohorts(r, act, NOW);
  assert.equal(c.registered.reduce((n, x) => n + x.size, 0), 4, 'joined, created, fresh, namesake');
  assert.equal(c.anonymous.reduce((n, x) => n + x.size, 0), 1, 'the device alone');
  assert.equal(computeActivation(r, act).eligible, 4);
});

test('activation: the ledger or the reader’s own list; days only from the ledger', () => {
  const a = computeActivation(r, act);
  assert.equal(a.activated, 2);
  assert.equal(a.medianDays, 1);
});

test('the fourth week is days 28 to 34, and only once it is over', () => {
  const made = ago(60);
  assert.deepEqual(fourthWeek(made, [made + 28 * DAY], NOW), { due: true, active: true });
  assert.deepEqual(fourthWeek(made, [made + 27.9 * DAY, made + 35 * DAY], NOW), { due: true, active: false });
  assert.deepEqual(fourthWeek(ago(30), [ago(1)], NOW), { due: false, active: false });
});

test('new accounts by London month', () => {
  assert.deepEqual(monthlyAccounts(r, act, NOW), [
    { month: '2026-10', accounts: 2, read: 2, due: 2, active: 1 },
    { month: '2026-11', accounts: 1, read: 0, due: 0, active: 0 },
    { month: '2026-12', accounts: 1, read: 0, due: 0, active: 0 },
  ]);
  assert.equal(monthlyAccounts(r, act, NOW, '2026-12').length, 1);
});

test('members now: the scalar only, and a malformed one is nobody', () => {
  assert.deepEqual(countMembers(r.users), { gold: 1, platinum: 1, total: 2 });
});

test('platforms: by client name, within the range, the key check left out', () => {
  const clients = {
    '2026-12-01': { hit: { web__noversion: 9 } },
    '2026-12-19': { hit: { web__noversion: 3, 'ios__2_4_0__abc': 2, 'story-island-ios__1': 1, android__2: 4, unknown: 5, 'key-verify__noversion': 7 }, story: { web__noversion: 99 } },
  };
  assert.deepEqual(platformSplit(clients, '2026-12-10'), { web: 3, ios: 3, android: 4, other: 5, total: 15 });
  assert.deepEqual(platformSplit(null), { web: 0, ios: 0, android: 0, other: 0, total: 0 });
});

test('the page says nothing that stopped being true', () => {
  const page = readFileSync('app/admin/analytics/page.js', 'utf8');
  assert.doesNotMatch(page, /not yet populating|Ledger empty|Awaiting (read|instr)|No membership\/subscription|not stored yet|readerId build|writable by any|record-attempt/);
  assert.match(page, /withoutReaders\(fetched, \[\.\.\.FOUNDER_UIDS, \.\.\.testReaderUids\(fetched\.users\)\]\)/);
});

test('the counts script prints counts and nothing that names anyone', async () => {
  const { lines, newsletterCounts } = await import('../../scripts/compute-metrics.mjs');
  const subscribers = { a: { email: 'Ada@Example.test ' }, b: { email: 'ada@example.test', status: 'active' }, c: { email: 'gone@example.test', status: 'unsubscribed' }, d: { email: 'only@example.test' } };
  assert.deepEqual(newsletterCounts(subscribers, ['ada@example.test', 'gone@example.test']), { active: 2, withAccount: 1 });
  const out = lines({ raw: r, subscribers, emails: ['ada@example.test'], now: NOW, since: '2026-07' }).join('\n');
  assert.match(out, /accounts {16}5 /);
  assert.doesNotMatch(out, /@|joined|namesake|NoProfile|0b9d6c3e/);
});
