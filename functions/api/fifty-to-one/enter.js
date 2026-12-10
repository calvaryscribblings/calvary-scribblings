// FTO-2.3 — POST /api/fifty-to-one/enter: a Fifty to One entry (docs/FIFTY-TO-ONE.md).
//
//   Authorization: Bearer <Firebase ID token>
//   Content-Type: application/vnd.calvary.fifty-to-one-entry (FTO-3.4: a line of JSON, then the file;
//   encodeEntryBody / decodeEntryBody in app/lib/fiftyToOneEntry.js)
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
// FTO-3.4, ONE COPY. The body is read once, into a buffer of the length it declares; the manuscript
// is checked as a view of that buffer and streamed to staging from it, and the buffer is let go as
// soon as the file is staged.
//
// FTO-3.4, TO THE END. Once the manuscript has arrived and passed the check, steps 1–6 run to their
// end, connected or not: the work is handed to waitUntil before its first step, and every step has a
// deadline inside the 30 seconds Cloudflare gives such work (ENTRY_TIMES), its undoing included. The entry is either recorded, place kept and confirmation
// sent, or undone: number voided, place given back, claim released, files deleted. Should an undo
// itself fail, the housekeeping tick's backstop (_house.js, returnStrandedPlaces) gives back any
// place no entry holds.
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
import {
  FTO_PATHS, LIMITS, OBJECTS, RULES_VERSION, ENTRY_BODY_TYPE, ENTRY_HEAD_MAX, checkManuscript, validateEntryFields, decodeEntryBody,
} from '../../../app/lib/fiftyToOneEntry.js';
import { claimAndSend } from './_mail.js';
import { testModeOpen } from '../../../app/lib/fiftyToOneHousekeeping.js';
import {
  json, readPath, putIfUnchanged, putIfAbsent, removePath, patchRoot, controlOf, tallyOf, incrementPath,
  serviceTokenWithStorage, putObject, copyObject, deleteObject,
} from './_fto.js';

export const STALE_CLAIM_MS = 15 * 60_000;
const FORM_OVERHEAD = ENTRY_HEAD_MAX;   // the line of fields before the file

/**
 * FTO-3.4: how long each part of an entry may take, from the moment its manuscript has passed the
 * check (ms). Cloudflare keeps waitUntil work running for 30 seconds after the writer's connection
 * goes; everything, the undoing included, ends inside that.
 */
export const ENTRY_TIMES = Object.freeze({ stageBy: 12_000, reserveBy: 14_000, placeBy: 21_000, undoBy: 26_000, mailBy: 28_000 });
const pad = (n) => String(n).padStart(3, '0');

async function takeClaim(env, token, path, now, within) {
  const pending = { state: 'pending', at: now };
  if (await putIfAbsent(env, token, path, pending, { within })) return 'ok';
  const { value, etag } = await readPath(env, token, path, { etag: true, within });
  if (value?.state === 'entered') return 'entered';
  if (value && now - (Number(value.at) || 0) < STALE_CLAIM_MS) return 'busy';
  return (await putIfUnchanged(env, token, path, pending, etag, { within })) ? 'ok' : 'busy';
}

// THE CAP, ATOMICALLY. `standing` is raised with the database's own atomic increment, which cannot
// lose a race the way a compare-and-swap retry can: every one of 60 writers arriving at once gets a
// distinct answer at the first try. Whoever takes standing past 50 puts it straight back and is
// told the last place went (F1); only an accepted entry then takes a number from `issued`. So the
// cap holds exactly, numbers are only ever given to entries that stand (or are voided), and nobody
// is turned away as "busy" while a place is free. Standing can pass 50 for the moment between the
// two increments of a refused entry; anything reading it in that moment sees "full", which is true.

/** The real tally: { entryNo, last } or { refused: 'full' }. */
async function reserveReal(env, token, within) {
  const standing = await incrementPath(env, token, `${FTO_PATHS.tally}/standing`, 1, { within });
  if (!(standing <= CAP)) {
    await incrementPath(env, token, `${FTO_PATHS.tally}/standing`, -1, { within }).catch(() => {});
    return { refused: 'full' };
  }
  let issued;
  try {
    issued = await incrementPath(env, token, `${FTO_PATHS.tally}/issued`, 1, { within });
  } catch (e) {
    await incrementPath(env, token, `${FTO_PATHS.tally}/standing`, -1, { within }).catch(() => {});
    throw e;
  }
  if (issued > 999) {
    await incrementPath(env, token, `${FTO_PATHS.tally}/standing`, -1, { within }).catch(() => {});
    return { refused: 'full' };
  }
  return { entryNo: `F2O-${pad(issued)}`, last: standing >= CAP };
}

/** A founder's test tally: T- numbers, no window, no cap. */
async function reserveTest(env, token, within) {
  const issued = await incrementPath(env, token, `${FTO_PATHS.testTally}/issued`, 1, { within });
  if (issued > 999) return { refused: 'full' };
  return { entryNo: `T-${pad(issued)}`, last: false };
}

