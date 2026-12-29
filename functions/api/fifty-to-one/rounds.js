// FTO-3.2 — POST /api/fifty-to-one/rounds: the founders' half of round one (part 4 of the judging-room
// mock, approved 10 Dec 2026). FOUNDERS ONLY. `test: true` works the same on the TEST round, with test
// entries and test judges, kept wholly apart (no dates gate it; "Delete test entries" removes it).
//
//   { action: 'state', test }                        the panel, the round: progress while it is open
//                                                    (never a score: sealed), the result once closed
//   { action: 'grantJudge', email, name, test }      an account with a confirmed email; only its uid is
//                                                    kept, with the name the panel uses (the watermark)
//   { action: 'removeJudge', uid, test }             refused while they hold entries still to score
//   { action: 'open', test }                         round one: from 00:00 on Friday 15 January, once every
//                                                    standing entry is ruled eligible and its copy cleared
//   { action: 'handover', uid, test }                after the deadline: a judge's unscored entries to the
//                                                    least busy judges who don't hold them
//   { action: 'close', test }                        from 00:00 on Monday 25 January, once every score is in:
//                                                    the marks, the 25, a tie at 25th to a third reading,
//                                                    a tie that's left to the panel
//   FTO-3.5, the judges' emails (_judgeMail.js; the mock of 10 Dec 2026):
//   { action: 'sendWelcome', uid, test }             the welcome, for a judge given access before FTO-3.5
//                                                    (a grant from now on sends it by itself); refused
//                                                    once one has gone or is on its way
//   { action: 'remind', test }                       "Remind those still reading": each judge with entries
//                                                    still to score, at most once every 12 hours
//   FTO-4.1, round two (rules 8.4 and 8.7) and the panel's ties. `round: 'two'` on open, remind and close:
//   { action: 'open', round: 'two', test }           from 00:00 on Friday 29 January, once round one's result
//                                                    is final and every longlisted entry's judges' copy is
//                                                    still cleared and current: every judge, every entry, bar
//                                                    their round-one step-asides
//   { action: 'close', round: 'two', test }          from 00:00 on Friday 19 February, once every judge has
//                                                    scored every entry they haven't stepped aside on; or with
//                                                    the scores that are in, if every entry has three at least
//   { action: 'recordPanel', round, nos, test }      a tie across the cut, settled by the panel's vote (held
//                                                    off the site): the entries it chose, recorded with who
//                                                    recorded it and when; the result then settles
//
// Rulings of 10 Dec 2026: founders can be judges; the names keeper can't be one, and a judge can't be the
// names keeper (rule 8.2). Every score stays sealed until the round closes, from founders too; once it
// closes, founders see every judge's own scores, entry by entry. Every grant, removal, opening,
// hand-over and close is logged by uid. Nothing is logged with an entry's text or title.

import { lookupUser } from '../bookstore/_lib.js';
import { isFounder } from '../../../app/lib/founders.js';
import { isId } from '../../../app/lib/ids.js';
import { KEEPER_PATHS } from '../../../app/lib/fiftyToOneEntry.js';
import {
  ROUND_PATHS, ROUND_ONE, ROUND_ONE_OPENS_MS, ROUND_ONE_DEADLINE_MS, ROUND_ONE_CLOSE_FROM_MS,
  cleanJudgeName, shareOut, leastBusy, holdersOf, liveAssignments, progressOf, allIn, cut, tieReadsToGive,
  ROUND_TWO, ROUND_TWO_OPENS_MS, ROUND_TWO_DEADLINE_MS, ROUND_TWO_CLOSE_FROM_MS, CUTS, ROUND_IDS,
  resultFinal, panelPending, checkPanelChoice, listOfResult, roundTwoPiles, everyEntryHas, markText,
} from '../../../app/lib/fiftyToOneRounds.js';
import { json, readPath, patchRoot, putIfAbsent, putIfUnchanged, serviceToken } from './_fto.js';
import { serviceTokenWithAuth, accountForEmail, logAccess } from './_team.js';
import { roundContext, judgesCopyReady, entryPath } from './_rounds.js';
import { reminderFor, lastRemindedAt, HAND_REMIND_GAP_MS, WINDOW_MS } from '../../../app/lib/fiftyToOneJudgeMail.js';
import { sendSoon, handRemindedAt } from './_judgeMail.js';

