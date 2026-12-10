// FTO-2.4b — POST /api/fifty-to-one/download: a manuscript or synopsis.
//
// FTO-2.6 (rule 8.2: names come out before any judge sees an entry, and Ikenna judges): a REAL
// entry's files download for the NAMES KEEPER only. Founders keep downloads of TEST entries (so the
// trial still works) and lose them for real ones (403). The keeper may download both.
//
//   { entryNo, what: 'manuscript' | 'synopsis' }  →  200 { url, expiresAt }     no-store
//
// The verified-download pattern of the series EPUBs and the Book Store masters (signGetUrl), with
// the entries bucket's own rules: the object's current generation must match the one recorded on
// the entry when it arrived (a manuscript replaced underneath is refused, 409); the URL lives 60
// seconds; and it saves the file as "F2O-007-manuscript.docx" or "F2O-007-synopsis.txt", never
// under the writer's own file name. Every download is logged by uid.

import { isId } from '../../../app/lib/ids.js';
import { FTO_PATHS } from '../../../app/lib/fiftyToOneEntry.js';
import { json, readPath, serviceTokenWithStorage } from './_fto.js';
import { whoIsAsking, logAccess, signDownload, objectGeneration } from './_team.js';

export async function handleDownload({ request, env }, { now = Date.now() } = {}) {
  let token, who;
  try {
    token = await serviceTokenWithStorage(env);
    who = await whoIsAsking(request, env, token);
  } catch {
    return json({ error: 'Couldn’t check who you are just now.' }, 503);
  }
  if (!who) return json({ error: 'Sign in again.' }, 401);
  if (who.role !== 'founder' && who.role !== 'keeper') return json({ error: 'This is for the competition team.' }, 403);

  let body;
  try { body = await request.json(); } catch { return json({ error: 'Invalid request.' }, 400); }
  const no = body?.entryNo;
  const test = isId('testEntryNo', no);
  if (!test && !isId('entryNo', no)) return json({ error: 'Invalid entry number.' }, 400);
  if (!['manuscript', 'synopsis'].includes(body?.what)) return json({ error: 'Invalid request.' }, 400);
  if (!test && who.role !== 'keeper') return json({ error: 'Real entries download for the names keeper only: the names come out before a judge reads them.', code: 'keeper_only' }, 403);

  try {
    const rec = (await readPath(env, token, test ? FTO_PATHS.testEntry(no) : FTO_PATHS.entry(no))).value;
    const part = body.what === 'manuscript' ? rec?.file : rec?.synopsis;
    if (!rec || rec.state === 'void' || !part?.object) return json({ error: 'There is no such file.' }, 404);
    const generation = await objectGeneration(token, part.object);
    if (generation === null) return json({ error: 'That file is no longer stored.' }, 404);
    if (body.what === 'manuscript' && rec.file.generation && generation !== String(rec.file.generation)) {
      return json({ error: 'This manuscript isn’t the one that arrived with the entry, so it won’t be handed out.', code: 'changed' }, 409);
    }
    const ext = body.what === 'manuscript' ? (part.object.split('.').pop() || 'bin') : 'txt';
    const signed = await signDownload({
      objectPath: part.object,
      filename: `${no}-${body.what}.${ext}`,
      clientEmail: env.FIREBASE_CLIENT_EMAIL,
      privateKeyPem: env.FIREBASE_PRIVATE_KEY,
      now,
    });
    await logAccess(env, token, { by: who.uid, action: `download:${body.what}`, target: no, at: now });
    return json(signed);
  } catch (e) {
    console.error('[fifty-to-one/download] failed:', String(e?.message || e).slice(0, 40));
    return json({ error: 'Couldn’t fetch that just now.' }, 502);
  }
}

export const onRequestPost = (context) => handleDownload(context);
