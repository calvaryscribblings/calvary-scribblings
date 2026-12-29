// WIN-3, ruling 87 — A LOCKED STORY'S QUIZ. A read opens the quiz if the story was open to everyone when the
// read was made, or if this reader can open the whole story now. /api/quiz run for real against the database
// emulator, on a server clock of its own; the marker is stood in for (tests/quiz/harness.mjs).
//
//   npm run test:quiz:emulator
import { test, describe, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { ENV, install, uninstall, wipe, get, patch, request, context, tokenFor, marker, resetMarker, counters } from './harness.mjs';
import { handleQuiz } from '../../functions/api/quiz.js';
import { SUBREQUEST_BUDGET } from '../../functions/api/_budget.js';

const SLUG = 'win3-fixture-story';
const UID = 'win3ReaderUid000000000000001';
const MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const NOW = Date.UTC(2027, 0, 5, 12);                    // Tuesday 5 January, Winter open
const LAST_WEEK = Date.UTC(2026, 11, 31, 9);             // Thursday 31 December: free until Sunday 3 January
const SUNDAY_NIGHT = Date.UTC(2027, 0, 3, 23, 50);
const AUGUST = Date.UTC(2026, 7, 12, 12);                // before the gate: every story was open
const EDITION = [{ id: 'test-edition', opensAt: Date.UTC(2027, 0, 2), closesAt: Date.UTC(2027, 0, 17) }];
const ESSAYS = ['An answer long enough for the fixture, about the tide and the stone.'];

async function call(action, body = {}, { now = NOW, editions = EDITION, fault = null } = {}) {
  const { ctx, settle } = context(request('/api/quiz', { body: { action, slug: SLUG, ...body }, token: tokenFor(UID) }), ENV);
  const own = globalThis.fetch;
  if (fault) globalThis.fetch = (i, init) => (fault.test(String(i)) ? Promise.resolve(new Response('no', { status: 500 })) : own(i, init));
  try {
    const res = await handleQuiz(ctx, { editions, now: () => now });
    await settle();
    return { status: res.status, ...(await res.json()) };
  } finally { globalThis.fetch = own; }
}
const hardball = (o) => call('hardball', { answer: 'by the lantern at the harbour' }, o);
const submit = (o) => call('submit', { mcqAnswers: [1], essayAnswers: ESSAYS }, o);
const status = (o) => call('status', {}, o);
const readAt = (at) => patch({ [`storyReads/${SLUG}/${UID}`]: at });
const story = (rec) => patch({ [`cms_stories_index/${SLUG}`]: { title: 'Win Three Fixture', author: 'Ada Fixture', published: true, category: 'short', publishedAtMs: LAST_WEEK, ...rec } });
const snapshot = async () => { const d = (await get('')) || {}; delete d.rate_limits; return d; };

before(install);
after(uninstall);
beforeEach(async () => {
  resetMarker();
  await wipe();
  await patch({
    [`story_bodies/${SLUG}`]: { content: '<p>Invented fixture prose.</p>' },
    [`cms_quizzes/${SLUG}`]: { mode: 'story', approvedAt: 1, hardball: { question: 'Fixture hardball question?' }, mcqs: [{ question: 'q', options: ['w', 'x', 'y', 'z'] }], essays: [{ question: 'Fixture essay' }] },
    [`cms_quiz_answers/${SLUG}`]: { mcqs: [{ correctAnswer: 1 }], hardball: { keywords: ['lantern', 'harbour'], minMatches: 2 }, essays: [{ keywordPool: ['tide', 'stone'], requiredMatches: 2 }] },
  });
  await story({});
  marker.essays = [1];
});

async function refused(o) {
  const was = await snapshot(); const n = marker.calls.length;
  for (const r of [await hardball(o), await submit(o)]) assert.deepEqual([r.status, r.code, r.error], [403, 'unread', 'Read the story first, then take its quiz.']);
  assert.equal(marker.calls.length, n, 'the marker was called');
  assert.deepEqual(await snapshot(), was, 'something was written');
  assert.equal(await get('rate_limits'), null, 'a cap was charged');
}
async function taken(o) {
  const h = await hardball(o);
  assert.deepEqual([h.status, h.passed], [200, true], JSON.stringify(h));
  const s = await submit(o);
  assert.deepEqual([s.status, s.scored?.edition], [200, 'test-edition'], JSON.stringify(s));
}

describe('WIN-3 · ruling 87: which reads open a locked story’s quiz', () => {
  test('a read made on the preview doesn’t: 403, nothing written, no cap charged, Claude never called; status says locked', async () => {
    await readAt(NOW - MIN);
    await refused();
    const s = await status();
    assert.deepEqual([s.status, s.read, s.locked], [200, false, true]);
  });
  test('no read at all on a locked story: refused, and locked', async () => {
    await refused();
    const s = await status();
    assert.deepEqual([s.read, s.locked], [false, true]);
  });
  test('a read in August, or in the story’s own free week, does', async () => {
    await readAt(AUGUST); await taken();
    await patch({ quiz_attempts: null, quiz_submissions: null, editions: null });
    await readAt(SUNDAY_NIGHT); await taken();
  });
  test('the week ends to the millisecond', async () => {
    const midnight = Date.UTC(2027, 0, 4);
    await readAt(midnight - 1); assert.equal((await status()).read, true);
    await readAt(midnight); assert.equal((await status()).read, false);
  });
  for (const [who, rec] of [
    ['a member', { [`users/${UID}/membership`]: 'gold' }],
    ['a Platinum member', { [`users/${UID}/membership`]: 'platinum' }],
    ['a day-pass holder', { [`memberships/${UID}/pass`]: { tier: 'gold', kind: 'day', expiresAt: NOW + HOUR } }],
    ['a gift’s receiver', { [`gift_grants/${UID}/${SLUG}`]: { giftId: 'A'.repeat(22), at: NOW - DAY } }],
  ]) {
    test(`${who} may take it, once read`, async () => {
      await patch(rec);
      const unread = await status();
      assert.deepEqual([unread.read, unread.locked], [false, false], 'open to them, only not read yet');
      assert.equal((await hardball()).code, 'unread');
      await readAt(NOW - MIN);
      const s = await status();
      assert.deepEqual([s.read, s.locked], [true, false]);
      await taken();
    });
  }
  test('a pass that has run out, and a gift of another story, open nothing', async () => {
    await readAt(NOW - MIN);
    await patch({ [`memberships/${UID}/pass`]: { tier: 'gold', kind: 'day', expiresAt: NOW - 1 }, [`gift_grants/${UID}/another-story`]: { giftId: 'A'.repeat(22), at: 1 } });
    await refused();
  });
  test('a poem and a Spotlight are open to all; this week’s story too', async () => {
    await readAt(NOW - MIN);
    for (const rec of [{ category: 'poetry' }, { category: 'news', subcategory: 'Spotlight' }, { publishedAtMs: NOW - HOUR }]) {
      await story(rec);
      const s = await status();
      assert.deepEqual([s.read, s.locked], [true, false], JSON.stringify(rec));
      await taken();
      await patch({ quiz_attempts: null, quiz_submissions: null, editions: null });
    }
  });
});

describe('WIN-3 · an attempt already under way can always be finished', () => {
  test('begun on Sunday night, finished on Monday after the story locks', async () => {
    await readAt(SUNDAY_NIGHT);
    assert.equal((await hardball({ now: SUNDAY_NIGHT + MIN })).passed, true);
    const s = await status({ now: Date.UTC(2027, 0, 4, 9) });
    assert.deepEqual([s.read, s.locked, s.attempt.stage], [true, false, 'main']);
    assert.equal((await submit({ now: Date.UTC(2027, 0, 4, 9) })).status, 200);
  });
  test('even when the read itself no longer counts (a pass that has since run out): the second try, then the questions', async () => {
    const pass = NOW + 10 * MIN;
    await readAt(NOW);
    await patch({ [`memberships/${UID}/pass`]: { tier: 'gold', kind: 'day', expiresAt: pass } });
    marker.hardball = false;
    assert.equal((await hardball()).triesLeft, 1);
    marker.hardball = true;
    const later = { now: pass + MIN };
    const s = await status(later);
    assert.deepEqual([s.read, s.locked, s.canBegin], [true, false, true]);
    assert.equal((await hardball(later)).passed, true);
    assert.equal((await submit(later)).status, 200);
    const done = await status(later);
    assert.deepEqual([done.read, done.locked, done.submitted], [false, true, true]);
  });
});

describe('WIN-3 · the membership read', () => {
  test('failing, it is 502 on every action that needs it, never unread, and nothing is written', async () => {
    await readAt(NOW - MIN);
    const was = await snapshot();
    for (const fault of [/\/memberships\//, new RegExp(`/users/${UID}/membership`), /\/gift_grants\//]) {
      for (const r of [await hardball({ fault }), await submit({ fault }), await status({ fault })]) assert.deepEqual([r.status, r.code], [502, 'unavailable']);
    }
    assert.equal(marker.calls.length, 0);
    assert.deepEqual(await snapshot(), was);
  });
  test('it is not made when the story, the read or the attempt already settles it', async () => {
    const fault = /\/memberships\/|\/users\/|\/gift_grants\//;
    await readAt(AUGUST);
    assert.equal((await status({ fault })).read, true);
    assert.equal((await hardball({ fault })).passed, true);
    assert.equal((await submit({ fault })).status, 200);
  });
  test('the busiest path stays within the subrequest budget', async () => {
    await patch({ [`users/${UID}/membership`]: 'gold', [`storyReads/${SLUG}/${UID}`]: NOW - MIN });
    const n = {};
    const claude = marker.mode;
    let i = 0;
    marker.mode = () => (i++ % 2 === 0 ? new Response('{}', { status: 529 }) : new Response(JSON.stringify({ content: [{ type: 'tool_use', name: 'evaluate_answers', input: { hardball: { passed: true }, essays: [{ score: 1 }] } }] }), { status: 200 }));
    for (const [k, f] of [['status', status], ['hardball', hardball], ['submit', submit]]) { counters.outbound = 0; assert.equal((await f()).status, 200); n[k] = counters.outbound; }
    marker.mode = claude;
    console.log(`subrequests, a member on a locked story: ${JSON.stringify(n)}`);
    for (const [k, v] of Object.entries(n)) assert.ok(v <= SUBREQUEST_BUDGET, `${k}: ${v}`);
  });
});
