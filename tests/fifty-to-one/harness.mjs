// FTO-2.2 — the Fifty to One Functions, run FOR REAL in the test process against the emulators,
// under the demo-calvary-fto project. Nothing reaches production:
//
//   oauth2.googleapis.com/token          → a dummy admin token ("owner", which the emulators accept)
//   identitytoolkit accounts:lookup      → the AUTH EMULATOR (a real emulator ID token)
//   the database (FAKE host)             → the DATABASE EMULATOR, namespace NS
//   storage.googleapis.com               → the STORAGE EMULATOR (the entries bucket, by name)
//   api.resend.com                       → a stub that records each email and sends nothing
//   anything else                        → refused, and counted
//
// The pattern is tests/square/dm-route.mjs's (W55.2).

import { generateKeyPairSync } from 'node:crypto';
import { ENTRIES_BUCKET } from '../../app/lib/fiftyToOneEntry.js';

export const PROJECT = process.env.GCLOUD_PROJECT || 'demo-calvary-fto';
export const NS = 'demo-calvary-fto-functions';
const FAKE = 'https://fto.emulator.test';
const DB = `http://${process.env.FIREBASE_DATABASE_EMULATOR_HOST || '127.0.0.1:9000'}`;
const AUTH = `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099'}`;
export const STORAGE = `http://${process.env.FIREBASE_STORAGE_EMULATOR_HOST || '127.0.0.1:9199'}`;

/** Switches a test can flip to make the next calls fail, as an outage would. */
/** FTO-2.5: what the permission check answers. */
export const iam = { granted: null, calls: 0 };
export const faults = { copy: false, upload: false, resend: null };   // resend: an HTTP status to answer with, or 'timeout'
/**
 * FTO-3.4: `hooks.before(url, init)` sees every outbound call first (init as the code passed it, its
 * abort signal included). It may return a Response to answer in its place, or a promise that never
 * settles to cut the caller off (as a runtime that stops an invocation would).
 */
export const hooks = { before: null };

/** Google's storage addresses, on the storage emulator (its copyTo lives at /b/…, not /storage/v1/b/…). */
function storageTarget(url) {
  if (url.startsWith('https://storage.googleapis.com/upload/storage/v1/')) return `${STORAGE}${url.slice('https://storage.googleapis.com'.length)}`;
  if (url.startsWith('https://storage.googleapis.com/storage/v1/')) return `${STORAGE}/${url.slice('https://storage.googleapis.com/storage/v1/'.length)}`;
  return null;
}
const KEY = 'emulator-api-key';

const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
export const ENV = Object.freeze({
  NEXT_PUBLIC_FIREBASE_API_KEY: KEY,
  FIREBASE_CLIENT_EMAIL: 'svc@example.iam.gserviceaccount.com',
  FIREBASE_PRIVATE_KEY: privateKey,
  FIREBASE_DATABASE_URL: FAKE,
  RESEND_API_KEY: 're_test_stub',
  FROM_EMAIL: 'noreply@example.test',
});

export const sent = [];          // every email the stub DELIVERED (Resend's idempotency applied)
export const attempts = [];      // every call made to Resend, delivered or not
export const refused = [];       // every host the harness refused
let realFetch = null;

