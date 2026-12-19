// QUIZ-2 — THE WINTER 2026 EDITION, its pure half: the config, who can win, the public board, the
// tie order, and the audit. No database, no network.
//
//   node --test tests/quiz/edition.test.mjs        (npm run test:edition)
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  WINTER_2026, SUMMER_2026, BOARDS, PROGRAM_PRIZE_POOL, PROGRAM_EDITIONS,
  prizePool, quizEdition, isDated, editionLive, editionInView, londonMidnight,
} from '../../app/lib/leaderboards.js';
import { QUIZ_EDITIONS, quizEditionsFrom, openEdition, rankKey, compareStanding } from '../../app/lib/quizEditions.js';
import { editionEligibility, ELIGIBLE_TIERS, ELIGIBLE_INTERVALS } from '../../app/lib/editionEligibility.js';
import { projectBoard, BOARD_MAX_ROWS, BOARD_PATH } from '../../app/lib/editionBoard.js';
import { auditEdition } from '../../app/lib/editionAudit.js';
import { FOUNDER_UIDS } from '../../app/lib/founders.js';
import { NOT_SPONSORS, CONTACT_EMAIL, winterTerms } from '../../app/lib/editionTerms.js';

const DAY = 86400000;
const AT = Date.UTC(2026, 11, 15, 0, 0, 0);          // an instant to judge "as things stand" at
const LATER = AT + 30 * DAY;

/** A member's detail record, as the two rails write it. */
const member = (o = {}) => ({
  tier: 'gold', interval: 'monthly', rail: 'stripe', status: 'active', currentPeriodEnd: LATER,
  cancelAtPeriodEnd: false, stripeSubscriptionId: 'sub_fixture', stripeCustomerId: 'cus_fixture', ...o,
});

describe('QUIZ-2 · the terms: the ruled lines, word for word', () => {
  test('both not-a-sponsor lines, exactly as ruled (pinned here, never read back from the module)', () => {
    assert.deepEqual([...NOT_SPONSORS], [
      'Apple is not a sponsor of, or involved in, this competition.',
      'Google is not a sponsor of, or involved in, this competition.',
    ]);
  });
  test('the contact address, the prizes, and no price or join wording', () => {
    assert.equal(CONTACT_EMAIL, 'contact@calvaryscribblings.co.uk');
    const text = winterTerms().join(' ');
    assert.match(text, /1st £50 · 2nd £30 · 3rd £20/);
    assert.doesNotMatch(text, /\bjoin (now|today|gold|platinum)\b|subscribe|per (month|year)|\/\s*(month|year)/i);
  });
});

