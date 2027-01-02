// SIGN-1 — what a sign-up may hold and how many are taken, on the real newsletter Worker over an in-memory database.
// Invented addresses and networks; the database and Resend are stood in for here, and nothing else can be reached.
//
//   npm run test:newsletter        mutants: node tests/newsletter/joining-mutations.mjs
import { test, beforeEach, afterEach, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { looksLikeEmail } from '../../app/lib/newsletter.js';

const DB = 'https://db.sign1.test', NOW = Date.parse('2027-01-08T12:20:00Z'), DAY = Math.floor(NOW / 86400000);
let rows, counts, mailed, order, store, logs;
const real = globalThis.fetch, says = { error: console.error, warn: console.warn };
globalThis.fetch = async (input, init = {}) => {
  const u = new URL(String(input)), method = init.method || 'GET', body = init.body ? JSON.parse(init.body) : null;
  if (u.href === 'https://api.resend.com/emails') { mailed.push(body.to); order.push('mail'); return Response.json({ id: 'x' }); }
  assert.equal(u.origin, DB, 'nothing leaves');
  assert.equal(u.searchParams.get('auth'), 'fixture-secret');
  const path = decodeURIComponent(u.pathname).slice(1).replace(/\.json$/, '');
  if (path.startsWith('rate_limits/')) {
    order.push('count');
    if (store.down?.(method, path)) return store.answer();
    const [, scope, period, day, leaf] = path.split('/');
    assert.deepEqual([scope, period], ['subscribe', 'day']);
    if (method === 'GET') return Response.json(Object.fromEntries(Object.keys(counts).map((k) => [k, true])));
    if (method === 'PATCH') { for (const [k, v] of Object.entries(body)) { assert.equal(v, null); delete counts[k]; } return Response.json(null); }
    assert.deepEqual([method, body], ['PUT', { '.sv': { increment: 1 } }]);
    const d = (counts[day] ??= {}); d[leaf] = (d[leaf] || 0) + 1;
    return Response.json(d[leaf]);
  }
  assert.ok(path === 'subscribers' || path.startsWith('subscribers/'));
  order.push(method === 'GET' ? 'read' : 'write');
  if (method === 'POST') rows[`-N${Object.keys(rows).length + 1}`] = body;
  else if (method === 'PATCH') Object.assign(rows[path.split('/')[1]], body);
  else return Response.json(Object.keys(rows).length ? structuredClone(rows) : null);
  return Response.json({});
};
after(() => { globalThis.fetch = real; });
beforeEach(() => { rows = {}; counts = {}; mailed = []; order = []; store = { answer: () => new Response('no', { status: 503 }) }; logs = []; console.error = console.warn = (...a) => logs.push(a.join(' ')); mock.timers.enable({ apis: ['Date'], now: NOW }); });
afterEach(() => { Object.assign(console, says); mock.timers.reset(); });

const worker = (await import('../../workers-external/calvary-newsletter.worker.js')).default;
const ENV = { FIREBASE_DATABASE_URL: DB, FIREBASE_SECRET: 'fixture-secret', RESEND_API_KEY: 'fixture', FROM_EMAIL: 'hello@example.test' };
const IP = '203.0.113.9';
async function send(raw, ip = IP, env = ENV) {
  const headers = { 'Content-Type': 'application/json', ...(ip ? { 'CF-Connecting-IP': ip } : {}) };
  const r = await worker.fetch(new Request('https://n.test/subscribe', { method: 'POST', headers, body: raw }), env);
  return { status: r.status, body: await r.text(), cors: r.headers.get('access-control-allow-origin'), names: [...r.headers.keys()].sort().join() };
}
const join = (b, ip, env) => send(JSON.stringify(b), ip, env);
let n = 0;
const someone = () => `reader${(n += 1)}@example.test`;
const network = (i) => `198.51.${Math.floor(i / 250)}.${(i % 250) + 1}`;
const today = () => counts[`d${DAY}`] || {};

// ── what it may hold ──
test('anything but a small, plain sign-up is a 400: nothing counted, read, written or sent', async () => {
  const ok = 'reader@example.test', pad = (len) => { const s = JSON.stringify({ email: ok, x: '' }); return s.slice(0, -2) + 'x'.repeat(len - s.length) + '"}'; };
  const bad = {
    'not JSON': '{', 'nothing': '', 'a list': '[]', 'a word': '"a@b.cd"', 'null': 'null', 'a number': '5', '2,049 bytes': pad(2049), '40 KB': pad(40000),
    '2,049 bytes in fewer characters': JSON.stringify({ email: ok, x: 'é'.repeat(1010) }),
    'not UTF-8': new Uint8Array([...new TextEncoder().encode('{"email":"reader@example.test","x":"'), 0xff, 0x22, 0x7d]),
    ...Object.fromEntries([undefined, null, 5, true, {}, ['reader@example.test'], '', '   ', 'a@b.c', `${'a'.repeat(243)}@example.test`, 'reader', 'reader@example', 'a b@example.test', 'a@b@example.test', 'reader@example.test\n', 'reader\n@example.test', 'reader@example.test\r\nBcc: x@example.test', 'read\u0000er@example.test', 'reader\u0085@example.test', 'One<reader@example.test>', '"One"reader@example.test', 'reader,two@example.test', 'reader;two@example.test', '(one)reader@example.test'].map((email, i) => [`email ${i}: ${JSON.stringify(email)?.slice(0, 40)}`, JSON.stringify({ email })])),
    ...Object.fromEntries([5, true, {}, ['Ada'], 'a'.repeat(121), 'Ada\nBcc', 'Ada\u0007', 'Ada\u009f'].map((name, i) => [`name ${i}`, JSON.stringify({ email: ok, name })])),
  };
  assert.equal(pad(2049).length, 2049);
  for (const [what, raw] of Object.entries(bad)) {
    const r = await send(raw);
    assert.deepEqual([r.status, r.body, r.cors], [400, '{"error":"Valid email required"}', 'https://calvaryscribblings.co.uk'], what);
  }
  assert.deepEqual([rows, counts, mailed, order], [{}, {}, [], []]);
});
test('the longest and shortest it takes: 2,048 bytes, 6 and 254 characters, a name of 120, or none', async () => {
  const long = `${'a'.repeat(241)}@example.test`; assert.equal(long.length, 254);
  const s = JSON.stringify({ email: 'full@example.test', x: '' }), full = s.slice(0, -2) + 'x'.repeat(2048 - s.length) + '"}'; assert.equal(full.length, 2048);
  assert.equal((await send(full)).status, 200);
  for (const [i, b] of [{ email: 'a@b.cd' }, { email: long, name: 'n'.repeat(120) }, { email: 'plain@example.test', name: null }, { email: 'empty@example.test', name: '' }, { email: 'tag+one.two_three@example.test', name: 'Adé O’Neil' }].entries()) assert.equal((await join(b, network(i))).status, 200, JSON.stringify(b).slice(0, 40));
  assert.equal(mailed.length, 6);
});
test('the address is trimmed before it is kept and written to; the site’s own test accepts whatever this does', async () => {
  assert.equal((await join({ email: '  Reader@Example.test ' })).status, 200);
  assert.equal(Object.values(rows)[0].email, 'Reader@Example.test');
  assert.deepEqual(mailed, [['Reader@Example.test']]);
  const src = readFileSync('workers-external/calvary-newsletter.worker.js', 'utf8');
  assert.ok(src.includes(String(looksLikeEmail).match(/\/\^.*\$\//)[0]), 'the same shape as looksLikeEmail');
});

// ── how many ──
const over = '{"error":"Too many sign-ups just now. Try again later."}';
async function refused(b, ip) {
  const was = structuredClone(rows), sent = mailed.length; order = [];
  const r = await join(b, ip);
  assert.deepEqual([r.status, r.body, r.cors], [429, over, 'https://calvaryscribblings.co.uk']);
  assert.deepEqual([rows, mailed.length], [was, sent], 'nothing written, no email');
  assert.ok(order.every((o) => o === 'count'), 'and the list was not even read');
  return r;
}
test('one address: three a day, however it is typed and wherever from; the fourth is refused; tomorrow it may again', async () => {
  for (const [i, email] of ['reader@example.test', ' READER@example.test', 'Reader@Example.Test '].entries()) assert.equal((await join({ email }, network(i))).status, 200);
  await refused({ email: 'reader@example.test' }, network(9));
  assert.equal((await join({ email: someone() }, network(9))).status, 200, 'and nobody else is');
  mock.timers.setTime(NOW + 86400000);
  assert.equal((await join({ email: 'reader@example.test' }, network(9))).status, 200);
});
test('one network: the 21st in an hour is refused, and the next hour is open', async () => {
  for (let i = 0; i < 20; i++) assert.equal((await join({ email: someone() })).status, 200, `number ${i + 1}`);
  await refused({ email: someone() });
  mock.timers.setTime(NOW + 3600000);
  assert.equal((await join({ email: someone() })).status, 200);
});
test('one network: 60 in a day, whatever the hour', async () => {
  for (let h = 0; h < 3; h++) {
    mock.timers.setTime(NOW + h * 3600000);
    for (let i = 0; i < 20; i++) assert.equal((await join({ email: someone() })).status, 200, `hour ${h}, number ${i + 1}`);
  }
  mock.timers.setTime(NOW + 3 * 3600000);
  await refused({ email: someone() });
  assert.equal((await join({ email: someone() }, '203.0.113.10')).status, 200, 'the next network along is another one');
  mock.timers.setTime(NOW + 86400000);
  assert.equal((await join({ email: someone() })).status, 200);
});
test('the whole site: 400 a day', async () => {
  for (let i = 0; i < 400; i++) assert.equal((await join({ email: someone() }, network(i))).status, 200, `number ${i + 1}`);
  await refused({ email: someone() }, network(401));
});
test('a network over its own limit uses up nobody else’s', async () => {
  for (let i = 0; i < 500; i++) await join({ email: someone() });
  assert.equal(today()._all, 20);
  assert.equal((await join({ email: someone() }, network(1))).status, 200);
});
test('two at once at the last allowed: one is taken, one is not', async () => {
  const email = someone();
  for (let i = 0; i < 2; i++) await join({ email }, network(i));
  const r = await Promise.all([join({ email }, network(3)), join({ email }, network(4))]);
  assert.deepEqual(r.map((x) => x.status).sort(), [200, 429]);
});
test('an address on the list, one that left and a new one: the same answers, taken and refused', async () => {
  const on = someone(), left = someone(), fresh = someone();
  rows = { a: { email: on, status: 'active', leave: 'a'.repeat(32) }, b: { email: left, status: 'unsubscribed', leave: 'b'.repeat(32) } };
  const all = [];
  for (const [i, email] of [on, left, fresh].entries()) {
    const got = [];
    for (let k = 0; k < 4; k++) got.push(await join({ email }, network(i * 10 + k)));
    all.push(got);
  }
  assert.deepEqual(all[0].map((r) => r.status), [200, 200, 200, 429]);
  assert.deepEqual(all[1], all[0]); assert.deepEqual(all[2], all[0]);
});
test('counted before the list is read; and when the counts can’t be kept, nobody is let through', async () => {
  await join({ email: someone() });
  assert.deepEqual(order.slice(0, 4), ['count', 'count', 'count', 'count'], 'the reader’s own three and the site’s');
  assert.ok(order.indexOf('read') > 3);
  const was = structuredClone(rows), sent = mailed.length;
  const no = async (what, ip = IP, env = ENV) => { const r = await join({ email: someone() }, ip, env); assert.deepEqual([r.status, r.body], [503, '{"error":"Could not record subscription."}'], what); };
  store.down = (m) => m === 'PUT';
  for (const [what, answer] of Object.entries({ refused: () => new Response('no', { status: 401 }), unreachable: () => { throw new TypeError('secret words'); }, 'not a number': () => Response.json({ a: 1 }), empty: () => new Response(''), null: () => Response.json(null), zero: () => Response.json(0) })) { store.answer = answer; await no(what); }
  store.answer = () => new Response('no', { status: 500 });
  store.down = (m, p) => p.endsWith('/_all'); await no('only the site’s count');
  store.down = null;
  await no('no network to count', null); await no('not a network', 'nonsense'); await no('no secret to make a key from', IP, { ...ENV, FIREBASE_SECRET: '' });
  assert.deepEqual([rows, mailed.length], [was, sent]);
  assert.ok(!logs.join('\n').includes('@') && !logs.join('\n').includes(IP), 'no address or network in a log');
});
test('an answer never carries an error’s own words', async () => {
  const was = globalThis.fetch;
  globalThis.fetch = async (u, i) => { if (String(u).includes('/subscribers')) throw new TypeError('secret words'); return was(u, i); };
  try { const r = await join({ email: someone() }); assert.equal(r.status, 500); assert.equal(r.body, '{"error":"Could not record subscription."}'); } finally { globalThis.fetch = was; }
});

// ── what is kept ──
test('only keyed marks are kept, never an address or a network, and another key gives other marks', async () => {
  await join({ email: 'reader@example.test' });
  const mine = Object.keys(today()).sort();
  assert.equal(mine.length, 4);
  assert.deepEqual(mine.map((k) => k.replace(/[0-9a-f]{32}/, '#')), ['_all', 'a-#', 'n-#', 'n-#-h12']);
  const { createHash } = await import('node:crypto');
  for (const v of ['reader@example.test', IP, `a:reader@example.test`, `n:${IP}`]) assert.ok(!mine.join().includes(createHash('sha256').update(v).digest('hex').slice(0, 32)), 'not a plain hash either');
  assert.ok(!JSON.stringify(counts).includes('fixture-secret'));
});
test('IPv6 is counted by its /64, IPv4 inside IPv6 as itself', async () => {
  const mark = async (ip) => { counts = {}; assert.equal((await join({ email: someone() }, ip)).status, 200, ip); return Object.keys(today()).find((k) => /^n-[0-9a-f]{32}$/.test(k)); };
  const a = await mark('2001:db8:1:2:3:4:5:6');
  for (const same of ['2001:db8:1:2::1', '2001:DB8:0001:0002:ffff:ffff:ffff:ffff', '2001:db8:1:2::192.0.2.1']) assert.equal(await mark(same), a, same);
  for (const other of ['2001:db8:1:3::1', '2001:db8::2:3:4:5:6', IP]) assert.notEqual(await mark(other), a, other);
  assert.equal(await mark('::ffff:203.0.113.9'), await mark(IP));
  assert.equal(await mark('2001:db8::1'), await mark('2001:db8:0:0:5::'));
});
test('the first sign-up of a day clears every earlier day, and only those', async () => {
  counts = { [`d${DAY - 1}`]: { _all: 3 }, [`d${DAY - 9}`]: { _all: 1 }, [`d${DAY + 1}`]: { _all: 1 }, [`d${DAY}`]: { 'a-x': 1 } };
  await join({ email: someone() });
  assert.deepEqual(Object.keys(counts).sort(), [`d${DAY}`, `d${DAY + 1}`]);
  counts[`d${DAY - 1}`] = { _all: 1 };
  await join({ email: someone() });
  assert.ok(counts[`d${DAY - 1}`], 'and not on every one after it');
  counts = {}; store.down = (m) => m !== 'PUT';
  assert.equal((await join({ email: someone() })).status, 200, 'a clearing that fails holds nobody up');
});
