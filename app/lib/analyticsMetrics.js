// Analytics computation — the SINGLE source of truth for /admin/analytics.
//
// Pure functions only: no Firebase, no DOM, and imports only from pure modules.
// This lets the exact same code run in two places and never diverge:
//   - app/admin/analytics/page.js  (client, computes from wholesale raw nodes)
//   - scripts/compute-metrics.mjs  (Node, reads via service account)
//
// The spine is `storyReads/{slug}/{readerId} = <ms>` — the engagement-gated,
// server-written read ledger that covers BOTH signed-in readers (keyed by uid)
// and signed-out readers (keyed by a persisted localStorage UUID). Signed-in
// activity nodes (comments, square_posts, quiz_submissions, userBadges, points
// history, open_pages) are unioned in so a signed-in user who comments but
// doesn't trip the read gate still counts as active.
//
// Honesty is the point of this file. Every derived metric here is either
// event-derived (storyReads + timestamped activity) or a plain count of a
// rules-scoped node. The world-writable counters (stories/hits, top_stories)
// are deliberately NOT used. Coverage caveats travel with each metric as UI
// labels defined in the page.

import { joinedAt } from './squareSafety.js';
import { normaliseTier } from './membership.js';
import { BUILT_IN } from './sources.js';

const DAY = 86400000;

// ---------------------------------------------------------------------------
// MKT-1 — who is left out, who is signed in, and when an account was made
// ---------------------------------------------------------------------------

// The live test reader (tests/live/test-reader.mjs). Its uid is only at ops/live_test_reader, which
// no browser can read, so the page knows it by its record: this name, and neither a handle nor an
// email, which every real reader's completed record has one of. A test holds the name to the harness's.
export const TEST_READER_NAME = 'Live test reader';
export function testReaderUids(users) {
  return Object.entries(users || {})
    .filter(([, u]) => u?.displayName === TEST_READER_NAME && !u.handle && !u.email)
    .map(([uid]) => uid);
}

/** The raw nodes without these accounts: keyed by uid, by slug then uid, or carrying authorUid. */
export function withoutReaders(raw, uids) {
  const out = new Set(uids);
  const keep = (node, test) => (node && typeof node === 'object' ? Object.fromEntries(Object.entries(node).filter(test)) : node);
  const byUid = (node) => keep(node, ([uid]) => !out.has(uid));
  const byAuthor = (node) => keep(node, ([, v]) => !out.has(v?.authorUid));
  const each = (node, f) => (node && typeof node === 'object' ? Object.fromEntries(Object.entries(node).map(([k, v]) => [k, f(v)])) : node);
  return {
    ...raw,
    users: byUid(raw.users), streaks: byUid(raw.streaks), submissions: byUid(raw.submissions),
    badges: byUid(raw.badges), points: byUid(raw.points),
    storyReads: each(raw.storyReads, byUid), comments: each(raw.comments, byAuthor),
    squarePosts: byAuthor(raw.squarePosts), openPages: byAuthor(raw.openPages),
  };
}

/** When the account was made: joinDate, then createdAt (ms), or null. */
export const accountMadeAt = joinedAt;

/** How many accounts carry neither date, and so are in no cohort and no activation figure. */
export const undatedAccounts = (users) => Object.values(users || {}).filter((u) => accountMadeAt(u) === null).length;

/**
 * Did this account read a story, ever? The ledger, or the reader's own list, which is older than
 * the ledger: an account from before it would otherwise look as if it had never read.
 */
export const hasRead = (uid, user, readerFirst) =>
  readerFirst[uid] != null || Object.keys(user?.readStories || {}).length > 0;

/** Members now, from users/{uid}/membership. A subscription only: a pass isn't on that field. */
export function countMembers(users) {
  const n = { gold: 0, platinum: 0 };
  for (const u of Object.values(users || {})) { const t = normaliseTier(u?.membership); if (t !== 'free') n[t]++; }
  return { ...n, total: n.gold + n.platinum };
}

