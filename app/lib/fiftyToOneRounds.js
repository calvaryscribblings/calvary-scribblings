// FTO-3.2 — round one of the judging (rules 8.3 and 8.7; the judging-room mock of 10 Dec 2026, parts 1,
// 2 and 4). Pure: no I/O. The Functions (judging.js for the judges, rounds.js for the founders) decide
// from here, and the admin page and the judging room draw from here. Contract: docs/FIFTY-TO-ONE.md,
// "Judging (FTO-3.x)".
//
// WHERE (all under fifty_to_one, closed to every client; a test round under fifty_to_one/test/):
//   judges/{uid}                        { name, grantedAt, grantedBy }    the panel, by account
//   rounds/one                          { state: 'open'|'settling'|'closed', openedAt, openedBy, shareOut,
//                                         piles, scores, thirds, ties, closedAt, result }
//   rounds/one/piles/{uid}/{no}         { kind: 'first'|'third'|'tie'|'stepped'|'handover', at,
//                                         steppedAside?, handedTo?, handedAt? }   an assignment
//   rounds/one/scores/{no}/{uid}        { score, note, savedAt, openedAt, submittedAt }   SEALED: only the
//                                         judge sees their own, and founders only once the round closes
//   rounds/one/thirds/{no}              { uid, at }   the third read's lock: created once, by whoever
//                                         submitted the score that made the gap (rule 8.3)
//
// THE SHARE-OUT. Each standing entry goes to two judges, spread over every PAIR of judges as evenly as
// the count allows (ten pairs for five judges; about 20 entries a judge for 50), greedily: each entry,
// in number order, to the pair with the fewest entries so far, then the lightest pair of judges, then
// the first in a fixed order. Recorded whole (`shareOut`), so it can be explained later.
//
// THE LEAST BUSY JUDGE: the fewest entries still to score in this round, then the fewest in all, then
// the earlier in the panel's own order. Never one who already holds, or has held, the entry.

import { FTO_ROOT } from './fiftyToOneEntry.js';
import { londonWallToUtcMs } from './londonTime.js';

// ── the dates (London) ──────────────────────────────────────────────────────────────────────
/** "Open round one" works from 00:00 on Friday 15 January 2027. */
export const ROUND_ONE_OPENS_MS = londonWallToUtcMs('2027-01-15T00:00');
/** Scores are due by 23:59 on Sunday 24 January: from 00:00 Monday the round can close, and a
 * founder can hand on what a judge hasn't scored. */
export const ROUND_ONE_DEADLINE_MS = londonWallToUtcMs('2027-01-25T00:00');
export const ROUND_ONE_CLOSE_FROM_MS = ROUND_ONE_DEADLINE_MS;
export const ROUND_ONE = Object.freeze({
  name: 'Round one', cut: 5_000, longlist: 25, gap: 5,
  due: 'Sunday 24 January', dueLong: '23:59 London time on Sunday 24 January', thirdDue: 'Tuesday 26 January',
  closeFrom: '00:00 on Monday 25 January',
});
export const NOTE_MAX = 4_000;

// FTO-4.1 — round two, 25 to ten (rules 8.4 and 8.7; Ikenna's approval of 10 Dec 2026). Every judge
// gets every longlisted entry, bar any they stepped aside on in round one: the synopsis and the first
// 15,000 words, scored 1 to 10. No third readings, no hand-overs: a step-aside brings no replacement, and
// the mark comes from the other judges. The ten highest marks make the shortlist; a tie across the cut
// goes straight to the panel.
//   rounds/two   { state: 'open'|'closed', openedAt, openedBy, mail, entries: { no: true }, piles,
//                  scores, reminders, closedAt, result }   (the same shapes as round one's)
/** "Open round two" works from 00:00 on Friday 29 January 2027, once round one's result is final. */
export const ROUND_TWO_OPENS_MS = londonWallToUtcMs('2027-01-29T00:00');
/** Scores are due by 23:59 on Thursday 18 February: from 00:00 Friday the round can close. */
export const ROUND_TWO_DEADLINE_MS = londonWallToUtcMs('2027-02-19T00:00');
export const ROUND_TWO_CLOSE_FROM_MS = ROUND_TWO_DEADLINE_MS;
export const ROUND_TWO = Object.freeze({
  name: 'Round two', cut: 15_000, shortlist: 10, minScores: 3,
  due: 'Thursday 18 February', dueLong: '23:59 London time on Thursday 18 February',
  closeFrom: '00:00 on Friday 19 February',
});
export const ROUND_IDS = Object.freeze(['one', 'two']);
/** Each round's cut, by id: how many go through, and what the result calls them. */
export const CUTS = Object.freeze({
  one: Object.freeze({ size: 25, list: 'longlist', tieReadings: true }),
  two: Object.freeze({ size: 10, list: 'shortlist', tieReadings: false }),
});

