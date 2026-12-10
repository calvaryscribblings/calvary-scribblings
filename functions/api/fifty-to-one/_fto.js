// FTO-2.2 — what the Fifty to One Functions share: reading and writing the closed nodes with the
// service account, and the answers they give. The contract is docs/FIFTY-TO-ONE.md.
//
// Every node under fifty_to_one is closed to every client (database.rules.json), so these reads and
// writes use the service account's OAuth token over REST, which the rules do not bind. Responses are
// never cached anywhere: `Cache-Control: no-store`. Logs carry outcome codes only, never a uid.

import { dbBase, mintAccessToken, FIREBASE_TIMEOUT_MS, SCOPES } from '../bookstore/_lib.js';
import { ENTRIES_BUCKET, FTO_PATHS } from '../../../app/lib/fiftyToOneEntry.js';
import { CAP, entryState } from '../../../app/lib/fiftyToOne.js';

// FTO-2.6 (rule 5.3): 'open' is gone. A stored 'open' reads as 'auto' (controlOf).
export const MODES = Object.freeze(['auto', 'closed']);

export function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

export async function serviceToken(env) {
  if (!env.FIREBASE_CLIENT_EMAIL || !env.FIREBASE_PRIVATE_KEY) throw new Error('not_configured');
  return mintAccessToken(env.FIREBASE_CLIENT_EMAIL, env.FIREBASE_PRIVATE_KEY);
}

// FTO-3.4: every call below takes an optional { within } (ms) that can only SHORTEN its own timeout,
// so a caller with a deadline (the entry Function) can make each step finish in the time it has left.
const timeout = (ms, within) => AbortSignal.timeout(Math.max(1, Math.min(ms, Number.isFinite(within) ? within : ms)));

/** GET a path: { value, etag }. Throws on anything but 200. */
export async function readPath(env, token, path, { etag = false, within } = {}) {
  const res = await fetch(`${dbBase(env)}/${path}.json`, {
    headers: { Authorization: `Bearer ${token}`, ...(etag ? { 'X-Firebase-ETag': 'true' } : {}) },
    signal: timeout(FIREBASE_TIMEOUT_MS, within),
  });
  if (!res.ok) throw new Error(`read_${res.status}`);
  return { value: await res.json(), etag: res.headers.get('ETag') };
}

/** PUT a path only if it still carries `etag`. Returns false when another writer got there first. */
export async function putIfUnchanged(env, token, path, value, etag, { within } = {}) {
  const res = await fetch(`${dbBase(env)}/${path}.json`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'if-match': etag },
    body: JSON.stringify(value),
    signal: timeout(FIREBASE_TIMEOUT_MS, within),
  });
  if (res.status === 412) return false;
  if (!res.ok) throw new Error(`write_${res.status}`);
  return true;
}

/** The switch, as stored, with anything unknown read as 'auto' and never as 'open'. */
export function controlOf(value) {
  const v = value && typeof value === 'object' ? value : {};
  return {
    mode: MODES.includes(v.mode) ? v.mode : 'auto',
    latched: v.latched === true,
    changedAt: Number.isFinite(v.changedAt) ? v.changedAt : null,
    reopenedAt: Number.isFinite(v.reopenedAt) ? v.reopenedAt : null,
  };
}

/** The tally, as stored. */
export function tallyOf(value) {
  const v = value && typeof value === 'object' ? value : {};
  const n = (x) => (Number.isInteger(x) && x >= 0 ? x : 0);
  return { issued: n(v.issued), standing: n(v.standing) };
}

/** The switch and the tally, read together. */
export async function readState(env, token) {
  const [control, tally] = await Promise.all([
    readPath(env, token, FTO_PATHS.control, { etag: true }),
    readPath(env, token, FTO_PATHS.tally),
  ]);
  return { control: controlOf(control.value), controlEtag: control.etag, rawControl: control.value, tally: tallyOf(tally.value) };
}

/**
 * What the public may know (ruling F9): the switch, and whether entries are full. Never a count.
 * FTO-2.6: `reopened`, a yes or no: entries are open NOW (by this clock, the rules published) and
 * the latch was cleared by a reopen. The hero shows REOPENED_LINE under its button while it holds.
 */
