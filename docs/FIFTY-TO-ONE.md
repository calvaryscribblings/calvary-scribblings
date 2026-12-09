# Fifty to One — the entry system's contract

The page (`/fifty-to-one`) shipped in FTO-1. This file is the contract for the entry system
(FTO-2): where every piece of an entry lives, who can reach it, and the rulings it rests on.
The plan and its reasoning are in `docs/ROUND-REPORTS.md` (FTO-2.0). Code: `app/lib/fiftyToOne.js`
(the window) and `app/lib/fiftyToOneEntry.js` (paths, limits, the field and file checks).

## Rulings (Ikenna, 8 Dec 2026)

| | ruling |
|---|---|
| F1 | The admin switch's "open" lifts the **clock**, never the cap. 50 standing entries is full, whatever the switch says; only "closed" outranks it. |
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
| — | **Names (9 Dec).** Writers' names go to ONE non-judging person, the **names keeper**, not the founders. A founder grants her by her account's email, and only founders grant or remove. Her name and email are never written into the repo, a report or a log. She sees the list with names and the eligibility controls; she can't work the switch or download. Every grant, removal and view of names is logged by uid and time. |
| — | **Founders (9 Dec)** see the same list without names: number, title, word count, time received, country, the email's state, eligibility, and synopsis and manuscript downloads. |
| — | **Eligibility (9 Dec)** uses the 12 reasons in the form mock's header, in that order; "Other" needs a note. Ineligible frees the place (F2); reopening after the latch stays by hand. |
| — | **Deletion (9 Dec).** The 8 May deletion may skip the guard's backup copy for the manuscripts bucket and keep a **manifest** (names, generations, MD5s) instead (FTO-2.5). |
| — | **The full rules** go up by Friday 18 December; their page comes in its own round when the text arrives. |

## The window

`heroState({ now, count, control, latched })` in `app/lib/fiftyToOne.js` is the one answer,
for the page and the server alike. Its order:

1. `control === 'closed'` → closed
2. `count >= 50` → full (F1)
3. `latched` → full (the latch)
4. `control === 'open'` → open
5. the clock: soon before 00:00 London on Tue 5 Jan 2027, open until 00:00 on Tue 12 Jan
   (entries count until 23:59:59 on Mon 11 Jan, ruling 66), closed after.

The entry Function calls it with its own clock and the database's tally and switch. Nothing a
browser sends decides whether an entry is accepted.

## The database

Every node below is `.read: false, .write: false` for every client, **founders included**
(`database.rules.json`; proved by `tests/fifty-to-one/rules.emulator.test.mjs`). Only the
Functions reach them, with the service account's token, which the rules do not bind.

| path | holds |
|---|---|
| `fifty_to_one/control` | `{ mode: 'auto'\|'open'\|'closed', latched, changedAt, changedBy }` |
| `fifty_to_one/tally` | `{ issued, standing }`: the last number given, and standing entries |
| `fifty_to_one/claims/{uid}` | `{ state: 'pending'\|'entered', at, entryNo? }`, one per account |
| `fifty_to_one/entries/{entryNo}` | the **anonymous** record: title, word count, received, country, file `{ object, generation, md5, size, type }`, synopsis `{ object, words }`, `rulesVersion`, consents, eligibility, state. **No uid, no name.** |
| `fifty_to_one/mail/{entryNo}` | the confirmation's exactly-once ledger |
| `fifty_to_one/test/…` | a founder's test entries, claims and identities (F10) |
| `fifty_to_one_identities/{entryNo}` | `{ uid, fullName, penName, email }`: the **only** join of a person to an entry |
| later: `fifty_to_one/judging/…` | allocations and scores, keyed by entry number (no migration) |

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
PDFs are drawn by macOS Quartz (26 real files above). Ikenna's trial run with real files from
both is the proof still owed.

## The endpoints (FTO-2.2)

- `GET /api/fifty-to-one/status` → `{ control: 'auto'|'open'|'closed', full }`, `no-store`;
  503 when it cannot read, and the button then follows the clock alone. Never a count (F9).
- `POST /api/fifty-to-one/admin` (founders, by uid on the server): `read` (the standing count,
  numbers issued, the switch, the latch, and the button's state by the server's clock), `set` a
  mode, `reopen` (clears the latch; refused while 50 stand). Writes are compare-and-swap on
  `fifty_to_one/control`.
- `/admin/fifty-to-one`: the count, the switch and the reopen button. The list, eligibility and
  downloads come in FTO-2.4.
- **The founder test flag moved to FTO-2.3.** `founder_preview/{uid}` accepts only `true` or
  `{ edition: true }`; a `fiftyToOne` child needs a rules change, and the flag is useless before
  the form exists.

## The entry (FTO-2.3)

- **`POST /api/fifty-to-one/enter`** (multipart: `entry` = the fields as JSON, `manuscript` = the
  file). In order:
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
- **`POST /api/fifty-to-one/me`**: the signed-in writer's email, whether it is verified, their
  test mode, and their entry.
- **`GET /api/fifty-to-one/status`** now also says whether the rules are published (`rules`).

### While the rules are unpublished

`RULES_VERSION` is `null`, so:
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

**Let me enter again** clears their test claim. **Clear test entries** (below the test list)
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
  from `Calvary Scribblings <FROM_EMAIL>`, `reply_to admin@`. Subject "Your Fifty to One entry:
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

## The admin list (FTO-2.4b)

`/admin/fifty-to-one` draws one of two views, and the Functions decide on the server who sees what:

| who | sees | does |
|---|---|---|
| a founder | every entry **without names**: number, title, word count, received, country, the email's state, eligibility; test entries in their own section | the switch, test mode, eligibility, downloads, the names keeper, the access log |
| the names keeper | the same list **with names**: full name, pen name, email | eligibility only |
| anyone else | "This page is for the competition team." | nothing |

