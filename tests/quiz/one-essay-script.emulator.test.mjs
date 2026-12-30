// WIN-4.1, ruling 103 — scripts/quizzes/one-essay.mjs on a FIXTURE, through the real guard, against the
// database and Storage emulators. Invented records only.
//
//   npm run test:quiz:migration
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { openGuard } from '../../scripts/safety/guard.mjs';
import { runOneEssay, planOneEssay } from '../../scripts/quizzes/one-essay.mjs';

process.env.FIREBASE_DATABASE_EMULATOR_HOST ||= '127.0.0.1:9000';
process.env.FIREBASE_STORAGE_EMULATOR_HOST ||= '127.0.0.1:9199';
const NS = process.env.GCLOUD_PROJECT || 'demo-calvary-quiz-split';
process.env.GUARD_DB_NAMESPACE = NS;
const DB = `http://${process.env.FIREBASE_DATABASE_EMULATOR_HOST}`;
const OWNER = { Authorization: 'Bearer owner' };
const rget = async (p) => (await fetch(`${DB}/${p}.json?ns=${NS}`, { headers: OWNER })).json();
const rput = async (p, v) => fetch(`${DB}/${p}.json?ns=${NS}`, { method: 'PUT', headers: OWNER, body: JSON.stringify(v) });

const Q = (n, mode, essays, extra = {}) => ({ mode, maxPoints: 50, hardball: { question: `hq${n}` }, mcqs: [{ question: `m${n}`, options: ['a', 'b'] }], essays, ...extra });
const A = (n, essays) => ({ hardball: { keywords: [`hk${n}`], minMatches: 1 }, mcqs: [{ correctAnswer: 1 }], essays });
const q = (t) => ({ question: `essay ${t}` });
const k = (t) => ({ keywordPool: [`kw ${t}`], requiredMatches: 1 });
const QUIZZES = {
  'fixture-approved': Q(1, 'story', [q('1a'), q('1b')], { approvedAt: 1 }),
  'fixture-draft': Q(2, 'story', [q('2a'), q('2b'), q('2c')]),
  'fixture-reader': Q(3, 'reader', [q('3a'), q('3b'), q('3c')], { approvedAt: 1 }),
  'fixture-one': Q(4, 'story', [q('4a')], { approvedAt: 1 }),
  // A list with a gap: RTDB keeps it, and hands it back, as an object.
  'fixture-object': Q(5, 'story', { 2: q('5a'), 7: q('5b') }, { approvedAt: 1 }),
};
const ANSWERS = {
  'fixture-approved': A(1, [k('1a'), k('1b')]), 'fixture-draft': A(2, [k('2a'), k('2b'), k('2c')]), 'fixture-reader': A(3, [k('3a'), k('3b'), k('3c')]),
  'fixture-one': A(4, [k('4a')]), 'fixture-object': A(5, { 2: k('5a'), 7: k('5b') }),
};
const EARNED = { quiz_submissions: { reader1: { 'fixture-approved': { essayAnswers: ['one', 'two'], essayScore: 2, pointsAwarded: 50 } } }, quiz_attempts: { reader1: { 'fixture-approved': { stage: 'done', points: 50 } } }, points: { reader1: { total: 50 } }, editions: { e: { scores: { reader1: { points: 50 } } } } };
const guard = (apply, log = () => {}) => openGuard('quiz-one-essay', { argv: ['node', 'x', ...(apply ? ['--apply'] : [])], log });
const silent = { log: () => {} };

beforeEach(async () => { process.exitCode = 0; await rput('', { cms_quizzes: QUIZZES, cms_quiz_answers: ANSWERS, ...EARNED }); });

describe('ruling 103 · the quizzes already there', () => {
  test('dry by default: counts only, and nothing written', async () => {
    const before = await rget('');
    const out = [];
    const r = await runOneEssay(await guard(false, (s) => out.push(s)), { log: (s) => out.push(s) });
    assert.deepEqual(r.counts, { records: 5, reader: 1, story: 4, already: 1, toChange: 3, approved: 2, drafts: 1, setAside: 4, noEssay: 0, unsafe: 0 });
    assert.deepEqual(await rget(''), before);
    assert.ok(out.length > 1);
    for (const line of out) assert.doesNotMatch(line, /fixture-|essay \d|kw \d|hq\d|hk\d/, 'counts only');
  });
  test('--apply: the first essay stays in both records, the rest are kept with their keywords, nothing else moves', async () => {
    const r = await runOneEssay(await guard(true), silent);
    assert.deepEqual([r.wrong, process.exitCode || 0], [0, 0]);
    const all = await rget('');
    for (const [slug, first, rest] of [['fixture-approved', '1a', ['1b']], ['fixture-draft', '2a', ['2b', '2c']], ['fixture-object', '5a', ['5b']]]) {
      assert.deepEqual(all.cms_quizzes[slug], { ...QUIZZES[slug], essays: [q(first)] });
      assert.deepEqual(all.cms_quiz_answers[slug], { ...ANSWERS[slug], essays: [k(first)], setAsideEssays: rest.map((t) => ({ ...q(t), ...k(t) })) });
    }
    for (const slug of ['fixture-reader', 'fixture-one']) {
      assert.deepEqual(all.cms_quizzes[slug], QUIZZES[slug]);
      assert.deepEqual(all.cms_quiz_answers[slug], ANSWERS[slug]);
    }
    for (const node of Object.keys(EARNED)) assert.deepEqual(all[node], EARNED[node], `${node} is untouched`);
  });
  test('a second run changes nothing', async () => {
    await runOneEssay(await guard(true), silent);
    const before = await rget('');
    const r = await runOneEssay(await guard(true), silent);
    assert.equal(r.counts.toChange, 0);
    assert.deepEqual(await rget(''), before);
  });
  test('a quiz saved with two again: what was set aside before is kept beside it, never twice', async () => {
    await runOneEssay(await guard(true), silent);
    await rput('cms_quizzes/fixture-approved/essays', [q('1a'), q('1b'), q('new')]);
    await rput('cms_quiz_answers/fixture-approved/essays', [k('1a'), k('1b'), k('new')]);
    await runOneEssay(await guard(true), silent);
    assert.deepEqual((await rget('cms_quiz_answers/fixture-approved/setAsideEssays')).map((e) => e.question), ['essay 1b', 'essay new']);
  });
  test('it stops, writing nothing, when a first essay has no question or no keywords of its own', async () => {
    await rput('cms_quiz_answers/fixture-draft/essays', [null, k('2b')]);
    const before = await rget('');
    const r = await runOneEssay(await guard(true), silent);
    assert.equal(r.counts.unsafe, 1);
    assert.equal(process.exitCode, 1);
    process.exitCode = 0;
    assert.deepEqual(await rget(''), before);
  });
  test('the write is one update, of three paths a quiz', () => {
    const { updates } = planOneEssay(QUIZZES, ANSWERS);
    assert.deepEqual(Object.keys(updates).filter((p) => p.includes('fixture-approved')).sort(), ['cms_quiz_answers/fixture-approved/essays', 'cms_quiz_answers/fixture-approved/setAsideEssays', 'cms_quizzes/fixture-approved/essays']);
    assert.equal(Object.keys(updates).length, 9);
  });
});
