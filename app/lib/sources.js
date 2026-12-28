// MKT-1 — WHERE READERS COME FROM. The decisions, pure: the browser half (arrivalStore.js), the counting
// Function (functions/api/arrive.js), /admin/analytics and the tests all import them from here.
//
//   ?via=<label>            on any page. `from` was taken (the Series uses it for its way back).
//   source_labels/{label}   { at }               made by a founder on /admin/analytics, never changed
//   arrivals/{label}/{day}  a count              written by /api/arrive alone. Nothing about the person.
//   signup_sources/{uid}    { label | site, at } one record, made once by the new account itself, after
//                                                the account's own write; only founders can read it
// The Sources card's figures are sourceRows, in analyticsMetrics.js.
//
// `site` is a host and nothing else (no path, no query), or one of two words: 'direct' (no site sent
// them) and 'unknown' (they had moved between pages without accepting cookies, so nothing here still
// knew. Calling that direct would be a guess).

export const SITE = 'https://calvaryscribblings.co.uk';
export const LABEL_MAX = 32;
/** Labels nobody makes: the Share button's, a gift link's, and the one the newsletter Worker adds to its links. */
export const BUILT_IN = Object.freeze(['share', 'gift', 'newsletter']);
const LABEL = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const isLabel = (v) => typeof v === 'string' && v.length > 0 && v.length <= LABEL_MAX && LABEL.test(v);

/** What a founder types, as a label: lower case, letters, numbers and single hyphens, 32 at most. */
export const tidyLabel = (v) => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+/, '').slice(0, LABEL_MAX).replace(/-+$/, '');

const ours = (host) => /^(?:www\.)?calvaryscribblings\.co\.uk$/.test(host);

/** A page's address with a label on it, or null when it isn't a page of ours. '/membership' will do. */
export function labelledLink(address, label) {
  const a = String(address ?? '').trim();
  if (!a || a.startsWith('//') || !isLabel(label)) return null;
  let u;
  try { u = new URL(/^https?:\/\//i.test(a) ? a : a.startsWith('/') ? SITE + a : `https://${a}`); } catch { return null; }
  if (!ours(u.hostname.toLowerCase())) return null;
  u.searchParams.set('via', label);
  return `${SITE}${u.pathname}${u.search}${u.hash}`;
}

const HOST = /^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/;
/** The label a page address carries. A gift link is a gift whether or not it says so. */
function labelIn(u) {
  const via = u.searchParams.get('via');
  if (isLabel(via)) return via;
  return u.pathname.replace(/\/$/, '') === '/gift' ? 'gift' : null;
}

/**
 * What one page load says about how the reader got here: { label, site, arrived }.
 * `arrived` is false when the label comes from the page before this one: a label lives in the page and
 * its address for the visit, so the next page still reads it there, but it is not a second arrival.
 */
export function readArrival({ href, referrer = '', origin }) {
  const here = new URL(href);
  let from = null;
  try { from = referrer ? new URL(referrer) : null; } catch { /* unreadable: no site sent them */ }
  const inside = !!from && (from.origin === origin || ours(from.hostname));
  const label = labelIn(here);
  const host = from && !inside ? from.hostname.toLowerCase().replace(/^www\./, '') : null;
  const site = inside ? null : host && HOST.test(host) && host.length <= 100 ? host : 'direct';
  if (label) return { label, site, arrived: true };
  return { label: inside ? labelIn(from) : null, site, arrived: false };
}

/** The first label wins; a label beats a site; the first site stands until a label comes. */
export function keepFirst(held, seen) {
  if (held?.label) return held;
  if (seen.label) return { label: seen.label };
  return held?.site ? held : seen.site ? { site: seen.site } : null;
}

/** Link-preview fetchers and crawlers. Not the browsers inside Instagram, Facebook or WhatsApp, which
 *  are people, and not a Cubot, which is a phone. */
const ROBOT = /(?<!cu)bot|crawl|spider|slurp|preview|facebookexternalhit|facebookcatalog|meta-external|^whatsapp|embedly|headless|lighthouse|curl|wget|python|node-fetch|undici|axios|okhttp|go-http/i;
export const isRobot = (ua) => !ua || ROBOT.test(ua);
