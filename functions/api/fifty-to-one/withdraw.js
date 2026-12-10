// FTO-2.6 — POST /api/fifty-to-one/withdraw: a writer's request to withdraw, carried out by the team
// (rules 4.4 and 11.3). For founders and the names keeper, until the winner is announced at 00:00
// London on 8 April 2027.
//
//   { entryNo, email }   → 200 { entryNo, withdrawn: true, placeReturned }
//                          409 { code: 'mismatch' }   "That isn’t the address this entry came from."
//                          409 { code: 'closed' }     from 8 April 2027
//                          404 there is no such entry (or it is already void)
//
// `email` is the address the writer's request came from. It is compared, ignoring case and the ends'
// spaces, with the address stored on the entry's identity record, and then dropped: never stored,
// logged or returned, and the stored one is never shown or returned either. A mismatch changes
// nothing. A match does exactly what deleting the writer's account does to the entry (FTO-2.5,
// withdrawEntry in _house.js): its files, identity record, claim and mail ledger go at once, a void
// marker stays under the number, a standing entry frees its place (once), and the latch is not
// touched. Works on test entries too (T- numbers), so the trial can try it. Logged either way, by
// uid, with no address. The confirm step is the page's, before this is called.

import { isId } from '../../../app/lib/ids.js';
import { FTO_PATHS } from '../../../app/lib/fiftyToOneEntry.js';
import { WINNER_ANNOUNCED_MS } from '../../../app/lib/fiftyToOneHousekeeping.js';
import { json, readPath, removePath, serviceTokenWithStorage } from './_fto.js';
import { whoIsAsking, logAccess } from './_team.js';
import { withdrawEntry } from './_house.js';

export const MISMATCH = 'That isn’t the address this entry came from.';
const same = (a, b) => typeof a === 'string' && typeof b === 'string' && a.trim().toLowerCase() === b.trim().toLowerCase();

export async function handleWithdraw({ request, env }, { now = Date.now() } = {}) {
  let token, who;
  try {
    token = await serviceTokenWithStorage(env);
    who = await whoIsAsking(request, env, token);
  } catch {
    return json({ error: 'Couldn’t check who you are just now.' }, 503);
  }
  if (!who) return json({ error: 'Sign in again.' }, 401);
  if (!who.role) return json({ error: 'This is for the competition team.' }, 403);
  if (now >= WINNER_ANNOUNCED_MS) return json({ error: 'Entries can’t be withdrawn once the winner is announced.', code: 'closed' }, 409);

  let body;
  try { body = await request.json(); } catch { return json({ error: 'Invalid request.' }, 400); }
  const no = body?.entryNo;
  const test = isId('testEntryNo', no);
  if (!test && !isId('entryNo', no)) return json({ error: 'Invalid entry number.' }, 400);
  const email = typeof body?.email === 'string' ? body.email : '';
  if (!/^[^\s@]+@[^\s@]+$/.test(email.trim()) || email.length > 254) return json({ error: 'Enter the email address the request came from.', code: 'email' }, 400);

  try {
    const rec = (await readPath(env, token, test ? FTO_PATHS.testEntry(no) : FTO_PATHS.entry(no))).value;
    // A withdrawal that stopped part way (the entry void, its place still owed) is finished by
    // the next press: the address was matched before anything was deleted.
    const unfinished = rec?.state === 'void' && rec.why === 'withdrawn' && rec.place === 'owed';
    if (!rec || (rec.state === 'void' && !unfinished)) return json({ error: 'There is no such entry.' }, 404);
    const identity = unfinished ? null : (await readPath(env, token, test ? FTO_PATHS.testIdentity(no) : FTO_PATHS.identity(no))).value;
    if (!unfinished && !same(identity?.email, email)) {
      await logAccess(env, token, { by: who.uid, action: 'withdraw:mismatch', target: no, at: now });
      return json({ error: MISMATCH, code: 'mismatch' }, 409);
    }
    // The account's claim: found by its entry number (claims are keyed by uid, which the entry
    // never carries). It goes last, after the entry, as in an account deletion.
    const claims = (await readPath(env, token, test ? 'fifty_to_one/test/claims' : 'fifty_to_one/claims')).value || {};
    const claimUid = Object.keys(claims).find((uid) => isId('uid', uid) && claims[uid]?.entryNo === no) || null;
    const logs = [];
    const r = await withdrawEntry(env, token, { no, test, now, logs });
    if (claimUid) await removePath(env, token, test ? FTO_PATHS.testClaim(claimUid) : FTO_PATHS.claim(claimUid));
    for (const l of logs) await logAccess(env, token, { by: who.uid, ...l, at: now });
    return json({ entryNo: no, withdrawn: true, placeReturned: r.placesReturned > 0 });
  } catch (e) {
    console.error('[fifty-to-one/withdraw] failed:', String(e?.message || e).slice(0, 40));
    return json({ error: 'Couldn’t withdraw it just now. Nothing that was deleted comes back; press again to finish.' }, 502);
  }
}

export const onRequestPost = (context) => handleWithdraw(context);