/** story_clients/{day}/hit/{client__version…} → opens per platform, from `sinceDay` (YYYY-MM-DD) on. */
export function platformSplit(clients, sinceDay = '') {
  const n = { web: 0, ios: 0, android: 0, other: 0 };
  for (const [day, surfaces] of Object.entries(clients || {})) {
    if (day < sinceDay) continue;
    for (const [bucket, v] of Object.entries(surfaces?.hit || {})) {
      const client = bucket.split('__')[0].toLowerCase();
      if (client === 'key-verify') continue;             // scripts/security/verify-admin-key.mjs, not a reader
      const k = client === 'web' ? 'web' : client.includes('ios') ? 'ios' : client.includes('android') ? 'android' : 'other';
      n[k] += Number(v) || 0;
    }
  }
  return { ...n, total: n.web + n.ios + n.android + n.other };
}

// day 0 (1970-01-01) was a Thursday; subtract 3 so week buckets start Monday.
export function dayIndex(ms) { return Math.floor(ms / DAY); }
export function weekIndex(ms) { return Math.floor((dayIndex(ms) - 3) / 7); }

// storyReads entries are written by the Worker as a bare ms-epoch number
// (ServerValue.timestamp). Tolerate a defensive {at:<ms>} object too, in case
// the rule's `at`-child shape is ever wired to a client writer.
export function readLedgerTs(v) {
  if (v == null) return null;
  if (typeof v === 'number') return v;
  if (typeof v === 'object' && typeof v.at === 'number') return v.at;
  return null;
}

// ISO-ish "YYYY-Www" label for a week bucket, derived purely from the week
// index (no Date needed on the hot path — used only for display grouping).
export function weekLabel(wIdx) {
  // Anchor: weekIndex(0) covers the week containing 1970-01-05 (first Monday).
  const mondayMs = (wIdx * 7 + 3) * DAY;
  const d = new Date(mondayMs);
  const year = d.getUTCFullYear();
  // Rough ISO week number for display only.
  const jan1 = Date.UTC(year, 0, 1);
  const wk = Math.floor((mondayMs - jan1) / (7 * DAY)) + 1;
  return `${year}-W${String(Math.max(1, wk)).padStart(2, '0')}`;
}

// ---------------------------------------------------------------------------
// Activity extraction — flatten every timestamped node into (identity, ts)
// events, plus a per-identity sorted timestamp list for cohort/activation math.
// ---------------------------------------------------------------------------

function pushEvent(map, identity, ts) {
  if (!identity || typeof ts !== 'number' || !isFinite(ts)) return;
  (map[identity] ||= []).push(ts);
}

