// BOOKS-ACC-1 — the sales ledger's logic, over invented records only. No network, no database.
//
//   node --test tests/bookstore/sales-ledger.test.mjs          (part of npm run test:purchases)

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { buildLedger, duplicatesCsv, ledgerCsv, london, parseArgs, report, totals } from '../../scripts/bookstore/sales-ledger.mjs';
import { FOUNDER_UIDS } from '../../app/lib/founders.js';
import { buildDuplicateEntry, promotionUpdates } from '../../functions/api/bookstore/_duplicates.js';

const at = (iso) => Date.parse(iso);
const UIDS = ['uidInventedReaderOne', 'uidInventedReaderTwo', 'uidInventedReaderThree', 'uidInventedReaderFour'];
const [ONE, TWO, THREE, FOUR] = UIDS;

const titles = {
  'glass-harbour': { title: 'Glass Harbour', author: 'Invented Author, Jr', publisherId: 'lantern', catalogueNumber: 91 },
  'paper-moor': { title: 'Paper Moor', author: 'Another Invention', publisherId: 'lantern', catalogueNumber: 92, salesSplit: 0.5 },
  'tin-orchard': { title: 'Tin Orchard', author: 'Third Invention', publisherId: 'kiln', catalogueNumber: 93, salesSplit: 0.7 },
};
const publishers = { lantern: { name: 'Lantern Invented Press', salesSplit: 0.6 }, kiln: { name: 'Kiln Invented Books', salesSplit: 0.7 } };
const stripe = (n, o = {}) => ({ status: 'active', amount: 499, currency: 'gbp', stripeSessionId: `cs_live_secret${n}`, stripePaymentIntent: `pi_secret${n}`, purchasedAt: at('2026-10-05T09:00:00Z'), buyerEmail: `reader${n}@example.test`, displayName: `Hidden Reader${n}`, ...o });
const paystack = (n, o = {}) => ({ status: 'active', amount: 450000, currency: 'NGN', paystackRef: `book.secret${n}.x`, purchasedAt: at('2026-10-06T09:00:00Z'), ...o });

const purchases = {
  [ONE]: {
    'glass-harbour': stripe(1),
    'paper-moor': paystack(2),
    'tin-orchard': { status: 'active', source: 'comp', purchasedAt: at('2026-10-01T09:00:00Z') },
  },
  [TWO]: {
    'glass-harbour': stripe(3, { status: 'revoked', revokedAt: at('2026-10-09T10:30:00Z'), revokedReason: 'refunded' }),
    'paper-moor': stripe(4, { status: 'revoked', revokedAt: at('2026-11-09T10:30:00Z'), revokedReason: 'disputed' }),
    'tin-orchard': { status: 'active', rail: 'free', freeRef: 'free_secret', amount: 0, currency: 'gbp', purchasedAt: at('2026-10-02T09:00:00Z') },
  },
  [THREE]: { 'glass-harbour': stripe(5, { stripeSessionId: 'cs_test_secret5', amount: 9900 }), 'gone-title': stripe(6, { title: 'Gone Title' }) },
  [FOUR]: { 'tin-orchard': { status: 'active', purchasedAt: 5 } },
  [FOUNDER_UIDS[0]]: { 'tin-orchard': stripe(7, { currency: 'usd', amount: 699 }) },
};
const entry = (n, o = {}) => ({ ...buildDuplicateEntry({ rail: 'stripe', uid: ONE, titleId: 'glass-harbour', amount: 499, currency: 'gbp', title: 'Glass Harbour', refs: { stripeSessionId: `cs_live_dup${n}`, stripePaymentIntent: `pi_dup${n}` } }), receivedAt: at('2026-10-07T09:00:00Z'), ...o });
const duplicates = {
  [ONE]: { 'glass-harbour': { stripe_cs_live_dup1: entry(1), stripe_cs_live_dup2: entry(2, { status: 'refunded', refundedAt: 1, refundReason: 'refunded' }) } },
};
const L = buildLedger({ purchases, titles, publishers, duplicates });
const row = (title, f = () => true) => L.sales.filter((s) => s.title === title && f(s));
const by = (list, k) => totals(list, (s) => s.publisher).find((t) => t.key === k);

