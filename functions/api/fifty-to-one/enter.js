// FTO-2.3 — POST /api/fifty-to-one/enter: a Fifty to One entry (docs/FIFTY-TO-ONE.md).
//
//   Authorization: Bearer <Firebase ID token>
//   multipart/form-data:  entry = JSON of the fields   manuscript = the file
//
//   200 { entryNo, title, receivedAt, test, mailSent }
//   400 { code: 'fields', errors }  |  { code: 'manuscript', reason }  |  { code: 'bad_request' }
//   401 { code: 'signed_out' }       403 { code: 'email_unverified' }
//   409 { code: 'closed' | 'full' | 'already_entered' | 'busy' }
//   413 { code: 'manuscript', reason: 'too_large' }
//   502 / 503 { code: 'failed' | 'unavailable' }
//
// THE ORDER, AND WHY. Everything that can refuse an entry without writing anything runs first:
// the account (signed in, a verified email: F4), the window (entryState by THIS clock, with the
// switch, the tally and the latch read now; nothing the browser says counts), the fields and the
// manuscript (judged by its bytes, in memory). Then:
//   1. CLAIM the account: a create-only claim, so one account makes one entry even when it sends
//      twice at once. A claim left pending for 15 minutes by a request that died is taken over.
//   2. STAGE the file in the entries bucket (staging/{uid}/{nonce}), before any number exists.
//   3. RESERVE the number: an atomic increment of the standing count (below, THE CAP). 50 standing
//      is full (F1); the 50th entry sets the latch. Two entries arriving at 49 cannot both win.
//   4. PLACE the manuscript (a copy of the staged object) and its synopsis under the number.
//   5. ONE atomic PATCH: the anonymous entry, the identity kept apart, the account's claim, and
//      the latch when this was the 50th.
// Any failure after step 2 deletes the staged file at once (Ikenna, FTO-2.3); one after step 3 also
// VOIDS the number (never reused, F3) and gives the place back. The browser hears 'closed', 'full'
// or 'failed', and the copy promises the writer their file won't be kept.
//
// TEST MODE (F10). A founder whose test flag is on (fifty_to_one/test/founders/{uid}, written only
// by the admin Function) enters a TEST entry: T- numbers from their own tally, their own paths and
// claims, never the real tally or the cap, and open whatever the clock, the switch or RULES_VERSION
// say. Nothing a browser sends can make an entry a test entry.
//
// Logs carry outcome codes only: never a uid, a name, an address, a title or a file name.

import { lookupUser } from '../bookstore/_lib.js';
import { isFounder } from '../../../app/lib/founders.js';
import { isId } from '../../../app/lib/ids.js';
import { CAP, entryState } from '../../../app/lib/fiftyToOne.js';
import { FTO_PATHS, LIMITS, OBJECTS, RULES_VERSION, checkManuscript, validateEntryFields } from '../../../app/lib/fiftyToOneEntry.js';
import { claimAndSend } from './_mail.js';
import { testModeOpen } from '../../../app/lib/fiftyToOneHousekeeping.js';
import {
  json, readPath, putIfUnchanged, putIfAbsent, removePath, patchRoot, controlOf, tallyOf, incrementPath,
  serviceTokenWithStorage, putObject, copyObject, deleteObject,
} from './_fto.js';

export const STALE_CLAIM_MS = 15 * 60_000;
const FORM_OVERHEAD = 256 * 1024;      // the fields and the multipart framing around the file
const pad = (n) => String(n).padStart(3, '0');

async function takeClaim(env, token, path, now) {
  const pending = { state: 'pending', at: now };
  if (await putIfAbsent(env, token, path, pending)) return 'ok';
  const { value, etag } = await readPath(env, token, path, { etag: true });
  if (value?.state === 'entered') return 'entered';
  if (value && now - (Number(value.at) || 0) < STALE_CLAIM_MS) return 'busy';
  return (await putIfUnchanged(env, token, path, pending, etag)) ? 'ok' : 'busy';
}

// THE CAP, ATOMICALLY. `standing` is raised with the database's own atomic increment, which cannot
// lose a race the way a compare-and-swap retry can: every one of 60 writers arriving at once gets a
// distinct answer at the first try. Whoever takes standing past 50 puts it straight back and is
// told the last place went (F1); only an accepted entry then takes a number from `issued`. So the
// cap holds exactly, numbers are only ever given to entries that stand (or are voided), and nobody
// is turned away as "busy" while a place is free. Standing can pass 50 for the moment between the
// two increments of a refused entry; anything reading it in that moment sees "full", which is true.