- **`fifty_to_one/keepers/{uid}`** `{ grantedAt, grantedBy }`: one keeper at most.
  - The grant looks her account up by email on the server (Identity Toolkit, as admin), keeps the uid and drops the email.
  - It refuses a founder, a second keeper, or an unknown address.
- **`fifty_to_one/access_log/{push}`** `{ at, by, action, target? }`, recording:
  - `grant` and `remove` (the target is the keeper's uid);
  - `view_names`, on every list the keeper opens;
  - `eligibility:*` and `download:*` (the target is the entry number).

  Uids and times only. Founders see it with uids cut to their last six characters.
- **`POST /api/fifty-to-one/list`:** a founder's answer is built without reading the identities at all.
- **`POST /api/fifty-to-one/eligibility`:** a compare-and-swap on the entry's eligibility.
  - Ineligible gives the place back (standing − 1).
  - Back to pending or eligible takes it again (standing + 1), refused if 50 stand.
  - The latch is untouched.
  - Test entries never touch the tally.
- **`POST /api/fifty-to-one/download`:** founders only.
  - The object's generation must match the one recorded on arrival (409 if not).
  - A 60-second signed GCS URL whose `response-content-disposition` saves the file as `F2O-nnn-manuscript.docx` or `F2O-nnn-synopsis.txt`, never under the writer's own file name.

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
| 00:00 Thu 8 Apr 2027 | the winner is announced: an account deletion now **keeps** the winner's manuscript and synopsis | `_house.js` |
| 09:00 Mon 3 May 2027 | **the dry run** writes the plan: every object that goes, and the winner's two that stay, each with its generation and MD5. Nothing is deleted. The winner is fixed from here. | the script; admin page |
| 09:00 Sat 8 May 2027 | **the deletion**: exactly the plan, once, through the guard's manifest mode | the script |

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
- **What 8 May leaves, node by node:**
  - **Deleted:** every object in the bucket except the winner's two.
  - **Untouched, by the ruling ("leaves the identity and entry records alone for now"):**
    - `fifty_to_one/entries/*`, now pointing at objects that are gone;
    - `fifty_to_one_identities/*`;
    - `fifty_to_one/claims/*`, `mail/*`, `tally`, `control`, `keepers`, `access_log`, `winner`;
    - `housekeeping/*`, which holds the plan's object names, among them any staged upload's name, which carries a uid.

  Removing them is a later round's ruling.
- **An account deletion (F5)** is a step of `POST /api/account/delete` (`fiftyToOne`, before
  Auth).
  - **What goes:** the claim, the entry's files, its identity, its mail ledger, and the claim itself. The entry becomes `{ state: 'void', why: 'withdrawn' }`.
  - **The place:** a standing entry gives its place back once. The marker carries `place: 'owed'` until it's done, so a retry never frees it twice. The latch is untouched.
  - **The winner:** before 8 April, withdrawing the winner clears `winner` (logged). From 8 April the winner's two files stay, and the marker says `kept: 'winner'`.
  - **Staged uploads:** not looked for here. One exists only if a Function died mid-entry, and the sweep takes it within 24 hours.
  - **Cost:** 2 subrequests for an account that never entered. Today's heaviest reader now takes two calls, not one (44 of 45 were already in use), and the page makes the second call itself.
- **Clear test entries** (founders, logged) deletes, under `test/`:
  - the files;
  - `test/entries`, `test/identities`, `test/claims` and `test/mail`.

  It keeps `test/tally`, so a T- number is never given twice, because Resend remembers an idempotency key for a day. It goes in batches of 30 files and answers `more` for the rest.
- **The bucket check** records only the permission names granted and missing. It never records
  or prints any part of the service account, its address included.
  - **The Functions need:** list, get, create, delete.
  - **The workflow needs:** list, get, delete.

## The live trial (Ikenna, test mode)

Everything below is on the live site, before 00:00 on Tuesday 5 January. There are no commands to
run. Have three files ready: one saved from **Word** (`.docx`), one exported from **Pages** (File →
Export To → Word), and one downloaded from **Google Docs** (File → Download → Microsoft Word).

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

**Back on the Mac: the admin page**
7. Reload **/admin/fifty-to-one**. Under **Test entries** you see T-001, T-002 and T-003, each
   marked **Test entry**, with title, word count, time and country, and **no names**.
8. **Download** one: press **Download manuscript** on T-002. The file saves as
   `T-002-manuscript.docx` and opens in Word.
9. **Grant the names keeper**: in **The names keeper**, type her Calvary account's email and
   press **Grant access**. It says "Access granted on …, to the account ending …".
10. **Her view**: she signs in on her own device and opens **/admin/fifty-to-one**. She sees
    T-001 to T-003 **with** your full name, pen name and email, and the eligibility controls, but
    no downloads and no switch.
11. **Mark one ineligible**: she (or you) sets T-003 to **Ineligible**, chooses a reason (for
    "Other", type a note), and presses **Save**. The row then says "Ineligible —" and the reason.
    "Entries standing" stays at 0: test entries never count.
12. Press **Show the access log**. It lists the grant, her view, the eligibility change and your
    download, with times, and no email address.
13. **Clear the tests**: press **Clear test entries** under the test list and confirm. The list
    says "No test entries yet." Then press **Turn test mode off**. (If you forget, it all happens
    by itself at 00:00 on 5 January.)

## Owed before the rounds that need them

- **Built in FTO-2.5:** the guard's manifest mode for this bucket (above, "Housekeeping").
- **Later, by ruling:** what happens to the entry and identity records after 8 May.
- **When the rules are published:** `RULES_VERSION` takes their date, `/fifty-to-one/rules` and "Read the full rules" arrive.
