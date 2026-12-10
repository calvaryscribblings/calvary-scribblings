// FTO-2.4a — call /api/fifty-to-one/mail-tick: retry the Fifty to One confirmations that failed.
//
//   node scripts/fifty-to-one/mail-tick.mjs
//
// Run by .github/workflows/proofs-mail.yml every 15 minutes, after the writer emails, with the same
// ops token (a service-account-signed JWT, no new secret). Calls again while the tick answers
// more: true. Prints counts only: Actions logs are public (W12), and log-guard checks them.
// Writes nothing itself: the Function does, through its exactly-once ledger.

import { pathToFileURL } from 'node:url';
import { readServiceAccountFile, readSaKeySecret } from '../security/service-account.mjs';
import { opsToken } from '../launch-check.mjs';

export const SITE = process.env.SITE_URL || 'https://calvaryscribblings.co.uk';
const KEYS = ['due', 'retried', 'sent', 'failed', 'gaveUp', 'raced', 'more'];
export const MAX_CALLS = 20;
const one = (j, keys) => keys.map((k) => `${k}=${typeof j?.[k] === 'number' || typeof j?.[k] === 'boolean' ? j[k] : '?'}`).join(' ');
// FTO-2.7: the ineligibility emails' counts too (counts only, as ever).
// FTO-3.5: and the judges' emails' (counts only: never an address, a name or an entry number).
export const countsLine = (j) => `${one(j, KEYS)} ineligible: ${one(j?.ineligible, ['due', 'retried', 'sent', 'failed', 'gaveUp', 'superseded', 'raced'])} judges: ${j?.judges?.failedRun ? 'run=failed' : one(j?.judges, ['planned', 'due', 'sent', 'failed', 'gaveUp', 'void', 'raced'])}`;

function serviceAccount() {
  if (process.env.PROOFS_SERVICE_ACCOUNT) return readServiceAccountFile(process.env.PROOFS_SERVICE_ACCOUNT);
  if (process.env.FIREBASE_SA_KEY) return readSaKeySecret(process.env.FIREBASE_SA_KEY);
  return readServiceAccountFile('serviceAccountKey.json');
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const sa = serviceAccount();
  let ok = true;
  for (let call = 1; call <= MAX_CALLS; call++) {
    const res = await fetch(`${SITE}/api/fifty-to-one/mail-tick`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', Authorization: `Bearer ${opsToken(sa)}` },
      body: '{}',
    }).catch(() => null);
    const j = res ? await res.json().catch(() => ({})) : {};
    console.log(`[fifty-to-one-mail] call ${call} HTTP ${res ? res.status : 'unreachable'} ${countsLine(j)}`);
    if (!res || !res.ok) { ok = false; break; }
    if (j.more !== true) break;
  }
  if (!ok) process.exit(1);
}
