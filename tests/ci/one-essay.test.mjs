// WIN-4.1, ruling 103 — a story's quiz has 10 multiple-choice questions and ONE essay. The tiers at 11 marks,
// the generator (the real endpoint, with Google, the database and Claude stood in for), and what the founders'
// page writes. Invented words only; nothing leaves the machine.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { generateKeyPairSync } from 'node:crypto';
import { scoreMain } from '../../app/lib/quizAttempt.js';
import * as split from '../../app/lib/quizSplit.js';
import { onRequestPost } from '../../functions/api/generate-quiz.js';

const src = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

describe('ruling 103 · the tiers at 11 marks', () => {
  const quiz = { mode: 'story', mcqs: Array.from({ length: 10 }, () => ({})), essays: [{}] };
  const answers = { mcqs: Array.from({ length: 10 }, () => ({ correctAnswer: 1 })) };
  const tierOf = (wrongMcqs, essay) => scoreMain({ quiz, answers, mcqAnswers: Array.from({ length: 10 }, (_, i) => (i < wrongMcqs ? 0 : 1)), essayScores: [essay] });
  const WANT = [['platinum', 50], ['gold', 45], ['silver', 40], ['bronze', 25], ['bronze', 25], [null, 0]];
  WANT.forEach(([tier, points], wrong) => {
    test(`${wrong} wrong: ${tier || 'none'}`, () => {
      const all = tierOf(wrong, 1);
      assert.deepEqual([all.tier, all.pointsAwarded], [tier, points]);
      if (wrong === 0) return;
      const withEssay = tierOf(wrong - 1, 0);      // the essay is one of the wrong ones: one mark, like any other
      assert.deepEqual([withEssay.tier, withEssay.pointsAwarded, withEssay.totalPercent], [tier, points, all.totalPercent]);
    });
  });
});

describe('ruling 103 · the generator', () => {
  const FOUNDER = /'([A-Za-z0-9]{28})'/.exec(src('functions/api/generate-quiz.js'))[1];
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
  const env = { NEXT_PUBLIC_FIREBASE_API_KEY: 'k', ANTHROPIC_API_KEY: 'k', FIREBASE_CLIENT_EMAIL: 'svc@example.test', FIREBASE_PRIVATE_KEY: privateKey, FIREBASE_DATABASE_URL: 'https://fixture.test' };
  const real = globalThis.fetch; const { log, warn } = console;
  let essays = 1; let mcqs = 10; let prompt = '';
  const ok = (v) => new Response(JSON.stringify(v), { status: 200 });
  before(() => {
    console.log = () => {}; console.warn = () => {};
    globalThis.fetch = async (input, init) => {
      const url = String(input);
      if (url.startsWith('https://oauth2.googleapis.com/token')) return ok({ access_token: 'a', expires_in: 3600 });
      if (url.startsWith('https://identitytoolkit.googleapis.com/')) return ok({ users: [{ localId: FOUNDER }] });
      if (url.includes('/story_bodies/')) { const t = 'Invented fixture text. '.repeat(60); return ok(url.includes('extractedText') ? t : url.includes('/content') ? t : { content: t, extractedText: t }); }
      if (url.includes('/cms_stories/')) return ok({ title: 'Fixture', author: 'Ada Fixture' });
      if (url === 'https://api.anthropic.com/v1/messages') {
        prompt = JSON.parse(init.body).messages[0].content;
        return ok({ content: [{ type: 'tool_use', name: 'generate_quiz', input: {
          hardball: { question: 'q', keywords: ['a', 'b', 'c'], minMatches: 2, helperText: '' },
          mcqs: Array.from({ length: mcqs }, () => ({ question: 'q', correctAnswer: 'r', distractors: ['x', 'y', 'z'], explanation: 'e' })),
          essays: Array.from({ length: essays }, () => ({ question: 'q', keywordPool: ['a', 'b', 'c', 'd', 'e'], requiredMatches: 2 })),
        } }] });
      }
      throw new Error('refused a call off this machine');
    };
  });
  after(() => { globalThis.fetch = real; console.log = log; console.warn = warn; });
  const generate = async (mode, m, e) => {
    mcqs = m; essays = e;
    const res = await onRequestPost({ env, request: new Request('https://calvaryscribblings.co.uk/api/generate-quiz', { method: 'POST', headers: { authorization: 'Bearer t' }, body: JSON.stringify({ slug: 'fixture-story', mode }) }) });
    const out = await res.json();
    assert.equal(res.status, 200, JSON.stringify(out));
    return out.warnings;
  };
  test('story mode: one essay passes; none and two are warned about', async () => {
    assert.deepEqual(await generate('story', 10, 1), []);
    assert.deepEqual(await generate('story', 10, 0), ['Expected 1 essay, got 0.']);
    assert.deepEqual(await generate('story', 10, 2), ['Expected 1 essay, got 2.']);
  });
  test('reader mode still wants fifteen and three', async () => {
    assert.deepEqual(await generate('reader', 15, 3), []);
    assert.deepEqual(await generate('reader', 15, 1), ['Expected 3 essays, got 1.']);
  });
  test('the prompt asks for one essay, about one person, object or moment', async () => {
    await generate('story', 10, 1);
    assert.match(prompt, /Story mode: EXACTLY 10 MCQs and 1 essay\./);
    assert.match(prompt, /Reader mode: EXACTLY 15 MCQs and 3 essays\./);
    assert.match(prompt, /one person, object or moment in the story and what it does there/);
    await generate('reader', 15, 3);
    assert.doesNotMatch(prompt, /one person, object or moment/, 'the reader-mode essays are as they were');
  });
});

describe('ruling 103 · the card’s fallback, and the founders’ page', () => {
  test('the card falls back to one essay for a story, three for a bound book', () => {
    assert.match(src('app/components/QuizCard.js'), /counts\?\.essays \?\? \(isReader \? 3 : 1\)/);
  });
  test('saving a quiz writes the parts of the private record it owns, so set-aside essays survive', () => {
    const paths = split.quizSavePaths('fixture-story', { mode: 'story', mcqs: [{ question: 'q', correctAnswer: 1 }], hardball: { question: 'h', keywords: ['k'] }, essays: [{ question: 'e', keywordPool: ['p'] }] });
    assert.deepEqual(Object.keys(paths).sort(), ['cms_quiz_answers/fixture-story/essays', 'cms_quiz_answers/fixture-story/hardball', 'cms_quiz_answers/fixture-story/mcqs', 'cms_quizzes/fixture-story']);
    assert.equal(split.quizSavePaths('fixture-story', { mode: 'story' })['cms_quiz_answers/fixture-story/essays'], null, 'a part the quiz no longer has is cleared');
    const page = src('app/admin/quizzes/page.js');
    assert.equal(page.match(/\.\.\.quizSavePaths\(selectedSlug,/g)?.length, 2, 'Save draft and Approve');
    assert.doesNotMatch(page, /\[`cms_quiz_answers\/\$\{selectedSlug\}`\]:/);
  });
});
