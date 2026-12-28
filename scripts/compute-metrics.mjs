// The reader figures from the live database, through the SAME module /admin/analytics uses
// (app/lib/analyticsMetrics.js), so the two agree.
//
//   node scripts/compute-metrics.mjs [--since 2026-07]
//
// READ-ONLY: every handle is wrapped in readOnlyDb(), which throws on a write. It prints COUNTS
// ONLY (MKT-1): no name, address, uid or title. The founders and the live test reader are left out.

import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { cert, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getDatabase } from 'firebase-admin/database';
import { loadServiceAccount } from './security/service-account.mjs';
import { DB_URL, readOnlyDb } from './safety/guard.mjs';
import { FOUNDER_UIDS } from '../app/lib/founders.js';
import {
  computeActives, countMembers, extractActivity, monthlyAccounts, testReaderUids, undatedAccounts, withoutReaders,
} from '../app/lib/analyticsMetrics.js';

const NODES = {
  storyReads: 'storyReads', users: 'users', streaks: 'userStreaks', submissions: 'quiz_submissions', badges: 'userBadges',
  points: 'points', comments: 'comments', squarePosts: 'square_posts', openPages: 'open_pages',
};
const clean = (e) => String(e || '').trim().toLowerCase();

/** Active newsletter addresses, each once, and how many are an account's. Pure. */
export function newsletterCounts(subscribers, accountEmails) {
  const active = new Set(Object.values(subscribers || {}).filter((r) => r?.status !== 'unsubscribed').map((r) => clean(r?.email)).filter(Boolean));
  const mine = new Set([...accountEmails].map(clean));
  return { active: active.size, withAccount: [...active].filter((e) => mine.has(e)).length };
}

const pct = (n, d) => (d ? `${Math.round((100 * n) / d)}% (${n} of ${d})` : 'none due yet');

export function lines({ raw, subscribers, emails, now, since }) {
  const act = extractActivity(raw);
  const a = computeActives(act.byIdentity, now, act.isAccount);
  const m = countMembers(raw.users);
  const n = newsletterCounts(subscribers, emails);
  return [
    `accounts                ${Object.keys(raw.users || {}).length}  (${undatedAccounts(raw.users)} with neither joinDate nor createdAt)`,
    `active, last 7 days     ${a.wau}  (${a.wauIn} signed in, ${a.wauOut} signed out)`,
    `active, last 30 days    ${a.mau}  (${a.mauIn} signed in, ${a.mauOut} signed out)`,
    `members now             ${m.total}  (${m.gold} Gold, ${m.platinum} Platinum)`,
    `newsletter addresses    ${n.active}  (${n.withAccount} belong to an account)`,
    `new accounts by month   accounts · read a story · active in the fourth week`,
    ...monthlyAccounts(raw, act, now, since).map((r) => `  ${r.month}  ${r.accounts} · ${pct(r.read, r.accounts)} · ${pct(r.active, r.due)}`),
  ];
}

async function main() {
  const at = process.argv.indexOf('--since');
  const since = at > 0 ? process.argv[at + 1] : '';
  if (since && !/^\d{4}-\d{2}$/.test(since)) throw new Error('--since needs YYYY-MM');
  const app = initializeApp({ credential: cert(loadServiceAccount()), databaseURL: DB_URL });
  const db = readOnlyDb(getDatabase(app));
  const read = async (p) => (await db.ref(p).get()).val();
  const keys = Object.keys(NODES);
  const [tester, subscribers, ...vals] = await Promise.all([read('ops/live_test_reader/uid'), read('subscribers'), ...keys.map((k) => read(NODES[k]))]);
  const all = Object.fromEntries(keys.map((k, i) => [k, vals[i]]));
  // The page can't read the tester's uid, so it goes by the record. Say so if the two ever disagree.
  if (tester && all.users?.[tester] && !testReaderUids(all.users).includes(tester)) console.warn('! the page would not recognise the live test reader');
  const emails = new Set();
  for (let page; ;) {
    const r = await getAuth(app).listUsers(1000, page);
    r.users.forEach((u) => { if (u.email && !FOUNDER_UIDS.includes(u.uid) && u.uid !== tester) emails.add(u.email); });
    if (!(page = r.pageToken)) break;
  }
  const raw = withoutReaders(all, [...FOUNDER_UIDS, tester, ...testReaderUids(all.users)].filter(Boolean));
  console.log(lines({ raw, subscribers, emails, now: Date.now(), since }).join('\n'));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then(() => process.exit(0), (e) => { console.error(`compute-metrics failed: ${e.message}`); process.exit(1); });
}
