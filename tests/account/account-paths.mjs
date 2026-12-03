// ACCOUNT-1 — shared by tests/account/account-page.test.mjs (source) and
// tests/build/account-export.test.mjs (the built export).

// The addresses a reader's Safari may ask for when it opens the link, and its near spellings.
export const ACCOUNT_ADDRESSES = ['/account', '/account/', '/account.html', '/account/index.html', '/Account', '/ACCOUNT'];

/**
 * Does a Cloudflare Pages _redirects source (or a _routes.json include) match this path?
 * `*` is a splat, `:name` one segment. A trailing slash on either side and letter case are both
 * ignored, which is the cautious direction: it can only find MORE matches than Cloudflare would.
 */
export function ruleMatches(from, path) {
  const strip = (s) => (s.length > 1 ? s.replace(/\/+$/, '') : s);
  const re = new RegExp(`^${strip(from).split(/(\*|:[A-Za-z]\w*)/).map((part) =>
    part === '*' ? '.*' : part.startsWith(':') ? '[^/]+' : part.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('')}/?$`, 'i');
  return re.test(path);
}