// Returns { byIdentity: {id: [ts,...]}, readerFirst: {readerId: firstTs}, isAccount(id) }.
// readerFirst is storyReads-only (used for anon cohorts + honest reads). isAccount says whether an
// identity is a signed-in reader: a users record, any signed-in activity, or a Firebase uid's shape
// (28 letters and digits; a device id is a UUID). An account with no profile record is still one.
export function extractActivity(raw) {
  const byIdentity = {};              // identity -> [ts]
  const readerFirst = {};             // readerId -> earliest storyReads ts
  const readsPerStory = {};           // slug -> Set(readerId)

  // storyReads — the spine. Covers signed-in (uid) and anon (UUID).
  if (raw.storyReads) {
    for (const [slug, readers] of Object.entries(raw.storyReads)) {
      if (!readers || typeof readers !== 'object') continue;
      for (const [readerId, v] of Object.entries(readers)) {
        const ts = readLedgerTs(v);
        if (ts == null) continue;
        pushEvent(byIdentity, readerId, ts);
        if (readerFirst[readerId] == null || ts < readerFirst[readerId]) readerFirst[readerId] = ts;
        (readsPerStory[slug] ||= new Set()).add(readerId);
      }
    }
  }

  const deviceOrUid = new Set(Object.keys(byIdentity));   // everything the ledger alone knows

  // Signed-in activity nodes (keyed by / carrying a uid) — union in.
  const ledgerEvents = Object.fromEntries(Object.entries(byIdentity).map(([id, t]) => [id, t.length]));
  if (raw.comments) {
    for (const bySlug of Object.values(raw.comments)) {
      if (!bySlug) continue;
      for (const c of Object.values(bySlug)) {
        if (c && typeof c.createdAt === 'number') pushEvent(byIdentity, c.authorUid, c.createdAt);
      }
    }
  }
  if (raw.squarePosts) {
    for (const p of Object.values(raw.squarePosts)) {
      if (p && typeof p.createdAt === 'number') pushEvent(byIdentity, p.authorUid, p.createdAt);
    }
  }
  if (raw.openPages) {
    for (const p of Object.values(raw.openPages)) {
      if (p && typeof p.createdAt === 'number') pushEvent(byIdentity, p.authorUid, p.createdAt);
    }
  }
  if (raw.submissions) {
    for (const [uid, bySlug] of Object.entries(raw.submissions)) {
      if (!bySlug) continue;
      for (const sub of Object.values(bySlug)) {
        if (sub && typeof sub.submittedAt === 'number') pushEvent(byIdentity, uid, sub.submittedAt);
      }
    }
  }
  if (raw.badges) {
    for (const [uid, byBadge] of Object.entries(raw.badges)) {
      if (!byBadge) continue;
      for (const b of Object.values(byBadge)) {
        if (b && typeof b.earnedAt === 'number') pushEvent(byIdentity, uid, b.earnedAt);
      }
    }
  }
  if (raw.points) {
    for (const [uid, rec] of Object.entries(raw.points)) {
      const hist = rec?.history;
      if (!hist) continue;
      for (const h of Object.values(hist)) {
        if (h && typeof h.createdAt === 'number') pushEvent(byIdentity, uid, h.createdAt);
      }
    }
  }
  // userStreaks.lastReadAt — the day of a signed-in reader's latest read, re-reads
  // included, which the ledger (one entry per story per reader) doesn't have. The
  // streak engine overwrites it, so it is at most ONE event per user: a floor for
  // DAU history, and exact for "active within a window".
  if (raw.streaks) {
    for (const [uid, st] of Object.entries(raw.streaks)) {
      if (st && typeof st.lastReadAt === 'number') pushEvent(byIdentity, uid, st.lastReadAt);
    }
  }

  for (const id of Object.keys(byIdentity)) byIdentity[id].sort((a, b) => a - b);
  const isAccount = (id) => !!raw.users?.[id] || !deviceOrUid.has(id)
    || byIdentity[id].length > ledgerEvents[id] || /^[A-Za-z0-9]{28}$/.test(id);
  return { byIdentity, readerFirst, readsPerStory, isAccount };
}

// ---------------------------------------------------------------------------
// DAU / WAU / MAU
// ---------------------------------------------------------------------------

export function computeActives(byIdentity, now, isAccount = () => true) {
  const perDay = {};                  // dayIndex -> Set(identity)
  const wau = new Set(), mau = new Set(), dau = new Set();
  const todayDay = dayIndex(now);
  for (const [id, times] of Object.entries(byIdentity)) {
    for (const ts of times) {
      const d = dayIndex(ts);
      (perDay[d] ||= new Set()).add(id);
      if (ts > now - 30 * DAY) mau.add(id);
      if (ts > now - 7 * DAY)  wau.add(id);
      if (d === todayDay)      dau.add(id);
    }
  }
  // 30-day line of distinct actives per day (index 29 = today).
  const line = new Array(30).fill(0);
  for (let i = 0; i < 30; i++) {
    const d = todayDay - (29 - i);
    line[i] = perDay[d] ? perDay[d].size : 0;
  }
  const last7 = line.slice(23);
  const avg7 = Math.round(last7.reduce((a, b) => a + b, 0) / 7);
  const signedIn = (set) => [...set].filter(isAccount).length;
  const wauIn = signedIn(wau), mauIn = signedIn(mau);
  return {
    dau: dau.size, wau: wau.size, mau: mau.size, line, avg7,
    wauIn, wauOut: wau.size - wauIn, mauIn, mauOut: mau.size - mauIn,
  };
}

