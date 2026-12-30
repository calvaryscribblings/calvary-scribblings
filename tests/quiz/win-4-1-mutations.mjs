// WIN-4.1 (ruling 103) — the mutants. Each breaks one part of "a story's quiz has one essay", and the suite
// that claims to hold it must turn red.
//
//   node tests/quiz/win-4-1-mutations.mjs [--only=T1,E1]
import { runMutants } from './mutations-lib.mjs';

const UNIT = [process.execPath, ['--test', 'tests/ci/one-essay.test.mjs']];
const END = ['npx', ['firebase', 'emulators:exec', '--only', 'database', '--project', 'demo-calvary-quiz', 'node --test tests/quiz/one-essay.emulator.test.mjs'], { emulator: true }];
const SCRIPT = ['npx', ['firebase', 'emulators:exec', '--only', 'database,storage', '--project', 'demo-calvary-quiz-split', 'node --test tests/quiz/one-essay-script.emulator.test.mjs'], { emulator: true }];
const page = (grep) => ['npx', ['firebase', 'emulators:exec', '--only', 'auth,database', '--project', 'calvary-scribblings', `rm -rf .next && playwright test -c tests/quiz/playwright.card.config.mjs win41 --timeout=120000 -g '${grep}'`], { emulator: true }];
const CARD = page('one essay: the card');
const OLD = page('an old result with two essays');
const G = 'functions/api/generate-quiz.js', Q = 'functions/api/quiz.js', S = 'scripts/quizzes/one-essay.mjs', C = 'app/components/QuizCard.js';

const mutants = [
  { id: 'T1', name: 'four wrong of eleven is no longer Bronze', file: 'app/lib/quizScoring.js', from: 'percent >= 60', to: 'percent >= 65', suite: UNIT },
  { id: 'T2', name: 'the essay is worth two marks', file: 'app/lib/quizAttempt.js', from: 's + (v ? 1 : 0), 0)', to: 's + (v ? 2 : 0), 0)', suite: UNIT },
  { id: 'G1', name: 'the generator’s check wants two', file: G, from: "'story' ? 1 : 3", to: "'story' ? 2 : 3", suite: UNIT },
  { id: 'G2', name: 'reader mode’s check wants one', file: G, from: "'story' ? 1 : 3", to: "'story' ? 1 : 1", suite: UNIT },
  { id: 'G3', name: 'the prompt asks for two', file: G, from: '10 MCQs and 1 essay.', to: '10 MCQs and 2 essays.', suite: UNIT },
  { id: 'F1', name: 'the card’s fallback is two', file: C, from: '(isReader ? 3 : 1)', to: '(isReader ? 3 : 2)', suite: UNIT },
  { id: 'A1', name: 'a founder’s save writes the private record whole', file: 'app/lib/quizSplit.js', from: "  for (const part of ['mcqs', 'hardball', 'essays']) paths[`cms_quiz_answers/${slug}/${part}`] = answers[part] ?? null;", to: '  paths[`cms_quiz_answers/${slug}`] = answers;', suite: UNIT },
  { id: 'E1', name: 'extra answers are refused again', file: Q, from: 'upTo(body.essayAnswers, quiz.essays.length)', to: 'body.essayAnswers', suite: END },
  { id: 'E2', name: 'the last answer is kept, not the first', file: Q, from: 'upTo(body.essayAnswers, quiz.essays.length)', to: '(Array.isArray(body.essayAnswers) ? body.essayAnswers.slice(-quiz.essays.length) : body.essayAnswers)', suite: END },
  { id: 'E3', name: 'too few answers get through', file: 'app/lib/quizAttempt.js', from: 'essayAnswers.length !== essays.length', to: 'essayAnswers.length > essays.length', suite: END },
  { id: 'C1', name: 'the strip says "1 essays"', file: C, from: "quizData.essays?.length === 1 ? 'essay' : 'essays'", to: "quizData.essays?.length === 0 ? 'essay' : 'essays'", suite: CARD },
  { id: 'C2', name: 'the "Essay 1" label is back', file: 'app/components/QuizMain.js', from: 'essays.length > 1 && (', to: 'essays.length > 0 && (', suite: CARD },
  { id: 'C3', name: 'a result with more essays than the quiz isn’t shown', file: C, from: 'submission.hardballPassed !== true || !submission.mcqAnswers', to: 'submission.hardballPassed !== true || !submission.mcqAnswers || submission.essayAnswers?.length > quizData.essays?.length', suite: OLD },
  { id: 'S1', name: 'reader-mode quizzes are cut too', file: S, from: "rec.mode !== 'reader'", to: "rec.mode !== 'nothing'", suite: SCRIPT },
  { id: 'S2', name: 'drafts are left with two', file: S, from: '    if (!pub.length)', to: '    if (!rec.approvedAt) continue;\n    if (!pub.length)', suite: SCRIPT },
  { id: 'S3', name: 'the others are not kept', file: S, from: 'if (added.length) updates', to: 'if (false) updates', suite: SCRIPT },
  { id: 'S4', name: 'the others are kept without their keywords', file: S, from: ', ...(keyAt.get(i) || {}) }))', to: ' }))', suite: SCRIPT },
  { id: 'S5', name: 'a list stored as an object loses its place', file: S, from: 'const [at, first] = pub[0];', to: "const [, first] = pub[0]; const at = '0';", suite: SCRIPT },
  { id: 'S6', name: 'a quiz already done is done again', file: S, from: 'if (pub.length === 1 && key.length === 1)', to: 'if (false)', suite: SCRIPT },
  { id: 'S7', name: 'an unmarkable first essay goes through', file: S, from: '  if (c.unsafe) {', to: '  if (false) {', suite: SCRIPT },
  { id: 'S8', name: 'it prints a slug', file: S, from: "log(`one-essay: ${c.records} quiz", to: "log(`one-essay: ${Object.keys(quizzes)[0]} ${c.records} quiz", suite: SCRIPT },
];
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7).split(',');
runMutants('WIN-4.1', mutants.filter((m) => !only || only.includes(m.id)));
