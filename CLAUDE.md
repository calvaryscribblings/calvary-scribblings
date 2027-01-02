# Calvary Scribblings — Working Directory Rules

**The Next.js app lives at the repo root.** `package.json`, `next.config.mjs`, `app/`, `public/`, `scripts/`, and `emails/` all sit at the top level. There is no longer a nested `calvary-scribblings-next/` source directory.

## 🚨 RELEASE WINDOW — nothing goes live between 19:30 and 00:00 London

**Standing rule (Ikenna).** It was never written down here, which is how FREE-TITLES (`df9a4b81`)
went out at 23:11.

- **No push to `main` and no deploy** — the site, Pages Functions, or Firebase rules — between
  **19:30 and 00:00 London time**. Commit freely at any hour; push after 00:00 or before 19:30.
- **App OTA updates** publish only before 19:30 or after 00:00 London.
- It applies to **every session**, whichever chat sent the round. Check `TZ=Europe/London date`
  before you push.

## 🚨 FREEZE — the Fifty to One entry body, until 23:59 on Mon 11 Jan 2027

**Standing rule (FTO-3.5, 10 Dec 2026).** Until **23:59 London time on Monday 11 January 2027** (the
entry window's close), **nothing changes the entry body's format, or what the entry Function
(`functions/api/fifty-to-one/enter.js`) accepts**: `ENTRY_BODY_TYPE`, `encodeEntryBody` /
`decodeEntryBody` and `ENTRY_HEAD_MAX` in `app/lib/fiftyToOneEntry.js`, the fields, sizes and file
types the Function takes, and the way it reads the body.

- **Why:** a writer's open page keeps the code it loaded. Change what the Function accepts and every
  page already open in a writer's browser sends an entry the Function refuses, at the moment they
  press Send. FTO-3.4 changed the format once, before entries opened; that cost is acceptable only
  while nobody is entering.
- **Any fix that needs such a change stops and asks Ikenna first**, whatever its severity. Changes
  that leave the body and its acceptance exactly as they are (the check's internals, the emails, the
  admin) are not frozen.

## Critical paths

- App code: `app/`
- Components: `app/components/`
- Admin pages: `app/admin/`
- API routes (Next.js Route Handlers): `app/api/<endpoint>/route.js`
- Email templates: `emails/`
- Build scripts: `scripts/`
- Static assets: `public/` (includes `_headers` and `_redirects` for Cloudflare Pages)

## Build context

Cloudflare Pages runs `npm install && npm run build` from the repo root. The `build` script is `node scripts/generate-redirects.mjs && next build`. `next.config.mjs` sets `output: 'export'`, so the build produces a static export in `out/`.

## Rules for editing

1. Before creating or editing any `.js` / `.jsx` / `.ts` / `.tsx` file, verify the path starts at the repo root (e.g. `app/admin/<feature>/page.js`). Do **not** create or edit anything inside a nested `calvary-scribblings-next/` directory.
2. For new server-side endpoints, use Cloudflare Pages Functions: `functions/api/<endpoint>.js`, exporting `onRequestPost` / `onRequestGet`. That is where every live endpoint actually runs — `next.config.mjs` sets `output: 'export'`, so Next.js Route Handlers are not built into the deployed output. Two stale handlers remain at `app/api/points-reset/` and `app/api/square-cleanup/`; do not copy that pattern.
3. Never use `cd` and rely on the working directory persisting between Bash calls — each call starts fresh. Use absolute paths or `cd … && …` chains within one call.

## History note

The repo was previously laid out with the Next.js app under `calvary-scribblings-next/`. Commit `e2d6f59` "Newsletter block composer" (force push) restructured everything to the root.

**The `functions/` tree was not deleted.** An earlier version of this file claimed it was, and that the endpoints under `functions/api/*` had no handler on the deployed branch. Both claims were wrong. The tree is present, git-tracked, and actively maintained — `functions/api/` currently holds `generate-quiz.js`, `quiz.js` (which replaced `evaluate-quiz.js` and `record-attempt.js`, retired 29 Nov 2026), `hit.js`, `og-image.js`, `admin/*`, `newsletter/*`, and `open-pages/moderate.js`.

## Vestigial directories you may see locally

A repo checkout that pre-dates the restructure can leave `calvary-scribblings-next/` and `calvary-app/` directories on disk, containing stale `node_modules/` and `out/`. Do not edit files inside them — `rm -rf calvary-scribblings-next calvary-app` is safe.

**Correction — `calvary-scribblings-next/` was not fully untracked.** An earlier version of this file said the directory was untracked in its entirety. That was wrong. Eight bookstore files were git-tracked in `HEAD`, added by `db4f05d` ("recover A0-A2.4 build from codespace branch") and left behind by the `e2d6f59` restructure:

```
calvary-scribblings-next/app/admin/bookstore/page.js
calvary-scribblings-next/app/admin/publishers/page.js
calvary-scribblings-next/app/bookstore/layout.js
calvary-scribblings-next/app/bookstore/not-found.js
calvary-scribblings-next/app/bookstore/page.js
calvary-scribblings-next/app/lib/bookstore/admin-writes.js
calvary-scribblings-next/app/lib/bookstore/loader.js
calvary-scribblings-next/app/lib/bookstore/schema.js
```

They were frozen A2.4-era snapshots, and five of the eight had diverged from their root counterparts by 100+ lines. They were never built (Next builds from the root), so an edit landing in one was silently lost — a real trap for greps and fuzzy file-opens. **R5.0 removed all eight from git.** Whatever remains in that directory on disk is untracked build residue.

Never edit anything under `calvary-scribblings-next/`, and never re-add it to git. The bookstore surface lives at `app/bookstore/`, `app/admin/bookstore/`, `app/admin/publishers/`, and `app/lib/bookstore/` — root paths only.

## 🚨 THERE IS NO APP SOURCE IN THIS REPO. A BRIEF MUST NOT ASK FOR IT.

`calvary-app/` on disk holds **`node_modules/` and nothing else**. The React Native app
lives in a separate repository that this container cannot see — not on disk, not in git
history, not in any branch here.

**This has now been established three times**, each time after a round went hunting for it:

| | round | what the brief asked for | what was actually there |
|---|---|---|---|
| 1 | R16 | "the app's fore-edge constants" | nothing — the parity record was built from the ruling in the prompt plus the web's own measurements |
| 2 | R17.4 | "match the app exactly, its constants were never pasted in" | nothing — and the app's `lib/bookDepth.ts` had transcribed the fore-edge **from this repo** at `da3b53d` |
| 3 | R34 | "read the app's implementation rather than inventing a third phase" | nothing — both fixes were implemented natively from the rulings as stated in the brief |

**So a round that says "read the app's implementation", "match the app's numbers", or "the
app's value is already in this repo — find it" cannot be satisfied from this container.**
The instruction costs a search every time and has never once returned a number.

**What to write instead.** State the ruling and, where a number matters, state the number
*and the ground it was measured on* — then say to re-measure at the web's own widths. R34's
brief did exactly this for the strip ("the fixed furniture costs 140pt of 200 … mirror the
app's own measurement at the web's widths rather than copying its numbers") and it worked:
the ruling ported cleanly and the web's own furniture came out at 164.4px of 294.4px.

**And check which side transcribed which before treating the app as the reference.** Twice
now the answer has been that the app copied the web. R34 is the third instance of the
related trap: the brief's "#6b2fad measures 2.52:1" was the app's number, and the web's
score was `#a78bfa` at 6.88:1 — passing. The change shipped for consistency, not legibility.

The direction of travel is **app → web for look, web → app for systems**, and the hand-off
notes in each round's report are the only interface between the two repos.

## 🚨 A BULK WRITE GOES THROUGH THE GUARD

**A bulk write goes through the guard: a dry run first, then a fresh, verified backup, then the
write. No exceptions, founders included.** (SAFETY-1, 31 Oct 2026.)

The guard is `scripts/safety/guard.mjs`. Every script that writes to production uses it:
`openGuard('<name>')`, then `guard.update({ path: value })`, `guard.transact`, `guard.storage`,
or `guard.adminDb(getDatabase())` / `guard.adminBucket(bucket)` around a firebase-admin handle.
Nothing is written without `--apply`. With it, the exact paths and objects about to change are
copied to `gs://calvary-scribblings-default-rtdb-backups/guard/<name>/<stamp>/` and read back.
The write happens only if the MD5 and SHA-256 match. Writes to the root or to a path with a blank
id are refused. It prints counts only. To undo a write:
`node scripts/safety/restore.mjs gs://…/batch-N.json`, which is dry by default and guarded itself.

- **Why:** PROOFS-R1 found `scripts/backfill-story-bodies.mjs` PUTting the whole of `story_bodies`
  from `cms_stories`. Once ruling 255 made `story_bodies` the only copy of every unreleased
  story, one run would have deleted them all. Review caught it; the process would not have.
- **CI enforces it.** `tests/ci/safety-guard.test.mjs` (`scripts/safety/check.mjs`) fails if any
  file under `scripts/` writes to the database or Storage another way. A script that only reads
  wraps its handle in `readOnlyDb()` / `readOnlyBucket()`, which throw on any write. The few
  exemptions (the guard itself, emulator-only drills, a heartbeat, one per-title tool, the bucket
  lifecycle) are named in `EXEMPT` in `check.mjs`, with a reason each.
- **A one-off that has done its job is retired, not kept.** Remove it and add a line to
  `scripts/RETIRED-SCRIPTS.md`. Git keeps the code.
- **A scratch script is a script.** A `node -e` that writes production data goes through
  `openGuard` too. The rule has no "just this once".
- The guard's backups expire after 30 days with the daily database backups. That is deliberate:
  the account scrub writes through it, and a deleted reader's data must not outlive the
  backups the deletion copy already allows for.

## 🚨 PROBES THAT WRITE TO LIVE DATA

A rules round proves itself against production with a real token. That is right, and it is
how R33.1, R35 and R36 were verified. **But on 4 Sep 2026 an R36 probe destroyed a live
record**: it wrote `R36 PROBE` into the body of Ikenna's published "welcome to 'open pages'"
letter. The text was recovered from the automated backup an hour later — but only after the
round had already reported it permanently lost and restored the wrong version from a stale
mirror.

Four rules, each of which would have prevented it on its own:

1. **READ THE VALUE FIRST, and restore the moment a write you expected to fail succeeds.**
   The probe asserted a refusal instead of checking for one. `const before = await get(...)`
   costs nothing; `if (!denied) await set(ref, before)` is the whole fix.
2. **NEVER TARGET A FOUNDER-AUTHORED RECORD.** The two founder uids hold node-level `.write`
   on most nodes, so where the author is a founder, *author* and *admin* are the same account
   and **a refusal cannot be assumed**. The R36 probe picked `Object.entries(posts)[0]`, which
   happened to be founder-authored. Filter founders out, or assert the grant you actually
   mean.
3. **PREFER A RECORD THE PROBE CREATED ITSELF.** Write to a scratch id you seeded and will
   delete. Use a human's record only when the test is specifically about a real one, and then
   only under rule 1.
4. **VERIFY INTEGRITY AFTERWARDS AND SAY SO.** Re-read every record touched and compare it to
   the pre-probe read. R36's probe did print `live body unchanged (false)` — the check worked;
   the round nearly shipped past it.

5. **A SIGNED-IN LIVE BROWSER TEST RUNS AS THE TEST READER, BEHIND `tests/live/firewall.mjs`.**
   (W17, 26 Sep 2026.) Never as a founder: a founder session is an admin session. The W9–W16
   harnesses guarded only the database WebSocket, but the SDK falls back to long-polling (plain
   HTTP to `/.lp`) after a single socket failure and re-sends every write still waiting for an
   ack. `tests/live/firewall-proof.mjs` showed a write landing that way under the old guard. The
   firewall aborts all long-polling, every non-GET not on its six-entry read-only allow-list, and
   `/api/hit`, and stops write frames on the socket. The test reader comes from
   `tests/live/test-reader.mjs` (custom token, no password, uid only at `ops/live_test_reader`,
   never printed). `tests/ci/w17-live-safety.test.mjs` fails if a harness signs in any other way.

6. **NO ATTACK-SHAPED REQUESTS TO PRODUCTION, NOT EVEN TO CHECK THEY'RE REFUSED.** (LIVE-PATHS-1/2,
   Nov 2026.) A fix for a hole is proven on the emulator, red on the old code and green on the new,
   and its going live is proven by what was deployed: the commit, a Worker's exact read-back, the
   rules diff. It is never proven by firing the attack at the live site. **If the fix isn't live yet,
   the check is the attack**: a deploy that hasn't finished, a rules release still propagating, a
   Worker upload that didn't take, and the "proof" deletes every draft or rewrites someone's piece.
   That covers a traversal (`/draft/.`, an id of `../subscribers`), a forged or blank id, a write
   under someone else's uid, and an injected workflow input. Rules 1–4 cover *legitimate* probes of
   a grant; this one has no safe version.

And before concluding anything is unrecoverable: **check
`calvary-scribblings-default-rtdb-backups`.** Daily archives, 30-day retention. See
`scripts/backup/RESTORE.md`.

## 🚨 CREDENTIAL VALUES ARE NEVER PRINTED.

**SECURITY-R1 (20 Oct 2026).** The Firebase admin private key went into a Claude session **three
times** (25 Sep, 17 Oct, 20 Oct), each time from the same scratch line:
`JSON.parse(process.env.FIREBASE_SA_KEY)`. The value was **base64**, not JSON, so the parse threw, and
Node then prints **the whole input** as the error's source line (`<anonymous_script>:1`). The truncated
message beneath it ("… is not valid JSON") hides that the entire key just went to the terminal.
Now that the secret can hold the key file itself (R1.2), that line usually parses, but a truncated or
mangled paste would leak the same way. The rules below still hold.

1. **Never print, log, echo or commit a credential's value, or any part of one.** That covers keys,
   tokens, webhook secrets and deploy-hook URLs. No `cat`, `env`, `printenv`, `echo $SECRET`, and no
   "first N characters" either. For a service account, the printable fields are `project_id`,
   `client_email` and `private_key_id`, and nothing else.
2. **`FIREBASE_SA_KEY` is the whole key file pasted as it is, or base64 of it** (SECURITY-R1.2: either
   form; a value starting with `{` is the file). Don't assume which it holds: read it with
   `readSaKeySecret`. The Actions secret `FIREBASE_SERVICE_ACCOUNT` is raw JSON. Cloudflare's
   `FIREBASE_PRIVATE_KEY` is the bare PEM.
3. **Parse credentials only through `scripts/security/service-account.mjs`**
   (`readSaKeySecret`, `parseServiceAccount`, `readServiceAccountFile`). Its errors name the
   source and withhold the value. In a scratch script too: a bare `JSON.parse` on a secret is the leak.
4. **To compare keys, compare `private_key_id`.** To prove a consumer works, run
   `node scripts/security/verify-admin-key.mjs`.
5. **Cloudflare's API returns `plain_text` variable values.** List names and types; never dump a
   binding.

The rotation checklist and the consumer map are in `security/KEY-ROTATION.md`.

## Verification

Before committing any new file, run `git status` and confirm the path is at the repo root (`app/…`, `emails/…`, `scripts/…`, `public/…`). If you see a path starting with `calvary-scribblings-next/` or `calvary-app/`, stop — that is a vestigial location, and nothing under it may be staged or committed.

## 🚨 A STORY THAT ISN'T LIVE HAS NO PAGE

**UNRELEASED-1 (31 Oct 2026). A story that isn't live has no page, no text and no metadata
anywhere public, and is readable the moment it goes live.**

- "Live" is one test, `isReadableStory` in `app/lib/storyAccess.js`, the one `/api/story` answers
  404 on. `hasStaticPage` *is* that test. A scheduled, held, hidden or draft story gets no
  `/stories/<slug>`, no `/reader/<slug>`, no link and no `<title>` in the export.
- Why it matters: until this round, a story with a future `publishAt` got a page, and the free-week
  policy read that future date as "free this week", so the build inlined the **whole body**.
  PROOFS-R0 found 12 of 36 scheduled stories answering 200 with their text.
- Its page arrives with the deploy that follows its go-live, and every path to live fires that
  deploy (the Worker, the covers reconciler, the CMS). For the minutes in between (1.4 to 5 min,
  measured 17–30 Oct), `app/components/NotFoundOrLiveStory.js` serves it from the 404: on a
  `/stories/<slug>` address it asks `/api/story`. A 200 draws the story with the story page's own
  component. Anything else is the ordinary 404, and the record is never read.
- **Never build a page "in advance" again**, for scheduling or for anything else. If a go-live
  stops being followed by a deploy, the 404 path keeps serving the story. That is the fallback,
  and it is the right place for one.
- ⚠ **Not closed: the database.** `cms_stories` is `.read: true` at its root and, during phase
  T1, still carries `content`. On 31 Oct all 38 scheduled or held records had their full body
  there, readable by anyone over REST. Closing that is a rules change with app consumers (T3). It
  is not a build change.

Guards: `tests/build/unreleased-pages.test.mjs` (a real build from invented records in the
emulator since UNREL-1; it never reads production) and `tests/unreleased/live-fallback.test.mjs` (two emulator builds, the real
`/api/story`).

## 🚨 NO TEST MAY PIN TO LIVE DATA THAT EDITORS CHANGE

**UNRELEASED-1 (31 Oct 2026).** `tests/covers/descriptor-fit.test.mjs` asserted that the
library's three longest descriptor words broke as CONSOLIDATION. IMPERSONATION. / ESTRANGEMENT.
That was true at R19.1. On 30 Oct an editor typed INTERROGATION., and from then on `covers:verify`
failed every run. When verify fails, reconcile never runs, so 26 held stories waited for covers,
and nobody saw it for over a day.

A test may **read** live data and assert a **property** of it ("every descriptor fits"). It may not
assert the **values** an editor controls: a word, a title, a count, a slug. If a number has to be
pinned, pin it to a fixture. And a property over live data that has no subject today must say
SKIPPED, not pass.

## Removed pages and the edge guard: out/_routes.json is OURS now

**EDGE-2 (2 Nov 2026, ruling 265).** Cloudflare Pages' asset server keeps every page it has served
in an **asset-preservation store** (keyed by exact URL, `s-maxage=604800`) and answers from it when a
later deployment has no file there. So a page removed from the build kept answering 200 for 7 days,
and no zone purge reaches it. The guard:

- `npm run build` ends with `scripts/generate-edge-guard.mjs`. It reads the live deployment's
  `/_edge/ledger.json`, guards every page under `/stories`, `/reader`, `/bookstore`, `/series`,
  `/voices` and `/open-pages` that the live deployment had and this build lacks (for **8 days**), and writes
  **`out/_routes.json`**: the Functions' own routes plus one rule per guarded page. Only those
  addresses run a Function (`functions/<family>/[[path]].js`), which answers 404.
- **A custom `_routes.json` replaces the one Pages would generate.** The include list is derived from
  the top-level entries of `functions/` (`/api/*`, `/og/*`). A new top-level Function directory is
  picked up automatically. A `functions/_middleware.js` fails the build, because it would route every
  request (each story view included) through a Function.
- 🚨 **The build needs `EDGE_LEDGER_KEY`** (a Pages secret, Production and Preview). The ledger is
  public. Live pages are listed in the clear; every guarded page is sealed (AES-256-GCM, random IV)
  under that key, and the list is padded with decoys. The ledger names no page that isn't live and
  can't confirm a guess (ruling, 2 Nov). Without the key the build FAILS rather than publish an
  unsealed ledger. Rotating the key makes the old entries unreadable, so the next build falls back to
  its bootstrap seed and says so.
- The design, and the asset-server source it rests on: `app/lib/edgeGuard.mjs`. The proof on the
  real asset server (wrangler 4.81.0's own code, vendored from git history): `tests/edge/`.

## Covers: two rules, and they are different rules

**The story library is typographic BY RULE.** Every published `cms_stories` cover is generated
by `scripts/covers/` — deterministic, offline, no artwork. R12.6/R12.6a swept all 158.

**Series covers are curated artwork BY RULE.** `series/*` posters and `series_instalments/*`
are *deliberately* not typographic. Ikenna's ruling, 18 Aug 2026, on seeing the Beta Princess
poster survive the sweep:

> "Beautiful accident. I like the way it sits on the page. Let Series be the only category
> that will explore actual arts."

Commissioned artists, or AI images picked carefully, one poster at a time, at small volume.
That is a **standing editorial decision, not an oversight and not a backlog item.**

So: **nothing under `series/` or `series_instalments/` is ever in scope for a cover sweep.**
If you find yourself about to "fix" the Beta Princess poster, or to extend the migration to
series, stop — you would be reverting a ruling. `scripts/covers/migrate.mjs` reads
`cms_stories` and nothing else, and its preflight asserts that.

### Covers are generated automatically now — by a worker, never in the publish path

R18 (22 Aug 2026). `.github/workflows/covers.yml` runs `scripts/covers/on-publish.mjs --apply`
on a `*/15` cron. The CMS does **not** generate: a story with no generated cover is saved
`published:false` + `coverHold:true` and the reconciler publishes it in the *same atomic patch*
that gives it a cover. Descriptor edits go to `descriptorPending` and land with the cover that
prints them.

**Do not try to move generation into the publish path.** The renderer is `@napi-rs/canvas`
pinned exact at 1.0.6 *because measurement must come from the drawing engine*. `app/admin/page.js`
is a browser client (Blink's Skia measures differently — a cover rendered there is a different
image from the 158 in Storage and breaks the sha-based idempotence test), and every live
endpoint is a Pages Function on workerd, which loads no native N-API addons. There is no Node
server in this architecture.

Both writers share `scripts/covers/store.mjs`. `scripts/covers/DESIGN-LOCK.json` is the
reconciler's sign-off — change the design and `--apply` refuses until `npm run covers:lock` is
committed alongside it.

The generator's **Series livery stays exactly as built** — it is proven on the contact sheet
and costs nothing to keep. Whether it is ever *used* is a separate decision for a separate
day; its existence is not a plan to migrate series.

### Descriptors break the way titles do; title hyphens need 2 behind and 3 forward

**COVERS-R19/R19.1, signed off by Ikenna 20 Oct 2026** (`covers-migration/DESCRIPTOR-FIT.md`).
A descriptor wider than the title's measure (1232px) breaks between words, filling each line as
the title wrap does, at the same size and tracking. Its leading is DERIVED, cap height plus the
word gap as drawn (83.6px at 54px), so the gap between lines equals the gap between words.

A title breaks at an existing hyphen only where it leaves **at least 2 letters or numerals
behind and carries at least 3 forward** (`HYPHEN_MIN` in text.mjs, Bringhurst's rule, chosen).
A refused break steps the ladder down, as any break that doesn't fit does: PUBLIC WI-FI IS /
A TRAP at 140px, not PUBLIC WI- / FI IS A TRAP at 186px.

## Account deletion: the reader's own request is the authority

**Standing rule (Ikenna, 23 Sep 2026).** A reader's own deletion request is sufficient
authority. Deleting their account never waits on Ikenna — not for a ruling, not for a
sign-off, not for a second look. If a request exists (the modal, the app, an email from the
address on the account), act on it through `POST /api/account/delete`'s step order and its
`deletions/{uid}` record, and let `scripts/account/scrub.mjs` finish the scattered half.

Deletion is **immediate and permanent** — there is no grace period and nothing to restore
from (the RTDB backups are for disasters, not for undoing a reader's decision). The web modal
calls the endpoint; the copy lives in `app/lib/accountDeletion.js` and must describe exactly
what the endpoint does, nothing more. The soft-delete (`users/{uid}/isDeleted`,
`pendingDeletion`) is gone from `app/`; `tests/account/web-flow.test.mjs` keeps it gone.

## Parallel workers: one git worktree each

**Standing rule (W7, 25 Sep 2026).** When a round uses parallel workers (subagents), each works in
its **own git worktree** (`isolation: "worktree"`, or `git worktree add`), never in the shared
working tree. Their changes come back as commits or patches and are merged by the lead.

And **never `git stash` in the shared tree**. It reverts every uncommitted edit in it, including
other people's. W6 ran two workers in one tree. One ran `git stash` for a lint comparison and
briefly undid everyone's edits mid-test-run. Another overwrote a shared scratch script, so a
mutation run silently executed the wrong harness. Nothing shipped wrong, but only because the
results were implausible enough to re-check. For a before/after comparison of one file, copy that
file aside and back.

## An id is checked before it becomes a database address

**LIVE-PATHS-1 (1 Nov 2026).** Any database path or REST URL built from a value a caller can
influence (a URL segment, a query string, a body, a form field, or a FIELD a reader can write)
goes through `app/lib/ids.js` first: `assertId(kind, v)` / `isId(kind, v)`, before the path is
built. A bad id is refused with a 400, never trimmed, decoded or otherwise cleaned. Kinds and how
each pattern was derived are in that file; a new kind needs the same derivation from live keys.

- **The key wins.** Build lists as `({ ...rec, id })`, never `({ id, ...rec })`: a stored `id`
  field must never override the record's key.
- **The newsletter Worker carries a byte-identical copy** of the rules block (dashboard-pasted, it
  can't import). Every `newsletter_drafts/<id>` URL there goes through `draftUrl()`.
  `tests/ci/live-paths-ids.test.mjs` fails on drift. Upload with
  `scripts/workers/upload-newsletter.mjs`, which backs up and compares the live code first.

## Retired stories: `cms_stories_retired/{slug}` means never published again

**W35 (7 Oct 2026).** The ten Book Reader records pulled on 16 Aug (eight still exist) are
RETIRED. Being unpublished was not enough. On 30 Sep a CMS save held `beta-princess-part-two`
for a cover, and the covers reconciler published it.

- No client can write the marker, founders included (`.write: false`). While a slug has one,
  the rules refuse any client write that would publish it, hold it for a cover, clear its
  `hiddenAt`, or give it an index entry.
- The CMS opens a retired record read-only. The reconciler skips it, and fails closed if it
  cannot read the list. The scheduled-publish Worker skips it because of `hiddenAt`.
- **Bringing one back is one deliberate step:**
  `node scripts/stories/retire.mjs --unretire <slug> --apply`. It backs up, then removes the
  marker and nothing else. An editor then unhides the story in `/admin`. There is no button
  for the first half.
- `readerMode` is not the guard. It is a checkbox, and un-ticking it revives two quizzes. See
  `scripts/pull-book-reader-collection.mjs` in git history (retired in SAFETY-1, listed in
  `scripts/RETIRED-SCRIPTS.md`).

Details: `app/lib/retiredStories.js`.

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
