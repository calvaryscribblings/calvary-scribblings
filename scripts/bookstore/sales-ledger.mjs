// BOOKS-ACC-1 — THE BOOK STORE'S SALES LEDGER, for royalty statements. 27 Dec 2026.
//
//   node scripts/bookstore/sales-ledger.mjs                                    first sale → now
//   node scripts/bookstore/sales-ledger.mjs --from 2026-10-01 --to 2026-12-31  London dates, inclusive
//
// READ-ONLY. It reads bookstore_purchases, bookstore_titles, bookstore_publishers and
// bookstore_duplicate_payments, and writes nothing to the database. Two CSV files go to
// ~/calvary-private/royalties/, never the work tree:
//
//   ledger.csv      one row per sale
//   duplicates.csv  one row per payment filed under ruling 256
//
// NO IDENTITY. A reader's uid, name and email, and every payment reference, stop inside
// buildLedger(): they decide the `test` and `founder` flags and go no further. The terminal gets
// totals only. What counts as a sale is app/lib/bookstore/purchaseSource.js's to say, never this
// file's.
//
// WHAT THE RECORDS CANNOT SAY (the terminal repeats it with the totals):
//   · A purchase record is one per reader and title. Someone who was refunded and bought again has
//     one record, of the second payment; the first is only in Stripe or Paystack.
//   · A partial refund keeps the book and is not on the record: the row shows the full amount.
//   · A Paystack reference carries no test marker, so `test` reads "unmarked" on that rail.

