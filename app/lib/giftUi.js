// GIFT-3 — the gift screens' words and small helpers (docs/GIFTS.md; the mock Ikenna approved, rulings
// 13, 18, 22 and 26 of 19 Dec 2026). The words are the mock's, in house style: British English, single
// curly quotes, spaced em dashes, one to ten in words, titles italic in running text. Pure, except
// callGifts (a fetch from the browser).

import { giftMonth } from './gifts.js';

export const GIFT_COPY = Object.freeze({
  pill: 'Gift this story',
  eyebrow: 'GIFT THIS STORY',
  close: 'Close',
  body: 'Send it to someone you have in mind. They can read it in full, for good — no membership needed.',
  noteLabel: 'Add a note (optional)',
  notePlaceholder: 'Write a line for them…',
  sendFree: 'Send it free',
  finePrint: 'One gift, one reader: whoever accepts it first keeps it.',
  sending: 'Sending…',
  // ready
  readyEyebrow: 'GIFT READY',
  readyTitle: 'Your gift is ready.',
  readyLead: 'Send this link to the person you have in mind. Whoever accepts it first keeps ',
  copy: 'Copy',
  copied: 'Copied',
  share: 'Share the link',
  copyFailed: 'Couldn’t copy. Select the link and copy it yourself.',
  copiedAnnounce: 'Link copied.',
  readyFoot: 'We’ll tell you when it’s opened. It stays on your ',
  giftsPage: 'Gifts page',
  readyFootTail: ', link and all.',
  wrapping: 'Wrapping your gift…',
  slow: 'This is taking longer than usual. Your gift will appear here as soon as it’s ready.',
  paid: 'Your payment went through. The link appears here in a moment.',
  stillWrapping: 'Still wrapping. You can leave this page: your gift will be under Sent when it’s ready.',
  checkAgain: 'Check again',
  tryAgain: 'Try again',
  signIn: 'Sign in',
  settings: 'Settings',
  allowanceFailed: 'We couldn’t check your free gifts.',
  // receiving
  opening: 'Opening your gift…',
  inLibrary: 'It’s in My Library too, under Gifted to you.',
  openedOnce: 'Each gift opens once, for the first reader who accepts it.',
  loadFailed: 'We couldn’t open your gift just now.',
  loadFailedNext: 'Nothing is lost. Check your connection, then try again.',
  acceptFailed: 'We couldn’t accept it just now. Your gift is safe: try again.',
  stampOpened: 'OPENED',
  stampWithdrawn: 'WITHDRAWN',
  stampAlready: 'ALREADY YOURS',
  // /gifts
  recentFailed: 'We couldn’t load your recent stories.',
  listFailed: 'We couldn’t load your gifts.',
  noRecentTitle: 'Gifts start from a story.',
  noRecentBody: 'Open any story in the archive and tap Gift this story. The stories you read will wait here, ready to send.',
  findStory: 'Find a story',
  // My Library
  giftedHead: 'GIFTED TO YOU',
  giftedEverywhere: 'On every device',
  savedHead: 'SAVED FOR OFFLINE',
  savedNone: 'Nothing saved for offline yet.',
  fromReaderCap: 'From a Calvary reader',
  noLongerAvailable: 'No longer available',
  read: 'READ',
  // receiving (/gift)
  brand: 'CALVARY SCRIBBLINGS',
  tagEyebrow: 'A STORY FOR YOU',
  fromReader: 'a Calvary reader',
  begins: 'HOW IT BEGINS',
  accept: 'Accept your gift',
  acceptNote: 'You’ll need a free Calvary account. Then the story is yours to keep.',
  openedElse: 'This gift has already been opened.',
  yours: 'This is your gift to send.',
  withdrawn: 'This gift was withdrawn.',
  badLink: 'This gift link doesn’t work. Check that it was copied in full.',
  home: 'See what else is on the island',
  // accepted
  acceptedEyebrow: 'IT’S YOURS',
  acceptedTail: ' is yours.',
  readNow: 'Read it now',
  // /gifts
  pageTitle: 'Your gifts',
  sendHeading: 'Send a gift',
  sentHeading: 'Sent',
  giftButton: 'Gift',
  copyLink: 'Copy link',
  waiting: 'Waiting to be opened',
  withdrawnState: 'Withdrawn',
  noneSent: 'You haven’t sent a gift yet.',
  // the share preview (ruling 22)
  ogTitle: 'A story for you',
  ogDescription: 'Someone has sent you a story on Calvary Scribblings.',
});

const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
/** One to ten in words, 11 up in figures. */
export const inWords = (n) => (Number.isInteger(n) && n >= 0 && n <= 10 ? WORDS[n] : String(n));
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** "One of your two free gifts left this month." — from the real allowance. */
export function freeLeftLine(left, total) {
  return `${cap(inWords(left))} of your ${inWords(total)} free gift${total === 1 ? '' : 's'} left this month.`;
}
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/**
 * The 1st of next month, London time: "1 January". `when` is the allowance's own month ('YYYY-MM',
 * as /api/gifts answers it) or a moment.
 */
