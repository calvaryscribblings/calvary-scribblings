// MKT-1 — POST /api/arrive { via }: someone opened a link that carries a label.
//
// It adds one to arrivals/{label}/{day} and keeps nothing else: no address, no account, no page. Only
// 'share', 'gift' and the labels a founder made (source_labels) count; anything else writes nothing and
// is answered { known: false }, so the page drops it too. Link-preview fetchers are not people.
//
// The limiter comes before any read or write, as it does in hit.js, and with hit.js's caps: the same
// visitors, arriving no more often than they open stories. (The limiter holds the caller's address in
// its own node for the length of its window, as it does for every endpoint; it is never beside a label.)
import { json, dbBase, mintAccessToken, FIREBASE_TIMEOUT_MS } from './bookstore/_lib.js';
import { consume, limitResponse, clientIp, capFromEnv } from './_ratelimit.js';
import { utcDayKey } from './_ledger.js';
import { BUILT_IN, isLabel, isRobot } from '../../app/lib/sources.js';

export async function onRequestPost(context) {
  const { request, env } = context;
  let via;
  try { via = (await request.json())?.via; } catch { via = null; }
  if (!isLabel(via)) return json({ known: false, counted: false }, 400);
  if (isRobot(request.headers.get('User-Agent'))) return json({ counted: false });

  const ip = clientIp(request);
  if (!ip) return json({ counted: false }, 429);
  const verdict = await consume(context, [
    { scope: 'arrive', period: 'minute', id: ip, logAs: 'ip', limit: capFromEnv(env, 'ARRIVE_IP_MINUTE_CAP', 30) },
    { scope: 'arrive', period: 'day', id: ip, logAs: 'ip', limit: capFromEnv(env, 'ARRIVE_IP_DAY_CAP', 500) },
    { scope: 'arrive', period: 'minute', limit: capFromEnv(env, 'ARRIVE_GLOBAL_MINUTE_CAP', 300) },
    { scope: 'arrive', period: 'day', limit: capFromEnv(env, 'ARRIVE_GLOBAL_DAY_CAP', 5000) },
  ]);
  if (!verdict.ok) return limitResponse(verdict);

  try {
    const token = await mintAccessToken(env.FIREBASE_CLIENT_EMAIL, (env.FIREBASE_PRIVATE_KEY ?? '').replace(/\\n/g, '\n'));
    const ask = async (path, init = {}) => {
      const res = await fetch(`${dbBase(env)}/${path}`, { ...init, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(FIREBASE_TIMEOUT_MS) });
      if (!res.ok) throw new Error(`database ${res.status}`);
      return res.json();
    };
    if (!BUILT_IN.includes(via) && (await ask(`source_labels/${via}.json?shallow=true`)) === null) return json({ known: false, counted: false });
    await ask(`arrivals/${via}/${utcDayKey()}.json`, { method: 'PUT', body: JSON.stringify({ '.sv': { increment: 1 } }) });
    return json({ known: true, counted: true });
  } catch (e) {
    console.error('[arrive] not counted:', e?.name === 'TimeoutError' ? 'timed out' : e?.message);
    return json({ counted: false }, 503);
  }
}