/** The welcome's state for one judge: { state, at } (state 'queued' before the first try), or null. */
export function welcomeOf(judge, ledger, now) {
  const at = Number(judge?.welcomeAt);
  if (!Number.isFinite(at) || at <= 0) return { state: null, at: null, canSend: true };
  const rec = ledger?.[`welcome_${judge.uid}_${at}`];
  const state = rec?.state || (now - at >= WINDOW_MS ? 'gave_up' : 'queued');
  return { state, at: Number(rec?.sentAt) || Number(rec?.at) || at, canSend: state === 'gave_up' || state === 'void' };
}

const A = (test, action) => `${test ? 'test_' : ''}${action}`;

/** Why round one can't open now (an empty list: it can). */
export function openBlockers(ctx, now, test) {
  const out = [];
  if (!test && now < ROUND_ONE_OPENS_MS) out.push('not_yet');
  if (ctx.round) out.push('already_open');
  if (ctx.panel.order.length < 3) out.push('too_few_judges');
  const standing = standingNos(ctx, test), held = heldUpBy(ctx, standing);
  if (!standing.length) out.push('no_entries');
  if (held.eligible.length) out.push('not_all_eligible');
  if (held.keeper.length || held.ready.length) out.push('not_all_cleared');
  return out;
}

/** FTO-4.1: why round two can't open now (an empty list: it can). */
export function openTwoBlockers(ctx, now, test) {
  const out = [];
  if (!test && now < ROUND_TWO_OPENS_MS) out.push('not_yet');
  if (ctx.roundTwo) out.push('already_open');
  if (!resultFinal(ctx.round)) out.push('round_one_not_final');
  if (ctx.panel.order.length < 3) out.push('too_few_judges');
  const nos = longlisted(ctx);
  if (resultFinal(ctx.round) && !nos.length) out.push('no_entries');
  if (nos.some((no) => !judgesCopyReady(ctx.copies[no], ctx.checks[no]))) out.push('not_all_cleared');
  return out;
}
/**
 * FTO-6: the entries holding a round up, by NUMBER only: { eligible, keeper, ready } — still to be ruled
 * eligible, still to be cleared by the names keeper, and cleared but with the judges' copy still to be
 * written by the scheduled job (every 15 minutes). An entry can wait on both a ruling and a clearing.
 */
export function heldUpBy(ctx, nos) {
  const sorted = [...nos].sort(), cleared = (no) => !!ctx.checks[no]?.cleared?.at;
  return {
    eligible: sorted.filter((no) => ctx.entries[no]?.eligibility?.status !== 'eligible'),
    keeper: sorted.filter((no) => !cleared(no)),
    ready: sorted.filter((no) => cleared(no) && !judgesCopyReady(ctx.copies[no], ctx.checks[no])),
  };
}
const standingNos = (ctx, test) => Object.entries(ctx.entries).filter(([no, e]) => (test ? /^T-\d{3}$/ : /^F2O-\d{3}$/).test(no) && e?.state === 'standing').map(([no]) => no);

/** Round one's longlist, still in the running. */
const longlisted = (ctx) => (resultFinal(ctx.round) ? listOfResult('one', ctx.round.result).filter((no) => ctx.activeNos.has(no)).sort() : []);

/** Who "Remind those still reading" would reach now in a round, and when each was last reminded. */
function remindersOf(ctx, id, round, active, now) {
  if (!round || round.state === 'closed') return [];
  return ctx.panel.order.map((uid) => {
    const r = reminderFor(round, uid, active, id);
    const lastAt = lastRemindedAt(ctx.ledger, uid, handRemindedAt(ctx, uid));
    const rested = !lastAt || now - lastAt >= HAND_REMIND_GAP_MS;
    return { uid, left: r ? r.items.length : 0, lastAt, wouldReach: !!r && rested, nextFrom: rested ? null : lastAt + HAND_REMIND_GAP_MS };
  });
}