describe('QUIZ-2 · the config: one place, off until dated AND approved (QUIZ-2.2)', () => {
  test('Winter 2026: board winter-2026, three prizes of £50 / £30 / £20, the programme pool', () => {
    assert.equal(WINTER_2026.boardId, 'winter-2026');
    assert.equal(WINTER_2026.edition, 'Winter 2026');
    assert.deepEqual(WINTER_2026.prizes, [{ place: 1, amount: 50 }, { place: 2, amount: 30 }, { place: 3, amount: 20 }]);
    assert.equal(prizePool(WINTER_2026), PROGRAM_PRIZE_POOL);
    assert.equal(BOARDS['winter-2026'], WINTER_2026);
    assert.ok(PROGRAM_EDITIONS.includes(WINTER_2026) && PROGRAM_EDITIONS.includes(SUMMER_2026));
  });
  test('QUIZ-2.2: dated, terms not approved: no edition open, nothing for the endpoint', () => {
    const unapproved = { ...WINTER_2026, termsApproved: false };
    assert.equal(isDated(unapproved), true);
    assert.equal(editionLive(unapproved), false);
    assert.deepEqual(quizEditionsFrom([unapproved]), [], 'the endpoint sees no edition until the terms are approved');
    assert.equal(editionInView(WINTER_2026.startsAt, [unapproved]), null, 'no banner, no button');
  });
  test('WIN-1 (19 Dec 2026): Winter is dated and approved, so the endpoint scores it from its opening', () => {
    assert.equal(WINTER_2026.termsApproved, true);
    assert.equal(editionLive(WINTER_2026), true);
    assert.deepEqual(QUIZ_EDITIONS.map((e) => e.id), ['winter-2026']);
    assert.equal(editionInView(WINTER_2026.startsAt)?.boardId, 'winter-2026');
  });
  test('the eligibility rule lives in the config: Gold or Platinum, monthly or annual', () => {
    assert.deepEqual(WINTER_2026.eligibility.tiers, ELIGIBLE_TIERS);
    assert.deepEqual(WINTER_2026.eligibility.intervals, ELIGIBLE_INTERVALS);
    assert.deepEqual(ELIGIBLE_TIERS, ['gold', 'platinum']);
    assert.deepEqual(ELIGIBLE_INTERVALS, ['monthly', 'annual']);
  });
  test('dated: lengthDays from opening day, London midnight to London midnight, and the endpoint sees the same window', () => {
    const opensAt = londonMidnight(2026, 12, 1);
    assert.equal(opensAt, Date.UTC(2026, 11, 1, 0, 0, 0), 'GMT in December');
    const w = quizEdition({ ...WINTER_2026, opensAt, lengthDays: 14 });
    assert.equal(w.startsAt, opensAt);
    assert.equal(w.endsAt + 1, londonMidnight(2026, 12, 15), 'closes at 00:00 London on day 15');
    assert.equal(w.windowLabel, '1 – 14 December 2026');
    assert.ok(isDated(w));
  });
  test('two weeks across a clock change are still fourteen London days (a spring edition)', () => {
    const opensAt = londonMidnight(2027, 3, 20);
    const w = quizEdition({ ...WINTER_2026, opensAt, lengthDays: 14 });
    assert.equal(w.endsAt + 1, londonMidnight(2027, 4, 3));
    assert.equal(w.endsAt + 1 - opensAt, 14 * DAY - 3600000, 'BST starts in the window: one hour shorter');
  });
  test('an opening time that is not London midnight is refused', () => {
    assert.throws(() => quizEdition({ ...WINTER_2026, opensAt: londonMidnight(2026, 12, 1) + 3600000 }), /midnight/);
  });
  test('editionInView: the live edition whose lead-in / window / tail holds now, else nothing', () => {
    const w = quizEdition({ ...WINTER_2026, opensAt: londonMidnight(2026, 12, 1), lengthDays: 14, termsApproved: true });
    const eds = [SUMMER_2026, w];
    assert.equal(editionInView(w.startsAt - 8 * DAY, eds), null);
    assert.equal(editionInView(w.startsAt - 6 * DAY, eds), w);
    assert.equal(editionInView(w.endsAt + 13 * DAY, eds), w);
    assert.equal(editionInView(w.endsAt + 15 * DAY, eds), null);
    assert.equal(editionInView(SUMMER_2026.startsAt + DAY, eds), SUMMER_2026);
  });
});

