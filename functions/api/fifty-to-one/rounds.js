// FTO-3.2 — POST /api/fifty-to-one/rounds: the founders' half of round one (part 4 of the judging-room
// mock, approved 10 Dec 2026). FOUNDERS ONLY. `test: true` works the same on the TEST round, with test
// entries and test judges, kept wholly apart (no dates gate it; "Clear test entries" removes it).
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
} from '../../../app/lib/fiftyToOneRounds.js';
import { json, readPath, patchRoot, putIfAbsent, serviceToken } from './_fto.js';
import { serviceTokenWithAuth, accountForEmail, logAccess } from './_team.js';
import { roundContext, judgesCopyReady, entryPath } from './_rounds.js';

const A = (test, action) => `${test ? 'test_' : ''}${action}`;

/** Why round one can't open now (an empty list: it can). */
export function openBlockers(ctx, now, test) {
  const out = [];
  if (!test && now < ROUND_ONE_OPENS_MS) out.push('not_yet');
  if (ctx.round) out.push('already_open');
  if (ctx.panel.order.length < 3) out.push('too_few_judges');
  const standing = Object.entries(ctx.entries).filter(([no, e]) => (test ? /^T-\d{3}$/ : /^F2O-\d{3}$/).test(no) && e?.state === 'standing');
  if (!standing.length) out.push('no_entries');
  if (standing.some(([, e]) => e.eligibility?.status !== 'eligible')) out.push('not_all_eligible');
  if (standing.some(([no]) => !judgesCopyReady(ctx.copies[no], ctx.checks[no]))) out.push('not_all_cleared');
  return out;
}

function view(ctx, now, test, me) {
  const { round, panel, activeNos } = ctx;
  const base = {
    test, now,
    judges: panel.order.map((uid) => ({ uid, name: panel.names[uid], grantedAt: ctx.judges[uid]?.grantedAt || null, you: uid === me })),
    round: null,
    openBlockers: round ? [] : openBlockers(ctx, now, test),
    dates: { opens: ROUND_ONE_OPENS_MS, deadline: ROUND_ONE_DEADLINE_MS, closeFrom: ROUND_ONE_CLOSE_FROM_MS },
  };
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
  };
  if (round.state === 'closed' && round.result) {
    // the database stores no empty list: an empty longlist or panel comes back absent
    base.round.result = {
      ...round.result, longlist: round.result.longlist || [], panel: round.result.panel || [],
      rows: (round.result.rows || []).map((r) => ({ ...r, scores: r.scores || {}, kinds: r.kinds || {}, title: ctx.entries[r.no]?.title ?? null })),
    };
  }
  return base;
}

export async function handleRounds({ request, env }, { now = Date.now() } = {}) {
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
  if (!['state', 'grantJudge', 'removeJudge', 'open', 'handover', 'close'].includes(action)) return json({ error: 'Invalid action.' }, 400);

  try {
    const token = await serviceToken(env);
    let ctx = await roundContext(env, token, test);
    const reply = async () => json(view(await roundContext(env, token, test), now, test, me.localId));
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
      await patchRoot(env, token, { [ROUND_PATHS.judge(acct.uid, test)]: { name, grantedAt: now, grantedBy: me.localId } });
      await logAccess(env, token, { by: me.localId, action: A(test, 'judge:grant'), target: acct.uid, at: now });
      return reply();
    }
    if (action === 'removeJudge') {
      const uid = body.uid;
      if (!isId('uid', uid) || !ctx.judges[uid]) return json({ error: 'There is no such judge.' }, 404);
      if (ctx.round && liveAssignments(ctx.round, ctx.activeNos).some((a) => a.uid === uid && !ctx.round.scores?.[a.no]?.[uid]?.submittedAt)) {
        return json({ error: 'They still have entries to score. Hand them over first.', code: 'holding' }, 409);
      }
      await patchRoot(env, token, { [ROUND_PATHS.judge(uid, test)]: null });
      await logAccess(env, token, { by: me.localId, action: A(test, 'judge:remove'), target: uid, at: now });
      return reply();
    }
    if (action === 'open') {
      const blockers = openBlockers(ctx, now, test);
      if (blockers.length) return json({ error: 'Round one can’t open yet.', code: 'blocked', blockers }, 409);
      const nos = [...ctx.activeNos].sort();
      const share = shareOut(nos, ctx.panel.order);
      const piles = {};
      for (const [uid, list] of Object.entries(share.piles)) piles[uid] = Object.fromEntries(list.map((no) => [no, { kind: 'first', at: now }]));
      const record = {
        state: 'open', openedAt: now, openedBy: me.localId,
        shareOut: { at: now, method: 'even-pairs-v1', judges: ctx.panel.order, pairs: Object.fromEntries(Object.entries(share.pairs).map(([k, v]) => [k.replace('|', '_'), v])), loads: share.loads },
        piles,
      };
      if (!(await putIfAbsent(env, token, ROUND_PATHS.round(test), record))) return json({ error: 'Round one is already open.', code: 'already_open' }, 409);
      await logAccess(env, token, { by: me.localId, action: A(test, 'round:open'), at: now });
      return reply();
    }
    if (!ctx.round) return json({ error: 'Round one isn’t open.', code: 'not_open' }, 409);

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
        round.piles[to] = { ...(round.piles[to] || {}), [a.no]: { kind: 'handover', at: now, from: 'handover' } };
        updates[`${ROUND_PATHS.assignment(uid, a.no, test)}/handedTo`] = to;
        updates[`${ROUND_PATHS.assignment(uid, a.no, test)}/handedAt`] = now;
        updates[ROUND_PATHS.assignment(to, a.no, test)] = { kind: 'handover', at: now };
        moved++;
      }
      if (Object.keys(updates).length) await patchRoot(env, token, updates);
      await logAccess(env, token, { by: me.localId, action: A(test, 'round:handover'), target: uid, at: now });
      return json({ ...view(await roundContext(env, token, test), now, test, me.localId), moved });
    }

    // close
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
      return json({ ...view(await roundContext(env, token, test), now, test, me.localId), tieReading: give });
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
    ctx = await roundContext(env, token, test);
    return json(view(ctx, now, test, me.localId));
  } catch (e) {
    console.error('[fifty-to-one/rounds] failed:', String(e?.message || e).slice(0, 40));
    return json({ error: 'Couldn’t do that just now.' }, 502);
  }
}

export const onRequestPost = (context) => handleRounds(context);
