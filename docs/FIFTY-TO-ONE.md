# Fifty to One — the entry system's contract

The page (`/fifty-to-one`) shipped in FTO-1. This file is the contract for the entry system
(FTO-2): where every piece of an entry lives, who can reach it, and the rulings it rests on.
The plan and its reasoning are in `docs/ROUND-REPORTS.md` (FTO-2.0). Code: `app/lib/fiftyToOne.js`
(the window) and `app/lib/fiftyToOneEntry.js` (paths, limits, the field and file checks).

## Rulings (Ikenna, 8 Dec 2026)

| | ruling |
|---|---|
| F1 | ~~The admin switch's "open" lifts the **clock**, never the cap.~~ **Superseded 10 Dec by rule 5.3** (below): there is no "open"; entries never open outside the window. |
| F2 | The cap counts **standing** entries: one marked ineligible or withdrawn frees its place. |
| — | **The latch.** Once the 50th entry is in, entries stay closed until Ikenna reopens them by hand, even if a place frees up. The entry Function sets `control.latched`; only the admin's reopen clears it. |
| F3 | A number reserved by an entry whose write then fails is **voided** and never reused. The list can have gaps. |
| F4 | The email is the account's **verified** address, from the Auth record: shown, not editable. Entering needs a verified email. |
| F5 | Deleting a Calvary account withdraws and deletes its entry (before the winner is announced); its number stays void. |
| F6 | Manuscripts live in **their own bucket**, outside the vault and with no soft delete (below). |
| F7 | The word count is the writer's declaration, checked by the team at eligibility. |
| F8 | A PDF that can run JavaScript, launch something, or carry files or a form engine is refused. |
| F9 | The hero button's count is the server's standing count. The public status endpoint returns only the state, never the number. |
| F10 | A founder's test entries use `T-` numbers and their own paths, never touch the tally, and are cleared before 5 January. |
| F11 | Manuscripts are deleted on Saturday 8 May 2027 at 09:00 London, after a dry run on Monday 3 May; the winner's is kept. |
| F12 | Writers from any country; the country comes from the house list (`app/lib/bookstore/countries.js`). |
| F13 | A Word file carrying a binary OLE object is refused; a modern chart (an embedded clean `.xlsx`) passes. (8 Dec) |
| — | **Names (9 Dec).** Writers' names go to ONE non-judging person, the **names keeper**, not the founders. A founder grants her by her account's email, and only founders grant or remove. Her name and email are never written into the repo, a report or a log. She sees the list with names and the eligibility controls; she can't work the switch. (She could not download either, until 10 Dec: now real entries download for her only, below.) Every grant, removal and view of names is logged by uid and time. |
| — | **Founders (9 Dec)** see the same list without names: number, title, word count, time received, country, the email's state, eligibility, and synopsis and manuscript downloads (real entries' downloads moved to the keeper on 10 Dec). |
| — | **Eligibility (9 Dec)** uses the 12 reasons in the form mock's header, in that order; "Other" needs a note. Ineligible frees the place (F2); reopening after the latch stays by hand. |
| — | **Deletion (9 Dec).** The 8 May deletion may skip the guard's backup copy for the manuscripts bucket and keep a **manifest** (names, generations, MD5s) instead (FTO-2.5). |
| — | **The full rules** go up by Friday 18 December; their page comes in its own round when the text arrives. |

## Rulings (Ikenna, 10 Dec 2026): what the full rules change (FTO-2.6)

All yes. The rules page, the privacy note, the page's privacy box and the ineligibility email come
together in FTO-2.7, once their copy is approved.

