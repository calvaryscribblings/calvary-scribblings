# Round reports (website codespace)

Newest first. Prepend each new report; never replace an old one.

---

## SEC-W1 — the admin checks tightened (8 Dec 2026)

- **What changed:** `functions/api/admin/lookup-user.js`, `reset-attempt.js` and `submissions-by-slug.js` keep the founder-uid path. Their email path now also needs the Auth record to report the email as verified. Nothing else about what they do changed.
- **The sweep:** I searched every Function, Worker and script, and both rules files, for any other privileged check made by email. There were none to fix: no `auth.token.email` in `database.rules.json` or `storage.rules`, and the Workers authorise by shared secret.
- **Tests:** `npm run test:admin-auth:emulator` runs against the Auth emulator, and is in `rules and hygiene` (rules assertions job). For each Function it checks four cases:
  - an unverified account holding an admin address is refused;
  - the same account, verified, gets in;
  - a founder uid gets in;
  - an ordinary account is refused.
  - Proof: on the old code the three "unverified is refused" tests fail, and on the new code all 16 pass.
- **Results:** locally under Node 22, `test:ci` passed 1969/1969 and lint held at the 218 baseline.
- **Live:** `a1a76585`, pushed at 04:17 London; the live `build.json` stamp read `a1a76585a57a` at 04:19. The three endpoints weren't called on the live site.
- **CI on `main`:** all 13 runs on `a1a76585` passed. `rules and hygiene` passed all five jobs (the new step 16/16), and `reader tests` passed all four. The 11 scheduled and clock-dispatched runs all passed too.
- **Owed:** whether the founder uids cover both people behind the email list. The repo can't settle it (see the round's reply), so the email path stays, verified-only, until Ikenna confirms.

---

## FTO-1 — the Fifty to One page (7–8 Dec 2026)

Branch `claude/fifty-to-one`, on `origin/main` (no rebase was needed; main had not moved). Built
from Ikenna's approved mock (`fifty-to-one-mock.html`) and `fifty-to-one-page-assets.zip`, neither
of which is committed. `npm ci` brought Next to the pinned 16.4.6, and every command ran under Node
22.22.3. Not merged to `main`; that waits for Ikenna's look.

### What was built

| piece | where |
|---|---|
| The page | `app/fifty-to-one/page.js`, a server component with its own metadata, modelled on `app/links/page.js`. It imports `Navbar` and `Footer` as `app/about` does. The nine sections run in the mock's order (hero, prize, who, judges, judging, dates, enter, privacy, questions), each with an `id` and a `data-section`. The copy is the mock's: British spelling, curly apostrophes, "and" never "+", and the full stop on the entry-form sentence. "Read the full rules" is left out (ruling 68); "Privacy note" stays. |
| Type | The root layout already loads Cinzel 600/700 and Cormorant Garamond 500/600/700 in roman and italic, so the page adds **only Archivo Black**. It loads on this page alone, subset to the wordmark's letters (`text=FIFTY TO ONE`), and never in the root layout. |
| Images | `scripts/fifty-to-one/make-images.mjs` writes width-named WebP files to `public/fifty-to-one-assets/` (32 files, 468 KB) and their widths to `app/lib/fiftyToOneImages.json`; the srcsets are built from that manifest.<br>• **Judges:** 161, 196, 322 and 348 px. The sources are 348 wide and nothing is upscaled.<br>• **Logos:** 1×, 2× and 3× of the mock's heights (52, plus 120 or 92).<br>Every `<img>` has the lint-ratchet disable comment. Judges and the hero logos have alt text by name; the prize-card logos are decorative (`alt=""`). The folder gets a one-hour `Cache-Control` rule in `_headers`, as the gateway wall has. **A drop-in:** unzip the 522-wide originals, rerun the script and commit; the srcsets grow to 483 and 522 with no code change. |
| The hero button | `heroState({ now, count, control })` in `app/lib/fiftyToOne.js`, with the window `londonWallToUtcMs('2027-01-05T00:00')` to `('2027-01-12T00:00')` (ruling 66). Precedence: the switch, then the count, then the clock. `HeroButton.js` ticks on each minute boundary and whenever the tab returns to view. Its prerendered state is the build's, so hydration matches the HTML. The four states use the wording and styles of the mock's part 2: the outlined lavender pill, the solid purple pill, and the muted pill (no link) for closed and full. |
| Share image (ruling 67) | `public/fifty-to-one-share.png`, 1200×630, made once by `scripts/fifty-to-one/share-image.mjs` (Chromium, from the committed logos). It shows both logos, A DEBUT NOVEL COMPETITION, the wordmark, the submission dates and the laurels on cream. It is wired into `openGraph` and `twitter` (`summary_large_image`), with the hero line as the description. |
| Address guard | `app/lib/reservedSlugs.js` reserves `fifty-to-one`, and both places where a story's slug becomes an address honour it:<br>• **The CMS:** `newStorySlug` refuses the reserved slug for a new story and offers `fifty-to-one-2`; `/admin` says why.<br>• **The redirects:** `scripts/generate-redirects.mjs` never emits `/fifty-to-one → /stories/…`, whatever wrote the record.<br>The list sits in its own module because only the CMS may import the slug rule (`story-w1-live-addresses`). |
| Sitemap | `/fifty-to-one` is added to the static routes. |

