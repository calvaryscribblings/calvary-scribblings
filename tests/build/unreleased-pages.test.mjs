// UNRELEASED-1 — A STORY THAT IS NOT LIVE HAS NO PAGE IN THE EXPORT.
//
//   npm run test:unreleased:export   (firebase emulators:exec --only database … this file)
//
// ── WHAT IT HOLDS ────────────────────────────────────────────────────────────────────────────
//
// PROOFS-R0 (31 Oct 2026): hasStaticPage built a page for every story carrying a publishAt,
// live or not, and the free-week policy read a future publishAt as "free this week", so the
// export inlined the WHOLE body of a scheduled story at /stories/<slug>. 12 of 36 scheduled
// stories answered 200 with their text. Now a story's page arrives with the deploy after its
// go-live (app/lib/storyAccess.js).
//
// So for every cms_stories record that is not live (scheduled, held, hidden or a plain draft),
// this asserts over a REAL static export built from those records:
//   · no page: nothing at /stories/<slug> or /reader/<slug>;
//   · no link: no /stories/<slug> or /reader/<slug> path in any HTML, RSC payload or sitemap
//     that the build emitted (an editor's absolute link in a live story's prose is reported);
//   · no metadata: its title in no <title> and no og:/twitter:title.
// A title as a word in somebody's prose is not metadata, and is not looked for.
//
// ── IT BUILDS FROM A FIXTURE, NEVER FROM PRODUCTION (UNREL-1, 4 Dec 2026) ─────────────────────
//
// It used to read the live cms_stories and bookstore_titles over REST and check out/ as CI had
// built it from production. That broke the rule that no test reads production, and on bbf1b8ea
// a failed read ('fetch failed') turned reader-tests red before a single assertion ran. Now it
// seeds invented records of every class (tests/build/unreleased-export.fixture.mjs) into the
// RTDB emulator, runs `next build` against it, the build the site is made by, pointed at the
// emulator as tests/unreleased/live-fallback.test.mjs does, and checks THAT export. out/ as it
// was found is set aside first and put back after. What this proves is the build's rule, for
// every class, on every run. It no longer checks the particular records live at the moment,
// which no test may read.
//
// The check itself (leakFindings) is a plain function, and the mutations below feed it a
// planted page, link and title to prove it can see each. A failure names counts and routes,
// never a slug or a title (W12: Actions logs are public), even though these are invented.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isReadableStory } from '../../app/lib/storyAccess.js';
import { seed } from '../unreleased/fixture.mjs';
import { catalogue, LIVE, LIVE_TWO, UNRELEASED } from './unreleased-export.fixture.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const OUT = join(ROOT, 'out');

const classOf = (s) => (s.hiddenAt ? 'hidden' : s.coverHold ? 'held' : typeof s.publishAt === 'string' && s.publishAt ? 'scheduled' : 'draft');

function walk(dir, acc = []) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p, acc); else acc.push(p);
  }
  return acc;
}

const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const htmlEsc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#x27;');

/** The same <title> / og:title / twitter:title pattern the check uses, for one title. */
export const metaPattern = (title) => {
  const forms = [...new Set([title, htmlEsc(title)])].map(escRe).join('|');
  return new RegExp(`<title>(?:${forms}) —|(?:og|twitter):title" content="(?:${forms})"`);
};

/** The export as [path relative to out/, text]: every page, payload and sitemap. out/dict/ is the
 *  dictionary's shards and out/_routes.json is Cloudflare's routing config, never served (its
 *  EDGE-2 guard names not-yet-live addresses on purpose; app/lib/edgeGuard.mjs). */
export function exportTexts(outDir) {
  return walk(outDir)
    .filter((f) => /\.(html|txt|xml|rsc|json)$/.test(f) && !relative(outDir, f).startsWith('dict/') && relative(outDir, f) !== '_routes.json')
    .map((f) => [relative(outDir, f), readFileSync(f, 'utf8')]);
}

/**
 * What of an unreleased story is in an export. `records` is cms_stories; `books` the slugs of
 * published Book Store titles (their sample reader is /reader/<slug>, which can share a slug with
 * a pulled story: that page is the book's, not the story's); `texts` from exportTexts; `has(path)`
 * says whether out/<path> exists.
 */
