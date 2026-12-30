// WIN-4.2 (rulings 101, 105) — the mutants. Each breaks one part of the round, and the suite that claims to hold
// it must turn red.
//
//   node tests/quiz/win-4-2-mutations.mjs [--only=S1,T1]
import { runMutants } from './mutations-lib.mjs';

const UNIT = [process.execPath, ['--test', 'tests/ci/quiz-words.test.mjs']];
const END = ['npx', ['firebase', 'emulators:exec', '--only', 'database', '--project', 'demo-calvary-quiz', 'node --test tests/quiz/ten-questions.emulator.test.mjs'], { emulator: true }];
const SCRIPT = ['npx', ['firebase', 'emulators:exec', '--only', 'database,storage', '--project', 'demo-calvary-quiz-split', 'node --test tests/quiz/ten-questions-script.emulator.test.mjs'], { emulator: true }];
const page = (grep) => ['npx', ['firebase', 'emulators:exec', '--only', 'auth,database', '--project', 'calvary-scribblings', `rm -rf .next && playwright test -c tests/quiz/playwright.card.config.mjs win42 --timeout=120000 -g '${grep}'`], { emulator: true }];
const INSIDE = page('inside the quiz'), RESULT = page('the result, every word'), LIST = page('quizzes: every word'), STRIP = page('the strip: two'), BEGIN = page('before you begin: a line'), EXERCISE = page('the old exercise'), OLD = page('an old result of fifteen');
const C = 'app/components/QuizCard.js', H = 'app/components/QuizHardball.js', M = 'app/components/QuizMain.js', A = 'app/components/QuizResultAnimation.js', G = 'app/components/QuizGuidelinesModal.js', L = 'app/quizzes/page.js', P = 'app/stories/[slug]/page-client.js', Q = 'functions/api/quiz.js', S = 'scripts/quizzes/ten-questions.mjs';

