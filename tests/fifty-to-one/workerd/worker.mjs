// FTO-3.4 — the entry Function, bundled and run in workerd (Cloudflare's own runtime) by
// tests/fifty-to-one/workerd.check.mjs. Everything Google is routed to the emulators the way
// tests/fifty-to-one/harness.mjs routes it in Node; the email goes to a stub. Emulators only.
import { handleEnter } from '../../../functions/api/fifty-to-one/enter.js';

let shimmed = false;
const stats = { sent: 0 };
function shim(env) {
  if (shimmed) return;
  shimmed = true;
  const real = globalThis.fetch.bind(globalThis);
  const owner = (init) => ({ ...init, headers: { ...Object.fromEntries(new Headers(init.headers || {})), Authorization: 'Bearer owner' } });
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.startsWith('https://oauth2.googleapis.com/token')) return Response.json({ access_token: 'owner', expires_in: 3600 });
    if (url.startsWith('https://identitytoolkit.googleapis.com/')) return real(`${env.AUTH}/${url.slice('https://'.length)}`, init);
    if (url.startsWith(env.FIREBASE_DATABASE_URL)) {
      const u = new URL(url);
      return real(`${env.DB}${u.pathname}?ns=${env.NS}${u.search ? `&${u.search.slice(1)}` : ''}`, owner(init));
    }
    if (url.startsWith('https://storage.googleapis.com/upload/storage/v1/')) return real(`${env.STORAGE}${url.slice('https://storage.googleapis.com'.length)}`, owner(init));
    if (url.startsWith('https://storage.googleapis.com/storage/v1/')) return real(`${env.STORAGE}/${url.slice('https://storage.googleapis.com/storage/v1/'.length)}`, owner(init));
    if (url.startsWith('https://api.resend.com/')) { stats.sent++; return Response.json({ id: `stub-${stats.sent}` }); }
    throw new Error('refused an outbound call');
  };
}

const worker = {
  async fetch(request, env, ctx) {
    shim(env);
    const o = JSON.parse(request.headers.get('x-fto-options') || '{}');
    const pause = Number(o.pauseAfterReserveMs) || 0;
    if (pause && !globalThis.__paused) {
      // hold the entry for a moment partway, so the driver can disconnect then
      globalThis.__paused = true;
      const f = globalThis.fetch;
      globalThis.fetch = async (input, init) => {
        const res = await f(input, init);
        if (String(input).includes('/tally/issued.json')) await new Promise((r) => setTimeout(r, pause));
        return res;
      };
    }
    const waitUntil = o.noWaitUntil ? undefined : (p) => ctx.waitUntil(p);
    return handleEnter({ request, env, waitUntil }, { now: o.now, rulesVersion: o.rulesVersion });
  },
};
export default worker;