export function leakFindings({ records, books = new Set(), texts, has }) {
  const liveTitles = new Set(Object.values(records).filter(isReadableStory).map((s) => String(s.title || '').trim()));
  const unreleased = Object.entries(records).filter(([, s]) => s && typeof s === 'object' && !isReadableStory(s));
  const html = texts.filter(([f]) => f.endsWith('.html'));
  const findings = { page: [], link: [], metadata: [] };
  const seen = { scheduled: 0, held: 0, hidden: 0, draft: 0 };
  for (const [slug, s] of unreleased) {
    const cls = classOf(s);
    seen[cls]++;
    for (const route of ['stories', 'reader']) {
      if (route === 'reader' && books.has(slug)) continue;
      for (const p of [`${route}/${slug}.html`, `${route}/${slug}`, `${route}/${slug}.txt`]) {
        if (has(p)) findings.page.push({ cls, slug, where: `/${route}/` });
      }
      // Every occurrence, and what precedes it: an absolute https://calvaryscribblings.co.uk/
      // link inside a story page is an editor's link in somebody's prose (see below).
      const re = new RegExp(`(calvaryscribblings\\.co\\.uk)?/${route}/${escRe(slug)}(?![a-z0-9-])`, 'g');
      for (const [f, text] of texts) {
        for (const m of text.matchAll(re)) {
          findings.link.push({ cls, slug, prose: !!m[1] && f.startsWith('stories/'), where: `/${route}/ in ${f.split('/')[0]}` });
        }
      }
    }
    const title = String(s.title || '').trim();
    if (title && !liveTitles.has(title)) {
      const meta = metaPattern(title);
      for (const [f, text] of html) if (meta.test(text)) findings.metadata.push({ cls, slug, where: f.split('/')[0] });
    }
  }
  return { findings, seen, unreleased: unreleased.length };
}

/** Counts and routes only, never a slug. */
function report(rows) {
  const byKey = {};
  for (const r of rows) ((byKey[`${r.cls} → ${r.where}`] ??= new Set()).add(r.slug));
  return Object.entries(byKey).map(([k, v]) => `  ${k}: ${v.size}`).join('\n');
}

// ── the build, from the fixture, in the emulator ─────────────────────────────────────────────
const data = catalogue();
const tmp = mkdtempSync(join(tmpdir(), 'unreleased-export-'));
const BUILT = join(tmp, 'out');
// Beside out/, not in tmp: a rename cannot cross devices, and /tmp is another one in a codespace.
const KEPT = join(ROOT, `.out-as-found-${process.pid}`);

before(async () => {
  assert.ok(process.env.FIREBASE_DATABASE_EMULATOR_HOST,
    'run through `npm run test:unreleased:export`: it needs the database emulator (firebase emulators:exec)');
  await seed(data);
  if (existsSync(OUT)) renameSync(OUT, KEPT);
  try {
    execFileSync('npx', ['next', 'build'], {
      cwd: ROOT, stdio: ['ignore', 'ignore', 'inherit'], timeout: 900000,
      env: { ...process.env, NEXT_PUBLIC_FB_EMULATOR: '1' },
    });
    cpSync(OUT, BUILT, { recursive: true });
  } finally {
    rmSync(OUT, { recursive: true, force: true });
    if (existsSync(KEPT)) renameSync(KEPT, OUT);
  }
});

after(() => rmSync(tmp, { recursive: true, force: true }));

