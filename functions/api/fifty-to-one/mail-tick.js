// FTO-2.4a — POST /api/fifty-to-one/mail-tick: retry the Fifty to One confirmations that failed.
//
// Called every 15 minutes by .github/workflows/proofs-mail.yml (the "writer emails" job, which runs
// on the clock already) with the ops service token, in a loop while it answers more: true; or by a
// founder by hand. Takes no input: what is due is read from the ledger, so a caller can't steer who
// is emailed. Answers counts only. How the retries stay exactly-once: _mail.js.
//   → 200 { due, retried, sent, failed, gaveUp, raced, more, ineligible: { due, retried, sent, failed, gaveUp, superseded, raced, more } }
// FTO-2.7: the ineligibility emails ride the same tick (_ineligibleMail.js). `more` is either's.
// FTO-3.5: so do the judges' emails (_judgeMail.js), for the real round and the test round: what the
// clock made due (the 09:00 reminders) and anything that didn't go.
//   judges: { planned, due, sent, failed, gaveUp, void, raced, more }   (the two rounds added together)

import { authoriseOps } from '../ops/_opsAuth.js';
import { json, serviceToken } from './_fto.js';
import { runRetries } from './_mail.js';
import { runIneligibleRetries } from './_ineligibleMail.js';
import { runJudgeMail } from './_judgeMail.js';

const addCounts = (a, b) => Object.fromEntries(Object.keys(a).map((k) => [k, typeof a[k] === 'boolean' ? a[k] || b[k] : a[k] + b[k]]));

export async function handleMailTick({ request, env }, { now = Date.now(), authorise = authoriseOps } = {}) {
  const who = await authorise(request, env);
  if (!who?.ok) return json({ error: 'Not authorised.' }, who?.status || 403);
  try {
    const token = await serviceToken(env);
    const confirmations = await runRetries(env, token, { now });
    const ineligible = await runIneligibleRetries(env, token, { now });
    let judges;
    try {
      judges = addCounts(await runJudgeMail(env, token, { now, test: false }), await runJudgeMail(env, token, { now, test: true }));
    } catch (e) {
      console.error(`[fifty-to-one/mail-tick] judges failed (${e?.name || 'Error'})`);
      judges = { failedRun: true, more: false };
    }
    return json({ ...confirmations, ineligible, judges, more: confirmations.more || ineligible.more || judges.more === true });
  } catch (e) {
    console.error(`[fifty-to-one/mail-tick] failed (${e?.name || 'Error'}: ${String(e?.message || '').slice(0, 60)})`);
    return json({ error: 'The tick failed.' }, 500);
  }
}

export async function onRequest(context) {
  if (context.request.method === 'POST') return handleMailTick(context);
  return json({ error: 'Use POST.' }, 405);
}