describe('QUIZ-2 · who can win (each ruled case)', () => {
  const judge = (uid, d, o = {}) => editionEligibility(uid, d, { at: AT, testAccounts: {}, ...o });
  test('Gold and Platinum, monthly and annual, active and paid past the moment: eligible', () => {
    for (const tier of ['gold', 'platinum']) for (const interval of ['monthly', 'annual']) {
      assert.deepEqual(judge('r1', member({ tier, interval })), { eligible: true, reason: 'eligible' }, `${tier} ${interval}`);
    }
    assert.equal(judge('r1', member({ rail: 'paystack', stripeSubscriptionId: undefined, paystackSubscriptionCode: 'SUB_x' })).eligible, true, 'Paystack too');
  });
  test('cancelled but paid up past the moment: eligible', () => {
    assert.equal(judge('r1', member({ cancelAtPeriodEnd: true, currentPeriodEnd: AT + DAY })).eligible, true);
  });
  test('cancelled and NOT paid past the moment: not eligible (lapsed)', () => {
    assert.deepEqual(judge('r1', member({ cancelAtPeriodEnd: true, currentPeriodEnd: AT })), { eligible: false, reason: 'lapsed' });
  });
  test('a failed payment: not eligible, however far the period runs', () => {
    assert.deepEqual(judge('r1', member({ status: 'past_due', currentPeriodEnd: LATER })), { eligible: false, reason: 'failed-payment' });
  });
  test('an ended subscription: not eligible', () => {
    assert.deepEqual(judge('r1', member({ status: 'cancelled', tier: 'free' })), { eligible: false, reason: 'tier' });
    assert.deepEqual(judge('r1', member({ status: 'cancelled' })), { eligible: false, reason: 'ended' });
  });
  test('day and week passes do not count, even a Platinum pass', () => {
    assert.deepEqual(judge('r1', { pass: { kind: 'week', tier: 'platinum', expiresAt: LATER } }), { eligible: false, reason: 'pass-only' });
    assert.deepEqual(judge('r1', { tier: 'free', pass: { kind: 'day', tier: 'gold', expiresAt: LATER } }), { eligible: false, reason: 'pass-only' });
  });
  test('Free, or no membership at all: not eligible', () => {
    assert.deepEqual(judge('r1', null), { eligible: false, reason: 'no-membership' });
    assert.deepEqual(judge('r1', member({ tier: 'free' })), { eligible: false, reason: 'tier' });
  });
  test('an interval that is not monthly or annual: not eligible', () => {
    assert.deepEqual(judge('r1', member({ interval: 'weekly' })), { eligible: false, reason: 'interval' });
    assert.deepEqual(judge('r1', member({ interval: undefined })), { eligible: false, reason: 'interval' });
  });
  test('founders: excluded, whatever their membership', () => {
    for (const uid of FOUNDER_UIDS) assert.deepEqual(judge(uid, member()), { eligible: false, reason: 'founder' });
  });
  test('a comped membership: excluded (no paid rail, no subscription, or marked a comp)', () => {
    assert.deepEqual(judge('r1', member({ rail: undefined })), { eligible: false, reason: 'comp' });
    assert.deepEqual(judge('r1', member({ stripeSubscriptionId: undefined })), { eligible: false, reason: 'comp' });
    assert.deepEqual(judge('r1', member({ rail: 'paystack' })), { eligible: false, reason: 'comp' }, 'a Paystack record must carry a Paystack subscription');
    assert.deepEqual(judge('r1', member({ source: 'comp' })), { eligible: false, reason: 'comp' });
    assert.deepEqual(judge('r1', member({ comp: true })), { eligible: false, reason: 'comp' });
  });
  test('test accounts on the private list: excluded', () => {
    assert.deepEqual(judge('t1', member(), { testAccounts: { t1: true } }), { eligible: false, reason: 'test' });
    assert.equal(judge('t2', member(), { testAccounts: { t1: true } }).eligible, true);
  });
  test('the moment matters: eligible as things stand, not at a close the period does not reach', () => {
    const d = member({ currentPeriodEnd: AT + DAY });
    assert.equal(editionEligibility('r1', d, { at: AT }).eligible, true);
    assert.equal(editionEligibility('r1', d, { at: AT + 2 * DAY }).eligible, false);
  });
  test('no moment, no verdict: `at` is required', () => {
    assert.throws(() => editionEligibility('r1', member(), {}), /at/);
  });
});