const mutants = [
  { id: 'R1', name: 'the hint as faint as it was', file: H, from: "fontStyle: 'italic',\n            color: SENTENCE_INK,\n            marginBottom: '1rem'", to: "fontStyle: 'italic',\n            color: 'rgba(240,234,216,0.45)',\n            marginBottom: '1rem'", suite: INSIDE },
  { id: 'R2', name: 'the failed heading as dark as it was', file: H, from: 'color: WRONG_INK', to: "color: 'rgba(220,38,38,0.7)'", suite: INSIDE },
  { id: 'R3', name: '"at least 30 characters" as dark as it was', file: M, from: 'color: WRONG_INK', to: "color: 'rgba(220,38,38,0.7)'", suite: INSIDE },
  { id: 'R4', name: 'the question numbers as faint as they were', file: M, from: "color: LABEL_INK,\n                fontFamily: 'Cormorant Garamond, Georgia, serif',\n                letterSpacing: '0.1em',\n                marginBottom: '0.75rem',\n              }}>\n                Q", to: "color: 'rgba(255,255,255,0.25)',\n                fontFamily: 'Cormorant Garamond, Georgia, serif',\n                letterSpacing: '0.1em',\n                marginBottom: '0.75rem',\n              }}>\n                Q", suite: INSIDE },
  { id: 'R5', name: 'Skip as faint as it was', file: A, from: "color: LABEL_INK, fontSize: '0.78rem'", to: "color: 'rgba(255,255,255,0.2)', fontSize: '0.78rem'", suite: RESULT },
  { id: 'R6', name: 'SCORE as faint as it was', file: A, from: 'fill={LABEL_INK}', to: 'fill="rgba(240,234,216,0.35)"', suite: RESULT },
  { id: 'R7', name: '"Added to your wallet" as faint as it was', file: A, from: 'color: GOLD', to: "color: 'rgba(201,164,76,0.5)'", suite: RESULT },
  { id: 'R8', name: 'the tier’s name dims as far as it did', file: A, from: '0%,100%{opacity:0.9}', to: '0%,100%{opacity:0.6}', suite: RESULT },
  { id: 'R9', name: '"Marking your answers" dims as far as it did', file: A, from: 'rgba(240,234,216,0.6) 0%', to: 'rgba(240,234,216,0.3) 0%', suite: RESULT },
  { id: 'R10', name: 'the loading line as faint as it was', file: L, from: "data-quizzes-loading style={{ color: 'rgba(255,255,255,0.6)'", to: "data-quizzes-loading style={{ color: 'rgba(255,255,255,0.25)'", suite: LIST },
  { id: 'R11', name: '"Sign in to track" as faint as it was', file: L, from: "color: 'rgba(255,255,255,0.6)', fontSize: '0.85rem'", to: "color: 'rgba(255,255,255,0.35)', fontSize: '0.85rem'", suite: LIST },
  { id: 'S1', name: 'side by side on a phone, as it was', file: C, from: 'display: grid; grid-template-columns: auto 1fr;', to: 'grid-template-columns: auto 1fr;', suite: STRIP },
  { id: 'S2', name: 'the second line starts under the star', file: C, from: 'grid-column: 2; margin-left: 0;', to: 'grid-column: 1 / -1; margin-left: 0;', suite: STRIP },
  { id: 'S3', name: 'two lines at 600 as well', file: C, from: '@media (max-width: 599px) { .qz-strip', to: '@media (max-width: 600px) { .qz-strip', suite: STRIP },
  { id: 'S4', name: 'one line at 599', file: C, from: '@media (max-width: 599px) { .qz-strip', to: '@media (max-width: 598px) { .qz-strip', suite: STRIP },
  { id: 'B1', name: 'Gold beside Platinum', file: G, from: '({rewards.platinum} Scribbles)<br />', to: '({rewards.platinum} Scribbles) &nbsp;·&nbsp;', suite: BEGIN },
  { id: 'B2', name: 'Cancel keeps its own width under Begin', file: G, from: "flex: '1 1 auto'", to: "flex: '0 1 auto'", suite: BEGIN },
  { id: 'B3', name: 'Cancel takes half the row beside Begin', file: G, from: "flex: '999 1 0%'", to: "flex: '1 1 0%'", suite: BEGIN },
  { id: 'B4', name: 'Begin wider than its box at 320', file: G, from: 'min(1.5rem, calc((100vw - 288px) / 2.4))', to: '1.5rem', suite: BEGIN },
  { id: 'X1', name: 'the exercise’s box as tall as its icon makes it', file: P, from: "alignItems: 'center', height: 32,", to: "alignItems: 'center',", suite: EXERCISE },
  { id: 'X2', name: 'its words off the middle', file: P, from: "const WAITING = { display: 'inline-flex', alignItems: 'center'", to: "const WAITING = { display: 'inline-flex', alignItems: 'flex-start'", suite: EXERCISE },
  { id: 'W1', name: 'one apostrophe straight again', file: H, from: 'That’s not quite', to: "That's not quite", suite: UNIT },
  { id: 'E1', name: 'fifteen answers are refused', file: Q, from: 'upTo(body.mcqAnswers, quiz.mcqs.length)', to: 'body.mcqAnswers', suite: END },
  { id: 'E2', name: 'the last ten are marked, not the first', file: Q, from: 'answers.slice(0, n)', to: 'answers.slice(-n)', suite: END },
  { id: 'E3', name: 'an old result longer than its quiz isn’t shown', file: C, from: 'submission.hardballPassed !== true || !submission.mcqAnswers', to: 'submission.hardballPassed !== true || !submission.mcqAnswers || submission.mcqAnswers.length > quizData.mcqs.length', suite: OLD },
  { id: 'T1', name: 'a bound book’s quiz is cut too', file: S, from: "rec.mode !== 'reader'", to: "rec.mode !== 'nothing'", suite: SCRIPT },
  { id: 'T2', name: 'it goes on when it finds two', edits: [[S, 'if (c.not !== 1 || c.unsafe) {', 'if (c.unsafe) {'], [S, 'counts.not === 1 && !counts.unsafe', '!counts.unsafe']], suite: SCRIPT },
  { id: 'T3', name: 'it goes on with an answer missing', file: S, from: 'pub.length <= QUESTIONS || !paired', to: 'pub.length <= QUESTIONS', suite: SCRIPT },
  { id: 'T4', name: 'the five are kept without their answers', file: S, from: '({ ...q, ...key[QUESTIONS + i][1] })', to: '({ ...q })', suite: SCRIPT },
  { id: 'T5', name: 'the last ten stay', file: S, from: 'pub.slice(0, QUESTIONS).map', to: 'pub.slice(-QUESTIONS).map', suite: SCRIPT },
  { id: 'T6', name: 'set aside twice after a stale save', file: S, from: '!kept.some((k) => k.question === q.question)', to: 'true', suite: SCRIPT },
  { id: 'T7', name: 'it prints a slug', file: S, from: 'log(`ten-questions: ${c.records} quiz', to: 'log(`ten-questions: ${Object.keys(updates)[0]} ${c.records} quiz', suite: SCRIPT },
];
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7).split(',');
runMutants('WIN-4.2', mutants.filter((m) => !only || only.includes(m.id)));