// FTO-3.5 (Ikenna's rulings 2 and 3, 10 Dec 2026): when each reading is due, always 23:59 London time
// on the day. Round one's own pile: Sunday 24 January. A third reading, or an entry handed over after the
// deadline: Tuesday 26 January. A tie reading: Wednesday 27 January. An entry a judge stepped aside on
// keeps the round's date, unless it moved after the deadline, when it is due as a handed-over one.
export const DUE = Object.freeze({
  round: Object.freeze({ key: 'round', day: '2027-01-24', label: 'Sunday 24 January' }),
  later: Object.freeze({ key: 'later', day: '2027-01-26', label: 'Tuesday 26 January' }),
  tie: Object.freeze({ key: 'tie', day: '2027-01-27', label: 'Wednesday 27 January' }),
  // FTO-4.1: round two's one date
  two: Object.freeze({ key: 'two', day: '2027-02-18', label: 'Thursday 18 February' }),
});
/** When an assignment ({ kind, at }) is due: one of DUE. `round`: 'one' (the default) or 'two'. */
export function dueOf(a, round = 'one') {
  if (round === 'two') return DUE.two;
  if (a?.kind === 'tie') return DUE.tie;
  if (a?.kind === 'third' || a?.kind === 'handover') return DUE.later;
  if (a?.kind === 'stepped' && Number(a.at) >= ROUND_ONE_DEADLINE_MS) return DUE.later;
  return DUE.round;
}

export const ROUND_PATHS = Object.freeze({
  judges: (test = false) => `${FTO_ROOT}/${test ? 'test/' : ''}judges`,
  judge: (uid, test = false) => `${FTO_ROOT}/${test ? 'test/' : ''}judges/${uid}`,
  round: (test = false) => `${FTO_ROOT}/${test ? 'test/' : ''}rounds/one`,
  rounds: (test = false) => `${FTO_ROOT}/${test ? 'test/' : ''}rounds`,
  assignment: (uid, no, test = false) => `${FTO_ROOT}/${test ? 'test/' : ''}rounds/one/piles/${uid}/${no}`,
  score: (no, uid, test = false) => `${FTO_ROOT}/${test ? 'test/' : ''}rounds/one/scores/${no}/${uid}`,
  third: (no, test = false) => `${FTO_ROOT}/${test ? 'test/' : ''}rounds/one/thirds/${no}`,
  // FTO-3.5: the judges' emails' ledger, and a founder's last 'Remind those still reading', by judge
  judgeMail: (test = false) => `${FTO_ROOT}/${test ? 'test/' : ''}judge_mail`,
  reminded: (uid, test = false) => `${FTO_ROOT}/${test ? 'test/' : ''}rounds/one/reminders/${uid}`,
  // FTO-4.1: any round by its id ('one', 'two')
  roundIn: (id, test = false) => `${FTO_ROOT}/${test ? 'test/' : ''}rounds/${id}`,
  assignmentIn: (id, uid, no, test = false) => `${FTO_ROOT}/${test ? 'test/' : ''}rounds/${id}/piles/${uid}/${no}`,
  scoreIn: (id, no, uid, test = false) => `${FTO_ROOT}/${test ? 'test/' : ''}rounds/${id}/scores/${no}/${uid}`,
  remindedIn: (id, uid, test = false) => `${FTO_ROOT}/${test ? 'test/' : ''}rounds/${id}/reminders/${uid}`,
});