### How the site's Navbar and Footer sit on the cream page

- **The Navbar** is the site's fixed, dark, 68 px bar. At the top of a page it is a black-to-transparent gradient, which over cream would read as a smudge. So the page reserves its 68 px with a band of the Navbar's own ink (`#0a0a0a`). At rest it reads as one solid dark bar where the mock has its header band, and once the reader scrolls the Navbar turns solid over the cream. The laurels start just under it, as in the mock.
- **The Footer** is the site's own (`#111`). The mock's arch row runs straight down into it, so the purple arches end on near-black, where the mock's grey band was `#1F1430`. That is the one visible difference from the mock, and it is the site's footer, as briefed.
- **The cookie banner** appears for a first-time visitor here, as on every page.

### Tests

- **`tests/ci/fifty-to-one-hero-state.test.mjs`** (10 tests, in `test:ci`) covers every boundary and the minute either side of it, in London time:
  - 23:59 on 4 Jan is soon, and 00:00 on 5 Jan is open;
  - 23:59:59.999 on 11 Jan is open, and 00:00 on 12 Jan is closed;
  - 49 and 50 entries;
  - the switch opening and closing over the count and the clock;
  - the four labels and links.
- **`tests/ci/fifty-to-one-slug.test.mjs`** (8 tests, in `test:ci`) covers the refusal, the offer, a hand-chosen reserved slug, the redirect filter, and the wiring in the generator and the CMS.
- **`tests/fifty-to-one/page.spec.mjs`** (6 tests × 390 px and 1440 px = 12) runs over the static export. It checks:
  - the sections in order, and the site's nav and footer present;
  - **no horizontal scroll**, and nothing inside `main` wider than the viewport;
  - the five judges in order, their alt text, portraits loaded and srcsets capped;
  - the button's wording by Playwright's clock at each boundary;
  - the button turning at midnight without a reload;
  - the copy rules, the Open Graph and Twitter tags, no rules link, and Archivo Black on this page only.
  - **No request to production:** every request but the harness and Google Fonts is aborted in the browser, and the test fails if any other request completes.
  - It is a new step in `reader-tests` (job `export`, after the gateway doors), with path filters for the page, its clock and its images.
- **A mutation proves the overflow check can fail.** I removed the hero's `overflow-x: clip` and rebuilt: the laurels went past the edge and the test failed at both widths. Restored afterwards.
- **Results, local, Node 22:**
  - `test:ci` 1969/1969;
  - the page suite 12/12;
  - `test:redirects` 23/23;
  - `gate-fonts` 6/6 (the root font link is unchanged);
  - gateway doors 16/16;
  - lint ratchet held at 218, the baseline.