export function install() {
  if (!PROJECT.startsWith('demo-')) throw new Error('a demo- project only');
  if (realFetch) return;
  realFetch = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input instanceof Request ? input.url : input);
    if (hooks.before) { const r = await hooks.before(url, init); if (r instanceof Response) return r; }
    const { signal, ...rest } = init;
    if (url.startsWith('https://oauth2.googleapis.com/token')) {
      return new Response(JSON.stringify({ access_token: 'owner', expires_in: 3600 }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (url.startsWith('https://identitytoolkit.googleapis.com/')) return realFetch(`${AUTH}/${url.slice('https://'.length)}`, rest);
    if (url.startsWith(FAKE)) {
      const u = new URL(url);
      return realFetch(`${DB}${u.pathname}?ns=${NS}${u.search ? `&${u.search.slice(1)}` : ''}`, { ...rest, headers: { ...(init.headers || {}), Authorization: 'Bearer owner' } });
    }
    // FTO-2.5: the Storage emulator has no IAM. testIamPermissions answers from `iam.granted`
    // (null: every permission asked for), the shape Google's own answer takes.
    if (url.startsWith('https://storage.googleapis.com/storage/v1/b/') && url.includes('/iam/testPermissions')) {
      const asked = new URL(url).searchParams.getAll('permissions');
      iam.calls++;
      const permissions = iam.granted === null ? asked : asked.filter((p) => iam.granted.includes(p));
      return new Response(JSON.stringify({ kind: 'storage#testIamPermissionsResponse', ...(permissions.length ? { permissions } : {}) }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    const st = storageTarget(url);
    if (st) {
      if (faults.copy && /\/copyTo\//.test(url)) return new Response('{"error":"fault"}', { status: 503 });
      if (faults.upload && url.includes('/upload/')) return new Response('{"error":"fault"}', { status: 503 });
      return realFetch(st, { ...rest, headers: { ...(init.headers || {}), Authorization: 'Bearer owner' } });
    }
    if (url.startsWith('https://api.resend.com/')) {
      const headers = Object.fromEntries(Object.entries(init.headers || {}).map(([k, v]) => [k.toLowerCase(), v]));
      const attempt = { ...JSON.parse(init.body || '{}'), idempotencyKey: headers['idempotency-key'] ?? null, delivered: false };
      attempts.push(attempt);
      if (faults.resend === 'timeout') { const e = new Error('timed out'); e.name = 'TimeoutError'; throw e; }
      if (faults.resend) return new Response('{"message":"fault"}', { status: faults.resend });
      // Resend's idempotency: a key it has seen answers with the first send and delivers nothing.
      const seen = attempts.find((a) => a !== attempt && a.delivered && a.idempotencyKey && a.idempotencyKey === attempt.idempotencyKey);
      if (seen) return new Response(JSON.stringify({ id: seen.id }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      attempt.delivered = true;
      attempt.id = `stub-${attempts.length}`;
      sent.push(attempt);
      return new Response(JSON.stringify({ id: attempt.id }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (/^https?:\/\/(127\.0\.0\.1|localhost)[:/]/.test(url)) return realFetch(input, init);
    refused.push(new URL(url).host);
    throw new Error(`fto harness: refused an outbound call to ${new URL(url).host}`);
  };
}

// ── the database emulator, as admin ─────────────────────────────────────────────────────────
const owner = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };
export async function put(path, value) {
  const r = await realFetch(`${DB}/${path}.json?ns=${NS}`, { method: 'PUT', headers: owner, body: JSON.stringify(value) });
  if (!r.ok) throw new Error(`emulator put ${r.status}`);
}
export async function get(path) {
  const r = await realFetch(`${DB}/${path}.json?ns=${NS}`, { headers: owner });
  return r.json();
}
export const wipe = () => put('', null);

// ── accounts in the Auth emulator ───────────────────────────────────────────────────────────
const idt = (p) => `${AUTH}/identitytoolkit.googleapis.com/v1/${p}`;
async function post(url, body, asOwner = false) {
  const r = await realFetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(asOwner ? { Authorization: 'Bearer owner' } : {}) }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`auth emulator ${r.status}`);
  return r.json();
}
let n = 0;
/** An ID token for a new emulator account; `uid` fixes the account's uid (e.g. a founder's). */
export async function tokenFor({ uid, verified = true } = {}) {
  const email = `fto${++n}@example.test`;
  const password = 'emulator-only-password';
  if (uid) await post(idt(`projects/${PROJECT}/accounts`), { localId: uid, email, password }, true);
  else await post(idt(`accounts:signUp?key=${KEY}`), { email, password });
  const { localId, idToken } = await post(idt(`accounts:signInWithPassword?key=${KEY}`), { email, password, returnSecureToken: true });
  if (verified) await post(idt(`projects/${PROJECT}/accounts:update`), { localId, emailVerified: true }, true);
  return { uid: localId, idToken, email };
}
export async function clearAccounts() {
  await realFetch(`${AUTH}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
}

export const request = (path, { method = 'GET', token, body } = {}) => new Request(`https://calvaryscribblings.test${path}`, {
  method,
  headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
  body: body ? JSON.stringify(body) : undefined,
});

// ── the storage emulator, as admin ──────────────────────────────────────────────────────────
export async function listObjects(prefix = '') {
  const r = await realFetch(`${STORAGE}/b/${ENTRIES_BUCKET}/o?prefix=${encodeURIComponent(prefix)}`, { headers: { Authorization: 'Bearer owner' } });
  if (!r.ok) return [];
  return ((await r.json()).items || []).map((i) => i.name).sort();
}
export async function readObject(name) {
  const r = await realFetch(`${STORAGE}/b/${ENTRIES_BUCKET}/o/${encodeURIComponent(name)}?alt=media`, { headers: { Authorization: 'Bearer owner' } });
  return r.ok ? new Uint8Array(await r.arrayBuffer()) : null;
}
export async function wipeObjects() {
  for (const n of await listObjects('')) await realFetch(`${STORAGE}/b/${ENTRIES_BUCKET}/o/${encodeURIComponent(n)}`, { method: 'DELETE', headers: { Authorization: 'Bearer owner' } });
}
