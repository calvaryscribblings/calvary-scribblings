// SIGN-1 — the counts a sign-up keeps, on a real database (the emulator): its own increments, its own shallow list, its
// own clearing. The in-memory half is tests/newsletter/joining.test.mjs. Invented addresses only.
//
//   npm run test:live-paths:emulator
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

const HOST = process.env.FIREBASE_DATABASE_EMULATOR_HOST;
if (!/^(127\.0\.0\.1|localhost):\d+$/.test(HOST)) throw new Error('this suite runs against the emulator only');
const real = globalThis.fetch, FAKE = 'https://db.sign1-emulator.test';
const emu = (path, q = '', init = {}) => real(`http://${HOST}/${path}.json?ns=demo-live-paths${q}`, { ...init, headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' } });
let mailed = 0;
globalThis.fetch = async (input, init = {}) => {
  const u = new URL(String(input));
  if (u.href === 'https://api.resend.com/emails') { mailed++; return Response.json({ id: 'x' }); }
  assert.equal(u.origin, FAKE, 'nothing leaves');
  return emu(u.pathname.slice(1).replace(/\.json$/, ''), u.searchParams.get('shallow') ? '&shallow=true' : '', { method: init.method, body: init.body });
};
const worker = (await import('../../workers-external/calvary-newsletter.worker.js')).default;
const ENV = { FIREBASE_DATABASE_URL: FAKE, FIREBASE_SECRET: 'fixture', RESEND_API_KEY: 'none', FROM_EMAIL: 'hello@example.test' };
const join = async (email, ip) => (await worker.fetch(new Request('https://n.test/subscribe', { method: 'POST', headers: { 'CF-Connecting-IP': ip }, body: JSON.stringify({ email }) }), ENV)).status;
const wipe = () => emu('', '', { method: 'DELETE' });
before(wipe);
after(async () => { await wipe(); globalThis.fetch = real; });

test('six at once for one address: three are taken; the days before are cleared and the marks name nobody', async () => {
  const day = Math.floor(Date.now() / 86400000);
  await emu(`rate_limits/subscribe/day/d${day - 1}`, '', { method: 'PUT', body: '{"_all":4}' });
  await emu(`rate_limits/subscribe/day/d${day - 30}`, '', { method: 'PUT', body: '{"_all":2}' });
  const got = await Promise.all(Array.from({ length: 6 }, (_, i) => join('reader@example.test', `203.0.113.${i + 1}`)));
  assert.deepEqual(got.sort(), [200, 200, 200, 429, 429, 429]);
  assert.ok(mailed <= 3);
  const kept = await (await emu('rate_limits/subscribe/day')).json();
  assert.ok(Object.keys(kept).every((d) => Number(d.slice(1)) >= day), 'only today is kept');
  const marks = Object.keys(kept[Object.keys(kept)[0]]);
  assert.ok(marks.length >= 13 && marks.every((k) => /^(_all|a-[0-9a-f]{32}|n-[0-9a-f]{32}(-h\d\d)?)$/.test(k)));
});