export const publicState = ({ control, tally }, { now = Date.now(), rulesPublished = false } = {}) => ({
  control: control.mode,
  full: tally.standing >= CAP || control.latched,
  reopened: control.reopenedAt !== null
    && entryState({ now, count: tally.standing, control: control.mode, latched: control.latched, rulesPublished }) === 'open',
});

// ── FTO-2.3: the entries bucket (ruling F6) ─────────────────────────────────────────────────
// Every object is written only if nothing is there (ifGenerationMatch=0), with no Firebase
// download token (so no public URL can ever exist) and Cache-Control: private, no-store.
const GCS = 'https://storage.googleapis.com';
const STORAGE_SCOPE = 'https://www.googleapis.com/auth/devstorage.read_write';
const enc = encodeURIComponent;

/** A service-account token that reaches the database and the entries bucket. */
export async function serviceTokenWithStorage(env) {
  if (!env.FIREBASE_CLIENT_EMAIL || !env.FIREBASE_PRIVATE_KEY) throw new Error('not_configured');
  return mintAccessToken(env.FIREBASE_CLIENT_EMAIL, env.FIREBASE_PRIVATE_KEY, `${SCOPES} ${STORAGE_SCOPE}`);
}

/**
 * FTO-3.4: an upload's body is SENT AS IT IS READ: the multipart frame, then the file in 256 KB
 * pieces, then the frame's end. Until FTO-3.4 the body was built whole (a second copy of the file),
 * and fetch copies a body it is handed whole (a third). Each piece here is a short-lived copy of
 * 256 KB, so nothing it sends is ever detached from the caller's bytes. Workers send a stream with a
 * Content-Length only through a FixedLengthStream; elsewhere (Node, in the tests) it is streamed
 * half-duplex with the length given.
 */
const UPLOAD_PIECE = 256 * 1024;
function streamedBody(head, bytes, tail, { copy }) {
  const total = head.length + bytes.length + tail.length;
  let at = -1;
  const piece = (from, to) => (copy ? bytes.slice(from, to) : bytes.subarray(from, to));
  const stream = new ReadableStream({
    pull(c) {
      if (at < 0) { c.enqueue(head); at = 0; return; }
      if (at < bytes.length) { const end = Math.min(at + UPLOAD_PIECE, bytes.length); c.enqueue(piece(at, end)); at = end; return; }
      c.enqueue(tail);
      c.close();
    },
  }, { highWaterMark: 0 });
  return { stream, total };
}
const WORKERS = typeof FixedLengthStream === 'function';
function uploadBody(head, bytes, tail) {
  if (WORKERS) {
    const { stream, total } = streamedBody(head, bytes, tail, { copy: true });
    return { body: stream.pipeThrough(new FixedLengthStream(total)), headers: {} };   // eslint-disable-line no-undef
  }
  const { stream, total } = streamedBody(head, bytes, tail, { copy: false });
  return { body: stream, duplex: 'half', headers: { 'Content-Length': String(total) } };
}

