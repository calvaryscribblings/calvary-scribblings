// QUIZ-2.1 — MUTATIONS for the founder preview (P), two runs at once (C) and the public logs (L),
// re-run in QUIZ-2.2. QUIZ-2.1's own list lived in that session's notes; this file is the list, named,
// against today's code (the preview now shows the real dates: QUIZ-2.2).
//
//   node tests/quiz/quiz-2-1-mutations.mjs              unit + emulator mutants
//   node tests/quiz/quiz-2-1-mutations.mjs --browser    + the browser mutants (emulators + next dev)
import { runMutants, UNIT, EDITION_EMU, BROWSER } from './mutations-lib.mjs';

const POLICY = 'app/lib/editionPreviewPolicy.js';
const HOOK = 'app/lib/editionPreview.js';
const SWITCH = 'app/components/EditionPreview.js';
const CARD = 'app/components/QuizCard.js';
const BOARD = 'app/components/EditionBoard.js';
const TERMS = 'app/leaderboard/winter-2026/terms/page.js';
const CLOSE = 'scripts/editions/close.mjs';
const JOB = 'scripts/editions/board.mjs';
const YML = '.github/workflows/edition.yml';

const M = [
  // P — the founder preview
  { id: 'P1', name: 'the flag is on for any account (no founder check)', file: POLICY, from: 'export const editionPreviewOn = (uid, stored) => stored === true && isFounder(uid);', to: 'export const editionPreviewOn = (uid, stored) => stored === true;', suite: UNIT },
  { id: 'P2', name: 'any truthy stored value turns it on', file: POLICY, from: 'export const editionPreviewOn = (uid, stored) => stored === true && isFounder(uid);', to: 'export const editionPreviewOn = (uid, stored) => !!stored && isFounder(uid);', suite: UNIT },
  { id: 'P3', name: 'a seasonal board is previewed', file: POLICY, from: "if (!board || board.kind !== 'quiz-edition' || editionLive(board)) return null;", to: 'if (!board || editionLive(board)) return null;', suite: UNIT },
  { id: 'P4', name: 'a live edition is still previewed', file: POLICY, from: "if (!board || board.kind !== 'quiz-edition' || editionLive(board)) return null;", to: "if (!board || board.kind !== 'quiz-edition') return null;", suite: UNIT },
  { id: 'P5', name: 'an undated edition opens on the UTC day, not London\'s', file: POLICY, from: '  return londonMidnight(p.year, p.month, p.day);\n}', to: '  return Date.UTC(p.year, p.month - 1, p.day);\n}', suite: UNIT },
  { id: 'P6', name: 'the preview is not marked as one', file: POLICY, from: 'return { ...base, preview: true, previewAt };', to: 'return { ...base, previewAt };', suite: UNIT },
  { id: 'P7', name: 'a reader\'s browser reads the flag', file: HOOK, from: '  bump();\n  if (!isFounder(uid)) return;', to: '  bump();', suite: UNIT },
  { id: 'P8', name: 'the banners ignore the preview', file: 'app/lib/useContestPhase.js', from: '  const board = previewed ?? (now ? editionInView(now) : null);', to: '  const board = now ? editionInView(now) : null;', suite: UNIT },
  { id: 'P9', name: 'the card asks the endpoint about editions in preview', file: CARD, from: '    if (user && submittedAt && openId && !previewing) {', to: '    if (user && submittedAt && openId) {', suite: BROWSER('TAKE IT FOR THE EDITION sends nothing') },
  { id: 'P10', name: 'TAKE IT FOR THE EDITION sends in preview', file: CARD, from: 'onBeginEdition={previewing ? () => {} : handleBeginQuiz}', to: 'onBeginEdition={handleBeginQuiz}', suite: UNIT },
  { id: 'P11', name: 'the pill shows with the flag off', file: SWITCH, from: '  if (!on || editionLive(WINTER_2026)) return null;', to: '  if (!user || editionLive(WINTER_2026)) return null;', suite: BROWSER('sees none of it') },
  { id: 'P12', name: 'a founder sees the board whatever the switch says', file: BOARD, from: 'const show = !!previewed || editionLive(board);', to: 'const show = !!previewed || founder || editionLive(board);', suite: BROWSER('a founder with the preview off') },
  { id: 'P13', name: 'a founder sees the draft terms whatever the switch says', file: TERMS, from: 'if (!board.termsApproved && !previewed) {', to: 'if (!board.termsApproved && !founder) {', suite: UNIT },
  { id: 'P14', name: 'the /admin toggle shows to an admin who is not a founder', file: SWITCH, from: '  if (!isFounder(user?.uid) || editionLive(WINTER_2026)) return null;', to: '  if (editionLive(WINTER_2026)) return null;', suite: UNIT },
  // C — two runs at once
  { id: 'C1', name: 'the close claim always commits', file: CLOSE, from: '(cur) => (cur === null || cur === undefined ? { claim } : undefined)', to: '() => ({ claim })', suite: EDITION_EMU },
  { id: 'C2', name: 'the close claims nothing', file: CLOSE, from: '  if (g.apply) {\n    const [won]', to: '  if (false) {\n    const [won]', suite: EDITION_EMU },
  { id: 'C3', name: 'a stale claim never fails the job', file: CLOSE, from: 'if (Number.isFinite(age) && age > CLAIM_STALE_MS) {', to: 'if (false) {', suite: EDITION_EMU },
  { id: 'C4', name: 'a board run writes over the final board', file: JOB, from: "  if (current && current.as === 'final') return 'final';\n", to: '', suite: EDITION_EMU },
  { id: 'C5', name: 'a slow board run writes over a newer one', file: JOB, from: "  if (current && Number(current.at) > Number(next.at)) return 'newer';\n", to: '', suite: EDITION_EMU },
  { id: 'C6', name: 'the workflow cancels a run in progress', file: YML, from: '  cancel-in-progress: false', to: '  cancel-in-progress: true', suite: UNIT },
  // L — what reaches a public log
  { id: 'L1', name: 'the board job prints its rows (names)', file: JOB, from: "${rows.length} row(s) on the board.`);", to: "${rows.length} row(s) on the board. ${JSON.stringify(rows)}`);", suite: EDITION_EMU },
  { id: 'L2', name: 'the close prints the standings (uids)', file: CLOSE, from: '    + `${rows.length} row(s) on the final board.`);', to: '    + `${rows.length} row(s) on the final board. ${Object.keys(standings).join(",")}`);', suite: EDITION_EMU },
  { id: 'L3', name: 'the board step skips the log guard', file: YML, from: 'node scripts/editions/board.mjs $ARGS 2>&1 | node scripts/ops/log-guard.mjs', to: 'node scripts/editions/board.mjs $ARGS', suite: EDITION_EMU },
  { id: 'L4', name: 'the close step drops stderr past the guard', file: YML, from: 'node scripts/editions/close.mjs $ARGS 2>&1 | node scripts/ops/log-guard.mjs', to: 'node scripts/editions/close.mjs $ARGS | node scripts/ops/log-guard.mjs', suite: EDITION_EMU },
  { id: 'L5', name: 'the close prints its verdicts (membership states)', file: CLOSE, from: "  if (lateByMs > LATE_MS) log(", to: "  log(JSON.stringify(verdicts));\n  if (lateByMs > LATE_MS) log(", suite: EDITION_EMU },
];
const SKIP_BROWSER = (m) => m.suite[0] !== 'npx';
//   node tests/quiz/quiz-2-1-mutations.mjs --browser-only   the browser mutants alone
const argv = process.argv.slice(2);
runMutants('QUIZ-2.1 (re-run in QUIZ-2.2)', argv.includes('--browser-only') ? M.filter((m) => !SKIP_BROWSER(m)) : argv.includes('--browser') ? M : M.filter(SKIP_BROWSER));
