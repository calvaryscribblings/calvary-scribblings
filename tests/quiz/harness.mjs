// QUIZ-1 — THE QUIZ ENDPOINT, RUN FOR REAL AGAINST THE DATABASE EMULATOR. Built from
// tests/reads/harness.mjs (W49); the one addition is the MARKER, stood in for below: no call ever
// reaches Anthropic. Every prompt the endpoint sends is kept in `marker.calls`, so a test can check
// that the endpoint marked with ITS OWN questions and keywords.
//
// (W49's header, which still holds:)
//
// The endpoints (functions/api/hit.js, functions/api/series/read.js) run unmodified. Their database
// calls are REAL REST calls to the RTDB emulator — ETags, if-match, 412s, server increments and
// timestamps all come from the emulator, so a race is a real race. Only Google is stood in for:
//
//   oauth2.googleapis.com/token        → a dummy access token (the emulator accepts "Bearer owner")
//   identitytoolkit accounts:lookup    → `tok-<uid>` verifies as <uid>; anything else does not
//
// The endpoints are pointed at https://w49.test; this rewrites that host to the emulator's
// namespace. No request leaves the machine: anything else is refused.
//
// Run inside `firebase emulators:exec --only database` (npm run test:reads:emulator).
import { generateKeyPairSync } from 'node:crypto';

const EMU = `http://${process.env.FIREBASE_DATABASE_EMULATOR_HOST || '127.0.0.1:9000'}`;
export const NS = 'quiz1';
const FAKE = 'https://quiz1.test';
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });

export const ENV = {
  NEXT_PUBLIC_FIREBASE_API_KEY: 'test-api-key',
  ANTHROPIC_API_KEY: 'test-marker-key',
  FIREBASE_CLIENT_EMAIL: 'svc@example.iam.gserviceaccount.com',
  FIREBASE_PRIVATE_KEY: privateKey,
  FIREBASE_DATABASE_URL: FAKE,
  RESEND_API_KEY: 'test-resend-key',
  FROM_EMAIL: 'alerts@example.test',
};
export const tokenFor = (uid) => `tok-${uid}`;

const realFetch = globalThis.fetch;
/** `writes`: every non-GET the endpoints send the database ({ method, path, keys of a PATCH }). */
export const counters = { identity: 0, writes: [], outbound: 0 };
/** WIN-2 — Resend, stood in for: every email "sent" is kept here. `down` makes it refuse; `hang` holds it. */
export const mail = { sent: [], down: false, hang: null };
/** WIN-2 — set to refuse the alert's claim (the database's ops/editor_alerts). */
export const claims = { refuse: false };

/**
 * The marker. `mode`: 'ok' (answer with `hardball` / `essays` below), 'down' (a 529), or a function
 * (call) → Response. `calls` keeps { system, prompt } for every call. `before`, if set, is awaited
 * while the marker is "thinking", so a test can look at the database mid-mark (QUIZ-1.1).
 */
export const marker = { mode: 'ok', hardball: true, essays: [1, 1], calls: [], before: null };
export function resetMarker() { marker.mode = 'ok'; marker.hardball = true; marker.essays = [1, 1]; marker.calls = []; marker.before = null; counters.writes = []; counters.outbound = 0; mail.sent = []; mail.down = false; mail.hang = null; claims.refuse = false; }
async function markerResponse(url, init) {
  const req = JSON.parse(init.body || '{}');
  const prompt = req.messages?.[0]?.content || '';
  // `sent` is everything that would leave for Anthropic: the address, the headers and the whole body.
  marker.calls.push({ system: req.system, prompt, sent: [url, JSON.stringify(init.headers), init.body].join('\n') });
  if (marker.before) await marker.before(req);
  if (marker.mode === 'down') return new Response('{"error":"overloaded"}', { status: 529 });
  if (typeof marker.mode === 'function') return marker.mode(req);
  const essays = /Essay 1:/.test(prompt);
  const input = essays
    ? { essays: marker.essays.map((score) => ({ score, reasoning: 'r', strengths: 's', gaps: 'g' })) }
    : { hardball: { passed: marker.hardball, confidence: 'high', reasoning: 'r' } };
  return new Response(JSON.stringify({ content: [{ type: 'tool_use', name: 'evaluate_answers', input }] }), { status: 200 });
}

/** The emulator URL for a database path. */
export const emu = (path, q = '') => `${EMU}/${path}.json?ns=${NS}${q ? `&${q}` : ''}`;

export function install() {
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input instanceof Request ? input.url : input);
    counters.outbound++;
    if (url === 'https://api.resend.com/emails') {
      if (mail.hang) await mail.hang;
      if (mail.down) return new Response('{}', { status: 500 });
      mail.sent.push(JSON.parse(init.body));
      return new Response('{"id":"fixture-email"}', { status: 200 });
    }
    if (claims.refuse && url.includes('/ops/editor_alerts/')) return new Response('{"error":"refused"}', { status: 401 });
    if (url.startsWith('https://oauth2.googleapis.com/token')) {
      return new Response(JSON.stringify({ access_token: 'owner', expires_in: 3600 }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (url.startsWith('https://identitytoolkit.googleapis.com/')) {
      counters.identity++;
      const { idToken } = JSON.parse(init.body || '{}');
      const m = /^tok-(.+)$/.exec(idToken || '');
      return m
        ? new Response(JSON.stringify({ users: [{ localId: m[1], email: `${m[1]}@example.test` }] }), { status: 200 })
        : new Response(JSON.stringify({ error: { message: 'INVALID_ID_TOKEN' } }), { status: 400 });
    }
    if (url.startsWith('https://api.anthropic.com/')) return markerResponse(url, init);
    if (url.startsWith(FAKE)) {
      const u = new URL(url);
      const method = (init.method || 'GET').toUpperCase();
      if (method !== 'GET') counters.writes.push({ method, path: u.pathname, keys: method === 'PATCH' ? Object.keys(JSON.parse(init.body || '{}')) : [] });
      const target = `${EMU}${u.pathname}?ns=${NS}${u.search ? `&${u.search.slice(1)}` : ''}`;
      const headers = { ...(init.headers || {}), Authorization: 'Bearer owner' };
      const { signal, ...rest } = init;
      return realFetch(target, { ...rest, headers });
    }
    throw new Error(`harness: refused an outbound call to ${url}`);
  };
}
export function uninstall() { globalThis.fetch = realFetch; }

// ── the emulator, as admin ─────────────────────────────────────────────────────────────────
const H = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };
export async function get(path) { return (await realFetch(emu(path), { headers: H })).json(); }
export async function set(path, value) {
  const r = await realFetch(emu(path), { method: 'PUT', headers: H, body: JSON.stringify(value) });
  if (!r.ok) throw new Error(`emulator PUT ${path} ${r.status}`);
}
export async function patch(updates) {
  const r = await realFetch(emu(''), { method: 'PATCH', headers: H, body: JSON.stringify(updates) });
  if (!r.ok) throw new Error(`emulator PATCH ${r.status}`);
}
export async function wipe() { await set('', null); }

/** A Pages Function request, as Cloudflare would hand it over. */
export function request(path, { method = 'POST', body, token, ip = '203.0.113.9' } = {}) {
  const headers = { 'Content-Type': 'application/json', 'CF-Connecting-IP': ip };
  if (token) headers.Authorization = `Bearer ${token}`;
  return new Request(`https://calvaryscribblings.co.uk${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
}
export const context = (req, env = ENV) => {
  const pending = [];
  return { ctx: { request: req, env, waitUntil: (p) => pending.push(p) }, settle: () => Promise.allSettled(pending) };
};
