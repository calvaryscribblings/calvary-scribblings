// FTO-2.2 — POST /api/fifty-to-one/admin: the open/close switch, for founders only.
//
//   Authorization: Bearer <Firebase ID token>, and isFounder(uid) on the server (no email path).
//
//   { action: 'read' }                         → { mode, latched, standing, issued, cap, full }
//   { action: 'set', mode: 'auto'|'open'|'closed' }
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
import { FTO_PATHS } from '../../../app/lib/fiftyToOneEntry.js';
import { CAP, heroState } from '../../../app/lib/fiftyToOne.js';
import { MODES, json, putIfUnchanged, readState, serviceToken } from './_fto.js';

// `state` is what the page's button shows now, by the server's clock.
const view = ({ control, tally }, now) => ({
  state: heroState({ now, count: tally.standing, control: control.mode, latched: control.latched }),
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
  if (!['read', 'set', 'reopen'].includes(action)) return json({ error: 'Invalid action.' }, 400);
  if (action === 'set' && !MODES.includes(body.mode)) return json({ error: 'Invalid mode.' }, 400);

  let token, state;
  try {
    token = await serviceToken(env);
    state = await readState(env, token);
  } catch (e) {
    console.error('[fifty-to-one/admin] read failed:', String(e?.message || e).slice(0, 40));
    return json({ error: 'Couldn’t read the competition just now.' }, 502);
  }
  if (action === 'read') return json(view(state, now));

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
  return json(view({ control: { mode: next.mode, latched: next.latched }, tally: state.tally }, now));
}

export const onRequestPost = (context) => handleAdmin(context);
