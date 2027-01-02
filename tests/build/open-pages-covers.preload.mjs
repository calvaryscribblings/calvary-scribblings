// OPEN-1 — stands in for Firebase Storage while the test build runs (NODE_OPTIONS=--import). The covers are
// invented, and so are their sizes; any other request to Firebase over HTTP is refused, so a build under test
// cannot read production.
const real = globalThis.fetch;
const image = (length) => new Response(null, { status: 200, headers: { 'content-type': 'image/jpeg', ...(length ? { 'content-length': String(length) } : {}) } });
globalThis.fetch = async (input, init) => {
  const url = new URL(typeof input === 'string' ? input : input.url ?? String(input));
  if (!/(^|\.)(googleapis\.com|firebasedatabase\.app|firebasestorage\.app)$/.test(url.hostname) || url.hostname.startsWith('fonts.')) return real(input, init);
  const name = decodeURIComponent(url.pathname);
  if (name.endsWith('/emu-small.jpg')) return image(599_999);
  if (name.endsWith('/emu-big.jpg')) return image(600_000);
  if (name.endsWith('/emu-nosize.jpg')) return image(0);
  if (name.endsWith('/emu-missing.jpg')) return new Response(null, { status: 404 });
  throw new TypeError('the test build may not reach Firebase');
};
