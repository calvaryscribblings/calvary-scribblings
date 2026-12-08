// SEC-W1 — who the three older admin Functions let in, proved against the AUTH EMULATOR.
//
//   npm run test:admin-auth:emulator
//   (firebase emulators:exec --only auth --project demo-calvary-admin … this file)
//
// functions/api/admin/lookup-user.js, reset-attempt.js and submissions-by-slug.js admit a founder
// uid, or an account whose email is on their admin list AND verified. For each Function:
//   · an UNVERIFIED account holding an admin address is refused (401);
//   · the same account once VERIFIED gets in;
//   · a founder uid gets in;
//   · an ordinary account is refused.
// "Gets in" is read as the Function's own first answer after the admin check: a request with no
// body (or no slug) is a 400, returned before any database or Storage call.
//
// The Functions run for real in this process. Their one outbound call before that point is
// Identity Toolkit accounts:lookup, which is sent to the Auth emulator. Any other request is
// refused, so nothing here can reach production. The admin addresses are read from the Function's
// own source, so this file carries no copy of them, and nothing here prints one.

import { test, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { onRequestPost as lookupUser } from '../../functions/api/admin/lookup-user.js';
import { onRequestPost as resetAttempt } from '../../functions/api/admin/reset-attempt.js';
import { onRequestGet as submissionsBySlug } from '../../functions/api/admin/submissions-by-slug.js';
import { FOUNDER_UIDS } from '../../app/lib/founders.js';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST;
const PROJECT = process.env.GCLOUD_PROJECT || 'demo-calvary-admin';
const AUTH = `http://${AUTH_HOST}`;
const IDT = 'https://identitytoolkit.googleapis.com/';
const KEY = 'emulator-api-key';
const ENV = { NEXT_PUBLIC_FIREBASE_API_KEY: KEY };

// The addresses on each Function's own list (they are the same two in all three files).
const adminEmails = (file) => {
  const src = readFileSync(`${ROOT}functions/api/admin/${file}`, 'utf8');
  const m = /const ADMIN_EMAILS = \[([^\]]*)\]/.exec(src);
  return [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]);
};

let realFetch;
let refused = 0;
before(() => {
  assert.ok(AUTH_HOST, 'run under the Auth emulator (npm run test:admin-auth:emulator)');
  assert.match(PROJECT, /^demo-/, 'a demo- project only');
  realFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input.url;
    if (url.startsWith(`${IDT}v1/accounts:lookup`)) return realFetch(`${AUTH}/identitytoolkit.googleapis.com/${url.slice(IDT.length)}`, init);
    if (url.startsWith(AUTH)) return realFetch(url, init);
    refused++;
    throw new Error('refused: this suite reaches the Auth emulator only');
  };
});
after(() => { globalThis.fetch = realFetch; });
// Every case starts from an empty project, so one failure cannot leave accounts behind for the next.
beforeEach(() => clear());

// ── accounts in the emulator ───────────────────────────────────────────────────────────────
const idt = (path) => `${AUTH}/identitytoolkit.googleapis.com/v1/${path}`;
const post = async (url, body, owner = false) => {
  const res = await realFetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(owner ? { Authorization: 'Bearer owner' } : {}) },
    body: JSON.stringify(body),
  });
  const j = await res.json();
  assert.ok(res.ok, `emulator ${url.split('/').pop()}: ${res.status}`);
  return j;
};
const signIn = async (email, password) => (await post(idt(`accounts:signInWithPassword?key=${KEY}`), { email, password, returnSecureToken: true })).idToken;

async function account({ email, verified = false, localId }) {
  const password = 'emulator-only-password';
  if (localId) await post(idt(`projects/${PROJECT}/accounts`), { localId, email, password }, true);
  else await post(idt(`accounts:signUp?key=${KEY}`), { email, password, returnSecureToken: true });
  if (verified) {
    const { localId: uid } = await post(idt(`accounts:signInWithPassword?key=${KEY}`), { email, password, returnSecureToken: true });
    await post(idt(`projects/${PROJECT}/accounts:update`), { localId: uid, emailVerified: true }, true);
  }
  return signIn(email, password);
}

// ── the three Functions, each asked the way it is asked in production ───────────────────────
const CALLS = {
  'lookup-user.js': (token) => lookupUser({ request: new Request('https://x.test/api/admin/lookup-user', { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: '{}' }), env: ENV }),
  'reset-attempt.js': (token) => resetAttempt({ request: new Request('https://x.test/api/admin/reset-attempt', { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: '{}' }), env: ENV }),
  'submissions-by-slug.js': (token) => submissionsBySlug({ request: new Request('https://x.test/api/admin/submissions-by-slug', { headers: { authorization: `Bearer ${token}` } }), env: ENV }),
};

let n = 0;
const fresh = () => `reader${++n}@example.test`;

for (const [file, call] of Object.entries(CALLS)) {
  test(`${file}: an unverified account holding an admin address is refused`, async () => {
    for (const email of adminEmails(file)) {
      const token = await account({ email });
      const res = await call(token);
      assert.equal(res.status, 401);
      await clear();
    }
  });

  test(`${file}: the same address, verified, gets in`, async () => {
    for (const email of adminEmails(file)) {
      const token = await account({ email, verified: true });
      const res = await call(token);
      assert.equal(res.status, 400, 'admitted: the Function answered its own first check');
      await clear();
    }
  });

  test(`${file}: a founder uid gets in, verified or not`, async () => {
    const token = await account({ email: fresh(), localId: FOUNDER_UIDS[0] });
    const res = await call(token);
    assert.equal(res.status, 400);
    await clear();
  });

  test(`${file}: an ordinary account is refused, verified or not`, async () => {
    assert.equal((await call(await account({ email: fresh() }))).status, 401);
    assert.equal((await call(await account({ email: fresh(), verified: true }))).status, 401);
    await clear();
  });

  test(`${file}: no token, or a token the emulator does not know, is refused`, async () => {
    const res = await call('not-a-token');
    assert.equal(res.status, 401);
  });
}

test('nothing tried to leave for anywhere but the Auth emulator', () => {
  assert.equal(refused, 0);
});

// The emulator keeps one account per address, so each case starts from an empty project.
async function clear() {
  const res = await realFetch(`${AUTH}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
  assert.ok(res.ok, 'emulator clear');
}