export const isScore = (n) => Number.isInteger(n) && n >= 1 && n <= 10;
export const JUDGE_NAME_MAX = 80;
export function cleanJudgeName(v) {
  const t = typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : '';
  return t && t.length <= JUDGE_NAME_MAX && !/[\u0000-\u001F\u007F<>]/.test(t) ? t : null;
}

// ── the share-out ───────────────────────────────────────────────────────────────────────────
export const pairKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);

/** → { pairs: { 'a|b': [nos] }, piles: { uid: [nos] }, loads: { uid: n } }. Judges in panel order. */
export function shareOut(entryNos, judges) {
  if (judges.length < 2) throw new Error('two judges at least');
  const order = new Map(judges.map((u, i) => [u, i]));
  const pairs = [];
  for (let i = 0; i < judges.length; i++) for (let j = i + 1; j < judges.length; j++) pairs.push([judges[i], judges[j]]);
  const count = new Map(pairs.map((p) => [pairKey(...p), 0]));
  const loads = Object.fromEntries(judges.map((u) => [u, 0]));
  const out = Object.fromEntries(pairs.map((p) => [pairKey(...p), []]));
  const piles = Object.fromEntries(judges.map((u) => [u, []]));
  for (const no of [...entryNos].sort()) {
    let best = null;
    for (const p of pairs) {
      const k = pairKey(...p);
      const score = [count.get(k), Math.max(loads[p[0]], loads[p[1]]), loads[p[0]] + loads[p[1]], order.get(p[0]), order.get(p[1])];
      if (!best || score.some((v, i) => v !== best.score[i]) && lexLess(score, best.score)) best = { p, k, score };
    }
    count.set(best.k, count.get(best.k) + 1);
    out[best.k].push(no);
    for (const u of best.p) { loads[u]++; piles[u].push(no); }
  }
  return { pairs: out, piles, loads };
}
function lexLess(a, b) { for (let i = 0; i < a.length; i++) { if (a[i] !== b[i]) return a[i] < b[i]; } return false; }

// ── assignments ─────────────────────────────────────────────────────────────────────────────
const live = (a) => a && typeof a === 'object' && !a.steppedAside && !a.handedTo;

/** Every live assignment in the round, on entries still in it: [{ uid, no, kind, at }]. */
export function liveAssignments(round, activeNos) {
  const out = [];
  for (const [uid, pile] of Object.entries(round?.piles || {})) {
    for (const [no, a] of Object.entries(pile || {})) if (live(a) && activeNos.has(no)) out.push({ uid, no, kind: a.kind, at: a.at });
  }
  return out;
}
const submitted = (round, no, uid) => !!round?.scores?.[no]?.[uid]?.submittedAt;

/** Everyone who holds or has held an entry (a judge who stepped aside on it never gets it back). */
export function holdersOf(round, no) {
  const out = new Set();
  for (const [uid, pile] of Object.entries(round?.piles || {})) if (pile?.[no]) out.add(uid);
  return out;
}

/** The least busy judge not in `exclude`, or null. */
export function leastBusy(round, judges, activeNos, exclude = new Set()) {
  const all = liveAssignments(round, activeNos);
  let best = null;
  judges.forEach((uid, i) => {
    if (exclude.has(uid)) return;
    const mine = all.filter((a) => a.uid === uid);
    const key = [mine.filter((a) => !submitted(round, a.no, uid)).length, mine.length, i];
    if (!best || lexLess(key, best.key)) best = { uid, key };
  });
  return best?.uid ?? null;
}

/** The submitted scores on an entry, from its live assignments: [{ uid, score, kind }]. */
export function scoresOn(round, no, activeNos) {
  return liveAssignments(round, activeNos).filter((a) => a.no === no && submitted(round, no, a.uid))
    .map((a) => ({ uid: a.uid, score: round.scores[no][a.uid].score, kind: a.kind }));
}

/** Rule 8.3: two first-read scores in, five or more apart, and no third read yet → true. */
export function needsThird(round, no, activeNos, gap = ROUND_ONE.gap) {
  if (round?.thirds?.[no]) return false;
  const firsts = scoresOn(round, no, activeNos).filter((s) => s.kind !== 'third' && s.kind !== 'tie');
  return firsts.length === 2 && Math.abs(firsts[0].score - firsts[1].score) >= gap;
}