describe('what is a sale', () => {
  test('both rails land; a comp, a free copy and a record with no payment do not', () => {
    assert.equal(L.sales.length, 7);
    assert.deepEqual(L.counts, { comps: 1, free: 1, unclassified: 1, outsideRange: 0, undated: 0 });
    assert.deepEqual(row('Paper Moor').map((s) => [s.rail, s.currency, s.minor, s.status]), [['stripe', 'GBP', 499, 'revoked'], ['paystack', 'NGN', 450000, 'active']]);
  });

  test('a refund and a dispute stay as rows, with when and why', () => {
    const [refund] = row('Glass Harbour', (s) => s.status === 'revoked');
    const [dispute] = row('Paper Moor', (s) => s.status === 'revoked');
    assert.equal(refund.revokedReason, 'refund');
    assert.equal(dispute.revokedReason, 'dispute');
    assert.match(ledgerCsv(L.sales), /revoked,2026-10-09 11:30,refund/, 'London time, an hour on from UTC in October');
    assert.match(ledgerCsv(L.sales), /revoked,2026-11-09 10:30,dispute/);
  });

  test('flags: test mode, founder, and a split that differs; Paystack cannot say', () => {
    assert.equal(row('Glass Harbour', (s) => s.test === 'yes').length, 1);
    assert.equal(row('Paper Moor', (s) => s.rail === 'paystack')[0].test, 'unmarked');
    assert.deepEqual(L.sales.filter((s) => s.founder).map((s) => s.title), ['Tin Orchard']);
    assert.deepEqual([...new Set(L.sales.filter((s) => s.splitDiffers).map((s) => s.title))], ['Paper Moor'], '0.5 against 0.6; equal splits and a title with none do not differ');
  });

  test('a title deleted since keeps its sale, under no publisher', () => {
    assert.equal(row('Gone Title')[0].publisher, '(no publisher record)');
  });
});

describe('the totals', () => {
  test('gross holds the refunded payments, says so, and never mixes currencies', () => {
    const t = by(L.sales, 'Lantern Invented Press');
    assert.equal(t.units, 4, 'the test-mode sale moved no money and is not one of them');
    assert.deepEqual(t.gross, { GBP: 1497, NGN: 450000 });
    assert.equal(t.revoked, 2);
    assert.deepEqual(t.revokedGross, { GBP: 998 });
    assert.equal(t.titles.size, 2);
  });

  test('amounts are major units, naira included', () => {
    assert.match(ledgerCsv(L.sales), /paystack,NGN,4500\.00,active/);
    assert.match(ledgerCsv(L.sales), /"Invented Author, Jr"/);
  });
});

describe('duplicates', () => {
  test('one standing and one refunded, each a row, neither in the ledger', () => {
    assert.deepEqual(L.duplicates.map((d) => [d.refunded, d.inLedger]).sort(), [[false, false], [true, false]]);
    assert.equal(duplicatesCsv(L.duplicates).trim().split('\n').length, 3);
  });

  test('a copy moved onto its duplicate is counted once: the row says the ledger already holds it', () => {
    // built by the webhook's own code, so a change in what it writes reaches this test
    const existing = stripe(8, { title: 'Glass Harbour' });
    const e = entry(9, { amount: 550 });
    const up = promotionUpdates({ uid: ONE, titleId: 'glass-harbour', existing, key: 'stripe_cs_live_dup9', entry: e, reason: 'refunded', now: 9 });
    const P = `bookstore_purchases/${ONE}/glass-harbour/`, D = `bookstore_duplicate_payments/${ONE}/glass-harbour/`;
    const rec = { ...existing }, dup = { stripe_cs_live_dup9: { ...e } };
    for (const [path, v] of Object.entries(up)) {
      if (path.startsWith(P)) rec[path.slice(P.length)] = v;
      else { const [k, f] = path.slice(D.length).split('/'); if (f) dup[k][f] = v; else dup[k] = v; }
    }
    const l = buildLedger({ purchases: { [ONE]: { 'glass-harbour': rec } }, titles, publishers, duplicates: { [ONE]: { 'glass-harbour': dup } } });
    assert.deepEqual(l.sales.map((s) => [s.minor, s.status]), [[550, 'active']]);
    assert.deepEqual(l.duplicates.map((d) => [d.minor, d.refunded, d.inLedger]), [[499, true, false], [550, false, true]]);
  });
});