| rule | ruling |
|---|---|
| 8.2 | **Downloads.** Names come out before any judge sees an entry, and Ikenna judges. A **real** entry's manuscript and synopsis download for the **names keeper only**. Founders keep downloads of **test** entries and lose them for real ones. Same 60-second link and save-as names; every download logged. |
| 4.4, 11.3 | **Withdraw.** A Withdraw action on each entry, for founders and the names keeper, until the winner is announced on 8 April 2027. It asks for the address the writer's request came from; the server compares it, ignoring case, with the entry's and never shows or returns the stored one. A match, after a confirm step, does what deleting the account does (FTO-2.5). A mismatch changes nothing and says "That isn’t the address this entry came from." Logged either way, with no address. Works on test entries. |
| 5.3 | **The window.** Entries are open only from 00:00 Tue 5 Jan to 23:59:59 Mon 11 Jan 2027 London, and only when not full, not latched and not closed by the switch. The switch keeps "auto" and "closed"; **"open" is gone** and a stored "open" reads as "auto". Reopen clears the latch within the window only. From 00:00 Tue 12 Jan the page shows "closed" whatever the count. **Supersedes F1.** |
| 5.3 | **The reopen line.** While entries are open after a reopen, the hero shows "Entries have reopened to fill places that freed up." under its button. The status endpoint carries a yes or no for it (`reopened`), never a count. |
| 12.4 | **Replies** to the confirmation email go to contact@calvaryscribblings.co.uk, not admin@. |
| — | **The 8 May deletion's reach.** For every entry except the winner's, the run also deletes its identity record, its claim, its mail ledger, and every detail of its entry record except its number, its outcome and its title if the results published it (longlist and beyond). It strips the entrants' account ids from the plan and the housekeeping records. The winner's files and records stay, as will the published results. The plan lists the database deletions as counts; the same refusals apply; they go through the guard with its usual backups. |
| — | **After the run** the bucket is listed again, and the admin page shows what's left: the winner's two files, and anything else left behind, by count and entry number, never an account id. |
| — | **As built, both confirmed:** founders keep the eligibility controls alongside the names keeper; the 8 May run counts an already-gone file as deleted (it doesn't refuse). |

## Rulings (Ikenna, 10 Dec 2026): the rules go live (FTO-2.7)

All yes. The mock of 10 Dec (the rules page, the privacy note, the revised privacy box, the
ineligibility email and its twelve reasons) is the source of truth, wording and all; it is never
committed, and its samples never ship.

| | ruling |
|---|---|
| — | **The confirmation email's line changes**: "Entries are judged blind, so the judges don’t see your name unless your novel is a finalist." (was "…never see your name."), and "the rules" in "check every entry against the rules" links to the rules page. |
| — | **The 8 May run keeps its 30-day backup of the writers' details, as built** (FTO-2.6): the guard backs the records up before deleting them. The privacy note says "up to 60 days": the daily database backups' 30, and then the guard's own 30 after 8 May. |
| — | **No outside tool ever sees an entry.** The privacy note promises it ("They handle your information only on our instructions"): Google stores, Resend sends, Cloudflare serves, and nothing else is given an entry. |
| — | **The names keeper handles the Fifty to One emails that reach contact@**, and **a judge who learns a writer's name steps aside on that entry** (rule 8.7). |
| — | **The judging-room mock is approved**, for the judging build after this round. |

## The rules and the privacy note (FTO-2.7)

- **`/fifty-to-one/rules`**: the text of the mock's part 6, **character for character**, in one data
  module, `app/lib/fiftyToOneRules.js`, held to the fixture `tests/fifty-to-one/rules-part6.txt` by
  `tests/ci/fifty-to-one-rules.test.mjs` and, from the built page itself, by
  `tests/fifty-to-one/page.spec.mjs`. The one change from part 6: 11.5's "[link to the privacy note]" is
  the link (calvaryscribblings.co.uk/fifty-to-one/privacy). Links and bold leads only wrap words already
  in a clause (`MARKS`), so the text never changes by a character.
- **Every clause has its own anchor**, `#c-4-1` (`clauseId`), so emails link straight to it
  (`clauseUrl`). Sections are `#s-1` … `#s-12` (the contents).
- **"Last updated" is `RULES_VERSION`'s date** (`app/lib/fiftyToOneEntry.js`, YYYY-MM-DD, the London
  date of the push). Every entry stores it. **To change the text:** change the module and the fixture,
  and move `RULES_VERSION` to the day the change goes live (rule 12.2: "Any change is posted here with
  the date it was made").
- **Changed once, on 28 December 2026 (FTO-5), before entries opened:** 4.1's second item adds "in any
  language", 4.3 counts a writer's own translation into English as their own work, and 7.2 lets us ask
  a finalist for dated drafts or notes. "What changed: …" (`RULES_CHANGED`) says so under "Last
  updated", each number a link to its clause; both files hold the words.
- **`/fifty-to-one/privacy`**: part 2, word for word, in `app/lib/fiftyToOnePrivacy.js`, held to
  `tests/fifty-to-one/privacy-part2.txt`. Its own `PRIVACY_VERSION` is the London date its
  text last went live: 10 December 2026, then 28 December 2026 (SHARE-1), which added what a finalist may
  be asked to send: what we keep, who sees it and when it's deleted.
- Both pages: the site's Navbar and Footer, the same link card as `/fifty-to-one`, their own
  canonical addresses, listed in `app/sitemap.js`. The shared frame is `app/fifty-to-one/DocShell.js`.
- **The competition page:** the privacy box takes part 3's text and "Read the privacy note";
  Questions ends with "Read the full rules" and "Privacy note"; in the form, "the rules" in "I agree to
  the rules" opens the rules page in a new tab, so a half-filled form isn't lost.
- **The editorial chat's two checks:** 6.4's "up to 10 MB" is the build's limit
  (`LIMITS.manuscriptBytes`, 10 × 1024 × 1024, tested); 11.5 links to `/fifty-to-one/privacy` (tested).

## The window

`heroState({ now, count, control, latched })` in `app/lib/fiftyToOne.js` is the one answer,
for the page and the server alike. Its order (FTO-2.6, rule 5.3):

1. `control === 'closed'` → closed
2. from 00:00 London on Tue 12 Jan 2027 → closed, **whatever the count** (so the full state's
   "we may reopen" line never shows after the window)
3. `count >= 50` → full
4. `latched` → full (the latch)
5. before 00:00 London on Tue 5 Jan → soon; otherwise open (entries count until 23:59:59 on
   Mon 11 Jan, ruling 66).

There is no "open" mode: a stored one reads as "auto" (`controlOf`). `inWindow(now)` is the same
window for the admin's reopen, which is refused outside it.

The entry Function calls it with its own clock and the database's tally and switch. Nothing a
browser sends decides whether an entry is accepted.

## The database

Every node below is `.read: false, .write: false` for every client, **founders included**
(`database.rules.json`; proved by `tests/fifty-to-one/rules.emulator.test.mjs`). Only the
Functions reach them, with the service account's token, which the rules do not bind.

| path | holds |
|---|---|
| `fifty_to_one/control` | `{ mode: 'auto'\|'closed', latched, changedAt, changedBy, reopenedAt? }` (a stored `'open'` reads as `'auto'`) |
| `fifty_to_one/tally` | `{ issued, standing }`: the last number given, and standing entries |
| `fifty_to_one/claims/{uid}` | `{ state: 'pending'\|'entered', at, entryNo? }`, one per account |
| `fifty_to_one/entries/{entryNo}` | the **anonymous** record: title, word count, received, country, file `{ object, generation, md5, size, type }`, synopsis `{ object, words }`, `rulesVersion`, consents, eligibility, state. **No uid, no name.** |
| `fifty_to_one/mail/{entryNo}` | the confirmation's exactly-once ledger |
| `fifty_to_one/test/…` | a founder's test entries, claims and identities (F10) |
| `fifty_to_one_identities/{entryNo}` | `{ uid, fullName, penName, email }`: the **only** join of a person to an entry |
| later: `fifty_to_one/judging/…` | allocations and scores, keyed by entry number (no migration) |
| later: `fifty_to_one/entries/{entryNo}/result` | **the judging build fills this** (below, "For the judging build") |

Entry numbers are an id kind (`app/lib/ids.js`): `entryNo` is `F2O-` and three digits,
`testEntryNo` is `T-` and three digits. Every path built from one goes through `assertId`.

## The manuscripts' bucket (F6)

`calvary-scribblings-fifty-to-one-entries`, created by Ikenna on 8 Dec 2026: London
(`europe-west2`), Standard, uniform access, public access prevention on, **soft delete off, no
versioning**. The site's service account holds Storage Object Admin on it; nothing else does.

- **Not a Firebase Storage bucket.** It is not linked to Firebase, so no Storage rule applies
  and no client SDK can address it. The browser never writes to it (no CORS): every upload goes
  through the entry Function, which checks the file first.
- **Not in the vault.** The vault's puller copies only the two buckets its job names
  (`SITE_FILES_BUCKET`, `SITE_PRIVATE_BUCKET`, in `vault/puller/puller.mjs`), and its service
  account is granted only on those (`docs/VAULT.md` §4). Neither is this bucket, and the puller
  discovers no buckets of its own. Its Storage-rules pull covers Firebase-linked buckets only.
- **What it holds:**

  | object | |
  |---|---|
  | `entries/{entryNo}/manuscript.{docx\|pdf}` | the manuscript, stored with the type its content showed |
  | `entries/{entryNo}/synopsis.txt` | the synopsis, kept beside its manuscript, so deleting the writing leaves no copy in the database's daily backups or the vault's database archive |
  | `staging/{uid}/{nonce}` | an upload waiting for its number (swept after a day) |
  | `test/{T-nnn}/…` | a founder's test entries |

- **Downloads:** founders only, through a Function that checks the object's generation against
  the entry record, then signs a short GCS V4 URL (`signGetUrl`) with
  `response-content-disposition: attachment`. Objects are stored with
  `Cache-Control: private, no-store, max-age=0`, and every Function response is `no-store`.

## The checks (`app/lib/fiftyToOneEntry.js`)

- **Fields:** full name (1–120 characters), pen name (optional, ≤120), title (1–200), country
  (the house list), word count (an integer from 40,000 to 100,000), synopsis (≤500 words by
  `countWords`, ≤5,000 characters), all seven ticks, and the published `RULES_VERSION`. While
  `RULES_VERSION` is `null`, no entry can be made.
- **The manuscript, by its content** (FTO-2.2 revised it against real files, below):
  - **DOCX:** a ZIP whose package relationships name a main document of the main document type.
    Refused if it holds macros (`vbaProject.bin`, `vbaData.xml`, a `macroEnabled` type) or
    ActiveX; an embedded part other than a clean Office Open XML package (a native chart's
    embedded `.xlsx` passes; binary OLE objects such as `oleObject*.bin`, an old `.xls` or `.doc`,
    or an Equation Editor object do not); an external template, sub-document, frame or OLE link
    to **another machine** (a web address, a UNC path, `file://` with a host); or if it is
    encrypted, Zip64, a template, over 2,000 parts or over 200 MB unpacked. A link to a **local**
    template such as `Normal.dotm` passes: nearly every file Word saves carries one. Hyperlinks
    and linked pictures pass.
  - **PDF:** `%PDF-`, not encrypted, and no `/JavaScript`, `/JS`, `/Launch`, `/EmbeddedFile(s)`,
    `/RichMedia` or `/XFA` standing as a **name** in the file's structure or in a compressed
    object stream. Each match is read from the start of its own object, as a reader parses it, so
    a link whose address mentions JavaScript is text and passes, and a stray `(` in bytes a reader
    never parses cannot hide an action. Fonts, pictures and page drawing are not searched (they
    cannot hold an action). An object stream that will not open is refused.
  - **Refused outright:** `.doc` (OLE), and anything else.
  - **Size:** empty, or over 10 MB.
  - **On the form only (FTO-5):** a file over 10 MB and up to 100 MB is read by `oversizeReason`, which
    runs the same content check without the size test. A scan is told it's a scan; anything else, and
    any file that can't be read, gets the size message. Over 100 MB the file isn't read. All of them are
    refused, and the Function still answers by size alone.
  - The browser's declared type must agree with the content.
  - `node scripts/fifty-to-one/check-files.mjs <folder>` runs this check over local files.

### Checked against real files (FTO-2.2, 8 Dec 2026)

1,378 files: Apache POI's Word test documents, pdf.js's PDF test suite, pandoc's and mammoth's
DOCX tests (all public, fetched read-only), and a 101,795-word, 30-chapter novel with pictures,
made here as DOCX and PDF by LibreOffice 24.2, pandoc and Chromium. Each file is classed by the
producer it names itself. 1,256 accepted.

| producer | accepted | refused, and why |
|---|---|---|
| Word for Windows, DOCX | 123 of 127 | 4 carry binary OLE objects (by design) |
| Word for Mac, DOCX | 6 of 6 | |
| LibreOffice, DOCX (incl. the novel, made and round-tripped) | 12 of 12 | |
| pandoc, DOCX (the novel) | 2 of 2 | |
| pandoc and mammoth test files, DOCX | 91 of 92 | 1 holds a picture as an OLE object (by design) |
| Word export, PDF | 24 of 25 | 1 runs a form-field script (by design) |
| macOS Quartz, PDF (Pages, Preview) | 25 of 26 | 1 runs form scripts (by design) |
| Skia, PDF (Google Docs, Chrome; incl. the novel) | 10 of 10 | |
| LibreOffice, PDF (the novel, two ways) | 5 of 5 | |
| everything else | 958 of 1,073 | scripts, attached files and XFA forms (pdf.js tests them, by design); 26 encrypted; 13 fuzzed or truncated DOCX; 2 `.docx` that are password-protected Word files; 2 unreadable object streams (Brotli, a fuzz crash); 1 not a PDF |

**Stand-ins:** no real Google Docs DOCX, Pages DOCX, Pages PDF or Google Docs PDF could be made or
found here. Google Docs PDFs are drawn by Skia, the engine Chromium printed the novel with; Pages
PDFs are drawn by macOS Quartz (26 real files above). The live trial of 27 Dec 2026 put a real Pages
DOCX through; what is still not proven with real files is listed there ("The live trial").

## The endpoints (FTO-2.2)

- `GET /api/fifty-to-one/status` → `{ control: 'auto'|'closed', full, rules, reopened }`, `no-store`;
  503 when it cannot read, and the button then follows the clock alone. Never a count (F9).
  `reopened` (FTO-2.6) is true while entries are open, by the server's clock, after a reopen.
- `POST /api/fifty-to-one/admin` (founders, by uid on the server): `read` (the standing count,
  numbers issued, the switch, the latch, and the button's state by the server's clock), `set` a
  mode (`auto` or `closed`), `reopen` (clears the latch and records `reopenedAt`; refused while 50
  stand, and outside the window). Writes are compare-and-swap on
  `fifty_to_one/control`.
- `/admin/fifty-to-one`: the count, the switch and the reopen button. The list, eligibility and
  downloads come in FTO-2.4.
- **The founder test flag moved to FTO-2.3.** `founder_preview/{uid}` accepts only `true` or
  `{ edition: true }`; a `fiftyToOne` child needs a rules change, and the flag is useless before
  the form exists.

## The entry (FTO-2.3)

- **`POST /api/fifty-to-one/enter`** (FTO-3.4: `application/vnd.calvary.fifty-to-one-entry`, a line
  of JSON `{ entry: the fields, file: { name, type } }`, a newline, then the file's bytes as they are;
  `encodeEntryBody` / `decodeEntryBody` in `app/lib/fiftyToOneEntry.js`. Until FTO-3.4, multipart).
  In order:
  1. the account (signed in, a **verified** email, F4) and the request's size;
  2. the window by the server's clock (`entryState`: the switch, the standing count, the latch,
     and the rules version);
  3. the fields and the manuscript, in memory;
  4. a create-only **claim** on the account (one entry each; a claim a dead request left
     pending is taken over after 15 minutes);
  5. the file **staged** (`staging/{uid}/{nonce}`);
  6. the **number**: `standing` is raised with the database's atomic increment, and whoever takes
     it past 50 puts it straight back and is told "full" (F1). Only an accepted entry takes a
     number from `issued`. Sixty writers at once give exactly 50 entries, `F2O-001` to `F2O-050`;
  7. the manuscript copied under its number, the synopsis beside it;
  8. one atomic PATCH: the anonymous entry, the identity (with the file's original name, which
     often holds the writer's own), the claim, and the latch at the 50th.
- **On any failure after staging**, the staged file is deleted at once. After the number, the
  number is also voided (never reused, F3) and the place given back.
- **FTO-3.4, one copy.** The body is read once, into a buffer of the length it declares; the
  manuscript is checked as a view of it and streamed to staging from it (256 KB at a time), and the
  buffer is let go once the file is staged. A 10 MB entry peaks about one file's size above what the
  Function holds at rest.
- **FTO-3.4, to the end.** Once the manuscript has arrived and passed the check, steps 4–8 and the
  confirmation run whether or not the writer is still connected: the work is handed to `waitUntil`
  (which Cloudflare keeps running for 30 seconds after a client goes) before its first step, and
  every step has a deadline inside that (`ENTRY_TIMES`), its undoing included. An entry is either
  recorded, place kept and confirmation sent, or undone: number voided (create-only, so a record that
  got there first stands), place given back, claim released, files deleted. Anything an undo itself
  could not finish is the **backstop**'s (Housekeeping, below).
- **The page's messages (FTO-3.4, Ikenna's rulings, 10 Dec):** the connection dropping before the
  page hears back, an entry from the same account still being saved (409 `busy`), and "already
  entered" have their own words (`SEND_MESSAGES` in `app/lib/fiftyToOneCopy.js`); any failure the
  Function reports, the 503 `busy` included, keeps "failed".
