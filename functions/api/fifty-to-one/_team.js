// FTO-2.4b — who is asking, and what they may see (Ikenna's rulings, 9 Dec 2026):
//
//   · FOUNDERS see the entries WITHOUT names: number, title, word count, time received, country,
//     the confirmation email's state, eligibility; they download synopses and manuscripts; they
//     work the switch; they grant and remove the names keeper. Founders are never the keeper.
//   · THE NAMES KEEPER, one non-judging person granted by a founder, sees the same list WITH names
//     (full name, pen name, email) and the eligibility controls. She can't work the switch or
//     download anything. Every view of names is logged.
//   · Everyone else: 403.
//
// THE ACCESS LOG (fifty_to_one/access_log/{push id}): { at, by: uid, action, target? }. Grants,
// removals, views of names, eligibility changes and downloads. Uids and times only: never a name,
// an email or a title. Logs to the console carry outcome codes only.

import { lookupUser, dbBase, importSigningKey, bytesToHex, mintAccessToken, SCOPES, FIREBASE_TIMEOUT_MS } from '../bookstore/_lib.js';
import { isFounder } from '../../../app/lib/founders.js';
import { isId } from '../../../app/lib/ids.js';
import { ENTRIES_BUCKET, KEEPER_PATHS } from '../../../app/lib/fiftyToOneEntry.js';
import { readPath } from './_fto.js';

/** { uid, role: 'founder' | 'keeper' | null } for the request's ID token, or null when signed out. */
export async function whoIsAsking(request, env, token) {
  const auth = request.headers.get('authorization') ?? '';
  const idToken = auth.startsWith('Bearer ') ? auth.slice(7) : null;
  const me = idToken ? await lookupUser(idToken, env.NEXT_PUBLIC_FIREBASE_API_KEY).catch(() => null) : null;
  const uid = me?.localId;
  if (!uid || !isId('uid', uid)) return null;
  if (isFounder(uid)) return { uid, role: 'founder' };
  const keeper = (await readPath(env, token, KEEPER_PATHS.keeper(uid))).value;
  return { uid, role: keeper && typeof keeper === 'object' && keeper.grantedAt ? 'keeper' : null };
}

/** Add one line to the access log. Never throws: a log that can't be written is reported, not fatal… */
export async function logAccess(env, token, { by, action, target = null, at = Date.now() }) {
  const line = { at, by, action, ...(target ? { target } : {}) };
  try {
    const res = await fetch(`${dbBase(env)}/${KEEPER_PATHS.log}.json`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(line),
      signal: AbortSignal.timeout(FIREBASE_TIMEOUT_MS),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/** A service token that can also look accounts up by email (Identity Toolkit, as admin). */
export async function serviceTokenWithAuth(env) {
  if (!env.FIREBASE_CLIENT_EMAIL || !env.FIREBASE_PRIVATE_KEY) throw new Error('not_configured');
  return mintAccessToken(env.FIREBASE_CLIENT_EMAIL, env.FIREBASE_PRIVATE_KEY, `${SCOPES} https://www.googleapis.com/auth/identitytoolkit`);
}

/** FTO-3.2 — the account with this email: { uid, emailVerified }, or null. The email is dropped. */
export async function accountForEmail(authToken, email) {
  const res = await fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
    body: JSON.stringify({ email: [email] }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`lookup_${res.status}`);
  const u = (await res.json())?.users?.[0];
  return u?.localId && isId('uid', u.localId) ? { uid: u.localId, emailVerified: u.emailVerified === true } : null;
}

/** The uid of the account with this email, or null. The email is used for the lookup and dropped. */
export async function uidForEmail(authToken, email) {
  const res = await fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
    body: JSON.stringify({ email: [email] }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`lookup_${res.status}`);
  const u = (await res.json())?.users?.[0];
  return u?.localId && isId('uid', u.localId) ? u.localId : null;
}

// ── signed downloads (founders only) ────────────────────────────────────────────────────────
// A GCS V4 signed GET, as functions/api/bookstore/_lib.js signGetUrl, with one addition: a signed
// response-content-disposition, so the file saves as "F2O-007-manuscript.docx" and never under the
// name the writer gave it (which often holds their own). 60 seconds.
const HOST = 'storage.googleapis.com';
const rfc3986 = (s) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
const encodePath = (p) => p.split('/').map(rfc3986).join('/');
async function sha256Hex(text) {
  return bytesToHex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))));
}

export async function signDownload({ objectPath, filename, clientEmail, privateKeyPem, expiresSeconds = 60, now = Date.now() }) {
  const stamp = new Date(now).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  const scope = `${stamp.slice(0, 8)}/auto/storage/goog4_request`;
  const uri = `/${encodePath(ENTRIES_BUCKET)}/${encodePath(objectPath)}`;
  const params = {
    'X-Goog-Algorithm': 'GOOG4-RSA-SHA256',
    'X-Goog-Credential': `${clientEmail}/${scope}`,
    'X-Goog-Date': stamp,
    'X-Goog-Expires': String(expiresSeconds),
    'X-Goog-SignedHeaders': 'host',
    'response-content-disposition': `attachment; filename="${filename}"`,
  };
  const query = Object.keys(params).sort().map((k) => `${rfc3986(k)}=${rfc3986(params[k])}`).join('&');
  const canonical = ['GET', uri, query, `host:${HOST}\n`, 'host', 'UNSIGNED-PAYLOAD'].join('\n');
  const toSign = ['GOOG4-RSA-SHA256', stamp, scope, await sha256Hex(canonical)].join('\n');
  const key = await importSigningKey(privateKeyPem);
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(toSign));
  return { url: `https://${HOST}${uri}?${query}&X-Goog-Signature=${bytesToHex(new Uint8Array(sig))}`, expiresAt: now + expiresSeconds * 1000 };
}

/** The object's current generation in the entries bucket, or null when it's gone. */
export async function objectGeneration(storageToken, objectPath) {
  const res = await fetch(`https://${HOST}/storage/v1/b/${encodeURIComponent(ENTRIES_BUCKET)}/o/${encodeURIComponent(objectPath)}?fields=generation`, {
    headers: { Authorization: `Bearer ${storageToken}` }, signal: AbortSignal.timeout(10_000),
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`meta_${res.status}`);
  return String((await res.json()).generation ?? '');
}
