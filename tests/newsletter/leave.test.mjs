// SHARE-1 — joining, sending and leaving, on the real newsletter Worker over an in-memory list.
// Invented addresses; the database and Resend are stood in for here, and nothing else can be reached.
import { test, beforeEach, afterEach, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LEAVE_URL, leaveQuery } from '../../app/lib/newsletter.js';
import { retryOutcome } from '../../app/lib/newsletterOutcome.js';
import { BUILT_IN } from '../../app/lib/sources.js';

const DB = 'https://db.share1.test', PAGE = 'https://calvaryscribblings.co.uk/newsletter/leave';
let data, writes, mails, refuse, mailDown, logs;
const real = globalThis.fetch, realErr = console.error;
const walk = (path) => path.reduce((o, k) => o?.[k], data);
globalThis.fetch = async (input, init = {}) => {
  const u = new URL(String(input)), method = init.method || 'GET', body = init.body ? JSON.parse(init.body) : null;
  if (u.origin === 'https://api.resend.com') {
    if (mailDown?.(body)) return new Response('{}', { status: 500 });
    mails.push(...[body].flat());
    return Response.json({ id: 'x' });
  }
  assert.equal(u.origin, DB, 'nothing leaves');
  if (u.pathname.startsWith('/rate_limits/')) return Response.json(2);   // the counts: joining.test.mjs
  if (refuse?.(method, body, u.pathname)) return Response.json({ error: 'refused' }, { status: 401 });
  const path = decodeURIComponent(u.pathname).replace(/^\/|\.json$/g, '').split('/').filter(Boolean);
  if (method === 'GET') return Response.json(structuredClone(walk(path)) ?? null);
  writes.push({ method, path: path.join('/'), body });
  const at = (p) => p.reduce((o, k) => (o[k] ??= {}), data);
  if (method === 'POST') { const key = `-NinventedPushKy${String(writes.length).padStart(4, '0')}`; at(path)[key] = body; return Response.json({ name: key }); }
  if (method === 'DELETE') { delete at(path.slice(0, -1))[path.at(-1)]; return Response.json(null); }
  for (const [k, v] of Object.entries(body)) { const p = [...path, ...k.split('/')], o = at(p.slice(0, -1)); if (v === null) delete o[p.at(-1)]; else o[p.at(-1)] = v; }
  return Response.json({});
};
after(() => { globalThis.fetch = real; });
beforeEach(() => {
  data = {}; writes = []; mails = []; refuse = null; mailDown = null; logs = [];
  console.error = (...a) => logs.push(a.join(' '));
  mock.timers.enable({ apis: ['Date'], now: Date.parse('2027-01-08T12:00:00Z') });
});
afterEach(() => { console.error = realErr; mock.timers.reset(); });

const worker = (await import('../../workers-external/calvary-newsletter.worker.js')).default;
const ENV = { FIREBASE_DATABASE_URL: DB, FIREBASE_SECRET: 'fixture', RESEND_API_KEY: 'fixture', FROM_EMAIL: 'hello@example.test', NEWSLETTER_SEND_SECRET: 'nss' };
const ask = (method, path, init = {}) => worker.fetch(new Request(`https://n.test${path}`, { method, ...init, headers: { 'CF-Connecting-IP': '203.0.113.9', ...init.headers } }), ENV);
const admin = async (path, body) => { const r = await ask('POST', path, { headers: { authorization: 'Bearer nss' }, body: JSON.stringify(body) }); return { status: r.status, ...(await r.json()) }; };
const leave = async (q, init) => { const r = await ask('POST', `/unsubscribe?${q}`, init); return [r.status, await r.text()]; };
const A = 'ada@example.test', B = 'bola@example.test', code = (c) => c.repeat(32), CODE = /^[0-9a-f]{32}$/;
const OLD = (email) => `token=${encodeURIComponent(Buffer.from(email).toString('base64'))}`;
const text = (content) => ({ type: 'text', id: '1', format: 'cs-inline-v1', content });
const ISSUE = { subject: 'Issue 99', issueNumber: 99, blocks: [text('Hello.')] };
const linkIn = (m) => m.headers['List-Unsubscribe'].match(/^<https:\/\/calvary-newsletter\.calvarymediauk\.workers\.dev\/unsubscribe\?t=([0-9a-f]{32})>$/)?.[1];
const two = () => ({ a: { email: A, status: 'active', leave: code('a') }, b: { email: B, status: 'active', leave: code('b') } });

