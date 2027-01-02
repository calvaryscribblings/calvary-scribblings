// ACCOUNT-1 — /account: the address Story Island's reader link opens (Apple's External Link Account
// Entitlement). The iPhone app shows one plain link, "Go to calvaryscribblings.co.uk to create or
// manage your account.", which opens https://calvaryscribblings.co.uk/account in Safari.
//
// ⛔ THE ADDRESS IS COMPILED INTO THE APP. Apple's conditions on it, all three load-bearing:
//   · it goes STRAIGHT to a page where a reader creates or manages their account: no redirect, no
//     landing page, no query parameters. The page never navigates by itself, for any visitor in any
//     state (tests/account/account-page.test.mjs reads the page for it; account.spec.mjs watches it);
//   · it opens in SAFARI, so no association file may ever claim /account or anything under it
//     (tests/applinks/association.test.mjs evaluates the AASA's components against it);
//   · it keeps working: it is in the static export, and no _redirects rule matches it.
//
// EVERY WORD HERE IS ONE THE SITE ALREADY PRINTS. Nothing new was written for this page:
//   heading   — Ikenna's rulings 33 and 34, as given in the ACCOUNT-1 brief
//   signIn    — the shop handoff page's own button for the same sign-in (SHOP_COPY.signIn)
//   links     — the tab bar's labels (Book Store, My Library), the header drawer's (Membership),
//               and the verification banner's (Settings)
//   fallback  — the name the header drawer and /profile show when a reader has none
// The unavailable state is the account frame's own (<Unavailable>, app/lib/unavailableCopy.js).
import { SHOP_COPY } from './shopHandoff.js';
import { canUseGifts } from './giftsLaunch.js';

export const ACCOUNT_PATH = '/account';

export const ACCOUNT_COPY = Object.freeze({
  heading: 'Your account',
  // TITLES-1 (ruling 129): the browser tab's title, the words app/lib/pageWords.js holds for /account.
  tabTitle: 'Account — Calvary Scribblings',
  signIn: SHOP_COPY.signIn,
  fallbackName: 'Reader',
});

// In this order: the reader's own shelf first, then the shop, then what they pay, then the rest.
export const ACCOUNT_LINKS = Object.freeze([
  Object.freeze({ key: 'library', href: '/my-library', label: 'My Library' }),
  Object.freeze({ key: 'store', href: '/bookstore', label: 'Book Store' }),
  Object.freeze({ key: 'membership', href: '/membership', label: 'Membership' }),
  Object.freeze({ key: 'settings', href: '/settings', label: 'Settings' }),
  // GIFT-3 (ruling 18): the fifth way on, to /gifts; the label is Settings' own link to it. Founders
  // only until GIFTS_LAUNCHED (visibleAccountLinks).
  Object.freeze({ key: 'gifts', href: '/gifts', label: 'Gifts', founders: true }),
]);

/** The name as /profile shows it: the profile's, then the sign-in's, then "Reader". */
/** The ways on this reader sees: every one, bar a founders-only one before gifts launch. */
// `launched` is for the tests (GIFT-6: the unlaunched path, proved against an explicit false).
export const visibleAccountLinks = (uid, launched) => ACCOUNT_LINKS.filter((l) => !l.founders || canUseGifts(uid, launched));

export function accountName(profileName, authName) {
  for (const n of [profileName, authName]) if (typeof n === 'string' && n.trim()) return n.trim();
  return ACCOUNT_COPY.fallbackName;
}
