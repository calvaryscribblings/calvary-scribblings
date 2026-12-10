// FTO-2.7 — POST /api/fifty-to-one/ineligible-mail: "Email the writer" on an entry ruled ineligible
// (rule 7.1: "If yours is ruled ineligible, we’ll email you with the reason"). Founders and the
// names keeper. Parts 4 and 5 of the mock of 10 December 2026.
//
//   { entryNo, rule? }   rule: for "Other" only, the clause it breaks ("4.1"), from the rules page
//   → 200 { entryNo, state: 'sent'|'failed', sentAt }     'failed' is retried by the mail tick
//     409 { code: 'not_ineligible' }   the entry isn't ineligible (now)
//     409 { code: 'already', state }   this decision has had its email (or is being sent)
//     400 { code: 'rule' }             "Other" without a clause number that exists
//
// Once per eligibility decision: _ineligibleMail.js. The writer's address is read on the server at
// send time and never returned or logged. Logged in the access log as 'ineligible_mail', by uid.

import { isId } from '../../../app/lib/ids.js';
import { FTO_PATHS } from '../../../app/lib/fiftyToOneEntry.js';
import { isClause } from '../../../app/lib/fiftyToOneRules.js';
import { json, readPath, serviceToken } from './_fto.js';
import { whoIsAsking, logAccess } from './_team.js';
import { claimAndSendIneligible, decisionOf } from './_ineligibleMail.js';

export async function handleIneligibleMail({ request, env }, { now = Date.now() } = {}) {
  let token, who;
  try {
    token = await serviceToken(env);
    who = await whoIsAsking(request, env, token);
  } catch {
    return json({ error: 'Couldn’t check who you are just now.' }, 503);
  }
  if (!who) return json({ error: 'Sign in again.' }, 401);
  if (!who.role) return json({ error: 'This is for the competition team.' }, 403);

  let body;
  try { body = await request.json(); } catch { return json({ error: 'Invalid request.' }, 400); }
  const no = body?.entryNo;
  const test = isId('testEntryNo', no);
  if (!test && !isId('entryNo', no)) return json({ error: 'Invalid entry number.' }, 400);

  try {
    const entry = (await readPath(env, token, test ? FTO_PATHS.testEntry(no) : FTO_PATHS.entry(no))).value;
    if (!entry || entry.state === 'void' || !entry.title) return json({ error: 'There is no such entry.' }, 404);
    const d = decisionOf(entry);
    if (!d) return json({ error: 'This entry isn’t ruled ineligible, so there’s nothing to send.', code: 'not_ineligible' }, 409);
    if (d.reason === 'other' && !isClause(body?.rule)) return json({ error: 'Choose the rule it breaks, by its number on the rules page (4.1, say).', code: 'rule' }, 400);
    const r = await claimAndSendIneligible(env, token, { no, test, rule: d.reason === 'other' ? body.rule : null, now });
    if (!r.ok) {
      if (r.code === 'already') return json({ error: r.state === 'sent' ? 'The writer has already had this email.' : 'This email is already on its way.', code: 'already', state: r.state, sentAt: r.sentAt }, 409);
      if (r.code === 'not_ineligible') return json({ error: 'This entry isn’t ruled ineligible, so there’s nothing to send.', code: 'not_ineligible' }, 409);
      return json({ error: 'There is no such entry.' }, 404);
    }
    await logAccess(env, token, { by: who.uid, action: 'ineligible_mail', target: no, at: now });
    return json({ entryNo: no, state: r.state, sentAt: r.sentAt });
  } catch (e) {
    console.error('[fifty-to-one/ineligible-mail] failed:', String(e?.message || e).slice(0, 40));
    return json({ error: 'Couldn’t send it just now.' }, 502);
  }
}

export const onRequestPost = (context) => handleIneligibleMail(context);