- **CI on `4a691b7e`:** both workflows green.
  - **`reader tests`** passed all four jobs, and the new "Fifty to One page" step ran 12/12.
  - **`rules and hygiene`** passed all five jobs, including the lint ratchet and the audit.
- **How `out/` was made.** Locally it came from `npx next build`, which, like CI's build step, reads public story data while building. The tests themselves made no production requests.

### Preview

The branch was pushed at 22:33 London on 7 Dec, under **ruling 69**: Ikenna's one-off exception to
the 19:30–00:00 rule for this branch push only. It made a preview; `main` was not touched and the
rule still holds for it. It was pushed with `git push -u origin claude/fifty-to-one`, so the branch
now tracks its own remote branch instead of `origin/main`.

Cloudflare built a preview, and its "Cloudflare Pages" check on `4a691b7e` was a success, so the
edge guard passed in Preview.

- **The page:** https://claude-fifty-to-one.calvary-scribblings.pages.dev/fifty-to-one (the branch alias; it follows the branch's latest commit). The commit's own URL is https://831fdbca.calvary-scribblings.pages.dev/fifty-to-one.
- **The share image:** https://claude-fifty-to-one.calvary-scribblings.pages.dev/fifty-to-one-share.png (200, `image/png`, 1200×630).
- **Checked:** the page answers 200 and shows the "soon" button, and the portraits load. Cloudflare sends `x-robots-tag: noindex` on the preview by itself.
- **Link previews:** the page's `og:image` names the live address, which only works after the merge. Until then, check the image at the URL above.

### Go-live (FTO-1 SHIP, 8 Dec 2026)

Ikenna reversed ruling 70: the page went live now, not on Thursday. It was done inside the
00:00–19:30 window.

- **Before the push:** every finished GitHub run on the branch had passed.
- **Ruling 71:** the browser tab and the link card read "Fifty to One — a debut novel competition", and the description is unchanged. The page spec now checks `<title>`, `og:title` and `twitter:title`. Under Node 22, `test:ci` passed 1969/1969, lint held at the 218 baseline, and the page suite passed 12/12. Committed as `d7e1f9ed` and pushed to the branch.
- **`main`** had not moved from `4547b342`, so nothing was merged. It was **fast-forwarded to `d7e1f9ed` at 03:24 London**, a plain push with no force.
- **The live site,** checked with GET and HEAD only:
  - Cloudflare's production build finished at 03:26:37 UTC; the live `build.json` says commit `d7e1f9ed93fb`.
  - https://calvaryscribblings.co.uk/fifty-to-one answers 200, and the button reads "Entries open Tuesday 5 January" (state `soon`, linking to `#enter`). `<title>`, `og:title` and `twitter:title` carry the new title, and `og:image` names the share image.
  - https://calvaryscribblings.co.uk/fifty-to-one-share.png answers 200, `image/png`, 81,803 bytes.
  - `sitemap.xml` lists the page.
  - The home page, `/public-library`, `/stories/alive`, `/reader/alive` and `/bookstore` answered 200 before and after the push.
  - `/creative`, `/offline.html`, `/alive` and `/voices/arthor-eze` 301 to the same places as before.
  - Nothing that worked before broke, so there was no revert.
- **GitHub runs on `main` at `d7e1f9ed`, all watched to the end, none re-run, cancelled or dispatched:** 17 runs, all success.
  - `reader tests` passed all four jobs, including the Fifty to One page step.
  - `rules and hygiene` passed all five jobs.
  - The clock's scheduled and dispatched runs also passed: edition ×5, account scrub ×2, index reconcile ×2, push announce ×2, proofs mail ×2, covers apply and covers schedule.

### What threatens Thursday