// ── opening the link ──
test('a GET changes nothing, reads nothing, and goes to the page with the code in the fragment', async () => {
  data.subscribers = two();
  const before = structuredClone(data); let reads = 0;
  refuse = () => { reads++; return false; };
  for (const [method, q, fragment] of [['GET', `t=${code('a')}`, `#t=${code('a')}`], ['HEAD', `t=${code('a')}`, `#t=${code('a')}`], ['GET', OLD(A), `#${OLD(A)}`],
    ['GET', 't=nonsense', ''], ['GET', '', ''], ['GET', 'token=%%%', ''], ['GET', `t=x&${OLD(A)}`, '']]) {
    const r = await ask(method, `/unsubscribe?${q}`);
    assert.deepEqual([r.status, r.headers.get('location'), r.headers.get('cache-control'), r.headers.get('referrer-policy')], [302, PAGE + fragment, 'no-store', 'no-referrer'], q);
  }
  assert.deepEqual([data, reads, writes], [before, 0, []]);
});
test('the page reads back exactly what the Worker sent it', async () => {
  const via = async (q) => leaveQuery(new URL((await ask('GET', `/unsubscribe?${q}`)).headers.get('location')).hash);
  assert.equal(await via(`t=${code('a')}`), `t=${code('a')}`);
  assert.equal(new URLSearchParams(await via(OLD('r>>>~?@example.test'))).get('token'), Buffer.from('r>>>~?@example.test').toString('base64'));
  assert.ok(readFileSync('workers-external/calvary-newsletter.worker.js', 'utf8').includes(`WORKER_URL = "${LEAVE_URL.replace(/\/unsubscribe$/, '')}"`));
  for (const bad of ['', '#', '#t=', '#t=zz', `#t=${code('A')}`, `#t=${code('a')}0`, '#other=1']) assert.equal(leaveQuery(bad), null, bad);
});

