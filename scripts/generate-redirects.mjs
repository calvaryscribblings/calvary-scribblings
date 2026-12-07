// Build-time generator for public/_redirects.
//
// Cloudflare Pages reads `_redirects` from the build output to apply HTTP
// redirects at the edge. This script reads CMS story slugs from Firebase
// (mirroring app/sitemap.js) and emits one 301 per legacy URL form so that
// pre-Next.js URLs Google still has indexed redirect to their canonical
// /stories/<slug> location instead of 404'ing.
//
// Wired into `npm run build` as a pre-step. Idempotent and safe to re-run.

import { writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildRead, fetchJsonWithDeadline } from '../app/lib/build-read.mjs';
import { assertServable, isDynamic, LIMITS } from './redirects-limits.mjs';
import { rootRedirectSlugs } from '../app/lib/reservedSlugs.js';

// REST API (not the Firebase JS SDK) — the SDK keeps a persistent WebSocket
// open which prevents Node from exiting after the read, hanging the build.
// We only need a single read of cms_stories metadata, so REST is simpler
// and exits cleanly. Public read access is already permitted by the same
// rules sitemap.js relies on.
const FB_DB = 'https://calvary-scribblings-default-rtdb.europe-west1.firebasedatabase.app';

// Non-story legacy routes from the pre-Next.js static site that don't map
// 1:1 to a current category. Kept hand-maintained because they're stable
// and few; new entries only get added if a route is renamed/removed.
const STATIC_LEGACY_REDIRECTS = [
  // ── R46.2: arthor-eze → arthur-eze ─────────────────────────────────────────────────
  // The roster slug was a typo ("arthor") frozen as a KEY, so correcting it is a new record
  // plus this rule — there is no rename. /voices/arthor-eze was live and linkable for months
  // and may sit in a bookmark, a share or a search result, none of which this repo can
  // enumerate: a sweep of all 81 RTDB nodes found the old slug in cms_voices and nowhere else
  // (no story, no index entry, no newsletter carries it as a foreign key), so the ONLY
  // exposure is external and this rule is the whole of the mitigation.
  //
  // ⚠ It is a STATIC rule and must stay one. R24 found that a single dynamic rule near the
  // top caps the entire file at Cloudflare's 100-rule dynamic limit; the generator partitions
  // static-before-dynamic to prevent it, and a literal path like this one costs nothing.
  // ⚠ R24.1: a redirect BEATS a matching static asset, so this keeps working even while a
  // stale out/voices/arthor-eze.html is still in a deployed build — which is what makes the
  // cutover safe in either order.
  ['/voices/arthor-eze', '/voices/arthur-eze'],
  // Legacy "Creative Writing" category — folded into /inspiring at migration.
  ['/creative',       '/inspiring'],
  ['/creative.html',  '/inspiring'],
  // Legacy PWA offline page — no longer ships. Points at the reading platform rather
  // than the gateway at /, since it's readers landing here, not new arrivals.
  ['/offline.html',   '/public-library'],
  // The reader's purchased-books shelf, absorbed into /my-library (STORIES + BOOKS behind one
  // switch). /library was platform territory, not bookstore retail — it WAS the BOOKS half.
  // The route no longer builds, so this rule has no static asset shadowing it.
  ['/library',        '/my-library'],
  ['/library.html',   '/my-library'],
  // /serial → /series. The old route was a hardcoded "Coming Soon — our first serial story
  // is in the works" stub that shipped for months while three Serial-subcategory stories were
  // live under /book-reader, and it was IN app/sitemap.js the whole time, so search engines
  // were told a placeholder was a page. It is now retired rather than repointed: the section
  // is called The Series and the old route said "Serial Stories", and letting the URL keep
  // the discarded vocabulary is how the word "instalment" starts losing to "serial" again.
  //
  // A 301 rather than a delete because the route was linked from the navbar dropdown, the
  // mobile drawer, the footer and the sitemap — four public surfaces, any of which a reader
  // may have bookmarked from. Nothing shadows /serial in public/, and app/serial/page.js was
  // removed in the same change, so this rule has no static asset competing with it.
  ['/serial',         '/series'],
  ['/serial.html',    '/series'],
  // W38, ruling 143 — /book-reader → /series. The Book Reader collection was pulled on 16 Aug and
  // its records retired in W35, so the page had been an empty shelf since; the long-form work the
  // site publishes now is the Series. A 301 for the same reason /serial got one: the route was
  // linked from the Home row (removed in W34) and may be bookmarked. app/book-reader/page.js was
  // removed in the same change, so no static asset competes with this rule.
  ['/book-reader',      '/series'],
  ['/book-reader.html', '/series'],
  // Summer Reading Program — the shareable short form for the seasonal board.
  // The canonical route is /leaderboard/summer-2026 (a literal segment, so it
  // static-exports without generateStaticParams). Verified nothing shadows this
  // path: there is no app/summer-reading route and no public/summer-reading asset.
  ['/summer-reading',  '/leaderboard/summer-2026'],
  // Author profile shorthand — Open Pages cards/detail link to /u/<handle>; the live profile
  // page is /user?handle=<handle>. Cloudflare placeholder syntax (:handle) forwards the
  // captured segment into the query string.
  //
  // ⭑ R24.1 — THIS RULE IS NOW THE WHOLE MECHANISM, not a fallback for one. app/u/[handle]
  // used to prerender a page per known handle as "belt and braces"; measurement showed
  // Cloudflare applies this rule whether or not an asset matches, so those 98 pages had never
  // been served once. The rule covers every handle including any created since the last
  // deploy, and /user resolves the handle live, showing "User not found." when it does not.
  //
  // ⛔ It is also the file's ONLY dynamic rule, and R24 is why that matters: the generator
  // partitions so it is emitted LAST. A second dynamic rule is fine; a dynamic rule that ends
  // up ahead of the static ones caps the whole file at ~100. See redirects-limits.mjs.
  ['/u/:handle',      '/user?handle=:handle'],

  // ── APP-DL1 — THE TWO ASSOCIATION FILES, SERVED BY REWRITE RATHER THAN BY ASSET ──────────
  //
  // These are the only 200s in this list, and the 200 is the whole point: a REWRITE keeps the
  // URL and the status, so neither Apple's CDN nor Google's verifier ever sees a 3xx. Both
  // refuse a redirect outright, and Apple caches the refusal.
  //
  // ⚠ WHY NOT JUST PUT THE FILE AT public/.well-known/. Because whether Cloudflare Pages
  // uploads a dot-directory at all is UNRESOLVED and must not be bet on. Next 16.2.1 would
  // copy it — next/dist/export/index.js:523 passes recursiveCopy exactly one filter, "exclude
  // paths used by pages", and there is no dotfile exclusion anywhere in recursive-copy.js —
  // but Pages is the second half of that journey and multiple reports say it treats a
  // dot-prefixed directory as hidden. Cloudflare's own Known Issues page says nothing either
  // way, which is the worst of the three answers.
  //
  // ⭑ SO THE REWRITE IS IMMUNE TO THE QUESTION, and R24.1 is why: a rule BEATS a matching
  // static asset ("Redirects are always followed, regardless of whether or not an asset
  // matches the incoming request"). If Pages does upload the dot-directory, the rule still
  // wins and the served bytes are the same bytes. One source of truth, either way.
  //
  // The .json extension on the TARGET is load-bearing too: it is what makes Pages type the
  // response application/json without anyone having to guess how it types an extensionless
  // file. Apple requires that type; Google requires it.
  //
  // ⚠ BOTH ARE STATIC RULES — no * and no :placeholder in the SOURCE — so they cost nothing
  // against the 100-rule dynamic cap and cannot trip R24's latch. They sit here, above
  // /u/:handle in the source list, only because the partition below re-orders by construction;
  // position in this array is not position in the emitted file.
  ['/.well-known/apple-app-site-association', '/app-association/apple-app-site-association.json', 200],
  ['/.well-known/assetlinks.json',            '/app-association/assetlinks.json',                 200],
];

