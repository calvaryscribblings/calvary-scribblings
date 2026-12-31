// POSTS-1 (ruling 109) — the mutants. Each takes a line off its screen, makes it hard to read, or sends Claude who
// wrote the post, and the suite that claims to hold it must turn red.
//
//   node tests/posts/who-checks-mutations.mjs [--only=A1,B1]
import { runMutants } from '../quiz/mutations-lib.mjs';

const PIECE = [process.execPath, ['--test', 'tests/openpages/claude-sees.test.mjs']];
const NOTE = [process.execPath, ['--test', 'tests/series-notes/endpoint.test.mjs']];
const page = (grep) => ['npx', ['firebase', 'emulators:exec', '--only', 'auth,database', '--project', 'calvary-scribblings', `rm -rf .next && playwright test -c tests/posts/who-checks.config.mjs -g '${grep}'`], { emulator: true }];
const M = 'functions/api/open-pages/moderate.js', S = 'functions/api/series/notes.js', N = 'app/open-pages/new/page.js', E = 'app/open-pages/edit/[id]/page-client.js', C = 'app/components/seriesNotes/Composer.js', R = 'app/components/seriesNotes/NoteCard.js';
const CALL = 'withoutUid(cleanBody, uid));';
const wrote = (what) => [[M, CALL, `withoutUid(cleanBody, uid) + ${what});`]];
const NOTE_SENT = "screen(env, { text: note.text, line: note.line || null })";
const REPLY_SENT = 'screen(env, { text: theReply.text })';

const mutants = [
  { id: 'A1', name: 'a picture’s address keeps the writer’s uid', file: M, from: "text.replaceAll(uid, 'writer')", to: 'text', suite: PIECE },
  { id: 'A2', name: 'the uid goes with the piece', edits: wrote('uid'), suite: PIECE },
  { id: 'A3', name: 'the name goes with the piece', edits: wrote('profile.displayName'), suite: PIECE },
  { id: 'A4', name: 'the email goes with the piece', edits: wrote('profile.email'), suite: PIECE },
  { id: 'A5', name: 'the piece is stored with its picture’s address changed', file: M, from: 'const cleanBody = postBody.trim();', to: "const cleanBody = postBody.trim().replaceAll(uid, 'writer');", suite: PIECE },
  { id: 'B1', name: 'the uid goes with a note', file: S, from: NOTE_SENT, to: 'screen(env, { text: note.text + uid, line: note.line || null })', suite: NOTE },
  { id: 'B2', name: 'the name goes with a note', file: S, from: NOTE_SENT, to: 'screen(env, { text: note.text + author.name, line: note.line || null })', suite: NOTE },
  { id: 'B3', name: 'the uid goes with a reply', file: S, from: REPLY_SENT, to: 'screen(env, { text: theReply.text + uid })', suite: NOTE },
  { id: 'B4', name: 'the name goes with a reply', file: S, from: REPLY_SENT, to: 'screen(env, { text: theReply.text + author.name })', suite: NOTE },
  { id: 'B5', name: 'the email goes with a note', file: S, from: NOTE_SENT, to: 'screen(env, { text: note.text + (await db.get(`users/${uid}/email`)), line: note.line || null })', suite: NOTE },
  { id: 'L1', name: 'no line in the publish panel', file: N, from: '<p className="op-who">{WHO_CHECKS_PUBLISH}</p>', to: '', suite: page('the publish panel') },
  { id: 'L2', name: 'under Publish', file: N, from: '.op-go { margin-top: auto; display: flex; flex-direction: column;', to: '.op-go { margin-top: auto; display: flex; flex-direction: column-reverse;', suite: page('the publish panel') },
  { id: 'L3', name: 'as faint as the panel’s other small words', file: N, from: 'color: rgba(245,240,232,0.64); }', to: 'color: rgba(245,240,232,0.42); }', suite: page('the publish panel') },
  { id: 'L4', name: 'no line on the edit page', file: E, from: '{WHO_CHECKS_SAVE}</p>', to: '</p>', suite: page('the edit page') },
  { id: 'L5', name: 'the edit page says "By publishing"', file: E, from: 'import { WHO_CHECKS_SAVE }', to: 'import { WHO_CHECKS_PUBLISH as WHO_CHECKS_SAVE }', suite: page('the edit page') },
  { id: 'L6', name: 'no line above a note’s Post', file: C, from: '{NOTES_COPY.whoChecks}', to: '', suite: page('a note, and a reply') },
  { id: 'L7', name: 'no line above a reply’s Post', file: R, from: '{NOTES_COPY.whoChecks}', to: '', suite: page('a note, and a reply') },
  { id: 'L8', name: 'a reply’s line smaller than 13', file: R, from: "fontSize: 15, lineHeight: 1.4, color: C.quiet, margin: '10px 0 0'", to: "fontSize: 12, lineHeight: 1.4, color: C.quiet, margin: '10px 0 0'", suite: page('a note, and a reply') },
];
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7).split(',');
runMutants('POSTS-1', mutants.filter((m) => !only || only.includes(m.id)));
