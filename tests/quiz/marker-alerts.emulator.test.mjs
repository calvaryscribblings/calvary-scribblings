// WIN-2 — WHEN MARKING STOPS, IKENNA HEARS. /api/quiz run for real against the database emulator, with Claude
// and Resend stood in for (tests/quiz/harness.mjs). Nothing here reaches production, Anthropic or Resend.
//
//   npm run test:quiz:emulator
import { test, describe, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { ENV, install, uninstall, wipe, get, set, patch, request, context, tokenFor, marker, resetMarker, counters, mail, claims } from './harness.mjs';
import { handleQuiz } from '../../functions/api/quiz.js';
import { callMarker } from '../../functions/api/_quizMarker.js';
import { SUBREQUEST_BUDGET } from '../../functions/api/_budget.js';

const SLUG = 'win2-fixture-story';
const UID = 'win2ReaderUid000000000000001';
const DAY = 86400000, HOUR = 3600000;
const ESSAYS = ['An answer long enough for the fixture, about the tide and the stone.', 'Another answer long enough for the fixture, salt and a gull.'];
const ANSWER = 'the lantern and the harbour';
const SECRET = 'Claude’s own words naming the fixture';
const NOON = Date.UTC(2027, 0, 2, 14, 5);              // 14:05 on Saturday 2 January, in London
const EDITION = [{ id: 'test-edition', opensAt: NOON - 14 * HOUR, closesAt: NOON + 14 * DAY }];

const reply = (status, error = null, headers = {}) => () => new Response(error ? JSON.stringify({ type: 'error', error }) : '', { status, headers });
const overloaded = reply(529, { type: 'overloaded_error', message: SECRET });
const passes = () => new Response(JSON.stringify({ content: [{ type: 'tool_use', name: 'evaluate_answers', input: { hardball: { passed: true, confidence: 'high', reasoning: 'r' } } }] }), { status: 200 });
/** Claude answers with each of these in turn, then keeps giving the last. */
const claude = (...turns) => { let i = 0; marker.mode = (req) => turns[Math.min(i++, turns.length - 1)](req); };

async function hardball({ now = NOON, editions = EDITION, env = ENV, slow = false } = {}) {
  const { ctx, settle } = context(request('/api/quiz', { body: { action: 'hardball', slug: SLUG, answer: ANSWER }, token: tokenFor(UID) }), env);
  const res = await handleQuiz(ctx, { editions, now: () => now });
  const out = { status: res.status, body: await res.json() };
  if (!slow) await settle();
  return { ...out, settle };
}
const hardballAt = hardball;
const charged = async () => Number(await get(`rate_limits/evalq/day/d${Math.floor(Date.now() / DAY)}/_all`)) || 0;
const alerts = async (kind = 'quiz_marker') => (await get(`ops/editor_alerts/${kind}`)) || {};

// Everything logged, to be searched for what must never be there.
const logged = [];
const real = {};
before(() => { install(); for (const k of ['log', 'warn', 'error', 'info']) { real[k] = console[k]; console[k] = (...a) => logged.push(a.map(String).join(' ')); } });
after(() => { Object.assign(console, real); uninstall(); });
beforeEach(async () => {
  resetMarker(); logged.length = 0;
  await wipe();
  await patch({
    [`cms_stories_index/${SLUG}`]: { title: 'Win Two Fixture', author: 'Ada Fixture', published: true },
    [`story_bodies/${SLUG}`]: { content: '<p>Invented fixture prose.</p>' },
    [`cms_quizzes/${SLUG}`]: { mode: 'story', approvedAt: 1, hardball: { question: 'Fixture hardball question?' }, mcqs: [{ question: 'q', options: ['w', 'x', 'y', 'z'] }], essays: [0, 1].map((i) => ({ question: `Fixture essay ${i}` })) },
    [`cms_quiz_answers/${SLUG}`]: { mcqs: [{ correctAnswer: 1 }], hardball: { keywords: ['lantern', 'harbour'], minMatches: 2 }, essays: [{ keywordPool: ['tide', 'stone'], requiredMatches: 2 }, { keywordPool: ['salt', 'gull'], requiredMatches: 2 }] },
    [`storyReads/${SLUG}/${UID}`]: 1_790_000_000_000,
  });
});

describe('WIN-2 · one more try', () => {
  test('a 529, then an answer: marked by Claude, two calls, one charge, no email', async () => {
    claude(overloaded, passes);
    const r = await hardball();
    assert.deepEqual([r.status, r.body.passed, marker.calls.length], [200, true, 2]);
    assert.deepEqual(marker.calls[0], marker.calls[1], 'the same question, asked again');
    assert.equal((await get(`quiz_attempts/${UID}/${SLUG}`)).hardball.evaluator, 'claude-sonnet-4-6');
    assert.equal(await charged(), 1);
    assert.deepEqual([mail.sent, await alerts()], [[], {}]);
  });
  for (const [what, first] of [['a dropped connection', () => { throw new TypeError('fetch failed'); }], ...[408, 409, 429, 500, 503].map((s) => [`a ${s}`, reply(s)])]) {
    test(`${what} is tried again`, async () => {
      claude(first, passes);
      assert.deepEqual([(await hardball()).status, marker.calls.length], [200, 2]);
    });
  }
  const timeout = () => { throw new DOMException('timed out', 'TimeoutError'); };
  for (const [what, first] of [['a timeout', timeout], ...[400, 404, 413, 422].map((s) => [`a ${s}`, reply(s)]), ['an empty result', () => new Response('{"content":[]}', { status: 200 })], ['a malformed one', () => new Response('nonsense', { status: 200 })]]) {
    test(`${what} is not`, async () => {
      claude(first, passes);
      assert.deepEqual([(await hardball()).status, marker.calls.length], [503, 1]);
    });
  }
  test('x-should-retry is followed, either way', async () => {
    claude(reply(529, null, { 'x-should-retry': 'false' }), passes);
    assert.deepEqual([(await hardball()).status, marker.calls.length], [503, 1]);
    marker.calls = [];
    claude(reply(400, null, { 'x-should-retry': 'true' }), passes);
    assert.deepEqual([(await hardball()).status, marker.calls.length], [200, 2]);
  });

  // The clock and the wait, stood in for: `took` is how long the first call ran.
  async function timed(took, headers = {}) {
    let t = 1_000_000; const waits = [];
    claude(() => { t += took; return reply(529, null, headers)(); }, passes);
    const out = await callMarker(ENV, { kind: 'hardball', prompt: 'p', now: () => t, wait: async (ms) => { waits.push(ms); t += ms; } }).then(() => 'marked', () => 'failed');
    return { out, calls: marker.calls.splice(0).length, waits };
  }
  test('the wait is what retry-after says, up to 5 seconds, or else 1', async () => {
    assert.deepEqual((await timed(10)).waits, [1000]);
    assert.deepEqual((await timed(10, { 'retry-after': '3' })).waits, [3000]);
    assert.deepEqual((await timed(10, { 'retry-after': '60' })).waits, [5000]);
    assert.deepEqual((await timed(10, { 'retry-after': 'nonsense' })).waits, [1000]);
  });
  test('a 529 that took 32 seconds isn’t tried again; the second try needs 15 of the 45 left', async () => {
    assert.deepEqual(await timed(32_000), { out: 'failed', calls: 1, waits: [] });
    assert.deepEqual(await timed(29_001), { out: 'failed', calls: 1, waits: [] });
    assert.deepEqual(await timed(29_000), { out: 'marked', calls: 2, waits: [1000] });
  });
  test('both tries share the 45 seconds: the second is given only what is left', async () => {
    const given = []; const own = AbortSignal.timeout;
    AbortSignal.timeout = (ms) => { given.push(ms); return own.call(AbortSignal, ms); };
    try { await timed(20_000); } finally { AbortSignal.timeout = own; }
    assert.deepEqual(given, [45_000, 24_000]);
  });
});

describe('WIN-2 · telling Ikenna', () => {
  test('two 529s in an edition: 503, nothing written, one email, in these words', async () => {
    claude(overloaded);
    const r = await hardball();
    assert.deepEqual([r.status, r.body.code, marker.calls.length], [503, 'marker_unavailable', 2]);
    assert.equal(r.body.error, 'We couldn’t check that just now. Your try wasn’t used. Please try again.');
    assert.equal(await get(`quiz_attempts/${UID}`), null);
    assert.equal(await charged(), 1);
    assert.equal(mail.sent.length, 1);
    assert.equal(mail.sent[0].subject, '[alert] Quizzes can\'t be marked');
    assert.equal(mail.sent[0].text, 'A reader\'s quiz couldn\'t be marked at 14:05 on Saturday 2 January, London time.\nTheir try wasn\'t used.\nClaude was busy or slow to answer. That usually clears by itself.');
    assert.deepEqual(Object.keys(await alerts()), ['busy-2027-01-02-14']);
  });
  test('two 529s outside one: marked by keywords, and one email', async () => {
    claude(overloaded);
    const r = await hardball({ editions: [] });
    assert.deepEqual([r.status, r.body.passed], [200, true]);
    assert.equal((await get(`quiz_attempts/${UID}/${SLUG}`)).hardball.fallback, true);
    assert.equal(mail.sent.length, 1);
    assert.equal(mail.sent[0].subject, '[alert] Quizzes are being marked by keywords');
    assert.equal(mail.sent[0].text, 'A reader\'s quiz couldn\'t be marked at 14:05 on Saturday 2 January, London time.\nIt was marked by keywords instead.\nClaude was busy or slow to answer. That usually clears by itself.');
  });
  test('essays too: submit refuses, keeps the attempt, and emails once', async () => {
    await patch({ [`quiz_attempts/${UID}/${SLUG}`]: { key: '-Ofixture', startedAt: 1, stage: 'main', tries: 1, passedOnTry: 1 } });
    claude(overloaded);
    const { ctx, settle } = context(request('/api/quiz', { body: { action: 'submit', slug: SLUG, mcqAnswers: [1], essayAnswers: ESSAYS }, token: tokenFor(UID) }));
    const res = await handleQuiz(ctx, { editions: EDITION, now: () => NOON });
    await settle();
    assert.equal(res.status, 503);
    assert.equal((await get(`quiz_attempts/${UID}/${SLUG}`)).stage, 'main');
    assert.equal(mail.sent.length, 1);
  });

  const CREDIT = 'The site\'s Claude credit or spending limit has run out. Top it up on the Billing page at platform.claude.com.';
  const KEY = 'Claude refused the site\'s key. Ask for the steps to replace it in the platform chat.';
  const STOP = 'Nobody can finish a quiz until this is put right.';
  const OTHER = (d) => `Claude's reply wasn't one we expected: ${d}. Take this line to the platform chat.`;
  const said = (type, message = SECRET, details) => ({ type, message, ...(details ? { details } : {}) });
  const REASONS = [
    ['a 401', reply(401, said('authentication_error')), 'key', KEY],
    ['a 403', reply(403, said('permission_error')), 'key', KEY],
    ['a 402', reply(402, said('billing_error')), 'credit', CREDIT],
    ['a billing_error by any other number', reply(400, said('billing_error')), 'credit', CREDIT],
    ['a spending-limit 429', reply(429, said('rate_limit_error', SECRET, { error_code: 'enforced_spend_limit_reached' })), 'credit', CREDIT],
    ['a 400 about credit', reply(400, said('invalid_request_error', `Your credit balance is too low. ${SECRET}`)), 'credit', CREDIT],
    // The limit Ikenna can set in the console says "usage limits", never "spending" (docs: rate-limits).
    ['a 400 from a limit set in the console', reply(400, said('invalid_request_error', `You have reached your specified API usage limits. ${SECRET}`)), 'credit', CREDIT],
    ['a 404', reply(404, said('not_found_error')), 'other', OTHER('404 not_found_error')],
    ['any other 400', reply(400, said('invalid_request_error')), 'other', OTHER('400 invalid_request_error')],
    ['an empty result', () => new Response('{"content":[]}', { status: 200 }), 'other', OTHER('200 no result')],
    ['a malformed result', () => new Response('{"content":[{"type":"tool_use","name":"evaluate_answers","input":{"hardball":{}}}]}', { status: 200 }), 'other', OTHER('200 malformed result')],
  ];
  for (const [what, turn, reason, line] of REASONS) {
    test(`${what}: one call, the ${reason} email, no second that hour, another the next`, async () => {
      claude(turn);
      assert.equal((await hardball()).status, 503);
      assert.equal(marker.calls.length, 1);
      assert.equal(mail.sent.length, 1);
      const lines = mail.sent[0].text.split('\n');
      assert.deepEqual(lines.slice(1), reason === 'other' ? ['Their try wasn\'t used.', line] : ['Their try wasn\'t used.', STOP, line]);
      await hardball({ now: NOON + 54 * 60_000 });                          // 14:59
      assert.equal(mail.sent.length, 1, 'a second in the same hour');
      await hardball({ now: NOON + 55 * 60_000 });                          // 15:00
      assert.equal(mail.sent.length, 2, 'none in the next hour');
      assert.deepEqual(Object.keys(await alerts()).sort(), [`${reason}-2027-01-02-14`, `${reason}-2027-01-02-15`]);
    });
  }
  test('busy, while an edition is open: once an hour, like the others (ruling 90)', async () => {
    claude(reply(529, null, { 'x-should-retry': 'false' }));
    await hardball(); await hardball({ now: NOON + 54 * 60_000 });
    assert.equal(mail.sent.length, 1);
    await hardball({ now: NOON + 55 * 60_000 });
    assert.equal(mail.sent.length, 2);
    assert.deepEqual(Object.keys(await alerts()).sort(), ['busy-2027-01-02-14', 'busy-2027-01-02-15']);
  });
  test('busy, outside one: once a day; each reason has its own claim', async () => {
    const hardball = async (o = {}) => { await set('quiz_attempts', null); return hardballAt({ editions: [], ...o }); };
    claude(reply(529, null, { 'x-should-retry': 'false' }));
    await hardball(); await hardball({ now: NOON + 5 * HOUR });
    assert.equal(mail.sent.length, 1);
    claude(reply(401)); await hardball();
    assert.equal(mail.sent.length, 2);
    claude(reply(529, null, { 'x-should-retry': 'false' })); await hardball({ now: NOON + 10 * HOUR });   // 00:05 on Sunday
    assert.equal(mail.sent.length, 3);
  });
  test('the hour and the date are London’s, in summer too', async () => {
    claude(reply(401));
    await hardball({ now: Date.UTC(2027, 6, 1, 23, 30), editions: [] });
    assert.match(mail.sent[0].text, /at 00:30 on Friday 2 July, London time\./);
    assert.deepEqual(Object.keys(await alerts()), ['key-2027-07-02-00']);
  });

  test('Resend down, the claim refused, or no waitUntil at all: the reader’s answer is the same', async () => {
    claude(reply(401));
    const usual = await hardball(); assert.equal(mail.sent.length, 1);
    await set('ops', null); mail.down = true;
    const down = await hardball();
    mail.down = false; claims.refuse = true;
    const refused = await hardball();
    claims.refuse = false; await set('ops', null);
    const { ctx } = context(request('/api/quiz', { body: { action: 'hardball', slug: SLUG, answer: ANSWER }, token: tokenFor(UID) }));
    const bare = await handleQuiz({ ...ctx, waitUntil: () => { throw new Error('gone'); } }, { editions: EDITION, now: () => NOON });
    for (const r of [down, refused, { status: bare.status, body: await bare.json() }]) assert.deepEqual([r.status, r.body], [usual.status, usual.body]);
    assert.equal(usual.status, 503);
    // That last email went out with nothing holding it: let it finish before the next test begins.
    while (!Object.values(await alerts()).some((a) => a.sent)) await new Promise((ok) => setTimeout(ok, 20));
  });
  test('the reader never waits for the email, and waitUntil holds it until it is sent', async () => {
    let let_go; mail.hang = new Promise((r) => { let_go = r; });
    claude(reply(401));
    const r = await hardball({ slow: true });
    assert.deepEqual([r.status, mail.sent.length], [503, 0]);
    let settled = false; const done = r.settle().then(() => { settled = true; });
    await new Promise((ok) => setTimeout(ok, 300));
    assert.equal(settled, false, 'waitUntil was not given the email');
    let_go(); await done;
    assert.equal(mail.sent.length, 1);
  });

  test('no email, log line or record carries the reader, the story, the answer, the key or Claude’s message', async () => {
    const everything = [];
    for (const turn of [...REASONS.map((r) => r[1]), overloaded, () => { throw new TypeError(`fetch failed: ${SECRET}`); }, reply(404, { type: `${SECRET} ${UID}`, message: SECRET, details: { error_code: SECRET } })]) {
      for (const editions of [EDITION, []]) {
        await patch({ ops: null, [`quiz_attempts/${UID}`]: null, 'rate_limits': null });
        claude(turn);
        await hardball({ editions });
        everything.push(JSON.stringify(await get('ops')));
      }
    }
    assert.equal(mail.sent.length, everything.length, 'one email for each');
    everything.push(...mail.sent.map((m) => `${m.subject}\n${m.text}`), ...logged);
    for (const never of [UID, `${UID}@example.test`, SLUG, 'Win Two Fixture', 'Ada Fixture', 'fixture prose', 'hardball question', ANSWER, ENV.ANTHROPIC_API_KEY, SECRET]) {
      assert.equal(everything.filter((s) => s.includes(never)).length, 0, `something carries: ${never}`);
    }
    assert.ok(logged.some((l) => /marker/.test(l) && /401 authentication_error/.test(l)), 'the log still says what happened');
  });

  test('every path stays within the subrequest budget', async () => {
    const worst = {};
    for (const editions of [EDITION, []]) {
      await patch({ quiz_attempts: null, quiz_submissions: null, editions: null, ops: null, rate_limits: null });
      claude(overloaded); counters.outbound = 0;
      assert.equal((await hardball({ editions })).status, editions.length ? 503 : 200); worst[`hardball ${editions.length}`] = counters.outbound;
      await set(`quiz_attempts/${UID}/${SLUG}`, { key: '-Ofixture', startedAt: 1, stage: 'main', tries: 1, passedOnTry: 1 });
      claude(overloaded); counters.outbound = 0; await patch({ ops: null, rate_limits: null });
      const { ctx, settle } = context(request('/api/quiz', { body: { action: 'submit', slug: SLUG, mcqAnswers: [1], essayAnswers: ESSAYS }, token: tokenFor(UID) }));
      await handleQuiz(ctx, { editions, now: () => NOON }); await settle(); worst[`submit ${editions.length}`] = counters.outbound;
      if (editions.length) {   // the longest path that marks: a second try that works, then every write
        const essays = () => new Response(JSON.stringify({ content: [{ type: 'tool_use', name: 'evaluate_answers', input: { essays: [1, 1].map((score) => ({ score })) } }] }), { status: 200 });
        claude(overloaded, essays); counters.outbound = 0; await patch({ rate_limits: null });
        const again = context(request('/api/quiz', { body: { action: 'submit', slug: SLUG, mcqAnswers: [1], essayAnswers: ESSAYS }, token: tokenFor(UID) }));
        assert.equal((await handleQuiz(again.ctx, { editions, now: () => NOON })).status, 200); await again.settle(); worst['submit, marked'] = counters.outbound;
      }
    }
    real.log(`subrequests: ${JSON.stringify(worst)}`);
    for (const [k, n] of Object.entries(worst)) assert.ok(n <= SUBREQUEST_BUDGET, `${k}: ${n}`);
  });
});

describe('WIN-2 · the site-wide cap', () => {
  const all = () => `rate_limits/evalq/day/d${Math.floor(Date.now() / DAY)}`;
  test('one email a day, with the number and the time from the verdict; Claude is never called', async () => {
    await set(`${all()}/_all`, 2000);
    const r = await hardball();
    assert.deepEqual([r.status, r.body.code], [429, 'rate_limited']);
    await hardball();
    assert.equal(mail.sent.length, 1);
    assert.equal(mail.sent[0].subject, '[alert] Quizzes have reached today\'s limit');
    const at = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(Math.ceil((Date.now() + 1) / DAY) * DAY);
    assert.equal(mail.sent[0].text, `Readers have had 2,000 answers marked today, the most the site allows. Marking starts again at ${at}, London time.`);
    assert.equal(Object.keys(await alerts('quiz_marker_cap')).length, 1);
    assert.equal(marker.calls.length, 0);
  });
  test('outside an edition it is the smaller number', async () => {
    await set(`${all()}/_all`, 1000);
    await hardball({ editions: [] });
    assert.match(mail.sent[0].text, /^Readers have had 1,000 answers/);
  });
  test('a reader’s own cap sends nothing, and the log names no reader', async () => {
    await set(`${all()}/${UID}`, 200);
    assert.equal((await hardball()).status, 429);
    assert.deepEqual([mail.sent.length, await get('ops')], [0, null]);
    assert.equal(logged.filter((l) => l.includes(UID)).length, 0);
  });
  test('the limiter unavailable sends nothing either', async () => {
    const own = globalThis.fetch;
    globalThis.fetch = (i, init) => (String(i).includes('/rate_limits/') ? Promise.resolve(new Response('no', { status: 500 })) : own(i, init));
    try { assert.equal((await hardball()).status, 503); } finally { globalThis.fetch = own; }
    assert.equal(mail.sent.length, 0);
  });
});
