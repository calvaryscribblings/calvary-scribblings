// TITLES-1 — the mutants: each breaks one rule the way a careless edit would, and the export test must see it.
//
//   EDGE_LEDGER=none node tests/build/page-words-mutations.mjs        (needs a good out/; takes one build)
//
// The ones that need a built page each break a DIFFERENT page, so they share one build: each must be caught by
// the test that holds it, naming its own page. Sources are copied aside and back, and out/ is put back as it was.
import { spawnSync } from 'node:child_process';
import { copyFileSync, cpSync, readFileSync, renameSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { ROOT, runMutants } from '../quiz/mutations-lib.mjs';

process.chdir(ROOT);
const TEST = 'tests/build/page-words.test.mjs', W = 'app/lib/pageWords.js';
const suite = [process.execPath, ['--test', TEST]];
const t = (id, name, from, to) => ({ id, name, file: W, from, to, suite });

// 1. The pictures, in a copy of the export.
let missed = 0;
const say = (ok, id, name) => { if (!ok) missed += 1; console.log(`${ok ? 'killed   ' : 'SURVIVED '} ${id.padEnd(4)} ${name}`); };
const test = (env = {}) => spawnSync(process.execPath, ['--test', TEST], { encoding: 'utf8', env: { ...process.env, ...env }, maxBuffer: 1 << 27 }).stdout;
const COPY = 'out-words-mutant', PIC = `${COPY}/share/quizzes-1.jpg`;
cpSync('out', COPY, { recursive: true, filter: (f) => !/^out\/(dict|_next)/.test(f) });
try {
  const good = readFileSync(PIC);
  const frame = (b) => { for (let i = 2; ;) { if (b[i + 1] >= 0xc0 && b[i + 1] <= 0xc2) return i; i += 2 + b.readUInt16BE(i + 2); } };
  const pic = (id, name, change, want) => {
    const b = change(Buffer.from(good));
    if (b) writeFileSync(PIC, b); else rmSync(PIC);
    say(want.test(test({ WORDS_OUT: COPY })), id, name);
    writeFileSync(PIC, good);
  };
  pic('P1', 'a picture over 300 KB', (b) => Buffer.concat([b, Buffer.alloc(300 * 1024)]), /quizzes-1\.jpg is \d+ bytes/);
  pic('P2', 'a picture of another size', (b) => { b.writeUInt16BE(900, frame(b) + 7); return b; }, /not ok \d+ - each picture is in the export[\s\S]*?\b900\b/);
  pic('P3', 'a picture changed under its old name', (b) => { b[b.length - 9] ^= 1; return b; }, /changed under its old name/);
  pic('P4', 'a picture missing from the export', () => null, /not ok \d+ - each picture is in the export[\s\S]*?ENOENT/);
} finally { rmSync(COPY, { recursive: true, force: true }); }

// 2. The pages: one build, one break to a page.
const page = (route) => new RegExp(`not ok \\d+ - ${route.replace(/[/.]/g, '\\$&')}: its own words`);
const ABOVE = /not ok \d+ - no page carries the metadata[\s\S]*?\n {4}(\d+: .*)/;
const listed = (r) => ({ test: (out) => (ABOVE.exec(out)?.[1] || '').includes(r) });
const TITLES = /not ok \d+ - every page outside[\s\S]*?\n {4}(\d+: .*)/;
const untitled = (r) => ({ test: (out) => (TITLES.exec(out)?.[1] || '').includes(r) });
const plain = (route, title) => [`pageMetadata('${route}')`, `{ title: '${title}', robots: { index: false, follow: false } }`];
const B = [
  ['B1', 'the drafts take Open Pages’ address, line and picture', 'app/open-pages/drafts/layout.js', ...plain('/open-pages/drafts', 'Your Drafts — Calvary Scribblings'), page('/open-pages/drafts')],
  ['B2', 'a Square post takes the Square’s address', 'app/square/p/layout.js', ...plain('/square/p', 'The Square — Calvary Scribblings'), page('/square/p')],
  ['B3', 'the book reader takes what My Library’s page says', 'app/my-library/layout.js', "pageMetadata('/my-library')", "pageMetadata('/search')", page('/my-library')],
  ['B4', 'a reader’s piece takes Open Pages’ address and picture', 'app/open-pages/[id]/page.js', "      ...NOTHING_FROM_ABOVE,\n      title: 'Open Pages ·", "      title: 'Open Pages ·", listed('/open-pages/…')],
  ['B5', 'an instalment takes the Series’ line and picture', 'app/series/read/[instalmentId]/page.js', 'export const metadata = NOTHING_FROM_ABOVE;', '', listed('/series/read/…')],
  ['B6', 'a room takes the shop’s address', 'app/bookstore/desiderata/page.js', '  ...NOTHING_FROM_ABOVE,\n', '', listed('/bookstore/…')],
  ['B7', 'two titles on one page', 'app/gifts/GiftsPage.js', '      <GiftStyle />', '      <title>Gifts</title>\n      <GiftStyle />', untitled('/gifts')],
  ['B8', 'no title on the 404', 'app/not-found.js', "export const metadata = { title: 'Calvary Scribblings' };", '', untitled('/404')],
  ['B9', 'the account page let into search', 'app/account/page.js', '<meta name="robots" content="noindex, nofollow" />', '', page('/account')],
  ['B10', 'the logo put back', 'app/voices/layout.js', 'images: [SHARE.og]', 'images: [`${BASE_URL}/favicon.png`]', page('/voices')],
  ['B11', 'no canonical', 'app/series/layout.js', "  alternates: { canonical: '/series' },\n", '', page('/series')],
  ['B12', 'a page with another’s words', 'app/short/layout.js', "pageMetadata('/short')", "pageMetadata('/flash')", page('/short')],
  ['B13', 'and so two with one title', null, '', '', /not ok \d+ - no two pages for search share a title/],
  ['B14', 'a page left out of the sitemap', 'app/sitemap.js', "'/quizzes', ", '', /not ok \d+ - the sitemap lists the six/],
];
const files = B.filter((b) => b[2]);
const KEEP = 'out-words-good';
rmSync(KEEP, { recursive: true, force: true });
try {
  for (const [id, , f, from, to] of files) {
    const s = readFileSync(f, 'utf8');
    if (s.split(from).length !== 2) throw new Error(`${id}: its anchor is not in ${f} exactly once`);
    copyFileSync(f, `${f}.mutation-backup`);
    writeFileSync(f, s.replace(from, to));
  }
  renameSync('out', KEEP);
  const b = spawnSync('npx', ['next', 'build'], { encoding: 'utf8', maxBuffer: 1 << 27 });
  if (b.status !== 0) throw new Error(`the mutant build failed:\n${(b.stdout + b.stderr).slice(-2000)}`);
  const out = test();
  for (const [id, name, , , , want] of B) say(want.test(out), id, name);
} finally {
  for (const [, , f] of files) if (existsSync(`${f}.mutation-backup`)) renameSync(`${f}.mutation-backup`, f);
  if (existsSync(KEEP)) { rmSync('out', { recursive: true, force: true }); renameSync(KEEP, 'out'); }
}
if (!test().includes('\n# fail 0')) { console.error('put back, the export test is not green'); missed += 1; }
console.log(missed ? `\n${missed} not caught.` : '\nEvery picture and page mutant caught.');
if (missed) process.exit(1);

// 3. The table. Last, because runMutants ends the process.
runMutants('TITLES-1, the table', [
  t('T1', 'a word changed', 'Test your comprehension. Earn Scribbles.', 'Test your comprehension and earn Scribbles.'),
  t('T2', 'a curly mark made straight', 'The Island’s top readers', "The Island\\'s top readers"),
  t('T3', 'a page dropped', "    route: '/settings',", "    route: '/setting',"),
  t('T4', 'the table reads something', 'const BASE_URL =', "import './stories.js';\nconst BASE_URL ="),
]);