/** The real tally: { entryNo, last } or { refused: 'full' }. */
async function reserveReal(env, token) {
  const standing = await incrementPath(env, token, `${FTO_PATHS.tally}/standing`, 1);
  if (!(standing <= CAP)) {
    await incrementPath(env, token, `${FTO_PATHS.tally}/standing`, -1).catch(() => {});
    return { refused: 'full' };
  }
  let issued;
  try {
    issued = await incrementPath(env, token, `${FTO_PATHS.tally}/issued`, 1);
  } catch (e) {
    await incrementPath(env, token, `${FTO_PATHS.tally}/standing`, -1).catch(() => {});
    throw e;
  }
  if (issued > 999) {
    await incrementPath(env, token, `${FTO_PATHS.tally}/standing`, -1).catch(() => {});
    return { refused: 'full' };
  }
  return { entryNo: `F2O-${pad(issued)}`, last: standing >= CAP };
}

/** A founder's test tally: T- numbers, no window, no cap. */
async function reserveTest(env, token) {
  const issued = await incrementPath(env, token, `${FTO_PATHS.testTally}/issued`, 1);
  if (issued > 999) return { refused: 'full' };
  return { entryNo: `T-${pad(issued)}`, last: false };
}

/** Give a voided entry's place back: standing - 1, atomically. Best effort. */
async function returnPlace(env, token) {
  try { await incrementPath(env, token, `${FTO_PATHS.tally}/standing`, -1); return true; } catch { return false; }
}

const fail = (status, code, extra = {}) => json({ code, ...extra }, status);

