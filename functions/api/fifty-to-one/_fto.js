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

/** GET a path: { value, etag }. Throws on anything but 200. */
export async function readPath(env, token, path, { etag = false } = {}) {
  const res = await fetch(`${dbBase(env)}/${path}.json`, {
    headers: { Authorization: `Bearer ${token}`, ...(etag ? { 'X-Firebase-ETag': 'true' } : {}) },
    signal: AbortSignal.timeout(FIREBASE_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`read_${res.status}`);
  return { value: await res.json(), etag: res.headers.get('ETag') };
}

/** PUT a path only if it still carries `etag`. Returns false when another writer got there first. */
export async function putIfUnchanged(env, token, path, value, etag) {
  const res = await fetch(`${dbBase(env)}/${path}.json`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'if-match': etag },
    body: JSON.stringify(value),
    signal: AbortSignal.timeout(FIREBASE_TIMEOUT_MS),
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

/** Upload bytes as a new object. Returns the object resource (generation, md5Hash, size). */
export async function putObject(token, name, bytes, contentType) {
  const boundary = `fto${crypto.randomUUID().replace(/-/g, '')}`;
  const meta = JSON.stringify({ name, contentType, cacheControl: 'private, no-store, max-age=0' });
  const te = new TextEncoder();
  const head = te.encode(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${boundary}\r\nContent-Type: ${contentType}\r\n\r\n`);
  const tail = te.encode(`\r\n--${boundary}--`);
  const body = new Uint8Array(head.length + bytes.length + tail.length);
  body.set(head, 0); body.set(bytes, head.length); body.set(tail, head.length + bytes.length);
  const res = await fetch(`${GCS}/upload/storage/v1/b/${enc(ENTRIES_BUCKET)}/o?uploadType=multipart&ifGenerationMatch=0`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': `multipart/related; boundary=${boundary}` },
    body,
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`upload_${res.status}`);
  return res.json();
}

/** Copy an object to a new name that must not exist yet. Returns the new object's resource. */
export async function copyObject(token, from, to) {
  const res = await fetch(`${GCS}/storage/v1/b/${enc(ENTRIES_BUCKET)}/o/${enc(from)}/copyTo/b/${enc(ENTRIES_BUCKET)}/o/${enc(to)}?ifGenerationMatch=0`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`copy_${res.status}`);
  return res.json();
}

/** Delete an object. A missing one is not an error. Never throws: returns true when it is gone. */
export async function deleteObject(token, name) {
  try {
    const res = await fetch(`${GCS}/storage/v1/b/${enc(ENTRIES_BUCKET)}/o/${enc(name)}`, {
      method: 'DELETE', headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10_000),
    });
    return res.ok || res.status === 404;
  } catch {
    return false;
  }
}

/** PUT only if nothing is there yet (create-only). Returns false when something already is. */
export async function putIfAbsent(env, token, path, value) {
  return putIfUnchanged(env, token, path, value, 'null_etag');
}

/** Delete a path outright. */
export async function removePath(env, token, path) {
  const res = await fetch(`${dbBase(env)}/${path}.json`, {
    method: 'DELETE', headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(FIREBASE_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`remove_${res.status}`);
}

/** One atomic multi-path update at the root. */
export async function patchRoot(env, token, updates) {
  const res = await fetch(`${dbBase(env)}/.json`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(updates),
    signal: AbortSignal.timeout(FIREBASE_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`patch_${res.status}`);
}

/** Add `by` to a number atomically (RTDB ServerValue.increment) and return its new value. */
export async function incrementPath(env, token, path, by) {
  const res = await fetch(`${dbBase(env)}/${path}.json`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ '.sv': { increment: by } }),
    signal: AbortSignal.timeout(FIREBASE_TIMEOUT_MS),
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
