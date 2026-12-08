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

## Owed before the rounds that need them

- **FTO-2.5, deletion.** Ikenna's brief says deleting a manuscript leaves **no copy anywhere,
  including the backup bucket**. The bulk-write guard (`scripts/safety/guard.mjs`) copies every
  object it deletes into the backup bucket first, and CLAUDE.md says every production bulk write
  goes through it. The two meet only with a ruling: a guard mode for this bucket that keeps a
  manifest (names, generations, MD5s) instead of the bytes, named in `EXEMPT` in
  `scripts/safety/check.mjs` with its reason. FTO-2.5 asks for it.
- **FTO-2.3:** `RULES_VERSION` is set when the full rules are published at `/fifty-to-one/rules`.
