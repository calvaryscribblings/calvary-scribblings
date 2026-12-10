// FTO-3.1 — POST /api/fifty-to-one/names-check: the names keeper's names check (part 5 of the judging
// room mock, approved 10 Dec 2026). THE NAMES KEEPER ONLY: founders get 403 (they see each copy's
// state on the list, never a name). Every view of names or of a copy is logged.
//
//   { action: 'overview' }                     every entry's copy: state, hits and how many are settled,
//                                              with the writer's names (logged: view_names_check)
//   { action: 'hits', entryNo }                the hits file the job wrote, STREAMED as it is (logged)
//   { action: 'copy', entryNo }                the reading copy, STREAMED (logged: read_copy)
//   { action: 'state', entryNo }               her decisions, passages and whether it's cleared (no text)
//   { action: 'decide', entryNo, key, decision: 'out'|'keep'|null }    null is Undo
//   { action: 'passage', entryNo, para, on }   take a whole paragraph out (ruling 3), or put it back
//   { action: 'clear', entryNo }               once every hit is settled; the job then writes the judges' copy
//   { action: 'reopen', entryNo }              clears it no longer: the judges' copy is deleted at once
//
// THE CPU BUDGET (item 0): nothing here parses a copy. The copy and its hits are made by the scheduled
// job under Node; this Function reads small records and streams those files through untouched.
// Decisions are refused on a cleared copy (reopen it first), and every change moves `version` on, so
// the job writes a judges' copy for exactly the decisions it was cleared with. Logs: codes only.

import { isId } from '../../../app/lib/ids.js';
import { FTO_PATHS, ENTRIES_BUCKET } from '../../../app/lib/fiftyToOneEntry.js';
import { COPY_PATHS, HIT_KEY, PARA_KEY, copyStateOf, settledCount } from '../../../app/lib/fiftyToOneJudging.js';
import { json, readPath, patchRoot, incrementPath, deleteObject, serviceTokenWithStorage } from './_fto.js';
import { whoIsAsking, logAccess } from './_team.js';

const GCS = 'https://storage.googleapis.com';