1. **The release window.** The merge to `main` has to land before 19:30 London. For a Thursday announcement, that means Wednesday, or Thursday morning at the latest, after Ikenna's look.
2. **The portraits are 348 wide.** On 2× and 3× screens the desktop cards (196 px, which wants 392 or 588) and 3× phones (wants 483) are drawn from the 348 file, so they are slightly soft on high-density screens. The 522 originals fix it with one rerun of the image script.
3. **The share image's URL is absolute, to the live site.** Until the merge, a link preview of the preview URL points at a file production doesn't have yet. To check the image itself, use the preview's own copy (below).
4. **The production build still needs `EDGE_LEDGER_KEY`, the live ledger and Firebase** reads, as every build does. Merge early in the day.

---

## FTO-0 — groundwork for the Fifty to One page (7 Dec 2026)

Branch `claude/fifty-to-one`, cut from `origin/main`. Nothing visible was built, and the mock is
still with Ikenna. All commands ran under Node 22.22.3. No production reads or writes, and no
settings were changed.

### 1 · How a new public page is built here

| topic | finding |
|---|---|
| route | `app/fifty-to-one/page.js`, a server component with `export const metadata` (title, description, canonical, openGraph, twitter). The templates are `app/links/page.js` and `app/ai-policy/page.js`, which use a scoped `<style>`, plain `<a>` and no comments inside the style literal. |
| layout | The root layout (`app/layout.js`) adds no header or footer, only `<Providers>`: auth, the cookie banner, the service worker and the edition pill. The site chrome is opt-in: a page imports `Navbar` and `Footer` itself (`app/about`), or leaves both out (`app/links`, "no chrome, by omission"). The mock's own header and footer decide which. |
| fonts | Google Fonts CSS. Cinzel and Cormorant load from `app/layout.js`, and about 25 pages add their own `@import` inside a `<style>`. `next/font` and self-hosted fonts aren't used. Oswald, Montserrat and Archivo Black aren't used anywhere. **Load them on the page, not in the root layout:** `tests/bookstore/gate-fonts.test.mjs` parses the layout's font link, and a layout link would weigh on every page. |
| CSP | **None.** `public/_headers` sets no Content-Security-Policy, and no other file does. Google Fonts, `next/font` and self-hosted woff2 all pass. |
| budgets | No site-wide page-weight, font or Lighthouse budget. The existing ones (bookstore covers, the gateway wall) don't include a new route. |
| images | Plain files under `public/`. `images.unoptimized: true`, no `next/image`, and a raw `<img>` with `eslint-disable-next-line @next/next/no-img-element` (122 uses). srcsets are hand-built from width-named WebP files (`CoverImage.js`: `w360`/`w720`); no `@2x` naming exists. Root images get Pages' default `max-age=0, must-revalidate`, and only `/gateway-wall/*` has its own rule. sharp 0.35.5 is installed through `next` (not in `package.json`), so derivatives are generated once and committed. |
| export + edge guard | The guard covers only `stories`, `reader`, `bookstore`, `series` and `voices` (`app/lib/edgeGuard.mjs:47`), so `/fifty-to-one` needs no registration. Without `EDGE_LEDGER_KEY`, the guard throws before any read and the build exits 1 after `next build`, so nothing deploys (`docs/EDGE-GUARD.md`). `_redirects` needs no entry. `app/sitemap.js` has a hand-kept list; adding the page there is optional. |
| CI | `rules-and-hygiene` runs on `app/**`. A new page must pass three checks there:<br>• the **lint ratchet** (`scripts/lint-baseline.json`, total 218): one warning more fails it, so every `<img>` needs its disable comment;<br>• `w18-fields`: no `maximum-scale` or `user-scalable`;<br>• `deploy-hook-secrecy`: no `process.env` reads of hook names.<br>`reader-tests` doesn't run for `app/fifty-to-one/**` alone. No site-wide emoji, contrast or a11y test exists, so the house rules (rule 13, no emoji, SVG only) are kept by hand. |

