// MKT-1 — app/lib/newsletterAccount.js: the yes, the confirmed address, the retry, the once.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NEWSLETTER_CARD_ON, WORDS_SHOWN, answerYes, joinIfDue, keepAnswer } from '../../app/lib/newsletterAccount.js';

const stand = ({ rec = null, answers = ['joined'], failWrites = 0 } = {}) => {
  const s = { rec, asked: [], writes: [] };
  s.deps = {
    now: () => 1_800_000_000_000, wait: async () => {},
    read: async () => structuredClone(s.rec),
    write: async (p, v) => { if (failWrites-- > 0) throw new Error('refused'); s.writes.push(p); if (p.endsWith('/joined')) s.rec.joined = v; else s.rec = v; },
    join: async (b) => { s.asked.push(b); return answers.shift(); },
  };
  return s;
};
const user = (o = {}) => ({ uid: 'u1', email: 'ada@example.test', displayName: 'Ada', emailVerified: true, ...o });

test('a yes keeps its date, its place and the words shown, then joins', async () => {
  const s = stand();
  assert.equal(await answerYes(user(), 'completion', s.deps), 'joined');
  assert.deepEqual(s.rec, { answer: true, at: 1_800_000_000_000, place: 'completion', words: WORDS_SHOWN.completion, joined: 1_800_000_000_000 });
  assert.deepEqual(s.asked, [{ email: 'ada@example.test', name: 'Ada', place: 'completion' }]);
});
test('an unconfirmed address never joins; the first visit after it is confirmed does', async () => {
  const s = stand();
  assert.equal(await answerYes(user({ emailVerified: false }), 'sign-up', s.deps), 'waiting');
  assert.equal(s.rec.answer, true);
  assert.deepEqual(s.asked, []);
  assert.equal(await joinIfDue(user(), s.deps), 'joined');
  assert.equal(s.asked[0].place, 'sign-up');
});
test('a failed join is tried again next visit; already on the list is done; done is never asked again', async () => {
  const s = stand({ rec: { answer: true, place: 'sign-up' }, answers: ['failed', 'already'] });
  assert.equal(await joinIfDue(user(), s.deps), 'failed');
  assert.equal(s.rec.joined, undefined);
  assert.equal(await joinIfDue(user(), s.deps), 'already');
  assert.equal(await joinIfDue(user(), s.deps), 'nothing');
  assert.equal(s.asked.length, 2);
});
test('no answer, and a no, join nobody', async () => {
  for (const rec of [null, { answer: false, place: 'library-card' }]) {
    const s = stand({ rec });
    assert.equal(await joinIfDue(user(), s.deps), 'nothing');
    assert.deepEqual(s.asked, []);
  }
});
test('two calls at once are one join', async () => {
  const s = stand({ rec: { answer: true, place: 'sign-up' } });
  await Promise.all([joinIfDue(user(), s.deps), joinIfDue(user(), s.deps)]);
  assert.equal(s.asked.length, 1);
});
test('a refused write is tried twice and never throws', async () => {
  assert.equal(await keepAnswer('u1', { answer: true, place: 'sign-up' }, stand({ failWrites: 1 }).deps), true);
  const s = stand({ failWrites: 2 });
  assert.equal(await answerYes(user(), 'sign-up', s.deps), 'failed');
  assert.deepEqual(s.asked, []);
});
test('the library card is off, and every box says where it is', () => {
  assert.equal(NEWSLETTER_CARD_ON, false);
  assert.match(readFileSync('app/components/NewsletterInvite.js', 'utf8'), /place: 'story-end'/);
  assert.match(readFileSync('app/public-library/page.js', 'utf8'), /place: 'library'/);
});
