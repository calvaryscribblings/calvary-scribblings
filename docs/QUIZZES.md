# Quizzes: the contract for Story Island

QUIZ-0 mapped the quiz system (28 Nov 2026). QUIZ-1 moved marking to the server. **This file is the
contract the app builds against: one endpoint, `POST /api/quiz`.** The website's quiz card uses the
same endpoint, the same way.

It carries no story text and no quiz content.

**The app does not write any quiz node.** It reads the questions, its own submission and its own
read-ledger entry. Everything else goes through the endpoint: the marking, the attempt, the points
and the edition score.

## 1. What unlocks a quiz

A story has a quiz when **all** of these hold. Otherwise the endpoint answers `404 not_found` and
the app shows no quiz.

| check | where |
|---|---|
| The story is live: it has an entry in `cms_stories_index/{slug}`. | `functions/api/quiz.js`, `servable()` |
| It is not retired (`cms_stories_retired/{slug}`). | same |
| It is not in the Book Reader collection (`readerMode` or `bookReader`); a bound book has no quiz. | same; `app/lib/readerCollection.js` |
| `cms_quizzes/{slug}` exists and has `approvedAt`. | same |

Whether the story is locked to the reader doesn't change this table. It decides whether their **read**
counts (below).

**The website's card follows the same table** (`app/components/QuizCard.js`). It draws nothing until an
approved quiz has been read, and, for a signed-in reader, until the read ledger and their submission
have both answered. So a story with no quiz, or a draft, shows no card and nothing to press.

- QUIZ-1 (`d283e507`, 29 Nov) moved marking to the server and dropped the card's two guard lines with
  the code around them. Every story then offered "Take the Quiz", and Begin on one without a quiz took
  the page down. QUIZ-3 (29 Dec) put them back; `tests/quiz/no-quiz.spec.mjs` holds them.
- A fault in the card stays in the card: its place says "This part didn’t load.", with Try again
  (`app/components/FaultBoundary.js`), and the story stays.
- On a phone (under 600 wide) a `/quizzes` row gives the title the width up to the pill, on up to two lines; then the
  writer; then one line with the category, the attempts and the Scribbles (ruling 94, WIN-4). From 600 up it is one row.
- `/quizzes` lists from `cms_stories_index`, plus each listed story's `quizMeta/attemptCount`. It never
  reads `cms_stories` whole. Since WIN-3 it opens with Home's programme banner whenever Home shows it
  (`app/components/ProgramBanner.js`), and a reader who isn't a member sees first the quizzes they can
  take (open to everyone now, or already taken by them), newest first, then "From the archive" and the
  rest. A member sees one list.

**The gate: a read that counts.** `storyReads/{slug}/{uid}` must exist (ruling, 28 Nov), and the read must
count (ruling 87, 29 Dec, WIN-3): **the story was open to everyone when the read was made, or this reader
can open the whole story now.** One function decides it for the server and the card, `readCounts()` in
`app/lib/quizAttempt.js`, on the site's own access rule (`grantFor`, `app/lib/storyAccess.js`).

- **Counts:** a read from before 30 September 2026, or from the story's free week; any read of a poem or
  a Spotlight; any read by a member, a day-pass holder or someone given the story, while they are one.
- **Doesn't:** a read made on the preview of a locked story. The entry is still written, and reads, read
  counts and analytics are unchanged.
- **An attempt already under way can always be finished**, whatever has happened to the story since.
- The entry's value is the time of the read (ms). The server settles the question from that and the
  story when it can. Only when it can't does it read the membership and the gift, as `/api/story` does;
  if those reads fail it answers `502 unavailable`, never `unread`.

- `/api/hit` writes that entry, and nothing else may. It claims it once the reader has really
  started the story: 12 seconds in the foreground or 25% scrolled on the story page, the first
  page turn in the reader. The app already calls `/api/hit` for every story it opens.
- `hardball` and `submit` refuse a reader without a read that counts: `403 unread`.
- `status` answers `read: false`, and `locked: true` when the story itself is locked to this reader.
  Locked: the card says "The quiz opens with the story.", with no button. Not locked, only unread: the
  card shows "Read the story first to unlock the quiz." and can listen to
  `storyReads/{slug}/{uid}` to open in place once `/api/hit` has claimed it.

## 2. Where a quiz comes from

| node | holds | who reads it |
|---|---|---|
| `cms_quizzes/{slug}` | `mode` (`'story'` or `'reader'`), `approvedAt`, `maxPoints`, `hardball {question, helperText}`, `mcqs[] {question, options[4]}`, `essays[] {question}` | anyone |
| `cms_quiz_answers/{slug}` | the answer key: `mcqs[] {correctAnswer, explanation}`, `hardball {keywords, minMatches}`, `essays[] {keywordPool, requiredMatches}` | founders and the server only |

- The app reads `cms_quizzes/{slug}` directly to draw the questions.
- RTDB may return `mcqs` and `essays` as objects keyed `"0"`, `"1"`…; read them by position.
- `helperText` is a hint shown under the hardball question.
- **Story mode has 10 multiple-choice questions and 1 essay** (ruling 103, 30 Dec 2026; it was 2). Reader
  mode has 15 and 3. Take the numbers from the record (`mcqs`, `essays`), never from this line. With one
  essay, the website's form drops the "Essay 1" label, because its heading already says "1 Essay".
- `cms_quiz_answers/{slug}/setAsideEssays` holds the essays ruling 103 took off, whole. Nothing reads it.
- One story's quiz was made with 15 questions. Ruling 105 (30 Dec 2026) cut it to its first ten, in their order. The
  other five are whole at `cms_quiz_answers/{slug}/setAsideQuestions`, which nothing reads either.
- Founders generate a quiz with `/api/generate-quiz`. They save and approve it in `/admin/quizzes`,
  which writes the two nodes split, in one update (`app/lib/quizSplit.js`).

## 3. The endpoint

```
POST /api/quiz
Authorization: Bearer <Firebase ID token>
Content-Type: application/json

{ "action": "status" | "hardball" | "submit" | "review", "slug": "<story slug>", … }
```

- **Identity** is the verified token's uid, and nothing in the body. A missing or invalid token is
  `401 unauthorised`.
- **`slug`** must match the slug pattern in `app/lib/ids.js` (lowercase words joined by hyphens, at
  most 128 characters). Otherwise the answer is `400`.
- **Every answer** is JSON with `Cache-Control: no-store`. An error looks like
  `{ "error": "<sentence a reader can see>", "code": "<code>" }`.

### `status`: where the reader stands

Request: `{ action: 'status', slug }`. No marker call, no limit charged.

