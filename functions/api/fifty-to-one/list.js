// FTO-2.4b — POST /api/fifty-to-one/list: the entries, for founders (without names) and for the
// names keeper (with names). Rulings and roles: ./_team.js. Contract: docs/FIFTY-TO-ONE.md.
//
//   → 200 { role, cap, standing, latched, withdrawOpen, entries: [row], tests: [row] }     no-store
//   FTO-2.6: `withdrawOpen` is true until the winner is announced (8 April 2027): the Withdraw action.
//   row: { entryNo, title, wordCount, receivedAt, country, mail, eligibility, state, test,
//          names?: { fullName, penName, email } }        `names` only ever for the keeper
//
// A founder's answer carries no name, no pen name, no email and no file name: the identities node
// is not even read for one. The keeper's every call is logged (action 'view_names', by uid).
// Founders' TEST entries come back apart, in `tests`, marked test: true, so a trial exercises the
// list too.

import { isId } from '../../../app/lib/ids.js';
import { FTO_PATHS } from '../../../app/lib/fiftyToOneEntry.js';
import { CAP } from '../../../app/lib/fiftyToOne.js';
import { json, readPath, serviceToken, tallyOf, controlOf } from './_fto.js';
import { whoIsAsking, logAccess } from './_team.js';
import { WINNER_ANNOUNCED_MS } from '../../../app/lib/fiftyToOneHousekeeping.js';
import { INELIGIBLE_MAIL_ROOT, TEST_INELIGIBLE_MAIL_ROOT, mailForRow } from './_ineligibleMail.js';
import { COPY_PATHS, copyStateOf, outOfRange } from '../../../app/lib/fiftyToOneJudging.js';

const rowsOf = (entries, mail, identities, test, ineligibleMail = {}, copies = {}, checks = {}) => Object.entries(entries || {})
  .filter(([no]) => (test ? isId('testEntryNo', no) : isId('entryNo', no)))
  .map(([no, e]) => {
    const rec = e && typeof e === 'object' ? e : {};
    const row = {
      entryNo: no,
      title: typeof rec.title === 'string' ? rec.title : null,
      wordCount: Number.isInteger(rec.wordCount) ? rec.wordCount : null,
      receivedAt: Number(rec.receivedAt) || null,
      country: typeof rec.country === 'string' ? rec.country : null,
      mail: mail?.[no]?.state || (rec.state === 'void' ? null : 'none'),
      eligibility: rec.eligibility && typeof rec.eligibility === 'object'
        ? { status: rec.eligibility.status || 'pending', reason: rec.eligibility.reason || null, note: rec.eligibility.note || null, at: rec.eligibility.at || null }
        : { status: 'pending', reason: null, note: null, at: null },
      state: rec.state === 'void' ? 'void' : rec.eligibility?.status === 'ineligible' ? 'ineligible' : 'standing',
      withdrawn: rec.state === 'void' && rec.why === 'withdrawn',   // FTO-2.6
      ineligibleMail: mailForRow(rec, ineligibleMail?.[no]),        // FTO-2.7: for the current decision only
      // FTO-3.1 (rulings 1, 4): the reading copy's state and its word count beside the writer's own,
      // each flagged when outside 40,000–100,000. Never a name: for founders and the keeper alike.
      copy: {
        state: copyStateOf(copies?.[no], checks?.[no]),
        code: copies?.[no]?.state === 'failed' ? copies[no].code || null : null,
        words: Number.isInteger(copies?.[no]?.words) ? copies[no].words : null,
        footnotes: Number(copies?.[no]?.footnotes) || 0,
      },
      wordFlags: { declared: outOfRange(rec.wordCount), copy: outOfRange(copies?.[no]?.words) },
      test,
    };
    if (identities && rec.state !== 'void') {
      const id = identities[no] || {};
      row.names = { fullName: id.fullName ?? null, penName: id.penName ?? null, email: id.email ?? null };
    }
    return row;
  })
  .sort((a, b) => a.entryNo.localeCompare(b.entryNo));

export async function handleList({ request, env }, { now = Date.now() } = {}) {
  let token, who;
  try {
    token = await serviceToken(env);
    who = await whoIsAsking(request, env, token);
  } catch {
    return json({ error: 'Couldn’t check who you are just now.' }, 503);
  }
  if (!who) return json({ error: 'Sign in again.' }, 401);
  if (!who.role) return json({ error: 'This list is for the competition team.' }, 403);
  const keeper = who.role === 'keeper';
  try {
    const reads = [
      readPath(env, token, 'fifty_to_one/entries'), readPath(env, token, FTO_PATHS.mailRoot),
      readPath(env, token, 'fifty_to_one/test/entries'), readPath(env, token, FTO_PATHS.testMailRoot),
      readPath(env, token, FTO_PATHS.tally), readPath(env, token, FTO_PATHS.control),
      readPath(env, token, INELIGIBLE_MAIL_ROOT), readPath(env, token, TEST_INELIGIBLE_MAIL_ROOT),
      readPath(env, token, COPY_PATHS.copiesRoot(false)), readPath(env, token, COPY_PATHS.copiesRoot(true)),
      readPath(env, token, COPY_PATHS.checksRoot(false)), readPath(env, token, COPY_PATHS.checksRoot(true)),
    ];
    if (keeper) reads.push(readPath(env, token, 'fifty_to_one_identities'), readPath(env, token, 'fifty_to_one/test/identities'));
    const [entries, mail, testEntries, testMail, tally, control, inMail, testInMail, copies, testCopies, checks, testChecks, ids, testIds] = await Promise.all(reads);
    if (keeper) await logAccess(env, token, { by: who.uid, action: 'view_names', at: now });
    return json({
      role: who.role,
      cap: CAP,
      standing: tallyOf(tally.value).standing,
      latched: controlOf(control.value).latched,
      withdrawOpen: now < WINNER_ANNOUNCED_MS,
      entries: rowsOf(entries.value, mail.value, keeper ? ids.value || {} : null, false, inMail.value || {}, copies.value || {}, checks.value || {}),
      tests: rowsOf(testEntries.value, testMail.value, keeper ? testIds.value || {} : null, true, testInMail.value || {}, testCopies.value || {}, testChecks.value || {}),
    });
  } catch (e) {
    console.error('[fifty-to-one/list] read failed:', String(e?.message || e).slice(0, 40));
    return json({ error: 'Couldn’t read the entries just now.' }, 502);
  }
}

export const onRequestPost = (context) => handleList(context);
