// GIFT-1 — gifting a story (docs/GIFTS.md; Ikenna's rulings of 18–19 Dec 2026). Pure: no I/O, so the
// Functions (functions/api/gifts.js, functions/api/story.js) and the tests share every decision.
//
//   · the free-gift rule (freeGiftAllowance): its own rule, NOT editionEligibility — the Winter edition
//     leaves founders and comped accounts out because it decides prizes; that reason doesn't apply here
//   · the London month a free gift counts against (giftMonth)
//   · the link's token (k1.<giftId>.<mac>) and its HMAC (signGiftToken / readGiftToken)
//   · what can be gifted (isGiftable), the note (cleanNote), the opening line (openingLine)
//
// THE TOKEN IS A SECRET. It is never put in a path, a query or a log line, and no response carries it
// except to the gift's own sender (create, list, link).

import { isFounder } from './founders.js';
import { membershipState, PAID_RAILS } from './editionEligibility.js';
import { isReadableStory, isGateable } from './storyAccess.js';
import { utcToLondonWall } from './londonTime.js';
import { parseBlocks } from './htmlBlocks.js';
import { isExcludedBlock, walkToProse } from './prosePredicate.js';
import { passAmount } from './membershipPasses.js';

// ── the launch switch (app/lib/giftsLaunch.js, on its own for the pages that only ask it) ──────
export { GIFTS_LAUNCHED, canUseGifts } from './giftsLaunch.js';

// ── paid gifts (GIFT-2) ──────────────────────────────────────────────────────────────────────
/**
 * The on-sale switch for PAID gifts. ON since GIFT-4 (19 Dec 2026, Ikenna's word), for Ikenna's live
 * £1 and ₦300 test. While GIFTS_LAUNCHED is off, checkout still answers founders only (403 not_yet,
 * before any provider: tests/gifts/payments.emulator.test.mjs proves it). Off, checkout refuses the way
 * memberships did before they opened (409, code not_configured); on test keys a listed test buyer
 * (ops/test_buyers) may still pass, as with passes. Free gifts don't need it.
 */
export const GIFTS_ON_SALE = true;
/** What a paid gift costs: the day pass price, from the server's catalogue (app/lib/membershipPasses.js). */
export const GIFT_PASS_KIND = 'day';
export const GIFT_CURRENCIES = Object.freeze({ gbp: 'stripe', usd: 'stripe', ngn: 'paystack' });
export function giftPrice(currency) {
  const c = typeof currency === 'string' ? currency.toLowerCase() : '';
  if (!GIFT_CURRENCIES[c]) return null;
  const amount = passAmount(GIFT_PASS_KIND, c);
  return Number.isInteger(amount) && amount > 0 ? { currency: c, rail: GIFT_CURRENCIES[c], amount } : null;
}
/** Does a paid amount match the catalogue exactly, in its own currency? */
export function giftPaidRight(amount, currency) {
  const p = giftPrice(currency);
  return !!p && Number(amount) === p.amount;
}

// Paystack references allow only letters, digits, '-', '.' and '='; a gift id is base64url, which
// can carry '_'. So the reference carries the id's 16 bytes as hex: gf.<32 hex>.<nonce>. Kept apart
// from mp. (passes), ms. (memberships) and cs. (books).
const GIFT_REF_RE = /^gf\.([0-9a-f]{32})\.([0-9a-f]{8,32})$/;
const hexToId = (hex) => {
  const bytes = new Uint8Array(16);
  for (let i = 0; i < 16; i++) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return b64url(bytes);
};
const idToHex = (id) => {
  const b = atob(id.replace(/-/g, '+').replace(/_/g, '/') + '==');
  return [...b].map((c) => c.charCodeAt(0).toString(16).padStart(2, '0')).join('');
};
export function buildGiftReference(giftId, nonce) {
  if (!GIFT_ID_RE.test(giftId || '')) throw new Error('gift id');
  const n = nonce || [...crypto.getRandomValues(new Uint8Array(6))].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `gf.${idToHex(giftId)}.${n}`;
}
/** The gift id a gf. reference names, or null. */
export function parseGiftReference(ref) {
  const m = GIFT_REF_RE.exec(typeof ref === 'string' ? ref : '');
  if (!m) return null;
  const giftId = hexToId(m[1]);
  return GIFT_ID_RE.test(giftId) ? { giftId } : null;
}
export const isGiftReference = (ref) => parseGiftReference(ref) !== null;
/** A Stripe Checkout Session for a gift: a one-off payment carrying kind 'gift'. */
export const isGiftSession = (session) => session?.mode === 'payment' && session?.metadata?.kind === 'gift';