### 2 · Preview (config and CI only, nothing pushed)

- The repo has no `wrangler.toml`; the Pages project is set up in the dashboard, so these findings come from docs and code. `docs/live-money-go-live.md` (the `[CF-Pages-Skip]` note) shows that branch pushes have produced preview builds. The vendored asset server treats deep `*.pages.dev` hosts as previews. So a pushed `claude/fifty-to-one` should get a `*.calvary-scribblings.pages.dev` URL, **unless previews have been turned off in the dashboard, which can't be seen from here.**
- **Edge guard:** CLAUDE.md, `scripts/generate-edge-guard.mjs:14-18` and `docs/EDGE-GUARD.md` all say `EDGE_LEDGER_KEY` is set for Production **and Preview**. With it, a preview build reads the live ledger and passes; a different preview value only logs `other-key`. Without it, the preview build fails at its last step. Code never checks `CF_PAGES_BRANCH`; previews differ only in secrets (no money or push secrets). That doesn't matter for a static page.
- Previews get no noindex from the repo. If one gets shared, it's indexable unless Cloudflare adds a header itself.
- The first real test is the first push of the branch. That push isn't a deploy to the site, so it's allowed outside 19:30–00:00 London.

### 3 · Images

**Skipped.** `fifty-to-one-page-assets.zip` was not in `/workspaces/calvary-scribblings`; I
watched for it for 25 minutes, until 15:23 London. No images were made or committed.

When it arrives, here is the plan:
- **Tool.** sharp 0.35.5, run once from a script outside the repo, with the outputs committed.
- **Where.** A neutral folder, `public/fifty-to-one-assets/`.
- **Naming.** Width-named files, matching the house `w360`/`w720` convention:
  - judges at 161, 196, 322, 392, 483 and 588 px wide, which is 1×, 2× and 3× of both card sizes;
  - logos at 120, 240 and 360 px tall.
- **Formats.**
  - **Judges:** WebP with alpha, since the portraits are cut out.
  - **Logos:** WebP; SVG if the zip carries one, per the SVG-only house rule.
- **Gaps.** The 3× desktop judge (588 px) is upscaled past the 522 px source. Cap it at the source width and say so.
- **Cache.** Add a `/fifty-to-one-assets/*` rule in `_headers`, matching the gateway wall's.

### 4 · The clock (proposal only)

There is one module, `app/lib/fiftyToOne.js`, and one pure function that both rounds use:

```
OPENS_MS  = londonWallToUtcMs('2027-01-05T00:00')   // app/lib/londonTime.js; 00:00:00Z (GMT)
CLOSES_MS = londonWallToUtcMs('2027-01-11T23:59')   // 23:59:00Z — see the question below
CAP = 50

heroState({ now, count = null, control = 'auto' })
  control === 'closed'      → 'closed'
  now <  OPENS_MS           → 'soon'      "Entries open Tuesday 5 January"
  now >= CLOSES_MS          → 'closed'
  count !== null && count >= CAP → 'full'
  otherwise                 → 'open'
```

- **FTO-1 works alone.** A `'use client'` button uses `heroState({ now })`, with no count and no control. It ticks every 60 s, as `Gateway.js:285` does with `doorsOpen()`. It doesn't use `useContestPhase`, whose `subscribe` is a no-op and so wouldn't flip on its own. The prerendered HTML is `'soon'`, which is true on every build before 5 Jan, so there is no hydration flash. The button changes with no deploy at that moment, so a 00:00 open doesn't depend on the release window.
- **FTO-2 plugs in without a rewrite.** `GET /api/fifty-to-one/status` returns `{ count, control }`, and the button passes them in. The entry Function calls **the same** `heroState` with its own `now` and the server-read count and control, and refuses anything but `'open'`. The browser never decides. The control node follows the `proofs_access` precedent: founder-read, `.write: false`, written only by a Function behind `/admin/fifty-to-one`, with values `auto` / `closed` (and `open`, only if Ikenna wants to be able to open early or extend).
- **Questions for Ikenna:**
  1. Does "23:59 on 11 January" mean entries are accepted until 23:59:00 or until 23:59:59? The two choices are `CLOSES_MS` as written, or `2027-01-12T00:00`.
  2. Does the switch only close early, or can it also reopen or extend?
  3. Does the mock's fourth button state mean "full" or "closed"? Or are there separate "closed" and "full" states, plus a "loading" state?

