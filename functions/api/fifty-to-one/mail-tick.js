// FTO-2.4a — POST /api/fifty-to-one/mail-tick: retry the Fifty to One confirmations that failed.
//
// Called every 15 minutes by .github/workflows/proofs-mail.yml (the "writer emails" job, which runs
// on the clock already) with the ops service token, in a loop while it answers more: true; or by a
// founder by hand. Takes no input: what is due is read from the ledger, so a caller can't steer who
// is emailed. Answers counts only. How the retries stay exactly-once: _mail.js.
//   → 200 { due, retried, sent, failed, gaveUp, raced, more }

import { authoriseOps } from '../ops/_opsAuth.js';
import { json, serviceToken } from './_fto.js';
import { runRetries } from './_mail.js';

export async function handleMailTick({ request, env }, { now = Date.now(), authorise = authoriseOps } = {}) {
  const who = await authorise(request, env);
  if (!who?.ok) return json({ error: 'Not authorised.' }, who?.status || 403);
  try {
    return json(await runRetries(env, await serviceToken(env), { now }));
  } catch (e) {
    console.error(`[fifty-to-one/mail-tick] failed (${e?.name || 'Error'}: ${String(e?.message || '').slice(0, 60)})`);
    return json({ error: 'The tick failed.' }, 500);
  }
}

export async function onRequest(context) {
  if (context.request.method === 'POST') return handleMailTick(context);
  return json({ error: 'Use POST.' }, 405);
}