// ⛔ PL-12 — THIS READ IS NOT ALLOWED TO DEGRADE, AND IT USED TO.
//
// MEASURED against a fault-injection rig, 27 Aug 2026 — a 500, an empty body and a truncated
// JSON body all produced the same thing:
//
//     [generate-redirects] wrote public/_redirects (0 slugs from CMS, 9 static)
//     exit=0
//
// Nine rules where there had been 335. Every one of the 326 legacy pre-migration story URLs
// that Google still has indexed would start 404'ing, on a green build, silently. That is
// exactly the diminished shop Ikenna's ruling of 27 Aug names — "a broken deploy that announces
// itself is recoverable, a silently thinner catalogue is not."
//
// A non-2xx is an ERROR, not an empty result. Conflating them is what made a 500 look like "no
// stories". fetchJsonWithDeadline draws that line and carries the deadline; buildRead carries
// the retries and the exit. See app/lib/build-read.mjs.
function loadCmsSlugs() {
  return buildRead(
    'cms_stories (REST)',
    'public/_redirects — the 301 for every pre-migration story URL still in Google\'s index',
    async () => {
      const data = await fetchJsonWithDeadline(`${FB_DB}/cms_stories.json`);
      // `null` is what RTDB returns for a node that does not exist. That is EMPTY, not
      // unreadable, and it is a valid answer: a site with no stories has no story redirects.
      if (data === null) return [];
      if (typeof data !== 'object') throw new Error(`cms_stories was ${typeof data}, not an object`);
      return Object.entries(data)
        .filter(([, s]) => s?.published !== false)
        .map(([slug]) => slug);
    },
  );
}

function formatRedirect(from, to, code = 301) {
  // Cloudflare Pages _redirects format: from to status (whitespace-separated).
  return `${from.padEnd(60)} ${to.padEnd(60)} ${code}`;
}

