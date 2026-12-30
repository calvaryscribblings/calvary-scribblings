// WIN-4.2, ruling 105 — scripts/quizzes/ten-questions.mjs on a FIXTURE, through the real guard, against the
// database and Storage emulators. Invented records only.
//
//   npm run test:quiz:migration
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { openGuard } from '../../scripts/safety/guard.mjs';
import { runTenQuestions, planTenQuestions } from '../../scripts/quizzes/ten-questions.mjs';
import { quizSavePaths, mergeQuiz } from '../../app/lib/quizSplit.js';

process.env.FIREBASE_DATABASE_EMULATOR_HOST ||= '127.0.0.1:9000';
process.env.FIREBASE_STORAGE_EMULATOR_HOST ||= '127.0.0.1:9199';
const NS = process.env.GCLOUD_PROJECT || 'demo-calvary-quiz-split';
process.env.GUARD_DB_NAMESPACE = NS;
const DB = `http://${process.env.FIREBASE_DATABASE_EMULATOR_HOST}`;
const OWNER = { Authorization: 'Bearer owner' };
const rget = async (p) => (await fetch(`${DB}/${p}.json?ns=${NS}`, { headers: OWNER })).json();
const rput = async (p, v) => fetch(`${DB}/${p}.json?ns=${NS}`, { method: 'PUT', headers: OWNER, body: JSON.stringify(v) });

const q = (t, i) => ({ question: `mcq ${t}${i}`, options: ['opt a', 'opt b', 'opt c', 'opt d'] });
const k = (t, i) => ({ correctAnswer: i % 4, explanation: `why ${t}${i}` });
const many = (n, f, t) => Array.from({ length: n }, (_, i) => f(t, i));
const Q = (t, n, mode = 'story', extra = { approvedAt: 1 }) => ({ mode, maxPoints: 50, hardball: { question: `hq ${t}` }, mcqs: many(n, q, t), essays: [{ question: `essay ${t}` }], ...extra });
const A = (t, n) => ({ hardball: { keywords: [`kw ${t}`], minMatches: 1 }, mcqs: many(n, k, t), essays: [{ keywordPool: [`kw ${t}`], requiredMatches: 1 }], setAsideEssays: [{ question: `old essay ${t}` }] });
const QUIZZES = { 'fixture-long': Q('L', 15), 'fixture-ten': Q('T', 10), 'fixture-draft': Q('D', 10, 'story', {}), 'fixture-bound': Q('B', 15, 'reader') };
const ANSWERS = { 'fixture-long': A('L', 15), 'fixture-ten': A('T', 10), 'fixture-draft': A('D', 10), 'fixture-bound': A('B', 15) };
const EARNED = { quiz_submissions: { reader1: { 'fixture-long': { mcqAnswers: Array(15).fill(1), mcqScore: 12, pointsAwarded: 45 } } }, quiz_attempts: { reader1: { 'fixture-long': { stage: 'main' } } }, points: { reader1: { total: 45 } }, editions: { e: { scores: { reader1: { points: 45 } } } } };
const ASIDE = [10, 11, 12, 13, 14].map((i) => ({ ...q('L', i), ...k('L', i) }));
const guard = (apply, log = () => {}) => openGuard('quiz-ten-questions', { argv: ['node', 'x', ...(apply ? ['--apply'] : [])], log });
const silent = { log: () => {} };
const stops = async (what) => {
  const before = await rget('');
  const r = await runTenQuestions(await guard(true), silent);
  assert.equal(process.exitCode, 1, what);
  process.exitCode = 0;
  assert.deepEqual(await rget(''), before, `${what}: nothing written`);
  return r;
};

beforeEach(async () => { process.exitCode = 0; await rput('', { cms_quizzes: QUIZZES, cms_quiz_answers: ANSWERS, ...EARNED }); });