export async function handleEnter({ request, env }, { now = Date.now(), rulesVersion = RULES_VERSION, nonce = () => crypto.randomUUID() } = {}) {
  // ── who ──
  const auth = request.headers.get('authorization') ?? '';
  const idToken = auth.startsWith('Bearer ') ? auth.slice(7) : null;
  const me = idToken ? await lookupUser(idToken, env.NEXT_PUBLIC_FIREBASE_API_KEY).catch(() => null) : null;
  const uid = me?.localId;
  if (!uid || !isId('uid', uid)) return fail(401, 'signed_out');
  if (me.emailVerified !== true || typeof me.email !== 'string' || !me.email.includes('@')) return fail(403, 'email_unverified');

  const length = Number(request.headers.get('content-length'));
  if (Number.isFinite(length) && length > LIMITS.manuscriptBytes + FORM_OVERHEAD) return fail(413, 'manuscript', { reason: 'too_large' });

  // ── the window, or test mode ──
  let token, testMode = false;
  try {
    token = await serviceTokenWithStorage(env);
    // F10 / FTO-2.5: test mode ends at 00:00 London on 5 January 2027, whatever a flag still says.
    if (isFounder(uid) && testModeOpen(now)) testMode = (await readPath(env, token, FTO_PATHS.testFounder(uid))).value === true;
    if (!testMode) {
      if (!rulesVersion) return fail(409, 'closed');
      const [t, c] = await Promise.all([readPath(env, token, FTO_PATHS.tally), readPath(env, token, FTO_PATHS.control)]);
      const tally = tallyOf(t.value);
      const control = controlOf(c.value);
      const s = entryState({ now, count: tally.standing, control: control.mode, latched: control.latched, rulesPublished: true });
      if (s !== 'open') return fail(409, s === 'full' ? 'full' : 'closed');
    }
  } catch (e) {
    console.error('[fifty-to-one/enter] unavailable:', String(e?.message || e).slice(0, 40));
    return fail(503, 'unavailable');
  }

  // ── the form, checked in memory ──
  let entry, file;
  try {
    const form = await request.formData();
    entry = JSON.parse(String(form.get('entry') || 'null'));
    file = form.get('manuscript');
  } catch {
    return fail(400, 'bad_request');
  }
  const fields = validateEntryFields(entry, { rulesVersion: rulesVersion || (testMode ? 'unpublished' : null) });
  const hasFile = file && typeof file === 'object' && typeof file.arrayBuffer === 'function';
  if (!fields.ok || !hasFile) {
    return fail(400, 'fields', { errors: { ...(fields.ok ? {} : fields.errors), ...(hasFile ? {} : { manuscript: 'required' }) } });
  }
  if (file.size > LIMITS.manuscriptBytes) return fail(400, 'manuscript', { reason: 'too_large' });
  const bytes = new Uint8Array(await file.arrayBuffer());
  const checked = await checkManuscript(bytes, typeof file.type === 'string' ? file.type : '');
  if (!checked.ok) return fail(400, 'manuscript', { reason: checked.reason });

  // ── 1. claim the account ──
  const claimPath = testMode ? FTO_PATHS.testClaim(uid) : FTO_PATHS.claim(uid);
  let claim;
  try { claim = await takeClaim(env, token, claimPath, now); } catch { return fail(503, 'unavailable'); }
  if (claim === 'entered') return fail(409, 'already_entered');
  if (claim === 'busy') return fail(409, 'busy');
  const release = () => removePath(env, token, claimPath).catch(() => {});

  // ── 2. stage the file ──
  const staging = OBJECTS.staging(uid, nonce());
  try {
    await putObject(token, staging, bytes, checked.contentType);
  } catch (e) {
    console.error('[fifty-to-one/enter] staging failed:', String(e?.message || e).slice(0, 40));
    await deleteObject(token, staging);
    await release();
    return fail(502, 'failed');
  }

  // ── 3. reserve the number ──
  let reserved;
  try { reserved = testMode ? await reserveTest(env, token) : await reserveReal(env, token); } catch { reserved = { busy: true }; }
  if (!reserved.entryNo) {
    await deleteObject(token, staging);
    await release();
    if (reserved.refused) return fail(409, reserved.refused);
    return fail(503, 'busy');
  }
  const { entryNo } = reserved;

  // ── 4 and 5. place the writing, then record it all at once ──
  const v = fields.value;
  const manuscriptObject = testMode ? OBJECTS.testManuscript(entryNo, checked.ext) : OBJECTS.manuscript(entryNo, checked.ext);
  const synopsisObject = testMode ? OBJECTS.testSynopsis(entryNo) : OBJECTS.synopsis(entryNo);
  const fileName = typeof file.name === 'string' ? file.name.slice(0, 200) : null;
  try {
    const placed = await copyObject(token, staging, manuscriptObject);
    await putObject(token, synopsisObject, new TextEncoder().encode(v.synopsis), 'text/plain; charset=utf-8');
    const record = {
      title: v.title,
      wordCount: v.wordCount,
      receivedAt: now,
      country: v.country,
      file: { object: manuscriptObject, generation: String(placed.generation ?? ''), md5: placed.md5Hash ?? null, size: bytes.length, type: checked.contentType },
      synopsis: { object: synopsisObject, words: v.synopsisWords },
      rulesVersion: v.rulesVersion,
      consents: v.consents,
      eligibility: { status: 'pending' },
      state: 'standing',
    };
    const identity = { uid, fullName: v.fullName, penName: v.penName, email: me.email, fileName };
    const updates = testMode
      ? { [FTO_PATHS.testEntry(entryNo)]: record, [FTO_PATHS.testIdentity(entryNo)]: identity, [claimPath]: { state: 'entered', at: now, entryNo } }
      : { [FTO_PATHS.entry(entryNo)]: record, [FTO_PATHS.identity(entryNo)]: identity, [claimPath]: { state: 'entered', at: now, entryNo } };
    if (reserved.last) updates[`${FTO_PATHS.control}/latched`] = true;
    await patchRoot(env, token, updates);
  } catch (e) {
    console.error('[fifty-to-one/enter] placing failed; number voided:', String(e?.message || e).slice(0, 40));
    await Promise.all([deleteObject(token, staging), deleteObject(token, manuscriptObject), deleteObject(token, synopsisObject)]);
    try {
      await patchRoot(env, token, { [testMode ? FTO_PATHS.testEntry(entryNo) : FTO_PATHS.entry(entryNo)]: { state: 'void', at: now } });
    } catch { /* the gap in the numbers is the record */ }
    if (!testMode) await returnPlace(env, token);
    await release();
    return fail(502, 'failed');
  }
  await deleteObject(token, staging);

  // ── 6. the confirmation (FTO-2.4a): sent once, never failing the entry; a failed send is
  // retried by the mail tick (_mail.js). The screen says it was emailed only when it was. ──
  const mail = await claimAndSend(env, token, {
    to: me.email,
    entry: { entryNo, title: v.title, receivedAt: now, fileName, size: bytes.length, test: testMode },
    now,
  }).catch(() => ({ sent: false }));
  return json({ entryNo, title: v.title, receivedAt: now, test: testMode, mailSent: mail.sent === true });
}

export const onRequestPost = (context) => handleEnter(context);