// ── pressing it ──
test('a press takes off every row with that address and nobody else; again is still 200', async () => {
  data.subscribers = { ...two(), c: { email: ' ADA@example.test', status: 'active', leave: code('c') } };
  assert.deepEqual(await leave(`t=${code('a')}`), [200, '']);
  assert.deepEqual(Object.values(data.subscribers).map((s) => s.status), ['unsubscribed', 'active', 'unsubscribed']);
  assert.equal(writes.length, 1);
  assert.deepEqual(await leave(`t=${code('a')}`), [200, '']);
  assert.equal(writes.length, 1, 'already off: nothing to write');
});
test('a mail app’s one-click POST comes through the same door: an empty 200', async () => {
  data.subscribers = two();
  assert.deepEqual(await leave(`t=${code('b')}`, { headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'List-Unsubscribe=One-Click' }), [200, '']);
  assert.equal(data.subscribers.b.status, 'unsubscribed');
});
test('a code we don’t know: 410, and nothing written', async () => {
  data.subscribers = { ...two(), odd: { email: 'odd@example.test', status: 'active', leave: '' }, none: null };
  for (const q of [`t=${code('0')}`, 't=', 't=undefined', 't=../a', '', 'token=', 'token=bm90LWFuLWFkZHJlc3M%3D', OLD('nobody@example.test'), `t=zz&${OLD(A)}`]) assert.deepEqual(await leave(q), [410, ''], q);
  data.subscribers = null;
  assert.deepEqual(await leave(`t=${code('a')}`), [410, '']);
  assert.deepEqual(writes, []);
});
test('a database that refuses the read or the write, or can’t be reached: 502, and no address in the log', async () => {
  data.subscribers = two();
  for (const how of [(m) => m === 'GET', (m) => m === 'PATCH', () => { throw new TypeError(`no route for ${A}`); }]) {
    refuse = how;
    assert.deepEqual(await leave(`t=${code('a')}`), [502, '']);
    assert.deepEqual(await leave(OLD(A)), [502, '']);
  }
  assert.equal(data.subscribers.a.status, 'active');
  assert.ok(logs.length && !/@|[0-9a-f]{32}/.test(logs.join()));
});
test('an older issue’s link needs the same press, to the end of 31 March 2027 in London; then 410', async () => {
  data.subscribers = two();
  mock.timers.setTime(Date.parse('2027-03-31T22:59:59Z'));        // 23:59:59 in London, on summer time by then
  assert.equal((await ask('GET', `/unsubscribe?${OLD(A)}`)).status, 302);
  assert.equal(data.subscribers.a.status, 'active');
  assert.deepEqual(await leave(OLD(A)), [200, '']);
  assert.equal(data.subscribers.a.status, 'unsubscribed');
  mock.timers.setTime(Date.parse('2027-03-31T23:00:00Z'));
  assert.deepEqual(await leave(OLD(B)), [410, '']);
  const r = await ask('GET', `/unsubscribe?${OLD(B)}`), body = await r.text();
  assert.equal(r.status, 410);
  assert.ok(body.includes(PAGE) && !body.includes(B));
  assert.equal(data.subscribers.b.status, 'active');
  assert.deepEqual(await leave(`t=${code('b')}`), [200, ''], 'a code has no end date');
});