/** Give a voided entry's place back: standing - 1, atomically. Best effort: the tick's backstop catches a miss. */
async function returnPlace(env, token, within) {
  try { await incrementPath(env, token, `${FTO_PATHS.tally}/standing`, -1, { within }); return true; } catch { return false; }
}

/**
 * FTO-3.4: the body, read once, into a buffer of the length it declares. Where the runtime allows it
 * (a BYOB reader), the bytes are read straight into that buffer, with no chunk copied on the way;
 * otherwise chunk by chunk. A body that declares no length grows its buffer, up to `max`.
 * → Uint8Array, or throws { tooLarge } / an error.
 */
async function readBody(request, max) {
  const declared = Number(request.headers.get('content-length'));
  const known = request.headers.has('content-length') && Number.isInteger(declared) && declared >= 0;
  if (known && declared > max) throw Object.assign(new Error('too_large'), { tooLarge: true });
  if (!request.body) return new Uint8Array(0);
  const tooLarge = () => Object.assign(new Error('too_large'), { tooLarge: true });
  let byob = null;
  if (known) { try { byob = request.body.getReader({ mode: 'byob' }); } catch { byob = null; } }
  if (byob) {
    let buffer = new ArrayBuffer(declared);
    let n = 0;
    while (n < declared) {
      const { value, done } = await byob.read(new Uint8Array(buffer, n, declared - n));
      if (done) { buffer = value ? value.buffer : buffer; break; }
      buffer = value.buffer;
      n += value.byteLength;
    }
    if (n === declared) {                                          // nothing may follow what it declared
      const { value, done } = await byob.read(new Uint8Array(new ArrayBuffer(1)));
      if (!done || value?.byteLength) { await byob.cancel().catch(() => {}); throw tooLarge(); }
    }
    return new Uint8Array(buffer, 0, n);
  }
  const reader = request.body.getReader();
  let buf = new Uint8Array(known ? declared : 64 * 1024);
  let n = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    if (n + value.length > buf.length) {
      if (known || n + value.length > max) { await reader.cancel().catch(() => {}); throw tooLarge(); }
      const grown = new Uint8Array(Math.min(max, Math.max(buf.length * 2, n + value.length)));
      grown.set(buf.subarray(0, n));
      buf = grown;
    }
    buf.set(value, n);
    n += value.length;
  }
  return n === buf.length ? buf : buf.subarray(0, n);
}

const fail = (status, code, extra = {}) => json({ code, ...extra }, status);

export async function handleEnter({ request, env, waitUntil }, {
  now = Date.now(), rulesVersion = RULES_VERSION, nonce = () => crypto.randomUUID(), times = ENTRY_TIMES, clock = () => Date.now(),
} = {}) {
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

  // ── the body, read once; the manuscript, checked in memory as a view of it ──
  if (!(request.headers.get('content-type') || '').toLowerCase().startsWith(ENTRY_BODY_TYPE)) return fail(400, 'bad_request');
  let body;
  try {
    body = await readBody(request, LIMITS.manuscriptBytes + FORM_OVERHEAD);
  } catch (e) {
    return e?.tooLarge ? fail(413, 'manuscript', { reason: 'too_large' }) : fail(400, 'bad_request');
  }
  let decoded = decodeEntryBody(body);
  body = null;
  if (!decoded) return fail(400, 'bad_request');
  const fields = validateEntryFields(decoded.entry, { rulesVersion: rulesVersion || (testMode ? 'unpublished' : null) });
  const hasFile = decoded.file !== null;
  if (!fields.ok || !hasFile) {
    return fail(400, 'fields', { errors: { ...(fields.ok ? {} : fields.errors), ...(hasFile ? {} : { manuscript: 'required' }) } });
  }
  const file = { bytes: decoded.file.bytes, name: decoded.file.name, type: decoded.file.type };
  decoded = null;
  if (file.bytes.length > LIMITS.manuscriptBytes) return fail(400, 'manuscript', { reason: 'too_large' });
  const checked = await checkManuscript(file.bytes, file.type);
  if (!checked.ok) return fail(400, 'manuscript', { reason: checked.reason });

  // ── from here the entry runs to its end, connected or not (FTO-3.4): handed to waitUntil BEFORE its
  // first step starts; enterChecked takes the only reference to the file and lets it go once staged ──
  const work = Promise.resolve().then(() => enterChecked({ env, token, uid, email: me.email, testMode, fields: fields.value, file, checked, now, nonce, times, clock }));
  if (typeof waitUntil === 'function') waitUntil(work.catch(() => {}));
  return work;
}