### 5 · FTO-2 plan (no code)

**Manuscripts.** These follow the dm-image upload and the EPUB download.

- **Storage path.** Manuscripts go in `fifty_to_one_manuscripts/{entryNo}/manuscript.{pdf,docx}`, with storage rules `read: if false` and `write: if false`.
  - Storage rules can't read RTDB, so they can't check the window or the cap. That's why the Function is the only writer.
  - Don't reuse `film_submissions`.
  - The prefix must not match `storage/lifecycle.json` (`dm_images/`).
- **Upload.** A Function, on the `functions/api/square/dm-image.js` pattern:
  - **Order of checks:** ID token, then `heroState`, then the declared `Content-Length` (refused before reading), then a size re-check, then a magic-byte sniff (`%PDF`, or a docx zip). The size cap and the accepted formats are still to be set.
  - **Write:** a GCS JSON multipart upload with the service-account token and `ifGenerationMatch=0`.
  - **Download token:** no `firebaseStorageDownloadTokens`, so the object never gets a public URL.
- **Download.** `/api/fifty-to-one/manuscript` is founder-only. It reads the object's generation and refuses unless that matches the `generation` and `md5Hash` recorded on the entry. Then it signs a 300 s V4 GET URL (`signGetUrl`, `functions/api/bookstore/_lib.js:287`), the same way `bookstore/stream.js` and `series/stream.js` do.

**The cap and numbering.** No sequential-number generator exists, so this is new code built from existing pieces.

- **Counter.** `fifty_to_one/counter` is set to `.read: false`, `.write: false`, with Functions writing over REST.
- **Reserving a number.** The Function reads the counter with `X-Firebase-ETag`. If it's at 50 or more, the answer is `'full'`. Otherwise it PUTs `n+1` with `if-match`. A 412 means another entry won, so it re-reads and retries, bounded by the 45-subrequest `Budget`. Helpers: `restIo` in `functions/api/account/shop-orders.js:35-57`, and `claimOnce` in `functions/api/_ledger.js`.
  - Not `.sv increment`: it can't refuse at 50, and it has no rollback.
- **Entry record.** The entry is written create-only (`if-match: null_etag`) at `fifty_to_one/entries/F2O-001`. The number is `F2O-` plus three digits.
  - It needs a new `entryNo` kind in `app/lib/ids.js`, outside the newsletter mirror, as `orderNo` is.
  - If there's one entry per reader, add a create-only `fifty_to_one/by_uid/{uid}` claim first.
- **Decision for Ikenna: what happens to a number when the upload fails after the reservation?** The two choices:
  - **Burn it**, as SERIES-N1 does. That's simple, but the list then has a gap and a place is lost.
  - **Upload to a staging object first, then reserve the number, then copy the object across.** The cap counts only complete entries; it costs one more subrequest.
- **Account deletion.** Whether a deleted reader's entry stays (as a competition record) or goes is a ruling to make before FTO-2. Either way, `functions/api/account/_deletion.js` `OWNED_NODES` and its tests have to say so.

**Emails.** Transactional mail goes through Resend, from Functions (`RESEND_API_KEY` and `FROM_EMAIL`; names only).