// ── joining ──
test('joining: a code on the row, and a welcome that carries it and both headers, with no address in the link', async () => {
  await ask('POST', '/subscribe', { body: JSON.stringify({ email: A, name: 'Ada' }) });
  const [row] = Object.values(data.subscribers), [m] = mails;
  assert.match(row.leave, CODE);
  assert.equal(linkIn(m), row.leave);
  assert.equal(m.headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click');
  assert.ok(m.html.includes(`/unsubscribe?t=${row.leave}"`) && !m.html.includes('token=') && !m.html.includes(btoa(A)) && !m.html.includes(A));
});
test('on the list, off it or new: the box answers the same, after the same number of calls, and only a join is welcomed', async () => {
  data.subscribers = { a: { email: A, status: 'active' }, b: { email: B, status: 'unsubscribed', leave: code('b') } };
  const answers = [];
  for (const email of [A, B, 'new@example.test']) {
    const n = writes.length, r = await ask('POST', '/subscribe', { body: JSON.stringify({ email }) });
    answers.push(JSON.stringify([r.status, await r.text(), [...r.headers], writes.length - n]));
  }
  assert.equal(new Set(answers).size, 1);
  assert.deepEqual(mails.map((m) => m.to[0]), [B, 'new@example.test']);
  assert.match(data.subscribers.a.leave, CODE);
  assert.deepEqual([data.subscribers.a.status, data.subscribers.b.status, data.subscribers.b.leave], ['active', 'active', code('b')]);
  refuse = (m) => m !== 'GET';
  for (const email of [A, 'newer@example.test']) assert.equal((await ask('POST', '/subscribe', { body: JSON.stringify({ email }) })).status, 502, 'and a refused write too');
});
test('the welcome doesn’t hold up the answer, and one that fails says so without the address', async () => {
  mailDown = () => true;
  const waits = [];
  const r = await worker.fetch(new Request('https://n.test/subscribe', { method: 'POST', headers: { 'CF-Connecting-IP': '203.0.113.9' }, body: JSON.stringify({ email: A }) }), ENV, { waitUntil: (p) => waits.push(p) });
  assert.equal(r.status, 200); assert.equal(waits.length, 1);
  await Promise.all(waits);
  assert.ok(/welcome/.test(logs.join()) && !logs.join().includes('@'));
});

// ── sending ──
test('a send that finds rows without codes writes them first, in one write, and mails each reader their own', async () => {
  data.subscribers = { ...two(), c: { email: 'chi@example.test', status: 'active' }, d: { email: 'dele@example.test', status: 'active', leave: 'broken' }, gone: { email: 'gone@example.test', status: 'unsubscribed' } };
  let mailedAtWrite = null;
  refuse = (m, b, p) => { if (m === 'PATCH' && p === '/subscribers.json') mailedAtWrite = mails.length; return false; };
  assert.deepEqual([(await admin('/send', ISSUE)).sent, mailedAtWrite], [4, 0]);
  const codeWrites = writes.filter((w) => w.path === 'subscribers');
  assert.deepEqual(codeWrites.map((w) => Object.keys(w.body)), [['c/leave', 'd/leave']]);
  for (const m of mails) {
    const row = Object.values(data.subscribers).find((s) => s.email === m.to[0]);
    assert.match(row.leave, CODE); assert.equal(linkIn(m), row.leave);
    assert.ok(m.html.includes(`?t=${row.leave}"`) && m.text.includes(`?t=${row.leave}`));
    assert.ok(![m.html, m.text, JSON.stringify(m.headers)].some((s) => s.includes('@example.test') || s.includes(btoa(row.email)) || s.includes('GOES-HERE')));
  }
  assert.equal(new Set(mails.map(linkIn)).size, 4);
  assert.equal('leave' in data.subscribers.gone, false);
  writes = []; await admin('/send', ISSUE);
  assert.deepEqual(writes.filter((w) => w.path === 'subscribers'), [], 'the next send writes none');
});
test('a code write that fails: nothing is mailed, from the button or the clock', async () => {
  data.subscribers = { a: { email: A, status: 'active' } };
  data.newsletter_drafts = { 1798790800001: { ...ISSUE, status: 'scheduled', scheduledAt: '2027-01-08T09:00:00.000Z' } };
  refuse = (m, b, p) => m === 'PATCH' && p === '/subscribers.json';
  const r = await admin('/send', ISSUE);
  assert.equal(r.status, 502); assert.match(r.error, /unsubscribe links.*Nothing was sent/);
  assert.equal(data.newsletter_sends, undefined);
  await new Promise((done) => worker.scheduled({}, ENV, { waitUntil: (p) => p.then(done, done) }));
  assert.deepEqual(mails, []);
  assert.equal(data.newsletter_drafts[1798790800001].status, 'failed');
});
test('a test send: the reader’s own code when on the list; otherwise one that ends on the dead link, kept nowhere', async () => {
  data.subscribers = two();
  await admin('/send', { ...ISSUE, testEmail: A });
  assert.equal(linkIn(mails[0]), code('a'));
  writes = [];
  await admin('/send', { ...ISSUE, testEmail: 'stranger@example.test' });
  assert.match(linkIn(mails[1]), CODE);
  assert.deepEqual(writes, []);
  assert.deepEqual(await leave(`t=${linkIn(mails[1])}`), [410, '']);
});
test('"Retry the ones that failed" skips anyone who has left since', async () => {
  data.subscribers = two();
  mailDown = () => true;
  const { sendId } = await admin('/send', ISSUE);
  assert.deepEqual(data.newsletter_sends[sendId].failedRecipients, [A, B]);
  await leave(`t=${code('a')}`);
  mailDown = null;
  const r = await admin('/retry', { sendId });
  assert.deepEqual([r.sent, r.stillFailed, mails.map((m) => m.to[0]), linkIn(mails[0])], [1, 0, [B], code('b')]);
  assert.equal(data.newsletter_sends[sendId].failedRecipients, undefined);
});
test('a retry where everyone has left mails nobody, owes nobody, and says so', async () => {
  data.subscribers = two();
  mailDown = () => true;
  const { sendId } = await admin('/send', ISSUE);
  await leave(`t=${code('a')}`); await leave(`t=${code('b')}`);
  mailDown = null;
  const r = await admin('/retry', { sendId });
  assert.deepEqual([r.status, r.sent, r.stillFailed, r.failedRecipients, mails.length], [200, 0, 0, undefined, 0]);
  assert.equal(data.newsletter_sends[sendId].failedRecipients, undefined);
  assert.match(retryOutcome({ httpStatus: 200, data: r }).message, /^Nobody was mailed/);
});
test('a retry stopped before it mails still owes everyone it owed', async () => {
  data.subscribers = { a: { email: A, status: 'active' }, b: { email: B, status: 'active' } };
  mailDown = () => true;
  const { sendId } = await admin('/send', ISSUE);
  mailDown = null;
  for (const how of [(m, b, p) => m === 'GET' && p === '/subscribers.json', (m, b, p) => { if (p === '/subscribers.json') throw new TypeError('network'); return false; }]) {
    refuse = how;
    const r = await admin('/retry', { sendId });
    assert.equal(r.status, 502);
    assert.deepEqual([data.newsletter_sends[sendId].failedRecipients, mails.length], [[A, B], 0]);
  }
});

// ── the label ──
test('every link to the site gets ?via=newsletter once; images, other sites and our own label are left alone', async () => {
  data.subscribers = { a: { email: A, status: 'active', leave: code('a') } };
  const S = 'https://calvaryscribblings.co.uk';
  await admin('/send', { ...ISSUE, blocks: [
    text(`[one](${S}/membership) [two](${S}/gifts?a=1&b=2#top) [three](${S}/stories/x?via=lynda) [four](${S}/p.png) [five](https://calvaryscribblings.co.uk.example.test/x) [six](https://www.calvaryscribblings.co.uk/about#us) [seven](https://og.calvaryscribblings.co.uk/x) [eight](https://example.test/?u=${S}/y)`),
    text(`Plain ${S}/voices. And ${S}, too.`),
    { type: 'story', id: 's', slug: 'invented-tale', title: 'The Invented Tale', author: 'Ada Fixture', cover: `${S}/covers/x.webp`, excerpt: 'It began.' },
    { type: 'image', id: 'i', src: `${S}/pic.webp`, alt: 'A shore' },
  ] });
  const { html, text: plain } = mails[0];
  const hrefs = [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(hrefs.slice(0, 8), [`${S}/membership?via=newsletter`, `${S}/gifts?a=1&amp;b=2&amp;via=newsletter#top`, `${S}/stories/x?via=lynda`, `${S}/p.png`,
    'https://calvaryscribblings.co.uk.example.test/x', 'https://www.calvaryscribblings.co.uk/about?via=newsletter#us', 'https://og.calvaryscribblings.co.uk/x', `https://example.test/?u=${S}/y`]);
  assert.deepEqual(hrefs.slice(8), [`${S}/stories/invented-tale?via=newsletter`, `${S}/stories/invented-tale?via=newsletter`, `${S}/?via=newsletter`, `https://calvary-newsletter.calvarymediauk.workers.dev/unsubscribe?t=${code('a')}`]);
  for (const [, src] of html.matchAll(/src="([^"]+)"/g)) assert.ok(!src.includes('via='), src);
  assert.ok(html.includes(`src="${S}/covers/x.webp"`));
  assert.ok(plain.includes(`Plain ${S}/voices?via=newsletter. And ${S}/?via=newsletter, too.`), plain);
  assert.ok(plain.includes(`(${S}/gifts?a=1&b=2&via=newsletter#top)`) && plain.includes(`(${S}/stories/x?via=lynda)`));
  assert.ok(!/via=newsletter[^\s]*via=/.test(html + plain));
  assert.ok(!JSON.stringify(data.newsletter_sends).includes('via=newsletter'), 'the archive keeps the issue as it was written');
  assert.ok(BUILT_IN.includes('newsletter'));
});