/** A judge's own pile, in the order the room shows it. */
export function pileFor(round, uid, activeNos, roundId = 'one') {
  const items = [];
  for (const [no, a] of Object.entries(round?.piles?.[uid] || {})) {
    if (!live(a) || !activeNos.has(no)) continue;
    const s = round?.scores?.[no]?.[uid] || {};
    items.push({
      no, kind: a.kind, at: a.at, due: dueOf(a, roundId).label,
      state: s.submittedAt ? 'scored' : (isScore(s.score) || s.openedAt) ? 'in_progress' : 'to_read',
      score: isScore(s.score) ? s.score : null, submittedAt: s.submittedAt || null,
    });
  }
  const extra = (i) => (i.kind === 'third' || i.kind === 'tie') && i.state !== 'scored';
  return {
    thirds: items.filter(extra).sort((a, b) => a.no.localeCompare(b.no)),
    toScore: items.filter((i) => !extra(i) && i.state !== 'scored').sort((a, b) => (a.state === b.state ? a.no.localeCompare(b.no) : a.state === 'in_progress' ? -1 : 1)),
    scored: items.filter((i) => i.state === 'scored').sort((a, b) => (b.submittedAt || 0) - (a.submittedAt || 0)),
    total: items.length, done: items.filter((i) => i.state === 'scored').length,
  };
}

/** For the founders while the round is open: progress only, never a score. */
export function progressOf(round, judges, activeNos) {
  return judges.map((uid) => {
    const mine = liveAssignments(round, activeNos).filter((a) => a.uid === uid);
    const extra = mine.filter((a) => a.kind === 'third' || a.kind === 'tie');
    const done = mine.filter((a) => submitted(round, a.no, uid));
    const last = Math.max(0, ...done.map((a) => round.scores[a.no][uid].submittedAt));
    return {
      uid, scored: done.length, of: mine.length,
      thirdsWaiting: extra.filter((a) => !submitted(round, a.no, uid)).length,
      thirdsDone: extra.filter((a) => submitted(round, a.no, uid)).length,
      lastIn: last || null,
    };
  });
}

/** Every live assignment submitted? */
export const allIn = (round, activeNos) => liveAssignments(round, activeNos).every((a) => submitted(round, a.no, a.uid));

// ── marks, places and the cut ───────────────────────────────────────────────────────────────
/** Compare two marks exactly, as fractions: > 0 when a is higher. */
const cmp = (a, b) => a.sum * b.count - b.sum * a.count;
// FTO-3.6: shown to two decimals ('7.67', '7.50', '8.00'). Only for showing: places and cuts use cmp.
export const markText = (m) => (m.count ? (Math.round((m.sum * 100) / m.count) / 100).toFixed(2) : '—');

/**
 * The marks and the cut. → { rows: [{ no, scores: [{ uid, score, kind }], sum, count, mark, place,
 * result }], longlist, tieReads, panel }. `result`: 'longlist' | 'tie_reading' (rule 8.3: give it a third
 * reading) | 'panel' (the tie that's left: the panel votes) | 'out'.
 */