/** Steps 1–6 for an entry whose manuscript has passed the check. → the Response. */
async function enterChecked({ env, token, uid, email, testMode, fields: v, file, checked, now, nonce, times, clock }) {
  const t0 = clock();
  const within = (by) => Math.max(1, times[by] - (clock() - t0));
  const size = file.bytes.length;
  const fileName = typeof file.name === 'string' ? file.name.slice(0, 200) : null;
  let bytes = file.bytes;
  file.bytes = null;

  // ── 1. claim the account ──
  const claimPath = testMode ? FTO_PATHS.testClaim(uid) : FTO_PATHS.claim(uid);
  let claim;
  try { claim = await takeClaim(env, token, claimPath, now, within('stageBy')); } catch { return fail(503, 'unavailable'); }
  if (claim === 'entered') return fail(409, 'already_entered');
  if (claim === 'busy') return fail(409, 'busy');
  const release = () => removePath(env, token, claimPath, { within: within('undoBy') }).catch(() => {});

  // ── 2. stage the file, then let it go ──
  const staging = OBJECTS.staging(uid, nonce());
  try {
    await putObject(token, staging, bytes, checked.contentType, { within: within('stageBy') });
  } catch (e) {
    console.error('[fifty-to-one/enter] staging failed:', String(e?.message || e).slice(0, 40));
    await Promise.all([deleteObject(token, staging, { within: within('undoBy') }), release()]);
    return fail(502, 'failed');
  }
  bytes = null;
  const dropStaging = (by) => deleteObject(token, staging, { within: within(by) });

  // ── 3. reserve the number, if there is still time to finish ──
  if (times.reserveBy - (clock() - t0) <= 0) {
    await Promise.all([dropStaging('undoBy'), release()]);
    return fail(503, 'busy');
  }
  let reserved;
  try { reserved = testMode ? await reserveTest(env, token, within('placeBy')) : await reserveReal(env, token, within('placeBy')); } catch { reserved = { busy: true }; }
  if (!reserved.entryNo) {
    await Promise.all([dropStaging('undoBy'), release()]);
    if (reserved.refused) return fail(409, reserved.refused);
    return fail(503, 'busy');
  }
  const { entryNo } = reserved;

  // ── 4 and 5. place the writing, then record it all at once ──
  const entryPath = testMode ? FTO_PATHS.testEntry(entryNo) : FTO_PATHS.entry(entryNo);
  const manuscriptObject = testMode ? OBJECTS.testManuscript(entryNo, checked.ext) : OBJECTS.manuscript(entryNo, checked.ext);
  const synopsisObject = testMode ? OBJECTS.testSynopsis(entryNo) : OBJECTS.synopsis(entryNo);
  try {
    const placed = await copyObject(token, staging, manuscriptObject, { within: within('placeBy') });
    await putObject(token, synopsisObject, new TextEncoder().encode(v.synopsis), 'text/plain; charset=utf-8', { within: within('placeBy') });
    const record = {
      title: v.title,
      wordCount: v.wordCount,
      receivedAt: now,
      country: v.country,
      file: { object: manuscriptObject, generation: String(placed.generation ?? ''), md5: placed.md5Hash ?? null, size, type: checked.contentType },
      synopsis: { object: synopsisObject, words: v.synopsisWords },
      rulesVersion: v.rulesVersion,
      consents: v.consents,
      eligibility: { status: 'pending' },
      state: 'standing',
    };
    const identity = { uid, fullName: v.fullName, penName: v.penName, email, fileName };
    const updates = testMode
      ? { [entryPath]: record, [FTO_PATHS.testIdentity(entryNo)]: identity, [claimPath]: { state: 'entered', at: now, entryNo } }
      : { [entryPath]: record, [FTO_PATHS.identity(entryNo)]: identity, [claimPath]: { state: 'entered', at: now, entryNo } };
    if (reserved.last) updates[`${FTO_PATHS.control}/latched`] = true;
    await patchRoot(env, token, updates, { within: within('placeBy') });
  } catch (e) {
    console.error('[fifty-to-one/enter] placing failed:', String(e?.message || e).slice(0, 40));
    // The number is voided CREATE-ONLY: if the record got there after all (an answer lost on the way
    // back), the void is refused and the entry stands. If neither is known, nothing more is undone
    // here; the tick's backstop voids a number no record holds and gives its place back.
    let voided = null;
    try { voided = await putIfAbsent(env, token, entryPath, { state: 'void', at: now }, { within: within('undoBy') }); } catch { /* unknown */ }
    if (voided !== false) {
      if (voided === true) {
        await Promise.all([
          dropStaging('undoBy'), deleteObject(token, manuscriptObject, { within: within('undoBy') }), deleteObject(token, synopsisObject, { within: within('undoBy') }),
          testMode ? null : returnPlace(env, token, within('undoBy')), release(),
        ]);
      } else {
        await dropStaging('undoBy');
      }
      return fail(502, 'failed');
    }
    console.error('[fifty-to-one/enter] placing: the record had landed; the entry stands');
  }
  await dropStaging('mailBy');

  // ── 6. the confirmation (FTO-2.4a): sent once, never failing the entry; a failed send is
  // retried by the mail tick (_mail.js), which also finds an entry whose send never began. The
  // screen says it was emailed only when it was. ──
  const mail = await claimAndSend(env, token, {
    to: email,
    entry: { entryNo, title: v.title, receivedAt: now, fileName, size, test: testMode },
    now,
    within: within('mailBy'),
  }).catch(() => ({ sent: false }));
  return json({ entryNo, title: v.title, receivedAt: now, test: testMode, mailSent: mail.sent === true });
}

export const onRequestPost = (context) => handleEnter(context);
