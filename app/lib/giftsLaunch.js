// GIFT-1/3 — the gifts launch switch, on its own so the pages that only ask "may this account see
// gifts?" (/account, Settings) don't load the rest of app/lib/gifts.js. While it was false, every gift
// action but `view` answered founders only, and everything new showed to founders only (GIFT-3); anyone
// signed in could still accept a gift a founder sent. GIFT-6: on for everyone, on Ikenna's word (25 Dec
// 2026), after he walked GIFT-5c and GIFT-5d on the live site. `canUseGifts(uid, false)` is still the
// founders-only path, and the tests prove it against that explicit value.
import { isFounder } from './founders.js';

export const GIFTS_LAUNCHED = true;
export const canUseGifts = (uid, launched = GIFTS_LAUNCHED) => launched === true || isFounder(uid);