import { chmodSync, mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { isComp, isFreeGrant, isSale } from '../../app/lib/bookstore/purchaseSource.js';
import { isFounder } from '../../app/lib/founders.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const NO_PUBLISHER = '(no publisher record)';

const LONDON = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
/** ms → { date: '2026-10-01', time: '09:30' } in London, or blanks. */
export function london(ms) {
  if (typeof ms !== 'number' || !Number.isFinite(ms)) return { date: '', time: '' };
  const p = Object.fromEntries(LONDON.formatToParts(ms).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}
const stamp = (ms) => { const { date, time } = london(ms); return date ? `${date} ${time}` : ''; };

// Every amount in the store is an integer of minor units, naira included (kobo).
export const major = (minor) => (Number.isInteger(minor) ? (minor / 100).toFixed(2) : '');

const REASONS = { refunded: 'refund', refund: 'refund', disputed: 'dispute', dispute: 'dispute' };
const reasonWord = (r) => (r ? REASONS[r] || 'other' : '');

/** Is any of these references a Stripe test-mode one? 'yes', 'no', or 'unmarked' (Paystack). */
function testFlag(refs) {
  const stripe = refs.filter((r) => /^(cs|pi)_/.test(r));
  if (stripe.some((r) => /^(cs|pi)_test/.test(r))) return 'yes';
  return stripe.some((r) => /^cs_live_/.test(r)) ? 'no' : 'unmarked';
}
const refsOf = (o) => ['stripeSessionId', 'stripePaymentIntent', 'paystackRef'].map((k) => o?.[k]).filter((v) => typeof v === 'string' && v);

const split = (doc) => (typeof doc?.salesSplit === 'number' ? doc.salesSplit : null);
const feeKeys = (o) => Object.keys(o || {}).filter((k) => /fee|net|balance|payout|settle/i.test(k));

/**
 * The four nodes → { sales, duplicates, counts, feeFields }. Pure. Nothing it returns holds a uid
 * or a payment reference.
 */
export function buildLedger({ purchases, titles, publishers, duplicates, from = '', to = '' }) {
  const counts = { comps: 0, free: 0, unclassified: 0, outsideRange: 0, undated: 0 };
  const fees = new Set();
  const inRange = (ms) => {
    const { date } = london(ms);
    if (!date) { counts.undated += 1; return true; }   // kept, and reported: never dropped in silence
    if ((from && date < from) || (to && date > to)) { counts.outsideRange += 1; return false; }
    return true;
  };
  const about = (titleId, rec) => {
    const t = titles?.[titleId] || null;
    const pub = (t?.publisherId && publishers?.[t.publisherId]) || null;
    const titleSplit = split(t), publisherSplit = split(pub);
    return {
      title: t?.title || rec?.title || titleId,
      catalogueNumber: Number.isInteger(t?.catalogueNumber) ? t.catalogueNumber : '',
      author: t?.author || '',
      publisher: pub?.name || NO_PUBLISHER,
      titleSplit, publisherSplit,
      splitDiffers: titleSplit !== null && publisherSplit !== null && Math.abs(titleSplit - publisherSplit) > 1e-9,
    };
  };

  const sales = [];
  for (const [uid, shelf] of Object.entries(purchases || {})) {
    for (const [titleId, rec] of Object.entries(shelf && typeof shelf === 'object' ? shelf : {})) {
      if (isComp(rec)) { counts.comps += 1; continue; }
      if (isFreeGrant(rec)) { counts.free += 1; continue; }
      if (!isSale(rec)) { counts.unclassified += 1; continue; }
      feeKeys(rec).forEach((k) => fees.add(k));
      if (!inRange(rec.purchasedAt)) continue;
      const revoked = rec.status === 'revoked';
      sales.push({
        at: rec.purchasedAt ?? 0,
        ...about(titleId, rec),
        rail: rec.paystackRef ? 'paystack' : 'stripe',
        currency: String(rec.currency || '').toUpperCase(),
        minor: Number.isInteger(rec.amount) ? rec.amount : null,
        status: ['active', 'revoked'].includes(rec.status) ? rec.status : 'unknown',
        revokedAt: revoked ? rec.revokedAt : null,
        revokedReason: revoked ? reasonWord(rec.revokedReason) : '',
        test: testFlag(refsOf(rec)),
        founder: isFounder(uid),
      });
    }
  }

  const dups = [];
  for (const [uid, byTitle] of Object.entries(duplicates || {})) {
    for (const [titleId, entries] of Object.entries(byTitle || {})) {
      for (const e of Object.values(entries || {})) {
        if (!e || typeof e !== 'object') continue;
        feeKeys(e).forEach((k) => fees.add(k));
        if (!inRange(e.receivedAt)) continue;
        dups.push({
          at: e.receivedAt ?? 0,
          ...about(titleId, e),
          rail: e.rail === 'paystack' ? 'paystack' : 'stripe',
          currency: String(e.currency || '').toUpperCase(),
          minor: Number.isInteger(e.amount) ? e.amount : null,
          refunded: e.status === 'refunded',
          // 'promoted': the first payment was refunded and the copy now stands on this one, so its
          // money is ALREADY a ledger row. Adding it again would pay the author twice.
          inLedger: e.status === 'promoted',
          test: testFlag(refsOf(e.refs)),
          founder: isFounder(uid),
        });
      }
    }
  }
  const byDate = (a, b) => a.at - b.at || a.title.localeCompare(b.title);
  return { sales: sales.sort(byDate), duplicates: dups.sort(byDate), counts, feeFields: [...fees].sort() };
}

const yes = (b) => (b ? 'yes' : 'no');
const csv = (head, rows) => [head, ...rows]
  .map((r) => r.map((v) => { const s = String(v ?? ''); return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(',')).join('\n') + '\n';

export const ledgerCsv = (sales) => csv(
  ['Date (London)', 'Time (London)', 'Title', 'Catalogue number', 'Author', 'Publisher', 'Title split', 'Publisher split',
    'Rail', 'Currency', 'Amount', 'Status', 'Revoked at (London)', 'Revoked reason', 'Test mode', 'Founder', 'Split differs'],
  sales.map((s) => [london(s.at || undefined).date, london(s.at || undefined).time, s.title, s.catalogueNumber, s.author, s.publisher, s.titleSplit, s.publisherSplit,
    s.rail, s.currency, major(s.minor), s.status, stamp(s.revokedAt), s.revokedReason, s.test, yes(s.founder), yes(s.splitDiffers)]),
);
export const duplicatesCsv = (dups) => csv(
  ['Date (London)', 'Title', 'Rail', 'Currency', 'Amount', 'Refunded', 'Already in the ledger', 'Test mode', 'Founder', 'Split differs'],
  dups.map((d) => [london(d.at || undefined).date, d.title, d.rail, d.currency, major(d.minor), yes(d.refunded), yes(d.inLedger), d.test, yes(d.founder), yes(d.splitDiffers)]),
);

/**
 * Totals by `key(sale)`. `gross` is every payment taken, refunded ones included; `revoked` is the
 * part of it since refunded or disputed. Test-mode rows moved no money and are in neither. Pure.
 */
export function totals(sales, key) {
  const out = new Map();
  for (const s of sales) {
    if (s.test === 'yes') continue;
    const k = key(s);
    if (!out.has(k)) out.set(k, { key: k, sample: s, titles: new Set(), units: 0, gross: {}, revoked: 0, revokedGross: {}, noAmount: 0 });
    const t = out.get(k);
    const add = (o) => { if (s.minor !== null) o[s.currency || '?'] = (o[s.currency || '?'] || 0) + s.minor; };
    t.titles.add(s.title); t.units += 1; add(t.gross);
    if (s.minor === null) t.noAmount += 1;
    if (s.status === 'revoked') { t.revoked += 1; add(t.revokedGross); }
  }
  return [...out.values()].sort((a, b) => a.key.localeCompare(b.key));
}

const sums = (o) => Object.entries(o).sort().map(([c, m]) => `${c} ${major(m)}`).join(' + ') || 'none';
const pct = (n) => (n === null ? 'none' : `${+(n * 100).toFixed(2)}%`);
const line = (t) => `${t.units} sold · gross ${sums(t.gross)} · revoked ${t.revoked}${t.revoked ? ` (${sums(t.revokedGross)})` : ''}${t.noAmount ? ` · ${t.noAmount} with no amount` : ''}`;

/** What the terminal gets: totals, and no row about any one reader. Pure. */
export function report({ sales, duplicates, counts, feeFields }) {
  const n = (f, list = sales) => list.filter(f).length;
  const out = ['PER TITLE'];
  for (const t of totals(sales, (s) => `${s.title} — ${s.publisher}`)) {
    out.push(`  ${t.key} · title split ${pct(t.sample.titleSplit)}, publisher split ${pct(t.sample.publisherSplit)}${t.sample.splitDiffers ? ' (DIFFERS)' : ''}`, `    ${line(t)}`);
  }
  out.push('', 'PER PUBLISHER');
  for (const t of totals(sales, (s) => s.publisher)) out.push(`  ${t.key} · ${t.titles.size} title(s) · ${line(t)}`);
  if (sales.length > 100) {
    out.push('', 'PER MONTH AND TITLE');
    for (const t of totals(sales, (s) => `${london(s.at || undefined).date.slice(0, 7) || 'undated'} ${s.title}`)) out.push(`  ${t.key} · ${line(t)}`);
  }
  out.push('',
    `ledger rows: ${sales.length} (test mode ${n((s) => s.test === 'yes')}, not in the totals; founder ${n((s) => s.founder)}; no test marker (Paystack) ${n((s) => s.test === 'unmarked')}; split differs ${n((s) => s.splitDiffers)})`,
    `duplicate payments: ${duplicates.length} (refunded ${n((d) => d.refunded, duplicates)}, already a ledger row ${n((d) => d.inLedger, duplicates)}, standing ${n((d) => !d.refunded && !d.inLedger, duplicates)})`,
    `left out: comps ${counts.comps}, free copies ${counts.free}, neither sale nor grant ${counts.unclassified}, outside the dates ${counts.outsideRange}; undated and kept ${counts.undated}`,
    `processor fee fields on the records: ${feeFields.length ? feeFields.join(', ') : 'none'}`,
    'not on the records: partial refunds, and a payment refunded before the same reader bought the title again');
  return out;
}

export function parseArgs(argv) {
  const opts = { from: '', to: '' };
  for (let i = 0; i < argv.length; i += 1) {
    const k = { '--from': 'from', '--to': 'to' }[argv[i]];
    if (!k) throw new Error('usage: sales-ledger.mjs [--from YYYY-MM-DD] [--to YYYY-MM-DD]');
    const v = argv[++i] || '';
    const d = new Date(`${v}T00:00:00Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(+d) || d.toISOString().slice(0, 10) !== v) throw new Error(`${argv[i - 1]} needs a real date, YYYY-MM-DD`);
    opts[k] = v;
  }
  if (opts.from && opts.to && opts.from > opts.to) throw new Error('--from is after --to');
  return opts;
}

async function main() {
  const range = parseArgs(process.argv.slice(2));
  const { cert, initializeApp } = await import('firebase-admin/app');
  const { getDatabase } = await import('firebase-admin/database');
  const { loadServiceAccount } = await import('../security/service-account.mjs');
  const { DB_URL, readOnlyDb } = await import('../safety/guard.mjs');
  initializeApp({ credential: cert(loadServiceAccount()), databaseURL: DB_URL });
  const db = readOnlyDb(getDatabase());   // any write throws
  const [purchases, titles, publishers, duplicates] = await Promise.all([
    db.ref('bookstore_purchases').get(), db.ref('bookstore_titles').get(),
    db.ref('bookstore_publishers').get(), db.ref('bookstore_duplicate_payments').get(),
  ]).then((s) => s.map((x) => x.val()));
  const ledger = buildLedger({ purchases, titles, publishers, duplicates, ...range });

  const dir = join(homedir(), 'calvary-private', 'royalties');
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (!relative(realpathSync(ROOT), realpathSync(dir)).startsWith('..')) throw new Error('the ledger folder is inside the work tree; refusing to write');
  for (const [name, body] of [['ledger.csv', ledgerCsv(ledger.sales)], ['duplicates.csv', duplicatesCsv(ledger.duplicates)]]) {
    writeFileSync(join(dir, name), body, { mode: 0o600 });
    chmodSync(join(dir, name), 0o600);
  }
  const first = ledger.sales.find((s) => s.at)?.at;
  console.log(`Sales from ${range.from || london(first).date || 'the start'} to ${range.to || `${stamp(Date.now())} (now)`}, London\n`);
  console.log(report(ledger).join('\n'));
  console.log(`\nwritten: ${dir}/ledger.csv and duplicates.csv`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  // An error's message only: a stack or a library's error object could carry more than it should.
  main().then(() => process.exit(0), (e) => { console.error(`sales-ledger failed: ${e.message}`); process.exit(1); });
}
