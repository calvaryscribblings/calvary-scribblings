// GIFT-5b — /membership's gift copy (rulings 33–36, Ikenna, 19 Dec 2026). Pure, so both states are
// tested without a second build (tests/membership/gift-copy.test.mjs) and the page and the deck can't
// drift from what the server enforces:
//
//   · the Gold and Platinum perk lines take their number from FREE_GIFTS (the allowance itself), in
//     words, as the shelf lines take theirs from capFor();
//   · "Give a story" takes its price from giftPrice() (the day pass price, the server's catalogue) in
//     the page's currency: £1, $1.49, ₦300.
//
// Both are null until GIFTS_LAUNCHED, so they arrive with the launch. audit/membership-copy-deck.md
// carries them with {{gifts-launch}}.
import { FREE_GIFTS, giftPrice } from './gifts.js';
import { GIFTS_LAUNCHED } from './giftsLaunch.js';
import { formatPrice } from '../bookstore/components/fields.js';

const WORDS = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];

/** "Two free gifts a month: any story in the archive, to anyone", or null (no allowance, or not launched). */
export function giftPerkLine(tier, launched = GIFTS_LAUNCHED) {
  if (launched !== true) return null;
  const n = FREE_GIFTS[tier];
  if (!Number.isInteger(n) || n < 1) return null;
  return `${WORDS[n] || String(n)} free gift${n === 1 ? '' : 's'} a month: any story in the archive, to anyone`;
}

export const GIVE_HEADING = 'Give a story';

/** The gift's price as the page prints it: whole amounts without pence ("£1", "₦300"), else "$1.49". */
export function giftPriceText(currency) {
  const p = giftPrice(currency) || giftPrice('gbp');
  const s = formatPrice(p.currency, p.amount);
  return s ? s.replace(/\.00$/, '') : null;
}

/** "Send a story from the archive to someone for £1. Whoever accepts it first keeps it for good.", or null. */
export function giveLine(currency, launched = GIFTS_LAUNCHED) {
  if (launched !== true) return null;
  return `Send a story from the archive to someone for ${giftPriceText(currency)}. Whoever accepts it first keeps it for good.`;
}