/** A closed round's result, for the founders: every judge's own scores, and the panel's record. */
function resultView(ctx, id, round) {
  if (round?.state !== 'closed' || !round.result) return null;
  const list = CUTS[id].list;
  // the database stores no empty list: an empty list or panel comes back absent
  return {
    ...round.result, [list]: listOfResult(id, round.result), panel: round.result.panel || [],
    size: CUTS[id].size, list, pending: panelPending(round), final: resultFinal(round),
    panelChoice: round.result.panelChoice ? { ...round.result.panelChoice, nos: round.result.panelChoice.nos || [] } : null,
    rows: (round.result.rows || []).map((r) => ({ ...r, scores: r.scores || {}, kinds: r.kinds || {}, title: ctx.entries[r.no]?.title ?? null })),
  };
}

function view(ctx, now, test, me) {
  const { round, panel, activeNos } = ctx;
  const base = {
    test, now, me,
    judges: panel.order.map((uid) => {
      const w = welcomeOf({ ...ctx.judges[uid], uid }, ctx.ledger, now);
      return { uid, name: panel.names[uid], grantedAt: ctx.judges[uid]?.grantedAt || null, you: uid === me, welcome: { state: w.state, at: w.at }, canSendWelcome: w.canSend };
    }),
    round: null,
    openBlockers: round ? [] : openBlockers(ctx, now, test),
    openHeld: round ? null : heldUpBy(ctx, standingNos(ctx, test)),
    dates: { opens: ROUND_ONE_OPENS_MS, deadline: ROUND_ONE_DEADLINE_MS, closeFrom: ROUND_ONE_CLOSE_FROM_MS },
    // FTO-4.1: round two
    roundTwo: null,
    openTwoBlockers: ctx.roundTwo ? [] : openTwoBlockers(ctx, now, test),
    openTwoHeld: ctx.roundTwo ? null : heldUpBy(ctx, longlisted(ctx)),
    datesTwo: { opens: ROUND_TWO_OPENS_MS, deadline: ROUND_TWO_DEADLINE_MS, closeFrom: ROUND_TWO_CLOSE_FROM_MS },
  };
  const two = ctx.roundTwo;
  if (two) {
    const all = allIn(two, ctx.activeTwo);
    const three = everyEntryHas(two, ctx.activeTwo);
    base.roundTwo = {
      state: two.state, openedAt: two.openedAt || null, closedAt: two.closedAt || null,
      entries: ctx.activeTwo.size,
      // SEALED while the round is open: progress only
      progress: progressOf(two, panel.order, ctx.activeTwo),
      allIn: all, threeEach: three,
      canClose: (test || now >= ROUND_TWO_CLOSE_FROM_MS) && (all || three) && two.state !== 'closed',
      reminders: remindersOf(ctx, 'two', two, ctx.activeTwo, now),
      result: resultView(ctx, 'two', two),
    };
  }
  if (!round) return base;
  const titles = Object.fromEntries([...activeNos].map((no) => [no, ctx.entries[no]?.title || null]));
  base.round = {
    state: round.state, openedAt: round.openedAt || null, closedAt: round.closedAt || null,
    entries: activeNos.size,
    // SEALED while the round is open: progress only
    progress: progressOf(round, panel.order, activeNos),
    allIn: allIn(round, activeNos),
    canHandOver: test || now >= ROUND_ONE_DEADLINE_MS,
    canClose: (test || now >= ROUND_ONE_CLOSE_FROM_MS) && allIn(round, activeNos) && round.state !== 'closed',
    tieReading: round.state === 'settling' ? Object.keys(round.ties || {}).map((no) => ({ no, title: titles[no] ?? null })) : [],
    unassigned: Object.keys(round.unassigned || {}),
    // FTO-3.5: who "Remind those still reading" would reach now, and when each was last reminded
    reminders: remindersOf(ctx, 'one', round, activeNos, now),
  };
  const rv = resultView(ctx, 'one', round);
  if (rv) base.round.result = rv;
  return base;
}