// ── the records (all .read false, .write false: the server alone) ─────────────────────────────
export const GIFT_PATHS = Object.freeze({
  gift: (id) => `gifts/${id}`,
  gifts: () => 'gifts',
  grant: (uid, slug) => `gift_grants/${uid}/${slug}`,
  grants: (uid) => `gift_grants/${uid}`,
  sent: (uid, id) => `gifts_sent/${uid}/${id}`,
  sentAll: (uid) => `gifts_sent/${uid}`,
  allowance: (uid, month) => `gift_allowance/${uid}/${month}`,
});
/** /api/story's read: the path of a reader's grant for a story (slug and uid already checked there). */
export const giftGrantPath = (uid, slug) => `gift_grants/${encodeURIComponent(uid)}/${encodeURIComponent(slug)}`;
/** A grant as /api/gifts writes it: { giftId, at }. */
export const isGiftGrant = (v) => !!v && typeof v === 'object' && typeof v.giftId === 'string' && /^[A-Za-z0-9_-]{22}$/.test(v.giftId);
export const GIFT_STATES = Object.freeze(['pending', 'ready', 'opened', 'cancelled']);
export const GIFT_KINDS = Object.freeze(['free', 'paid']);

// ── free gifts ───────────────────────────────────────────────────────────────────────────────
/** Free gifts a calendar month, by tier (ruling of 18 Dec). */
export const FREE_GIFTS = Object.freeze({ gold: 2, platinum: 5 });
export const FREE_REASONS = Object.freeze([
  'eligible', 'founder', 'comp', 'no-membership', 'pass-only', 'tier', 'interval', 'failed-payment', 'ended', 'lapsed',
]);

const giftTier = (t) => (t === 'gold' || t === 'platinum' ? t : null);

/**
 * How many free gifts this account gets a month (rulings of 18–19 Dec 2026):
 *   · Gold 2, Platinum 5, on a monthly or annual plan; cancelled but paid up still earns (status stays
 *     'active' with cancelAtPeriodEnd until the period ends);
 *   · day and week passes earn none; a failed payment (past due) earns none until it is paid;
 *   · founders' and comped accounts get their tier's allowance too.
 * `scalar` is users/{uid}/membership ('free'|'gold'|'platinum'); `detail` is memberships/{uid}.
 * → { eligible, reason, tier, cap }   (cap 0 when not eligible)
 */
export function freeGiftAllowance(uid, scalar, detail, { now }) {
  if (!Number.isFinite(now)) throw new Error('freeGiftAllowance: `now` is required');
  const no = (reason, tier = null) => ({ eligible: false, reason, tier, cap: 0 });
  const yes = (reason, tier) => ({ eligible: true, reason, tier, cap: FREE_GIFTS[tier] });
  const s = membershipState(detail);
  // A founder: their tier as recorded, on the billing record or the account's own scalar.
  if (isFounder(uid)) {
    const tier = giftTier(s?.tier) || giftTier(scalar);
    return tier ? yes('founder', tier) : no('tier');
  }
  if (!s) return no('no-membership');
  const tier = giftTier(s.tier);
  if (!tier) return no(s.pass ? 'pass-only' : 'tier');
  // A comped account: its tier, while the record stands (not ended).
  if (s.comp) return s.status && s.status !== 'active' ? no('ended', tier) : yes('comp', tier);
  if (!PAID_RAILS[s.rail] || !s.subscription) return no(s.pass ? 'pass-only' : 'tier', tier);
  if (s.interval !== 'monthly' && s.interval !== 'annual') return no('interval', tier);
  if (s.status === 'past_due') return no('failed-payment', tier);
  if (s.status !== 'active') return no('ended', tier);
  if (!(s.currentPeriodEnd > now)) return no('lapsed', tier);
  return yes('eligible', tier);
}

/** The London calendar month a moment falls in, 'YYYY-MM': renews at 00:00 London on the 1st. */
export function giftMonth(now) {
  return utcToLondonWall(now).slice(0, 7);
}
export const isGiftMonth = (m) => typeof m === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(m);

// ── what can be gifted ───────────────────────────────────────────────────────────────────────
/** A story that can lock in the archive: live, not reader-mode, not free by policy (GIFT-0 §5). */
export const isGiftable = (story) => isReadableStory(story) && isGateable(story);

// ── the note ─────────────────────────────────────────────────────────────────────────────────
export const NOTE_MAX = 140;
/**
 * The sender's note, plain text, up to 140 characters (counted as a reader counts them). Spaces and
 * line breaks are collapsed to single spaces. '' for none. null when refused (too long, or a control
 * character).
 */
export function cleanNote(v) {
  if (v === undefined || v === null) return '';
  if (typeof v !== 'string') return null;
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u2028\u2029]/.test(v)) return null;
  const t = v.replace(/\s+/g, ' ').trim();
  return [...t].length <= NOTE_MAX ? t : null;
}