/** Upload bytes as a new object. Returns the object resource (generation, md5Hash, size). */
export async function putObject(token, name, bytes, contentType, { within } = {}) {
  const boundary = `fto${crypto.randomUUID().replace(/-/g, '')}`;
  const meta = JSON.stringify({ name, contentType, cacheControl: 'private, no-store, max-age=0' });
  const te = new TextEncoder();
  const head = te.encode(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${boundary}\r\nContent-Type: ${contentType}\r\n\r\n`);
  const tail = te.encode(`\r\n--${boundary}--`);
  const { headers, ...sending } = uploadBody(head, bytes, tail);
  const res = await fetch(`${GCS}/upload/storage/v1/b/${enc(ENTRIES_BUCKET)}/o?uploadType=multipart&ifGenerationMatch=0`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': `multipart/related; boundary=${boundary}`, ...headers },
    ...sending,
    signal: timeout(30_000, within),
  });
  if (!res.ok) throw new Error(`upload_${res.status}`);
  return res.json();
}

/** Copy an object to a new name that must not exist yet. Returns the new object's resource. */
export async function copyObject(token, from, to, { within } = {}) {
  const res = await fetch(`${GCS}/storage/v1/b/${enc(ENTRIES_BUCKET)}/o/${enc(from)}/copyTo/b/${enc(ENTRIES_BUCKET)}/o/${enc(to)}?ifGenerationMatch=0`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    signal: timeout(30_000, within),
  });
  if (!res.ok) throw new Error(`copy_${res.status}`);
  return res.json();
}

/** Delete an object. A missing one is not an error. Never throws: returns true when it is gone. */
export async function deleteObject(token, name, { within } = {}) {
  try {
    const res = await fetch(`${GCS}/storage/v1/b/${enc(ENTRIES_BUCKET)}/o/${enc(name)}`, {
      method: 'DELETE', headers: { Authorization: `Bearer ${token}` }, signal: timeout(10_000, within),
    });
    return res.ok || res.status === 404;
  } catch {
    return false;
  }
}

/** PUT only if nothing is there yet (create-only). Returns false when something already is. */
export async function putIfAbsent(env, token, path, value, opts = {}) {
  return putIfUnchanged(env, token, path, value, 'null_etag', opts);
}

/** Delete a path outright. */
export async function removePath(env, token, path, { within } = {}) {
  const res = await fetch(`${dbBase(env)}/${path}.json`, {
    method: 'DELETE', headers: { Authorization: `Bearer ${token}` }, signal: timeout(FIREBASE_TIMEOUT_MS, within),
  });
  if (!res.ok) throw new Error(`remove_${res.status}`);
}

/** One atomic multi-path update at the root. */
export async function patchRoot(env, token, updates, { within } = {}) {
  const res = await fetch(`${dbBase(env)}/.json`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(updates),
    signal: timeout(FIREBASE_TIMEOUT_MS, within),
  });
  if (!res.ok) throw new Error(`patch_${res.status}`);
}

/** Add `by` to a number atomically (RTDB ServerValue.increment) and return its new value. */
export async function incrementPath(env, token, path, by, { within } = {}) {
  const res = await fetch(`${dbBase(env)}/${path}.json`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ '.sv': { increment: by } }),
    signal: timeout(FIREBASE_TIMEOUT_MS, within),
  });
  if (!res.ok) throw new Error(`increment_${res.status}`);
  const v = await res.json();
  if (!Number.isFinite(v)) throw new Error('increment_value');
  return v;
}

/** The keys under a path (RTDB shallow read), or [] when there is nothing there. */
export async function readKeys(env, token, path) {
  const res = await fetch(`${dbBase(env)}/${path}.json?shallow=true`, {
    headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(FIREBASE_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`keys_${res.status}`);
  const v = await res.json();
  return v && typeof v === 'object' ? Object.keys(v) : [];
}

/** FTO-2.5 — every object under a prefix of the entries bucket: [{ name, generation, md5Hash, size, timeCreated }]. */
export async function listObjects(token, prefix, { max = 1000 } = {}) {
  const out = [];
  let pageToken = '';
  do {
    const res = await fetch(`${GCS}/storage/v1/b/${enc(ENTRIES_BUCKET)}/o?prefix=${enc(prefix)}${pageToken ? `&pageToken=${enc(pageToken)}` : ''}`, {
      headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`list_${res.status}`);
    const body = await res.json();
    for (const it of body.items || []) out.push({ name: it.name, generation: String(it.generation ?? ''), md5Hash: it.md5Hash ?? null, size: Number(it.size) || 0, timeCreated: it.timeCreated ?? null });
    pageToken = body.nextPageToken || '';
  } while (pageToken && out.length < max);
  return out;
}

/** FTO-2.5 — delete, or throw: for the paths where a file left behind is a promise broken. */
export async function deleteObjectOrThrow(token, name) {
  if (!(await deleteObject(token, name))) throw new Error('delete_failed');
}

/** FTO-2.5 — testIamPermissions on the entries bucket, as the caller's own account. Read-only. */
export async function testBucketPermissions(token, permissions) {
  const q = permissions.map((p) => `permissions=${enc(p)}`).join('&');
  const res = await fetch(`${GCS}/storage/v1/b/${enc(ENTRIES_BUCKET)}/iam/testPermissions?${q}`, {
    headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`permissions_${res.status}`);
  return res.json();
}