// ---------------------------------------------------------------------------
// Cohort retention — W1..W4 relative to each identity's own start ts.
// wN denominator only counts members whose week-N window has fully elapsed.
// ---------------------------------------------------------------------------

function retentionRow(members, byIdentity, startOf, now) {
  // members: array of identities. startOf(id) -> start ts (signup / first read).
  const size = members.length;
  const num = [0, 0, 0, 0];       // active counts, W1..W4
  const den = [0, 0, 0, 0];       // members whose window elapsed
  for (const id of members) {
    const start = startOf(id);
    const times = byIdentity[id] || [];
    for (let w = 1; w <= 4; w++) {
      const lo = start + w * 7 * DAY;
      const hi = start + (w + 1) * 7 * DAY;
      if (now >= hi) den[w - 1]++;              // window fully elapsed
      if (times.some(t => t >= lo && t < hi)) num[w - 1]++;
    }
  }
  const pct = (i) => (den[i] > 0 ? num[i] / den[i] : null);
  return { size, w1: pct(0), w2: pct(1), w3: pct(2), w4: pct(3) };
}

export function computeCohorts(raw, activity, now, { maxRows = 10 } = {}) {
  const { byIdentity, readerFirst, isAccount } = activity;

  // Registered cohorts: bucket users by the week the account was made.
  const regBuckets = {};              // weekIdx -> [uid]
  const startReg = {};                // uid -> joinDate, else createdAt
  if (raw.users) {
    for (const [uid, u] of Object.entries(raw.users)) {
      const jd = accountMadeAt(u);
      if (jd === null) continue;                // counted by undatedAccounts, and said on the card
      startReg[uid] = jd;
      (regBuckets[weekIndex(jd)] ||= []).push(uid);
    }
  }
  const registered = Object.keys(regBuckets)
    .map(Number).sort((a, b) => b - a).slice(0, maxRows)
    .map(w => ({ label: weekLabel(w), ...retentionRow(regBuckets[w], byIdentity, id => startReg[id], now) }));

  // Anonymous cohorts: readerIds in storyReads that are NOT accounts,
  // bucketed by first-touch week. Anon identities only have storyReads events.
  const anonBuckets = {};
  const startAnon = {};
  for (const [readerId, firstTs] of Object.entries(readerFirst)) {
    if (isAccount(readerId)) continue;          // that's a signed-in reader
    startAnon[readerId] = firstTs;
    (anonBuckets[weekIndex(firstTs)] ||= []).push(readerId);
  }
  const anonymous = Object.keys(anonBuckets)
    .map(Number).sort((a, b) => b - a).slice(0, maxRows)
    .map(w => ({ label: weekLabel(w), ...retentionRow(anonBuckets[w], byIdentity, id => startAnon[id], now) }));

  return { registered, anonymous };
}

// ---------------------------------------------------------------------------
// Activation — accounts that have read a story, and how long the first read took.
// ---------------------------------------------------------------------------

export function computeActivation(raw, activity) {
  const { readerFirst } = activity;
  if (!raw.users) return null;
  let eligible = 0, activated = 0;
  const daysToFirst = [];
  for (const [uid, u] of Object.entries(raw.users)) {
    const jd = accountMadeAt(u);
    if (jd === null) continue;
    eligible++;
    if (hasRead(uid, u, readerFirst)) activated++;
    const first = readerFirst[uid];             // only the ledger has a date for it
    if (first != null && first >= jd) daysToFirst.push((first - jd) / DAY);
  }
  daysToFirst.sort((a, b) => a - b);
  const medianDays = daysToFirst.length
    ? Math.round(daysToFirst[Math.floor(daysToFirst.length / 2)] * 10) / 10
    : null;
  return { eligible, activated, rate: eligible ? activated / eligible : 0, medianDays };
}

// ---------------------------------------------------------------------------
// Honest unique reads per story — distinct readerIds in the storyReads ledger.
// ---------------------------------------------------------------------------

