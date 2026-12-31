// WIN-4.3 (ruling 108) — the mutants. Each breaks the sheet's line about who marks, or sends Claude something the
// line says is never sent, and the suite that claims to hold it must turn red.
//
//   node tests/quiz/win-4-3-mutations.mjs [--only=L1,P1]
import { runMutants } from './mutations-lib.mjs';

const END = ['npx', ['firebase', 'emulators:exec', '--only', 'database', '--project', 'demo-calvary-quiz', 'node --test tests/quiz/marker-privacy.emulator.test.mjs'], { emulator: true }];
const SHEET = ['npx', ['firebase', 'emulators:exec', '--only', 'auth,database', '--project', 'calvary-scribblings', 'rm -rf .next && playwright test -c tests/quiz/playwright.card.config.mjs win43 --timeout=150000'], { emulator: true }];
const G = 'app/components/QuizGuidelinesModal.js', Q = 'functions/api/quiz.js', M = 'functions/api/_quizMarker.js';
const CALL = "prompt: prompt(c.story.title || slug, c.story.author || 'Unknown', text), soft }";
// mark() isn't even given the reader's uid, so a mutant has to hand it over first.
const REACH = [["async function mark({ context,", "async function mark({ uid, context,"], ["await mark({ context, env, db, slug, c, edition, clock }, 'hardball'", "await mark({ uid, context, env, db, slug, c, edition, clock }, 'hardball'"], ["await mark({ context, env, db, slug, c, edition, clock }, 'essays'", "await mark({ uid, context, env, db, slug, c, edition, clock }, 'essays'"]].map((e) => [Q, ...e]);
const sent = (what) => [...REACH, [Q, CALL, CALL.replace('text), soft', `text) + ${what}, soft`)]];
const who = (field) => sent(`(await db.get(\`users/\${uid}/${field}\`))`);

const mutants = [
  { id: 'P1', name: 'the reader’s uid goes in the prompt', edits: sent('uid'), suite: END },
  { id: 'P2', name: 'their name goes in the prompt', edits: who('displayName'), suite: END },
  { id: 'P3', name: 'their email goes in the prompt', edits: who('email'), suite: END },
  { id: 'P4', name: 'their uid goes as the request’s metadata', edits: [...REACH, [Q, CALL, CALL.replace(', soft }', ', soft, uid }')], [M, 'export async function callMarker(env, { kind, prompt, soft = false,', 'let WHO;\nexport async function callMarker(env, { uid, kind, prompt, soft = false,'], [M, '  const until = now() + MARKER_MS;', '  WHO = uid;\n  const until = now() + MARKER_MS;'], [M, '        max_tokens: 1024,', '        max_tokens: 1024, metadata: { user_id: WHO },']], suite: END },
  { id: 'L1', name: 'the line is not there', file: G, from: 'Claude, an AI made by Anthropic, marks your written answers. ', to: '', suite: SHEET },
  { id: 'L2', name: 'smaller than 15', file: G, from: "'max(15px, 0.95rem)'", to: "'0.9rem'", suite: SHEET },
  { id: 'L3', name: 'too faint', file: G, from: 'color: SENTENCE_INK', to: "color: 'rgba(240,234,216,0.4)'", suite: SHEET },
  { id: 'L4', name: 'beside the buttons, not across the foot', file: G, from: "flex: '1 1 100%'", to: "flex: '1 1 40%'", suite: SHEET },
  { id: 'L5', name: 'under the buttons', file: G, from: "flex: '1 1 100%'", to: "order: 1, flex: '1 1 100%'", suite: SHEET },
  { id: 'L6', name: 'the sheet is as tall as its words, so the foot is off a small screen', file: G, from: "maxHeight: 'min(90vh, 100%, 720px)'", to: "maxHeight: 'none'", suite: SHEET },
];
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7).split(',');
runMutants('WIN-4.3', mutants.filter((m) => !only || only.includes(m.id)));
