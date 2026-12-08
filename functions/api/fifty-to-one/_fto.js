// FTO-2.2 — what the Fifty to One Functions share: reading and writing the closed nodes with the
// service account, and the answers they give. The contract is docs/FIFTY-TO-ONE.md.
//
// Every node under fifty_to_one is closed to every client (database.rules.json), so these reads and
// writes use the service account's OAuth token over REST, which the rules do not bind. Responses are
// never cached anywhere: `Cache-Control: no-store`. Logs carry outcome codes only, never a uid.

import { dbBase, mintAccessToken, FIREBASE_TIMEOUT_MS } from '../bookstore/_lib.js';
import { FTO_PATHS } from '../../../app/lib/fiftyToOneEntry.js';
import { CAP } from '../../../app/lib/fiftyToOne.js';

export const MODES = Object.freeze(['auto', 'open', 'closed']);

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

/** What the public may know (ruling F9): the switch, and whether entries are full. Never a count. */
export const publicState = ({ control, tally }) => ({
  control: control.mode,
  full: tally.standing >= CAP || control.latched,
});
