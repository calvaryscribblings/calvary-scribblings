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
  assert.deepEqual(c.rows.slice(23, 28).map((x) => [x.place, x.mark, x.result]), [['22=', '3.00', 'longlist'], ['25=', '2.00', 'tie_reading'], ['25=', '2.00', 'tie_reading'], ['25=', '2.00', 'tie_reading'], ['28=', '1.00', 'out']].map((x, i) => (i === 0 ? ['22=', '3.00', 'longlist'] : x)));
  assert.deepEqual(tieReadsToGive(r, c), ['F2O-025', 'F2O-026', 'F2O-027']);
  assert.equal(markText({ sum: 19, count: 3 }), '6.33');
  assert.equal(markText({ sum: 13, count: 2 }), '6.50');
});

test('FTO-3.6: marks shown to two decimals; places and the cut still from the exact fractions', () => {
  assert.deepEqual([markText({ sum: 23, count: 3 }), markText({ sum: 15, count: 2 }), markText({ sum: 16, count: 2 }), markText({ sum: 20, count: 3 }), markText({ sum: 27, count: 4 }), markText({ count: 0 })],
    ['7.67', '7.50', '8.00', '6.67', '6.75', '—']);
  // equal fractions are a tie whatever the count; places come from the fractions, never the figure
  const list = nos(4);
  const r = roundWith({ ja: list, jb: list }, { 'F2O-001': { ja: 8, jb: 7 }, 'F2O-002': { ja: 7, jb: 8 }, 'F2O-003': { ja: 9, jb: 6 }, 'F2O-004': { ja: 7, jb: 7 } });
  const c = cut(r, new Set(list), 2);
  assert.deepEqual(c.rows.map((x) => [x.no, x.mark, x.place, x.result]), [
    ['F2O-001', '7.50', '1=', 'tie_reading'], ['F2O-002', '7.50', '1=', 'tie_reading'], ['F2O-003', '7.50', '1=', 'tie_reading'], ['F2O-004', '7.00', '4', 'out'],
  ]);
  // nothing in the cut reads the shown figure
  assert.ok(!/parseFloat|Number\(\s*\w+\.mark|\.mark\s*[<>]/.test(cut.toString()), 'the cut compares sums and counts');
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

// ── FTO-4.1: round two (rules 8.4 and 8.7) and the panel's ties ──────────────────────────────
import {
  ROUND_TWO_OPENS_MS, ROUND_TWO_DEADLINE_MS, ROUND_TWO_CLOSE_FROM_MS, ROUND_TWO, CUTS, roundTwoPiles, steppedAsideIn,
  everyEntryHas, checkPanelChoice, resultFinal, panelPending, listOfResult, scoresOn,
} from '../../app/lib/fiftyToOneRounds.js';

test('FTO-4.1 the dates: round two opens 00:00 Fri 29 Jan, due 23:59 Thu 18 Feb, closes from 00:00 Fri 19 Feb (London)', () => {
  assert.equal(london(ROUND_TWO_OPENS_MS), 'Friday 29 January 2027 at 00:00');
  assert.equal(london(ROUND_TWO_DEADLINE_MS), 'Friday 19 February 2027 at 00:00');
  assert.equal(ROUND_TWO_CLOSE_FROM_MS, ROUND_TWO_DEADLINE_MS);
  assert.deepEqual([ROUND_TWO.cut, ROUND_TWO.shortlist, ROUND_TWO.minScores, ROUND_TWO.due, ROUND_TWO.dueLong], [15000, 10, 3, 'Thursday 18 February', '23:59 London time on Thursday 18 February']);
  assert.deepEqual([CUTS.one.size, CUTS.two.size, CUTS.two.list, CUTS.two.tieReadings], [25, 10, 'shortlist', false]);
});

test('FTO-4.1 the piles: every judge, every longlisted entry, bar any they stepped aside on in round one', () => {
  const one = roundWith({ ja: [{ no: 'F2O-003', steppedAside: 5 }, 'F2O-004'], jb: ['F2O-003', { no: 'F2O-009', handedTo: 'jc' }] });
  assert.deepEqual([...steppedAsideIn(one, 'ja')], ['F2O-003']);
  const piles = roundTwoPiles(['F2O-009', 'F2O-003', 'F2O-004'], ['ja', 'jb', 'jc'], one);
  assert.deepEqual(piles, { ja: ['F2O-004', 'F2O-009'], jb: ['F2O-003', 'F2O-004', 'F2O-009'], jc: ['F2O-003', 'F2O-004', 'F2O-009'] }, 'a hand-over is not a step-aside');
  // a judge who stepped aside on every one gets no pile
  assert.deepEqual(roundTwoPiles(['F2O-003'], ['ja', 'jb'], one), { jb: ['F2O-003'] });
});

test('FTO-4.1 marks: the average of the judges who scored it, compared exactly; a step-aside counts for nothing; the ten, and a tie at 10th straight to the panel', () => {
  const active = new Set(nos(13));
  const piles = Object.fromEntries(J.map((u) => [u, nos(13)]));
  piles.je = nos(13).map((n) => (n === 'F2O-011' ? { no: n, steppedAside: 3 } : n));
  const scores = {};
  for (const n of nos(13)) scores[n] = Object.fromEntries(J.map((u) => [u, Number(n.slice(4)) <= 9 ? 9 : 3]));
  scores['F2O-010'] = { ja: 7, jb: 7, jc: 7, jd: 7, je: 6 };        // 34 / 5 = 6.8
  scores['F2O-011'] = { ja: 7, jb: 7, jc: 7, jd: 6, je: 10 };       // je stepped aside: 27 / 4 = 6.75
  const r = roundWith(piles, scores);
  assert.deepEqual(scoresOn(r, 'F2O-011', active).map((x) => x.uid).sort(), ['ja', 'jb', 'jc', 'jd']);
  const c = cut(r, active, 10, { tieReadings: false, label: 'shortlist' });
  assert.deepEqual(c.longlist, nos(10));
  const row = (n) => c.rows.find((x) => x.no === n);
  assert.deepEqual([row('F2O-010').mark, row('F2O-010').place, row('F2O-011').mark, row('F2O-011').place, row('F2O-011').result], ['6.80', '10', '6.75', '11', 'out'], 'apart exactly, and shown to two places (FTO-3.6)');
  // a tie across 10th: no tie readings, the panel at once
  scores['F2O-011'] = { ja: 7, jb: 7, jc: 7, jd: 7 };
  scores['F2O-010'] = { ja: 7, jb: 7, jc: 7, jd: 7, je: 7 };
  const t = cut(roundWith(piles, scores), active, 10, { tieReadings: false, label: 'shortlist' });
  assert.deepEqual([t.longlist.length, t.panel, t.tieReads], [9, ['F2O-010', 'F2O-011'], []]);
  assert.ok(t.rows.filter((x) => t.panel.includes(x.no)).every((x) => x.result === 'panel' && x.place === '10='));
});

test('FTO-4.1 the three-score rule: a round can close on the scores that are in only once every entry has three', () => {
  const active = new Set(['F2O-001', 'F2O-002']);
  const piles = Object.fromEntries(J.map((u) => [u, ['F2O-001', 'F2O-002']]));
  const r = roundWith(piles, { 'F2O-001': { ja: 5, jb: 5, jc: 5 }, 'F2O-002': { ja: 5, jb: 5 } });
  assert.equal(everyEntryHas(r, active), false);
  r.scores['F2O-002'].jd = { score: 4, submittedAt: 11 };
  assert.equal(everyEntryHas(r, active), true);
  assert.equal(allIn(r, active), false, 'not every score in');
  // a draft (not submitted) doesn't count
  r.scores['F2O-001'].jc = { score: 5 };
  assert.equal(everyEntryHas(r, active), false);
  assert.equal(everyEntryHas(r, new Set()), false, 'an empty round never closes this way');
});

test('FTO-4.1 the panel’s ties: final only once recorded; the choice must fill exactly the places left, from the tie', () => {
  const closed = (id, result) => ({ state: 'closed', result });
  const one = closed('one', { longlist: nos(24), panel: ['F2O-025', 'F2O-026', 'F2O-027'] });
  assert.deepEqual([panelPending(one), resultFinal(one)], [['F2O-025', 'F2O-026', 'F2O-027'], false]);
  assert.deepEqual(checkPanelChoice('one', one, ['F2O-025', 'F2O-026']), { error: 'places', places: 1 });
  assert.deepEqual(checkPanelChoice('one', one, ['F2O-001']), { error: 'not_in_tie' });
  assert.deepEqual(checkPanelChoice('one', one, 'F2O-025'), { error: 'not_in_tie' });
  assert.deepEqual(checkPanelChoice('one', one, ['F2O-027']), { places: 1, chosen: ['F2O-027'], out: ['F2O-025', 'F2O-026'] });
  const recorded = closed('one', { ...one.result, longlist: [...nos(24), 'F2O-027'], panelChoice: { nos: ['F2O-027'], by: 'f', at: 1 } });
  assert.deepEqual([panelPending(recorded), resultFinal(recorded), listOfResult('one', recorded.result).length], [[], true, 25]);
  assert.equal(checkPanelChoice('one', recorded, ['F2O-025']).error, 'no_tie');
  // round two: the shortlist at ten
  const two = closed('two', { shortlist: nos(8), panel: ['F2O-009', 'F2O-010', 'F2O-011'] });
  assert.deepEqual(checkPanelChoice('two', two, ['F2O-011', 'F2O-009']), { places: 2, chosen: ['F2O-009', 'F2O-011'], out: ['F2O-010'] });
  // no tie, or not closed: final as it stands, or not at all
  assert.equal(resultFinal(closed('one', { longlist: nos(25) })), true);
  assert.equal(resultFinal({ state: 'settling', result: null }), false);
  assert.equal(resultFinal(null), false);
});

test('FTO-6: what holds a round up, by number: the rulings, the keeper’s clearing, and the judges’ copy still to be written', async () => {
  const { heldUpBy } = await import('../../functions/api/fifty-to-one/rounds.js');
  const E = { state: 'standing', eligibility: { status: 'eligible' } }, ready = { state: 'made', judges: { version: 2, object: 'x' } }, cleared = { version: 2, cleared: { at: 1 } };
  const ctx = {
    entries: { 'F2O-001': E, 'F2O-002': { state: 'standing' }, 'F2O-003': E, 'F2O-004': E, 'F2O-005': E },
    copies: { 'F2O-001': ready, 'F2O-002': ready, 'F2O-003': ready, 'F2O-004': { state: 'made', judges: { version: 1, object: 'x' } } },
    checks: { 'F2O-001': cleared, 'F2O-003': { version: 2 }, 'F2O-004': cleared },
  };
  assert.deepEqual(heldUpBy(ctx, Object.keys(ctx.entries).reverse()), { eligible: ['F2O-002'], keeper: ['F2O-002', 'F2O-003', 'F2O-005'], ready: ['F2O-004'] });
  assert.deepEqual(heldUpBy(ctx, ['F2O-001']), { eligible: [], keeper: [], ready: [] });
  assert.deepEqual(heldUpBy(ctx, []), { eligible: [], keeper: [], ready: [] });
});
