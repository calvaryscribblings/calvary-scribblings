// FTO-2.2 — POST /api/fifty-to-one/admin: the open/close switch, for founders only.
//
//   Authorization: Bearer <Firebase ID token>, and isFounder(uid) on the server (no email path).
//
//   { action: 'read' }                         → { mode, latched, standing, issued, cap, full }
//   { action: 'set', mode: 'auto'|'closed' }    FTO-2.6 (rule 5.3): 'open' is gone; a stored one reads 'auto'
//   { action: 'testMode', on: boolean }        FTO-2.3: this founder's test mode (F10)
//   { action: 'clearMyTest' }                   FTO-2.3: forget this founder's test entry, so the
//                                               form can be tried again (the entry itself stays)
//   FTO-2.5:
//   { action: 'setWinner', entryNo }            record or change the winner: one standing entry, by
//                                               number, until the dry run has written its plan
//   { action: 'hold', on: boolean }             hold (or release) the 8 May deletion
//   { action: 'clearTests' }                    delete every test entry (records, files, claims, mail)
//   Every one of these is logged (fifty_to_one/access_log), and 'read' carries `house`: the winner,
//   the hold, the plan, the deletion's state, the sweep and the bucket check (_house.js).
//   { action: 'reopen' }                        clears the latch (Ikenna's rule: after the 50th
//                                               entry, closed until reopened by hand). Refused while
//                                               50 entries still stand (F1: the cap is above the
//                                               switch), and when nothing is latched. FTO-2.6: and
//                                               outside the window (rule 5.3: never after 11 Jan).
//
// Writes are compare-and-swap on fifty_to_one/control (RTDB ETag), so a change made in between,
// by another founder or by the entry Function setting the latch, is never overwritten: the call
// answers 409 and the page reads again. Logs carry outcome codes only.

import { lookupUser } from '../bookstore/_lib.js';
import { isFounder } from '../../../app/lib/founders.js';
import { FTO_PATHS, RULES_VERSION, KEEPER_PATHS } from '../../../app/lib/fiftyToOneEntry.js';
import { isFounder as founderUid } from '../../../app/lib/founders.js';
import { serviceTokenWithAuth, uidForEmail, logAccess } from './_team.js';
import { CAP, entryState, inWindow } from '../../../app/lib/fiftyToOne.js';
import { MODES, json, patchRoot, putIfUnchanged, readPath, readState, removePath, serviceToken, serviceTokenWithStorage } from './_fto.js';
import { isId } from '../../../app/lib/ids.js';
import { HOUSE_PATHS, testModeOpen, winnerChangeable } from '../../../app/lib/fiftyToOneHousekeeping.js';
import { houseForAdmin, clearTestEntries } from './_house.js';
import { ROUND_PATHS } from '../../../app/lib/fiftyToOneRounds.js';

// `state` is what the page's button shows now, by the server's clock (never "open" while the
// rules are unpublished). `testMode` is the calling founder's own.
const view = ({ control, tally }, now, testMode = false) => ({
  state: entryState({ now, count: tally.standing, control: control.mode, latched: control.latched, rulesPublished: RULES_VERSION !== null }),
  rulesPublished: RULES_VERSION !== null,
  testMode,
  inWindow: inWindow(now),
  mode: control.mode,
  latched: control.latched,
  standing: tally.standing,
  issued: tally.issued,
  cap: CAP,
  full: tally.standing >= CAP || control.latched,
});

