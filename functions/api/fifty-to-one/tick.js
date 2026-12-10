// FTO-2.5 — POST /api/fifty-to-one/tick: the Fifty to One's housekeeping that the Functions do.
//
// Called every 15 minutes by .github/workflows/proofs-mail.yml (scripts/fifty-to-one/housekeeping.mjs)
// with the ops service token, in a loop while it answers more: true. Takes no input. It:
//   · from 00:00 London on 5 January 2027, turns test mode off and clears every test entry (F10);
//   · runs the bucket check AS THE FUNCTIONS' OWN ACCOUNT (testIamPermissions, read-only), and
//     records the permissions granted for the admin page;
//   · FTO-3.4: the backstop (_house.js, returnStrandedPlaces): gives back any place no entry holds.
// The 8 May deletion and the staging sweep are the script's, through the guard. Counts and
// permission names only: never an account's address, a uid or a file name.
//   → 200 { testMode: 'open'|'closed', cleared: { entries, files }, granted: [..], missing: [..], more,
//           backstop: { state, stranded, voided, placesReturned, claimsReleased, latchCleared } }

import { authoriseOps } from '../ops/_opsAuth.js';
import { json, serviceToken } from './_fto.js';
import { closeTestMode, checkBucket, returnStrandedPlaces } from './_house.js';

export async function handleTick({ request, env }, { now = Date.now(), authorise = authoriseOps } = {}) {
  const who = await authorise(request, env);
  if (!who?.ok) return json({ error: 'Not authorised.' }, who?.status || 403);
  try {
    const token = await serviceToken(env);
    const closed = await closeTestMode(env, token, now);
    const bucket = await checkBucket(env, token, now);
    let backstop;
    try { backstop = await returnStrandedPlaces(env, token, now); } catch (e) { backstop = { state: 'failed' }; console.error(`[fifty-to-one/tick] backstop failed (${e?.name || 'Error'})`); }
    return json({
      testMode: closed.closed ? 'closed' : 'open',
      cleared: { entries: closed.entries, files: closed.files },
      granted: bucket.granted, missing: bucket.missing, checkFailed: Boolean(bucket.error),
      more: closed.more === true,
      backstop,
    });
  } catch (e) {
    console.error(`[fifty-to-one/tick] failed (${e?.name || 'Error'}: ${String(e?.message || '').slice(0, 60)})`);
    return json({ error: 'The tick failed.' }, 500);
  }
}

export async function onRequest(context) {
  if (context.request.method === 'POST') return handleTick(context);
  return json({ error: 'Use POST.' }, 405);
}
