// QUIZ-1 — the answers migration (scripts/quizzes/split-answers.mjs) on a FIXTURE, through the real
// guard, against the database and Storage emulators. Invented records only.
//
//   npm run test:quiz:migration
import { test, describe, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { openGuard, BACKUP_BUCKET } from '../../scripts/safety/guard.mjs';
import { runSplit, planSplit } from '../../scripts/quizzes/split-answers.mjs';
import { mergeQuiz, carriesAnswers } from '../../app/lib/quizSplit.js';

process.env.FIREBASE_DATABASE_EMULATOR_HOST ||= '127.0.0.1:9000';
process.env.FIREBASE_STORAGE_EMULATOR_HOST ||= '127.0.0.1:9199';
const NS = process.env.GCLOUD_PROJECT || 'demo-calvary-quiz-split';
process.env.GUARD_DB_NAMESPACE = NS;
const DB = `http://${process.env.FIREBASE_DATABASE_EMULATOR_HOST}`;
const ST = `http://${process.env.FIREBASE_STORAGE_EMULATOR_HOST}`;
const OWNER = { Authorization: 'Bearer owner' };
const rget = async (p) => (await fetch(`${DB}/${p}.json?ns=${NS}`, { headers: OWNER })).json();
const rput = async (p, v) => fetch(`${DB}/${p}.json?ns=${NS}`, { method: 'PUT', headers: OWNER, body: JSON.stringify(v) });
const backups = async () => {
  const r = await fetch(`${ST}/storage/v1/b/${BACKUP_BUCKET}/o?prefix=${encodeURIComponent('guard/quiz-split-answers/')}`, { headers: OWNER });
  return r.ok ? ((await r.json()).items || []) : [];
};

const whole = (n) => ({
  mode: 'story', approvedAt: n, maxPoints: 50,
  hardball: { question: `hq${n}`, helperText: 'h', keywords: ['k1', 'k2'], minMatches: 2 },
  mcqs: [{ question: `m${n}`, options: ['a', 'b', 'c', 'd'], correctAnswer: n % 4, explanation: 'x' }],
  essays: [{ question: `e${n}`, keywordPool: ['p1', 'p2'], requiredMatches: 1 }],
});
const FIXTURE = { 'fixture-one': whole(1), 'fixture-two': whole(2), 'fixture-clean': { mode: 'story', approvedAt: 3, hardball: { question: 'q' }, mcqs: [{ question: 'm', options: ['a'] }], essays: [{ question: 'e' }] } };
const silent = { log: () => {} };

beforeEach(async () => {
  await fetch(`${DB}/.json?ns=${NS}`, { method: 'DELETE', headers: OWNER });
  await rput('cms_quizzes', FIXTURE);
});

describe('QUIZ-1 · the answers migration', () => {
  test('dry by default: counts only, nothing written, nothing backed up', async () => {
    const out = [];
    const g = await openGuard('quiz-split-answers', { argv: ['node', 'x'], log: (s) => out.push(s) });
    const r = await runSplit(g, { log: (s) => out.push(s) });
    assert.deepEqual([r.quizzes, r.toSplit, r.alreadyClean], [3, 2, 1]);
    assert.deepEqual(await rget('cms_quizzes'), FIXTURE);
    assert.equal(await rget('cms_quiz_answers'), null);
    for (const line of out) assert.doesNotMatch(line, /fixture-|hq1|m1|k1|p1/, 'counts only: no slug, no question, no answer');
  });
  test('--apply: backed up first, then every answer moved; the whole quiz comes back merged, byte for byte', async () => {
    const before = (await backups()).length;
    const g = await openGuard('quiz-split-answers', { argv: ['node', 'x', '--apply'], ...silent });
    const r = await runSplit(g, silent);
    assert.equal(r.remaining, 0);
    assert.ok((await backups()).length > before, 'a verified backup was written');
    const pub = await rget('cms_quizzes');
    const ans = await rget('cms_quiz_answers');
    for (const slug of ['fixture-one', 'fixture-two']) {
      assert.equal(carriesAnswers(pub[slug]), false);
      assert.deepEqual(mergeQuiz(pub[slug], ans[slug]), FIXTURE[slug]);
      assert.equal(pub[slug].hardball.helperText, 'h', 'the reader-facing hint stays public');
    }
    assert.deepEqual(pub['fixture-clean'], FIXTURE['fixture-clean']);
    assert.equal(ans['fixture-clean'], undefined);
  });
  test('a second run writes nothing', async () => {
    await runSplit(await openGuard('quiz-split-answers', { argv: ['node', 'x', '--apply'], ...silent }), silent);
    const r = await runSplit(await openGuard('quiz-split-answers', { argv: ['node', 'x', '--apply'], ...silent }), silent);
    assert.equal(r.toSplit, 0);
  });
  test('an answers record saved since by the founders\' page is kept; only the public record is stripped', () => {
    const { batches, counts } = planSplit(FIXTURE, { 'fixture-one': { mcqs: [{ correctAnswer: 3 }] } });
    assert.equal(counts.answersAlreadyThere, 1);
    const all = Object.assign({}, ...batches);
    assert.ok('cms_quizzes/fixture-one' in all);
    assert.ok(!('cms_quiz_answers/fixture-one' in all));
    assert.ok('cms_quiz_answers/fixture-two' in all);
  });
});
