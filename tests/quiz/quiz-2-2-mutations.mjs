// QUIZ-2.2 — MUTATIONS for the dates (1), the approval gate (2) and editions.json (3).
//
//   node tests/quiz/quiz-2-2-mutations.mjs              unit + emulator + export mutants
//   node tests/quiz/quiz-2-2-mutations.mjs --browser    + the browser mutants (emulators + next dev)
//
// The export mutants read out/ as built (npm run build, or next build + the stamp).
import { runMutants, UNIT, QUIZ_EMU, EXPORT, BROWSER } from './mutations-lib.mjs';

const LB = 'app/lib/leaderboards.js';
const QE = 'app/lib/quizEditions.js';
const FEED = 'app/lib/editionsFeed.js';
const POLICY = 'app/lib/editionPreviewPolicy.js';
const BOARD = 'app/components/EditionBoard.js';
const RP = 'app/reading-program/page.js';
const PHASE = 'app/lib/useContestPhase.js';
const READER = BROWSER('sees none of it');

const M = [
  // 1. the dates
  { id: 'D1', name: 'opens a day late (3 January)', file: LB, from: 'opensAt: londonMidnight(2027, 1, 2),', to: 'opensAt: londonMidnight(2027, 1, 3),', suite: UNIT },
  { id: 'D2', name: 'fourteen days, not fifteen', file: LB, from: '  lengthDays: 15,', to: '  lengthDays: 14,', suite: UNIT },
  { id: 'D3', name: 'the length ignored: a fixed fourteen', file: LB, from: 'londonMidnight(p.year, p.month, p.day + rest.lengthDays)', to: 'londonMidnight(p.year, p.month, p.day + 14)', suite: UNIT },
  { id: 'D4', name: 'the close counted in 24-hour days, not London days', file: LB, from: 'const closesAt = londonMidnight(p.year, p.month, p.day + rest.lengthDays);', to: 'const closesAt = opensAt + rest.lengthDays * 86400000;', suite: UNIT },
  { id: 'D5', name: 'the last day printed as the close day (inclusive label off by one)', file: LB, from: 'windowLabel: londonWindowLabel(opensAt, closesAt - 1)', to: 'windowLabel: londonWindowLabel(opensAt, closesAt)', suite: UNIT },
  { id: 'D6', name: 'the endpoint\'s close made inclusive', file: QE, from: 'closesAt: b.endsAt + 1 })', to: 'closesAt: b.endsAt })', suite: UNIT },
  { id: 'D7', name: 'the terms drop "London time"', file: 'app/lib/editionTerms.js', from: '`${board.windowLabel}, London time`', to: '`${board.windowLabel}`', suite: UNIT },
  // 2. the gate
  { id: 'G1', name: 'editionLive ignores approval', file: LB, from: 'export const editionLive = (b) => isDated(b) && b.termsApproved === true;', to: 'export const editionLive = (b) => isDated(b);', suite: UNIT },
  { id: 'G2', name: 'approval accepts any truthy value', file: LB, from: 'export const editionLive = (b) => isDated(b) && b.termsApproved === true;', to: 'export const editionLive = (b) => isDated(b) && !!b.termsApproved;', suite: UNIT },
  // WIN-1 (19 Dec 2026): Winter is approved, so G3 is the switch turned back off by mistake
  { id: 'G3', name: 'termsApproved set back to false', file: LB, from: '  termsApproved: true,\n  provisional: true,\n});', to: '  termsApproved: false,\n  provisional: true,\n});', suite: UNIT },
  { id: 'G3a', name: 'the promoter placeholder back in the terms', file: 'app/lib/editionTerms.js', from: '`The promoter is Calvary Media UK Ltd, ${PROMOTER_ADDRESS}.`', to: '`The promoter is Calvary Media UK Ltd, ${PROMOTER_ADDRESS_PLACEHOLDER}.`', suite: UNIT },
  { id: 'G4', name: 'the endpoint\'s list decides from the dates alone', file: QE, from: "b.kind === 'quiz-edition' && editionLive(b)", to: "b.kind === 'quiz-edition' && Number.isFinite(b.startsAt)", suite: UNIT },
  { id: 'G5', name: 'the endpoint scores the unapproved edition (emulator: the shipped config at 5 Jan)', file: QE, from: "b.kind === 'quiz-edition' && editionLive(b)", to: "b.kind === 'quiz-edition' && Number.isFinite(b.startsAt)", suite: QUIZ_EMU },
  { id: 'G6', name: 'the banners skip the gate', file: LB, from: '    if (!editionLive(b)) continue;', to: '    if (!isDated(b)) continue;', suite: UNIT },
  { id: 'G7', name: 'the board page shows the unapproved edition', file: BOARD, from: 'const show = !!previewed || editionLive(board);', to: 'const show = !!previewed || Number.isFinite(board.startsAt);', suite: UNIT },
  { id: 'G8', name: 'the Reading Program lists the unapproved edition', file: RP, from: 'if (!winter.preview && !editionLive(winter)) return null;', to: 'if (!Number.isFinite(winter.startsAt)) return null;', suite: UNIT },
  { id: 'G9', name: 'the preview stops once dated (the QUIZ-2.1 rule)', file: POLICY, from: "if (!board || board.kind !== 'quiz-edition' || editionLive(board)) return null;", to: "if (!board || board.kind !== 'quiz-edition' || isDated(board)) return null;", suite: UNIT },
  { id: 'G10', name: 'the preview forgets the real dates (always as if today)', file: POLICY, from: 'const base = isDated(board) ? board : quizEdition(', to: 'const base = false ? board : quizEdition(', suite: UNIT },
  { id: 'G11', name: 'the phase ignores the preview\'s instant', file: PHASE, from: 'board.preview && Number.isFinite(board.previewAt) ? board.previewAt : clock', to: 'board.preview && Number.isFinite(board.previewAt) ? clock : clock', suite: UNIT },
  { id: 'G12', name: 'the jobs\' seam left unapproved (they would test nothing)', file: 'scripts/editions/data.mjs', from: ', termsApproved: true });', to: ' });', suite: UNIT },
  // 3. editions.json
  { id: 'F1', name: 'the feed lists the unapproved edition', file: FEED, from: "b.kind === 'quiz-edition' && editionLive(b)", to: "b.kind === 'quiz-edition' && Number.isFinite(b.startsAt)", suite: UNIT },
  { id: 'F2', name: 'showUntil inclusive', file: FEED, from: 'showUntil: w.closesAt + SHOW_TAIL_DAYS * DAY_MS,', to: 'showUntil: w.closesAt + SHOW_TAIL_DAYS * DAY_MS - 1,', suite: UNIT },
  { id: 'F3', name: 'showFrom a day early', file: FEED, from: 'showFrom: w.opensAt - SHOW_LEAD_IN_DAYS * DAY_MS,', to: 'showFrom: w.opensAt - (SHOW_LEAD_IN_DAYS + 1) * DAY_MS,', suite: UNIT },
  { id: 'F4', name: 'closesAt the inclusive end', file: FEED, from: '    closesAt: w.closesAt,', to: '    closesAt: w.closesAt - 1,', suite: UNIT },
  { id: 'F5', name: 'name is the kicker', file: FEED, from: '    name: b.edition,', to: '    name: b.kicker,', suite: UNIT },
  { id: 'F6', name: 'termsUrl relative', file: FEED, from: 'termsUrl: `${EDITIONS_FEED_ORIGIN}${b.termsHref || \'\'}`,', to: "termsUrl: b.termsHref || '',", suite: UNIT },
  { id: 'F7', name: 'an off-site terms URL ships instead of failing the build', file: FEED, from: "  if (!/^\\/[^/]/.test(b.termsHref || '') || !e.termsUrl.startsWith(`${EDITIONS_FEED_ORIGIN}/`)) throw new Error(`editions.json: ${e.id} has no termsUrl on ${EDITIONS_FEED_ORIGIN}/`);\n", to: '', suite: UNIT },
  { id: 'F8', name: 'the build stops writing it', file: 'package.json', from: 'node scripts/stamp-build-info.mjs && node scripts/stamp-editions.mjs && ', to: 'node scripts/stamp-build-info.mjs && ', suite: UNIT },
  { id: 'F9', name: 'the revalidate header removed', file: 'public/_headers', from: '/editions.json\n  Cache-Control: public, max-age=0, must-revalidate\n', to: '', suite: UNIT },
  { id: 'F10', name: 'the stamp lists every dated edition (export)', file: 'scripts/stamp-editions.mjs', from: 'const feed = editionsFeed();', to: "const feed = { editions: [{ id: 'winter-2026' }] };", suite: EXPORT },
];
const BROWSER_M = [
  { id: 'B1', name: 'a reader sees the board of the unapproved edition', file: BOARD, from: 'const show = !!previewed || editionLive(board);', to: 'const show = true;', suite: READER },
  // On 3 Dec the lead-in (from 26 Dec) has not begun, so B2 runs on the page clock at 5 January 2027.
  { id: 'B2', name: 'a reader sees the banner button (inside the window)', file: LB, from: '    if (!editionLive(b)) continue;', to: '    if (!isDated(b)) continue;', suite: BROWSER('signed out on 5 January 2027') },
  { id: 'B3', name: 'a reader sees the Reading Program entry', file: RP, from: 'if (!winter.preview && !editionLive(winter)) return null;', to: '', suite: READER },
  { id: 'B4', name: 'the preview at its real dates draws "Opening soon", not open', file: PHASE, from: 'board.preview && Number.isFinite(board.previewAt) ? board.previewAt : clock', to: 'board.preview && Number.isFinite(board.previewAt) ? clock : clock', suite: BROWSER('the board page, empty, and the terms, at the real dates') },
];

//   node tests/quiz/quiz-2-2-mutations.mjs --browser-only   the browser mutants alone
const argv = process.argv.slice(2);
runMutants('QUIZ-2.2', argv.includes('--browser-only') ? BROWSER_M : argv.includes('--browser') ? [...M, ...BROWSER_M] : M);