- **`POST /api/fifty-to-one/me`**: the signed-in writer's email, whether it is verified, their
  test mode, and their entry.
- **`GET /api/fifty-to-one/status`** now also says whether the rules are published (`rules`).

### While the rules were unpublished (until FTO-2.7)

**Since FTO-2.7 the rules are published**: `RULES_VERSION` is their date, the status endpoint says
`rules: true`, and real entries open by the clock at 00:00 on 5 January. When the status can't be
read, the page falls back to the build's own `RULES_VERSION`. Before then, `RULES_VERSION` was `null`, so:
- **The public page never reads "open"**, whatever the switch says (`entryState`). The button keeps
  "Entries open Tuesday 5 January", the `#enter` section stays as FTO-1 drew it, and
  `/admin/fifty-to-one` says why.
- **The entry Function refuses every real entry** as `closed`.
- **The rules link** in "I agree to the rules" is plain text until the rules page exists.
- **To open entries:** publish the rules at `/fifty-to-one/rules`, set `RULES_VERSION` to their
  date, and bring back "Read the full rules" on the page.

### The founder test mode (F10)

`/admin/fifty-to-one` → **Turn test mode on** writes `fifty_to_one/test/founders/{uid}`. Only the
admin Function writes it, for the founder who asks. While it is on, that founder alone:
- sees the form on the live page, whatever the clock, the switch or the rules version say;
- gets entries numbered **T-001** upward, with their own tally, claims, records and objects
  (`test/T-nnn/…`), which never touch the real tally or the cap.

**Let me enter again** clears their test claim. **Delete test entries** (below the test list)
removes every test entry. From **00:00 London on Tuesday 5 January 2027** test mode is off for
everyone, whatever a flag says, and the tick clears any test entry still there (FTO-2.5).

### The form

Built from the approved mock (parts 1–3). Every word is in `app/lib/fiftyToOneCopy.js`, and
`tests/ci/fifty-to-one-copy.test.mjs` holds every code to its message.
- **The browser runs the same field and file checks as the server**, so a refused file is named
  the moment it is chosen. The server checks it all again.
- **The "Sent" screen promises an email only when one was sent:** the confirmation is FTO-2.4.
- **Tests:**
  - `npm run test:fto:emulator`: rules, Functions and entry, 40-odd cases;
  - `npm run test:fto:form`: the form in a browser on `next dev`, against the emulators.

## The confirmation email (FTO-2.4a)

From part 4 of the approved mock, wording and all: `app/lib/fiftyToOneMail.js` (HTML and plain
text). Tables and inline styles; no style sheet; the web fonts with Georgia as the fallback
everywhere; the logos as PNGs at twice their drawn size from the live site
(`/fifty-to-one-assets/*-email.png`, made by `make-images.mjs`); everything the writer typed is escaped.

- **Sent by the entry Function**, after the entry is recorded, to the account's verified address,
  from `Calvary Scribblings <FROM_EMAIL>`, `reply_to contact@calvaryscribblings.co.uk` (rule 12.4; admin@ until FTO-2.6). Subject "Your Fifty to One entry:
  F2O-nnn"; a founder's test entry gets "[Test] " first.
- **Exactly once.** The ledger (`fifty_to_one/mail/{entryNo}`, `…/test/mail/{T-nnn}`) is claimed
  create-only before the first send and by compare-and-swap before each retry. Every attempt for
  one entry carries the same Resend `Idempotency-Key` (`fifty-to-one-<entryNo>`), so a send that
  timed out after Resend accepted it is never delivered twice.
- **A failed send never fails the entry.** The writer gets their number either way, and the screen
  says "We’ve emailed a confirmation to …" only when the send succeeded. The failure is recorded,
  and **`POST /api/fifty-to-one/mail-tick`** retries it. That tick runs every 15 minutes as a second
  step of `.github/workflows/proofs-mail.yml`, which is already on the clock, with the ops token.
- **What the tick retries:**
  - a failed send, at once;
  - a send left "sending" by a request that died, after 10 minutes;
  - an entry with no ledger record at all.

  It gives up after six attempts or 23 hours (Resend keeps an idempotency key for 24), marking
  the record `gave_up` for the admin in FTO-2.4b. A voided number is never confirmed.

## The ineligibility email (FTO-2.7)

Rule 7.1: "If yours is ruled ineligible, we’ll email you with the reason." Parts 4 and 5 of the
mock, wording and all: `app/lib/fiftyToOneIneligible.js`.

- **"Email the writer"** on an entry ruled ineligible, in `/admin/fifty-to-one`, for founders and the
  names keeper (`POST /api/fifty-to-one/ineligible-mail { entryNo, rule? }`). The confirm step shows
  the reason **exactly as the writer will read it**.
- **The reason** is one of the twelve, as part 5 has it, each rule number a link to its clause.
  "Other" sends the team's note **word for word**, then the rule they choose in the dialog (a clause
  number on the rules page, checked): "<note> (rule 4.1)." The dialog says the note goes word for word.