export function cut(round, activeNos, size = ROUND_ONE.longlist, { tieReadings = true, label = 'longlist' } = {}) {
  const rows = [...activeNos].map((no) => {
    const scores = scoresOn(round, no, activeNos);
    return { no, scores, sum: scores.reduce((s, x) => s + x.score, 0), count: scores.length };
  }).filter((r) => r.count > 0);
  rows.sort((a, b) => cmp(b, a) || a.no.localeCompare(b.no));
  // places, with "=" for ties
  for (const r of rows) {
    const first = rows.findIndex((x) => cmp(x, r) === 0);
    const tied = rows.filter((x) => cmp(x, r) === 0).length > 1;
    r.mark = markText(r); r.place = `${first + 1}${tied ? '=' : ''}`;
  }
  const longlist = [], tieReads = [], panel = [];
  if (rows.length <= size) {
    for (const r of rows) { r.result = label; longlist.push(r.no); }
    return { rows, longlist, tieReads, panel };
  }
  const edge = rows[size - 1];
  const tieGroup = rows.filter((r) => cmp(r, edge) === 0);
  const straddles = cmp(rows[size], edge) === 0;
  for (const r of rows) {
    if (cmp(r, edge) > 0 || (!straddles && cmp(r, edge) === 0)) { r.result = label; longlist.push(r.no); }
    else if (!straddles || cmp(r, edge) < 0) r.result = 'out';
  }
  if (straddles && !tieReadings) {
    // FTO-4.1: round two (and three) have no tie readings: a tie across the cut goes to the panel at once
    for (const r of tieGroup) { r.result = 'panel'; panel.push(r.no); }
  } else if (straddles) {
    // rule 8.3: a tie at 25th goes to a third reading, for every tied entry that has only two scores.
    // While any is still to read, the whole tie waits; once they are in, the marks are worked out again,
    // and a tie still across the cut goes to the panel. Each entry has one such reading at most.
    const given = (r) => !!round?.ties?.[r.no];
    const tieIn = (r) => r.scores.some((x) => x.kind === 'tie');
    const needRead = tieGroup.filter((r) => r.count === 2 && !given(r));
    const pending = tieGroup.filter((r) => given(r) && !tieIn(r));
    const unsettled = needRead.length > 0 || pending.length > 0;
    for (const r of tieGroup) {
      r.result = unsettled ? 'tie_reading' : 'panel';
      if (!unsettled) panel.push(r.no);
      else if (needRead.includes(r) || pending.includes(r)) tieReads.push(r.no);
    }
  }
  return { rows, longlist, tieReads, panel };
}

/** The tied entries that still need their third reading given out (not yet assigned). */
export const tieReadsToGive = (round, c) => c.tieReads.filter((no) => !round?.ties?.[no]);

// ── FTO-4.1: the panel's ties, round two ────────────────────────────────────────────────────
/** The list a round's result makes ('longlist' for round one, 'shortlist' for round two). */
export const listOfResult = (id, result) => (Array.isArray(result?.[CUTS[id].list]) ? result[CUTS[id].list] : []);

/** A closed round whose result is waiting on the panel's vote: the tied entries, else []. */
export function panelPending(round) {
  const r = round?.result;
  if (round?.state !== 'closed' || !r || r.panelChoice) return [];
  return Array.isArray(r.panel) ? r.panel : [];
}
/** Is a round's result final: closed, and any tie across the cut settled by the panel? */
export const resultFinal = (round) => round?.state === 'closed' && !!round.result && panelPending(round).length === 0;

/**
 * The panel's choice for a round's tie, checked: `nos` must be exactly the places left, all from the
 * tie, none twice. → { places, chosen, out } or { error }.
 */
export function checkPanelChoice(id, round, nos) {
  const tie = panelPending(round);
  if (!tie.length) return { error: 'no_tie' };
  const places = CUTS[id].size - listOfResult(id, round.result).length;
  if (!Array.isArray(nos) || new Set(nos).size !== nos.length || nos.some((n) => !tie.includes(n))) return { error: 'not_in_tie' };
  if (nos.length !== places) return { error: 'places', places };
  return { places, chosen: [...nos].sort(), out: tie.filter((n) => !nos.includes(n)) };
}

/** A judge's round-one step-asides: never in their pile in rounds two and three (rule 8.7). */
export function steppedAsideIn(round, uid) {
  return new Set(Object.entries(round?.piles?.[uid] || {}).filter(([, a]) => a?.steppedAside).map(([no]) => no));
}

/** Round two's piles: every judge, every entry, bar their round-one step-asides. → { uid: [nos] }. */
export function roundTwoPiles(entryNos, judges, roundOne) {
  const out = {};
  for (const uid of judges) {
    const skip = steppedAsideIn(roundOne, uid);
    const list = [...entryNos].sort().filter((no) => !skip.has(no));
    if (list.length) out[uid] = list;
  }
  return out;
}

/** Every entry in round two with at least `min` scores in? (a founder can close with what's in) */
export function everyEntryHas(round, entryNos, min = ROUND_TWO.minScores) {
  const nos = [...entryNos];
  return nos.length > 0 && nos.every((no) => scoresOn(round, no, entryNos).length >= min);
}
