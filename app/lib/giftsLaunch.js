// GIFT-1/3 — the gifts launch switch, on its own so the pages that only ask "may this account see
// gifts?" (/account, Settings) don't load the rest of app/lib/gifts.js. Until a later round flips it
// on Ikenna's word, every gift action but `view` answers founders only, and everything new shows to
// founders only (GIFT-3); anyone signed in may still accept a gift a founder sent.
import { isFounder } from './founders.js';

export const GIFTS_LAUNCHED = false;
export const canUseGifts = (uid, launched = GIFTS_LAUNCHED) => launched === true || isFounder(uid);