async function stream(token, object) {
  const res = await fetch(`${GCS}/storage/v1/b/${encodeURIComponent(ENTRIES_BUCKET)}/o/${encodeURIComponent(object)}?alt=media`, {
    headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) return null;
  return new Response(res.body, { status: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
}

export async function handleNamesCheck({ request, env }, { now = Date.now() } = {}) {
  let token, who;
  try {
    token = await serviceTokenWithStorage(env);
    who = await whoIsAsking(request, env, token);
  } catch {
    return json({ error: 'Couldn’t check who you are just now.' }, 503);
  }
  if (!who) return json({ error: 'Sign in again.' }, 401);
  if (who.role !== 'keeper') return json({ error: 'The names check is for the names keeper only.' }, 403);

  let body;
  try { body = await request.json(); } catch { return json({ error: 'Invalid request.' }, 400); }
  const action = body?.action;
  if (!['overview', 'hits', 'copy', 'state', 'decide', 'passage', 'clear', 'reopen'].includes(action)) return json({ error: 'Invalid action.' }, 400);

  try {
    if (action === 'overview') {
      const read = async (p) => (await readPath(env, token, p)).value || {};
      const rows = [];
      for (const test of [false, true]) {
        const [entries, ids, copies, checks] = await Promise.all([
          read(test ? 'fifty_to_one/test/entries' : 'fifty_to_one/entries'), read(test ? 'fifty_to_one/test/identities' : 'fifty_to_one_identities'),
          read(COPY_PATHS.copiesRoot(test)), read(COPY_PATHS.checksRoot(test)),
        ]);
        for (const [no, e] of Object.entries(entries)) {
          if (!(test ? isId('testEntryNo', no) : isId('entryNo', no)) || !e || e.state === 'void') continue;
          const copy = copies[no], check = checks[no] || {};
          const { hits, settled } = settledCount(copy?.hitKeys, check.decisions);
          rows.push({
            entryNo: no, test, title: typeof e.title === 'string' ? e.title : null,
            names: { fullName: ids[no]?.fullName ?? null, penName: ids[no]?.penName ?? null },
            state: copyStateOf(copy, check), code: copy?.state === 'failed' ? copy.code || null : null,
            hits, settled, passages: Object.keys(check.passages || {}).length, words: copy?.words ?? null,
            ineligible: e.state === 'ineligible' || e.eligibility?.status === 'ineligible',
          });
        }
      }
      rows.sort((a, b) => Number(a.test) - Number(b.test) || a.entryNo.localeCompare(b.entryNo));
      await logAccess(env, token, { by: who.uid, action: 'view_names_check', at: now });
      const real = rows.filter((r) => !r.test && r.state !== 'failed' && !r.ineligible);
      return json({ rows, cleared: real.filter((r) => r.state === 'cleared').length, total: real.length });
    }

    const no = body.entryNo;
    const test = isId('testEntryNo', no);
    if (!test && !isId('entryNo', no)) return json({ error: 'Invalid entry number.' }, 400);
    const entry = (await readPath(env, token, test ? FTO_PATHS.testEntry(no) : FTO_PATHS.entry(no))).value;
    if (!entry || entry.state === 'void') return json({ error: 'There is no such entry.' }, 404);
    const copy = (await readPath(env, token, COPY_PATHS.copy(no, test))).value;
    if (!copy || copy.state !== 'made') return json({ error: 'This entry’s reading copy isn’t made yet.', code: 'no_copy' }, 409);
    const checkPath = COPY_PATHS.check(no, test);
    const check = (await readPath(env, token, checkPath)).value || {};

    if (action === 'hits' || action === 'copy') {
      const r = await stream(token, action === 'hits' ? copy.hitsObject : copy.object);
      if (!r) return json({ error: 'Couldn’t fetch it just now.' }, 502);
      await logAccess(env, token, { by: who.uid, action: action === 'hits' ? 'view_names_check' : 'read_copy', target: no, at: now });
      return r;
    }

    const cleared = !!check.cleared?.at;
    const answer = (c) => { const { hits, settled } = settledCount(copy.hitKeys, c.decisions); return json({ entryNo: no, decisions: c.decisions || {}, passages: c.passages || {}, cleared: c.cleared || null, version: c.version || 0, hits, settled }); };
    if (action === 'state') return answer(check);
    const done = async (logAction) => {
      await incrementPath(env, token, `${checkPath}/version`, 1);
      await logAccess(env, token, { by: who.uid, action: logAction, target: no, at: now });
      return answer((await readPath(env, token, checkPath)).value || {});
    };

    if (action === 'decide') {
      if (!HIT_KEY.test(body.key || '') || !copy.hitKeys?.[body.key]) return json({ error: 'There is no such hit.' }, 400);
      if (![null, 'out', 'keep'].includes(body.decision ?? null)) return json({ error: 'Invalid decision.' }, 400);
      if (cleared) return json({ error: 'This copy is cleared. Reopen it to change it.', code: 'cleared' }, 409);
      await patchRoot(env, token, { [`${checkPath}/decisions/${body.key}`]: body.decision ?? null });
      return done(body.decision ? `names_check:${body.decision}` : 'names_check:undo');
    }
    if (action === 'passage') {
      const para = String(body.para ?? '');
      if (!PARA_KEY.test(para) || typeof body.on !== 'boolean') return json({ error: 'Invalid request.' }, 400);
      if (cleared) return json({ error: 'This copy is cleared. Reopen it to change it.', code: 'cleared' }, 409);
      await patchRoot(env, token, { [`${checkPath}/passages/${para}`]: body.on ? true : null });
      return done(body.on ? 'names_check:passage' : 'names_check:passage_back');
    }
    if (action === 'clear') {
      if (cleared) return json({ error: 'This copy is already cleared.', code: 'cleared' }, 409);
      const { hits, settled } = settledCount(copy.hitKeys, check.decisions);
      if (settled < hits) return json({ error: `${hits - settled} left to check.`, code: 'unsettled' }, 409);
      await patchRoot(env, token, { [`${checkPath}/cleared`]: { at: now, by: who.uid } });
      return done('names_check:clear');
    }
    // reopen: the judges' copy goes at once, so no judge can be given a copy that isn't cleared
    if (!cleared) return json({ error: 'This copy isn’t cleared.', code: 'not_cleared' }, 409);
    await patchRoot(env, token, { [`${checkPath}/cleared`]: null, [`${COPY_PATHS.copy(no, test)}/judges`]: null });
    if (copy.judges?.object) await deleteObject(token, copy.judges.object);
    return done('names_check:reopen');
  } catch (e) {
    console.error('[fifty-to-one/names-check] failed:', String(e?.message || e).slice(0, 40));
    return json({ error: 'Couldn’t do that just now.' }, 502);
  }
}

export const onRequestPost = (context) => handleNamesCheck(context);
