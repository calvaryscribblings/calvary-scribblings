// OPEN-1 — the mutants: one for each rule, and each must turn its suite red.
//
//   node tests/openpages/piece-link-mutations.mjs [--only=W1,C6]      (the last three each take two builds in the emulator)
import { runMutants } from '../quiz/mutations-lib.mjs';

const node = (...f) => [process.execPath, ['--test', ...f]];
const L = 'app/lib/pieceLink.js', M = 'functions/api/open-pages/moderate.js';
const unit = node('tests/openpages/piece-link.test.mjs'), ends = node('tests/openpages/limiter-order.test.mjs'), edge = node('tests/edge/guard.test.mjs');
const m = (id, name, from, to, file = L, suite = unit) => ({ id, name, file, from, to, suite });

const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7).split(',');
runMutants('OPEN-1', [
  m('W1', 'cut anywhere, not at a word', "space > 0 ? text.slice(0, space)", 'space > 999 ? text.slice(0, space)'),
  m('W2', 'cut, and not said', "+$/, '')}…`", "+$/, '')}`"),
  m('W3', 'the … goes past the limit', 'const room = EXCERPT_MAX - 1;', 'const room = EXCERPT_MAX;'),
  m('W4', 'a text of exactly the limit is cut', 'text.length <= EXCERPT_MAX', 'text.length < EXCERPT_MAX'),
  m('W5', 'a character cut in half', ".replace(/[\\uD800-\\uDBFF]$/, '')", ''),
  m('W6', 'emphasis left in', ".replace(/[*_~]/g, '')", ''),
  m('W7', 'a poem’s lines run together', ".replace(/\\s+/g, ' ') ", ".replace(/\\s+/g, '') "),
  m('W8', 'rules and escapes left in', "|-]|$)/gm, '')", "|-]|$)/gm, '/')"),
  m('C1', 'a cover of 600 KB let in', 'bytes < COVER_MAX_BYTES', 'bytes <= COVER_MAX_BYTES'),
  m('C2', 'an unread size let in', 'bytes > 0 && ', '!(bytes >= COVER_MAX_BYTES) || '),
  m('C3', 'a missing file let in', 'return res.ok && ', 'return '),
  m('C4', 'a file that is no image let in', "/^image\\//.test(res.headers.get('content-type') || '') && ", ''),
  m('C5', 'a failed read let in', "  return false;\n}\n\n/** The metadata", "  return true;\n}\n\n/** The metadata"),
  m('C6', 'a cover from anywhere', "typeof url !== 'string' || !url.startsWith(COVER_HOME)", "typeof url !== 'string' || !url"),
  m('C7', 'one stumble and it gives up', 'attempt < 2', 'attempt < 1'),
  m('C8', 'the whole file is fetched', "method: 'HEAD', ", ''),
  m('S1', 'a piece taken down keeps its words', "post?.status !== 'live' || !title", '!title'),
  m('S2', 'a piece with no title speaks', "post?.status !== 'live' || !title", "post?.status !== 'live'"),
  m('S3', 'a piece that isn’t live let into search', '      robots: { index: false, follow: false },\n', '      robots: { index: true },\n'),
  m('R1', 'a new cover doesn’t rebuild', 'if ((existing.coverImage || null) !== cover) await summonRebuild(env);', '', M, ends),
  m('R2', 'every save rebuilds', 'if ((existing.coverImage || null) !== cover) await summonRebuild(env);', 'await summonRebuild(env);', M, ends),
  m('R3', 'an edit whose list failed doesn’t rebuild', '      await summonRebuild(env);   // OPEN-1', '      // OPEN-1', M, ends),
  m('E1', 'a deleted piece’s page isn’t guarded', "'voices', 'open-pages']", "'voices']", 'app/lib/edgeGuard.mjs', edge),
  {
    id: 'B1', name: 'params read without its await',
    edits: [['app/open-pages/[id]/page.js', '= await params;', '= params;']],
    suite: ['npm', ['run', 'test:open-pages:export'], { emulator: true }],
  },
  m('B2', 'a cover given a size it may not have', 'og: { url: post.coverImage }', 'og: { url: post.coverImage, width: 1200, height: 630 }', L, ['npm', ['run', 'test:open-pages:export'], { emulator: true }]),
  m('B3', 'another page’s address', 'alternates: { canonical: url }', "alternates: { canonical: '/open-pages' }", L, ['npm', ['run', 'test:open-pages:export'], { emulator: true }]),
].filter((x) => !only || only.includes(x.id)));