export async function handleRounds(context, { now = Date.now() } = {}) {
  const { request, env } = context;
  const auth = request.headers.get('authorization') ?? '';
  const idToken = auth.startsWith('Bearer ') ? auth.slice(7) : null;
  if (!idToken) return json({ error: 'Sign in again.' }, 401);
  const me = await lookupUser(idToken, env.NEXT_PUBLIC_FIREBASE_API_KEY).catch(() => null);
  if (!me?.localId) return json({ error: 'Sign in again.' }, 401);
  if (!isFounder(me.localId)) return json({ error: 'Founders only.' }, 403);
  let body;
  try { body = await request.json(); } catch { return json({ error: 'Invalid request.' }, 400); }
  const action = body?.action;
  const test = body?.test === true;
  if (!['state', 'grantJudge', 'removeJudge', 'open', 'handover', 'close', 'sendWelcome', 'remind', 'recordPanel'].includes(action)) return json({ error: 'Invalid action.' }, 400);
  // FTO-4.1: which round an action is for ('one' unless it says)
  const rid = body?.round === undefined ? 'one' : body.round;
  if (!ROUND_IDS.includes(rid)) return json({ error: 'Invalid round.' }, 400);

  try {
    const token = await serviceToken(env);
    const load = async () => {
      const [c, l] = await Promise.all([roundContext(env, token, test), readPath(env, token, ROUND_PATHS.judgeMail(test))]);
      return { ...c, ledger: l.value || {} };
    };
    const ctx = await load();
    const reply = async (extra = {}) => json({ ...view(await load(), now, test, me.localId), ...extra });
    // FTO-3.5: an action that makes a judge's email due sends it at once (and the mail tick, if not)
    const mailSoon = () => sendSoon(context, token, { test, now });
    if (action === 'state') return json(view(ctx, now, test, me.localId));

    if (action === 'grantJudge') {
      const email = typeof body.email === 'string' ? body.email.trim() : '';
      const name = cleanJudgeName(body.name);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return json({ error: 'Enter the email address of their Calvary account.', code: 'email' }, 400);
      if (!name) return json({ error: 'Enter their name as it appears on the panel.', code: 'name' }, 400);
      let acct;
      try { acct = await accountForEmail(await serviceTokenWithAuth(env), email); } catch { return json({ error: 'Couldn’t look that account up just now.' }, 502); }
      if (!acct) return json({ error: 'No Calvary account uses that email address.', code: 'unknown' }, 404);
      if (!acct.emailVerified) return json({ error: 'That account hasn’t confirmed its email address yet.', code: 'unverified' }, 409);
      const keepers = (await readPath(env, token, KEEPER_PATHS.root)).value || {};
      if (keepers[acct.uid]) return json({ error: 'The names keeper can’t be a judge (rule 8.2).', code: 'keeper' }, 409);
      if (ctx.judges[acct.uid]) return json({ error: 'They are already a judge.', code: 'exists' }, 409);
      // FTO-3.5: `welcomeAt` makes the welcome due (_judgeMail.js)
      await patchRoot(env, token, { [ROUND_PATHS.judge(acct.uid, test)]: { name, grantedAt: now, grantedBy: me.localId, welcomeAt: now } });
      await logAccess(env, token, { by: me.localId, action: A(test, 'judge:grant'), target: acct.uid, at: now });
      mailSoon();
      return reply();
    }
    if (action === 'sendWelcome') {
      const uid = body.uid;
      if (!isId('uid', uid) || !ctx.judges[uid]) return json({ error: 'There is no such judge.' }, 404);
      if (!welcomeOf({ ...ctx.judges[uid], uid }, ctx.ledger, now).canSend) return json({ error: 'Their welcome has gone, or is on its way.', code: 'already' }, 409);
      const path = `${ROUND_PATHS.judge(uid, test)}/welcomeAt`;
      const { value, etag } = await readPath(env, token, path, { etag: true });
      if (Number(value || 0) !== Number(ctx.judges[uid].welcomeAt || 0) || !(await putIfUnchanged(env, token, path, now, etag))) {
        return json({ error: 'Their welcome has gone, or is on its way.', code: 'already' }, 409);
      }
      await logAccess(env, token, { by: me.localId, action: A(test, 'judge:welcome'), target: uid, at: now });
      mailSoon();
      return reply();
    }
    if (action === 'removeJudge') {
      const uid = body.uid;
      if (!isId('uid', uid) || !ctx.judges[uid]) return json({ error: 'There is no such judge.' }, 404);
      if (ctx.round && liveAssignments(ctx.round, ctx.activeNos).some((a) => a.uid === uid && !ctx.round.scores?.[a.no]?.[uid]?.submittedAt)) {
        return json({ error: 'They still have entries to score. Hand them over first.', code: 'holding' }, 409);
      }
      // FTO-4.1: round two has no hand-overs; a judge still holding entries stays until it closes
      if (ctx.roundTwo && ctx.roundTwo.state !== 'closed' && liveAssignments(ctx.roundTwo, ctx.activeTwo).some((a) => a.uid === uid && !ctx.roundTwo.scores?.[a.no]?.[uid]?.submittedAt)) {
        return json({ error: 'They still have round-two entries to score.', code: 'holding' }, 409);
      }
      await patchRoot(env, token, { [ROUND_PATHS.judge(uid, test)]: null });
      await logAccess(env, token, { by: me.localId, action: A(test, 'judge:remove'), target: uid, at: now });
      return reply();
    }
    if (action === 'open' && rid === 'two') return await openTwo();
    if (action === 'close' && rid === 'two') return await closeTwo();
    if (action === 'remind' && rid === 'two') return await remind('two', ctx.roundTwo, ctx.activeTwo);
    if (action === 'handover' && rid === 'two') return json({ error: 'Round two has no hand-overs.', code: 'no_handover' }, 409);
    if (action === 'recordPanel') return await recordPanel();

    if (action === 'open') {
      const blockers = openBlockers(ctx, now, test);
      if (blockers.length) return json({ error: 'Round one can’t open yet.', code: 'blocked', blockers }, 409);
      const nos = [...ctx.activeNos].sort();
      const share = shareOut(nos, ctx.panel.order);
      const piles = {};
      for (const [uid, list] of Object.entries(share.piles)) piles[uid] = Object.fromEntries(list.map((no) => [no, { kind: 'first', at: now }]));
      const record = {
        state: 'open', openedAt: now, openedBy: me.localId, mail: true,   // FTO-3.5: this round's emails go
        shareOut: { at: now, method: 'even-pairs-v1', judges: ctx.panel.order, pairs: Object.fromEntries(Object.entries(share.pairs).map(([k, v]) => [k.replace('|', '_'), v])), loads: share.loads },
        piles,
      };
      if (!(await putIfAbsent(env, token, ROUND_PATHS.round(test), record))) return json({ error: 'Round one is already open.', code: 'already_open' }, 409);
      await logAccess(env, token, { by: me.localId, action: A(test, 'round:open'), at: now });
      mailSoon();
      return reply();
    }
    if (!ctx.round) return json({ error: 'Round one isn’t open.', code: 'not_open' }, 409);

    if (action === 'remind') return await remind('one', ctx.round, ctx.activeNos);

    if (action === 'handover') {
      if (!test && now < ROUND_ONE_DEADLINE_MS) return json({ error: `Entries can be handed over after the deadline (${ROUND_ONE.dueLong}).`, code: 'not_yet' }, 409);
      const uid = body.uid;
      if (!isId('uid', uid) || !ctx.judges[uid]) return json({ error: 'There is no such judge.' }, 404);
      const round = ctx.round;
      const left = liveAssignments(round, ctx.activeNos).filter((a) => a.uid === uid && !round.scores?.[a.no]?.[uid]?.submittedAt);
      const updates = {};
      let moved = 0;
      for (const a of left) {
        const to = leastBusy(round, ctx.panel.order, ctx.activeNos, new Set([...holdersOf(round, a.no), uid]));
        if (!to) { updates[`${ROUND_PATHS.round(test)}/unassigned/${a.no}`] = true; continue; }
        // keep the round object in step, so the next "least busy" counts this one
        round.piles[uid][a.no] = { ...round.piles[uid][a.no], handedTo: to, handedAt: now };
        // FTO-3.5b: a third or tie reading keeps its kind (so it still counts as that reading, keeps its
        // date and its place at the top of the pile) and its lock moves with it, as on a step-aside; any
        // other entry becomes a hand-over (due Tuesday 26 January)
        const kind = a.kind === 'third' || a.kind === 'tie' ? a.kind : 'handover';
        round.piles[to] = { ...(round.piles[to] || {}), [a.no]: { kind, at: now } };
        updates[`${ROUND_PATHS.assignment(uid, a.no, test)}/handedTo`] = to;
        updates[`${ROUND_PATHS.assignment(uid, a.no, test)}/handedAt`] = now;
        updates[ROUND_PATHS.assignment(to, a.no, test)] = { kind, at: now };
        if (kind === 'third') updates[ROUND_PATHS.third(a.no, test)] = { uid: to, at: now };
        if (kind === 'tie') {
          updates[`${ROUND_PATHS.round(test)}/ties/${a.no}`] = { uid: to, at: now };
          round.ties = { ...(round.ties || {}), [a.no]: { uid: to, at: now } };
        }
        moved++;
      }
      if (Object.keys(updates).length) await patchRoot(env, token, updates);
      await logAccess(env, token, { by: me.localId, action: A(test, 'round:handover'), target: uid, at: now });
      if (moved) mailSoon();
      return reply({ moved });
    }

    return await closeOne();

    // ── the helpers, each one action ──────────────────────────────────────────────────────
    async function remind(id, round, active) {
      const label = id === 'two' ? 'Round two' : 'Round one';
      if (!round) return json({ error: `${label} isn’t open.`, code: 'not_open' }, 409);
      if (round.state === 'closed') return json({ error: `${label} is closed.`, code: 'closed' }, 409);
      let reminded = 0, rested = 0;
      for (const uid of ctx.panel.order) {
        if (!reminderFor(round, uid, active, id)) continue;
        const path = ROUND_PATHS.remindedIn(id, uid, test);
        const { value, etag } = await readPath(env, token, path, { etag: true });
        // no judge gets two reminders within 12 hours, whichever round sent the last (FTO-3.5b)
        const last = lastRemindedAt(ctx.ledger, uid, Math.max(Number(value) || 0, handRemindedAt(ctx, uid) || 0));
        if (last && now - last < HAND_REMIND_GAP_MS) { rested++; continue; }
        if (await putIfUnchanged(env, token, path, now, etag)) reminded++;
        else rested++;
      }
      await logAccess(env, token, { by: me.localId, action: A(test, id === 'two' ? 'round_two:remind' : 'round:remind'), at: now });
      if (reminded) mailSoon();
      return reply({ reminded, rested });
    }

    async function openTwo() {
      const blockers = openTwoBlockers(ctx, now, test);
      if (blockers.length) return json({ error: 'Round two can’t open yet.', code: 'blocked', blockers }, 409);
      const nos = longlisted(ctx);
      const share = roundTwoPiles(nos, ctx.panel.order, ctx.round);
      const piles = {};
      for (const [uid, list] of Object.entries(share)) piles[uid] = Object.fromEntries(list.map((no) => [no, { kind: 'first', at: now }]));
      const record = {
        state: 'open', openedAt: now, openedBy: me.localId, mail: true,
        entries: Object.fromEntries(nos.map((no) => [no, true])),
        judges: ctx.panel.order, piles,
      };
      if (!(await putIfAbsent(env, token, ROUND_PATHS.roundIn('two', test), record))) return json({ error: 'Round two is already open.', code: 'already_open' }, 409);
      await logAccess(env, token, { by: me.localId, action: A(test, 'round_two:open'), at: now });
      mailSoon();
      return reply();
    }

    async function closeTwo() {
      const two = ctx.roundTwo;
      if (!two) return json({ error: 'Round two isn’t open.', code: 'not_open' }, 409);
      if (two.state === 'closed') return json({ error: 'Round two is closed.', code: 'closed' }, 409);
      if (!test && now < ROUND_TWO_CLOSE_FROM_MS) return json({ error: `Round two can close from ${ROUND_TWO.closeFrom}.`, code: 'not_yet' }, 409);
      const all = allIn(two, ctx.activeTwo);
      // a judge who hasn't finished: close with the scores that are in, if every entry has three at least
      if (!all && !everyEntryHas(two, ctx.activeTwo)) return json({ error: 'Not every entry has three scores yet.', code: 'too_few_scores' }, 409);
      const c = cut(two, ctx.activeTwo, CUTS.two.size, { tieReadings: false, label: 'shortlist' });
      const rows = c.rows.map((r) => ({ no: r.no, scores: Object.fromEntries(r.scores.map((x) => [x.uid, x.score])), kinds: Object.fromEntries(r.scores.map((x) => [x.uid, x.kind])), sum: r.sum, count: r.count, mark: r.mark, place: r.place, result: r.result }));
      // an entry every judge stepped aside on has no mark: out, last
      for (const no of [...ctx.activeTwo].sort()) if (!rows.some((r) => r.no === no)) rows.push({ no, scores: {}, kinds: {}, sum: 0, count: 0, mark: markText({ count: 0 }), place: '—', result: 'out' });
      const result = { at: now, shortlist: c.longlist, panel: c.panel, rows, names: ctx.panel.names, withScoresIn: !all };
      const updates = { [`${ROUND_PATHS.roundIn('two', test)}/state`]: 'closed', [`${ROUND_PATHS.roundIn('two', test)}/closedAt`]: now, [`${ROUND_PATHS.roundIn('two', test)}/result`]: result };
      for (const no of c.longlist) updates[`${entryPath(no, test)}/result`] = { stage: 'shortlist', published: false };
      await patchRoot(env, token, updates);
      await logAccess(env, token, { by: me.localId, action: A(test, 'round_two:close'), at: now });
      mailSoon();
      return reply();
    }

    async function recordPanel() {
      const round = rid === 'two' ? ctx.roundTwo : ctx.round;
      const nos = body.nos;
      const prior = round?.result?.panelChoice;
      const path = `${ROUND_PATHS.roundIn(rid, test)}/result`;
      let choice;
      if (prior) {
        // already recorded: the same choice again finishes settling (a retry); any other is refused
        const same = Array.isArray(nos) && [...nos].sort().join() === [...(prior.nos || [])].sort().join();
        const unsettled = (round.result.rows || []).some((r) => r.result === 'panel');
        if (!same || !unsettled) return json({ error: 'The panel’s choice is already recorded.', code: 'recorded' }, 409);
        choice = { chosen: [...prior.nos].sort(), out: (round.result.panel || []).filter((n) => !prior.nos.includes(n)) };
      } else {
        const chk = checkPanelChoice(rid, round, nos);
        if (chk.error === 'no_tie') return json({ error: 'There is no tie for the panel to settle.', code: 'no_tie' }, 409);
        if (chk.error === 'places') return json({ error: `Choose ${chk.places} of the tied entries.`, code: 'places', places: chk.places }, 400);
        if (chk.error) return json({ error: 'Choose from the tied entries.', code: 'not_in_tie' }, 400);
        if (!(await putIfAbsent(env, token, `${path}/panelChoice`, { nos: chk.chosen, by: me.localId, at: now }))) return json({ error: 'The panel’s choice is already recorded.', code: 'recorded' }, 409);
        choice = chk;
      }
      const list = CUTS[rid].list;
      const stage = rid === 'two' ? 'shortlist' : 'longlist';
      const updates = { [`${path}/${list}`]: [...listOfResult(rid, round.result), ...choice.chosen.filter((n) => !listOfResult(rid, round.result).includes(n))] };
      (round.result.rows || []).forEach((r, i) => {
        if (choice.chosen.includes(r.no)) updates[`${path}/rows/${i}/result`] = stage;
        else if (choice.out.includes(r.no)) updates[`${path}/rows/${i}/result`] = 'out';
        if (choice.chosen.includes(r.no) || choice.out.includes(r.no)) updates[`${path}/rows/${i}/byPanel`] = true;
      });
      for (const no of choice.chosen) updates[`${entryPath(no, test)}/result`] = { stage, published: false };
      await patchRoot(env, token, updates);
      await logAccess(env, token, { by: me.localId, action: A(test, rid === 'two' ? 'round_two:panel' : 'round:panel'), at: now });
      return reply();
    }

    async function closeOne() {
    if (ctx.round.state === 'closed') return json({ error: 'Round one is closed.', code: 'closed' }, 409);
    if (!test && now < ROUND_ONE_CLOSE_FROM_MS) return json({ error: `Round one can close from ${ROUND_ONE.closeFrom}.`, code: 'not_yet' }, 409);
    if (!allIn(ctx.round, ctx.activeNos)) return json({ error: 'Not every score is in yet.', code: 'not_all_in' }, 409);
    const c = cut(ctx.round, ctx.activeNos);
    const give = tieReadsToGive(ctx.round, c);
    if (give.length) {
      // rule 8.3: each tied entry with only two scores goes to the least busy judge who hasn't read it
      const round = ctx.round;
      const updates = { [`${ROUND_PATHS.round(test)}/state`]: 'settling' };
      for (const no of give) {
        const to = leastBusy(round, ctx.panel.order, ctx.activeNos, holdersOf(round, no));
        if (!to) { updates[`${ROUND_PATHS.round(test)}/unassigned/${no}`] = true; continue; }
        round.piles[to] = { ...(round.piles[to] || {}), [no]: { kind: 'tie', at: now } };
        updates[ROUND_PATHS.assignment(to, no, test)] = { kind: 'tie', at: now };
        updates[`${ROUND_PATHS.round(test)}/ties/${no}`] = { uid: to, at: now };
      }
      await patchRoot(env, token, updates);
      await logAccess(env, token, { by: me.localId, action: A(test, 'round:tie_reading'), at: now });
      mailSoon();
      return reply({ tieReading: give });
    }
    const result = {
      at: now, longlist: c.longlist, panel: c.panel,
      rows: c.rows.map((r) => ({ no: r.no, scores: Object.fromEntries(r.scores.map((x) => [x.uid, x.score])), kinds: Object.fromEntries(r.scores.map((x) => [x.uid, x.kind])), sum: r.sum, count: r.count, mark: r.mark, place: r.place, result: r.result })),
      names: ctx.panel.names,
    };
    const updates = { [`${ROUND_PATHS.round(test)}/state`]: 'closed', [`${ROUND_PATHS.round(test)}/closedAt`]: now, [`${ROUND_PATHS.round(test)}/result`]: result };
    // the longlist, kept as a record for round two and the announcements (FTO-2.6's contract field)
    for (const no of c.longlist) updates[`${entryPath(no, test)}/result`] = { stage: 'longlist', published: false };
    await patchRoot(env, token, updates);
    await logAccess(env, token, { by: me.localId, action: A(test, 'round:close'), at: now });
    mailSoon();
    return reply();
    }
  } catch (e) {
    console.error('[fifty-to-one/rounds] failed:', String(e?.message || e).slice(0, 40));
    return json({ error: 'Couldn’t do that just now.' }, 502);
  }
}

export const onRequestPost = (context) => handleRounds(context);