describe('ruling 105 · the story quiz with fifteen questions', () => {
  test('dry by default: counts only, and nothing written', async () => {
    const before = await rget('');
    const out = [];
    const r = await runTenQuestions(await guard(false, (s) => out.push(s)), { log: (s) => out.push(s) });
    assert.deepEqual(r.counts, { records: 4, reader: 1, story: 3, ten: 2, not: 1, approved: 1, had: 15, setAside: 5, unsafe: 0 });
    assert.deepEqual(await rget(''), before);
    assert.ok(out.length > 2);
    for (const line of out) assert.doesNotMatch(line, /fixture-|mcq [A-Z]|kw [A-Z]|opt [a-d]|why |hq /, 'counts only');
  });
  test('--apply: the first ten stay, in order, in both records; five are kept whole; nothing else moves', async () => {
    const r = await runTenQuestions(await guard(true), silent);
    assert.deepEqual([r.wrong, process.exitCode || 0], [0, 0]);
    const all = await rget('');
    assert.deepEqual(all.cms_quizzes['fixture-long'], { ...QUIZZES['fixture-long'], mcqs: many(10, q, 'L') });
    assert.deepEqual(all.cms_quiz_answers['fixture-long'], { ...ANSWERS['fixture-long'], mcqs: many(10, k, 'L'), setAsideQuestions: ASIDE });
    for (const s of ['fixture-ten', 'fixture-draft', 'fixture-bound']) assert.deepEqual([all.cms_quizzes[s], all.cms_quiz_answers[s]], [QUIZZES[s], ANSWERS[s]]);
    for (const node of Object.keys(EARNED)) assert.deepEqual(all[node], EARNED[node], `${node} is untouched`);
    const again = await runTenQuestions(await guard(true), silent);
    assert.deepEqual([again.counts.not, process.exitCode || 0], [0, 0]);
    assert.deepEqual(await rget(''), all, 'a second run changes nothing');
  });
  test('a founder’s save leaves what was set aside where it is; a stale one puts fifteen back, and is cut again without doubles', async () => {
    await runTenQuestions(await guard(true), silent);
    const save = async (quiz) => { for (const [p, v] of Object.entries(quizSavePaths('fixture-long', quiz))) await rput(p, v); };
    await save(mergeQuiz(await rget('cms_quizzes/fixture-long'), await rget('cms_quiz_answers/fixture-long')));
    assert.deepEqual(await rget('cms_quiz_answers/fixture-long/setAsideQuestions'), ASIDE);
    await save(mergeQuiz(QUIZZES['fixture-long'], ANSWERS['fixture-long']));
    assert.equal((await rget('cms_quizzes/fixture-long/mcqs')).length, 15);
    await runTenQuestions(await guard(true), silent);
    assert.equal((await rget('cms_quizzes/fixture-long/mcqs')).length, 10);
    assert.deepEqual(await rget('cms_quiz_answers/fixture-long/setAsideQuestions'), ASIDE);
  });
  test('it stops, writing nothing: two of them, one with too few, or a question without its own answer', async () => {
    await rput('cms_quizzes/fixture-ten', Q('T', 12)); await rput('cms_quiz_answers/fixture-ten', A('T', 12));
    assert.equal((await stops('two')).counts.not, 2);
    await rput('cms_quizzes/fixture-ten', Q('T', 10)); await rput('cms_quiz_answers/fixture-ten', A('T', 10));
    await rput('cms_quiz_answers/fixture-long/mcqs/3', null);
    await stops('an answer missing');
    await rput('cms_quizzes/fixture-long', Q('L', 9)); await rput('cms_quiz_answers/fixture-long', A('L', 9));
    await stops('too few');
  });
  test('the write is one update, of three paths', () => {
    assert.deepEqual(Object.keys(planTenQuestions(QUIZZES, ANSWERS).updates).sort(), ['cms_quiz_answers/fixture-long/mcqs', 'cms_quiz_answers/fixture-long/setAsideQuestions', 'cms_quizzes/fixture-long/mcqs']);
  });
});