// ── the link ─────────────────────────────────────────────────────────────────────────────────
export const GIFT_PAGE = '/gift';
export const GIFT_ORIGIN = 'https://calvaryscribblings.co.uk';
/** 16 random bytes as base64url: 22 characters (app/lib/ids.js 'giftId'). */
export const GIFT_ID_RE = /^[A-Za-z0-9_-]{22}$/;
/** The key versions this code can read, and the environment variable each one's key lives in. */
export const GIFT_KEYS = Object.freeze({ k1: 'GIFT_LINK_KEY' });
export const GIFT_KEY_CURRENT = 'k1';
const TOKEN_RE = /^(k[1-9][0-9]?)\.([A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{43})$/;

const enc = new TextEncoder();
function b64url(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
async function hmac(key, message) {
  const k = await crypto.subtle.importKey('raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(message)));
}
function sameText(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
/** The key for a version, from the environment, or null (missing, or too short to be a key). */
export function giftKey(env, version) {
  const name = GIFT_KEYS[version];
  const v = name ? env?.[name] : null;
  return typeof v === 'string' && v.length >= 32 ? v : null;
}

/** A new gift id: 16 random bytes, base64url. */
export function newGiftId() {
  return b64url(crypto.getRandomValues(new Uint8Array(16)));
}

/** The token for a gift: k1.<giftId>.<HMAC-SHA256(key, "k1.<giftId>")>. Throws without a key. */
export async function signGiftToken(env, giftId, version = GIFT_KEY_CURRENT) {
  if (!GIFT_ID_RE.test(giftId)) throw new Error('gift id');
  const key = giftKey(env, version);
  if (!key) throw new Error('gift link key missing');
  return `${version}.${giftId}.${b64url(await hmac(key, `${version}.${giftId}`))}`;
}

/** The whole link. The token is the fragment: it never reaches a request or a log. */
export async function giftLink(env, giftId) {
  return `${GIFT_ORIGIN}${GIFT_PAGE}#${await signGiftToken(env, giftId)}`;
}

/**
 * The gift id a token names, or null: wrong shape, an unknown version, a key we don't hold, or a MAC
 * that doesn't match. Never says which.
 */
export async function readGiftToken(env, token) {
  if (typeof token !== 'string' || token.length > 80) return null;
  const m = TOKEN_RE.exec(token);
  if (!m) return null;
  const [, version, giftId, mac] = m;
  const key = giftKey(env, version);
  if (!key) return null;
  const want = b64url(await hmac(key, `${version}.${giftId}`));
  return sameText(want, mac) ? giftId : null;
}

// ── what /gift shows ─────────────────────────────────────────────────────────────────────────
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', mdash: '—', ndash: '–', hellip: '…' };
const decode = (s) => s.replace(/&(#\d+|#x[0-9a-f]+|[a-z]+\d*);/gi, (all, e) => {
  if (ENTITIES[e.toLowerCase()] !== undefined) return ENTITIES[e.toLowerCase()];
  if (/^#x/i.test(e)) return String.fromCodePoint(parseInt(e.slice(2), 16));
  if (/^#/.test(e)) return String.fromCodePoint(parseInt(e.slice(1), 10));
  return all;
});
export const OPENING_MAX = 240;
const plainText = (html) => decode(String(html || '').replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
/** The first sentence of a line of text, cut at a word with "…" past OPENING_MAX. */
function firstSentence(text) {
  // a sentence ends at . ! ? or …, after any closing quote, where the next word doesn't carry on in
  // lowercase (“Who’s there?” she asked. — the question is not the end of the sentence)
  const m = /^[\s\S]*?[.!?…](?:['"’”)\]]*)(?=\s+[^\s\p{Ll}]|\s*$)/u.exec(text);
  const line = (m ? m[0] : text).trim();
  if ([...line].length <= OPENING_MAX) return line;
  const cut = [...line].slice(0, OPENING_MAX).join('');
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), 1)).replace(/[\s,;:–—-]+$/, '')}…`;
}
/**
 * The story's opening line, from its public preview (the HTML the story page already prints): the
 * first sentence of the first PROSE paragraph, found the way the drop cap finds it
 * (app/lib/prosePredicate.js: the excluded blocks, then the front-matter walk), so an epigraph, a
 * content note or a heading is never the opening line (GIFT-2). Plain text; '' when there is none.
 */
export function openingLine(previewHtml) {
  if (typeof previewHtml !== 'string' || !previewHtml) return '';
  let blocks;
  try { blocks = parseBlocks(previewHtml); } catch { return ''; }
  const candidates = blocks.filter((b) => !isExcludedBlock(b));
  const { targetIndex } = walkToProse(candidates);
  if (targetIndex === null) return '';
  const text = plainText(candidates[targetIndex].html);
  return text ? firstSentence(text) : '';
}

/** The sender's name as the tag shows it: their display name, else their handle, else null. */
export function senderName(user) {
  if (!user || typeof user !== 'object') return null;
  for (const v of [user.displayName, user.handle, user.username]) {
    if (typeof v === 'string' && v.trim()) return v.trim().slice(0, 80);
  }
  return null;
}