```jsonc
{
  "ok": true,
  "mode": "story",              // or "reader": picks the tier table (§5)
  "read": true,                 // the gate (§1): a read that counts, or an attempt under way
  "locked": false,              // the story is locked to this reader, and no read of theirs counts (WIN-3)
  "submitted": true,            // an all-time submission exists (quiz_submissions/{uid}/{slug})
  "attempt": null,              // or { "stage": "hardball" | "main", "triesUsed": 0 | 1 }: an attempt in progress
  "canBegin": false,            // an attempt is in progress, or one is available
  "scores": { "allTime": false, "edition": null },   // what a new attempt would score (§5)
  "edition": null               // or { id, opensAt, closesAt, attempted, points }: the open edition, and the reader's own score in it
}
```

### `hardball`: one try at the comprehension check

Request: `{ action: 'hardball', slug, answer }`. `answer` is a non-empty string of at most 6,000
characters.

- **The first call starts an attempt**, if one is available (§5). The server counts the tries; a
  client never sends a try number.
- **The second try is marked more gently.** The server decides that, not the client.

| outcome | response |
|---|---|
| passed | `{ ok, passed: true, triesUsed: 1 \| 2, triesLeft: 0, stage: 'main' }` |
| failed, one try left | `{ ok, passed: false, triesUsed: 1, triesLeft: 1, stage: 'hardball' }` |
| failed twice: the attempt is over, saved, no points | `{ ok, passed: false, triesUsed: 2, triesLeft: 0, stage: 'failed', scored: { allTime, edition } }` |

### `submit`: the main questions

Request: `{ action: 'submit', slug, mcqAnswers, essayAnswers }`.

- `mcqAnswers` has one option index per question, in order, each a whole number inside that
  question's options. **Any beyond the quiz's own number of questions are dropped** before the check (ruling 105),
  so a page or an app opened while a quiz had fifteen can still submit after it has ten. Too few is refused.
- `essayAnswers` has one string per essay, at least 30 characters after trimming and at most 6,000.
  **Any answers beyond the quiz's own number of essays are dropped** before that check, and are neither
  marked nor saved (ruling 103), so a copy of the app that still shows two essays can submit. Too few is
  still refused (400 `bad_request`).
- It is allowed only after a passed hardball (`stage: 'main'`).

```jsonc
{
  "ok": true,
  "result": {
    "tier": "gold",             // "platinum" | "gold" | "silver" | "bronze" | null
    "label": "Gold",
    "pointsAwarded": 45,        // what this attempt is worth by the tier table
    "mcqScore": 9, "essayScore": 1, "totalPercent": 90.91,
    "attemptIndex": 1,          // the hardball try it passed on
    "evaluator": "claude-sonnet-4-6", "fallback": false, "fallbackReason": null,
    "essayEvals": [ { "score": 1, "reasoning": "…", "strengths": "…", "gaps": "…" } ]
  },
  "scored": { "allTime": true, "allTimePoints": 45, "edition": null, "editionPoints": 0 }
}
```

`result` carries everything the result animation draws. `scored` says where the points went (§5).

### `review`: the reader's own finished attempt

Request: `{ action: 'review', slug }`. It answers only for the reader's own **finished** attempt.

| finished how | response |
|---|---|
| hardball passed | `{ ok, hardballPassed: true, mcqs: [ { chosen, correct } ] }`, one per question, by index |
| hardball failed twice | `{ ok, hardballPassed: false, hardball: { question, keywords } }` |

The review answers `409` while an attempt is in progress (`in_progress`), and while an edition is
open and the reader still holds an edition attempt at this quiz (`edition_pending`).

**What `edition_pending` means.** An edition is open, and this reader could still start a scored
edition attempt at this quiz: they took it before the edition opened, or a founder reset their
edition attempt as our fault. The review would show the correct option for every question, and the
attempt it is about to score would then be marked against answers they had just been shown. So the
answers wait until the reader has used that edition attempt, or the edition closes. It is not an
error on the reader's side: the message says the answers show once they have taken this quiz for the
edition.

### Errors

| status | code | meaning | the app does |
|---|---|---|---|
| 400 | `bad_request` | a missing action, a bad slug, an empty answer, or answers that don't fit the quiz | fix the request; show `error` |
| 401 | `unauthorised` | no token, or one that didn't verify | sign the reader in |
| 403 | `unread` | no read that counts (§1) | the locked state; `status` says whether it is the story that is locked |
| 404 | `not_found` | no quiz for this story (§1) | show no quiz |
| 409 | `no_attempt` | no attempt available (§5) | the done state |
| 409 | `wrong_stage` | `submit` before the hardball is passed, or `hardball` after it | reload `status` |
| 409 | `busy` | another call of the reader's is being saved | retry in a moment |
| 409 | `stale` | the attempt changed while it was being marked | reload `status` |
| 409 | `in_progress`, `edition_pending`, `not_finished` | review not available (above) | no review |
| 429 | `rate_limited` | a marker cap was reached; `Retry-After` is set | wait, then retry |
| 503 | `marker_unavailable` | an edition is open and the marker failed. **Nothing was written and the try wasn't used.** | say so; the reader tries again |
| 503 | `limiter_unavailable` | the limiter couldn't count; the endpoint fails closed | retry later |
| 502 | `unavailable` | the database couldn't be read or written | retry |

### Limits and cost

- `hardball` and `submit` each charge the marker's caps before marking (`functions/api/_quizMarker.js`):
  - 12 a minute and 200 a day per reader;
  - site-wide, 1,000 a day, or **2,000 a day while an edition is open** (ruling, 28 Nov).
- `status` and `review` charge nothing.
- Each marker call is one Claude call (`claude-sonnet-4-6`, `max_tokens` 1,024) carrying the whole
  story. That is roughly $0.015–0.02 a call. A quiz makes up to three: two hardball tries and the
  essays.
- **One more try (WIN-2).** A dropped connection, a 408, a 409, a 429 or a 500 and above is asked once
  more, after what `retry-after` says (up to 5 seconds) or else 1 second. `x-should-retry` is followed
  when Claude sends it. A timeout, a spending limit and any other 4xx are not asked again. Both tries
  share one 45 seconds, and the second starts only with 15 of them left (chosen, not measured). The
  caps are charged once.