- **The model** is `sendMail` in `functions/api/proofs/_mail.js:131`, with `composeWriterMail` and `mailHtml` from `app/lib/proofMail.js`, `reply_to admin@`.
  - The recipient comes from the Auth record (`lookupAccounts`), never from the request body.
  - Each send is claimed before it goes out ("a lost email beats a double one", ruling 302).
  - It costs one subrequest and doesn't retry.
- **What can't be reused:**
  - `raiseAlert` (`_alerts.js`) is for editors only and refuses any message containing an email address.
  - There is no purchase receipt anywhere to copy.
- **Templates.** The confirmation needs its own composer, plus a CI test on the `tests/proofs/mail.test.mjs` pattern, which already enforces the no-emoji rule.

### What puts Thursday at risk

1. **Approval of the mock.** Nothing visible can be built until Ikenna approves it, and Thursday is three days away.
2. **The release window.** The page has to be on `main` before 19:30 London. If Thursday is announcement day, the push should be Wednesday or Thursday morning, because a push between 19:30 and 00:00 is not allowed.
3. **The build depends on outside services.** Every production build needs `EDGE_LEDGER_KEY`, the live ledger and Firebase reads (redirects, the sitemap, the gateway wall). If one fails, nothing deploys. It's the same for every round, so the push should come early in the day.
4. **A slug collision.** `scripts/generate-redirects.mjs` writes `/<slug> → /stories/<slug>` for every published story, and a redirect beats the static page. A story saved with the slug `fifty-to-one` would take over the URL. Nothing checks for this; FTO-1 should add a guard, either in the generator or as a test against a fixture.
5. **Previews are unconfirmed.** If dashboard previews are off, Ikenna's first look is the live site. The fallback is screenshots from a local build.
6. **Local `node_modules` is stale.** It has next 16.4.3, but `package.json` pins 16.4.6. FTO-1 starts with `npm ci` before it trusts a lint count or a build.
7. **An unfurl image.** An announcement link needs an `openGraph.images` entry. A static file under `public/` is enough, and it isn't in the asset list yet.

---

## DESK-W1 — the desktop app's first session on the website codespace (7 Dec 2026)

Read-only apart from freeing disk and this file. Run from the Claude desktop app (Code tab) over
SSH, in `/workspaces/calvary-scribblings`.

### 0 · On the codespace?

| check | result |
|---|---|
| `/workspaces/.codespaces` exists | yes |
| `/workspaces/calvary-scribblings` exists | yes |

### 1 · Where the session is

| | |
|---|---|
| pwd | `/workspaces/calvary-scribblings` |
| branch | `claude/quiz-2` (tracks `origin/main`; 3 ahead, 10 behind — the 3 are earlier cuts of ACCOUNT-1 / SERIES-N1 commits that landed on `main` under other hashes) |
| `git status --short` | 14 untracked scratch files only (`_v2.mjs`, `_vshot.mjs`, `_w27inv.mjs`, `_w32raf.mjs`, `_w34*.mjs`, `_w35s0.mjs`, `live-check2.mjs`, `cards/`, `scripts/cards/`, three `scripts/bench-*`/`trace-*` files); nothing modified |
| worktrees at start | 12: the main checkout + `bar-1-2`, `bell-canvas`, `ci-1`, `ci-1-1`, `deps-1`, `p4-b3`, `p4-queue`, `p4-s0`, `qz21-live`, `qz21-wt`, `unrel-1` |

### 2 · FENCE-W1

| | |
|---|---|
| shipped | **Nothing found.** No commit, branch (local or `origin`), doc, memory note or session transcript in this codespace mentions FENCE-W1. `origin/main` is at `322a725f` (UNREL-1, 4 Dec). |
| left | Unknown — it did not run here. If it ran, it ran in another codespace or session. |
| uncommitted / unpushed | None attributable to it. No round is mid-flight (no agent, build or emulator process running). |

### 3 · Tools

