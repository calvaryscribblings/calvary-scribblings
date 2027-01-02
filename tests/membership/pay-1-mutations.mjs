// PAY-1 — the mutants: one for each rule in finding a new naira member, and each must turn the suite red.
//
//   node tests/membership/pay-1-mutations.mjs [--only=A1,B1]
import { runMutants } from '../quiz/mutations-lib.mjs';

const suite = [process.execPath, ['--test', 'tests/membership/w3-money.test.mjs', 'tests/membership/paystack-rail.test.mjs']];
const P = 'functions/api/membership/_paystack.js', W = 'functions/api/membership/_membership.js';
const m = (id, name, from, to, file = P) => ({ id, name, file, from, to, suite });

const mutants = [
  m('A1', 'the payments are never asked for', "return uid ? { uid, via: 'transaction_reference' } : { uid: null, via: null };", 'return { uid: null, via: null };'),
  m('A2', 'another tier’s reference counts', ' && ref.tier === plan.tier', ''),
  m('A3', 'another interval’s reference counts', ' && ref.interval === plan.interval', ''),
  m('A4', 'two readers: the first will do', 'readers.size === 1 ?', 'readers.size ?'),
  m('A5', 'a failed payment counts', "ref && t.status === 'success'", 'ref'),
  m('A6', 'another customer’s payment counts', ' && t.customer?.id === customerId', ''),
  m('A7', 'any reference with a reader in it counts, a book’s too', 'const ref = parseMembershipReference(t?.reference);', "const b = /^[a-z]+\\.(\\w+)\\./.exec(t?.reference || ''); const ref = parseMembershipReference(t?.reference) || (b && { uid: b[1], tier: plan.tier, interval: plan.interval });"),
  m('A8', 'a pass’s reference counts', 'const ref = parseMembershipReference(t?.reference);', "const pass = parsePassReference(t?.reference); const ref = pass ? { uid: pass.uid, tier: plan.tier, interval: plan.interval } : parseMembershipReference(t?.reference);"),
  m('A9', 'only the first page is read', 'if (rows.length < TXN_PAGE)', 'if (rows)'),
  m('A10', 'asked for by the customer’s code', 'readerFromTransactions(env, owner?.id ?? data?.customer?.id,', 'readerFromTransactions(env, owner?.code ?? data?.customer?.id,'),
  m('B1', 'silence from Paystack is a miss', 'catch (e) { throw new MoneyTransientError(`[${LABEL}] Paystack did not answer: ${e.message || e}`); }', 'catch { return null; }'),
  m('B1b', 'an error from Paystack is a miss', 'if (got.status === 400 || got.status === 404) return null;', 'return null;'),
  m('B2', 'an email is an identity', 'return uid ? {', 'if (!uid && data?.customer?.email) return { uid: \'byEmail0001\', via: \'email\' };\n  return uid ? {'),
  m('B3', 'the tier is the metadata’s', 'tier: described.tier,\n    interval', 'tier: data?.metadata?.tier || (uid && \'platinum\'),\n    interval'),
  m('C1', 'the charge judges by its own earlier read', 'newSubscription: startsAnother,', 'newSubscription: startsAnother(existing),'),
  m('C2', 'the writer takes the question for an answer', "typeof newSubscription === 'function' ? newSubscription(existing) : newSubscription", '!!newSubscription', W),
  m('C3', 'a charge erases the code it does not know', "...(newCode ? [] : ['paystackSubscriptionCode']),", ''),
  m('C4', 'a charge erases the renewal date it does not know', "...(periodEnd === null ? ['currentPeriodEnd'] : []),", ''),
  m('D1', 'the alert keeps its old words', "name === 'subscription.create' ? newMemberUnknown(data) :", ''),
  m('D2', 'every event gets the new words', "name === 'subscription.create' ? newMemberUnknown(data)", 'true ? newMemberUnknown(data)'),
  m('D3', 'the alert without its codes', "+ `subscription=${subscriptionCodeFromEvent(data) || '—'} customer=${customerCodeFromEvent(data) || '—'}.`", ''),
];
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7).split(',');
runMutants('PAY-1', mutants.filter((x) => !only || only.includes(x.id)));
