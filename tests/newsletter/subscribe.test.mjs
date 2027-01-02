// MKT-1 — the newsletter Worker's /subscribe and /unsubscribe, run for real over an in-memory list.
// Invented addresses; the database and Resend are stood in for here, and nothing else can be reached.
import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NEWSLETTER_PLACES } from '../../app/lib/newsletter.js';

const DB = 'https://db.mkt1.test';
let rows, mailed, refuse;
const real = globalThis.fetch;
globalThis.fetch = async (input, init = {}) => {
  const u = new URL(String(input)), body = init.body ? JSON.parse(init.body) : null;
  if (u.href === 'https://api.resend.com/emails') { mailed.push(body.to[0]); return Response.json({ id: 'x' }); }
  assert.equal(u.origin, DB, 'nothing leaves');
  if (u.pathname.startsWith('/rate_limits/')) return Response.json(2);   // the counts: joining.test.mjs
  if (refuse) return Response.json({ error: 'refused' }, { status: 401 });
  const key = decodeURIComponent(u.pathname.replace(/^\/subscribers\/?|\.json$/g, ''));
  const put = (o, k, v) => { if (v === null) delete o[k]; else o[k] = v; };
  if (init.method === 'POST') rows[`-N${Object.keys(rows).length + 1}`] = body;
  else if (init.method === 'PATCH') {
    for (const [k, v] of Object.entries(body)) { const [a, b] = key ? [key, k] : k.split('/'); put((rows[a] ||= {}), b, v); }
  } else return Response.json(Object.keys(rows).length ? structuredClone(rows) : null);
  return Response.json({});
};
after(() => { globalThis.fetch = real; });
beforeEach(() => { rows = {}; mailed = []; refuse = false; });

const worker = (await import('../../workers-external/calvary-newsletter.worker.js')).default;
const ENV = { FIREBASE_DATABASE_URL: DB, FIREBASE_SECRET: 'fixture', RESEND_API_KEY: 'fixture', FROM_EMAIL: 'hello@example.test' };
const subscribe = async (b) => (await worker.fetch(new Request('https://n.test/subscribe', { method: 'POST', headers: { 'CF-Connecting-IP': '203.0.113.9' }, body: JSON.stringify(b) }), ENV)).status;
// SHARE-1: leaving is a press (a POST), by the reader's own code. Everything else about it: leave.test.mjs.
const leave = async (email) => (await worker.fetch(new Request(`https://n.test/unsubscribe?t=${Object.values(rows).find((r) => r.email.toLowerCase() === email && r.leave).leave}`, { method: 'POST' }), ENV)).status;
// who gets an issue: sendNewsletter's own filter
const copies = (email) => Object.values(rows).filter((s) => s.email && s.status !== 'unsubscribed' && s.email.toLowerCase() === email).length;
const READER = 'reader@example.test';

test('the Worker’s places are the site’s', () => {
  const src = readFileSync('workers-external/calvary-newsletter.worker.js', 'utf8');
  assert.deepEqual(JSON.parse(src.match(/const PLACES = (\[.*?\]);/s)[1]), NEWSLETTER_PLACES);
  assert.ok(src.includes('.filter(([, s]) => s?.email);') && src.includes('listed.filter(([, s]) => s.status !== "unsubscribed")'), 'copies() above is the send’s own filter');
});
test('a new reader gets a row with where they asked, and a welcome', async () => {
  assert.equal(await subscribe({ email: READER, name: 'Ada', place: 'sign-up' }), 200);
  const [r] = Object.values(rows);
  assert.match(r.leave, /^[0-9a-f]{32}$/);
  assert.deepEqual({ ...r, subscribedAt: '', leave: '' }, { email: READER, name: 'Ada', status: 'active', subscribedAt: '', leave: '', place: 'sign-up' });
  assert.deepEqual(mailed, [READER]);
});
test('an unknown place, or none, joins without one', async () => {
  for (const [i, place] of ['admin', { a: 1 }, undefined].entries()) {
    assert.equal(await subscribe({ email: `r${i}@example.test`, place }), 200);
    assert.equal('place' in Object.values(rows)[i], false);
  }
});
test('leave, rejoin, leave again: one row throughout, one copy while in, none after', async () => {
  await subscribe({ email: READER, name: 'Ada', place: 'story-end' });
  assert.equal(await leave(READER), 200);
  assert.equal(copies(READER), 0);
  assert.equal(await subscribe({ email: READER, place: 'fifty-to-one' }), 200);
  assert.equal(copies(READER), 1);
  assert.equal(Object.keys(rows).length, 1);
  assert.deepEqual({ ...Object.values(rows)[0], subscribedAt: '', leave: '' }, { email: READER, name: 'Ada', status: 'active', subscribedAt: '', leave: '', place: 'fifty-to-one' });
  await leave(READER);
  assert.equal(copies(READER), 0);
});
test('someone already left with two rows: leaving stops both', async () => {
  rows = { a: { email: READER, status: 'unsubscribed' }, b: { email: 'Reader@Example.test', status: 'active', leave: 'b'.repeat(32) }, c: { email: 'other@example.test', status: 'active' } };
  await leave(READER);
  assert.equal(copies(READER), 0);
  assert.equal(rows.c.status, 'active');
});
test('on the list already, however it is typed: the same 200, no second row, no second welcome', async () => {
  await subscribe({ email: READER });
  assert.equal(await subscribe({ email: ' READER@example.test' }), 200);
  assert.equal(Object.keys(rows).length, 1);
  assert.equal(mailed.length, 1);
});
test('a database that refuses is said, not hidden', async () => {
  rows = { a: { email: READER, status: 'active', leave: 'a'.repeat(32) } };
  refuse = true;
  assert.equal(await subscribe({ email: 'new@example.test' }), 502);
  assert.equal(await leave(READER), 502);
  assert.equal(mailed.length, 0);
});
