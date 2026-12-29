// WIN-3 — MUTATIONS: the read rule and its endpoint, the words, the busy email, the card and /quizzes.
//
//   node tests/quiz/win-3-mutations.mjs            the server's and the words'
//   node tests/quiz/win-3-mutations.mjs --browser  the card's and the list's
import { runMutants } from './mutations-lib.mjs';

const Q = 'functions/api/quiz.js', T = 'app/lib/quizAttempt.js', A = 'functions/api/_quizAlerts.js', W = 'app/lib/editionWords.js';
const C = 'app/components/QuizCard.js', L = 'app/quizzes/page.js', R = 'app/components/QuizResultAnimation.js', S = 'app/stories/[slug]/page-client.js';
const emu = (f) => ['npx', ['firebase', 'emulators:exec', '--only', 'database', '--project', 'demo-calvary-quiz', `node --test ${f}`], { emulator: true }];
const locked = emu('tests/quiz/locked.emulator.test.mjs');
const alerts = emu('tests/quiz/marker-alerts.emulator.test.mjs');
const words = ['node', ['--test', 'tests/quiz/win3-words.test.mjs']];
// `next dev` keeps a cache that can serve the file as it was before a swap, so each run starts without one.
const page = (grep) => ['npx', ['firebase', 'emulators:exec', '--only', 'auth,database', '--project', 'calvary-scribblings', `rm -rf .next && playwright test -c tests/quiz/playwright.card.config.mjs --timeout=60000 -g '${grep}'`], { emulator: true }];

const server = [
  { id: 'K1', name: 'any read opens a locked quiz', file: T, from: "return Number.isFinite(readAt) && grantFor(story, { tier: 'free', now: readAt }).access !== 'preview';", to: 'return true;', suite: locked },
  { id: 'K2', name: 'only access now counts', file: T, from: "return Number.isFinite(readAt) && grantFor(story, { tier: 'free', now: readAt }).access !== 'preview';", to: 'return false;', suite: locked },
  { id: 'K3', name: 'the read judged by the clock, not by when it was made', file: T, from: 'now: readAt }', to: 'now: Date.now() }', suite: words },
  { id: 'K4', name: 'an entry that is no time counts', file: T, from: 'Number.isFinite(readAt) && ', to: '', suite: words },
  { id: 'K5', name: 'no read needed', file: T, from: '  if (readAt === null || readAt === undefined) return false;\n', to: '', suite: locked },
  { id: 'G1', name: 'an attempt under way refused', file: Q, from: '  if (inProgress(c.attempt)) return { read: true, locked: false };', to: '  ', suite: locked },
  { id: 'G2', name: 'a failed read called unread', file: Q, from: "  catch { return fail(502, 'unavailable', 'Quizzes are unavailable just now. Please try again.'); }\n  if (action === 'status')", to: "  catch { may = { read: false, locked: true }; }\n  if (action === 'status')", suite: locked },
  { id: 'G3', name: 'a gift opens nothing', file: Q, from: "isGiftGrant(gift) ? 'full' : ", to: '', suite: locked },
  { id: 'G4', name: 'a pass opens nothing', file: Q, from: 'effectiveTier(scalar, detail, now)', to: "(scalar || 'free')", suite: locked },
  { id: 'G5', name: 'a pass that has run out still opens', file: Q, from: 'effectiveTier(scalar, detail, now)', to: 'effectiveTier(scalar, detail, 0)', suite: locked },
  { id: 'G6', name: 'the membership read on every call', file: Q, from: "  if (access !== 'preview' || open(access)) return { read: open(access), locked: false };\n", to: '', suite: locked },
  { id: 'G7', name: 'status never says locked', file: Q, from: '    read,\n    locked,', to: '    read,\n    locked: false,', suite: locked },
  { id: 'B1', name: 'busy by the day, always', file: A, from: "reason === 'busy' && !editionOpen", to: "reason === 'busy'", suite: alerts },
  { id: 'B2', name: 'busy by the hour, always', file: A, from: "reason === 'busy' && !editionOpen", to: 'false', suite: alerts },
  { id: 'D1', name: 'the day it closes, not the last day', file: W, from: 'closesAt - 1', to: 'closesAt', suite: words },
  { id: 'D2', name: 'the last day by UTC', file: W, from: "timeZone: 'Europe/London', ", to: "timeZone: 'Asia/Tokyo', ", suite: words },
  { id: 'D3', name: 'a prize in the words', file: W, from: "after: ' points.'", to: "after: ' points. A prize!'", suite: words },
];
const browser = [
  { id: 'E1', name: 'the card doesn’t wait for the gate', file: C, from: '  if (!access) return null;\n', to: '', suite: page('a slow gate that says no') },
  { id: 'E2', name: 'the signed-out gate’s answer used for the reader', file: S, from: "quizGate.uid === (storyUser?.uid || null) && ", to: '', suite: page('a member who signs in') },
  { id: 'E3', name: 'the card offers Begin on a locked story', file: C, from: "  const locked = access === 'preview' && !counted;", to: '  const locked = false;', suite: page('twelve seconds') },
  { id: 'E4', name: 'the edition named on a locked card', file: C, from: '(user ? canTake && freshAttempt : !locked)', to: 'true', edits: [[C, '(user ? canTake && freshAttempt : !locked)', 'true'], [C, "{quizState === 'B' && note(", '{note(']], suite: page('signed out: the locked look') },
  { id: 'E9', name: 'the withheld answers promised on a locked card', file: C, from: '!(reviewPending && !canTake) && ', to: '', suite: page('a quiz already taken keeps') },
  { id: 'E5', name: 'the line on every quiz, used or not', file: C, from: '(user ? canTake && freshAttempt : !locked)', to: '!locked', suite: page('during: signed out') },
  { id: 'E6', name: 'an attempt under way not found', file: C, from: '|| (locked && readOnArrival && !submission))', to: ')', suite: page('begun before the story locked') },
  { id: 'E7', name: 'the second line on every result', file: C, from: 'data.scored?.allTime && data.scored.edition ?', to: 'data.scored?.edition ?', suite: page('an edition-only attempt') },
  { id: 'E8', name: 'no second line', file: R, from: '{result.alsoEdition && (', to: '{false && (', suite: page('scores for both') },
  { id: 'L1', name: 'a member’s list split', file: L, from: 'if (member) return', to: 'if (false) return', suite: page('a member: one list') },
  { id: 'L2', name: 'one already taken left in the archive', file: L, from: '!!subs?.[s.slug] || ', to: '', suite: page('a free reader') },
  { id: 'L3', name: 'not newest first', file: L, from: '(b.publishedAtMs || 0) - (a.publishedAtMs || 0)', to: '0', suite: page('signed out: what they') },
  { id: 'L4', name: 'the rows don’t wait for the tier', file: L, from: '(!membership.loading && membership.signedIn && userSubs !== null)', to: 'true', suite: page('waits for a slow membership') },
  { id: 'L5', name: 'no banner on /quizzes', file: L, from: '<ProgramBanner inset={false} />', to: '', suite: page('the banner, during') },
];
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7).split(',');
runMutants('WIN-3', (process.argv.includes('--browser') ? browser : server).filter((m) => !only || only.includes(m.id)));