export function computeHonestReads(activity, titleFor, { top = 10 } = {}) {
  const { readsPerStory } = activity;
  const rows = Object.entries(readsPerStory)
    .map(([slug, set]) => ({ slug, title: titleFor(slug), readers: set.size }))
    .sort((a, b) => b.readers - a.readers);
  const total = rows.reduce((sum, r) => sum + r.readers, 0);
  return { rows: rows.slice(0, top), total, storyCount: rows.length };
}

// ---------------------------------------------------------------------------
// MKT-1 — new accounts by month: how many read, and how many were still active in week four.
// "Fourth week" is the cohort table's W4: days 28 to 34 after the account was made, and an account
// counts towards it only once that week is over.
// ---------------------------------------------------------------------------

export const londonMonth = (ms) => new Date(ms).toLocaleDateString('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit' }).slice(0, 7);

/** { due: the account's fourth week is over, active: it did something in it }. */
export function fourthWeek(madeAt, times, now) {
  const lo = madeAt + 28 * DAY, hi = madeAt + 35 * DAY;
  return { due: now >= hi, active: now >= hi && (times || []).some((t) => t >= lo && t < hi) };
}

export function monthlyAccounts(raw, activity, now, since = '') {
  const rows = {};
  for (const [uid, u] of Object.entries(raw.users || {})) {
    const made = accountMadeAt(u);
    if (made === null) continue;
    const month = londonMonth(made);
    if (month < since) continue;
    const r = (rows[month] ||= { month, accounts: 0, read: 0, due: 0, active: 0 });
    r.accounts++;
    if (hasRead(uid, u, activity.readerFirst)) r.read++;
    const w4 = fourthWeek(made, activity.byIdentity[uid], now);
    if (w4.due) r.due++;
    if (w4.active) r.active++;
  }
  return Object.values(rows).sort((a, b) => a.month.localeCompare(b.month));
}

// ---------------------------------------------------------------------------
// MKT-1 — the Sources card (app/lib/sources.js says what is kept).
// ---------------------------------------------------------------------------

/**
 * One row per label (made or built in), one per site, then the two lines about accounts with no record.
 * `raw` has already lost the founders and the live test reader (withoutReaders). There is no launch
 * date to keep in step: counting began with the first label made or the first record written.
 */
export function sourceRows(raw, activity, now) {
  const rows = new Map();
  const row = (kind, key) => {
    const id = `${kind}:${key}`;
    if (!rows.has(id)) rows.set(id, { id, kind, key, arrivals: kind === 'label' ? 0 : null, accounts: 0, read: 0, due: 0, active: 0, people: {} });
    return rows.get(id);
  };
  const records = raw.signupSources || {};
  for (const l of [...BUILT_IN, ...Object.keys(raw.sourceLabels || {})]) row('label', l);
  for (const [l, days] of Object.entries(raw.arrivals || {})) row('label', l).arrivals = Object.values(days || {}).reduce((n, v) => n + (Number(v) || 0), 0);
  const starts = [...Object.values(raw.sourceLabels || {}), ...Object.values(records)].map((r) => r?.at).filter(Number.isFinite);
  const began = starts.length ? Math.min(...starts) : Infinity;
  row('before', ''); row('none', '');
  for (const [uid, u] of Object.entries(raw.users || {})) {
    const rec = records[uid], made = accountMadeAt(u);
    const r = rec?.label ? row('label', rec.label) : rec?.site ? row('site', rec.site) : made !== null && made >= began ? row('none', '') : row('before', '');
    r.accounts++; r.people[uid] = u;
    if (hasRead(uid, u, activity.readerFirst)) r.read++;
    if (made === null) continue;
    const w4 = fourthWeek(made, activity.byIdentity[uid], now);
    if (w4.due) r.due++;
    if (w4.active) r.active++;
  }
  const order = { label: 0, site: 1, none: 2, before: 3 };
  return [...rows.values()]
    .map(({ people, ...r }) => ({ ...r, members: countMembers(people).total }))
    .sort((a, b) => order[a.kind] - order[b.kind] || (b.arrivals ?? 0) - (a.arrivals ?? 0) || b.accounts - a.accounts || a.key.localeCompare(b.key));
}
