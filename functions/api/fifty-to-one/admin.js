// FTO-2.2 — POST /api/fifty-to-one/admin: the open/close switch, for founders only.
//
//   Authorization: Bearer <Firebase ID token>, and isFounder(uid) on the server (no email path).
//
//   { action: 'read' }                         → { mode, latched, standing, issued, cap, full }
//   { action: 'set', mode: 'auto'|'open'|'closed' }
//   { action: 'testMode', on: boolean }        FTO-2.3: this founder's test mode (F10)
//   { action: 'clearMyTest' }                   FTO-2.3: forget this founder's test entry, so the
//                                               form can be tried again (the entry itself stays)
//   { action: 'reopen' }                        clears the latch (Ikenna's rule: after the 50th
//                                               entry, closed until reopened by hand). Refused while
//                                               50 entries still stand (F1: the cap is above the
//                                               switch), and when nothing is latched.
//
// Writes are compare-and-swap on fifty_to_one/control (RTDB ETag), so a change made in between,
// by another founder or by the entry Function setting the latch, is never overwritten: the call
// answers 409 and the page reads again. Logs carry outcome codes only.

import { lookupUser } from '../bookstore/_lib.js';
import { isFounder } from '../../../app/lib/founders.js';
import { FTO_PATHS, RULES_VERSION, KEEPER_PATHS } from '../../../app/lib/fiftyToOneEntry.js';
import { isFounder as founderUid } from '../../../app/lib/founders.js';
import { serviceTokenWithAuth, uidForEmail, logAccess } from './_team.js';
import { CAP, entryState } from '../../../app/lib/fiftyToOne.js';
import { MODES, json, patchRoot, putIfUnchanged, readPath, readState, removePath, serviceToken } from './_fto.js';

// `state` is what the page's button shows now, by the server's clock (never "open" while the
// rules are unpublished). `testMode` is the calling founder's own.
const view = ({ control, tally }, now, testMode = false) => ({
  state: entryState({ now, count: tally.standing, control: control.mode, latched: control.latched, rulesPublished: RULES_VERSION !== null }),
  rulesPublished: RULES_VERSION !== null,
  testMode,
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
  if (!['read', 'set', 'reopen', 'testMode', 'clearMyTest', 'grantKeeper', 'removeKeeper', 'accessLog'].includes(action)) return json({ error: 'Invalid action.' }, 400);
  if (action === 'testMode' && typeof body.on !== 'boolean') return json({ error: 'Invalid request.' }, 400);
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
  try { testMode = (await readPath(env, token, testPath)).value === true; } catch { testMode = false; }
  // FTO-2.4b — the names keeper (Ikenna, 9 Dec 2026): one non-judging person, granted and removed
  // by a founder, stored by uid only. Her email is used for the lookup and dropped: never stored,
  // returned or logged. Every grant and removal is logged by uid and time (_team.js).
  let keepers;
  try { keepers = (await readPath(env, token, KEEPER_PATHS.root)).value || {}; } catch { keepers = {}; }
  const keeperUid = Object.keys(keepers)[0] || null;
  const keeper = keeperUid ? { uidTail: keeperUid.slice(-6), grantedAt: keepers[keeperUid]?.grantedAt || null } : null;
  if (action === 'read') return json({ ...view(state, now, testMode), keeper });
  if (action === 'grantKeeper') {
    const email = typeof body.email === 'string' ? body.email.trim() : '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return json({ error: 'Enter the email address of her Calvary account.', code: 'email' }, 400);
    if (keeperUid) return json({ error: 'There is already a names keeper. Remove access first.', code: 'exists' }, 409);
    let uid;
    try { uid = await uidForEmail(await serviceTokenWithAuth(env), email); } catch { return json({ error: 'Couldn’t look that account up just now.' }, 502); }
    if (!uid) return json({ error: 'No Calvary account uses that email address.', code: 'unknown' }, 404);
    if (founderUid(uid)) return json({ error: 'A founder can’t be the names keeper.', code: 'founder' }, 409);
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
    const lines = Object.values(all).filter((l) => l && typeof l === 'object')
      .map((l) => ({ at: Number(l.at) || 0, by: founderUid(l.by) ? 'founder' : 'keeper', byTail: String(l.by || '').slice(-6), action: String(l.action || ''), target: typeof l.target === 'string' ? (/^(F2O|T)-/.test(l.target) ? l.target : l.target.slice(-6)) : null }))
      .sort((a, b) => b.at - a.at).slice(0, 200);
    return json({ lines });
  }
  if (action === 'testMode' || action === 'clearMyTest') {
    try {
      if (action === 'testMode') {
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
