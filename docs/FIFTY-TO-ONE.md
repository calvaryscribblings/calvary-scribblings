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
- **The manuscript, by its content:**
  - **DOCX:** a ZIP with `[Content_Types].xml`, `word/document.xml` and the main document
    type. It is refused if it holds macros (`vbaProject.bin`, `vbaData.xml`, a
    `macroEnabled` type), ActiveX, embedded objects or an attached template, or if it is
    encrypted, Zip64, has more than 2,000 parts, or unpacks past 200 MB.
  - **PDF:** `%PDF-`, with no `/JavaScript`, `/JS`, `/Launch`, `/EmbeddedFile(s)`,
    `/RichMedia` or `/XFA`, looked for in the raw file and inside every compressed non-image
    stream (`#xx` escapes decoded). A compressed stream that will not open is refused.
  - **Refused outright:** `.doc` (OLE), and anything else.
  - **Size:** empty, or over 10 MB.
  - The browser's declared type must agree with the content.

## Owed before the rounds that need them

- **FTO-2.5, deletion.** Ikenna's brief says deleting a manuscript leaves **no copy anywhere,
  including the backup bucket**. The bulk-write guard (`scripts/safety/guard.mjs`) copies every
  object it deletes into the backup bucket first, and CLAUDE.md says every production bulk write
  goes through it. The two meet only with a ruling: a guard mode for this bucket that keeps a
  manifest (names, generations, MD5s) instead of the bytes, named in `EXEMPT` in
  `scripts/safety/check.mjs` with its reason. FTO-2.5 asks for it.
- **FTO-2.3:** `RULES_VERSION` is set when the full rules are published at `/fifty-to-one/rules`.