test('a story that is not live has no page, no link and no metadata in the export', async (t) => {
  assert.ok(existsSync(join(BUILT, 'index.html')), 'the fixture build produced no out/index.html');
  const texts = exportTexts(BUILT);
  const has = (p) => existsSync(join(BUILT, p));
  const { findings, seen, unreleased } = leakFindings({ records: data.cms_stories, texts, has });

  // Not vacuous: every class is in the fixture, and the same checks FIND a live story's page,
  // links and title in this very build. A pattern that has stopped matching cannot pass quietly.
  assert.deepEqual(seen, { scheduled: 1, held: 1, hidden: 1, draft: 1 }, 'the fixture must hold one record of every unreleased class');
  for (const slug of [LIVE, LIVE_TWO]) {
    assert.ok(has(`stories/${slug}.html`), 'a live fixture story has no page: the build did not read the fixture');
    const title = data.cms_stories[slug].title;
    assert.ok(texts.some(([f, text]) => f.endsWith('.html') && metaPattern(title).test(text)),
      "a live fixture story's title is in no page's metadata: the metadata pattern has stopped matching");
  }
  // And nothing BUT the fixture: every story page in this build is one of its live stories. A
  // story page from anywhere else would mean the build read production, which this run must not.
  const storyPages = readdirSync(join(BUILT, 'stories')).filter((f) => f.endsWith('.html')).map((f) => f.slice(0, -5));
  assert.deepEqual(storyPages.filter((s) => !(s in data.cms_stories)).length, 0,
    'the build has story pages that are not in the fixture: it read a database other than the emulator');
  t.diagnostic(`story pages in the build: ${storyPages.length}, all from the fixture`);
  t.diagnostic(`checked ${unreleased} unreleased fixture records (${Object.entries(seen).map(([k, v]) => `${v} ${k}`).join(', ')}) over ${texts.length} files`);

  await t.test('no page at /stories/<slug> or /reader/<slug>', () => {
    assert.equal(findings.page.length, 0, `unreleased stories with a page in the export:\n${report(findings.page)}`);
  });
  await t.test('no link to one, anywhere in the export', () => {
    // A live story's prose may link to a slug an editor has not published yet (the fixture's live
    // story does, to its draft). That link 404s and gives away nothing its own text did not
    // already print, so it is reported, not refused. It is told apart by its form: an editor
    // types the absolute URL, and everything the build emits is a relative path. Anything else
    // is a link the export built, and fails.
    const prose = findings.link.filter((r) => r.prose);
    if (prose.length) t.diagnostic(`${new Set(prose.map((r) => r.slug)).size} unreleased slug(s) linked from a live story's prose (an editor's link; 404s)`);
    const built = findings.link.filter((r) => !r.prose);
    assert.equal(built.length, 0, `links to unreleased stories built into the export:\n${report(built)}`);
  });
  await t.test('no <title>, og:title or twitter:title', () => {
    assert.equal(findings.metadata.length, 0, `unreleased titles in the export's metadata:\n${report(findings.metadata)}`);
  });
});

test('the check sees a planted page, link and title, and lets a book keep its reader (mutation)', () => {
  const texts = exportTexts(BUILT);
  const has = (p) => existsSync(join(BUILT, p));
  const records = data.cms_stories;
  const liveTitle = records[LIVE].title;
  const page = texts.find(([f, text]) => f === `stories/${LIVE}.html` && text.includes(`<title>${htmlEsc(liveTitle)} —`));
  assert.ok(page, "the live fixture story's page, with its title, is the mutation's host");

  // An unreleased title in a built page's <title>.
  const planted = page[1].replace(`<title>${htmlEsc(liveTitle)} —`, `<title>${htmlEsc(records[UNRELEASED.scheduled].title)} —`);
  const meta = leakFindings({ records, texts: [...texts.filter(([f]) => f !== page[0]), [page[0], planted]], has }).findings.metadata;
  assert.deepEqual(meta.map((r) => r.cls), ['scheduled']);

  // A page at /stories/<held slug>, and a card linking to the hidden one.
  const held = `stories/${UNRELEASED.held}.html`;
  assert.equal(leakFindings({ records, texts, has: (p) => p === held || has(p) }).findings.page.length, 1);
  const card = ['index.html', `<a href="/stories/${UNRELEASED.hidden}">`];
  assert.equal(leakFindings({ records, texts: [...texts, card], has }).findings.link.filter((r) => !r.prose).length, 1);

  // A published book sharing the draft's slug keeps its /reader/ page; the story route is still checked.
  const reader = `reader/${UNRELEASED.draft}.html`;
  const withReader = { records, texts, has: (p) => p === reader || has(p) };
  assert.equal(leakFindings(withReader).findings.page.length, 1);
  assert.equal(leakFindings({ ...withReader, books: new Set([UNRELEASED.draft]) }).findings.page.length, 0);
});
