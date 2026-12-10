// FTO-3.2 — round one's rules, pure (app/lib/fiftyToOneRounds.js): the dates; the share-out for 50, 43
// and 37 entries; the least busy judge; third reads at a gap of five (rule 8.3); the pile's order; the
// founders' sealed progress; the marks, the 25, a tie at 25th going to a third reading, and a tie left
// for the panel. The same rules run for real on the emulators (tests/fifty-to-one/judging.emulator.test.mjs).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ROUND_ONE_OPENS_MS, ROUND_ONE_DEADLINE_MS, ROUND_ONE_CLOSE_FROM_MS, ROUND_ONE, shareOut, pairKey, leastBusy, needsThird,
  pileFor, progressOf, cut, tieReadsToGive, isScore, cleanJudgeName, markText, allIn, holdersOf,
} from '../../app/lib/fiftyToOneRounds.js';

const london = (ms) => new Date(ms).toLocaleString('en-GB', { timeZone: 'Europe/London', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(',', '');
const J = ['ja', 'jb', 'jc', 'jd', 'je'];
const nos = (n) => Array.from({ length: n }, (_, i) => `F2O-${String(i + 1).padStart(3, '0')}`);

test('the dates: opens 00:00 Fri 15 Jan, due 23:59 Sun 24 Jan, closes from 00:00 Mon 25 Jan (London)', () => {
  assert.equal(london(ROUND_ONE_OPENS_MS), 'Friday 15 January 2027 at 00:00');
  assert.equal(london(ROUND_ONE_DEADLINE_MS), 'Monday 25 January 2027 at 00:00');
  assert.equal(ROUND_ONE_CLOSE_FROM_MS, ROUND_ONE_DEADLINE_MS);
  assert.deepEqual([ROUND_ONE.cut, ROUND_ONE.longlist, ROUND_ONE.gap], [5000, 25, 5]);
});

test('the share-out: two judges an entry, spread over every pair as evenly as the count allows', () => {
  for (const [n, loads, perPair] of [[50, [20, 20], [5, 5]], [43, [17, 18], [4, 5]], [37, [14, 15], [3, 4]]]) {
    const s = shareOut(nos(n), J);
    assert.equal(Object.keys(s.pairs).length, 10, 'ten pairs for five judges');
    const ls = Object.values(s.loads), ps = Object.values(s.pairs).map((x) => x.length);
    assert.deepEqual([Math.min(...ls), Math.max(...ls)], loads, `${n}: loads`);
    assert.deepEqual([Math.min(...ps), Math.max(...ps)], perPair, `${n}: per pair`);
    assert.equal(ls.reduce((a, b) => a + b, 0), n * 2, 'every entry twice');
    for (const no of nos(n)) assert.equal(J.filter((u) => s.piles[u].includes(no)).length, 2, `${no}: two different judges`);
  }
  assert.equal(pairKey('jb', 'ja'), 'ja|jb');
  // the same input, the same share-out (it can be explained later)
  assert.deepEqual(shareOut(nos(43), J), shareOut(nos(43), J));
});

// a round object as the Functions keep it
function roundWith(piles, scores = {}, extra = {}) {
  const p = {};
  for (const [uid, list] of Object.entries(piles)) p[uid] = Object.fromEntries(list.map((x) => (typeof x === 'string' ? [x, { kind: 'first', at: 1 }] : [x.no, { kind: x.kind || 'first', at: 1, ...x }])));
  const s = {};
  for (const [no, by] of Object.entries(scores)) s[no] = Object.fromEntries(Object.entries(by).map(([uid, v]) => [uid, typeof v === 'number' ? { score: v, submittedAt: 10 } : v]));
  return { state: 'open', piles: p, scores: s, ...extra };
}

test('the least busy judge: fewest still to score, then fewest in all, never one who holds or held it', () => {
  const active = new Set(['A', 'B', 'C', 'D']);
  const r = roundWith({ ja: ['A', 'B'], jb: ['A', 'C', 'D'], jc: ['B'], jd: ['C', 'D'] }, { A: { ja: 5 }, B: { ja: 6 } });
  // ja: 0 to score (2 in all); jb: 3; jc: 1; jd: 2
  assert.equal(leastBusy(r, ['ja', 'jb', 'jc', 'jd'], active), 'ja');
  assert.equal(leastBusy(r, ['ja', 'jb', 'jc', 'jd'], active, holdersOf(r, 'A')), 'jc');
  // a judge who stepped aside on an entry still "held" it
  r.piles.jc.C = { kind: 'first', at: 1, steppedAside: 2 };
  assert.ok(holdersOf(r, 'C').has('jc'));
  assert.equal(leastBusy(r, ['ja', 'jb', 'jc', 'jd'], active, holdersOf(r, 'C')), 'ja');
});

test('rule 8.3: a third read when the two scores are five or more apart, once', () => {
  const active = new Set(['A']);
  assert.equal(needsThird(roundWith({ ja: ['A'], jb: ['A'] }, { A: { ja: 9, jb: 4 } }), 'A', active), true, 'five apart');
  assert.equal(needsThird(roundWith({ ja: ['A'], jb: ['A'] }, { A: { ja: 9, jb: 5 } }), 'A', active), false, 'four apart');
  assert.equal(needsThird(roundWith({ ja: ['A'], jb: ['A'] }, { A: { ja: 9 } }), 'A', active), false, 'one score in');
  assert.equal(needsThird(roundWith({ ja: ['A'], jb: ['A'] }, { A: { ja: 10, jb: 1 } }, { thirds: { A: { uid: 'jc' } } }), 'A', active), false, 'already given');
  // a draft is not a score
  assert.equal(needsThird(roundWith({ ja: ['A'], jb: ['A'] }, { A: { ja: 9, jb: { score: 2 } } }), 'A', active), false);
});

test('the pile: third reads first, then in progress, then to read; scored apart; only live entries', () => {
  const active = new Set(['A', 'B', 'C', 'D', 'E']);
  const r = roundWith({ ja: ['A', 'B', 'C', { no: 'D', kind: 'third' }, 'E', { no: 'X', kind: 'first' }] }, { A: { ja: { score: 7, savedAt: 1 } }, C: { ja: 8 } });
  const p = pileFor(r, 'ja', active);
  assert.deepEqual(p.thirds.map((i) => i.no), ['D']);
  assert.deepEqual(p.toScore.map((i) => [i.no, i.state, i.score]), [['A', 'in_progress', 7], ['B', 'to_read', null], ['E', 'to_read', null]]);
  assert.deepEqual(p.scored.map((i) => [i.no, i.score]), [['C', 8]]);
  assert.deepEqual([p.total, p.done], [5, 1], 'X is no longer in the running');
});

test('sealed: while open, the founders’ progress carries counts and times, never a score', () => {
  const active = new Set(['A', 'B']);
  const r = roundWith({ ja: ['A', 'B'], jb: ['A', { no: 'B', kind: 'third' }] }, { A: { ja: 9, jb: 3 }, B: { ja: 7 } });
  const prog = progressOf(r, ['ja', 'jb'], active);
  assert.deepEqual(prog.map((x) => [x.uid, x.scored, x.of, x.thirdsWaiting, x.thirdsDone]), [['ja', 2, 2, 0, 0], ['jb', 1, 2, 1, 0]]);
  const flat = JSON.stringify(prog);
  assert.ok(!/"score"/.test(flat) && !flat.includes('"9"'), 'no score anywhere');
  assert.equal(allIn(r, active), false);
});

test('the marks and the 25: the average of two or three scores, places with "="', () => {
  const list = nos(30);
  const piles = { ja: list, jb: list };
  const scores = Object.fromEntries(list.map((no, i) => [no, { ja: 10 - Math.floor(i / 3), jb: 10 - Math.floor(i / 3) }]));
  const r = roundWith(piles, scores);
  const c = cut(r, new Set(list));
  assert.equal(c.longlist.length, 24, 'ten groups of three: the 25th place falls inside a tie of three');
  assert.deepEqual(c.tieReads, ['F2O-025', 'F2O-026', 'F2O-027']);
  assert.deepEqual(c.rows.slice(23, 28).map((x) => [x.place, x.mark, x.result]), [['22=', '3.0', 'longlist'], ['25=', '2.0', 'tie_reading'], ['25=', '2.0', 'tie_reading'], ['25=', '2.0', 'tie_reading'], ['28=', '1.0', 'out']].map((x, i) => (i === 0 ? ['22=', '3.0', 'longlist'] : x)));
  assert.deepEqual(tieReadsToGive(r, c), ['F2O-025', 'F2O-026', 'F2O-027']);
  assert.equal(markText({ sum: 19, count: 3 }), '6.3');
  assert.equal(markText({ sum: 13, count: 2 }), '6.5');
});

test('a tie at 25th: given third readings; settled by them, or left to the panel', () => {
  const list = nos(27);
  const piles = { ja: list, jb: list, jc: [] };
  const base = Object.fromEntries(list.map((no, i) => [no, { ja: i < 24 ? 9 : 5, jb: i < 24 ? 9 : 5 }]));
  // 24 clear, then three tied at 5.0 for the 25th place
  let r = roundWith(piles, base);
  let c = cut(r, new Set(list));
  assert.deepEqual([c.longlist.length, c.tieReads], [24, ['F2O-025', 'F2O-026', 'F2O-027']]);
  // the readings are given (the tool does this on "Close"), and still to come in: the tie waits
  r.ties = { 'F2O-025': { uid: 'jc' }, 'F2O-026': { uid: 'jc' }, 'F2O-027': { uid: 'jc' } };
  for (const no of ['F2O-025', 'F2O-026', 'F2O-027']) r.piles.jc[no] = { kind: 'tie', at: 2 };
  c = cut(r, new Set(list));
  assert.deepEqual(tieReadsToGive(r, c), [], 'none given twice');
  assert.equal(c.rows.find((x) => x.no === 'F2O-025').result, 'tie_reading');
  // they come in apart: settled, 25th is F2O-026
  r.scores['F2O-025'].jc = { score: 2, submittedAt: 3 };
  r.scores['F2O-026'].jc = { score: 8, submittedAt: 3 };
  r.scores['F2O-027'].jc = { score: 4, submittedAt: 3 };
  c = cut(r, new Set(list));
  assert.deepEqual([c.longlist.length, c.longlist.includes('F2O-026'), c.panel, c.tieReads], [25, true, [], []]);
  // they come in the same: the tie is left, and the panel votes
  r.scores['F2O-025'].jc = { score: 5, submittedAt: 3 };
  r.scores['F2O-026'].jc = { score: 5, submittedAt: 3 };
  r.scores['F2O-027'].jc = { score: 5, submittedAt: 3 };
  c = cut(r, new Set(list));
  assert.deepEqual([c.longlist.length, c.panel], [24, ['F2O-025', 'F2O-026', 'F2O-027']]);
  assert.ok(c.rows.filter((x) => c.panel.includes(x.no)).every((x) => x.result === 'panel'));
});

test('fewer than 25 entries: every one is longlisted; an entry out of the running doesn’t count', () => {
  const r = roundWith({ ja: ['A', 'B', 'C'], jb: ['A', 'B', 'C'] }, { A: { ja: 3, jb: 3 }, B: { ja: 9, jb: 9 }, C: { ja: 1, jb: 1 } });
  const c = cut(r, new Set(['A', 'B']));
  assert.deepEqual([c.longlist, c.rows.map((x) => x.no)], [['B', 'A'], ['B', 'A']]);
});

test('scores, names', () => {
  for (const n of [1, 5, 10]) assert.ok(isScore(n));
  for (const n of [0, 11, 5.5, '5', null]) assert.ok(!isScore(n));
  assert.equal(cleanJudgeName('  Ever   Obi '), 'Ever Obi');
  for (const n of ['', ' ', 'x'.repeat(81), '<b>', 'a\u0007b']) assert.equal(cleanJudgeName(n), null);
  assert.equal(cleanJudgeName('Ever\nObi'), 'Ever Obi', 'whitespace, a line break included, is one space');
});