- **When marking stops, Ikenna gets an email (WIN-2)**, in an edition or out of one
  (`functions/api/_quizAlerts.js`, through the editors' alerts). It is sent in `waitUntil`, so the
  reader never waits for it and it can't change their answer.

  | reason | when | at most | what to do |
  |---|---|---|---|
  | credit | a 402, `billing_error`, `enforced_spend_limit_reached`, or a 400 about credit, billing or a spending or usage limit | one an hour | top up, or raise the limit, on the Billing page at platform.claude.com |
  | key | a 401 or a 403 | one an hour | replace the site's key |
  | busy | a 408, a 409, any other 429, a 500 and above, a timeout, a dropped connection | one an hour while an edition is open (ruling 90); one a day outside one | usually nothing |
  | other | anything else, an empty or malformed result, or no key set | one an hour | take the line in the email to the platform chat |

  The claims are at `ops/editor_alerts/quiz_marker/{reason}-{London date}[-{hour}]` (no hour for busy
  outside an edition). The email, the
  log and the record carry Claude's status, type and error code, never its message, a reader, a story,
  an answer or a key. A story whose text can't be read is our fault, not Claude's: it is logged and
  sends nothing.
- **The site-wide cap** emails once a day too (`quiz_marker_cap`). The cap's day is UTC, so marking
  starts again at 00:00 London time in winter and 01:00 in summer; the email works the time out.
  A reader's own cap sends nothing.

- **Calls to other services** (`SUBREQUEST_BUDGET`, 45): the busiest path is a member's hardball on a
  locked story, asked twice of Claude, at 38 (WIN-3). It was 35.

## 4. The reader's path, screen by screen

| screen | the app | the endpoint |
|---|---|---|
| card | A: signed out, so a sign-in call to action. B: `read` false, so "Read the story first to unlock the quiz.". L (WIN-3): the story is locked and no read counts, signed in or out, so B's look with "The quiz opens with the story." and no button; a quiz already taken shows D instead. C: `canBegin`, so "Begin Quiz". D: done, so the result and the review. "N readers have taken this" from `cms_stories/{slug}/quizMeta/attemptCount` once it is 5 or more. | `status`; `quiz_submissions/{uid}/{slug}` read directly for the result |
| guidelines | the tier table for the quiz's `mode` (§5) | `status`, to pick up a try already used |
| hardball | the question and `helperText`, two tries | `hardball` per try |
| main | every question answered, every essay at least 30 characters | none |
| scoring | "Scoring your answers…" | `submit` |
| error | `submit` failed with 5xx or a network error; Retry sends the same answers again (safe: nothing was written) | `submit` |
| animation | dial, tier, points, from `result` | none |
| card, D | the result and "Where you slipped" | `review` |

**How the card looks (WIN-4, rulings 93 and 95, 29 Dec).** Every word is at least 4.5:1 against the card in every
state, measured on the drawn pixels: labels white at .6, sentences cream at .8. States B and L are not faded; they
are quiet by their plain border and by having no button. The header, and the strip while a quiz is under way, carry
the gold ✦; B and L carry `LockIcon` in the same gold (#c9a84c). No emoji. "16 January" never splits.
`tests/quiz/win4.spec.mjs` holds it.

**Inside the quiz (WIN-4.2, ruling 101, 30 Dec).** The same floor and the same inks (`app/lib/quizInk.js`) on the check,
the questions, the result and `/quizzes`; a disabled button is exempt. What went wrong is written in #f87171. The result
"breathes" no lower than .9, and the light over "Marking your answers…" no lower than .6, for the same floor.

- **The strip,** under 600 wide: the ✦ and "Quiz in progress" on one line, and what is under way on one line under it,
  from the left edge of "Quiz in progress". From 600 up, one line, as it was.
- **The guidelines:** a line for each tier at every width, no dots. Cancel is as wide as Begin when it stands under it.
- **Who marks (108):** in the guidelines' foot, above Begin, where nothing scrolls: "Claude, an AI made by Anthropic,
  marks your written answers. It’s sent your answers and the story, never your name or account. By pressing Begin, you
  agree to that." At least 15px and 4.5:1, on both kinds of quiz and on an attempt for the edition. The request carries
  the story with its title and writer, the questions with their hints, and the answers; `marker-privacy.emulator.test.mjs`
  fails if it ever carries the reader's uid, name or email.
- `tests/quiz/win42.spec.mjs` holds these.

**The website's card waits** for the page's gate to answer for this reader, as it waits for the read, so
Begin Quiz never shows and then goes. While an edition is open it also asks `status` before it draws (and
draws without the edition's lines if there is no answer in 6 seconds). The words it adds are in §7.

## 5. The attempt rules

**One attempt per story** (all-time):

- It scores all-time points by the tier table. An attempt is the hardball (two tries), then the
  main questions. Two failed tries end it with no points.
- The tier comes from `totalPercent = (correct multiple choice + passed essays) / (questions + essays) × 100`:

  | tier | at least | story points | reader points |
  |---|---|---|---|
  | Platinum | 100% | 50 | 100 |
  | Gold | 90% | 45 | 90 |
  | Silver | 80% | 40 | 80 |
  | Bronze | 60% | 25 | 70 |
  | none | below 60% | 0 | 0 |

- A story's quiz is 11 marks, and the essay is one of them: none wrong is Platinum, one Gold, two Silver,
  three or four Bronze, five none. At 12 marks it was the same.
- A result earned while a quiz had two essays keeps its two answers, its `essayScore` and its points.

**Which reads open it:** §1. A quiz begun before the story locked can be finished after.

**While an edition is open** (an edition window, `app/lib/quizEditions.js`; rulings, 28 Nov):

- Everyone gets **one edition attempt at each approved quiz**, including quizzes they took before.
- A reader's first-ever attempt at a quiz scores both all-time and the edition.
- An attempt at a quiz the reader had already taken scores **for the edition only**, so all-time
  points are never paid twice.
- The marker never falls back to keyword matching. If it fails, even on its second try,
  `503 marker_unavailable`: nothing is written, the try (or the submission) isn't used, and Ikenna is
  emailed (§3, Limits and cost).
- The review of a quiz waits until the reader has used their edition attempt at it.

**Founder resets** (`/admin/quiz-resets`, `POST /api/admin/reset-attempt`). Every reset names a
fault, `ours` or `other`, and is logged in `quizResetLog` with who, when and the edition.

- A reset clears the all-time attempt, and the reader takes the quiz again from the hardball.
- **All-time points after a reset (ruling 1, Ikenna, 29 Nov).** After an **our-fault** reset the
  retake's points **replace** the earlier attempt's: the total moves by the difference, up or down.
  After **any other** reset the retake earns **no** all-time points; what was paid stands. Points are
  never paid twice. How:
  - The reset keeps what the submission had paid in `quiz_resets/{uid}/{slug}` =
    `{fault, at, by, prior: {pointsAwarded, submittedAt, paid?}}` before deleting it. A second reset
    before the retake carries `prior` forward, and its own fault rules.
  - The retake's write (one update, as always) pays the change: `points/{uid}/total` by the
    difference, with one history line `{type: 'quiz', amount: difference, description: "… (retake,
    replaces N)"}`. No change, no line. It deletes the reset record.
  - The retake's submission has `pointsAwarded` = what the quiz has paid all told, `paid` = the
    dated pieces that make it up, and `retake: {fault, priorPoints, change, resetAt}`. The audit
    (`scripts/leaderboard-audit.mjs`) counts each piece at its own date (`quizPointsInWindow`), so
    the total, the audit's quiz term and the `quiz` history lines agree.
  - A reset of an attempt that never finished (nothing paid) leaves nothing to replace: the retake
    pays in full.
  - `scored.allTimePoints` is what the total moved by. Outside an edition, a retake's
    `result.pointsAwarded` (the card's "+N Scribbles") is what it added, never less than 0.
  - Resets made before this rule carry no record, so a retake after one of them pays as a first
    attempt did.
- During an edition, after an **our-fault** reset, the retake **replaces** the broken attempt's
  edition score.
- After **any other** reset, a reader who had already used their edition attempt at that quiz gets
  no second edition score.

Outside an edition, if the marker fails, answers are marked by keyword matching and the submission
records `fallback: true`, as before.

## 6. What a quiz writes

The endpoint writes all of this with the service account, in **one update** per finished attempt.
No client writes any of these nodes.

| path | shape | when |
|---|---|---|
| `quiz_submissions/{uid}/{slug}` (passed) | `{hardballPassed: true, attemptIndex, mcqAnswers, essayAnswers, mcqScore, essayScore, totalPercent, tier, pointsAwarded, evaluator, fallback, fallbackReason, essayEvals, submittedAt}` | all-time attempt |
| `quiz_submissions/{uid}/{slug}` (failed hardball) | `{hardballPassed: false, attemptIndex: 2, tier: null, pointsAwarded: 0, evaluator, fallback, fallbackReason, hardballReasoning, hardballConfidence, submittedAt}` | all-time attempt |
| `userStoryTiers/{uid}/{slug}` | `{tier, scorePct, completedAt}` | all-time, passed |
| `points/{uid}/total` | `+ pointsAwarded` (server increment) | all-time, points > 0 |
| `points/{uid}/history/{pushId}` | `{type: 'quiz', amount, description, slug, createdAt}` | same |
| `quiz_submissions/{uid}/{slug}` (a retake after a reset) | as above, plus `paid: [{at, amount}]` and `retake: {fault, priorPoints, change, resetAt}`; `pointsAwarded` is what the quiz has paid all told (§5) | all-time retake |
| `quiz_resets/{uid}/{slug}` | `{fault, at, by, prior}`, written by a founder reset, deleted by the retake | founders read; nobody writes |
| `quizAttemptCounted/{uid}/{slug}`, `cms_stories/{slug}/quizMeta/attemptCount` | `true`, `+1` | a reader's first finished attempt at the quiz |
| `quiz_attempts/{uid}/{slug}` | `{key, startedAt, tries, stage, passedOnTry, hardball, …, finishedAt, scored}` | every hardball try and the finish; the reader can read their own |
| `editions/{id}/attempts/{uid}/{slug}` | `{key, at, points, tier, totalPercent, hardballPassed, replaces}` | edition attempt |
| `editions/{id}/scores/{uid}` | `{points, reachedAt, rankKey, attemptKey}` | edition attempt that changes the reader's edition total |

- Every time is in ms on the server clock.
- The shapes of the first five rows are the ones the quiz card wrote before QUIZ-1, so the badge
  engine and `scripts/leaderboard-audit.mjs` read them unchanged.
- After a finished attempt the website runs `checkAndAwardBadges` (`app/lib/badgeEngine.js`) as
  before; the app may do the same.

**The edition score.** `rankKey = points × 10¹⁰ + (10¹⁰ − 1 − (reachedAt − opensAt))`, so one sort gives
the board's order:

- more points first;
- then whoever reached the score first;
- two readers on the same points at the same millisecond go by `attemptKey`. It is a push id minted
  when the attempt began, so the earlier attempt wins. There is never a draw
  (`compareStanding`, `app/lib/quizEditions.js`).

A reader reads their own score. The board (QUIZ-2) shows only readers who can win.

## 7. What the app shows about the Winter 2026 Edition

As Ikenna ruled. **No mention of cash prizes, amounts or money anywhere in the app.** Prizes appear
only in the website's terms.

- **How it works.** An edition of the Seasonal Reading Program, scored on **quiz points only**.
  Winter 2026 runs fifteen London days, 2 – 16 January 2027.
- **Who can win.** Gold and Platinum members on a **monthly or annual** plan when the edition
  closes. Day and week passes don't count.
- **The dates.** The opening and closing times, from `status.edition` (`opensAt`, `closesAt`) while
  it is open, and from `/editions.json` (§7a) before and after.
- **How it's scored.** Each quiz's points, by the tier table, for quizzes taken between the opening
  and the close. Everyone gets one edition attempt per quiz, including quizzes taken before.
- **How ties are settled.** Whoever reached the score first ranks higher. There is never a draw.
- **Your score.** `status.edition.points`.
- **The notice**, on the edition's screen, in full:
  - iOS: "Apple is not a sponsor of, or involved in, this competition."
  - Android: "Google is not a sponsor of, or involved in, this competition."

  (QUIZ-2: these are the website's lines, word for word, on the board and the terms page. The app
  carried "…is not a sponsor of this edition and is not involved with it in any way." until then;
  one wording on both surfaces is the point.)
- **"The full terms are on the website"**, linking to the edition's terms page (§7a).

The words here are the substance, not final copy. The house style (rule 13) and Ikenna's ruling set
the copy.

**The words for the app (WIN-3, rulings 87–92, 29 Dec).** They live in `app/lib/editionWords.js`, which
names no price, no prize and no money, so the app can take them as they are. The season, the name and the
last day come from the edition's config (`/editions.json`, §7a), never typed.

| where | words | when |
|---|---|---|
| the card, locked | The quiz opens with the story. | `status.locked` is true and the reader hasn't taken it. No button, no edition line. |
| the card, still to take | This quiz counts for the **Winter edition**, until 16 January. | an edition is open and `status.scores.edition` isn't null (or the reader is signed out and the story is open). "Winter edition" links to the board. The last day is `closesAt`'s last London day. |
| the result, scored for both | and 40 points for the Winter edition | `scored.allTime` is true and `scored.edition` isn't null; the number is `scored.editionPoints`. It goes under "Added to your wallet". An edition-only attempt keeps "Added to your edition score". |
| the card, edition attempt used | Your Winter 2026 score: 120 points. | `status.edition.attempted` is true; the number is `status.edition.points`. Links to the board. Not shown at 0, as on the board page. |
| the quizzes list, for a reader who isn't a member | From the archive / Earlier stories are open to members. | over the quizzes they can't take yet |
| the edition's page | Take a quiz | only while the edition is open; links to the quizzes list |

The links page's first row, "Winter reading edition · 2–16 January", is the website's own. It is worked out
when the site builds, so the first build after the close drops it.

### 7a. The edition's contract (QUIZ-2; dates and the approval gate, QUIZ-2.2)

**The dates (QUIZ-2.2, Ikenna, 3 Dec 2026).** The Winter 2026 Edition opens **Saturday 2 January 2027
at 00:00 London** and **Saturday 16 January is its last day**, so it closes as Sunday 17 January
begins (00:00 London): fifteen London days. The name stays "Winter 2026 Edition". In
`app/lib/leaderboards.js`, `WINTER_2026.opensAt = londonMidnight(2027, 1, 2)` (1798848000000) and
`lengthDays: 15`, a field of the entry (there is no fourteen-day constant any more); the close is
derived, 1800144000000, exclusive. Printed: "2 – 16 January 2027", and in the terms "2 – 16 January
2027, London time". The endpoint, the board and close jobs, the banners, the terms and
`/editions.json` all read the entry; none restates a date.

**Nothing is on until the terms are approved.** An edition is in view, open, scored, listed and
closed only when it is dated **and** `termsApproved` is true: `editionLive(b)` in
`app/lib/leaderboards.js`, the one derivation. While Winter is dated and `termsApproved` is false:

| consumer | reads | with the terms unapproved | test |
|---|---|---|---|
| the quiz endpoint, the founders' reset, account deletion | `QUIZ_EDITIONS` (`quizEditionsFrom`, live only) | empty: no edition scores, at any instant | `tests/quiz/edition-gate.test.mjs`; `tests/quiz/quiz.emulator.test.mjs` (the shipped config at 5 Jan 2027) |
| the banners (/leaderboard, /rewards, the home feed) | `editionInView` | nothing in view, lead-in to tail | `edition-gate.test.mjs`; `edition-preview.spec.mjs` (reader, signed out) |
| the board page, the Reading Program entry | `editionLive` | the plain "Nothing here yet"; no entry | `edition-gate.test.mjs`; `edition-preview.spec.mjs` |
| the terms page | `termsApproved` | "Nothing here yet" | `edition-preview.spec.mjs` |
| the board and close jobs (`edition.yml`) | `QUIZ_EDITIONS` / `datedEditions()` | the workflow stands down before any credential | `edition-gate.test.mjs` |
| `/editions.json` | `editionsFeed()` | `{"editions":[]}` | `edition-gate.test.mjs`; `tests/build/editions-export.test.mjs` |
| the audit (`scripts/leaderboard-audit.mjs`) | `editionLive` | refuses: nothing to audit | `edition-gate.test.mjs` |

**WIN-1 (19 Dec 2026): Winter is switched on** (step 5 below). The table above is the gate's behaviour
for an unapproved edition; the shipped Winter entry is now approved, and the tests prove the gate on an
unapproved copy.

The founder preview keeps working, at the real dates (below), while an edition is unapproved. **Switching it on** is setting
`termsApproved: true`, after Ikenna has read the terms in the preview and the promoter's address
placeholder has been replaced (a test refuses approval while it stands), and pushing outside
19:30–00:00 London.

**`/editions.json`** (QUIZ-2.2; the contract the app was given in QUIZ-A4):

```
GET https://calvaryscribblings.co.uk/editions.json
{"editions":[{"id","name","season","opensAt","closesAt","showFrom","showUntil","termsUrl"}]}
```

| field | meaning |
|---|---|
| `id` | the edition id, the website's id rule (`EDITION_ID`): `winter-2026` |
| `name` | the config's edition name: `Winter 2026` |
| `season` | `Winter` |
| `opensAt` | ms, the opening, 00:00 London |
| `closesAt` | ms, **exclusive**: the first instant after the last day |
| `showFrom` | ms, when the website starts showing the edition: `opensAt` − 7 days |
| `showUntil` | ms, **exclusive**, when it stops: `closesAt` + 14 days (exactly `editionInView`'s span) |
| `termsUrl` | the edition's terms page, on `https://calvaryscribblings.co.uk/` |

It lists only quiz editions that are dated **and** approved, so today it is `{"editions":[]}`; once
Winter is approved it will be one entry: `winter-2026`, `Winter 2026`, `Winter`, 1798848000000,
1800144000000, 1798243200000, 1801353600000, `https://calvaryscribblings.co.uk/leaderboard/winter-2026/terms`.
It is generated at build from the config entry (`app/lib/editionsFeed.js`, written by
`scripts/stamp-editions.mjs` after `stamp-build-info`), so it changes only with a deploy. An entry the
app would not take whole (a time not a number, `closesAt` not after `opensAt`, the id rule, a terms URL
off the site) fails the build rather than ship. `public/_headers` states `Cache-Control: public,
max-age=0, must-revalidate` for it and the service worker never answers it, so any fetch, cache-busted
or not, gets the live deployment's file.

**Status during an edition.** `POST /api/quiz {action: 'status'}` answers as in §3, and while an
edition is open:

| field | meaning |
|---|---|
| `edition` | `{ id: 'winter-2026', opensAt, closesAt, attempted, points }`; `null` outside an edition. `closesAt` is exclusive. |
| `edition.attempted` | the reader has used their edition attempt at THIS quiz |
| `edition.points` | the reader's edition score, all quizzes together (their private `editions/{id}/scores/{uid}`) |
| `scores.edition` | the edition id when a new attempt at this quiz would score for the edition, else `null` |
| `scores.allTime` | whether it would score all-time too (`false` on a quiz taken before) |
| `submitted` + `scores.edition` | **a quiz taken before, with its edition attempt still open**: the card's edition line (below) |

**The card on a quiz taken before** (Ikenna's rulings 16 and 17, pending; built as written): the old
result stays; under it "Your Winter edition attempt is open." and a button, TAKE IT FOR THE EDITION,
which starts the quiz from the guidelines. The "Up to 50 Scribbles" pill reads "Edition points only".
The result screen says "+N edition points" (`scored.allTime` false). While the attempt is still to be
taken, `review` answers `409 edition_pending` and the card says "The answers show once you've taken
this quiz for the edition."

**The public board** is a projection, built on the server every 5 minutes while the edition is open
and settled once at the close. One bounded read:

```
editions/{id}/board            anyone reads; nobody writes (the service account builds it)
{
  as: 'live' | 'final',        live = judged as things stand; final = settled by the close
  at,                          the moment eligibility was judged (ms)
  updatedAt,                   when it was built (ms)
  eligible,                    how many readers who can win have scored
  rows: [{ rank, name, points, reachedAt }]   at most 50, rank 1…n, never shared; name '' = withheld
}
```

Only readers who can win are on it (`app/lib/editionEligibility.js`). A reader finds themselves by
their own score: the row whose `points` and `reachedAt` equal their `editions/{id}/scores/{uid}`. If
no row does, the app shows their score beneath the board. A reader who hid themselves from
leaderboards is ranked, unnamed (`name: ''`; the website prints "A reader").

**Who can win**, applied at the close (and, on the live board, as things stand): Gold or Platinum on
a monthly or annual plan, status `active`, paid up past the moment (`currentPeriodEnd` after it).
Cancelled-but-paid-up counts; a failed payment (`past_due`) and a day or week pass don't; founders,
comped memberships (no billing rail or subscription) and test accounts (a private list) are out.

**The close.** `editions/{id}/close` (founders read) records each candidate's membership state (no
billing identifier) and verdict, and the final standings, in the same write as the final board.

**The terms** are at `https://calvaryscribblings.co.uk/leaderboard/winter-2026/terms`: no join
button and no prices, because the app links to it. They are a draft for founders only until Ikenna
has read them (`WINTER_2026.termsApproved`). The board is `/leaderboard/winter-2026`. QUIZ-2.2 draft
changes, for Ikenna to judge in the preview: winners are contacted "within seven days of the close"
(was "of certification"); "Prizes are for readers aged 18 or over, in any country."; and a last
line, "The promoter is Calvary Media UK Ltd, [PROMOTER'S ADDRESS — FOR IKENNA TO ADD BEFORE THE
TERMS ARE APPROVED]." No address is in the code.

**Two runs at once** (QUIZ-2.1). calvary-clock's dispatch and GitHub's own schedule can start
`edition.yml` in the same minute. The workflow has one concurrency group (`edition`,
`cancel-in-progress: false`), so a second run waits for the first. The jobs don't lean on that alone:

- **The close claims itself.** Before it reads anything it writes `editions/{id}/close = { claim:
  { at, run } }` in an ETag-conditional transaction, only if nothing is there. One run's claim
  commits; every other run finds the close taken and stands down (`claimed-elsewhere`, or `already`
  once captured). The winner's single write replaces the claim with the capture, and keeps the
  claim in it. A claim that never became a capture (the run died between the two) is never taken
  over: after 15 minutes every tick says STALE CLAIM and fails the job. To recover, a founder reads
  the close node; if it holds only `claim`, remove it through the guard and the next tick captures.
- **The board write is conditional.** It writes only over a board that is not `as: 'final'` and not
  newer (`at`) than its own, in an ETag-conditional transaction. A board run that began before the
  close never overwrites the final board, and a slow run never puts the board back in time.

**What the jobs print** (QUIZ-2.1). Counts only. `tests/quiz/edition-logs.emulator.test.mjs` runs the
board, the close and the audit as whole processes on fixture readers (names, uids and emails in every
record they read) and fails if any of it reaches stdout or stderr. Each write's guard backup goes to
`gs://calvary-scribblings-default-rtdb-backups/guard/edition-board/<stamp>/` or
`…/guard/edition-close/<stamp>/` (private, 30-day lifecycle); the log names the location only. The
audit writes nothing and backs nothing up. `edition.yml` uploads no artifact.

**The founder preview** (QUIZ-2.1; QUIZ-2.2). A founder can walk the edition before it is on, as
readers will see it once it is: drawn open. **QUIZ-2.2: an edition with dates is previewed at them**
(Winter: 2 – 16 January 2027), standing on `previewAt`, the opening while that is ahead; an
undated one, as if it had opened at 00:00 London today.

- **The flag** is `founder_preview/{uid}/edition = true`, the `edition` child of the node the web and
  the app already share for the founder preview (W4b). Off is its absence. Only that founder reads or
  writes it; `true` is the only value and `edition` the only child (the archive preview's old leaf
  `true` stays valid, and does nothing since 30 Sept). The policy is
  `app/lib/editionPreviewPolicy.js` (`previewEditionBoard`): a founder, the flag on, an edition that
  is not on (`editionLive`). Once it is on it does nothing.
- **What it shows**: the banners (/leaderboard, /rewards, the home feed) and the /reading-program
  entry in the edition's open state; the board page, empty until the edition runs ("No scores yet.");
  the draft terms, at the real dates; and on a quiz the founder has taken before the opening, the
  card's edition line, TAKE IT FOR THE EDITION and the "Edition points only" pill, with the review
  waiting as a reader's would.
- **The server is untouched.** No edition attempt is possible before the opening, so in the preview
  the card asks `/api/quiz` nothing about editions and TAKE IT FOR THE EDITION sends nothing.
- **On and off**: /admin, "FOUNDER PREVIEW — THE WINTER 2026 EDITION", TURN THE PREVIEW ON / OFF; and
  the pill at the foot of every page while it is on, FOUNDER PREVIEW · WINTER 2026 EDITION, TURN OFF.
  It follows the account to every device the founder is signed in on.
- **For the app's edition round**: read `founder_preview/{uid}/edition` for a founder uid only, and
  draw the edition open at its real dates (2 – 16 January 2027; `/editions.json` lists nothing until
  it is approved, so take them from the config's values above). Send nothing to `/api/quiz` for it. A
  quiz first taken after the opening holds no edition attempt (it would have scored for the edition
  already), so the card's edition line shows on quizzes submitted before 2 January.
- **A line it may need (not written).** In the preview TAKE IT FOR THE EDITION does nothing, silently.
  If Ikenna wants it to say so, the line would sit under the button, e.g. "In the preview this does
  nothing: no edition attempt is possible before the opening." Wording is his.

**The card's pill** (QUIZ-2.1, measured on the emulator card, Chromium). The pill is the last item of
the header row (📚, a gold ✦ since WIN-4, TEST YOUR READING, Take the Quiz, the pill) and follows the title at a 0.6rem gap:
9 px at 1024, 10 px at 390. Nothing anchors it to the card's right inset. At 1024 the card is 204–820
and the pill 530–624 (196 px inside the card's edge, 172 px inside its 24 px padding). At 390 the
card is 32–358 and the pill 239–333 (25 px inside the edge, 1 px inside the padding) only because the
row has run out of room: "TEST YOUR READING" wraps to three lines (54 px tall) and "Take the Quiz" to
three (76 px). It is the same header the card draws in every state with "Up to 50 Scribbles", so it was
left as it is; the squeeze at 390 is recorded here, not fixed.

**The copy QUIZ-2.2 drafted for Ikenna** (seen in the preview): with Winter in view, /rewards says
Winter's own line, "Every approved quiz counts, once each, for this edition. Quiz points only.", in
place of the summer board's Scribbles sentence; the withheld-name row on the board reads "A member";
the Reading Program entry ends " The terms." (was " Its terms."); /account's browser tab reads "Your
account". The quiz card's header is unchanged (a ruling is pending).

**What the board job reads** (QUIZ-2.1). Every tick reads `memberships/` whole. On 30 Nov 2026 a
shallow read of production counted 11 records. A record is 445 bytes as `buildDetail` writes it with
Stripe references, about 620 with a pass and an ended subscription: 4.9–6.8 KB of membership data a
tick, beside the scores node, the test lists and up to 50 names. Fourteen days at `*/5` are 4,032
ticks (8,064 if the clock's dispatch and GitHub's schedule both start one every five minutes; the
group queues them, it does not drop them): 20–55 MB in all, inside the Blaze plan's free download
allowance.

**Switching it on, in order:**

1. ~~Deploy the rules for `editions/{id}/board`, `editions/{id}/close` and `ops/edition_test_accounts`.~~
   Done in QUIZ-2.1 (30 Nov 2026).
2. ~~Re-upload the clock Worker so it dispatches `edition.yml` every 5 minutes.~~ QUIZ-2.2 (see its
   report). Every tick stands down until step 5.
3. List any test accounts in `ops/edition_test_accounts/{uid}: true` (through the guard). The W17 test
   reader and any `ops/test_buyers` are excluded already.
4. ~~Set `opensAt`.~~ QUIZ-2.2: 2 January 2027, fifteen days.
5. ~~Ikenna reads the terms in the founder preview and supplies the promoter's address; replace the
   placeholder, set `termsApproved: true`, push (outside 19:30–00:00 London; before 26 December, when
   the lead-in starts).~~ **Done in WIN-1, 19 Dec 2026 (`75d8c661`).** Ikenna read and approved the terms
   in the founder preview on 19 Dec. The promoter's line reads "The promoter is Calvary Media UK Ltd, 1
   Grenard Close, Flat 8 Middleton House, London SE15 5GZ." (`PROMOTER_ADDRESS` in
   `app/lib/editionTerms.js`; the placeholder is kept only so `tests/quiz/edition-gate.test.mjs` can refuse
   approval if it ever comes back into the terms). From the deploy the banners point at the edition (a week
   ahead, from 26 December), `/editions.json` lists it, the endpoint scores it from the opening, the board
   refreshes, and the close runs itself. The test-account lists were left as they were: a read-only count
   through the guard on 19 Dec found `ops/edition_test_accounts` 0 and `ops/test_buyers` 0. The tests that
   pinned the edition OFF now pin it ON, and prove the gate on an explicitly unapproved copy; the founder
   preview is inert for an approved edition, so its browser spec now checks what readers see.

## 8. Going live (the go round): DONE, 29 Nov 2026

These steps ran in this order, because each one depends on the one before:

1. **The site with `/api/quiz` and the new card.** Pushed as `4a2abddf` (live 03:10 UTC). The
   overlay and limits fixes followed in `cbe3c23f` (live 06:31 UTC), CI green.
2. **The rules**, deployed 06:39 London. `rules:check` first showed exactly QUIZ-1's nine changes and
   nothing else (live was byte-for-byte the rules at `3de0acd3`), and zero drift after the deploy:
   - `quiz_submissions` and `userStoryTiers` take no client write;
   - `cms_quizzes` refuses an answer field;
   - `cms_quiz_answers`, `quiz_attempts`, `quiz_locks`, `quiz_resets` and `editions` arrive;
   - `storyReads` takes no client write.

   A card cached from before step 1 can no longer save. Its save is refused whole, it shows its
   Retry screen, and nothing lands. A reload loads the new card.
3. **`scripts/quizzes/split-answers.mjs --apply`**, 06:40 London, after its dry run, through the
   guard: 160 records, 4 batches, 320 paths, 0 deletions. Checked by count afterwards: all 160
   approved quizzes have their keys in `cms_quiz_answers`, equal to the backup's answers; every
   public record plus its answers rebuilds the backup exactly (160/160); `cms_quizzes` holds no answer
   field at any depth.
4. **`/api/evaluate-quiz` and `/api/record-attempt` retired.** Nothing in this repository called
   either. A card cached from before step 1 that still calls them gets a 404 and shows its error
   screen; a reload loads the new card. W27's guard (a hidden story's text never reaches the marker)
   is carried by `/api/quiz`'s own 404 tests.

Backups taken before each write: the live rules (database and storage) and the whole of `cms_quizzes`
and `cms_quiz_answers`, in `~/calvary-private/backups/quiz-1-go-2026-11-29T06-39-13-130Z/` (mode 600),
and the guard's own backup of every path the migration wrote, in
`gs://calvary-scribblings-default-rtdb-backups/guard/quiz-split-answers/2026-11-29T06-39-57-736Z-8e194f/`
(`batch-1.json` … `batch-4.json`; the bucket deletes them after 30 days, on 29 Dec 2026).

### 8a. Rolling back

Each step rolls back on its own. To undo everything, go in this order: **rules, then the migration,
then the code**. Each in-between state is one that already ran safely: the new card on the old rules
(03:10–06:39), and the new card with the answers in both places.

**The retirement (step 4): about 5 minutes.** Revert its commit and push (after 00:00 or before 19:30
London). The Pages build took about 4 minutes on 29 Nov. Check `/build.json` names the revert.

```
git revert --no-edit 59104468       # "QUIZ-1 GO: retire /api/evaluate-quiz and /api/record-attempt"
git push origin main
```

**The rules (step 2): under a minute.** The deploy itself took 16 seconds. Deploy the rules from
the commit before QUIZ-1, from a worktree:

```
git -C /workspaces/calvary-scribblings worktree add /workspaces/wt-rules-rollback 3de0acd3
cd /workspaces/wt-rules-rollback && cp -al ../calvary-scribblings/node_modules node_modules
npm run rules:check        # read it: the drift must be exactly QUIZ-1's nine changes, reversed
npm run rules:deploy:db
npm run rules:check        # zero drift against this worktree
cd /workspaces/calvary-scribblings && git worktree remove --force ../wt-rules-rollback
```

The site then runs the new card on the old rules, the halfway state. Main's `database.rules.json` no
longer matches live, so the drift job fails on the next push that touches a rules file, until the rules
change is reverted in the repo too. If a later round has changed the rules since, deploying `3de0acd3`'s
file would undo that round as well. Compare its `rules:check` first.

**The migration (step 3): about a minute.** The guard's backups put back each quiz's full record
(answers included) in `cms_quizzes` and remove `cms_quiz_answers`, which didn't exist before. Run
the dry runs, read them, then apply:

```
G=gs://calvary-scribblings-default-rtdb-backups/guard/quiz-split-answers/2026-11-29T06-39-57-736Z-8e194f
for n in 1 2 3 4; do node scripts/safety/restore.mjs $G/batch-$n.json; done            # dry
for n in 1 2 3 4; do node scripts/safety/restore.mjs $G/batch-$n.json --apply; done    # backs up first
```

The restore writes as the service account, so the new rules' refusal of an answer field in
`cms_quizzes` doesn't stop it. With the new rules live, though, only the server reads the answers,
so restore the rules first if the old card has to mark again. A quiz a founder edited after 06:40 on
29 Nov is overwritten with its 06:39 version: list `cms_quizzes` edits since then before applying.
After 29 Dec the guard's copy is gone, and the local backup's `cms_quizzes.json` is the source.
Writing it back is a bulk write, so it goes through the guard.

**The code (step 1): about 5 minutes, and only after the rules and the migration.** The old card
writes directly and reads the answers from `cms_quizzes`, so it fails against the new rules or the
split data. Revert QUIZ-0 to the retirement, keeping BAR-1.1 and HIT-1 (they sit before `3fd2c602`). The docs commit
after the retirement needs no revert:

```
git revert --no-edit 3fd2c602^..59104468
git push origin main       # outside 19:30–00:00 London; check /build.json
```

## 9. Proof the endpoint's tests can fail (QUIZ-1.1)

QUIZ-1's 29 endpoint tests were written alongside the endpoint, so their only red was "no endpoint".
QUIZ-1.1 broke each rule on purpose, one mutation at a time, ran `npm run test:quiz:emulator`, and
restored the file. 41 mutations; 17 passed the 29 tests. (Ruling 1 added 14 more and 11 tests; all 55 run again on 29 Nov against the 58 tests, and every one fails at least one.) Each of those got a new test, watched failing
against its mutation and passing on the real code. With the 18 new tests (47 in all), every
mutation fails at least one test.

| # | the rule, broken | caught by (first failing test) | before QUIZ-1.1 |
|---|---|---|---|
| 1 | uid taken from the body | a uid in the body is ignored on every action | missed |
| 2 | no `storyReads` entry let through | THE GATE | caught |
| 3a/3b | a second all-time attempt (no attempt check; availability always all-time) | one attempt per story | caught |
| 4a | a second edition attempt | a quiz taken before the edition … edition ONLY | caught |
| 4b/4c | a quiz taken before the edition pays all-time again (in submit; in availability) | a quiz taken before the edition … edition ONLY | caught |
| 5a–5d | the client's attemptIndex picks the soft prompt; its question, keywords or essay pools reach the marker | the marker gets THIS endpoint's question and keywords | caught |
| 5e | the client's attemptIndex written to the submission | the attemptIndex written is the try the server counted | missed |
| 5f | the client's try count used | a try count in the body does not buy a third try | missed |
| 6a | multiple choice marked against a key in the body | marked against the server's key even when the body carries one | missed |
| 6b | marked against the public record | a full attempt (and 13 more) | caught |
| 6c | not marked (every answer right) | two wrong is 60%, Bronze, 25 | caught |
| 7a | keyword fallback while an edition is open | the marker never falls back | caught |
| 7b/7c | a marker failure uses up the hardball try / ends the attempt | the marker never falls back | caught |
| 7d/7e | a marker failure writes an edition record / a note on the attempt | a failed essay / hardball mark: the database is byte-for-byte what it was | missed |
| 8a | the cap table reads 1,000 during an edition | the site-wide marker cap is 2,000 … | caught |
| 8b/8c | the endpoint charges 1,000 during an edition / 2,000 outside one | the site cap the endpoint charges | missed |
| 9a | the review returned while an edition attempt is held | the review waits … | caught |
| 9b | the review returned for someone else's attempt (a uid in the body) | someone else's finished attempt is never reviewed | missed |
| 10a/10b | the client's submittedAt / reachedAt written | submittedAt, completedAt and reachedAt are the server clock's | missed |
| 10c/10d | an edition write after it closes / before it opens | an edition closed / not yet open: nothing under `editions/` | missed |
| 10e | the edition window judged on a clock in the body | a clock in the body does not open an edition | missed |
| 11a/11b | the submit's / failed hardball's writes split into one update per path | … lands in ONE update carrying every path | missed |
| 12a | an other-reason reset's retake scores for the edition | any other reset: no second edition score | caught |
| 12b/12c | an our-fault retake adds to the old edition score | an our-fault reset: the retake REPLACES … | caught |
| 12d | an our-fault retake that fails the hardball keeps the old score | … fails the hardball REPLACES the old edition score with 0 | missed |
| 12e | the reset records every fault as ours | any other reset: no second edition score | caught |
| 13a/13b | the lock held while the essay / hardball marker runs | the reader's lock is not held while the marker runs | caught by accident* |
| **Ruling 1 (29 Nov), 14 more** | | | |
| R1a/R1b | an our-fault retake adds instead of replacing (the total only; the record and the total) | our fault, retake scores higher / lower / fails the hardball | caught (written red first) |
| R1c/R1d | an other-reason retake pays all-time points (replacing; adding) | any other reason: the retake earns NO all-time points | caught |
| R1e/R1f | the endpoint ignores the reset record (submit; failed hardball) | our fault … / any other reason … | caught |
| R1g/R1h/R1i | the reset keeps nothing of what was paid (single; a second reset; bulk) | two resets before the retake / a bulk reset keeps … | caught |
| R1j | a negative change gets no history line | our fault, retake scores lower: the line is −25 | caught |
| R1k/R1l | the retake's line is not type `quiz` / doesn't say it was a retake | our fault, retake scores higher … | caught |
| R1m | the reset record is not used up | the reset record is used up by the retake | caught |
| R1n | the audit counts a retake whole at its submittedAt | the audit counts each payment at its own date | caught |
| R1o | the card shows a retake's full tier points | any other reason: … the card shows no Scribbles earned | caught |

\* Before QUIZ-1.1, 13a and 13b failed only because the mutation leaked its lock when the marker
was down, so the next call answered `busy`. Nothing checked the lock itself. The new test reads
`quiz_locks/{uid}` from inside the marker call.

The harness gained two seams for this: `marker.before` (awaited while the marker is "thinking") and
`counters.writes` (every non-GET the endpoint sends the database).

### 9a. Proof the edition's tests can fail (QUIZ-2)

45 hand-made mutations of the edition, each applied to one file, its suite run, and the file copied
back (never `git stash`). **44 were killed by the first run. One survived, B4: the specs read the
not-a-sponsor lines back from the module that prints them, so deleting a line removed it from the
expectation as well. Both lines are now pinned word for word in `tests/quiz/edition.test.mjs` and
`tests/quiz/edition-board.spec.mjs`, and B4 is killed by both.** Every mutant is killed now.

| # | mutation | suite that kills it |
|---|---|---|
| E1–E12 | eligibility: founders not excluded · the test list ignored · any tier · a pass treated as a subscription · comps not excluded · a comp flag ignored · any interval · a failed payment counts · cancelling excluded · paid-up at the very moment counts · period end unchecked · judged at the wall clock instead of `at` | `test:edition` |
| P1–P6 | projection: ineligible readers on the board · unbounded rows · shared ranks on equal points · the uid in a row · zero scores listed · an opted-out name shown | `test:edition` |
| T1–T3 | ties: the later reacher first · the later attempt first on the same ms · points only | `test:edition` |
| C1–C8 | close: runs twice · judged at capture time · runs before the close · final board left `live` · no standings · the billing record captured whole · the private test list unread · a uid printed | `test:edition:emulator` |
| J1–J2 | board job: writes while unchanged · writes after the close | `test:edition:emulator` |
| R1–R4 | rules: scores readable by anyone · board writable · close readable by readers · test list readable by founders | `test:rules` (`tests/rules/quiz-2.test.mjs`) |
| B1–B4 | board page: reads the whole scores node · shows readers the edition before dates · own-score line never shows · one not-a-sponsor line | `test:quiz:card` (edition-board), B4 also `test:edition` |
| W1–W6 | card: the edition button does nothing · the edition line between editions · the pill unchanged · the review left blank while pending · `status` asked between editions · the ready line fixed at 10 + 2 | `test:quiz:card` (edition-card) |

The rules test was also run against the rules as committed before QUIZ-2: 3 of its 7 tests fail there
(the board and the close have no read grant), and all 7 pass on the new rules.