describe('the dates', () => {
  test('--from and --to are London days, inclusive at both ends', () => {
    const p = { [ONE]: {
      'glass-harbour': stripe(1, { purchasedAt: at('2026-09-29T23:00:00Z') }),   // 00:00 on the 30th
      'paper-moor': stripe(2, { purchasedAt: at('2026-10-31T23:59:59Z') }),
      'tin-orchard': stripe(3, { purchasedAt: at('2026-09-29T22:59:59Z') }),     // 23:59 on the 29th
    } };
    const l = buildLedger({ purchases: p, titles, publishers, duplicates: null, from: '2026-09-30', to: '2026-10-31' });
    assert.deepEqual(l.sales.map((s) => s.title), ['Glass Harbour', 'Paper Moor']);
    assert.equal(l.counts.outsideRange, 1);
    assert.deepEqual(london(at('2026-09-29T23:00:00Z')), { date: '2026-09-30', time: '00:00' });
  });

  test('a sale with no date is kept and counted, never dropped', () => {
    const l = buildLedger({ purchases: { [ONE]: { 'glass-harbour': stripe(1, { purchasedAt: null }) } }, titles, publishers, from: '2026-10-01' });
    assert.equal(l.sales.length, 1);
    assert.equal(l.counts.undated, 1);
  });

  test('a date that is not one is refused', () => {
    assert.deepEqual(parseArgs(['--from', '2026-10-01']), { from: '2026-10-01', to: '' });
    for (const a of [['--from', '2026-02-30'], ['--to'], ['--apply'], ['--from', '2026-12-01', '--to', '2026-11-01']]) assert.throws(() => parseArgs(a));
  });
});

test('fee fields: none is said, and one on a record is named', () => {
  assert.deepEqual(L.feeFields, []);
  assert.match(report(L).join('\n'), /processor fee fields on the records: none/);
  assert.deepEqual(buildLedger({ purchases: { [ONE]: { 'glass-harbour': stripe(1, { stripeFee: 34 }) } }, titles, publishers }).feeFields, ['stripeFee']);
});

test('NO IDENTIFIER reaches the CSVs, the terminal, or the rows they are made from', () => {
  const everything = [ledgerCsv(L.sales), duplicatesCsv(L.duplicates), report(L).join('\n'), JSON.stringify(L)].join('\n');
  for (const id of [...UIDS, ...FOUNDER_UIDS]) assert.ok(!everything.includes(id), 'a uid');
  assert.doesNotMatch(everything, /secret|cs_live|cs_test|pi_|_dup|@|Hidden Reader/, 'a payment reference, an email or a name');
});

test('the terminal is totals only: no row, no time of day for a sale', () => {
  assert.doesNotMatch(report(L).join('\n'), /\d{2}:\d{2}|2026-/);
});

test('the script holds a read-only handle and calls no payment provider', () => {
  const src = readFileSync('scripts/bookstore/sales-ledger.mjs', 'utf8');
  assert.match(src, /readOnlyDb\(getDatabase\(\)\)/);
  assert.doesNotMatch(src, /openGuard|--apply|api\.stripe|api\.paystack|fetch\(/);
});
