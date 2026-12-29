// WIN-2 — MUTATIONS for the second try, each reason, the hourly claim and waitUntil.
//
//   node tests/quiz/win-2-mutations.mjs
//
// marker-alerts.emulator.test.mjs is the suite that must turn red. It runs alone here, so that a mutant isn't
// killed by a neighbour.
import { runMutants } from './mutations-lib.mjs';

const M = 'functions/api/_quizMarker.js';
const A = 'functions/api/_quizAlerts.js';
const Q = 'functions/api/quiz.js';
const suite = ['npx', ['firebase', 'emulators:exec', '--only', 'database', '--project', 'demo-calvary-quiz', 'node --test tests/quiz/marker-alerts.emulator.test.mjs'], { emulator: true }];

runMutants('WIN-2', [
  { id: 'T1', name: 'no second try', file: M, from: 'if (!e.again || ', to: 'if (true || ' },
  { id: 'T2', name: 'a spending limit asked again', file: M, from: 'passing && !credit)', to: 'passing)' },
  { id: 'T3', name: 'a timeout asked again', file: M, from: "new MarkerError('busy', 'timed out')", to: "new MarkerError('busy', 'timed out', { again: true })" },
  { id: 'T4', name: 'x-should-retry: false ignored', file: M, from: "(told !== 'false' && passing", to: '(passing' },
  { id: 'T5', name: 'x-should-retry: true ignored', file: M, from: "told === 'true' || ", to: '' },
  { id: 'T6', name: 'a second try with no time left', file: M, from: ' || until - now() - e.waitMs < SECOND_TRY_MS', to: '' },
  { id: 'T7', name: 'the second try given its own 45 seconds', file: M, from: 'soft }, until - now())', to: 'soft }, MARKER_MS)' },
  { id: 'T8', name: 'a long retry-after waited out', file: M, from: 'Math.min(after * 1000, WAIT_MAX_MS)', to: 'after * 1000' },
  { id: 'T9', name: 'a second try that charges again', file: Q, from: '    const out = await callMarker(env, {', to: "    await consume(context, EVAL_CAPS(env, 'x'));\n    const out = await callMarker(env, {" },
  { id: 'R1', name: 'a 402 not credit', file: M, from: "status === 402 || type === 'billing_error' || ", to: '' },
  { id: 'R2', name: 'the spend cap’s code not credit', file: M, from: " || code === 'enforced_spend_limit_reached'", to: '' },
  { id: 'R3', name: 'a console limit not credit', file: M, from: '|usage limit/i', to: '/i' },
  { id: 'R4', name: 'a 403 not the key', file: M, from: 'status === 401 || status === 403', to: 'status === 401' },
  { id: 'R5', name: 'a 401 not the key', file: M, from: 'status === 401 || status === 403', to: 'status === 403' },
  { id: 'R6', name: 'a 529 not busy', file: M, from: "passing ? 'busy' : 'other'", to: "'other'" },
  { id: 'R7', name: 'a 404 called busy', file: M, from: "passing ? 'busy' : 'other'", to: "'busy'" },
  { id: 'P1', name: 'Claude’s type kept whatever it says', file: M, from: "(typeof v === 'string' && /^[a-z][a-z0-9_]{0,59}$/.test(v) ? v : null)", to: '(v || null)' },
  { id: 'C1', name: 'credit, key and other claimed by the day', file: A, from: "reason === 'busy' ? '' : `-${at.hour}`", to: "''" },
  { id: 'C2', name: 'busy claimed by the hour', file: A, from: "reason === 'busy' ? '' : `-${at.hour}`", to: '`-${at.hour}`' },
  { id: 'C3', name: 'the reasons share a claim', file: A, from: '`${reason}-${at.date}', to: '`${at.date}' },
  { id: 'W1', name: 'the reader waits for the email', file: Q, from: '      if (e instanceof MarkerError) markerFailed(', to: '      if (e instanceof MarkerError) await markerFailed(',
    edits: [[Q, '    if (e instanceof MarkerError) markerFailed(context, {', '    if (e instanceof MarkerError) await markerFailed(context, {'], [A, '  try { context.waitUntil(raiseAlert(context.env, alert)); }', '  try { return raiseAlert(context.env, alert); }'], [A, '  raise(context, {\n    kind: \'quiz_marker\',\n', '  return raise(context, {\n    kind: \'quiz_marker\',\n']] },
  { id: 'W2', name: 'the email not handed to waitUntil', file: A, from: 'context.waitUntil(raiseAlert(context.env, alert));', to: 'raiseAlert(context.env, alert);' },
  { id: 'W3', name: 'a waitUntil that fails reaches the reader', file: A, from: "  catch (e) { console.error(`[quiz] the alert could not be handed over: ${e?.name || 'Error'}`); }", to: '  finally { /* nothing */ }' },
  { id: 'L1', name: 'a reader’s own cap emails', file: Q, from: " && verdict.bucket === 'global'", to: '' },
  { id: 'L2', name: 'the site cap emails nobody', file: Q, from: " && verdict.bucket === 'global'", to: " && verdict.bucket === 'nobody'" },
].map((m) => ({ ...m, suite })));