describe('QUIZ-2 · the public board: eligible readers only, bounded, no shared ranks', () => {
  const score = (points, reachedAt, attemptKey) => ({ points, reachedAt, rankKey: rankKey(points, reachedAt, 0), attemptKey });
  const base = () => ({
    scores: {
      a: score(90, 5000, '-Oa'), b: score(90, 4000, '-Ob'), c: score(120, 9000, '-Oc'),
      free: score(500, 1000, '-Of'), past: score(400, 1000, '-Op'), zero: score(0, 1000, '-Oz'),
      [FOUNDER_UIDS[0]]: score(999, 1000, '-Ox'), test: score(300, 1000, '-Ot'),
    },
    memberships: { a: member(), b: member({ tier: 'platinum', interval: 'annual' }), c: member(), free: member({ tier: 'free' }), past: member({ status: 'past_due' }), zero: member(), [FOUNDER_UIDS[0]]: member(), test: member() },
    names: { a: { displayName: 'Ada' }, b: { displayName: 'Bea' }, c: { displayName: 'Cy' } },
    testAccounts: { test: true },
    at: AT,
  });
  test('ranks eligible readers 1, 2, 3 by points; nobody ineligible, nobody on 0', () => {
    const p = projectBoard(base());
    assert.deepEqual(p.rows.map((r) => [r.rank, r.name, r.points]), [[1, 'Cy', 120], [2, 'Bea', 90], [3, 'Ada', 90]]);
    assert.equal(p.eligible, 3);
  });
  test('a row carries rank, name, points and reachedAt, and nothing else (no uid, no billing)', () => {
    for (const r of projectBoard(base()).rows) assert.deepEqual(Object.keys(r).sort(), ['name', 'points', 'rank', 'reachedAt']);
  });
  test('the tie: same points → whoever reached them first; same millisecond → the earlier attempt', () => {
    const b = base();
    assert.deepEqual(projectBoard(b).rows.slice(1).map((r) => r.name), ['Bea', 'Ada'], 'Bea reached 90 at 4000, Ada at 5000');
    b.scores.a = score(90, 4000, '-Oa'); b.scores.b = score(90, 4000, '-Ob');
    assert.deepEqual(projectBoard(b).rows.slice(1).map((r) => [r.rank, r.name]), [[2, 'Ada'], [3, 'Bea']], 'same ms: -Oa began first');
  });
  test('no shared ranks, ever', () => {
    const b = base();
    b.scores.a = score(90, 4000, '-Oa'); b.scores.b = score(90, 4000, '-Oa');   // the impossible: an identical key
    const ranks = projectBoard(b).rows.map((r) => r.rank);
    assert.deepEqual(ranks, [...new Set(ranks)]);
  });
  test('bounded: never more than BOARD_MAX_ROWS rows, however many can win', () => {
    const b = base();
    for (let i = 0; i < BOARD_MAX_ROWS + 40; i++) { b.scores[`m${i}`] = score(10 + i, 1000 + i, `-Om${i}`); b.memberships[`m${i}`] = member(); }
    const p = projectBoard(b);
    assert.equal(p.rows.length, BOARD_MAX_ROWS);
    assert.equal(p.eligible, BOARD_MAX_ROWS + 43);
  });
  test('a reader who hid themselves from leaderboards is on the board, unnamed', () => {
    const b = base();
    b.names.c = { displayName: 'Cy', optedOut: true };
    assert.deepEqual(projectBoard(b).rows[0], { rank: 1, name: '', points: 120, reachedAt: 9000 });
  });
  test('eligibility is judged at `at`: as things stand during the edition, at the close after it', () => {
    const b = base();
    b.memberships.c = member({ currentPeriodEnd: AT + 1000 });
    assert.equal(projectBoard(b).rows[0].name, 'Cy');
    assert.equal(projectBoard({ ...b, at: AT + 2000 }).rows[0].name, 'Bea');
  });
  test('the board lives at editions/{id}/board', () => {
    assert.equal(BOARD_PATH('winter-2026'), 'editions/winter-2026/board');
  });
});

