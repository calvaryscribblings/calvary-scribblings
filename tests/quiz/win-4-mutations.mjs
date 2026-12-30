// WIN-4 — the mutants. Each puts back one thing the round took away (or takes away one it added), and the
// suite that claims to hold it must turn red.
//
//   node tests/quiz/win-4-mutations.mjs [--only=C1,C2]
import { runMutants } from './mutations-lib.mjs';

const C = 'app/components/QuizCard.js', L = 'app/quizzes/page.js', K = 'app/links/page.js';
const page = (grep) => ['npx', ['firebase', 'emulators:exec', '--only', 'auth,database', '--project', 'calvary-scribblings', `rm -rf .next && playwright test -c tests/quiz/playwright.card.config.mjs win4 --timeout=120000 -g '${grep}'`], { emulator: true }];
const GUARD = [process.execPath, ['--test', 'tests/ci/no-emoji.test.mjs']];
const CARD = page('every word on the card'), LIST = page('the quizzes list'), LINKS = page('the links page, with the edition');

const mutants = [
  { id: 'C1', name: 'the locked and unread cards faded again', file: C, from: "        background: 'rgba(255,255,255,0.02)',\n      }}>\n        {headerLine}", to: "        background: 'rgba(255,255,255,0.02)', opacity: 0.6,\n      }}>\n        {headerLine}", suite: CARD },
  { id: 'C2', name: 'labels as faint as they were', file: 'app/lib/quizInk.js', from: "const LABEL_INK = 'rgba(255,255,255,0.6)'", to: "const LABEL_INK = 'rgba(255,255,255,0.35)'", suite: CARD },
  { id: 'C3', name: 'the padlock not gold', file: C, from: '<LockIcon size={16} color={GOLD} />', to: '<LockIcon size={16} />', suite: CARD },
  { id: 'C4', name: 'the strip’s words as faint as they were', file: C, from: "fontSize: '0.88rem',\n                color: SENTENCE_INK", to: "fontSize: '0.88rem',\n                color: 'rgba(240,234,216,0.3)'", suite: page('while a quiz is under way') },
  { id: 'C5', name: '16 January can split', file: C, from: '{wholeDate(w.after)}', to: '{w.after}', suite: page('never splits') },
  { id: 'Q1', name: 'the title gives up the row’s width', file: L, from: '.qzr-body { display:block; flex:1;', to: '.qzr-body { display:contents; flex:1;', suite: LIST },
  { id: 'Q2', name: 'the title runs under the pill', file: L, from: 'padding-right:4.25rem;', to: 'padding-right:0;', suite: LIST },
  { id: 'Q3', name: 'a one-line title’s row grows', file: L, from: 'min-width:0; line-height:0; }', to: 'min-width:0; }', suite: LIST },
  { id: 'Q4', name: 'the attempts as faint as they were', file: L, from: "className=\"qzr-tries\" style={{ fontSize: '0.7rem', color: 'rgba(255,255,255,0.6)' }}", to: "className=\"qzr-tries\" style={{ fontSize: '0.7rem', color: 'rgba(255,255,255,0.25)' }}", suite: LIST },
  { id: 'K1', name: 'the Membership row’s arrow back', file: K, from: '— open the archive</>', to: '— open the archive →</>', suite: LINKS },
  { id: 'K2', name: 'the long rows don’t step down', file: K, from: 'white-space:nowrap; padding-inline:12px; font-size:clamp(.6rem,3.2vw,.78rem); }\n  /* The capitals', to: 'white-space:nowrap; padding-inline:12px; }\n  /* The capitals', suite: LINKS },
  { id: 'K3', name: 'the capitals back above the middle', file: K, from: '.cs-lk-lab { text-box:trim-both cap alphabetic; }', to: '.cs-lk-lab { }', suite: LINKS },
  { id: 'G1', name: 'an emoji on a readers’ page', file: 'app/reader/[slug]/ReadingRoom.js', from: 'Continue where you left off<', to: 'Continue where you left off 🏝️<', suite: GUARD },
  { id: 'G2', name: 'an emoji written as an escape', file: 'app/lib/badges.js', from: "icon: 'hourglass'", to: "icon: '\\u23F3'", suite: GUARD },
];
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7).split(',');
runMutants('WIN-4', mutants.filter((m) => !only || only.includes(m.id)));
