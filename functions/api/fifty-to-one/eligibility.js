// FTO-2.4b — POST /api/fifty-to-one/eligibility: mark an entry pending, eligible or ineligible.
//
//   { entryNo, status: 'pending'|'eligible'|'ineligible', reason?, note? }     founders and the names keeper
//
// Ineligible needs one of the 12 approved reasons (INELIGIBLE_REASONS), and "other" needs a note.
// THE PLACE (F2): marking a standing entry ineligible gives its place back (standing - 1, atomically);
// undoing that takes a place again (standing + 1), refused if 50 already stand. The latch is not
// touched: reopening entries after the 50th stays by hand (/admin/fifty-to-one). A test entry's
// eligibility never touches the real tally. The change is compare-and-swap on the entry's own
// eligibility, so two people saving at once can't free one place twice. Logged by uid.

import { isId } from '../../../app/lib/ids.js';
import { FTO_PATHS, checkEligibility } from '../../../app/lib/fiftyToOneEntry.js';
import { CAP } from '../../../app/lib/fiftyToOne.js';
import { json, readPath, putIfUnchanged, incrementPath, patchRoot, serviceToken } from './_fto.js';
import { whoIsAsking, logAccess } from './_team.js';

export async function handleEligibility({ request, env }, { now = Date.now() } = {}) {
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
  const checked = checkEligibility(body);
  if (!checked.ok) {
    const words = { status: 'Choose pending, eligible or ineligible.', reason: 'Choose a reason.', note: 'The note is too long.', note_required: '“Other” needs a note.' };
    return json({ error: words[checked.error], code: checked.error }, 400);
  }

  const path = `${test ? FTO_PATHS.testEntry(no) : FTO_PATHS.entry(no)}/eligibility`;
  try {
    const rec = (await readPath(env, token, test ? FTO_PATHS.testEntry(no) : FTO_PATHS.entry(no))).value;
    if (!rec || rec.state === 'void' || !rec.title) return json({ error: 'There is no such entry.' }, 404);
    const { value: before, etag } = await readPath(env, token, path, { etag: true });
    const was = before?.status === 'ineligible' ? 'ineligible' : 'standing';
    const will = checked.value.status === 'ineligible' ? 'ineligible' : 'standing';

    // Taking a place back is checked BEFORE the change, so a refusal changes nothing.
    if (!test && was === 'ineligible' && will === 'standing') {
      const standing = await incrementPath(env, token, `${FTO_PATHS.tally}/standing`, 1);
      if (standing > CAP) {
        await incrementPath(env, token, `${FTO_PATHS.tally}/standing`, -1);
        return json({ error: 'Fifty entries already stand, so this one can’t take a place back.', code: 'full' }, 409);
      }
    }
    const next = { ...checked.value, by: who.uid, at: now };
    if (!(await putIfUnchanged(env, token, path, next, etag))) {
      if (!test && was === 'ineligible' && will === 'standing') await incrementPath(env, token, `${FTO_PATHS.tally}/standing`, -1);
      return json({ error: 'Someone changed this entry while you were looking. Read the list again.', code: 'raced' }, 409);
    }
    await patchRoot(env, token, { [`${test ? FTO_PATHS.testEntry(no) : FTO_PATHS.entry(no)}/state`]: will });
    if (!test && was === 'standing' && will === 'ineligible') await incrementPath(env, token, `${FTO_PATHS.tally}/standing`, -1);
    await logAccess(env, token, { by: who.uid, action: `eligibility:${checked.value.status}`, target: no, at: now });
    return json({ entryNo: no, eligibility: next, state: will });
  } catch (e) {
    console.error('[fifty-to-one/eligibility] failed:', String(e?.message || e).slice(0, 40));
    return json({ error: 'Couldn’t save that just now.' }, 502);
  }
}

export const onRequestPost = (context) => handleEligibility(context);