describe('QUIZ-2 · the audit: every score rebuilt from the attempts, and the close checked', () => {
  const OPENS = 1_000_000;
  const CLOSES = OPENS + 14 * DAY;
  const ed = { id: 'winter-2026', opensAt: OPENS, closesAt: CLOSES };
  const att = (key, at, points) => ({ key, at, points, tier: points ? 'gold' : null, totalPercent: 90, hardballPassed: true, replaces: null });
  const good = () => {
    const attempts = { u1: { s1: att('-k1', OPENS + 10, 45), s2: att('-k2', OPENS + 20, 25) }, u2: { s1: att('-k3', OPENS + 30, 50) } };
    const scores = {
      u1: { points: 70, reachedAt: OPENS + 20, rankKey: rankKey(70, OPENS + 20, OPENS), attemptKey: '-k2' },
      u2: { points: 50, reachedAt: OPENS + 30, rankKey: rankKey(50, OPENS + 30, OPENS), attemptKey: '-k3' },
    };
    const memberships = { u1: member({ currentPeriodEnd: CLOSES + DAY }), u2: member({ status: 'past_due' }) };
    const close = {
      at: CLOSES, capturedAt: CLOSES + 60000, standings: scores,
      members: {
        u1: { state: pickState(memberships.u1), eligible: true, reason: 'eligible' },
        u2: { state: pickState(memberships.u2), eligible: false, reason: 'failed-payment' },
      },
    };
    const board = { as: 'final', rows: [{ rank: 1, name: 'U1', points: 70, reachedAt: OPENS + 20 }] };
    return { edition: ed, attempts, scores, close, board, names: { u1: { displayName: 'U1' } }, testAccounts: {} };
  };
  test('a clean edition audits clean', () => {
    const a = auditEdition(good());
    assert.deepEqual(a.problems, [], JSON.stringify(a.problems));
    assert.deepEqual([a.counts.readers, a.counts.attempts, a.counts.eligible], [2, 3, 1]);
  });
  test('a score that is not the sum of its attempts is caught', () => {
    const g = good(); g.scores.u1.points = 75; g.close.standings = g.scores;
    assert.ok(auditEdition(g).problems.some((p) => p.check === 'points'));
  });
  test('an attempt outside the window is caught', () => {
    const g = good(); g.attempts.u2.s1.at = CLOSES;
    assert.ok(auditEdition(g).problems.some((p) => p.check === 'window'));
  });
  test('a reachedAt / attemptKey / rankKey that does not follow from the attempts is caught', () => {
    const g = good(); g.scores.u2.attemptKey = '-k1';
    assert.ok(auditEdition(g).problems.some((p) => p.check === 'attemptKey'));
    const h = good(); h.scores.u2.rankKey += 1;
    assert.ok(auditEdition(h).problems.some((p) => p.check === 'rankKey'));
  });
  test('the close: a verdict the captured state does not support is caught', () => {
    const g = good(); g.close.members.u2.eligible = true; g.close.members.u2.reason = 'eligible';
    assert.ok(auditEdition(g).problems.some((p) => p.check === 'close-eligibility'));
  });
  test('the close: standings that differ from the scores, or a final board that is not the eligible standings, are caught', () => {
    const g = good(); g.close.standings = { ...g.scores, u2: { ...g.scores.u2, points: 49 } };
    assert.ok(auditEdition(g).problems.some((p) => p.check === 'close-standings'));
    const h = good(); h.board.rows = [{ rank: 1, name: 'U2', points: 50, reachedAt: OPENS + 30 }];
    assert.ok(auditEdition(h).problems.some((p) => p.check === 'close-board'));
  });
  test('the close: a founder or a listed test account judged eligible is caught', () => {
    const g = good(); g.testAccounts = { u1: true };
    assert.ok(auditEdition(g).problems.some((p) => p.check === 'close-eligibility'));
  });
  test('problems name a check and a count, never a uid', () => {
    const g = good(); g.scores.u1.points = 75;
    for (const p of auditEdition(g).problems) assert.equal(JSON.stringify(p).includes('u1'), false, JSON.stringify(p));
  });
});

/** The membership fields the close keeps (what editionEligibility reads, and nothing billing). */
function pickState(d) {
  const { tier, interval, rail, status, currentPeriodEnd, cancelAtPeriodEnd } = d;
  return { tier, interval, rail, status, currentPeriodEnd, cancelAtPeriodEnd, subscription: true };
}
