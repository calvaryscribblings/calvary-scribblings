// QUIZ-3 — MUTATIONS for the card's guard, its boundary and the quizzes list, over no-quiz.spec.mjs.
//
//   node tests/quiz/quiz-3-mutations.mjs                          starts the emulators and next dev for each
//   QUIZ3_CONFIG=<a config with no webServer> node …              against emulators and a server already up
//
// app/error.js and app/global-error.js are proved by taking each file away and building: with either gone,
// tests/states/broken-page.spec.mjs goes red for that file's own fault and stays green for the other's.
import { runMutants, BROWSER } from './mutations-lib.mjs';

const CARD = 'app/components/QuizCard.js';
const LIST = 'app/quizzes/page.js';
// A server already up must compile the file as it now stands before a page is opened on it.
const warm = 'sleep 2; for p in stories/quiz1-card-fixture reader/quiz3-reader-fixture quizzes; do curl -s -o /dev/null http://localhost:4391/$p; done; sleep 1';
const suite = (grep) => (process.env.QUIZ3_CONFIG
  ? ['bash', ['-c', `${warm}; npx playwright test -c "$QUIZ3_CONFIG" --timeout 30000 -x no-quiz -g "${grep}"`]]
  : BROWSER(grep));

runMutants('QUIZ-3', [
  { id: 'C1', name: 'no quiz, but the card draws', file: CARD, from: '  if (!quizLoaded || !quizData) return null;\n', to: '', suite: suite('the story page no quiz') },
  { id: 'C2', name: 'the reader\'s read and submission not waited for', file: CARD, from: '  if (user && (!hasReadLoaded || !submissionLoaded)) return null;\n', to: '', suite: suite('the story page slow to answer, the (read|sub)') },
  { id: 'C3', name: 'the submission not waited for', file: CARD, from: '(!hasReadLoaded || !submissionLoaded)', to: '(!hasReadLoaded)', suite: suite('the reading room slow to answer, the sub') },
  { id: 'B1', name: 'the boundary removed', file: CARD, from: '<FaultBoundary ground="#0a0a0a"><Card {...props} /></FaultBoundary>', to: '<Card {...props} />', suite: suite('the story page a fault inside') },
  { id: 'B2', name: 'Try again does not mount the card afresh', file: 'app/components/FaultBoundary.js', from: 'this.setState((s) => ({ broken: false, mount: s.mount + 1 }))', to: 'this.setState((s) => ({ broken: true, mount: s.mount + 1 }))', suite: suite('the story page a fault inside') },
  { id: 'R1', name: 'the reading room keeps a gap for no quiz', file: 'app/reader/[slug]/page-reader.js', from: '        .rr-quiz:empty{display:none}\n', to: '', suite: suite('the reading room no quiz') },
  { id: 'L1', name: 'the whole library read for the list', file: LIST, from: "get(ref(db, 'cms_stories_index'))", to: "get(ref(db, 'cms_stories'))", suite: suite('/quizzes reads') },
  { id: 'L2', name: 'the rows drawn before the counts', file: LIST, from: '.then((c) => Number(c.val()) || 0, () => 0)', to: '.then(() => 0, () => 0)', suite: suite('/quizzes reads') },
]);
