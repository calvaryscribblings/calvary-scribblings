// QUIZ-2 — WHO CAN WIN A QUIZ EDITION. Pure: the board job, the close, the audit and the tests all
// apply this one function, so a reader can't be eligible on the board and ineligible at the close by
// a different reading of the same record.
//
// Ikenna's rulings (29 Nov 2026), in the order this checks them:
//   · founders are excluded (FOUNDER_UIDS: the data says so);
//   · test accounts are excluded: a PRIVATE list, ops/edition_test_accounts/{uid} = true, which only
//     the server reads and nothing prints;
//   · only Gold or Platinum members can win. A day or week pass never counts, whatever tier it
//     confers: a pass lives on the detail record but is not a subscription;
//   · comped memberships are excluded: a membership no rail is billing (no paid rail, no subscription
//     reference for that rail, or marked a comp) is not a paid plan;
//   · on a monthly or annual plan;
//   · a failed payment isn't eligible (status 'past_due'), however far its period runs;
//   · a member who has cancelled but is paid up past the moment IS eligible: both rails keep
//     status 'active' with cancelAtPeriodEnd until the period ends;
//   · "paid up past the moment": currentPeriodEnd after `at`. At the close, `at` is the close; during
//     the edition the board judges "as things stand", at now.
//
// The record judged is memberships/{uid} (functions/api/membership/_membership.js buildDetail), or the
// state the close captured from it (membershipState below), which carries no billing identifier.
import { isFounder } from './founders.js';

export const ELIGIBLE_TIERS = Object.freeze(['gold', 'platinum']);
export const ELIGIBLE_INTERVALS = Object.freeze(['monthly', 'annual']);
/** The rails that bill, and the field that names the subscription each one bills. */
export const PAID_RAILS = Object.freeze({ stripe: 'stripeSubscriptionId', paystack: 'paystackSubscriptionCode' });
export const REASONS = Object.freeze(['eligible', 'founder', 'test', 'no-membership', 'pass-only', 'tier', 'comp', 'interval', 'failed-payment', 'ended', 'lapsed']);

/**
 * What the close keeps of a membership, and all this rule reads. No billing identifier: only whether
 * the rail named a subscription.
 */
export function membershipState(detail) {
  if (!detail || typeof detail !== 'object') return null;
  const ref = PAID_RAILS[detail.rail];
  return {
    tier: typeof detail.tier === 'string' ? detail.tier : null,
    interval: typeof detail.interval === 'string' ? detail.interval : null,
    rail: typeof detail.rail === 'string' ? detail.rail : null,
    status: typeof detail.status === 'string' ? detail.status : null,
    currentPeriodEnd: Number.isFinite(detail.currentPeriodEnd) ? detail.currentPeriodEnd : null,
    cancelAtPeriodEnd: detail.cancelAtPeriodEnd === true,
    subscription: typeof detail.subscription === 'boolean' ? detail.subscription : !!(ref && typeof detail[ref] === 'string' && detail[ref]),
    comp: detail.comp === true || detail.source === 'comp',
    pass: typeof detail.pass === 'boolean' ? detail.pass : !!(detail.pass && typeof detail.pass === 'object'),
  };
}

/**
 * @param uid           the reader
 * @param detail        memberships/{uid}, or a captured membershipState, or null
 * @param at            the moment judged (epoch ms): the close, or now
 * @param testAccounts  { [uid]: true } — the private list
 * @returns {{ eligible: boolean, reason: string }}  reason is one of REASONS
 */
export function editionEligibility(uid, detail, { at, testAccounts = {} } = {}) {
  if (!Number.isFinite(at)) throw new Error('editionEligibility: `at` (the moment judged) is required');
  const no = (reason) => ({ eligible: false, reason });
  if (isFounder(uid)) return no('founder');
  if (testAccounts && testAccounts[uid] === true) return no('test');
  const s = membershipState(detail);
  if (!s) return no('no-membership');
  if (!ELIGIBLE_TIERS.includes(s.tier)) return no(s.pass ? 'pass-only' : 'tier');
  if (s.comp || !PAID_RAILS[s.rail] || !s.subscription) return no('comp');
  if (!ELIGIBLE_INTERVALS.includes(s.interval)) return no('interval');
  if (s.status === 'past_due') return no('failed-payment');
  if (s.status !== 'active') return no('ended');
  if (!(s.currentPeriodEnd > at)) return no('lapsed');
  return { eligible: true, reason: 'eligible' };
}
