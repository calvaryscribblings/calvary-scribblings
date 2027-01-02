// MKT-1 — app/lib/newsletter.js: one request, four answers, and never a throw.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NEWSLETTER_PLACES, SUBSCRIBE_URL, joinNewsletter, looksLikeEmail } from '../../app/lib/newsletter.js';

const answer = (status) => { const sent = []; return { sent, fetchImpl: async (u, i) => { sent.push([u, JSON.parse(i.body)]); return { ok: status < 300, status }; } }; };

test('it sends the trimmed address, the name when there is one, and the place', async () => {
  const a = answer(200);
  assert.equal(await joinNewsletter({ email: ' a@example.test ', name: ' Ada ', place: 'library' }, a), 'joined');
  assert.equal(await joinNewsletter({ email: 'a@example.test', name: '', place: 'library' }, a), 'joined');
  assert.deepEqual(a.sent, [[SUBSCRIBE_URL, { email: 'a@example.test', name: 'Ada', place: 'library' }], [SUBSCRIBE_URL, { email: 'a@example.test', place: 'library' }]]);
});
test('409 is already on the list; 400 a bad address; 429 later; the rest, and no connection, a failure', async () => {
  const at = (s) => joinNewsletter({ email: 'a@example.test', place: 'library' }, answer(s));
  assert.deepEqual([await at(409), await at(400), await at(429), await at(500), await at(502), await at(503)], ['already', 'invalid', 'later', 'failed', 'failed', 'failed']);
  assert.equal(await joinNewsletter({ email: 'a@example.test', place: 'library' }, { fetchImpl: async () => { throw new TypeError('offline'); } }), 'failed');
});
test('a malformed address is never sent', async () => {
  for (const v of ['', 'a', 'a@b', '@example.test', 'a b@example.test', null]) {
    const a = answer(200);
    assert.equal(looksLikeEmail(v), false);
    assert.equal(await joinNewsletter({ email: v, place: 'library' }, a), 'invalid');
    assert.equal(a.sent.length, 0);
  }
});
test('the places are plain labels, each once', () => {
  assert.equal(new Set(NEWSLETTER_PLACES).size, NEWSLETTER_PLACES.length);
  for (const p of NEWSLETTER_PLACES) assert.match(p, /^[a-z-]{3,20}$/);
});