async function main() {
  const here = dirname(fileURLToPath(import.meta.url));
  const outPath = resolve(here, '..', 'public', '_redirects');

  // ⚠ READ FIRST, WRITE AFTER. This script's output is a git-tracked file that it overwrites
  // in place, so a read that fails AFTER the write has begun would leave a gutted _redirects
  // on disk for the next build — or for a deploy — to pick up. buildRead exits the process on
  // failure, before this line, so the file on disk is left exactly as it was. That is the
  // "nothing partial" half of the ruling, and for this script it means nothing partial in
  // public/ as well as in out/.
  const cmsSlugs = await loadCmsSlugs();

  // FTO-1: a reserved address (a site page's, e.g. /fifty-to-one) never gets a story redirect,
  // whatever wrote the record: a redirect would beat the page (app/lib/reservedSlugs.js).
  const slugs = rootRedirectSlugs([...cmsSlugs]).sort();

  // ── ORDERING IS LOAD-BEARING, NOT COSMETIC ────────────────────────────────────────────────
  //
  // R24. Cloudflare counts every rule below the FIRST dynamic rule against the 100-rule
  // DYNAMIC limit, however static that rule is, and hard-stops the file at the 101st. Before
  // this change `/u/:handle` sat ninth in a 335-rule file and cost us the other 227: measured
  // live on 27 Aug 2026, rules 1-108 redirected and 109-335 all 404'd, 114 legacy story URLs
  // among them. See scripts/redirects-limits.mjs for the parser this is written against.
  //
  // So the partition below is the fix, and it is a partition rather than a hand-kept ordering
  // ON PURPOSE: a new dynamic entry can be added anywhere in STATIC_LEGACY_REDIRECTS and it
  // still lands at the end of the emitted file. Ordering by construction, not by care.
  const storyRules = slugs.flatMap((slug) => [
    [`/${slug}`, `/stories/${slug}`],
    [`/${slug}.html`, `/stories/${slug}`],
  ]);
  const all = [...STATIC_LEGACY_REDIRECTS, ...storyRules];
  const staticRules  = all.filter(([from]) => !isDynamic(from));
  const dynamicRules = all.filter(([from]) =>  isDynamic(from));

  const lines = [
    '# Auto-generated by scripts/generate-redirects.mjs at build time.',
    '# Do not edit by hand — changes will be overwritten on next build.',
    '# Static legacy entries are defined in the script; story entries come',
    '# from cms_stories. Re-run via `npm run build`.',
    '#',
    '# ⛔ EVERY STATIC RULE COMES FIRST AND EVERY DYNAMIC RULE COMES LAST. Cloudflare counts',
    '#    everything below the first dynamic rule against the 100-rule dynamic limit and then',
    '#    abandons the file. The generator partitions to guarantee this; do not resort by hand.',
    '',
    `# ── Static rules (${staticRules.length} of ${LIMITS.maxStatic} permitted) ───────────────`,
  ];
  // ⚠ THE THIRD ELEMENT IS OPTIONAL AND MUST STAY CARRIED. Every rule in this file was a 301
  // until APP-DL1 needed two 200 REWRITES, and the emitter destructured two elements — so a
  // three-element entry would have silently emitted a 301 and sent Apple's CDN a redirect it
  // refuses. formatRedirect defaults to 301, so `undefined` from a two-element entry still
  // means 301 and nothing else in the list changes.
  for (const [from, to, code] of staticRules) {
    lines.push(formatRedirect(from, to, code));
  }

  lines.push(
    '',
    `# ── Dynamic rules — MUST STAY LAST (${dynamicRules.length} of ${LIMITS.maxDynamic} permitted) ──`,
  );
  for (const [from, to, code] of dynamicRules) {
    lines.push(formatRedirect(from, to, code));
  }

  lines.push('');
  const body = lines.join('\n');

  // ⛔ GATE BEFORE WRITE. PL-12's ruling, applied to this file: a redirect map that silently
  // loses its tail is the same defect as a catalogue that silently loses its stories, and it
  // must stop the build rather than reach a deploy. Throwing here — before writeFile — is also
  // what keeps the "nothing partial" promise the read above makes: the file already on disk is
  // left exactly as it was.
  const report = assertServable(body);

  await writeFile(outPath, body, 'utf8');
  console.log(`[generate-redirects] wrote ${outPath} (${slugs.length} slugs from CMS, ${STATIC_LEGACY_REDIRECTS.length} static)`);
  console.log(`[generate-redirects] ${report.served}/${report.total} rules servable — ${report.staticCount} static, ${report.dynamicCount} dynamic`);
}

main().catch((e) => {
  // A limits violation has already formatted itself as a banner; anything else is unexpected
  // and gets its stack. Either way the exit is non-zero and the build stops here.
  if (e?.report) console.error(e.message);
  else console.error('[generate-redirects] fatal:', e);
  process.exit(1);
});