- **Sent like the confirmation:** from `FROM_EMAIL`, `reply_to` contact@, "[Test] " first for a test
  entry; **once per eligibility decision** (the decision is the eligibility record's `at`): the ledger
  `fifty_to_one/ineligible_mail/{no}` (`…/test/ineligible_mail/{T-nnn}`), claimed create-only or by
  compare-and-swap over an older decision's record, and the Resend idempotency key
  `fifty-to-one-ineligible-<no>-<decision>`. A second press is refused (`already`); a NEW decision
  (re-ruled) is a new email.
- **Retried on the 15-minute tick** (the mail tick's second half, `runIneligibleRetries`): a failed
  send, or one left sending for 10 minutes; given up after six attempts or 23 hours; a record whose
  decision has changed since is closed as `superseded`, not sent.
- **Refused** for an entry that isn't (now) ineligible (409 `not_ineligible`), and for "Other" without
  a real clause (400 `rule`). The address is read on the server and never logged, stored or returned.
  Logged as `ineligible_mail`, by uid. The list shows when it went ("Ineligibility email sent …").
- A withdrawal, clearing the tests and the 8 May run delete this ledger with the others (counted under
  `mail` in the 8 May plan).

## The admin list (FTO-2.4b)

`/admin/fifty-to-one` draws one of two views, and the Functions decide on the server who sees what:

| who | sees | does |
|---|---|---|
| a founder | every entry **without names**: number, title, word count, received, country, the email's state, eligibility; test entries in their own section | the switch, test mode, eligibility, **test entries'** downloads, Withdraw, the names keeper, the access log |
| the names keeper | the same list **with names**: full name, pen name, email | eligibility, **every** download (rule 8.2), Withdraw |
| anyone else | "This page is for the competition team." | nothing |

- **`fifty_to_one/keepers/{uid}`** `{ grantedAt, grantedBy }`: one keeper at most.
  - The grant looks her account up by email on the server (Identity Toolkit, as admin), keeps the uid and drops the email.
  - It refuses a founder, a second keeper, or an unknown address.
- **`fifty_to_one/access_log/{push}`** `{ at, by, action, target? }`, recording:
  - `grant` and `remove` (the target is the keeper's uid);
  - `view_names`, on every list the keeper opens;
  - `eligibility:*` and `download:*` (the target is the entry number);
  - `withdrawn` and `withdraw:mismatch` (FTO-2.6; the target is the entry number, never an address).

  Uids and times only. Founders see it with uids cut to their last six characters.
- **`POST /api/fifty-to-one/list`:** a founder's answer is built without reading the identities at all.
- **`POST /api/fifty-to-one/eligibility`:** a compare-and-swap on the entry's eligibility.
  - Ineligible gives the place back (standing − 1).
  - Back to pending or eligible takes it again (standing + 1), refused if 50 stand.
  - The latch is untouched.
  - Test entries never touch the tally.
- **`POST /api/fifty-to-one/download`:** a real entry for the names keeper only (rule 8.2, FTO-2.6: a
  founder gets 403 `keeper_only`); a test entry for founders and the keeper.
  - The object's generation must match the one recorded on arrival (409 if not).
  - A 60-second signed GCS URL whose `response-content-disposition` saves the file as `F2O-nnn-manuscript.docx` or `F2O-nnn-synopsis.txt`, never under the writer's own file name.
- **`POST /api/fifty-to-one/withdraw`** `{ entryNo, email }` (FTO-2.6, rules 4.4 and 11.3): founders
  and the names keeper, until 00:00 London on 8 April 2027 (then 409 `closed`).
  - The address is compared, trimmed and ignoring case, with the identity record's. It is never
    stored, logged or returned, and neither is the stored one.
  - A mismatch: 409 `mismatch`, "That isn’t the address this entry came from.", nothing changed,
    logged `withdraw:mismatch`.
  - A match: `withdrawEntry` in `_house.js`, the account deletion's own step. The files,
    identity and mail ledger go, the entry becomes `{ state: 'void', why: 'withdrawn' }`, a
    standing entry frees its place once (`place: 'owed'` → `'returned'`), the latch is untouched.
    Then the account's claim goes (found by its entry number). Logged `withdrawn`.
  - A withdrawal that stopped part way (void, place still owed) is finished by the next press.
  - The page's dialog asks for the address, then confirms ("Withdraw F2O-nnn?"), then calls once.

### The judges' tables (FTO-5)

The panel, both rounds' progress, the results and every judge's own scores share `.fa-table`
(`buttonsLook.js`). At 743px and under each row is a small card; above it they are tables
(FTO-5.1 moved the line from 720px, so "Hand over what's left" has room for its two lines).
A cell's own colour, italics, type size or width may stay inline, never its padding, border or background.
The roles are written out because some browsers drop a table's meaning once its rows are grids.

### The admin's buttons (FTO-4.2)

Every button under `app/admin/fifty-to-one/` is `<Button>` (`buttons.js`), and its look is CSS
(`buttonsLook.js`). `tests/ci/fifty-to-one-buttons.test.mjs` fails on a bare or inline-styled one.

- **States** come from the house's `.g-btn2` (`app/lib/giftLook.js`) through `app/lib/pressStates.js`:
  a wash on hover (pointer devices only), a deeper wash and `scale(0.985)` when pressed, a 2px outline
  for the keyboard. Under Reduce Motion the press is colour alone. Disabled is dimmed to 0.45, with a
  not-allowed cursor. The entry form's and the judging room's buttons use the same function.
- **Heights:** 44px on the dark page, in tables, and for tabs and text links; 48px for a cream panel's
  main and second-rank buttons.
- **Busy:** a button that calls the server shows its word ("Saving…", "Granting…") with `aria-busy`
  until the answer comes. `useAct` lets one call through at a time, so a second press sends nothing.
  A failure shows beside the button that failed.
- **Save** (eligibility) reads "Saved", disabled, after a save, until the next change. It dims only to
  0.7, as "Link sent" does on the entry form, so the word stays easy to read.

## Housekeeping (FTO-2.5)

The decisions are pure, in `app/lib/fiftyToOneHousekeeping.js`. The Functions do their part in
`functions/api/fifty-to-one/_house.js` and `tick.js`, and the scheduled job does its part in
`scripts/fifty-to-one/housekeeping.mjs`. Both run every 15 minutes in `proofs-mail.yml` (the
**Fifty to One housekeeping** step), so nothing needs dispatching. Every date is London time.

| when | what | where |
|---|---|---|
| until the dry run | a founder records the **winner** (one standing entry, by number) and may change it | admin, `fifty_to_one/winner` |
| 00:00 Tue 5 Jan 2027 | **test mode off** for everyone; the tick clears any test entry left | `tick.js` |
| every tick | **staging sweep**: any `staging/` object **older** than 24 hours is deleted | the script, manifest mode |
| every tick | **bucket check**, read-only `testIamPermissions`, as the Functions' account and the workflow's | both; admin page |
| every tick | **the backstop** (FTO-3.4, Ikenna's ruling, 10 Dec): gives back any place no entry holds and voids its number, as a failed entry's is; clears the latch if fewer than 50 entries had arrived when it was set (rule 5.1); releases a claim left pending over 15 minutes. Only with no claim younger than 15 minutes pending, only when a second look a tick later finds everything exactly as the first, and only with conditional writes. Real tally only; counts only. | `tick.js` (`returnStrandedPlaces` in `_house.js`) |
| 00:00 Thu 8 Apr 2027 | the winner is announced: an account deletion now **keeps** the winner's manuscript and synopsis | `_house.js` |
| 09:00 Mon 3 May 2027 | **the dry run** writes the plan: every object that goes, and the winner's two that stay, each with its generation and MD5. Nothing is deleted. The winner is fixed from here. | the script; admin page |
| 09:00 Sat 8 May 2027 | **the deletion**: exactly the plan, once, through the guard's manifest mode; then the records (FTO-2.6, below) through the guard's ordinary update; then the bucket listed again | the script |

- **The 8 May run refuses**, writes why to `fifty_to_one/housekeeping/deletion`, and the admin
  page shows it, if:
  - a founder has pressed **Hold the deletion** (logged; **Release the hold** undoes it);
  - no winner is recorded (then no plan was written either);
  - there is no plan;
  - the plan includes the winner's files, or was made around another winner;
  - any object in the plan is now at another generation or MD5.

  An object in the plan that is already **gone** (an account deletion took it) is counted, not
  refused. An object that arrived after the plan is left alone: the run deletes the plan and
  nothing else. When it has run, it records `done` and never runs again.
- **Manifest mode** (`scripts/safety/guard.mjs`, `MANIFEST_ONLY_BUCKETS`).
  - **What it keeps:** a delete in the manuscripts bucket is backed up as a manifest (name, generation, MD5, size), written and read back first. The bytes are never copied.
  - **How each delete is made:** conditional on the recorded generation. A caller that names the generation it planned around is refused if the object has moved.
  - **What it refuses:**
    - a delete in this bucket without `{ manifestOnly: true }`;
    - that flag for any other bucket;
    - anything but deletes;
    - `adminBucket()` on this bucket.
  - **Who may ask for it:** only a script named in `EXEMPT` with reason `manifest-only`, which is `scripts/fifty-to-one/housekeeping.mjs` (CI checks it).
  - **Restoring:** `restore.mjs` refuses a manifest, because it holds no bytes to restore.
- **What 8 May leaves, node by node** (FTO-2.6, ruled 10 Dec 2026; `planDatabase` in the library):

  | node | after the run |
  |---|---|
  | the bucket | the winner's two objects, and anything that arrived after the plan (shown as left behind) |
  | `fifty_to_one/entries/{no}` | every entry but the winner's becomes `{ outcome, title? }`: the number (its key), its outcome (`entered`, `ineligible`, `withdrawn`, `void`, or the judged stage) and its title **only** if `result.published` is true at `longlist` or beyond. The winner's record is untouched. |
  | `fifty_to_one_identities/{no}` | deleted, except the winner's |
  | `fifty_to_one/claims/{uid}` | deleted, except the winner's claim (pending claims go too) |
  | `fifty_to_one/mail/{no}` | deleted, except the winner's |
  | `fifty_to_one/ineligible_mail/{no}` | (FTO-2.7) deleted, except the winner's; counted under `mail` |
  | `fifty_to_one/housekeeping/plan` | rewritten without account ids (a staged upload's name becomes `staging/-/…`) |
  | `fifty_to_one/housekeeping/deletion` | `{ state: 'done', deleted, gone, records: { entries, identities, claims, mail } }` |
  | `fifty_to_one/housekeeping/leftover` | `{ at, winnerFiles, others, entries: [numbers], staging, unknown }`, refreshed every tick after |
  | `tally`, `control`, `keepers`, `access_log`, `winner`, `test/*` | untouched (the access log holds uids of founders and the keeper, never an entrant's) |

  - **The plan** (3 May) counts the records too (`plan.records`), and the admin page shows them.
  - **The same refusals** apply: a held, changed, winnerless or winner-including run deletes no file
    and no record. The records' update also refuses if it would name the winner's records.
  - **Order:** the files, then `deletion.state = 'files_done'`, then the records, then `done`. A run
    that stops between the two finishes the records on the next tick without judging the files again.
  - **Backups:** the records go through the guard's ordinary update, so the paths are backed up to
    the backups bucket first (30-day lifecycle), as every guarded write is.
- **An account deletion (F5)** is a step of `POST /api/account/delete` (`fiftyToOne`, before
  Auth).
  - **What goes:** the claim, the entry's files, its identity, its mail ledger, and the claim itself. The entry becomes `{ state: 'void', why: 'withdrawn' }`.
  - **The place:** a standing entry gives its place back once. The marker carries `place: 'owed'` until it's done, so a retry never frees it twice. The latch is untouched.
  - **The winner:** before 8 April, withdrawing the winner clears `winner` (logged). From 8 April the winner's two files stay, and the marker says `kept: 'winner'`.
  - **Staged uploads:** not looked for here. One exists only if a Function died mid-entry, and the sweep takes it within 24 hours.
  - **Cost:** 2 subrequests for an account that never entered. Today's heaviest reader now takes two calls, not one (44 of 45 were already in use), and the page makes the second call itself.
- **Delete test entries** (founders, logged) deletes, under `test/`:
  - the files;
  - `test/entries`, `test/identities`, `test/claims` and `test/mail`.

  It keeps `test/tally`, so a T- number is never given twice, because Resend remembers an idempotency key for a day. It goes in batches of 30 files and answers `more` for the rest.
- **The bucket check** records only the permission names granted and missing. It never records
  or prints any part of the service account, its address included.
  - **The Functions need:** list, get, create, delete.
  - **The workflow needs:** list, get, delete.

## Judging (FTO-3.x)

The judging-room mock Ikenna approved on 10 Dec 2026 is the source of truth for the whole judging
build: its layouts, its words and its behaviour. It is never committed, and its samples never ship.
Its rulings (9 and 10 Dec): scores are whole numbers 1–10, due Sun 24 Jan (round one), Thu 18 Feb
(round two), Thu 18 Mar (round three rankings); judges read on the site only, except a PDF bearing the
judge's name for round three; every score stays sealed until its round closes, from founders too;
round one has two judges an entry, and a third where the two scores are five or more apart; a tie at
25th goes to a third reading, and the panel votes on any tie that leaves, and on ties at 10th and 5th;
every entry is in the same reading view and type, cut at the nearest paragraph end.

### Rulings for FTO-3.1 (Ikenna, 10 Dec 2026)

| | ruling |
|---|---|
| 1 | **Reading copies** keep paragraphs, chapter headings, italics, bold and scene breaks, and drop fonts, images, headers, footers and page numbers, so every entry reads the same. |
| 2 | Where the names keeper takes a name out, the judges' copy reads **"[name removed]"**. |
| 3 | She can also take out a **whole paragraph** that would give the writer away (a dedication, acknowledgements); it reads **"[passage removed]"**. |
| 4 | The admin list shows each entry's **word count from its reading copy**, beside the writer's own. |
| 5 | A file with **no readable text**, such as a scanned PDF, is turned away at the form: "We can’t read any text in this file. Send it as a .docx, or as a PDF saved from your writing software rather than scanned." |

### Ruling for FTO-3.6 (Ikenna)

| | ruling |
|---|---|
| 48 | Where the names keeper takes out an email, a link or an @handle, the judges' copy reads **"[email removed]"**, **"[link removed]"** or **"[handle removed]"**, as a name reads "[name removed]". |

### Ruling for FTO-6 (Ikenna, 29 Dec 2026)

| | ruling |
|---|---|
| 79 | A line the writer centred stays centred in the judges' copy. |

### Reading copies (FTO-3.1)

- **Made by the scheduled job, under Node, never in a Function**: the job can take as long as a copy
  needs, a request can't, and the parsers (pdf.js) are Node code. (FTO-3.1 wrote "10 ms of CPU on the
  free plan" here. That was wrong: **the Cloudflare account has been on Workers Paid since 18 November
  2026**, with 30 seconds of CPU a request by default and 10,000 subrequests. FTO-3.1's timings are
  well inside it. The 45-subrequest budgets of account deletion stay as they are. Memory is the limit
  that bites: 128 MB an isolate on every plan; FTO-3.2's report has the numbers.) `scripts/fifty-to-one/housekeeping.mjs`
  runs `runReadingCopies` every 15 minutes, after the housekeeping: at most four copies a tick, for
  every real and test entry with none (or whose manuscript changed), never for a void (withdrawn) or
  ineligible one. Conversion: `scripts/fifty-to-one/reading-copy.mjs`.
- **From Word:** the text as Word shows it. Field results are kept (a name in a field still reaches
  the check), field codes dropped; tracked insertions kept, deletions and moves-from dropped; hidden
  text dropped; comments, headers and footers are other parts and never read; text in text boxes
  kept once; footnotes and endnotes are left out and **counted** (the list says "N footnotes left out
  of it"). Headings: a heading or title style ("Heading" exactly, Pages' own name, included), an outline
  level from 0 to 8 on the paragraph or its style (inherited), or a short line that reads as one. **Level 9
  is body text** (ISO/IEC 29500-1, 17.3.1.20); Pages writes it on every body style.
- **The safety net (FTO-6),** Word and PDF alike: a heading by style or size is at most 40 words; and in a
  copy of 1,000 words or more, a style that holds more than a tenth of the words isn't a heading style, and a
  PDF's large lines aren't headings if together they hold that much. A line that reads as a heading still is.
- **Centred lines (ruling 79)** carry `c: true` and are drawn centred in the judging room and in "Read the
  whole copy". 40 words or fewer; none at all where the centred paragraphs hold more than a tenth of a copy of
  1,000 words or more. Word: `w:jc` "center", the paragraph's own or its style's. PDF: a line set in from both
  margins by a tenth of the text's width or more, the two insets equal to within half the body size.
- **From PDF** (pdf.js 5.5.207, the legacy Node build, pinned exact, a dev dependency; its optional
  canvas is held to the covers' 1.0.6 by an override, so no second native canvas is installed):
  lines rebuilt by position, paragraphs by indent, a wider gap or a short last line; running headers
  and footers (the same words, numbers aside, at the same height on at least 30% of pages, three at
  least) and page numbers in the top and bottom bands removed; end-of-line hyphens before a
  lower-case letter rejoined; italic and bold from the font's own name (or a slanted text matrix).
- **The synopsis** comes with it as written. The copy's words are counted with `countWords`, as the
  synopsis is.
- **Where:** `copies/{no}/copy-{gen}.json` and `copies/{no}/hits-{gen}.json` in the entries bucket
  (`test/copies/{T-nnn}/` for test entries), written **create-only** through the guard's manifest mode
  (FTO-3.1 extended it: deletes, and creates of objects that don't exist yet; never an overwrite or a
  re-label), and the record `fifty_to_one/copies/{no}` (`app/lib/fiftyToOneJudging.js` has the shapes).
- **A copy that can't be made** is recorded by code (`no_text`, `docx_unreadable`, `pdf_unreadable`,
  `download_failed`, `convert_failed`), and the admin list says so, for the team to decide.
- **Making a copy again (FTO-6)**, when one came out wrong: `scripts/fifty-to-one/remake-copy.mjs`. An entry
  can't be sent twice, so this never touches the entry. `--check` (read-only) prints every copy in numbers and
  marks any with headings over a tenth of the words, a paragraph over 1,500 words, fewer than one paragraph to
  400 words, or letters set apart. `--entry <number>` is a dry run, with the counts before and after and whether
  every paragraph's words are the same; `--apply` writes the new copy and hits under new names, then the records
  in one guarded update (the names check's version raised by one), then deletes the old files. The scheduled job
  writes the judges' copy on its next run; until it has, the entry has none. Run it between two of the job's runs.
  **The names keeper's work stands** if every paragraph's words are unchanged: her choices on hits still there,
  the passages she took out, and her clearing if nothing is left unsettled. Otherwise the copy goes back on her
  list; if any words changed, all of it does. Refused: a withdrawn, ineligible or unknown entry, and a real entry
  already in a round unless no words change and the clearing stands.
- **Removed** with the entry: a withdrawal and an account deletion delete the copy, its hits and any
  judges' copy, and the copy and names-check records; "Delete test entries" takes `test/copies/` and the
  test records; the 8 May run's plan includes every copy object, and its database half deletes the
  copy and names-check records but the winner's.
- **The job's logs are public:** it prints counts and its own codes only (`[fifty-to-one-copies] APPLY
  made=… failed=… judges=… withdrawn=… waiting=… codes=…`). The console is silenced while a parser runs,
  and a failure is a code, never a parser's message. `tests/fifty-to-one/copies.emulator.test.mjs`
  runs the job and fails on any other line.

### The names check (FTO-3.1; part 5 of the mock)

- **The search** (`scripts/fifty-to-one/names-check.mjs`), in each copy and its synopsis: the writer's
  full name, pen name, a first-and-last form of a longer name ("Ada Nwosu" for "Ada Q. Nwosu"), and
  each part of two letters or more (an initial alone is never searched); ignoring case; whole words;
  possessives included (Nwosu's, Nwosu’s, Jones', Nwosus'). A character who shares the name is a hit
  too. **However it's written (FTO-6):** both sides are compared in lower case with accents and marks off,
  every apostrophe alike (and one in a name may be missing on the page), hooked and barred letters as their
  plain ones (ɓ ɗ ƙ ƴ ŋ ɛ ɔ ø ł đ ı), soft hyphens and zero-width characters left out; a hit's place and words
  are still the copy's own. A name in **letters set apart** ("A D A N W O S U") is found too: in a run of four
  or more words of one or two letters, three quarters of them single letters at least, the whole name is
  looked for first, then its parts in what's left. Each hit shows six words either side and where it is: the **title page** (before the first
  chapter heading) or **PAGE n**, counted at 300 words a page, or the **synopsis**.
- **Emails, links and @handles** (FTO-3.6), found by the same search in each copy and its synopsis:
  email addresses; links (http and https addresses, www. addresses, and bare domains such as
  name.co.uk, under a fixed list of endings so ordinary prose with a missed space isn't a link); and
  @handles (an @ and 2 to 30 letters, digits, dots or underscores, not part of an email). GIFT-6 (25 Dec
  2026) added the endings **ee, be, gl, social, edu, gov and eu** (linktr.ee, youtu.be, goo.gl,
  bsky.social); **in** and **it** are left out as English words. The endings that are also English
  words (**be, me, so, to**) count only in lower case, as real addresses are written, so a missed space
  before a capital ("came.Be") stays prose; every other ending matches in any case. A full stop,
  comma, colon or closing quote after a link or handle isn't part of it. The writer's name inside an
  email, link or handle is found **once**, as the contact. A contact hit carries `kind` (`email`,
  `link`, `handle`) in the hits file; a name hit has none, and carries `name` instead.
- **Grouped by word** (FTO-3.6, `app/lib/fiftyToOneNames.js`): the hits sit under the word they
  matched (the hit records it as `name`, FTO-6), headed with the word and its count ("Nwosu · 12"), in this order: the full name, the pen
  name, the first-and-last form, then each part (the full name's, then the pen name's); then
  **"Emails, links and handles · n"**. A possessive goes under its word. Inside a group the hits are in
  reading order: the title page, then PAGE n, then the synopsis, each with its six words either side
  and its place. Every hit keeps its own actions; **nothing is decided for a whole group**, and the
  progress line counts every hit in every group.
- **For the names keeper only** (`POST /api/fifty-to-one/names-check`; founders 403): "Take it out",
  "Not the writer’s name", "Undo"; "Read the whole copy" with "Take this paragraph out" (ruling 3);
  "Clear for the judges" once every hit is settled, contacts included, with the progress line ("41 of 47 cleared");
  "Reopen" at any time. Every view of names, and every read of a copy, is logged.
- **Decisions** live in `fifty_to_one/names_check/{no}` (`decisions`, `passages`, `version`,
  `cleared`); the hits themselves, with their surrounding words, live only in the bucket (entry text
  never enters the database or its backups). Decisions are refused on a cleared copy.
- **The judges' copy:** on clearing, the job writes `copies/{no}/judges-v{version}.json`: every name
  taken out reads "[name removed]", every email, link or handle "[email removed]", "[link removed]" or
  "[handle removed]" (ruling 48), every passage "[passage removed]", and the cuts at the first 5,000
  and 15,000 words, each at the nearest paragraph end (a tie goes to the later end). **The judging
  build reads only this file**, and only while the copy is cleared. Reopening deletes it at once; a
  reopen that lands while the job writes makes the job delete what it just wrote.
- **Founders** see each copy's state on the list (not made yet, couldn't be made, to check, cleared)
  and its word count; never a name, and never an email, link or handle.
- **Copies made before FTO-3.6** keep the hits they were made with: the job finds hits once, when it
  makes a copy, and makes one again only when the manuscript changes. A test copy cleared before
  FTO-3.6 stays cleared, and its judges' copy stays as written. No real entry existed then.

### Real word counts (ruling 4) and the door check (ruling 5)

- The list, for founders and the keeper: "72,000 words, the writer’s count · 71,834 in the reading
  copy", each flagged when outside 40,000–100,000.
- The door check runs in the entry Function and the form alike (`checkManuscript`), decided from the
  file's structure: a PDF whose structure and object streams name no `/Type /Font`; a Word document
  part with fewer than 100 letters in its `<w:t>` text, read a chunk at a time from its start and
  never past 256 KB (a part still going there passes).

### Rulings for FTO-3.2 (Ikenna, 10 Dec 2026)

| | ruling |
|---|---|
| — | **Round one opens** when a founder presses "Open round one": from 00:00 on Friday 15 January, and only once every standing entry is ruled eligible and its copy cleared. |
| — | **A judge who hasn't scored their whole pile by the deadline:** a founder can hand what's left to the least busy judges. |
| — | **The reading view blocks copying, printing and right-clicking**, on top of the judge's name across every page. |
| — | **Judges never see each other's scores.** Once a round closes, founders see every judge's own scores, entry by entry, as well as the totals (Ikenna will use them to choose future judges). |
| — | **The Cloudflare account is on Workers Paid since 18 November 2026** (30 s of CPU a request by default, 10,000 subrequests), not the free plan as FTO-3.1 wrote. The 45-subrequest budgets stay as they are. The limit that bites is **memory: 128 MB an isolate** on every plan (FTO-3.2's report). |

### Round one (FTO-3.2; parts 1, 2 and 4 of the mock)

Rules: `app/lib/fiftyToOneRounds.js`. The judges' Function: `functions/api/fifty-to-one/judging.js`;
the founders': `functions/api/fifty-to-one/rounds.js`. The room: `/fifty-to-one/judging` (noindex); the
founders' view: "Judging" on `/admin/fifty-to-one`.

- **Judges:** a founder grants access by the email of a Calvary account with a confirmed email, and
  types the name the panel uses (it goes across every page they read). Only the uid is kept:
  `fifty_to_one/judges/{uid}` = `{ name, grantedAt, grantedBy, welcomeAt? }` (`welcomeAt`: FTO-3.5). Founders can be judges; the names
  keeper can't be one, and a judge can't be made names keeper (rule 8.2), either way round. Grants and
  removals are logged; a judge holding entries still to score can't be removed (hand them over first).
- **Opening** (founders): from 00:00 Fri 15 Jan, three judges at least, every standing entry eligible
  and its judges' copy cleared and current. **The share-out:** each entry to two judges, spread over
  every pair of judges as evenly as the count allows: the pair with the fewest entries so far, then the
  lightest pair of judges, then the panel's order (granted order). 50 entries, five judges: ten pairs
  of five, 20 entries each; 43: 17–18 each; 37: 14–15. Kept whole in `rounds/one/shareOut`.
- **The pile** (part 1): third reads first (gold), then still to score ("Scored 7, not submitted yet",
  "Opened, not scored yet", "Not opened yet"), then scored ("Your score: 8", "Look again"). Each judge
  sees only their own pile, by entry number and title; anything else is refused (403 `not_yours`).
- **What's holding a round up (FTO-6).** Under a grey Open button, in both rounds, the Judging panel names the
  entries by number, never a title or a name: "Still to be ruled eligible: T-001, T-002 and T-005.", "Still to be
  cleared by the names keeper: T-004.", "Cleared, and ready for the judges within 15 minutes: T-006." Ten numbers
  at most, then "and 14 more" (`heldUpBy`, rounds.js). The panel reads its state again, for the round on screen,
  after a ruling, a withdrawal or a deletion in the lists below it, and when the tab comes back into view.
- **Questions (FTO-6).** The judging room and `/admin/fifty-to-one` ask on the page, never in a browser pop-up:
  iOS Safari shows no `confirm()` after a swipe back on a page that uses `history.pushState`, and answers no.
  One shared question, `app/components/useQuestion.js`, a native `<dialog>`: "Submit 7" and "Not yet"; "Step aside"
  and "Keep reading"; on the admin page, the pressed button's own words and "Not now". A no, Escape, a press outside
  or going back sends nothing. `tests/fifty-to-one/ask.spec.mjs` runs it in Chromium and WebKit with `confirm()`
  answering no; `tests/ci/fifty-to-one-questions.test.mjs` keeps pop-ups out.
- **Reading** (part 2): the judges' copy only, and only while it is cleared and current
  (`copies.judges.version` = `names_check.version`); round one sends the synopsis and the paragraphs up
  to the 5,000-word cut, never more, ending "The first 5,000 words end here.". The judge's name and
  the entry number run faint down the whole page, at any length: one turned line every 70px, counted from the
  page's measured height and again whenever that changes (FTO-6; `npm run test:fto:watermark` judges it from
  screenshots, in Chromium and WebKit). **Blocked:** copying and cutting, the right-click menu,
  selecting, dragging, and printing (a blank page).
- **Scoring:** a whole number 1–10, saved as it's picked; the private note saved as it's typed
  ("Saved at 21:14"), for the judge alone until the final; "Submit your score" locks both.
  `rounds/one/scores/{no}/{uid}` = `{ score, note, savedAt, openedAt, submittedAt }`.
- **"I recognise this entry"** (rule 8.7): before submitting; the assignment is marked `steppedAside`
  (kept as the record) and the entry goes to the least busy judge who doesn't hold and never held it.
  Logged.
- **The least busy judge:** the fewest entries still to score, then the fewest in all, then the panel's
  order.
- **Third reads** (rule 8.3): when an entry's two first scores are in and five or more apart, the least
  busy judge who hasn't read it gets it, at the top of their pile, due Tuesday 26 January (the mock's
  date). A create-only lock (`rounds/one/thirds/{no}`) makes it once only.
- **Sealed:** while the round is open the founders see only each judge's progress (scored, third reads
  waiting or done, last in), never a score or a note. Judges never see another judge's score.
- **After the deadline** (00:00 Mon 25 Jan) a founder can hand a judge's unscored entries to the least
  busy judges not on them. Logged.
- **An entry ruled ineligible or withdrawn** after the round opens leaves every pile, and its scores
  don't count (the round reads "in the running" live: standing and not ineligible).
- **Closing** (founders): from 00:00 Mon 25 Jan, once every score and third read is in. Each entry's
  mark is the average of its two or three scores, compared exactly (as fractions), and **shown to two
  decimals** ("7.67", "7.50", "8.00"; FTO-3.6, `markText`), in round one's and round two's results and
  the test round's, worked out from the stored sum and count; places and the cuts come from the
  fractions, never from the shown figure. The 25 highest make
  the longlist. **A tie at 25th** (rule 8.3): each tied entry with only two scores goes to the least busy
  judge who hasn't read it (`kind: 'tie'`), the round shows "settling", and closing again once they are in
  settles the cut; a tie still across it is marked **"Tie: panel votes"**. The result (`rounds/one/result`):
  every entry's scores by judge, its mark, place ("22=") and result, the longlist and the panel tie; the
  longlisted entries get `entries/{no}/result = { stage: 'longlist', published: false }` for round two
  and the announcements. Founders see it all, with every judge's own scores; judges see none of it.
- **The test round:** the same, under `fifty_to_one/test/` with test entries and test judges, no dates,
  kept wholly apart. "Delete test entries" removes the test round (the test panel stays).
- **Not built:** round three, the announcements, the final. The note stays sealed: no one but its judge
  sees it yet. ("Remind those still reading" was built in FTO-3.5, below; round two in FTO-4.1.)

### Round two, 25 to ten (FTO-4.1; rules 8.4 and 8.7; approved by Ikenna, 10 Dec 2026)

Round two reuses round one's room, admin and emails, with its own numbers, dates and the few lines
Ikenna approved. Rules: `app/lib/fiftyToOneRounds.js` (`ROUND_TWO`, `roundTwoPiles`, `everyEntryHas`,
the panel helpers); the same two Functions (`round: 'two'` on the founders' actions); the record
`rounds/two` = `{ state, openedAt, openedBy, mail, entries: { no: true }, judges, piles, scores,
reminders, closedAt, result }`, the shapes as round one's. Tests: `tests/fifty-to-one/round-two.emulator.test.mjs`,
`tests/ci/fifty-to-one-rounds.test.mjs`, `tests/ci/fifty-to-one-judge-mail.test.mjs`, and the browser
test in `form.spec.mjs`.

- **Opening** ("Open round two", founders): from 00:00 Fri 29 Jan (the test round: any time), once
  **round one's result is final** (closed, and any tie at 25th settled by the panel, below), three
  judges at least, and every longlisted entry still in the running has its judges' copy **cleared and
  current**. Every judge on the panel gets every longlisted entry: the synopsis and the first 15,000
  words (the existing cut), scored 1 to 10, due 23:59 London time on Thursday 18 February. **A judge who
  stepped aside on an entry in round one never gets it** (here or in round three: `steppedAsideIn`). A
  hand-over in round one is not a step-aside. A longlisted entry withdrawn or ruled ineligible before
  round two opens is left out (no blocker); one that leaves during it leaves every pile.
- **The room** shows round two once it is open: "Round two"; "Your 25 entries: the synopsis and the
  first 15,000 words of each. Scores are due by 23:59 London time on Thursday 18 February." (their own
  count); "ROUND TWO · DUE THURSDAY 18 FEBRUARY"; "F2O-017 · ROUND TWO"; "The first 15,000 words end
  here."; and the step-aside line "If you know who wrote it, or you’ve read it before, step aside, and
  its mark comes from the other judges alone." A closed round takes no more saves or scores.
- **Stepping aside** (rule 8.7) brings **no replacement**: the assignment is marked `steppedAside`, the
  entry leaves the judge's pile, and its mark comes from the other judges. No third readings, no
  hand-overs.
- **Marks:** the average of the scores from the judges who scored it, compared exactly (fractions), as
  round one's. The ten highest make the shortlist; **a tie across 10th goes straight to the panel**.
- **Closing** ("Close round two"): from 00:00 Fri 19 Feb, once every judge has scored every entry they
  haven't stepped aside on. If a judge hasn't finished, a founder can still close **with the scores that
  are in**, as long as **every entry has at least three**; otherwise it waits (`too_few_scores`). The
  result (`rounds/two/result`): every entry's scores by judge, its mark, place and result,
  `shortlist`, `panel`, `withScoresIn`. The ten get `entries/{no}/result = { stage: 'shortlist',
  published: false }`. An entry every judge stepped aside on has no mark and is out. Founders see every
  judge's own scores; judges see none of it.
- **The admin**, as round one's: each judge's progress while sealed, last reminded, "Remind those still
  reading", "Close round two" with the three-score rule, and the result **around the cut (places 8 to
  12)**, with any tie across it, "Show all", the panel's record and every judge's own scores.
- **A judge holding round-two entries still to score can't be removed** until round two closes.

### The panel's ties (FTO-4.1)

A tie still across a cut (round one's at 25th after its third readings, round two's at 10th, and round
three's at 5th when it is built) is marked **"Tie: panel votes"**. The panel votes off the site; a
founder records its choice under the result in the admin ("Record the panel’s choice": tick exactly as
many of the tied entries as there are places left). `rounds/{id}/result/panelChoice` = `{ nos, by, at }`,
created once; the result then settles: the chosen join the list (`longlist` / `shortlist`), each tied
row becomes `longlist`/`shortlist` or `out` with `byPanel: true`, and the chosen get their
`entries/{no}/result`. A result is **final** once closed with no tie, or once the panel's choice is
recorded (`resultFinal`); round two opens only on a final round one. A retry of the same choice finishes
settling; any other choice is refused (`recorded`). Logged (`round:panel`, `round_two:panel`).

### The judges' emails (FTO-3.5; the mock approved 10 Dec 2026)

Words and layouts: `app/lib/fiftyToOneJudgeMail.js`, word for word from the mock. Sending:
`functions/api/fifty-to-one/_judgeMail.js`. Tests: `tests/ci/fifty-to-one-judge-mail.test.mjs` (every
subject and line pinned) and `tests/fifty-to-one/judge-mail.emulator.test.mjs` (every trigger, for real).

**Ikenna's rulings (10 Dec 2026).** (1) These emails and no others: the welcome; round one is open; an
entry added (a third reading, a tie reading, from another judge's pile); the reminder, automatic and by
hand; round one is closed. (2) Automatic reminders at 09:00 London on Thursday 21 and Sunday 24
January, and at 09:00 on the day any later reading is due; "Remind those still reading" reaches each
judge at most once every 12 hours. (3) Entries handed over after the deadline are due Tuesday 26
January, like third readings; tie readings Wednesday 27 January; every due time is 23:59 London time,
with "If you’re in Nigeria, that’s 00:59 the next morning." (4) Entries by number only: never a title,
a writer's name or any text from an entry. (5) The wording as drawn.

| email | when | to |
|---|---|---|
| Welcome | a founder grants access; for a judge granted before FTO-3.5, only when a founder presses **Send the welcome** beside them (shown until one has gone) | that judge |
| Round one is open | a founder presses **Open round one** | each judge with a pile, with their own count |
| An entry added | a third reading (due Tue 26 Jan); a tie reading (Wed 27 Jan); a step-aside (Sun 24 Jan, or Tue 26 Jan once past the deadline); a founder's hand-over (Tue 26 Jan). Entries that reach a judge together go in one email | the judge it goes to |
| Reminder | the first mail tick from 09:00 London on Thu 21 and Sun 24 Jan, to every judge with entries still to score; and from 09:00 on the day any other reading is due, to the judge who still has it. Real round only | one email per judge, covering everything they still have to score, each with its due date |
| Reminder, by hand | **Remind those still reading**, at once; each judge at most once every 12 hours (counting every reminder). The admin shows who it would reach and when each was last reminded | judges with entries still to score |

**No judge gets two reminders within 12 hours** (FTO-3.5b), automatic or by hand, whichever comes
first: the 09:00 reminder skips a judge reminded in the 12 hours before 09:00 (or since), and the
button counts every reminder.

**A hand-over keeps a reading's kind** (FTO-3.5b): a third or tie reading handed over stays a third or
tie reading (it counts as that reading, keeps its date and its place at the top of the pile, and its
lock moves with it), and its new judge gets the third-reading email. Anything else handed over is due
Tuesday 26 January.
| Round one is closed | the round's result is final (after any tie readings) | every judge on the panel |

- **The deploy sends nothing.** A welcome needs `judges/{uid}/welcomeAt`, written by a grant or by "Send
  the welcome"; everything else needs `mail: true` on the round, written when it opens. A round opened,
  or a judge granted, before FTO-3.5 has neither.
- **Once each** (the entrant emails' path): each email has a key (`welcome_{uid}_{welcomeAt}`,
  `open_{uid}_{openedAt}`, `added_{uid}_{at}_{reading|moved}`, `remind_{uid}_{YYYY-MM-DD}` or `remind_{uid}_h{at}`,
  `closed_{uid}_{closedAt}`), claimed create-only in `fifty_to_one/judge_mail/{key}` (the test round:
  `test/judge_mail/`), and Resend's idempotency key is `fifty-to-one-judge-<key>` (`-test-` in the test
  round) for every attempt. The action sends at once (`waitUntil`); the mail tick, every 15 minutes,
  sends what the clock made due and retries what didn't go: six attempts or 23 hours, then `gave_up`
  (a given-up welcome brings the button back).
- **Planned from the round as it stands**, every time: nothing goes to a judge no longer on the panel,
  or about an entry that has left the round or that the judge has already scored. A claimed email that
  stops being due is closed `void`. Anything not sent within 23 hours of its moment is dropped.
- **The address** is read from the judge's account at send time; the ledger keeps the uid. Logs print
  counts only (`judges: planned= due= sent= failed= gaveUp= void= raced=`).
- `rounds/one/reminders/{uid}` = the time of a founder's last "Remind those still reading" for that
  judge (compare-and-swap, so two presses can't both send).
- **The pile shows the same due dates** as the emails, tie readings and hand-overs included.
- **Ikenna's wording rulings (10 Dec, FTO-3.5b):** a judge who has scored none: "A reminder that round
  one’s scores are due soon. All 20 of your entries are still to go."; every reminder about round-one
  entries opens with that first sentence, "one left" included; a count at the start of a heading is
  spelled out ("Fourteen entries still to score."), figures stay mid-sentence and in the box; several
  third readings together: "F2O-038 and F2O-040 need a third reading (rule 8.3). You’ll find them at
  the top of your pile." then "Their first two scores stay sealed, so read them just as you would any
  others." The box's plural label ENTRIES is still derived (`DERIVED_LINES`).

**The test round** sends the same emails to test judges only, each subject starting "[Test] ", with the
real round's dates and the room's link opening the test round. No automatic reminders (it has no
dates); the button works.

**Round two's emails (FTO-4.1, approved 10 Dec 2026)** are round one's, word for word, with round two's
numbers and dates and the kicker "FIFTY TO ONE · ROUND TWO": **open** ("Fifty to One: your round-two
entries are ready"; the first 15,000 words; YOUR PILE their own count; due Thursday 18 February, 23:59
London time, with the Nigeria line; the step-aside sentence ends "…and its mark will come from the other
judges alone."); **reminders** ("A reminder that round two’s scores are due soon. …"), automatic on the
first tick from 09:00 London on **Monday 15 and Thursday 18 February**, by hand with the same 12 hours
(counted across both rounds); **closed** ("Fifty to One: round two is closed — thank you"; "Round two is
closed."; "Thank you."; Friday 19 February · Round three opens, Thursday 25 February · The shortlist of
ten is announced, Thursday 18 March · Round-three rankings are due; then the round-three line). Round
two has no "entry added" email. Ledger keys: `two_open_…`, `two_remind_…`, `two_closed_…`. The closed
email goes when the round closes, as round one's does, a panel tie or not.
**Ikenna's ruling on round one (10 Dec):** a judge whose whole pile is one unscored entry gets "A
reminder that round one’s scores are due soon. Your one entry is still to go."

#### Seeing every email in the test round (Ikenna, on the live site)

No commands. Use a second Calvary account of your own (with a confirmed email) as a test judge, so the
emails arrive where you can read them, and have three test judges in all (the test round needs three).

1. Open **calvaryscribblings.co.uk/admin/fifty-to-one**, go to **Judging**, and press **Test round**.
2. **The welcome.** Under **The test panel**, type a name and the account's email and press **Make them
   a judge**. Within a minute that inbox has **[Test] You’re a Fifty to One judge**. For a test judge
   granted before this round, press **Send the welcome** beside them instead.
3. You need test entries cleared for the judges: turn test mode on, enter at least three times (see
   "The live trial" above), and have the names keeper clear each copy.
4. **Round one is open.** Press **Open round one**. Each test judge gets **[Test] Fifty to One: your
   round-one entries are ready**, with their own count. Its button opens the test room.
5. **An entry added, from another pile.** As a test judge, open the room from that email, read an entry
   and press **I recognise this entry**. The judge it goes to gets **[Test] Fifty to One: an entry for
   your pile (T-…)**.
6. **A third reading.** Have the two judges on one entry submit scores five or more apart (say 2 and
   9). The third judge gets **[Test] Fifty to One: a third reading for you (T-…)**.
7. **The reminder.** Back on the admin page, the progress table shows **Last reminded**; press
   **Remind those still reading**. Each judge with entries still to score gets **[Test] Fifty to One: …
   still to score**. Pressing again within 12 hours reaches nobody.
8. **From another pile, handed over.** Press **Hand over what’s left** beside a judge with unscored
   entries. Each judge who receives some gets one email for all of theirs.
9. **A tie reading** needs a tie at 25th place, so more than 25 test entries: skip it unless you want
   to see it. Its email reads like step 6, due Wednesday 27 January.
10. **Round one is closed.** Once every score is in, press **Close round one**. Every test judge gets
    **[Test] Fifty to One: round one is closed — thank you**.
11. Press **Delete test entries** when you're done. The test panel stays; its welcomes are not sent
    again.

#### Rehearsing round two in the test round (FTO-4.1)

The same test panel and test entries, after round one's steps above (skip step 11 until the end).

1. **Round one's result must be final.** After **Close round one**, if the result says the panel votes
   on a tie, tick the entries it chose under **Record the panel’s choice** and press it. The line "The
   panel’s choice: …, recorded by you on …" shows.
2. Press **Round two**, then **Open round two**. Each test judge gets **[Test] Fifty to One: your
   round-two entries are ready**, with their own count (every longlisted test entry, bar any they
   stepped aside on in round one).
3. As a test judge, open the room from that email: it reads **Round two**, the first 15,000 words, due
   Thursday 18 February. Press **I recognise this entry** on one: it leaves your pile, and nobody else
   gets it.
4. **The reminder.** Back on the admin, press **Remind those still reading**: each judge with entries
   still to score gets **[Test] … still to score**, opening "A reminder that round two’s scores are due
   soon." Again within 12 hours reaches nobody. There are no automatic reminders in the test round.
5. **Closing with a judge unfinished.** Leave one test judge's pile unscored and have the others score
   everything. With five test judges every entry then has three scores or more, and **Close round two**
   opens; with fewer, it waits until every judge has finished.
6. **Round two is closed.** Press **Close round two**. Every test judge gets **[Test] Fifty to One: round
   two is closed — thank you**. The result shows places 8 to 12 (**Show all** for every entry), with
   every judge's own scores. A tie at 10th needs more than ten test entries: if one shows, record the
   panel's choice as in step 1.
7. Press **Delete test entries** when you're done: it removes both test rounds.

## For the judging build (contract)

- **`fifty_to_one/entries/{entryNo}/result`** = `{ stage: 'longlist'|'shortlist'|'final'|'winner', published: boolean }`.
  The judging build fills it. `published` is true once the results naming that stage are public.
  Until the field exists, the 8 May run treats every title as unpublished and keeps none.
- **Ties** (rule 8.3): a tie at 25th goes to a **third reading**; the panel **votes** on any tie that
  leaves, and on ties at 10th and 5th. FTO-4.1 records the vote (`result.panelChoice`) and sets
  `stage: 'longlist'` or `'shortlist'` for the entries it chose.
- Judges never see a name: names come out before any judge sees an entry (rule 8.2), and real
  entries' files download for the names keeper only.

## The live trial (Ikenna, test mode)

**Run on 27 December 2026 by Ikenna and the names keeper, on the live site. Every step passed.**

| file | what happened |
|---|---|
| a real Pages `.docx` | went through |
| a writer's `.docx` from Google Drive | went through |
| a scanned PDF over 10 MB | turned away for its size, before the scan check ran (since FTO-5 the form says it's a scan) |
| a smaller scanned PDF | turned away as a scan |

**Still not proven with real files:** a PDF saved from Pages, a PDF saved from Google Docs, and a
`.docx` downloaded from Google Docs itself.

What the trial found: the admin page's buttons didn't move when pressed, and nothing said a save had
worked. FTO-4.2 fixed both ("The admin's buttons", under "The admin list").

The steps, as they were run:

Everything below is on the live site, before 00:00 on Tuesday 5 January. There are no commands to
run. Have three files ready: one saved from **Word** (`.docx`), one exported from **Pages** (File →
Export To → Word), and one downloaded from **Google Docs** (File → Download → Microsoft Word); and,
for step 7, a **scanned** PDF (a printed page photographed or scanned and saved as PDF).

**On your Mac**
1. Sign in at calvaryscribblings.co.uk and open **calvaryscribblings.co.uk/admin/fifty-to-one**.
   You see "Test mode, for your account: Off".
2. Press **Turn test mode on**. It says "On. The form shows for you on the live page…".
3. Open **calvaryscribblings.co.uk/fifty-to-one** and press the button at the top. The form
   opens for you alone (to everyone else the page still says entries open on 5 January).
4. Fill it in with the **Word** file and press **Send my entry**. You see your number,
   **T-001**, the title, and "We’ve emailed…". Within a minute an email arrives whose subject
   begins **[Test]**.
5. Back on the admin page, press **Let me enter again**. Repeat step 4 with the **Google Docs**
   file. You get **T-002**.

**On your phone**
6. Sign in on the phone, open **calvaryscribblings.co.uk/fifty-to-one**, and enter with the
   **Pages** export (from Files or iCloud Drive). You get **T-003** and the email. (Press **Let
   me enter again** on the admin page first if the form says you've already entered.)

**A scan, turned away**
7. On the form, choose a **scanned** PDF instead (a printed page you photographed or scanned and
   saved as PDF). The form says at once: "We can’t read any text in this file. Send it as a .docx, or
   as a PDF saved from your writing software rather than scanned." Nothing is sent.

**Back on the Mac: the admin page**
8. Reload **/admin/fifty-to-one**. Under **Test entries** you see T-001, T-002 and T-003, each
   marked **Test entry**, with title, time and country, and **no names**. Each shows **two word
   counts**: "… words, the writer’s count" (what you typed) and, within 15 minutes of the entry, "…
   in the reading copy" (counted from the file itself), each in red if outside 40,000–100,000. It
   also says "Reading copy to check for names" once the copy is made.
9. **Download** one: press **Download manuscript** on T-002. The file saves as
   `T-002-manuscript.docx` and opens in Word.
10. **Grant the names keeper**: in **The names keeper**, type her Calvary account's email and
   press **Grant access**. It says "Access granted on …, to the account ending …".
11. **Her view**: she signs in on her own device and opens **/admin/fifty-to-one**. She sees
    T-001 to T-003 **with** your full name, pen name and email, the eligibility controls and the
    download buttons, but no switch. (On real entries, from 5 January, only she can download:
    the founders' list shows no download button on them.)
12. **The names check (her page)**: above the list she sees **Clear the reading copies** and "0 of 3
    cleared". Each test entry shows every place your name appears: on the title page, "PAGE n, IN THE
    TEXT", or in the synopsis, with a few words either side. On each she presses **Take it out** or
    **Not the writer’s name** (**Undo** changes her mind). **Read the whole copy** shows the copy, and
    **Take this paragraph out** removes a dedication or acknowledgements. Once every place is settled,
    **Clear for the judges** works; the line then says "1 of 3 cleared". **Reopen** undoes it. Your
    own view shows only "Reading copy cleared for the judges", never a name.
13. **Mark one ineligible**: she (or you) sets T-003 to **Ineligible**, chooses a reason (for
    "Other", type a note), and presses **Save**. The row then says "Ineligible —" and the reason.
    "Entries standing" stays at 0: test entries never count.
14. **Email the writer**: on T-003, press **Email the writer**. The box shows the reason exactly as
    the writer will read it. (For "Other", type the number of the rule it breaks first, such as
    4.1: your note goes to the writer word for word, then that rule.) Press **Send the email**.
    Within a minute an email arrives on the phone whose subject is **[Test] About your Fifty to One
    entry: T-003**; the rule number in it opens that clause of the rules. The row now says
    "Ineligibility email sent …", and pressing again isn't offered.
15. **Withdraw one**: on T-002, press **Withdraw**. Type a *different* address first, press
    **Next**, then **Withdraw T-002**. It says "That isn’t the address this entry came from." and
    nothing changes. Now type the address you entered with (capitals don't matter), **Next**, and
    **Withdraw T-002**. The row turns grey: "Withdrawn: its files and the writer’s details are deleted…".
16. Press **Show the access log**. It lists the grant, her view, her names check (each view, each decision, the clearing), the eligibility change, the
    email, your download, the address that didn't match and the withdrawal, with times, and no
    email address.
17. **Delete the tests**: press **Delete test entries** under the test list and confirm. The list
    says "No test entries yet." Then press **Turn test mode off**. (If you forget, it all happens
    by itself at 00:00 on 5 January.)

## Owed before the rounds that need them

- **OWED, before the finalists are contacted (they're announced on 25 March 2027): a new address that
  only the names keeper reads.** The privacy note (SHARE-1, 28 Dec 2026) promises that only the one
  person who sees names sees a finalist's proof of age and identity, drafts and notes. Finalists send
  those documents there and nowhere else: never to contact@, which others read. They are deleted as
  soon as they've been checked.
- **Built in FTO-2.5:** the guard's manifest mode for this bucket (above, "Housekeeping").
- **Ruled 10 Dec, built in FTO-2.6:** what happens to the entry and identity records after 8 May (above).
- **Built in FTO-2.7:** the rules page, the privacy note, the privacy box, the ineligibility email; `RULES_VERSION` set.
- **The judging build** (its mock approved 10 Dec): fills `entries/{no}/result` (above); a judge who learns a writer's name steps aside on that entry (rule 8.7).
