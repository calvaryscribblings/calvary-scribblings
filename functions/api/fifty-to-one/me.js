// FTO-2.3 — POST /api/fifty-to-one/me: what the entry form needs to know about the signed-in writer.
//
//   Authorization: Bearer <Firebase ID token>
//   200 { email, verified, test, entered: { entryNo, title, receivedAt } | null }   no-store
//
// `test` is true only for a founder whose test mode is on (F10); the form then shows itself
// whatever the window says, and `entered` describes their TEST entry. Everything is read with the
// service account: the nodes are closed to every client.

import { lookupUser } from '../bookstore/_lib.js';
import { isFounder } from '../../../app/lib/founders.js';
import { isId } from '../../../app/lib/ids.js';
import { FTO_PATHS } from '../../../app/lib/fiftyToOneEntry.js';
import { json, readPath, serviceToken } from './_fto.js';
import { testModeOpen } from '../../../app/lib/fiftyToOneHousekeeping.js';

export async function handleMe({ request, env }, { now = Date.now() } = {}) {
  const auth = request.headers.get('authorization') ?? '';
  const idToken = auth.startsWith('Bearer ') ? auth.slice(7) : null;
  const me = idToken ? await lookupUser(idToken, env.NEXT_PUBLIC_FIREBASE_API_KEY).catch(() => null) : null;
  const uid = me?.localId;
  if (!uid || !isId('uid', uid)) return json({ code: 'signed_out' }, 401);
  try {
    const token = await serviceToken(env);
    const test = isFounder(uid) && testModeOpen(now) && (await readPath(env, token, FTO_PATHS.testFounder(uid))).value === true;
    const claim = (await readPath(env, token, test ? FTO_PATHS.testClaim(uid) : FTO_PATHS.claim(uid))).value;
    let entered = null;
    const no = claim?.state === 'entered' ? claim.entryNo : null;
    if (no && (isId('entryNo', no) || isId('testEntryNo', no))) {
      const rec = (await readPath(env, token, test ? FTO_PATHS.testEntry(no) : FTO_PATHS.entry(no))).value;
      entered = { entryNo: no, title: typeof rec?.title === 'string' ? rec.title : null, receivedAt: Number(rec?.receivedAt) || null };
    }
    return json({ email: typeof me.email === 'string' ? me.email : null, verified: me.emailVerified === true, test, entered });
  } catch (e) {
    console.error('[fifty-to-one/me] unavailable:', String(e?.message || e).slice(0, 40));
    return json({ code: 'unavailable' }, 503);
  }
}

export const onRequestPost = (context) => handleMe(context);