export function renewDate(when) {
  const month = typeof when === 'string' && /^\d{4}-\d{2}$/.test(when) ? when : giftMonth(when);
  const m = Number(month.split('-')[1]);
  return `1 ${MONTHS[m % 12]}`;
}
/** "Your free gifts renew on 1 January." for a member who has used theirs. */
export const renewLine = (when) => `Your free gifts renew on ${renewDate(when)}.`;
/** "One of your two free gifts left this month. They renew on 1 January." on /gifts. */
export const monthLine = (left, total, when) => `${freeLeftLine(left, total)} They renew on ${renewDate(when)}.`;
/** /gifts (GIFT-5c): the renewal on its own line, under the pips. */
export const renewShort = (when) => `They renew on ${renewDate(when)}.`;

/** The day pass price as the reader's currency shows it. */
export const PRICE_TEXT = Object.freeze({ gbp: '£1', usd: '$1.49', ngn: '₦300' });
export const payLabel = (currency) => `Pay ${PRICE_TEXT[currency] || PRICE_TEXT.gbp} and get the link`;

/** A London date: "19 December". */
export function londonDate(ms) {
  if (!Number.isFinite(Number(ms))) return '';
  return new Date(Number(ms)).toLocaleDateString('en-GB', { timeZone: 'Europe/London', day: 'numeric', month: 'long' });
}
/** A sent gift's state, as /gifts shows it. */
export function sentState(g) {
  if (g.state === 'opened') return `Opened ${londonDate(g.openedAt)}`.trim();
  if (g.state === 'cancelled') return GIFT_COPY.withdrawnState;
  return GIFT_COPY.waiting;
}

/**
 * POST /api/gifts with the reader's token. Throws { code, status } on a refusal; a request that never
 * reached the server is code 'offline' (status 0), and a reply that isn't the endpoint's JSON is
 * 'unavailable'. The server's own words never reach the screen: failureWords(code) says what happened.
 */
export async function callGifts(user, body) {
  const fail = (code, status) => { const e = new Error(code); e.code = code; e.status = status; return e; };
  const headers = { 'Content-Type': 'application/json' };
  let res;
  try {
    if (user) headers.Authorization = `Bearer ${await user.getIdToken()}`;
    res = await fetch('/api/gifts', { method: 'POST', headers, body: JSON.stringify(body) });
  } catch {
    throw fail('offline', 0);
  }
  const j = await res.json().catch(() => null);
  if (!res.ok) throw fail(typeof j?.code === 'string' ? j.code : (res.status >= 500 ? 'unavailable' : 'unknown'), res.status);
  if (j === null) throw fail('unavailable', res.status);
  return j;
}

// ── GIFT-5c: what each failure says (the approved v2 mock, §7). Every message says what happened and
// what to do next; none is the server's or the browser's own text. `price` is the reader's price.
export function failureWords(code, { price = '£1' } = {}) {
  switch (code) {
    case 'offline': return 'You’re offline, so nothing was sent. Your note is kept: send it again when you’re back.';
    case 'rate_limited': return 'That’s a lot of gifts in a short time. Try again in a minute.';
    case 'none_left': return `That was your last free gift this month. You can still send this one for ${price}.`;
    case 'no_free_gifts': return `There’s no free gift on your account this month. You can still send this one for ${price}.`;
    case 'not_giftable': return 'This story can’t be gifted any more.';
    case 'signed_out': return 'You’ve been signed out. Sign in to send your gift: your note is kept.';
    case 'note': return 'That note can’t be sent. Keep it to 140 characters of plain text.';
    case 'not_yet': return 'Gifts aren’t open yet.';
    case 'not_configured': return 'Paid gifts aren’t open yet.';
    case 'provider': return 'We couldn’t reach the payment page. Nothing was charged. Try again.';
    case 'no_email': return 'Paying in naira needs an email address on your account. Add one in Settings, then come back.';
    case 'currency': return 'That currency can’t be used here. Choose pounds, dollars or naira on the Book Store page.';
    case 'unavailable': case 'limiter_unavailable': default:
      return 'Something went wrong on our side and nothing was sent. Try again in a moment.';
  }
}
/** Codes after which the sheet turns its button into the pay button. */
export const PAY_INSTEAD = Object.freeze(['none_left', 'no_free_gifts']);

/** The night ground's palette (the mock's). */
export const GIFT_INK = Object.freeze({
  night: '#0c0918', gold: '#c9a84c', lightGold: '#e2c876', paper: '#f5f0e8', body: '#e6e0d6', soft: '#cfc6b6', quiet: '#a8a093',
  rose: '#e8a3a3', sage: '#9cc0a4', stamp: '#7a1f2b', stone: '#6d675f',
  inkGold: '#6f5a21', inkGoldBorder: 'rgba(127,103,38,0.45)',
});