| tool | path | version |
|---|---|---|
| node (default) | `/home/codespace/nvm/current/bin/node` | v24.15.0 |
| node 22 (suites) | nvm: `/usr/local/share/nvm/versions/node/v22.22.3` | v22.22.3 — installed, **not the default**; `nvm use 22` before the suites |
| npm | `/home/codespace/nvm/current/bin/npm` | 11.12.1 |
| git | `/usr/local/bin/git` | 2.54.0 |
| gh | `/usr/bin/gh` | 2.92.0, signed in as calvaryscribblings (`repo` scope) |
| deploy: site | push to `main` → Cloudflare Pages Git build | — |
| deploy: rules | `npm run rules:deploy[:db\|:storage]` → repo-local `firebase-tools` | 15.25.1 |
| deploy: Workers | `scripts/workers/upload-*.mjs` (API, never wrangler; wrangler not installed) | — |
| Claude Code | `~/.claude/remote/ccd-cli/2.1.335-4bf1cf401f44` (running); `claude` on PATH | 2.1.336 |

### 4 · Secrets (names only, no values read)

All names in `/workspaces/.codespaces/shared/.env-secrets` are **set** in this shell:
`CLOUDENV_ENVIRONMENT_ID`, `CODESPACE_NAME` (listed twice), `GITHUB_SERVER_URL`, `GITHUB_API_URL`,
`GITHUB_GRAPHQL_URL`, `GITHUB_REPOSITORY`, `INTERNAL_VSCS_TARGET_URL`,
`GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN`, `GITHUB_CODESPACE_TOKEN`, `GITHUB_TOKEN`, `GITHUB_USER`,
`FEATURE_SPARK_POST_COMMIT_CREATE_ITERATION`, `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`,
`CMS_DEPLOY_HOOK_URL`, `EXPO_ACCESS_TOKEN`, `FIREBASE_SA_KEY`, `PAYSTACK_TEST_SECRET_KEY`,
`STRIPE_TEST_SECRET_KEY`, `PAYSTACK_LIVE_SECRET_KEY`, `STRIPE_LIVE_SECRET_KEY`, `CODESPACES`.

Not a Codespaces secret (unchanged from the browser session): `EDGE_LEDGER_KEY` is a Pages secret,
so a full local `npm run build` stops at the edge guard, as it always has here.

### 5 · Hooks

| file | hooks |
|---|---|
| `~/.claude/settings.json` | none |
| `.claude/settings.json` | absent |
| `.claude/settings.local.json` | none |
| run in this session | none |

### 6 · Disk

Free on `/workspaces`: **3.43 GiB before → 5.23 GiB after** (+1.79 GiB).

| folder | fate | why |
|---|---|---|
| `bell-canvas`, `ci-1`, `ci-1-1`, `deps-1`, `p4-b3`, `p4-queue`, `p4-s0`, `unrel-1` | **removed** (`git worktree remove`) | clean, nothing unpushed, HEAD in `origin/main`, no open files or process cwd; branches kept |
| `bar-1-2` (2.1 GB) | kept | dirty: `public/_redirects` modified |
| `qz21-live` | kept | dirty: `database.rules.json` modified |
| `qz21-wt` | kept | dirty: 18 modified, 8 untracked |
| main checkout | kept | the session's own folder |
| `calvary-private` (`/workspaces`, `~`) | kept | by rule |
| `claude/cards-r1` checkout | not present as a worktree here | — |
| `.claude/worktrees/` | empty | — |
| npm cache (`~/.npm/_cacache`, 900 MB) | **cleared** | `npm cache clean --force` |
| Copilot CLI `~/.cache/copilot/pkg/linux-x64` | kept `1.0.48` | the only version present |

### Verdict

**Yes** — the Fifty to One round can run here exactly as from the browser session: same folder,
same secrets (all set), same tools, `gh` signed in, no hooks. Two things to do at its start, as
before: branch from `origin/main` (the checkout sits on a stale `claude/quiz-2`), and run the
suites under `nvm use 22`. FENCE-W1 left no trace in this codespace.