export async function handleAdmin({ request, env }, { now = Date.now() } = {}) {
  const auth = request.headers.get('authorization') ?? '';
  const idToken = auth.startsWith('Bearer ') ? auth.slice(7) : null;
  if (!idToken) return json({ error: 'Sign in again.' }, 401);
  const me = await lookupUser(idToken, env.NEXT_PUBLIC_FIREBASE_API_KEY).catch(() => null);
  if (!me?.localId) return json({ error: 'Sign in again.' }, 401);
  if (!isFounder(me.localId)) return json({ error: 'Founders only.' }, 403);

  let body;
  try { body = await request.json(); } catch { return json({ error: 'Invalid request.' }, 400); }
  const action = body?.action;
  if (!['read', 'set', 'reopen', 'testMode', 'clearMyTest', 'grantKeeper', 'removeKeeper', 'accessLog', 'setWinner', 'hold', 'clearTests'].includes(action)) return json({ error: 'Invalid action.' }, 400);
  if ((action === 'testMode' || action === 'hold') && typeof body.on !== 'boolean') return json({ error: 'Invalid request.' }, 400);
  if (action === 'setWinner' && !isId('entryNo', body.entryNo)) return json({ error: 'Choose an entry by its number, F2O- and three digits.', code: 'entry' }, 400);
  if (action === 'set' && !MODES.includes(body.mode)) return json({ error: 'Invalid mode.' }, 400);

  let token, state;
  try {
    token = await serviceToken(env);
    state = await readState(env, token);
  } catch (e) {
    console.error('[fifty-to-one/admin] read failed:', String(e?.message || e).slice(0, 40));
    return json({ error: 'Couldn’t read the competition just now.' }, 502);
  }
  const testPath = FTO_PATHS.testFounder(me.localId);
  let testMode;
  // F10: test mode is off from 00:00 London on 5 January 2027, whatever a flag still says.
  try { testMode = testModeOpen(now) && (await readPath(env, token, testPath)).value === true; } catch { testMode = false; }
  const house = async () => { try { return await houseForAdmin(env, token, now); } catch { return null; } };
  // FTO-2.4b — the names keeper (Ikenna, 9 Dec 2026): one non-judging person, granted and removed
  // by a founder, stored by uid only. Her email is used for the lookup and dropped: never stored,
  // returned or logged. Every grant and removal is logged by uid and time (_team.js).
  let keepers;
  try { keepers = (await readPath(env, token, KEEPER_PATHS.root)).value || {}; } catch { keepers = {}; }
  const keeperUid = Object.keys(keepers)[0] || null;
  const keeper = keeperUid ? { uidTail: keeperUid.slice(-6), grantedAt: keepers[keeperUid]?.grantedAt || null } : null;
  if (action === 'read') return json({ ...view(state, now, testMode), keeper, house: await house() });

  // ── FTO-2.5: the winner, the hold, clearing the tests ──
  if (action === 'setWinner') {
    const no = body.entryNo;
    try {
      const plan = (await readPath(env, token, HOUSE_PATHS.plan)).value;
      if (!winnerChangeable({ plan })) return json({ error: 'The dry run has written its plan, so the winner is fixed.', code: 'fixed' }, 409);
      const rec = (await readPath(env, token, FTO_PATHS.entry(no))).value;
      if (!rec || rec.state !== 'standing' || !rec.file?.object || !rec.synopsis?.object) return json({ error: 'That isn’t a standing entry.', code: 'not_standing' }, 409);
      const before = (await readPath(env, token, HOUSE_PATHS.winner)).value;
      if (before?.entryNo === no) return json({ ...view(state, now, testMode), keeper, house: await house() });
      await patchRoot(env, token, { [HOUSE_PATHS.winner]: {
        entryNo: no, at: now, by: me.localId,
        manuscript: { object: rec.file.object, generation: rec.file.generation || null, md5: rec.file.md5 || null },
        synopsis: { object: rec.synopsis.object },
      } });
      await logAccess(env, token, { by: me.localId, action: before?.entryNo ? 'winner:changed' : 'winner', target: no, at: now });
    } catch (e) {
      console.error('[fifty-to-one/admin] winner failed:', String(e?.message || e).slice(0, 40));
      return json({ error: 'Couldn’t record the winner just now.' }, 502);
    }
    return json({ ...view(state, now, testMode), keeper, house: await house() });
  }
  if (action === 'hold') {
    try {
      await patchRoot(env, token, { [HOUSE_PATHS.hold]: body.on ? { at: now, by: me.localId } : null });
      await logAccess(env, token, { by: me.localId, action: body.on ? 'hold' : 'hold:released', at: now });
    } catch {
      return json({ error: 'Couldn’t change the hold just now.' }, 502);
    }
    return json({ ...view(state, now, testMode), keeper, house: await house() });
  }
  if (action === 'clearTests') {
    let r;
    try {
      r = await clearTestEntries(env, await serviceTokenWithStorage(env));
      await logAccess(env, token, { by: me.localId, action: 'clear_tests', at: now });
    } catch (e) {
      console.error('[fifty-to-one/admin] clear tests failed:', String(e?.message || e).slice(0, 40));
      return json({ error: 'Couldn’t clear the test entries just now. Nothing that was cleared comes back; press again.' }, 502);
    }
    return json({ ...view(state, now, testMode), keeper, cleared: r, house: await house() });
  }
  if (action === 'grantKeeper') {
    const email = typeof body.email === 'string' ? body.email.trim() : '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return json({ error: 'Enter the email address of her Calvary account.', code: 'email' }, 400);
    if (keeperUid) return json({ error: 'There is already a names keeper. Remove access first.', code: 'exists' }, 409);
    let uid;
    try { uid = await uidForEmail(await serviceTokenWithAuth(env), email); } catch { return json({ error: 'Couldn’t look that account up just now.' }, 502); }
    if (!uid) return json({ error: 'No Calvary account uses that email address.', code: 'unknown' }, 404);
    if (founderUid(uid)) return json({ error: 'A founder can’t be the names keeper.', code: 'founder' }, 409);
    // FTO-3.2 (rule 8.2): a judge can't be the names keeper, on the real panel or the test one
    const [j, tj] = await Promise.all([readPath(env, token, ROUND_PATHS.judge(uid, false)), readPath(env, token, ROUND_PATHS.judge(uid, true))]);
    if (j.value || tj.value) return json({ error: 'A judge can’t be the names keeper (rule 8.2).', code: 'judge' }, 409);
    await patchRoot(env, token, { [KEEPER_PATHS.keeper(uid)]: { grantedAt: now, grantedBy: me.localId } });
    await logAccess(env, token, { by: me.localId, action: 'grant', target: uid, at: now });
    return json({ ...view(state, now, testMode), keeper: { uidTail: uid.slice(-6), grantedAt: now } });
  }
  if (action === 'removeKeeper') {
    if (!keeperUid) return json({ error: 'There is no names keeper to remove.', code: 'none' }, 409);
    await patchRoot(env, token, { [KEEPER_PATHS.root]: null });
    await logAccess(env, token, { by: me.localId, action: 'remove', target: keeperUid, at: now });
    return json({ ...view(state, now, testMode), keeper: null });
  }
  if (action === 'accessLog') {
    const all = (await readPath(env, token, KEEPER_PATHS.log)).value || {};
    // FTO-3.2: a judge's lines read as a judge's, not the keeper's
    const [jr, jt] = await Promise.all([readPath(env, token, ROUND_PATHS.judges(false)), readPath(env, token, ROUND_PATHS.judges(true))]);
    const judgeUids = new Set([...Object.keys(jr.value || {}), ...Object.keys(jt.value || {})]);
    const lines = Object.values(all).filter((l) => l && typeof l === 'object')
      .map((l) => ({ at: Number(l.at) || 0, by: l.by === 'system' ? 'system' : founderUid(l.by) ? 'founder' : judgeUids.has(l.by) && !keepers[l.by] ? 'judge' : 'keeper', byTail: l.by === 'system' ? '' : String(l.by || '').slice(-6), action: String(l.action || ''), target: typeof l.target === 'string' ? (/^(F2O|T)-/.test(l.target) ? l.target : l.target.slice(-6)) : null }))
      .sort((a, b) => b.at - a.at).slice(0, 200);
    return json({ lines });
  }
  if (action === 'testMode' || action === 'clearMyTest') {
    try {
      if (action === 'testMode') {
        if (body.on && !testModeOpen(now)) return json({ error: 'Test mode closed at 00:00 on 5 January, when entries opened.', code: 'test_closed' }, 409);
        await patchRoot(env, token, { [testPath]: body.on ? true : null });
        testMode = body.on;
      } else {
        await removePath(env, token, FTO_PATHS.testClaim(me.localId));
      }
    } catch (e) {
      console.error('[fifty-to-one/admin] test write failed:', String(e?.message || e).slice(0, 40));
      return json({ error: 'Couldn’t change test mode just now.' }, 502);
    }
    return json({ ...view(state, now, testMode), keeper });
  }

  let next;
  if (action === 'set') {
    next = { ...(state.rawControl || {}), mode: body.mode, latched: state.control.latched, changedAt: now, changedBy: me.localId };
  } else {
    if (!state.control.latched) return json({ error: 'Entries aren’t held closed, so there’s nothing to reopen.' }, 409);
    if (!inWindow(now)) return json({ error: 'Entries can only be reopened between 00:00 on Tuesday 5 January and 23:59 on Monday 11 January.', code: 'outside_window' }, 409);
    if (state.tally.standing >= CAP) return json({ error: 'Fifty entries still stand. Mark one ineligible before reopening.' }, 409);
    next = { ...(state.rawControl || {}), mode: state.control.mode, latched: false, changedAt: now, changedBy: me.localId, reopenedAt: now };
  }

  try {
    const done = await putIfUnchanged(env, token, FTO_PATHS.control, next, state.controlEtag);
    if (!done) return json({ error: 'The switch changed while you were looking. Read it again.' }, 409);
  } catch (e) {
    console.error('[fifty-to-one/admin] write failed:', String(e?.message || e).slice(0, 40));
    return json({ error: 'Couldn’t change the switch just now.' }, 502);
  }
  return json({ ...view({ control: { mode: next.mode, latched: next.latched }, tally: state.tally }, now, testMode), keeper });
}

export const onRequestPost = (context) => handleAdmin(context);
