# Round reports (website codespace)

Newest first. Prepend each new report; never replace an old one.

---

## ISLAND-1: the island, at /island on a branch (2 Jan 2027, rulings 111 to 122, 131 and 132)

Branch `claude/island-1`. Not merged: a preview for Ikenna to walk. `/` still has the doors. `docs/ISLAND.md` is the guide, and its
last section lists what the switch on the 22nd touches.

- **The files as sent.** 205, each matching its checksum, none changed but `docs/ISLAND.md`, which gained that section.
- **Its data.** `fetchGatewayData` now hands back the stories and titles it counted, so the page reads `cms_stories_index` once.
  `app/lib/island/data.mjs` shapes them: a card gets six fields of a story and nothing else of its record.
- **/api/island** reads two public nodes, 414 KB together (the index 399, `stories` 16). The index grows about 1.4 KB a story, so
  the 500 KB mark is some 60 stories away. Kept five minutes at the edge; a failed read is a 503 and is not kept.
- **Lamps.** The story page, both readers, Open Pages, a marked quiz, a book (whole or a sample). My Library loads one reading
  record, the books', so only the Book Store lights from it. The story reader's lamp has no browser test: no story uses it today.
- **The banner.** "Verify your email" would have sat over the island: `/island` joined `app/lib/immersiveRoutes.js`.
- **Open.** On a first visit the cookie notice covers the bottom of a phone's screen, where the island puts its name and its cards.
- **Proofs.** `npm run test:island` (30), `npm run test:island:browser` (9, one build from invented stories), lamp checks in the
  quiz card, held book and Series reader suites. Mutants: `tests/island/mutations.mjs`, 25 of 25. On 1.6 Mbps and 150 ms the
  island was on the screen at 2,866 ms.

## OPEN-1: a reader's piece has its own link (2 Jan 2027, ruling 130)

One merge; revert it to undo it.

- **The fault.** `app/open-pages/[id]/page.js` read `params` without awaiting it, so every piece took the general title. No other
  page under `app/` does: the rest await it, or hand the promise to a client page that unwraps it with `use()`.
- **The link.** `app/lib/pieceLink.js`: the piece's title, its opening (160 characters at most, cut at a whole word and ended with
  …), its own address, and its cover if Storage says the file is an image under 600 KB. Otherwise the Open Pages picture. No size
  is stated for a cover. A piece that isn't live, or has no title, gets the general title, line and picture, and noindex.
- **A piece taken down.** The rebuild removes its page, but Cloudflare keeps a copy for up to 7 days unless the edge guard covers
  the address. `open-pages` is now one of the guard's families (docs/EDGE-GUARD.md).
- **An edit that changes only the cover** now asks for a rebuild, or the link would keep the old one. So does an edit that landed
  when the writer's profile list failed.
- **Proofs.** `npm run test:open-pages:export` (two builds from invented pieces), `tests/openpages/piece-link.test.mjs`, and
  `test:words:export` over the real export. Mutants: `tests/openpages/piece-link-mutations.mjs`, 26 of 26.
- **Live, 2 Jan 2027.** Merge `2b1d2a24`, built 14:39:29 London. 10 pieces show their own words, 5 of them their own cover.

## TITLES-1: every page has a name, a line and a picture for its links (2 Jan 2027, ruling 129)

One merge; revert it to undo it.

- **The words** are one table, `app/lib/pageWords.js`, as Ikenna approved them (`tests/build/fixtures/page-words.json`). The
  18 pictures are in `public/share/`. A changed picture gets a new number, because messaging apps remember a picture by its address.
- **Where they go.** A client page takes its words from a small `layout.js` beside it; a server page from its own file. `/account`
  keeps no layout above it and says its title and noindex in the page. Pages marked `keepWords` changed only their picture.
- **The trap.** Next hands a layout's metadata to every page underneath it, field by field. `pageMetadata()` sets every field, and
  a page with its own metadata spreads `NOTHING_FROM_ABOVE`. This also cleared pages that were already borrowing: the Book Store's
  two rooms gave the shop's address as their own, and the instalment pages gave the Series' line.
- **Also:** the 404 had no title and `/gifts` had two. Six pages joined the sitemap.
- **Proofs.** `npm run test:words:export`, over the built site, red first. Mutants: `tests/build/page-words-mutations.mjs`, 22 of 22.
- **Left as it was:** a reader's piece still had the general title "Open Pages · Calvary Scribblings" (fixed in OPEN-1, above).
- **Live, 2 Jan 2027.** Merge `169a91e7`, built 13:51:55 London.

## PAY-1: a new naira member is complete, whichever message comes first (2 Jan 2027)

One merge; revert it to undo it.

- **What happened.** Paystack sends `charge.success` and `subscription.create` together. When the second reached us first,
  nobody could be found for it, so the member had their tier and neither a subscription code nor a renewal date.
- **The fix.** `resolveUid` (`functions/api/membership/_paystack.js`) now asks Paystack for that customer's successful payments
  and takes the reader from our own `ms.` reference. Only a reference for the event's own plan counts, and all that count must
  name one reader. Otherwise nothing is written and a human is told, as before. If Paystack doesn't answer, we answer 500 and
  the event is sent again.
- **A second race, closed with it.** The charge reads the record twice. If `subscription.create` landed in between, the charge
  would have taken the member's own subscription for a second one and raised a false alert. The writer
  (`functions/api/membership/_membership.js`) now decides from the record it has just read.
- **The alert** for a new subscription with no reader says what to do. Other events keep their words.
- **Proofs.** `tests/membership/w3-money.test.mjs` (PAY-1), red first. `tests/membership/paystack-rail.test.mjs`: two tests gave a
  charge a subscription code, which a real one never carries; corrected. Mutants: `tests/membership/pay-1-mutations.mjs`,
  21 of 21 caught.
- **Live, 2 Jan 2027.** Merge `239ee8af`, built 12:23:07 London. Counted afterwards: 11 live paying members, all with a
  subscription reference and a renewal date; nothing to resend. Today's alert is marked resolved through the guard. One is left
  unresolved, from 27 October: the same fault, for a member who has since deleted their account.

## SHELF-1: every shelf button has its own address (2 Jan 2027)

One merge; revert it to undo it.

- **The addresses.** `/short?shelf=horror`, and the same on `/flash`, `/poetry`, `/news` and `/inspiring`. The word is made from
  the label by `shelfSlug()` and read back by `shelfFromSlug()`, both in `app/lib/taxonomy.js`. Stories go on storing the label.
- **The page.** `app/lib/useShelfAddress.js`, used by all five. It reads the address as the page starts, so All is never drawn
  first. A button writes it with `replaceState`; All takes it out; `?via=` and anything else stays. A word that is no shelf, or a
  shelf with no story, opens All and the parameter goes. Capitals count as no shelf. Each button carries `aria-pressed`.
- **Arrivals** still send the `?via=` label and nothing else.
- **Renaming a shelf** also breaks links already shared to it: the old address opens All.
- **Proofs.** `tests/ci/shelf-1.test.mjs` and `tests/shelves/shelves.spec.mjs` (`npm run test:shelves`, on the emulators), red
  first. Mutants: `tests/shelves/shelves-mutations.mjs`, 20 of 20 caught.
- **Live, 2 Jan 2027.** Merge `d8dd472a`, built 11:45:58 London.

## SIGN-1: the newsletter's sign-up (ruling 110, 31 Dec 2026)

The limits keep the sign-up from being used to send our welcome email to people who never asked for it.

- **The Worker, `POST /subscribe` only.** The body is 2 KB of JSON at most; the address is trimmed, 6 to 254 characters, in
  `looksLikeEmail`'s shape; a name is up to 120 characters, or none; neither holds a control character. Anything else is a
  400. Then the counts in `rate_limits/subscribe/day`, counted first and then decided: 3 a day for an address, 20 an hour
  and 60 a day for a network, 400 a day for the site. Over one is a 429; counts that can't be kept are a 503. The list is
  read only after that. Addresses and networks are kept as keyed hashes, and the first sign-up of a day clears earlier days.
- **The rule.** `subscribers` takes no client writes. The founders' read and the field checks stay.
- **The boxes.** A 429 shows ruling 110's line on Fifty to One, at a story's end and on the library card.
- **Proofs.** `tests/newsletter/joining.test.mjs`, `tests/live-paths/joining.emulator.test.mjs`,
  `tests/rules/shop2-subscribers.test.mjs`, red first. Mutants: `tests/newsletter/joining-mutations.mjs`, 42 of 42 caught.
- **Live, 2 Jan 2027, London.** The site: merge `e970ef51`, built 09:08:04. The Worker: uploaded 09:08:34, read back
  identical. The rule: deployed 09:09:08; `rules:check` showed that one line before, and nothing after.
- **Backups**, in the private backups folder: `newsletter-worker-live-2027-01-02T09-08-31-994Z.js` and
  `rules-live-2027-01-02T09-08-38Z.json`. To undo: revert the merge; `upload-newsletter.mjs --restore` with the first and
  `--apply`; deploy the second.
- **A test's calendar.** `tests/quiz/edition-card.spec.mjs` checked the card between editions on the real calendar, and failed
  once Winter opened. It now sets the page's own.

## POSTS-1: who checks a post (ruling 109, 31 Dec 2026)

One merge; revert it to undo it.

- **The line**, straight above the button: the publish panel (`app/open-pages/new/page.js`, 14.4px), the edit page
  (`app/open-pages/edit/[id]/page-client.js`, 14.4px), a Readers' Note (`Composer.js`, 15px) and a reply to one, whose
  box is in `NoteCard.js` (15px). The words are in `app/lib/openPagesCopy.js` and `NOTES_COPY`.
- **Made true.** A picture placed in a piece is stored under its writer's uid, so its address, inside the piece, carried
  the uid to Claude. `functions/api/open-pages/moderate.js` now sends the piece with the uid taken out of it. The piece is
  stored as it was written. Notes and replies never carried it.
- **Proofs.** `tests/openpages/claude-sees.test.mjs`, `tests/series-notes/endpoint.test.mjs` and
  `tests/posts/who-checks.spec.mjs` (320, 390, 820; `npm run test:posts:ui`), red first. Mutants:
  `tests/posts/who-checks-mutations.mjs`, 18 of 18 caught. Pictures: `review/posts-1`, never merged.
- **The contrast measure** (`tests/quiz/pixels.mjs`) now waits until the page holds still: once, on GitHub, it read a sheet mid-resize.
- **Live.** Merge `8ef288ed`, built 05:13 London on 31 Dec.

## WIN-4.3: the quiz says who marks the answers (ruling 108, 31 Dec 2026)

One merge; revert it to undo it.

- **The line.** In the foot of the sheet before a quiz (`QuizGuidelinesModal.js`), under its rule and above Begin: Claude,
  an AI made by Anthropic, marks the written answers. The foot doesn't scroll. 15.2px in `SENTENCE_INK`, 10.3:1 as drawn.
  Both kinds of quiz, and an attempt for the edition.
- **The sheet's height** is now also held to the window as it is, not only to 90vh, which on a phone counts the browser's
  own bars: the foot can't fall below them.
- **Kept true.** `tests/quiz/marker-privacy.emulator.test.mjs` runs the real endpoint and reads the whole of every request
  to Anthropic (address, headers, body): nothing of the reader's uid, name, username, email or sign-in is in it, and no
  field for who is asking. No change was needed: the marker has never been sent them.
- **Proofs.** `tests/quiz/win43.spec.mjs` (320x568, 360x640, 390x844, 820x1180, 667x375), red on the old sheet first.
  Mutants: `tests/quiz/win-4-3-mutations.mjs`, 10 of 10 caught. Pictures: `review/win-4-3`, never merged.
- **Live.** Merge `2ffdb385`, built 03:29 London on 31 Dec.

## WIN-4.2: the screens inside the quiz, and the quiz with fifteen questions (rulings 101, 105, 30 Dec 2026)

One merge; revert it to undo the site. The questions are undone with `scripts/safety/restore.mjs` and the backup named below.

- **Readable.** The check, the questions, the result and /quizzes are on WIN-4's floor and inks, now in
  `app/lib/quizInk.js`. Beyond the brief's list, for the same floor: the unselected filters on /quizzes, the light over
  "Marking your answers…" (its dark end was .3), and the pulse of the tier's name (Bronze fell under 4.5 at its faintest).
- **The strip** (`QuizCard.js`): two lines from one left edge under 600. **The guidelines**
  (`QuizGuidelinesModal.js`): a line for each tier; Cancel fills its line when it wraps. At 320 Begin was 17 wider than
  its box; its side padding gives way under 346. **Six apostrophes** are curly.
- **The old exercise** (`page-client.js`): "Essay pending review" is held at 32, its icon and words in the middle.
- **Fifteen to ten.** `functions/api/quiz.js` drops answers beyond the quiz's own number before the check, as for the
  essays. `scripts/quizzes/ten-questions.mjs`, through the guard, writes only when it finds exactly one.
- **Proofs.** `tests/quiz/win42.spec.mjs` (drawn pixels, real faces), `ten-questions.emulator.test.mjs`,
  `ten-questions-script.emulator.test.mjs`, `tests/ci/quiz-words.test.mjs`; red on the old code first. Mutants:
  `tests/quiz/win-4-2-mutations.mjs`, 32 of 32 caught. Pictures: `review/win-4-2`, never merged.
- **Live.** Merge `46490930`, served 04:30 London on 30 Dec. Then the script, applied at 04:30: 3 paths, backed up under
  `guard/quiz-ten-questions/2026-12-30T04-30-59-261Z-4757c6/`. Before: 163 of 164 story quizzes had ten questions and one
  had fifteen. After: 164 of 164, five set aside whole. A second run found nothing to change; every other quiz, and the
  rest of this one, compared the same before and after.
- **The script stays until Winter closes on 16 January,** then goes to `scripts/RETIRED-SCRIPTS.md` with
  `one-essay.mjs`: a quiz page a founder opened before the change and saves after it would put fifteen back.

## WIN-4.1: a story's quiz has one essay (ruling 103, 30 Dec 2026)

- **The site.** `functions/api/generate-quiz.js` asks for 10 questions and 1 essay for a story, about one
  person, object or moment and what it does there, and warns at none or two. Reader mode stays 15 and 3.
  The card's fallback is 1, the strip says "1 essay", and a lone essay has no "Essay 1" label.
- **Old pages and apps.** `functions/api/quiz.js` drops answers beyond the quiz's own number before the
  check. They are neither marked nor saved. Too few is still refused.
- **The founders' page.** It wrote the private record whole on every save, which would have wiped the essays
  set aside. It now writes only the three parts a quiz owns (`quizSavePaths`, `app/lib/quizSplit.js`).
- **The quizzes there already.** `scripts/quizzes/one-essay.mjs`, through the guard: the first essay stays in
  both records, the others go whole to `cms_quiz_answers/{slug}/setAsideEssays`, in one update. The dry run
  on 30 Dec: 168 records, 4 of them reader mode; 164 story quizzes, all approved, all to change; 165 essays
  to set aside (one quiz had three); none unsafe.
- **Live.** Merge `5ec4f7e1`, served 01:02 London on 30 Dec. Then the script, applied at 01:02: 492 paths, backed
  up and verified first. Before: 0 of 164 story quizzes had one essay. After: 164 of 164, in both records, with
  165 essays set aside. A second run found nothing to change.
- **The script stays until Winter closes on 16 January,** then goes to `scripts/RETIRED-SCRIPTS.md`. A quiz page
  a founder opened before the change and saves after it would put a second essay back; a dry run shows that.
- **A miss of WIN-4's.** `tests/membership/links.spec.mjs` still expected the Membership row's arrow, so
  "reader tests" went red on `d29e78af`. The page was right. The test and the copy deck now match ruling 96.
- **Proofs.** Red first: the generator's check and prompt, the fallback, the strip, and two answers sent to a
  one-essay quiz. The tiers at 11 marks were already right, and are now held. Mutants:
  `tests/quiz/win-4-1-mutations.mjs`.

- **One for Ikenna.** One of the 164 has 15 questions, not 10: it was made at the reader-mode size but is stored as
  a story's quiz. It had three essays and now has one, so it is 16 marks. Its questions were not touched.
- **GitHub's checks on `5ec4f7e1`:** both green, the /links harness included.

## WIN-4: the pages Winter sends people to (29 Dec 2026)

Rulings 93–96, and Ikenna's no-emoji rule on the other readers' pages. One merge; revert it to undo the round. Look
and layout only: no endpoint, rule, score or edition word changes.

**1. The quiz card (93, 95)**, `app/components/QuizCard.js`. The fade on the locked and unread cards is gone, and every
word is 4.5:1 or better in every state, the review and the "Quiz in progress" strip included. The locked line went from
2.4:1 to 10.3:1. A gold ✦ and a drawn gold lock stand where emoji stood.

**2. `/quizzes` on a phone (94).** At 390 a title has 193 px on up to two lines; it had 111 px on one. A one-line title's
row stays 98 high at 320, 360 and 390. From 600 up only the faint words' colour changed.

**3. The links page (96).** The Membership row has no arrow. It and "Read on Calvary Scribblings" (which also wrapped at
320 and 340) step their size down, so every row is one line and 56 high from 320. The capitals are centred on their own
height with `text-box`; a browser without it gets a fixed nudge.

**4. The other readers' pages.** `app/components/LineIcons.js`: book, bubble, pen, quiz and hourglass, 16 px, one stroke,
`LockIcon`'s. On /rewards, the streak on /profile and /user, a locked instalment, and the old exercise. "Comments ↗" on
/profile and /user is now asked for as text: an iPhone could draw that arrow as an emoji. The unused emoji in
`app/lib/stories.js` went too.

**5. Tests.** `tests/quiz/win4.spec.mjs` (6, in `test:quiz:card`), measured on drawn pixels in the real faces
(`tests/fixtures/fonts`), and `tests/ci/no-emoji.test.mjs`, which parses every readers' page; red on the old code first.
Mutations: `tests/quiz/win-4-mutations.mjs`, 14 of 14 caught. The export and states suites ran on a build made from
invented stories in the emulator, so nothing read production. Pictures, before and after: `review/win-4`, never merged.

---

## WIN-3: Winter, where the quizzes are (29 Dec 2026)

Rulings 87–92. One merge; revert it to undo the round. No rules change, and the marker, its prompts, the caps, the
scoring and the terms are as they were.

**1. A locked story's quiz (87).** A read opens the quiz if the story was open to everyone when it was made, or if the
reader can open the story now: `readCounts()` in `app/lib/quizAttempt.js`, for the server and the card. An attempt under
way can always be finished. If the membership can't be read the endpoint answers 502, never "unread".

**2. The card says it counts (88)**, while an edition is open, and the result and the reader's score say so too. The card
waits for the gate, so Begin Quiz never shows and then goes. A comprehension check already passed now reopens at the
questions; before, reopening it asked for the check again, which the endpoint refuses.

**3. `/quizzes` (89)** has Home's banner, now its own component, and two groups for a reader who isn't a member. Home's
banner is the same to the pixel at 390, 820 and 1280.

**4. The busy email (90)**: hourly in an edition, daily outside one.

**5. The edition's page (91)** has "Take a quiz" under the prizes while it is open. **The links page (92)** has the
edition as its first row until it closes. That row is worked out when the site builds: the first build after the close
drops it.

**6. Tests.** `tests/quiz/locked.emulator.test.mjs` (16) and `win3-card.spec.mjs`, `win3-quizzes.spec.mjs`,
`win3-words.test.mjs`, `win3-links.test.mjs`; red on the old code first. Mutations: `tests/quiz/win-3-mutations.mjs`
(`--browser` for the page's). The busiest path makes 38 of the 45 calls a request allows.

---

## WIN-2: know when quiz marking stops (29 Dec 2026)

One commit; revert it to undo the round. No rules change, and nothing a reader sees changes.

**1. One more try** (`functions/api/_quizMarker.js`). A call to Claude that failed for a moment is asked once more,
inside the same 45 seconds and on the same charge. A timeout, a spending limit and a refusal are not.

**2. One email** (`functions/api/_quizAlerts.js`). When a marking fails for good, Ikenna hears why: credit, key, busy or
other. Busy at most once a day, the others once an hour each. The site-wide cap emails once a day. The reader never
waits for it. A limit set in Claude's console says "usage limits", not "spending", so that wording counts as credit.

**3. The limiter's log line** named the reader's uid when a reader reached their own quiz cap. It now says `<uid>`.

**4. Tests.** `tests/quiz/marker-alerts.emulator.test.mjs` (42, in `npm run test:quiz:emulator`), 34 of them red on the
old code. Mutations: `tests/quiz/win-2-mutations.mjs` (25). The busiest path makes 35 of the 45 calls a request allows.

---

## QUIZ-3: no quiz, no card; our own page when a page breaks (29 Dec 2026)

One commit a part; revert a part's commit to undo it.

**1. The card** (`QuizCard.js`). QUIZ-1 dropped its two guard lines, so every story offered a quiz and Begin on one
without took the page down. They're back, below the last hook. "Answered" now belongs to one reader, so a stale answer
never stands for the next one. In the reading room, an ending with no quiz keeps no gap.

**2. A fault in the card** stays in its place (`FaultBoundary.js`), on the story page and in the reading room.

**3. A page that breaks** shows our page (`app/error.js`), and so does a broken root layout (`app/global-error.js`, which
uses nothing from the site but the words). Try again loads the page anew, so a tab left open across a deploy recovers.

**4. `/quizzes`** reads the index and each listed story’s count (about 0.4 MB), not every story’s text (1.86 MB when last
measured, and more since).

**5. Tests.** `tests/quiz/no-quiz.spec.mjs` (18, in `npm run test:quiz:card`) and `tests/states/broken-page.spec.mjs`
(4, on the built export); both were red on the old code. Mutations: `tests/quiz/quiz-3-mutations.mjs`.

**6. The count** (live stories only, 29 Dec). 278 live; 155 have a quiz a reader can take. None is approved but unmarked,
and none is marked with no approved quiz behind it.

---

## FTO-6: the judges' copies (29 Dec 2026)

Every entry's reading copy is set as prose, the names check finds a name however it's written, a copy can be made
again, the judge's name runs down the whole page, two fixes on the admin page, and no browser pop-up on these pages. Nothing about sending an entry
changed. The contract: `docs/FIFTY-TO-ONE.md`. One commit a part; revert a part's commit to undo it.

**1. Headings and centred lines** (`reading-copy.mjs`). An outline level is a heading's from 0 to 8 only; 9 is body
text, and Pages writes it on every body style. A safety net: a heading by style or size is 40 words at most, and one
holding over a tenth of a long copy isn't one. Ruling 79: a centred line stays centred. The four salt-road files come
out exactly as they did. Tested on files built as Pages builds them, and the same invented novel as a PDF.

**2. The names check** (`names-check.mjs`) compares both sides without accents, marks or case, with every apostrophe
alike, and finds a name in letters set apart. A hit records the name it matched. Over 11,114 paragraphs of ordinary
prose, the search before and after found the same places: Ada 27, Eze 6, Obi 10, Ali 2, Ben 1.

**3. Making a copy again**: `node scripts/fifty-to-one/remake-copy.mjs --check` (read-only, numbers only), and
`--entry <number>`, dry unless `--apply`. The entry is never touched; the names keeper's work stands if no words change.

**4. The judge's name** is one turned line every 70px, counted from the page's measured height. Not an SVG pattern:
WebKit drew one without its letter-spacing, and blurred. `npm run test:fto:watermark` judges it from screenshots at
three widths and three lengths, in Chromium and WebKit; it fails on the page as it was.

**5. The admin page.** "Delete test entries"; what's holding a round up, by number; and the Judging panel reads its
state again after a change in the lists below, and when the tab comes back.

**6. These pages ask their own questions.** On an iPhone, once a judge had swiped back, "Submit your score" did nothing
until the page was refreshed: Safari shows no `confirm()` then, and answers no. The judging room and the admin page now
ask on the page (`app/components/useQuestion.js`), with the same words. Other pages still use `confirm()`: a later round.

---

## WORDS-1: eleven stories' stored words, and a check of every stored quote (29 Dec 2026)

**1. Eleven stories**, written through the guard at 02:20 London, each with its whole index record: one title
("Dining"; the slug keeps its old spelling), seven writers' names, two new quotes taken from their stories, and
room-14's first and last marks. The 02:30 covers run drew eight covers and ten pictures and deployed once. No page,
Function or Worker changed. The script is retired (`scripts/RETIRED-SCRIPTS.md`).
- **A stored quote is printed as it is** on the home page and in the library's Story Trailer. Only the
  shared-link picture and the story page's search and link words add a pair of marks, when the quote has none.
- **To undo:** `node scripts/safety/restore.mjs` with the guard's `eleven-stories` backup, kept for 30 days.

**2. Every stored quote:** `node scripts/stories/check-quotes.mjs`, read-only, any time. It lists quotes that aren't
in their story word for word, quotes whose marks don't pair up, and accounts whose stories carry more than one
writer's name. On 29 Dec, over 278 live stories and 269 quotes: 3, 0 and 1. Nothing was changed from the lists;
they go to Ikenna. Tested on invented stories (`tests/ci/check-quotes.test.mjs`).

---

## SHARE-1: the finalists' privacy note, a picture for shared links, and leaving the newsletter (28 Dec 2026)

**All of it is live.** Part 1 in `a35f1c6b` (28 Dec); parts 2 and 3, with SHARE-1.1, in the merge `1b46d530`
(29 Dec, served by 01:00 London). The first drawing run stored 278 pictures with none failed, one database write and
one deploy, in 8.5 minutes; all 278 live stories then carried theirs in `og:image` and `twitter:image`. The Worker was
uploaded at 01:27 and read back identical. The pictures Claude checked: `review/share-1`.

**SHARE-1.1.** A closing mark stands clear of an "f", no line starts with a dash, and the CMS knows `shareCard`.
Seven stored quotes were tidied through the guard (a pasted note, stray marks and the like).

**2. The shared-link picture** (`scripts/covers/share-card.mjs`, drawn to Ikenna's approved numbers).
- The covers job keeps one per live story at `share-cards/{slug}/{key}.jpg`, its address at
  `cms_stories/{slug}/shareCard`. The key is made from what the picture is drawn from, so a quiet run draws none.
- It has its own lock, `SHARE-LOCK.json`. To change the design: raise `CARD_VERSION`, then
  `npm run covers:share:lock`. If the lock doesn't hold, covers and releases carry on, no picture is drawn and
  the run ends red.
- A scheduled story's picture is drawn by the first run after it goes out, never before.
- Storage has no read rule for `share-cards/`. The address carries its own token, as a cover's does.

**3. Leaving the newsletter** (the Worker, and `/newsletter/leave`).
- Opening the link changes nothing; the button there, or a mail app's one-click button, does. Links name nobody.
- Links in issues already sent work the same way until the end of 31 March 2027 in London, then answer 410.
- The box answers someone already on the list exactly as it answers a new reader.
- The first send writes a code for everyone who has none, in one write; that is one more subrequest an issue
  (`tests/newsletter/cron-path.test.mjs` keeps the count).
- `newsletter` is a built-in label, so links in an issue are counted in Sources as "Friday newsletter".
- `/gift` and `/newsletter/leave` share their ground and brand (`app/components/gifts/GiftGround.js`).

**Undoing.** The Worker: `node scripts/workers/upload-newsletter.mjs --restore=<the backup it wrote>`, then again
with `--apply`; leave the site as it is. **Only before any email has gone out with a new link, a welcome email
included:** the old Worker can't read those, so after that, fix forward. `/newsletter/leave` stays up either way.
The pictures: revert part 2's commits (`c2a7bb26`, `f7e8ea5e`, `9dd72567`) and SHARE-1.1's (`259da62c`) on `main`;
the stored pictures and addresses do no harm.

---

## FTO-5.1: the entry form's two file faults, the bullets, the judges' page on an iPad (28 Dec 2026)

Built on `claude/fto-5-1`, one commit a part, merged in one go. `functions/` and `app/lib/fiftyToOneEntry.js`
are byte-identical, and the rules' date stays 28 December.

1. **The same file, chosen again:** the input is cleared each time it's pressed, so a smaller copy saved over
   the original is a new choice. Closing the chooser keeps the file the writer had.
2. **A file changed or moved since it was chosen:** Send reads one byte first. If that fails nothing is sent,
   the form says so under the file and the focus goes there. A file of 10 MB or less that can't be read when
   it's chosen gets the "couldn't open" message. Tested with real files on disk through CDP; the test fails on the
   old form at each fault. **Safari differs:** WebKit reads a changed file as it is now, so it sends the new
   version, which the Function checks as it does any entry; a moved file is refused there too.
3. **The bullets** in the rules and the privacy note, which the site's base styles had switched off. No line of
   text moves (measured, both pages); seen in Chromium and WebKit.
4. **The judges' page:** cards up to 743px; "Hand over what's left" on two lines; entry numbers on one; each
   progress heading above its column; no line starting with a dot; "last in" in London calendar days (`ago.js`).

---

## FTO-5: the rules, the file messages and the judges' list (28 Dec 2026)

Every word approved by Ikenna beforehand; built on `claude/fto-5`, one commit a part, and merged in one go. No
database rules, Worker or settings. `functions/` is unchanged; the entry Function's answers are too, bar the
rules date it stores with an entry (`2026-12-28`).

1. **The rules:** 4.1 (in any language), 4.3 (a writer's own translation) and 7.2 (dated drafts or notes), with
   "What changed: …" under "Last updated", each number a link to its clause. The privacy note keeps 10 December.
2. **Files over 10 MB, on the form only:** up to 100 MB the form reads the file (`oversizeReason`). A scan is
   told it's a scan; anything else gets "This file is over 10 MB. Save a smaller copy and choose it again." Every
   one is still refused. While a file is being read, Send sends nothing, not even a good file chosen before it.
3. **The judges' tables on a phone:** `.fa-table` in `buttonsLook.js`, a card a row at 720px and under. Before,
   at 390px, the page scrolled sideways in every state. Above 720px, old and new were compared pixel for pixel at 820 and
   1280 in five states: identical but for the line breaks in every judge's own scores.
4. **Sign-up:** the "Age Go" tag is gone (ACC-05).
5. **Search results:** "News by". On the live catalogue's build, 278 story pages (269 with a quote, 9
   without): 91 changed, each by those words alone.

---

## MKT-1: see where readers come from, and keep them (28 Dec 2026)

Part 1 went live first (`8edeb808`, served 05:57). Parts 5, 4, 3 and 2 went live together later the same
day, with the four fixes Ikenna ruled on seeing the pictures: the merge of `claude/mkt-1`, after its rules and
the newsletter Worker.

### Live: active readers (part 1)

`/admin/analytics` read the whole `storyReads` node, which the rules allowed only story by story, and one
refused source failed every active-reader card. The two founders now have a read on the node. Accounts are
dated by `joinDate`, then `createdAt`. The captions say what is true now, the platform card reads
`story_clients`, and a card shows members by tier. The founders and the live test reader are left out.

Counts on 28 December: 352 accounts, 111 of them undated. Active in the last 7 days: 95 (12 signed in,
83 signed out). Last 30 days: 405 (30 and 375). Members: 7 (4 Gold, 3 Platinum). Newsletter: 51 addresses, 35
belonging to an account.

| Joined | Accounts | Read a story | Active in week four |
|---|---|---|---|
| July | 24 | 50% | 1 of 24 |
| August | 23 | 74% | 0 of 23 |
| September | 10 | 50% | 0 of 10 |
| October | 8 | 75% | 0 of 8 |
| November | 13 | 46% | 0 of 13 |
| December | 14 | 29% | none due yet |

`node scripts/compute-metrics.mjs` prints them again (read-only, counts only). Week four is days 28 to 34.

### Live: parts 5, 4, 3 and 2

| Part | Commit | Needed, before the push |
|---|---|---|
| 5. Newsletter on Fifty to One's full and closed cards | `c003fc5a` | nothing |
| 4. The newsletter when someone joins | `b16bfed3` | part 5, the rules, the newsletter Worker |
| 3. Sharing a story | `64c7d2a2` | nothing |
| 2. Where readers come from | `7a1ef4b8` | part 4, the rules, the privacy page's date |

- **Part 4.** `users_private/{uid}/newsletter` keeps the answer, its date, place and words. The Worker reuses a
  reader's row when they rejoin, and unsubscribing stops every row with that address. Upload with
  `scripts/workers/upload-newsletter.mjs` only. The library card asks an account from 30 days old
  (`CARD_AFTER_MS`), once. A yes or a no there, or at sign-up, also keeps the story-end box from asking.
- **Part 3.** `app/lib/storyMeta.js` holds the link, the canonical address and the words. Share in the row
  is a 36px circle at every width, one control: with its word the group was 402px, which left the back link 222px
  of 616 at 820 and 1280. A story with `readerMode` forwards to `/reader`, so its row is never seen for long.
- **Part 2.** `app/lib/sources.js` says what is kept and where: `source_labels`, `arrivals`, `signup_sources`.
  A site can be `unknown`: a reader who moved between pages without accepting cookies, where nothing still
  knows. Counting has no start date to set: it begins at the first label made or the first record kept.
- `/privacy` said the site used Google Analytics. Nothing loads it; the sentence is gone.

- **Fixes after the pictures:** the icon-only Share; "Inspiring Story by" in search results; the library card on;
  and the sign-up form's boxes and contrast, the story footer's side padding, the quiz card's heading on phones,
  the cookie notice's link (now `/privacy`) and the label maker's two buttons.
Pictures: branch `review/mkt-1`, folder `review/mkt-1/` (never merged).

Proved: rules 877, ci 2195, newsletter 128, account 217 and 33 on the emulator, account pages 8, Apple 12,
gifts screens 38, Fifty to One 46 (form) and 172 (emulator), analytics 3, this round's own 26, lint at its
baseline. One build from the live catalogue: 278 story pages, 269 with a trailer quote and 9 without, all with the
right canonical link and words. On the same build, the CI steps the Gateway doors failure had skipped: Fifty to
One 34, print and copy 20, cookie notice 36, story responses 15, designed states 17.

### Watch

CI on `8edeb808`: "rules and hygiene" passed. "Reader tests" failed at the Gateway doors step, the
slow-runner cap on live reads that COOKIE-1 recorded, so the steps after it in that job did not run.

---

## FTO-4.1: round two (25 to ten), and the panel's ties recorded (10 Dec 2026)

Live at 17:23 (`f9e23123`). The deploy emailed nobody: the first mail tick on the new build (17:28)
reported `judges: planned=0 due=0 sent=0 failed=0 gaveUp=0 void=0 raced=0`. No rules deploy was needed
(`fifty_to_one` stays closed to every client; round two is written by the Functions alone).

### What changed

Round two reuses round one's room, admin and emails, with round two's numbers and dates and the lines
Ikenna approved on 10 December. Rules 8.4 and 8.7 decide the rest. Round three, the announcements and
the final are not built.

1. **Opening.** "Open round two" works from 00:00 on Friday 29 January (the test round: any time), once
   round one's result is **final** (closed, and any tie at 25th settled by the panel), with three judges
   at least, and every longlisted entry's judges' copy still cleared and current. Every judge gets every
   longlisted entry, bar any they stepped aside on in round one: the synopsis and the first 15,000
   words, scored 1 to 10, due 23:59 London time on Thursday 18 February. The record is `rounds/two`,
   shaped as round one's.
2. **Marks.** The average of the scores from the judges who scored it, compared exactly, as round
   one's. The ten highest make the shortlist. A step-aside in round two brings no replacement: the
   entry leaves that judge's pile and its mark comes from the other judges.
3. **Closing.** From 00:00 on Friday 19 February, once every judge has scored every entry they haven't
   stepped aside on. If a judge hasn't finished, a founder can still close with the scores that are in,
   as long as every entry has at least three; otherwise the round waits. The result is as round one's
   (every entry's scores by judge, its mark, place and result), and the ten get
   `entries/{no}/result = { stage: 'shortlist', published: false }`. Founders see every judge's own
   scores after the close; judges see none of it, and a closed round takes no more saves or scores.
4. **The panel's ties.** A tie across the cut is marked "Tie: panel votes". A founder records the
   panel's choice under the result: exactly as many of the tied entries as there are places left. It is
   saved as `result/panelChoice = { nos, by, at }`, created once, and the result then settles: the
   chosen join the longlist or shortlist and get their `entries/{no}/result`; the others are out. It
   serves round one's tie at 25th and round two's at 10th, and is written for round three's at 5th.
   Round two opens only on a final round one.
5. **The room.** Round two's words, as approved: "Round two"; "Your 25 entries: the synopsis and the
   first 15,000 words of each. Scores are due by 23:59 London time on Thursday 18 February." (their own
   count); "ROUND TWO · DUE THURSDAY 18 FEBRUARY"; "F2O-017 · ROUND TWO"; "The first 15,000 words end
   here."; and the step-aside line.
6. **The admin.** A Round two tab: each judge's progress while sealed, last reminded, "Remind those
   still reading", "Close round two" with the three-score rule, and the result around the cut (places 8
   to 12, "Show all" for the rest) with the panel's record and every judge's own scores. Round one's
   result has the same panel record.
7. **The emails.** Round one's, word for word, with round two's numbers and dates and the kicker
   "FIFTY TO ONE · ROUND TWO": open, reminders (automatic on the first tick from 09:00 London on Monday
   15 and Thursday 18 February, by hand with the same 12 hours, counted across both rounds) and closed.
   And Ikenna's ruling on round one: a judge whose whole pile is one unscored entry gets "A reminder
   that round one’s scores are due soon. Your one entry is still to go." Every new line is pinned in the
   words test, in both versions.
8. **The test round** runs round two too, with test judges and test entries. Its steps are in the
   runbook in `docs/FIFTY-TO-ONE.md` ("Rehearsing round two in the test round").

### Cases the approved words don't cover

No new email sentence was written. These use the nearest approved wording, or are admin-only:

- **The step-aside confirmation in round two.** Round one's dialog says "It goes to another judge",
  which isn't true in round two. It now reads "Step aside on this entry? It leaves your pile, and its
  mark comes from the other judges alone.", built from the approved step-aside line. Worth a look.
- **Round two's closed email goes when the round closes**, a panel tie at 10th or not, as round one's
  does. The panel votes off the site afterwards; the email doesn't mention the tie.
- **A longlisted entry withdrawn or ruled ineligible before round two opens** is left out, not a
  blocker; every judge's pile is then one fewer.
- **An entry every judge stepped aside on** has no mark and is out, listed last.
- **A judge holding round-two entries still to score can't be removed** until round two closes, since
  round two has no hand-overs.
- **Admin wording** (founders only): the round-two blockers, the close rule, the panel record box and
  the "(the panel)" tag on settled rows are mine.

### Tests

Everything under Node 22.

| suite | result |
|---|---|
| `test:ci` | 2097: 2096 passed, 1 skipped (the opt-in big-file part) |
| lint (`lint:ratchet`) | 218, held at the baseline |
| `test:fto:emulator` | 170 passed (161 + 9 new) |
| `test:fto:form` (browser) | 33 passed (1 new), 1 skipped (the opt-in screenshots) |
| build + page suite | `next build` and its stamps passed (the edge-guard step stops locally without the Pages-only `EDGE_LEDGER_KEY`, as always in the codespace); page suite 34 passed |
| Pages Functions bundle | compiled |
| `test:account` / `test:account:emulator` | 217 / 33 passed |
| guard: `test:safety-guard:emulator` / `:wrapped` | 15 / 25 and 27 passed |
| `test:limits:emulator` | 17 passed |
| `test:proofs` / `test:proofs:emulator` | 22 / 106 passed |
| `test:program` (the program guard) / `test:store-webhook:emulator` | 21 / 28 passed |

New tests:
- **Emulator (`tests/fifty-to-one/round-two.emulator.test.mjs`, 9):** opening only once round one is
  final, the date and the copies; a round-one step-aside carried into round two; the room's round-two
  data and its 15,000-word cut; exact marks with a judge stepped aside (6.8 against 6.75, both shown
  6.8, tenth and eleventh); the three-score close and its refusal below three; a tie at 10th and a tie
  at 25th recorded by the panel, each settling the result; every round-two email (open with each
  judge's count, 09:00 on 15 and 18 February, the button and its 12 hours, closed); the test round
  with "[Test] " and no automatic reminders; entries that leave and a removed judge.
- **Pure:** round two's dates and rules, the piles, exact marks, the three-score rule and the panel
  checks (`fifty-to-one-rounds`, 5 new); every round-two email line and the one-entry ruling, in both
  versions, and when each goes (`fifty-to-one-judge-mail`, 5 new).
- **Browser (`form.spec.mjs`, 1 new):** round two's room lines, the step-aside without a replacement,
  and the admin's progress, close, places 8 to 12 and the panel's record.
- It also caught a regression of my own in the admin: closing round one switched the view to the
  round-two tab, away from the result. The tab is now chosen once, when the page loads.

### Live checks and runs

- Pushed at 17:17 London; the site served `f9e23123` from 17:23:18 (`/build.json`).
- GET and HEAD only, before (`~/fto-live/before-fto41.txt`) and after (`~/fto-live/after-fto41.txt`):
  identical apart from the build.
- Every run on the new build watched to completion: **23 of 23 succeeded** (reader tests ×2, rules and
  hygiene ×2, edition ×6, index reconcile ×3, account scrub ×3, covers schedule ×2 and apply, push
  announce ×2, proofs mail ×2). The 17:22 mail tick started a minute before the new build was served;
  the 17:28 one is the first on it.
- No email went to any real judge: there is no real round one yet, and round two's emails need a
  `rounds/two` record, which only "Open round two" writes.

---

## FTO-3.5b: a hand-over keeps a reading's kind, reminders 12 hours apart, and Ikenna's four wording rulings (10 Dec 2026)

Live at 13:30 (`cab2789f`). The deploy emailed nobody: the first mail tick on the new build reported
`judges: planned=0 due=0 sent=0 failed=0 gaveUp=0 void=0 raced=0`. No rules deploy was needed.

### What changed

1. **The hand-over bug (found in FTO-3.5).** A founder's hand-over now keeps a third or tie reading
   what it is. It still counts as that reading, keeps its date (third: Tuesday 26 January; tie:
   Wednesday 27 January) and its place at the top of the pile, and its lock (`thirds/{no}` or
   `ties/{no}`) moves to the new judge, as on a step-aside. The new judge gets the third-reading
   email, not "from another pile". Anything else handed over is due Tuesday 26 January, as before.
   Entries of both sorts that arrive together go in two emails, the reading in its own
   (`added_{uid}_{at}_reading` and `_moved`).
2. **Reminders.** No judge gets two within 12 hours, automatic or by hand, whichever comes first. The
   09:00 reminder skips a judge reminded in the 12 hours before 09:00, or since; the button already
   counted every reminder, automatic ones included.
3. **Wording, word for word as ruled:**
   - a. none scored: "A reminder that round one’s scores are due soon. All 20 of your entries are still
     to go." (their own count);
   - b. every reminder about round-one entries opens with "A reminder that round one’s scores are due
     soon.", one left included; the third-reading reminder keeps its own line;
   - c. a count at the start of a heading is spelled out ("Fourteen entries still to score.", "Twenty
     entries still to score."); 11 up stays in figures mid-sentence, in subjects and in the box;
   - d. several third readings together, tie readings or not: "F2O-038 and F2O-040 need a third
     reading (rule 8.3). You’ll find them at the top of your pile." then "Their first two scores stay
     sealed, so read them just as you would any others." Subject and heading unchanged.

**One case left for Ikenna:** a judge whose whole pile is a single unscored entry (only possible for a
judge added after round one opened who then receives one entry) gets ruling a's line with their
count: "All one of your entries are still to go." No other case is new.

### Tests

Everything under Node 22.

| suite | result |
|---|---|
| `test:ci` | 2087: 2086 passed, 1 skipped (the opt-in big-file part); the words test pins every changed line in both versions |
| lint (`lint:ratchet`) | 218, held at the baseline |
| `test:fto:emulator` | 161 passed (158 + 3 new) |
| `test:fto:form` (browser) | 32 passed, 1 skipped (the opt-in screenshots) |
| build + page suite | `next build` and its stamps passed (the edge-guard step stops locally without the Pages-only `EDGE_LEDGER_KEY`, as always in the codespace); page suite 34 passed |
| Pages Functions bundle | compiled |
| `test:account` / `test:account:emulator` | 217 / 33 passed |
| guard: `test:safety-guard:emulator` / `:wrapped` | 15 / 25 and 27 passed |
| `test:limits:emulator` | 17 passed |
| `test:proofs` / `test:proofs:emulator` | 22 / 106 passed |
| `test:program` (the program guard) / `test:store-webhook:emulator` | 21 / 28 passed |

New emulator tests:
- **A handed-over third reading** and **a handed-over tie reading**, each still unscored, through to
  the round closing. Each checks the kind is kept, the lock moves, the email is the third reading's,
  and the pile shows the date. The tie case closes with the tie left to the panel. **Both fail on
  FTO-3.5's `rounds.js`** (run against a copy) and pass on this round's.
- **12 hours both ways.** By hand at 22:00 makes the 09:00 reminder skip everyone. By hand at 20:59
  (12 hours and a minute before) lets it go. After the 09:00 reminder, the button reaches nobody until
  21:00. Every pair of reminders to one judge is at least 12 hours apart.

### Live checks and runs

- Pushed at 13:27 London; the site served `cab2789f` from 13:30:13 (`/build.json`).
- GET and HEAD only, before (`~/fto-live/before-fto35b.txt`) and after (`~/fto-live/after-fto35b.txt`):
  identical apart from the build.
- Every run on the new build watched to completion: **18 of 18 succeeded** (reader tests ×2, rules and
  hygiene ×2, push announce ×2, edition ×4, index reconcile ×2, account scrub ×2, covers apply and
  schedule, proofs mail ×2). FTO-3.5's flaky Book Store door test passed both times.

---

## FTO-3.5: the judges' emails, built to the approved mock, wording and all (10 Dec 2026)

The five emails Ikenna approved on 10 December, word for word: the welcome; round one is open; an
entry added (a third reading, a tie reading, or from another judge's pile); the reminder, automatic and
by hand; round one is closed. Each is HTML and plain text with the same words, in the confirmation
email's layout plus the mock's OPEN THE JUDGING ROOM button, from Calvary Scribblings, with replies to
contact@calvaryscribblings.co.uk. Live at 12:51 (`8aa4255a`).

**The deploy sent nothing to anyone, and no email went to any real judge from this round's checks.**
A welcome needs the marker a grant now writes (or "Send the welcome"), and the round's other emails
need the marker written when round one opens; nothing made before this deploy has either. The first
mail tick on the new build planned nothing: `judges: planned=0 due=0 sent=0 failed=0 gaveUp=0 void=0 raced=0` (12:58). No rules deploy was needed (`fifty_to_one` is
closed to every client; only the Functions write there).

### What was built

- **The words** (`app/lib/fiftyToOneJudgeMail.js`): every subject, heading and line from the mock's
  five emails and part 6's table, and the four lines its header derives. Entries by number only: the
  composer takes entry numbers and counts and nothing else, and checks every number against its
  pattern, so a title or a writer's name can't reach an email. One to ten in words in sentences and
  headings, 11 up in figures, the box in figures; no comma before "and"; in the HTML an entry number
  never breaks across a line. Every due time is "23:59 London time" with the Nigeria line.
- **When each goes** (`planJudgeMail`), from the round as it stands every time:
  - the welcome when a founder grants access. A judge given access before this round gets it only
    from the new **Send the welcome** beside them in the judges list, shown until one has gone (and
    again if one is given up). A welcome sent once round one is open has no ROUND ONE OPENS row and no
    "The room stays empty until then…" line;
  - round one is open, to each judge with a pile, with their own count;
  - an entry added: a third reading (due Tue 26 Jan); a tie reading (Wed 27 Jan); a step-aside (Sun
    24 Jan); a founder's hand-over after the deadline (Tue 26 Jan). Entries that reach a judge
    together go in one email;
  - reminders: the first mail tick from 09:00 London on Thu 21 and Sun 24 Jan, to every judge with
    round-one entries still to score; and from 09:00 on the day any other reading is due, to the judge
    who still has it. **Remind those still reading** sends the same at once, at most once every 12
    hours to each judge. The admin shows who it would reach now and when each judge was last reminded
    (a new LAST REMINDED column). One email per judge per send, covering everything they still have
    to score, each with its due date;
  - round one is closed, once the result is final (after any tie readings), to every judge on the
    panel.
- **Sent once, safely** (`functions/api/fifty-to-one/_judgeMail.js`), on the entrant emails' path:
  a key for each email, claimed create-only in a ledger (`fifty_to_one/judge_mail/`, the test round's
  apart), Resend's idempotency key the same for every attempt, and the 15-minute mail tick's retry
  (six attempts or 23 hours). The action that makes an email due sends it at once through `waitUntil`;
  the tick sends what the clock made due and retries the rest. Nothing goes to a judge no longer on
  the panel, or about an entry that has left the round or that the judge has already scored; a claimed
  email that stops being due is closed. The address is read from the judge's account at send time;
  the ledger keeps the uid. Logs print counts only.
- **The pile shows the same due dates as the emails**, tie readings and hand-overs included, and the
  reading view's top line shows the reading's own date.
- **The test round:** the same emails to test judges only, "[Test] " first, the real round's dates,
  the button's link opening the test room. No automatic reminders; the button works. Plain steps to
  see every email on the live site are in `docs/FIFTY-TO-ONE.md` ("Seeing every email in the test
  round").
- **CLAUDE.md:** the freeze. Until 23:59 on Mon 11 Jan 2027 nothing changes the entry body's format or
  what the entry Function accepts; a fix that needs such a change stops and asks first.

### Cases the mock doesn't draw: for Ikenna

No new sentence was written. Where a case needed one, it uses the nearest case's wording:

1. **Several third readings reaching one judge at once.** A tie at 25th can send more than one to the
   same judge. Subject "Fifty to One: two third readings for you", heading "Two third readings for
   you.", first line "F2O-038 and F2O-040 need a third reading (rule 8.3). You’ll find them at the top
   of your pile." (the tie reading's line, in the plural), then the sealed-scores line.
2. **The box's plural label, ENTRIES,** wherever more than one entry number is listed.
3. **A reminder covering more than one due date** (say, round-one entries and a third reading): the box
   gives each date with its own entries (ENTRY or ENTRIES, then DUE), in place of the one SCORES DUE
   row.
4. **A reminder to a judge who has scored none yet** reads "You’ve scored none of your 20 entries —
   thank you — and 20 are still to go." The mock never draws zero; you may prefer different words.
5. **From another pile** drops the third reading's closing line ("The first two scores stay
   sealed…"), which isn't true of such an entry. Nothing replaces it.
6. **"One left"** uses part 6's first line exactly: "You’ve scored 19 of your 20 entries — thank you —
   and one is still to go." It doesn't open with "A reminder that round one’s scores are due soon."
7. **A step-aside after the deadline** is due Tuesday 26 January, as a hand-over is, not Sunday 24,
   which has passed.
8. **A step-aside on a third or tie reading** sends the new judge the third-reading email, since it is
   their third reading, not "from another pile".
9. **The 09:00 reminder steps aside** for a judge a founder reminded by hand since 09:00 that day, so
   nobody gets two the same morning. The button's 12 hours counts every reminder, the automatic ones
   included.
10. **In the plain-text version** an entry number can't be held on one line (the reader's mail app
    wraps it); the HTML holds it.
11. **Words outside the emails** (admin and room only): "Send the welcome", "Welcome sent, …",
    "Welcome on its way", "LAST REMINDED", "It would reach … . Each judge at most once every 12 hours.",
    "Nobody to remind just now.", and on a pile card ". Due Tuesday 26 January." after an entry's state
    when its date isn't the round's.

**Found, not fixed (it was here before this round):** a founder's hand-over turns a judge's third or
tie reading into an ordinary handed-over entry. A handed-over third reading still gets its third score,
but **a handed-over tie reading is no longer counted as the tie's reading, so closing the round would
wait on it for ever**, and it shows Tuesday 26 January rather than Wednesday 27. It matters only if a
tie reading is still unscored when a founder hands that judge's entries over. A one-line fix is to keep
the assignment's kind on a hand-over. I can make it on your yes.

### Tests

Everything under Node 22.

| suite | result |
|---|---|
| `test:ci` | 2086: 2085 passed, 1 skipped (the opt-in big-file part, as before); 16 new in `tests/ci/fifty-to-one-judge-mail.test.mjs` |
| lint (`lint:ratchet`) | 218, held at the baseline |
| `test:fto:emulator` | 158 passed (147 + 11 new in `judge-mail.emulator.test.mjs`) |
| `test:fto:form` (browser) | 32 passed, 1 skipped (the opt-in screenshots) |
| build + page suite | `next build` and its stamps passed, `/fifty-to-one/judging` exported (the edge-guard step stops locally without the Pages-only `EDGE_LEDGER_KEY`, as always in the codespace); page suite 34 passed |
| Pages Functions bundle (`wrangler pages functions build`) | compiled |
| `test:account` / `test:account:emulator` | 217 / 33 passed |
| guard: `test:safety-guard:emulator` / `:wrapped` | 15 / 25 and 27 passed |
| `test:limits:emulator` | 17 passed |
| `test:proofs` / `test:proofs:emulator` | 22 / 106 passed |
| `test:program` (the program guard) / `test:store-webhook:emulator` | 21 / 28 passed |

The new tests:
- **The words** (`tests/ci/fifty-to-one-judge-mail.test.mjs`): every subject, heading and line of the
  five emails and part 6, pinned word for word in both versions; the numbers rule; lists without a
  comma before "and"; entry numbers held whole; the Nigeria line under every due time; "[Test] " and
  the test room's link. Every non-number (a title, a name, markup, a short number) is refused, and
  extra fields never reach an email.
- **When each goes** (same file): no email without the new markers; the 09:00 London edges (08:59
  none, 09:00 and a later tick that day yes, the next day none); 21 and 24 Jan to everyone; 26 and 27
  Jan to the judge with a reading due; none in the test round or once closed; nothing for a removed
  judge, an entry gone or already scored; entries grouped by when they came.
- **For real against the emulators** (`tests/fifty-to-one/judge-mail.emulator.test.mjs`):
  - every trigger through the Functions: a grant, "Send the welcome", opening, a third reading,
    stepping aside, a hand-over (several in one email), a tie reading, closing, the 09:00 reminders,
    the button and its 12 hours;
  - once only: at once from the action, never again from the tick; a failed or timed-out send retried
    with the same key and delivered once; given up after six attempts, which brings the welcome's
    button back;
  - a removed judge and an entry ruled out before its email goes;
  - the test round;
  - in every email sent: no title, no entry text and no judge's name. No address in the ledger or the
    logs.

### Live checks and runs

- Pushed at 12:46 London; the site served `8aa4255a` from 12:51:15 (`/build.json`).
- GET and HEAD only, before (`~/fto-live/before-fto35.txt`) and after (`~/fto-live/after-fto35.txt`):
  identical apart from the build: every page and endpoint answers as before, the status body unchanged
  (`{"control":"auto","full":false,"reopened":false,"rules":true}`), the sitemap still lists the rules
  and the privacy note.
- Every run on the new build watched to completion: **24 of 25 succeeded** (rules and hygiene ×2, reader
  tests, push announce ×2, edition ×5, index reconcile ×2, account scrub ×3, covers apply and schedule
  ×2, proofs mail ×4, square horizon, scheduled withdrawals). **One failed:** "reader tests" on the
  branch push, in the Book Store door test (`tests/gateway/doors.spec.mjs`: "the shop never signalled
  ready in 3 walks"). This round touched no store or gateway file; the same workflow on the same
  commit (the push to `main`) passed; and run 48446384481, before this round, failed the same way. It
  reads as an existing flaky test, not this round's. Not re-run.

---

## FTO-3.4: entry day under load — one copy of each upload, a ceiling on unpacking, and every entry finished or undone (10 Dec 2026)

Cloudflare's 128 MB is per isolate, shared by every request the isolate is handling, and on 5 January
many writers will send at once. This round makes an entry hold its file about once, keeps the PDF
check's memory flat whatever a file unpacks to, and makes every entry either finish or be fully
undone, with a backstop in the housekeeping tick. It adds a crowd test and Ikenna's three page
messages. Live at 09:13 (`9c2c7f29`).

**Nothing in the guard or the tick's authority changed.** The backstop runs in the Functions' tick
(`/api/fifty-to-one/tick`), which already holds the database and storage token; the guard is not
involved. No Cloudflare setting or compatibility date changed (the Pages project's date, read and
left as it is, is 2026-02-25), and no rules deploy was needed.

### Before and after, every bar first

Measured with the FTO-3.1 to FTO-3.3 tools, a fresh process per run, three runs each, before on a
clean copy of `ba5ec52b` and after on this round's code. Memory is the peak of the heap plus
external memory above the Function's baseline (the request already built), sampled every
millisecond.

| bar | before (`ba5ec52b`) | after | |
|---|---|---|---|
| one 10 MB PDF entry, peak | 70.9–71.0 MB | **34.2–42.2 MB** (body as a network delivers it: 34.7 MB) | under 45 MB: **met** |
| one 10 MB Word entry, peak | 72.0 MB | **42.1–44.6 MB** (as a network delivers it: 35.2 MB) | under 45 MB: **met** |
| four 10 MB entries together (2 PDF, 2 Word), one process, peak in all | 171.6–182.4 MB | **65.7–83.7 MB** (as a network delivers them: 72.1–84.4 MB) | under 100 MB: **met** |
| the check's CPU, warm, 10 MB PDF | 14.5–17.3 ms | **14.1–16.2 ms** | no worse than FTO-3.3: **met** |
| the check's CPU, warm, LibreOffice PDF | 11.2–13.9 ms | **11.1–14.0 ms** | **met** |
| the check's CPU, warm, Chromium PDF, alone in its process (five runs) | 7.8–15.0 ms | **7.4–13.0 ms** | **met** |
| the check's own memory, every file (the six producers' files and one whose single stream inflates to the full budget) | ordinary files 0.7–2.3 MB; the full-budget file: grew with what its stream unpacks to (figure kept out of the public report) | **0.7–2.3 MB; the full-budget file 3.3–3.4 MB** | under 8 MB: **met** |
| that file's whole entry request: peak | (kept out, as above) | **16.5–16.7 MB** | under 45 MB: **met** |
| that file's whole entry request: CPU | 701–762 ms | **650–705 ms** | under 2 s: **met** |

- **The two figures for one entry.** The tools build the request first, as before, and its body is a
  Blob. Node reads a Blob body by copying it chunk by chunk, and for the Word file that garbage is
  sometimes still uncollected at the peak: 44.5 MB on two runs of three. The same entry with its body
  as a network delivers it (`FTO_BODY=stream`, a byte stream read straight into the Function's buffer,
  as Cloudflare reads one) is 34.7–35.2 MB on every run. Both are under the bar.
- **Four together, as a network delivers them**, starts from a higher baseline (50.9 MB) because all four
  bodies are built before the measurement starts; above it, 21.2–33.5 MB.
- **The Chromium PDF in run order** (the third file `cpu.measure` reads, so already warm) read 3.6–5.9 ms
  after against 3.8–4.4 before: noise at the scale of a millisecond. Alone in its process, five runs
  each, it is no worse (above). The check's CPU on its own (`check.measure`): 10 MB PDF 19.3–23.9 ms
  (before 19.5–19.7), LibreOffice 25.4–26.1 (26.1–26.5), Chromium 9.3–10.6 (10.5–10.6). The Word
  check's code is unchanged (warm 3.3–4.4 ms, before 3.2–3.3).
- **The whole entry request's CPU** fell with the copies: 10 MB PDF 102–112 → 51–54 ms; 10 MB Word
  115–121 → 77–83 ms.
- On Cloudflare each 256 KB piece of the upload is copied before it is sent, so nothing the runtime
  does with a piece can reach the file; Node sends views. The bytes stored were checked identical on
  workerd itself (Tests, below).

### What shipped

**1. One copy of each upload.** The entry's body is now one line of JSON (the fields, the file's name
and type), a newline, then the file's bytes exactly as they are
(`application/vnd.calvary.fifty-to-one-entry`; `encodeEntryBody` / `decodeEntryBody` in
`app/lib/fiftyToOneEntry.js`). The page sends a Blob of the line and the File, so the browser sends
the file from disk with the same progress bar. The Function reads the body once, into a buffer of the
length it declares (straight into it where the runtime offers a BYOB reader), checks the manuscript
as a view of that buffer, and streams it to staging 256 KB at a time (`putObject` in `_fto.js`: the
multipart frame, the file, the frame's end, through a `FixedLengthStream` on Cloudflare). Nothing
builds a second copy, and fetch is never handed the file whole, which would copy it again. The buffer
is let go as soon as the file is staged. Same fields, limits, checks and messages; the form and the
Function changed together, and a founder's test entry goes through the same path (the browser suite's
test-mode entry passes). A body in the old multipart format is refused as `bad_request`.

**2. A ceiling on unpacking.** An object stream in a PDF is now inflated a piece at a time, and each
piece is checked and let go (`objectStream` in `app/lib/fiftyToOneEntry.js`). Between pieces the
check keeps a few small states, the piece still needed when a name runs across a boundary, and the
table of where the stream's objects start. The rules are FTO-3.3's, unchanged, and so is the
inflation budget: the header's numbers read exactly as `Number()` reads them (long ones too); every
refused name judged from the start of the object that holds it, through strings, `<hex>` strings and
comments; `/Type /Font` anywhere. When an object is said to start inside the header, the stream is
read a second time with the objects known.

**3. Every entry finished or undone.** Once the manuscript has arrived and passed the check, the rest
of the entry is handed to `waitUntil` before its first step, so it runs to its end, connected or not.
Cloudflare's current docs give work passed to `waitUntil` up to 30 seconds after the response is sent
or the client disconnects. The project's compatibility date (2026-02-25, read from the Pages project and not changed) predates the
request-signal flag, and nothing here needs it. Every step has a deadline inside the 30 seconds
(`ENTRY_TIMES`: staged by 12 s, reserved by 14 s, placed and recorded by 21 s, undone by 26 s, the
confirmation by 28 s), and each call takes the time it has left. An entry is either recorded (place
kept, confirmation sent) or undone: the number voided create-only (so a record that got there first
stands), the place given back, the claim released, the staged and placed files deleted.

The backstop (Ikenna's ruling, 10 Dec) is in the housekeeping tick (`returnStrandedPlaces` in
`_house.js`). It gives back any place no entry holds and voids its number, as a failed entry's number
is; it releases a claim left pending for over 15 minutes. It acts only when no claim younger than 15
minutes is pending, only when a second look at least a tick later finds everything exactly as the
first, and only with conditional writes. The tally is read first with its ETag and written back only
if unchanged, and each void is create-only. The second look is my addition. A ruling on eligibility
takes or gives a place a moment before it writes the entry, and a single look could read that moment
as a stranded place. If the latch is set and fewer than 50 entries had arrived (rule 5.1: entries
close once 50 have been received), it clears the latch, so entries are open again. Its count of
arrivals errs only high (after a reopen, what held a place at the reopen plus what has arrived since),
so a latch set by a real 50th entry is never touched. Real tally only, counts only in its logs.

**4. The crowd test** (`tests/fifty-to-one/crowd.emulator.test.mjs`, in the ordinary emulator suite: it
takes about 20 seconds). Sixty writers send at once. Fifty send small files, ten send 10 MB PDFs, and
five lose their connection at different points: while the file is still on its way, before the claim,
at the number, at the record, at the confirmation. It ends with exactly 50 standing entries, every
number an entry or void, nothing for the backstop to do, one number and one confirmation for each
writer who got in, no email for anyone else, and every connected writer who didn't get in told 'full'.

**5. The page's messages**, word for word as ruled:
- the connection drops before the page hears back: “The connection dropped before we could confirm
  your entry. It may still have arrived — if it did, an email with your entry number is on its way, so
  check your inbox before you send it again.”
- an entry from the same account still being saved (409 `busy`): “Your entry from a moment ago is still
  being saved. If no email with your entry number arrives within 15 minutes, send it again.”
- already entered: “This account has already entered Fifty to One — your entry number is in the email
  we sent you. It’s one entry per account.”
- the 503 `busy` from a failed reservation, and every other failure the Function reports, keep
  “failed” (`sendMessage` in `app/lib/fiftyToOneCopy.js`).

### Readings to check

- **The old form format is refused.** A page still open from before the deploy sends multipart and is
  told its entry didn't arrive (`bad_request`, then the 'failed' message); a reload fixes it. Entries
  open on 5 January, so only a founder's test entry could meet this.
- **The second look delays the backstop** by one tick: a place no entry holds is given back 15 to 30
  minutes after it is first seen (longer while a claim younger than 15 minutes is pending).
- **The latch after a reopen.** The backstop's count of arrivals after a reopen errs high, so it may keep
  a latch it could have cleared; it never clears one a real 50th entry set. Reopening by hand stays as it was.
- **Cancellation without `waitUntil` couldn't be shown locally.** In workerd on this machine, work that
  wasn't handed to `waitUntil` also finished after the client went; Cloudflare's docs say it may be
  cancelled, and the emulator tests cut such work off to prove the entry doesn't depend on it.

### Tests

Everything under Node 22.

| suite | result |
|---|---|
| `test:ci` | 2070: 2069 passed, 1 skipped (the full-size files' part of the side-by-side test, which needs `FTO_BIG_FILES`) |
| the side-by-side PDF test with `FTO_BIG_FILES` and `FTO_BUDGET_LEGACY` | 9 passed: identical answers to the frozen FTO-3.2 check on every case, the full-size files and the five budget files included |
| lint (`lint:ratchet`) | 218, held at the baseline |
| `test:fto:emulator` | 147 passed (137 + the dropped-connection suite's 8, the crowd test, the new body's edge cases) |
| `test:fto:form` (browser) | 32 passed, 1 skipped (the opt-in screenshots); 3 new: the three messages |
| build + page suite | `next build` and its stamps passed (the edge-guard step stops locally without the Pages-only `EDGE_LEDGER_KEY`, as always in the codespace); page suite 34 passed |
| `test:account` / `test:account:emulator` | 217 / 33 passed |
| guard: `test:safety-guard:emulator` / `:wrapped` | 15 / 25 and 27 passed |
| `test:limits:emulator` | 17 passed |
| `test:proofs:emulator` | 106 passed |
| `test:program` (the program guard) / `test:store-webhook:emulator` | 21 / 28 passed |
| `tests/fifty-to-one/workerd.check.mjs` (opt-in: Miniflare, workerd 1.20260722, compatibility date 2026-02-25) | all ok: both 10 MB entries stored byte-identical, emailed, nothing left staged; a client that disconnected partway still got a whole entry |

New tests: `tests/fifty-to-one/dropped.emulator.test.mjs` (a writer going at every step boundary; a
failure at every later step, the 50th included; work cut off at every later step, then the backstop;
an undoing that can't finish; deadlines; the backstop's guards, the latch both ways, the test tallies
untouched), `crowd.emulator.test.mjs`, the FTO-3.4 parts of `tests/ci/fifty-to-one-pdf-check.test.mjs`
(320 split-name cases, the split strings, comments, `<<` and object starts, long and odd header
numbers, a fuzz of header numbers against `Number()`, and the budget's three edges), and the copy test's
three messages word for word. The measuring tools take the new body (`tests/fifty-to-one/entry-request.mjs`);
`mem4.measure.mjs` is new.

### Live checks and runs

- Pushed at 09:10 London; the page served the new code at 09:13:39 (its script carries the new body's
  type).
- GET and HEAD only, before (`~/fto-live/before-fto34.txt`) and after: every page and endpoint
  answers as before, the status body unchanged (`{"control":"auto","full":false,"reopened":false,"rules":true}`),
  the sitemap still lists the rules and the privacy note.
- The housekeeping tick on the new build: HTTP 200, `backstop=clear returned=0 voided=0 claims=0
  latchCleared=false` (counts only).
- Every run on the new build watched to completion: 18 of 18 succeeded (reader tests, rules and
  hygiene, push announce ×2, edition ×3, index reconcile ×2, account scrub ×2, covers apply and
  schedule, proofs mail ×2, square horizon, scheduled withdrawals). No rules deploy was needed.

---

## FTO-3.3 — the PDF check's memory (10 Dec 2026)

FTO-3.2's item 0 found that the entry Function's PDF check turned the whole file into one string, so a 10 MB PDF entry peaked at 360–384 MB (Cloudflare allows 128 MB an isolate). This round rewrites that check and changes nothing else.

### Before and after

These are fresh processes, three runs each. "Before" is the live code (`eb15c476`) measured from a clean worktree, and "after" is the rewrite. The tools are FTO-3.2's `mem.measure.mjs` (the whole entry request), FTO-3.1's `cpu.measure.mjs` (the CPU), and a new `check.measure.mjs` (the check on its own). Raw output is in `~/fto-live/fto33-measure.txt`.

| | before | after | the bar (revised with Ikenna, 10 Dec) |
|---|---|---|---|
| the check's own memory, 10 MB PDF | 321.8 MB | **0.7 MB** | under 1 MB: **met** |
| the whole entry request, 10 MB PDF | 360.5–383.6 MB | **70.8–70.9 MB** | no higher than a 10 MB Word entry: **met** |
| the whole entry request, 10 MB Word | 72.0 MB | **72.0 MB** | no higher than before: **met** |
| the check's CPU, 10 MB PDF (warm) | 792–946 ms (FTO-3.1) | **14.5–16.9 ms** | no worse: **met** |
| the check's CPU, LibreOffice PDF (warm) | 37–40 ms | **10.4–11.1 ms** | met |
| the check's CPU, Chromium PDF (warm) | 7.4–7.8 ms | **3.5–3.9 ms** | met |
| the check's own memory, LibreOffice / Chromium PDF | 17.0–32.7 / 8.6 MB | 2.2 / 0.8 MB | |
| the whole entry request's CPU, 10 MB PDF | 651–1,037 ms (FTO-3.1) | 102–111 ms | |

- **The first bar was 64 MB for a 10 MB PDF entry, and it couldn't be met by any change to the check.** The check now uses under 1 MB. The other ~50 MB above the baseline is the entry Function's own handling of the upload: parsing the form, reading the file, and building the request that stores it. That costs the same for any 10 MB file, which is why the Word file sits at 72 MB. I stopped and said so, and Ikenna revised the bar as above.
- **Moved to FTO-3.4:** trimming the upload's copies, and one further memory item.

### What changed

`checkPdf` in `app/lib/fiftyToOneEntry.js` now scans the file's bytes in place:
- `/Encrypt` and every `stream … endstream` are found by searching the bytes where they lie;
- no whole-file string is built, and the file is never copied;
- the only strings are:
  - the structure (the file with every stream's bytes cut out, as before);
  - the 2,048 characters before each stream (its dictionary, as before);
  - each object stream's inflated text, which is checked and dropped before the next one is opened.

  Strings are made in chunks, flat and one byte a character, rather than a character at a time.

It decides by exactly the same rules as before:
- the `/Encrypt` test is the old pattern spelled out on bytes, with the same whitespace a one-byte string's `\s` matches (tab, LF, VT, FF, CR, space, NBSP);
- the stream search resumes where the old pattern did, after an `endstream` and after a miss;
- the old check's quirk of keeping a single character when no `<<` precedes a stream is kept.

The inflation budget is unchanged. Nothing else in the entry Function changed.

### Proof it decides the same

The FTO-3.2 check is frozen, never to be edited, in `tests/fifty-to-one/legacy/fiftyToOneEntry.fto32.mjs`. `tests/ci/fifty-to-one-pdf-check.test.mjs`, which runs in `test:ci` and takes about 9 s, runs both checks on the same files and requires every answer to be identical:
- **41 edge cases:**
  - plain, and with no font (a scan);
  - a font only in an object stream;
  - JavaScript, `/Java#53cript`, a launch action, embedded files, an embedded file, rich media, XFA;
  - names inside a string, a hex string and a comment;
  - a name outside every object;
  - a stray `(` in junk between objects;
  - active content inside an object stream (and inside a string there);
  - a name in an object stream's header;
  - object streams that won't inflate, with an unknown filter, with no filter, with no length, with an indirect length, and with a header that disagrees with `/N`;
  - a stream with no end;
  - CR LF, CR CR LF and a lone CR after `stream`;
  - `endstream` used as a keyword;
  - stream bytes that spell `/JavaScript`;
  - encryption written four ways, and two near misses;
  - the inflation budget;
  - the PDF header later in the first 1 KB;
  - the hand-made PDFs.
- **Every PDF in the test fixtures:** the LibreOffice and Chromium producers' files.
- **The FTO-3.1 producers' full-size files** (the novel from LibreOffice and Chromium, and the 10 MB PDF), run here with `FTO_BIG_FILES`. They are kept out of the repo, so this part skips in CI.
- **A 10 MB file of each kind:** one picture, many text streams, many object streams, a scan, active content at the end, and encrypted.

Every answer was identical. Several cases are also asserted outright (accepted, `no_text`, `pdf_active_content`, `pdf_unreadable`, `encrypted`, `too_large_unpacked`), so "the same" can't mean "the same mistake twice".

### Tests (all under Node 22)

| suite | result |
|---|---|
| `test:ci` | 2064: 2063 passed, 1 skipped (the full-size files' part of the side-by-side test, which needs `FTO_BIG_FILES`; run here, identical) |
| lint (`lint:ratchet`) | 218, held at the baseline |
| `test:fto:emulator` | 137 passed |
| `test:fto:form` (browser) | 29 passed, 1 skipped (the opt-in screenshots) |
| build + page suite | `next build` and its stamps passed (the edge-guard step stops locally without the Pages-only `EDGE_LEDGER_KEY`, as always in the codespace); page suite 34 passed |
| `test:account` / `test:account:emulator` | 217 / 33 passed |
| guard: `test:safety-guard:emulator` / `:wrapped` | 15 / 25 and 27 passed |
| `test:limits:emulator` | 17 passed |
| `test:proofs:emulator` | 106 passed |
| `test:program` / store webhook | 21 / 28 passed |

### Live checks and runs

- **Live:** `ba5ec52b` committed and pushed at 07:05 London on 10 Dec (the branch, then `main` by fast-forward). `build.json` showed `ba5ec52b0914` at 07:08.
- **GET and HEAD after the deploy** (the snapshots are in `~/fto-live/`): identical to the before-snapshot, as expected for a change inside the entry Function's check.
- **Runs on `ba5ec52b`, watched to the end:** all 20 green, both pairs of push runs and the scheduled launch check included. Nothing was re-run, cancelled or dispatched by me.
- **The housekeeping tick** printed counts only, with nothing due or made.
- No rules deploy was needed.

---

## FTO-3.2 — the judging room and round one (10 Dec 2026)

Built to the judging-room mock Ikenna approved on 10 Dec: part 1 (the pile), part 2 (reading and scoring) and part 4 (the founders' view of the round), for round one. The mock is not committed and none of its samples ship. His rulings of 10 Dec are recorded in `docs/FIFTY-TO-ONE.md`, "Judging (FTO-3.x)". No rules deploy: every new node (`judges`, `rounds`, and their `test/` twins) sits under `fifty_to_one`, closed to every client.

### 0. Measured first: the entry Function's peak memory, against 128 MB an isolate

**Nothing about it was changed this round, as the brief says. Ikenna decides.**

**How it was measured.** One entry per fresh Node process, through `handleEnter` on the emulators, after two garbage collections. The JS heap plus external memory (where ArrayBuffers are counted) was sampled every millisecond: what a Worker's 128 MB covers. The tool is `tests/fifty-to-one/mem.measure.mjs`. Three runs each; the raw output is kept in `~/fto-live/mem-fto32.txt`. It is a guide, not workerd itself: Node's own buffers for the emulators' sockets are counted here too.

| file | size | baseline (modules, harness) | peak | of 128 MB |
|---|---|---|---|---|
| Word, 10 MB (picture-padded) | 9.82 MB | 21.1 MB | **72.0 MB** (51 MB above baseline), all three runs | **56%** |
| PDF, 10 MB (picture-padded) | 9.71 MB | 21.0 MB | **360–384 MB** (339–363 MB above baseline) | **281–300%: about three times over** |
| Word, pandoc, 0.16 MB | 0.16 MB | 11.4 MB | 16.0 MB | 12% |
| PDF, Chromium, 0.45 MB | 0.45 MB | 11.7 MB | 24.1 MB | 19% |
| PDF, LibreOffice, 0.78 MB | 0.78 MB | 12.1 MB | 30.6 MB | 24% |

- **The PDF check is the cause.** `checkManuscript` alone on the 10 MB PDF peaks **312 MB** above baseline.
  - It builds the whole file as a JavaScript string one character at a time.
  - It then builds a second "skeleton" string and runs regular expressions over both.
- **If workerd behaves as Node does here, a PDF of about 3 MB or more would exceed 128 MB.** The Worker would stop with an exceeded-memory error, and the writer would see the failure message. Word files of any size up to 10 MB stay inside the limit.
- **Ways to fix it, for Ikenna's decision:**
  - scan the PDF's bytes without turning them into one string (the likely fix, within the same check);
  - move the PDF check to the scheduled job.

**Corrected: the CPU.** FTO-3.1 measured the CPU against the free plan's 10 ms. The account has been on **Workers Paid since 18 November 2026**: 30 s of CPU a request by default, and 10,000 subrequests. FTO-3.1's largest request, about 1 s, is well inside that. The docs and the code comments are corrected. FTO-3.1's own report is left as written, as reports are never replaced; this paragraph is the correction. The 45-subrequest budgets stay as they are.

### What shipped

1. **Judges.**
   - **The grant.** On `/admin/fifty-to-one` ("Judging", "The panel"), a founder grants access by the email of a Calvary account and types the judge's name as the panel uses it. That name goes in the watermark and the admin view.
   - **What's kept.** Only the uid: `fifty_to_one/judges/{uid}` = `{ name, grantedAt, grantedBy }`.
   - **Refusals:** an unknown email, an unconfirmed one, a duplicate, and the names keeper. The other way round, a judge can't be made names keeper (rule 8.2).
   - **Founders can be judges.**
   - **Removal** is refused while the judge holds entries still to score.
   - **Logged:** every grant and removal.
2. **The judging room, `/fifty-to-one/judging`** (noindex, not in the sitemap), for judges only, on a computer and a phone.
   - **The pile, as part 1:**
     - the round, its deadline, "7 of 20 scored", "Signed in as …" and the sealed notice;
     - third reads first, in gold;
     - then still to score: "Scored 7, not submitted yet", "Opened, not scored yet" or "Not opened yet", with "Carry on" or "Read" (four shown, then "Show the other N");
     - then scored: "Your score: 8", "Look again".
   - **Reading, as part 2:**
     - the **judges' copy only**, and only while it is cleared and current;
     - the synopsis, and the paragraphs up to the 5,000-word cut, ending "The first 5,000 words end here." The server never sends a word past the cut;
     - the judge's name and the entry number faint across the page.
   - **The blocks:** copying, cutting, right-clicking, selecting and dragging are blocked, and printing gives a blank page.
   - **Scoring:**
     - 1–10 against "How much do you want to read the rest of this book?", saved as it's picked;
     - a private note saved as it's typed ("Saved at …");
     - "Submit your score", with a confirm, after which both are locked.
   - **Stepping aside:** "I recognise this entry" works until the score is submitted. The entry goes to the least busy judge who doesn't hold it and never held it, and it's logged.
   - **Refused:** an entry outside the judge's own pile (403). A non-judge reads "This page is for the judges."
3. **Round one.**
   - **Opening.** "Open round one" (founders) works from 00:00 Fri 15 Jan, with three judges at least, once every standing entry is eligible and its copy cleared.
     - **The share-out** spreads the entries over every pair of judges as evenly as the count allows: 50 entries give ten pairs of five and 20 each; 43 give 17–18; 37 give 14–15.
     - It's recorded whole, so it can be explained later.
   - **Third reads (rule 8.3).** At a gap of five or more, the least busy judge who hasn't read the entry gets it at the top of their pile. A create-only lock means only one is ever given.
   - **Sealed.** While the round is open, founders see each judge's progress only (part 4's table: scored, third reads, last in), never a score or a note.
   - **Handing over.** After the deadline, "Hand over what's left" moves a judge's unscored entries to the least busy judges. Logged.
   - **Entries leaving.** An entry ruled ineligible or withdrawn mid-round leaves every pile, and its scores don't count.
   - **Closing.** "Close round one" works from 00:00 Mon 25 Jan, once every score and third read is in.
     - Each mark is the average of the entry's two or three scores, compared exactly; the 25 highest make the longlist.
     - **A tie at 25th** gives each tied entry with only two scores to the least busy judge who hasn't read it. The round shows "settling"; closing again once those are in settles the cut, and a tie still left is "Tie: panel votes".
   - **The result**, as part 4:
     - place ("22="), entry, title, scores, average and result;
     - a table of every judge's own scores, entry by entry, for the founders;
     - "Copy the longlist, titles only".

     Judges see none of it.
   - **The record.** The longlisted entries get `entries/{no}/result = { stage: 'longlist', published: false }` for round two and the announcements.
4. **The test round.** The same thing with test entries and test judges, under `fifty_to_one/test/`, with no dates, kept wholly apart, ready for the dry run before 15 January. "Clear test entries" removes it; the test panel stays.
5. **The access log** names a judge as "A judge (…tail)", and lists the judging actions in words. A test-round action is marked "(test round)". Nothing is logged with an entry's text or title.

### Readings to check

- **Part 4's "Close round one" line.** The mock reads "Opens at 00:00 on Monday 25 January, or once every score is in", but the ruling says from 00:00 on 25 January *once* every score and third read is in. I built the ruling, and the line reads "…, once every score and third read is in."
- **The third read's due date** is the mock's "Tuesday 26 January". No ruling set it.
- **Not built:** part 4's "Remind those still reading" (it would email the judges, and nothing in the brief asked for it), and rounds two, three and the final.
- **A founder who is also a judge** reads at `/fifty-to-one/judging` like any judge. Their scores are sealed from them, as from every founder, until the round closes.

### Tests (all under Node 22)

| suite | result |
|---|---|
| `test:ci` | 2060 passed (the first run caught one: the note box was a plain `<textarea>`, which the house rule refuses; it is `GrowTextarea` now) |
| lint (`lint:ratchet`) | 218, held at the baseline |
| `test:fto:emulator` | 137 passed |
| `test:fto:form` (browser) | 29 passed, 1 skipped (the opt-in screenshots); the four judging tests rerun after the fix, 4 passed |
| build + page suite | `next build` and its stamps passed, `/fifty-to-one/judging` exported (the edge-guard step stops locally without the Pages-only `EDGE_LEDGER_KEY`, as always in the codespace); page suite 34 passed |
| `test:account` / `test:account:emulator` | 217 / 33 passed |
| guard: `test:safety-guard:emulator` / `:wrapped` | 15 / 25 and 27 passed |
| `test:limits:emulator` | 17 passed |
| `test:proofs:emulator` | 106 passed |
| `test:program` / store webhook | 21 / 28 passed |

New:
- **`tests/ci/fifty-to-one-rounds.test.mjs` (10).** Covers:
  - the dates;
  - the share-out for 50, 43 and 37;
  - the least busy judge;
  - third reads at five apart and not at four;
  - the pile's order;
  - sealed progress;
  - the marks, places and the 25;
  - a tie at 25th given readings, settled by them, or left to the panel;
  - fewer than 25 entries;
  - names and scores.
- **`tests/fifty-to-one/judging.emulator.test.mjs` (11).** Covers:
  - the grant and its refusals, both ways round with the keeper;
  - opening's gates and the share-out;
  - the pile and the reading view by role, with another judge's entry refused for every action;
  - the judges' copy only while cleared, cut at 5,000 words, with no word past the cut;
  - scoring, the note, submitting and locking;
  - stepping aside and its reassignment;
  - third reads;
  - sealed from founders and from other judges;
  - handing over;
  - an entry leaving mid-round;
  - closing (the times, the marks, the 25, a tie going to third readings, a tie left for the panel);
  - founders seeing every judge's scores and judges never;
  - the test round kept apart and cleared.
- **Browser, at 390 px and at desktop width:**
  - the pile, reading and scoring as parts 1 and 2;
  - the three blocks (copy and cut events cancelled, right-click cancelled, selection off, the print media blank);
  - the score locked and back in the pile;
  - a stranger and another judge's entry refused;
  - part 4: sealed progress while open, then the result with every judge's scores after closing.
- **Page suite:** the built judging page is noindex, kept out of the sitemap, asks a signed-out visitor to sign in, and has no sideways scroll at either width. Its signed-in views need the Functions, so they're checked in the browser suite.

### Live checks and runs

- **Live:** `f37d7c27` committed and pushed at 05:23 London on 10 Dec (the branch, then `main` by fast-forward). `build.json` showed `f37d7c2769d1` at 05:27.
- **GET and HEAD after the deploy** (the snapshots are in `~/fto-live/`). Exactly one change from the before-snapshot: `/fifty-to-one/judging` went from 404 to 200, and it carries `<meta name="robots" content="noindex, nofollow, nocache"/>`. The new `judging` and `rounds` endpoints answer 404 to a GET before and after, like the other POST-only endpoints. Nothing else changed.
- **Runs on `f37d7c27`, watched to the end:** all 18 green, both pairs of push runs included. Nothing was re-run, cancelled or dispatched by me.
- **The housekeeping tick:** the mail, tick, housekeeping and copies lines were all counts, nothing due or made (there are no entries on the live site yet), and both accounts hold the four permissions.
- No rules deploy was needed.

---

## FTO-3.1 — the judging build begins: reading copies, the names check, real word counts and the door check (10 Dec 2026)

Built to the judging-room mock Ikenna approved on 10 Dec (part 5, and the reading copies that part 2 will show). The mock is not committed and none of its samples ship. His rulings 1–5 for this round, and the mock's judging rulings, are in `docs/FIFTY-TO-ONE.md`, "Judging (FTO-3.x)". No rules deploy: the two new nodes (`fifty_to_one/copies`, `fifty_to_one/names_check`) sit under `fifty_to_one`, closed to every client.

### 0. Measured first: what one entry costs in CPU, against the free plan's 10 ms

**Nothing about it was changed this round, as the brief says. Ikenna decides.**

**How it was measured.** `process.cpuUsage()` under Node 22, user plus system, as a guide to the Workers runtime: the same V8, but not the same machine or isolate. The tool is `tests/fifty-to-one/cpu.measure.mjs`, run by hand on the emulators. Three runs; the raw output is kept in `~/fto-live/cpu-fto31.txt`.
- **"Checks"** is `checkManuscript` alone, the new door check included.
- **"Whole request"** is `handleEnter` for one entry: the form parse, the checks, the claim, the upload and copy, the record and the confirmation. The emulators' own work isn't counted, only the Function's.

**The files.** FTO-2.2's corpus of 1,378 real files was fetched read-only at the time and isn't on disk any more. I made the same producers again (`scripts/fifty-to-one/make-test-files.mjs`):
- an invented novel of 101,795 words in 30 chapters, as Word from pandoc and LibreOffice, and as PDF from LibreOffice and Chromium (Skia, the engine Google Docs draws its PDFs with);
- 10 MB versions padded with a picture: Word at 9.82 MiB and PDF at 9.71 MiB.

Pages and Google Docs files are still stand-ins, as they were in FTO-2.2.

| file | size | checks, cold | checks, warm (median of 5) | whole request | against 10 ms |
|---|---|---|---|---|---|
| Word, pandoc | 0.16 MB | 2.8–3.9 ms | 2.7–2.9 ms | 18–22 ms | checks under; request 1.8–2.2× over |
| Word, LibreOffice | 0.16 MB | 4.3–4.8 ms | 2.0–3.3 ms | 16–23 ms | checks under; request 1.6–2.3× over |
| Word, 10 MB | 9.82 MB | 13–18 ms | 3.3–4.2 ms | 112–124 ms | checks under once warm; request 11–12× over |
| PDF, Chromium | 0.45 MB | 10–15 ms | 7.4–7.8 ms | 33–40 ms | checks under once warm; request 3.3–4× over |
| PDF, LibreOffice | 0.78 MB | 39–42 ms | 37–40 ms | 53–62 ms | checks 4× over; request 5–6× over |
| PDF, 10 MB | 9.71 MB | 914–1,055 ms | 792–946 ms | 651–1,037 ms | about 80–100× over |

- **The PDF check is the cost.** It turns the whole file into a string one character at a time and scans it, then inflates every object stream. So it grows with the file's size, not its text.
- **The Word check stays cheap** (2–4 ms). It reads only the parts it needs, and the new door check stops as soon as it has seen 100 letters.
- **The whole request is over 10 ms for every file**, even the smallest Word file. Beyond the checks, it parses the multipart form, builds the upload and copy requests, and signs the service token.
- **What Error 1102 would mean.** If Cloudflare's limit is enforced as written, an entry could fail at random, usually with a PDF. The writer would see the failure message, and the staged file would be swept within 24 hours. The options are for Ikenna:
  - the Workers Paid plan raises the CPU limit to 30 s a request, as Cloudflare publishes it (check the current terms; the cheapest change);
  - the PDF check could move to the scheduled job and accept PDFs provisionally;
  - the scan could be made cheaper.
- The two runs where the 10 MB PDF request answered 401 were the Auth emulator dropping an idle connection after the long check, not the Function; run 3 and two earlier runs give 651–1,037 ms.

### What shipped

1. **Reading copies (ruling 1).**
   - **When and where.** The scheduled job makes them under Node, never in a Function, every 15 minutes in the existing proofs-mail step, at most four a tick. Every real and test entry gets one; a withdrawn or ineligible entry gets none.
   - **From Word:**
     - the text as Word shows it: field results kept, field codes dropped;
     - tracked insertions kept; deletions and moves-from dropped;
     - hidden text dropped; comments, headers and footers never read;
     - text boxes kept once;
     - footnotes left out, and **counted**: the list says "N footnotes left out of it".
   - **From PDF** (pdf.js 5.5.207, the legacy Node build, pinned exact as a dev dependency):
     - lines rebuilt into paragraphs;
     - running headers and footers and page numbers removed;
     - end-of-line hyphens rejoined;
     - italics and bold taken from the font's name.

     Its optional `@napi-rs/canvas ^0.1.95` is held to the covers' exact 1.0.6 by an override, so no second native canvas is installed. The lockfile was regenerated with npm 11: 23 lines added, none removed.
   - **How the four producers compare.** All four give the same copy of the 2,432-word fixture, word for word: 28 paragraphs, 4 headings, the same italics, the running header gone.
     - On the 101,853-word novel, both Word copies have all 1,050 paragraphs.
     - The PDFs join 11 (LibreOffice) and 16 (Chromium) of 1,038 paragraphs to the one before. No word is lost. It happens where a paragraph's last line is full and the next has no indent and no extra gap, so it can't be told apart. I didn't tune the rules to the invented text.
   - **Time.** Converting the full novel takes 0.1 s from Word and 1.7–2.6 s from PDF, in the job.
   - **Storage.**
     - Copies, hits and judges' copies live under `copies/{no}/` in the entries bucket (`test/copies/{T}/` for tests).
     - They're written **create-only** through the guard's manifest mode, which now also allows creating an object that doesn't exist yet. It still refuses overwrites and re-labels, and still keeps no bytes.
     - The records live in `fifty_to_one/copies` and `fifty_to_one/names_check`.
   - **Failures.** A copy that can't be made is recorded by code, and the list says so in words.
   - **Removal.** Withdrawal, account deletion, "Clear test entries" and the 8 May run all remove the copies and both records (8 May keeps the winner's records).
   - **The job's logs.** It prints counts and its own codes only. The console is silenced while a parser runs. A test runs the real script and fails on any other line, or on a name, a title, a file name or a parser's word.
2. **The names check (part 5, rulings 2 and 3), for the names keeper only.**
   - **What's searched:** the full name, the pen name, a first-and-last form ("Ada Nwosu" for "Ada Q. Nwosu"), and each part of two letters or more. Case is ignored, only whole words match, and possessives are included. A character who shares the name is found too.
   - **Where each hit is:** the title page, "PAGE n, IN THE TEXT" (300 words a page), or the synopsis, with six words either side.
   - **Her controls:**
     - "Take it out", "Not the writer’s name" and "Undo";
     - "Read the whole copy", with "Take this paragraph out";
     - "Clear for the judges" once every hit is settled, with "41 of 47 cleared";
     - "Reopen" at any time.
   - **On clearing**, the job writes the judges' copy:
     - every name taken out reads "[name removed]";
     - every passage reads "[passage removed]";
     - the cuts at 5,000 and 15,000 words fall at the nearest paragraph end.

     Reopening deletes it at once. A reopen that lands while the job is writing makes the job delete what it just wrote (tested).
   - **Founders** get 403 on the names check. Every view of names, read of a copy, and decision is logged. The hits and their surrounding words live only in the bucket, never in the database or its backups.
3. **Real word counts (ruling 4).** Founders and the keeper see "72,000 words, the writer’s count · 71,834 in the reading copy", each flagged in red outside 40,000–100,000. Founders also see each copy's state (not made yet, couldn't be made, to check, cleared) and never a name.
4. **The door check (ruling 5).** Ikenna's message is in the form's messages, and the same check runs in the form and the Function. It's decided from the file's structure, never by extracting the text:
   - a PDF whose structure and object streams name no font;
   - a Word document part with fewer than 100 letters of text, read a chunk at a time and never past 256 KB.

   The test fixtures gained a font and a real sentence to pass it.

### Readings to check

- **The judging build must read only `copies.judges.object`** while `names_check.cleared` is set. Nothing else is a cleared copy.
- **An initial alone is never searched.** "A." would match every "a". A writer known by initials ("A. J. Quill") is still found by the whole pen name, the first-and-last form, and the surname.
- **Live test entries will get copies on the first tick.** Any test entries on the live site get reading copies, and the hits will name the founder who made them, visible to the names keeper only. That is the trial working as intended.

### Tests (all under Node 22)

| suite | result |
|---|---|
| `test:ci` | 2050 passed |
| lint (`lint:ratchet`) | 218, held at the baseline |
| `test:fto:emulator` | 126 passed |
| `test:fto:form` (browser) | 25 passed, 1 skipped (the opt-in screenshots) |
| build + page suite | `next build` and its stamps passed (the edge-guard step stops locally without the Pages-only `EDGE_LEDGER_KEY`, as always in the codespace); page suite 32 passed |
| `test:account` / `test:account:emulator` | 217 / 33 passed |
| guard: `test:safety-guard:emulator` / `:wrapped` | 15 / 25 and 27 passed |
| `test:limits:emulator` | 17 passed: the heaviest account deletion still takes at most two calls, with a withdrawal's cost up from 10 to 15 for the copy's listing and deletes |
| `test:proofs:emulator` | 106 passed |
| `test:program` / store webhook | 21 / 28 passed |

New:
- **`tests/ci/fifty-to-one-reading-copy.test.mjs` (10).**
  - the four real-producer files reading the same, with the same hits;
  - Word edge cases: tracked changes, moves, hidden text, complex and simple fields, a footnote, a comment, header and footer parts, a text box, scene breaks, headings, bold and italic;
  - PDF edge cases: running header, page numbers, a hyphen, italics by font, indents, a page break, a scan;
  - unreadable files as codes;
  - the name search: parts, possessives, case, whole words, the title page and pages;
  - the judges' copy holding no name taken out, with a kept name staying;
  - the cuts at paragraph ends;
  - the states and flags.
- **The door check (`fifty-to-one-entry`):** a scan, a font inside an object stream, a picture-only Word file, and a part still going past 256 KB.
- **`tests/fifty-to-one/copies.emulator.test.mjs` (11), through the real guard.** Covers:
  - copies for both kinds of file, and none for void or ineligible entries;
  - a code for a damaged file;
  - test entries;
  - the roles;
  - the word counts;
  - the whole names check with clear and reopen, including the race;
  - removal on withdrawal, account deletion, clearing the tests and the 8 May run;
  - the door check both ways;
  - the job printing counts only.
- **Browser:** the keeper clearing a copy hit by hit as in part 5 (undo, a passage, clear); the founder seeing the state and both counts, flagged, with no name; a scanned PDF turned away with Ikenna's words.
- **The guard:** create-only uploads allowed in manifest mode, overwrites and re-labels refused.

### Ikenna: the live trial, what's new

The runbook in `docs/FIFTY-TO-ONE.md` now runs 1–17:
- **Step 7, the door check:** choose a scanned PDF and see the message.
- **Step 8, the word counts:** the two counts on each test entry.
- **Step 12, the names check:** her page, "Clear the reading copies", Take it out, Not the writer’s name, Undo, Read the whole copy, Clear for the judges, Reopen.

Have a scanned PDF ready alongside the three files.

### Live checks and runs

- **Live:** `df8435b1` committed and pushed at 04:08 London on 10 Dec (the branch, then `main` by fast-forward). `build.json` showed `df8435b12034` at 04:12.
- **GET and HEAD after the deploy** (the snapshots are in `~/fto-live/`): identical to the before-snapshot, the new `GET /api/fifty-to-one/names-check` included (404 before and after, like the other POST-only endpoints). Both pages answer 200, the status says the rules are published, and the sitemap lists both pages.
- **Runs on `df8435b1`, watched to the end:** all 21 green, both pairs of push runs included. Nothing was re-run, cancelled or dispatched by me. CI installed pdf.js from the new lockfile.
- **The housekeeping ticks** (proofs mail, scheduled and dispatched) ran the new step: `[fifty-to-one-copies] APPLY made=0 failed=0 judges=0 withdrawn=0 waiting=0 codes=none`. There are no entries on the live site yet, test or real. The bucket check: both accounts hold the four permissions, nothing missing. No guard write was needed.
- No rules deploy was needed.

---

## FTO-2.7 — the full rules go live: the rules page, the privacy note, the privacy box, the ineligibility email and RULES_VERSION (10 Dec 2026)

Built to the mock Ikenna approved on 10 Dec, wording and all. The mock is not committed, and none of its samples ship (a test checks the email for them). His rulings of 10 Dec are recorded in
`docs/FIFTY-TO-ONE.md`, "Rulings (Ikenna, 10 Dec 2026): the rules go live (FTO-2.7)". No rules
deploy: the one new node (`fifty_to_one/ineligible_mail`) sits under `fifty_to_one`, closed to every
client.

### What shipped

1. **`/fifty-to-one/rules`.** Part 6's text, character for character, kept in one data module
   (`app/lib/fiftyToOneRules.js`), with the one change the mock asks for: 11.5 is the link to the
   privacy note.
   - **Text checks.** A pure test compares the module with a committed fixture of part 6
     (`tests/fifty-to-one/rules-part6.txt`, the public rules text only). The page suite rebuilds the
     text from the built page and compares it whole; one character off fails both.
   - **Anchors.** Every clause keeps its number and has its own anchor (`#c-4-1`), unique on the
     page; the contents link to `#s-1` … `#s-12`.
   - **Layout.** As part 1: the contents beside the text on a computer and above it on a phone.
     There is no sideways scroll, and each clause number sits on its text's first baseline (measured
     within 0.5 px, at both widths).
   - **"Last updated: 10 December 2026"** is drawn from `RULES_VERSION`, so the two can't disagree.
2. **`/fifty-to-one/privacy`.** Part 2, word for word (`app/lib/fiftyToOnePrivacy.js`, held to its own
   fixture), "Last updated: 10 December 2026".
   - Both pages have the site's header and footer, the same link card as `/fifty-to-one`, their own
     canonical address, and are listed in the sitemap.
3. **The competition page.**
   - The privacy box takes part 3's text and "Read the privacy note".
   - Questions ends with "Read the full rules" and "Privacy note".
   - In the form, "the rules" in "I agree to the rules" opens the rules page in a new tab. The link
     now covers "the rules", where it was "rules" alone.
4. **`RULES_VERSION = '2026-12-10'`** (the London date of the push).
   - The status endpoint now says `rules: true`, and real entries open by the clock at 00:00 on
     5 January. That is proved on the emulators with the shipped version, not an injected one.
   - Every entry stores the version.
   - Test mode is unchanged.
   - When the status can't be read, the page now falls back to the build's own version, so a status
     outage can't hide an open competition.
5. **The ineligibility email** (parts 4 and 5).
   - **On the admin list:** "Email the writer" on an entry ruled ineligible, for founders and the
     names keeper. The confirm step shows the reason exactly as the writer will read it.
   - **"Other":** the dialog asks for the rule (a clause number, checked against the rules) and says
     the note goes to the writer word for word.
   - **Each rule number** in the email links to its clause.
   - **How it's sent:** from `FROM_EMAIL`, replies to contact@, with "[Test]" first on a test entry.
   - **Once per eligibility decision:** a ledger plus a Resend idempotency key; a second press is
     refused, and a new decision is a new email.
   - **Retries:** a failed send is retried by the 15-minute mail tick. A send whose decision has
     changed since is closed, not sent.
   - **Refusals:** an entry that isn't ineligible is refused.
   - **Address:** never logged, stored or returned.
   - **The list** shows when it went.
   - **Clean-up:** the ledger goes with a withdrawal, with "Clear test entries", and on 8 May.
   - **The trial runbook** has a step for it (step 12).
6. **The confirmation email.**
   - "Entries are judged blind, so the judges don’t see your name unless your novel is a finalist."
   - "the rules" in "check every entry against the rules" links to the rules page (in the HTML part;
     the plain-text part keeps the same words).
7. **The two failing proofs tests.** The test was wrong, not the code.
   - **Cause:** on 28 Nov, QUIZ-1 made the quiz editor save through `splitQuiz`
     (`app/lib/quizSplit.js`), but `tests/proofs/cms.emulator.mjs` runs that handler with a hand-built
     scope that was never given the helper. Both handlers therefore threw, the test's do-nothing
     `setError` swallowed the reason, and the test reported only "nothing was written".
   - **Fix:** the scope now gets `splitQuiz` and `mergeQuiz`, and `setError` messages reach the
     assertion, so a failure like this names its reason. Only the test's own invented story and
     empty quiz were used.
   - **Result:** 106 of 106, where it was 104 on unchanged `main`.

### The editorial chat's two checks

- **6.4's "up to 10 MB" matches the build:** `LIMITS.manuscriptBytes` is 10 × 1024 × 1024, checked
  against the clause's text in `tests/ci/fifty-to-one-rules.test.mjs`; the entry Function's refusal
  of a larger file was already tested in the entry suites.
- **11.5 links to the privacy note:** `/fifty-to-one/privacy`, checked in the module test and on the
  built page.

### Tests (all under Node 22)

| suite | result |
|---|---|
| `test:ci` | 2039 passed |
| lint (`lint:ratchet`) | 218, held at the baseline |
| `test:fto:emulator` | 115 passed |
| `test:fto:form` (browser) | 23 passed, 1 skipped (the opt-in screenshots) |
| build + page suite | `next build` and its stamps passed (the edge-guard step stops locally without the Pages-only `EDGE_LEDGER_KEY`, as always in the codespace); page suite 32 passed (16 at 390 px, 16 at 1440 px) |
| `test:account` / `test:account:emulator` | 217 / 33 passed |
| guard: `test:safety-guard:emulator` / `:wrapped` | 15 / 25 and 27 passed |
| `test:limits:emulator` | 17 passed |
| `test:proofs:emulator` | 106 passed (104 before the fix) |
| `test:program` / store webhook | 21 / 28 passed |

New:
- **`tests/ci/fifty-to-one-rules.test.mjs` (9).** Covers:
  - the rules against part 6, character for character, with only the date line and 11.5 differing;
  - the date and `RULES_VERSION` moving together;
  - 54 clauses with unique anchors;
  - every mark lying on words already in the text;
  - the two editorial checks;
  - the privacy note against part 2;
  - no straight quotes;
  - all twelve reasons as part 5 has them (a second, independent transcription), with their links;
  - part 4's words and the "[Test]" subject.
- **`tests/fifty-to-one/ineligible.emulator.test.mjs` (11).** Covers:
  - all twelve reasons sent through the real endpoint;
  - "Other" needing a real clause;
  - the roles;
  - no address anywhere;
  - once per decision, with a new decision sending a new email;
  - refused for pending, eligible and withdrawn entries;
  - retried by the tick with the same key and delivered once;
  - a superseded failure closed, not sent;
  - the test prefix and clearing;
  - the withdrawal taking the ledger;
  - the confirmation's new line.
- **`enter.emulator`:** entries open at 00:00 on 5 January with the shipped `RULES_VERSION`, and the
  entry stores it.
- **`functions.emulator`:** the status says the rules are published.
- **Browser:**
  - no form before 5 January with the rules published, and the form at 00:00 through the real status;
  - the new-tab rules link, keeping a half-filled form;
  - "Email the writer" for Other (rule asked, preview, sent once) and for a standard reason.
- **Page suite:**
  - both pages' text rebuilt from the DOM and compared whole;
  - every anchor;
  - the contents beside the text or above it;
  - the baselines;
  - the mock's colours and sizes;
  - the link cards and the sitemap;
  - the privacy box and the Questions links.

### Ikenna: the live trial, what's new

The runbook in `docs/FIFTY-TO-ONE.md` gains step 12, **Email the writer**:
- On T-003 (marked ineligible in step 11), press **Email the writer**. The box shows the reason as
  the writer will read it; for "Other", type the rule's number first.
- Press **Send the email**. An email titled "[Test] About your Fifty to One entry: T-003" arrives,
  and its rule number opens that clause of the rules.
- The row then says when it went.

Steps 13–15 are the old 12–14.

### Live checks and runs

- **Live:** `7dba429b` committed at 02:46 London and pushed at 02:47 on Thursday 10 December, the
  same London date as `RULES_VERSION` and both pages' "Last updated". `build.json` showed
  `7dba429bbc0d` at 02:50.
- **GET and HEAD after the deploy** (the snapshots are in `~/fto-live/`). Against the
  before-snapshot, exactly these changed:
  - `/fifty-to-one/rules` and `/fifty-to-one/privacy`: 404 → 200 (GET and HEAD);
  - the status body: `"rules":false` → `"rules":true`;
  - the sitemap now lists both pages.

  Every other answer is unchanged, including `GET /api/fifty-to-one/ineligible-mail`, which is 404
  like the other POST-only endpoints.
- **Runs on `7dba429b`, watched to the end:** all 27 green, both pairs of push runs included.
  Nothing was re-run, cancelled or dispatched by me.
- **The mail tick** prints its new half: confirmations and ineligibility emails both due 0.
- **The housekeeping tick:** test mode open, cleared 0/0, both accounts holding the four
  permissions with nothing missing, no guard write.
- No rules deploy was needed.

---

## FTO-2.6 — the entry system meets the full rules: downloads, Withdraw, the window, the reopen line, the reply address, the 8 May deletion's reach (10 Dec 2026)

Ikenna's rulings of 10 Dec (all yes), and the two "as built" confirmations, are recorded in
`docs/FIFTY-TO-ONE.md`, "Rulings (Ikenna, 10 Dec 2026)". No rules deploy: nothing new sits outside
`fifty_to_one`, which is closed to every client. Not in this round, by the brief: the rules page,
the privacy note, the page's privacy box and the ineligibility email (FTO-2.7).

### What shipped

1. **Downloads (rule 8.2).** `POST /api/fifty-to-one/download`:
   - a **real** entry's manuscript and synopsis download for the **names keeper only**; a founder gets 403 `keeper_only` and nothing is logged;
   - **test** entries download for founders (and the keeper), so the trial still works;
   - the same 60-second signed link, the same save-as names (`F2O-007-manuscript.docx`), every download logged by uid.
   - On the admin page the founders' list shows no download buttons on real entries, and says why ("rule 8.2").
2. **Withdraw (rules 4.4 and 11.3).** A **Withdraw** button on each entry, for founders and the names keeper, until 00:00 London on 8 April 2027 (`POST /api/fifty-to-one/withdraw`, 409 `closed` from then; the button disappears).
   - The dialog asks for the address the writer's request came from, then a confirm step ("Withdraw F2O-nnn?"), then one call.
   - The server compares it, trimmed and ignoring case, with the identity record's address. Neither address is stored, logged or returned.
   - **A mismatch** changes nothing and says "That isn’t the address this entry came from." Logged as `withdraw:mismatch`.
   - **A match** runs the account deletion's own step (`withdrawEntry`, split out of FTO-2.5's `withdrawForDeletion`, which now calls it). The files, identity record and mail ledger go at once, then the claim (found by its entry number); a void marker `{ state: 'void', why: 'withdrawn' }` stays; a standing entry frees its place exactly once; the latch is untouched. Logged as `withdrawn`, by the person who pressed it. Before 8 April, withdrawing the winner clears the winner (logged).
   - A withdrawal that stopped part way is finished by the next press. The list now says "Withdrawn" on such a row, rather than "didn’t complete".
   - It works on test entries, and the trial runbook has a step for it (step 12).
3. **The window (rule 5.3; supersedes F1).** `heroState` now reads: the switch's "closed"; then from 00:00 Tue 12 Jan, **closed whatever the count**; then full; then the latch; then soon or open.
   - The switch keeps **Follow the clock** and **Closed**. "Open" is gone from the admin page and the endpoint (400); a stored `'open'` reads as `'auto'` everywhere (`controlOf`, the page's status reader).
   - **Reopen** still clears the latch, within the window only (409 `outside_window`; the button is disabled outside it, with the reason).
   - The entry Function follows the same rule by its own clock: an entry at 00:00:00 on 5 Jan and at 23:59:59 on 11 Jan is taken; one at 00:00:00 on 12 Jan is refused, even with a place free and no latch.
4. **The reopen line (rule 5.3).** While entries are open after a reopen, the hero shows "Entries have reopened to fill places that freed up." under its button.
   - The status endpoint now carries `reopened`, a yes or no, never a count: true when a reopen is recorded (`control.reopenedAt`) and entries are open now by the server's clock, with the rules published. The page also needs its own state to be open.
   - The line uses the hero's existing small text (the "Free to enter" line: 18px, italic, 600, the same purple), centred on the button.
5. **The reply address (rule 12.4).** Replies to the confirmation email go to contact@calvaryscribblings.co.uk (`MAIL_REPLY_TO`).
6. **The 8 May deletion's reach (ruled 10 Dec).** After the files, the run now deletes, for every entry except the winner's:
   - its identity record, its claim (pending claims too) and its mail ledger;
   - every detail of its entry record except its number (the key), its **outcome** (`entered`, `ineligible`, `withdrawn`, `void`, or a judged stage) and its **title, only if the results published it** at longlist or beyond. The record becomes `{ outcome, title? }`.
   - The plan (3 May) now lists these as counts (`plan.records`), shown on the admin page.
   - The same refusals hold: a held, changed or winnerless run deletes no file and no record. The records' update also refuses if it would name the winner's records.
   - The records go through the guard's ordinary update, with its usual backups.
   - The plan is then rewritten without the entrants' account ids (a staged upload's name becomes `staging/-/…`). No other housekeeping record ever held one.
   - Order: files, then `files_done`, then records, then `done`. A run that stops in between finishes the records on the next tick.
   - **The judging build's field** is named in the contract doc: `entries/{no}/result = { stage: 'longlist'|'shortlist'|'final'|'winner', published }`. Until it exists every title counts as unpublished, so none is kept. The tie rules (rule 8.3: a third reading at 25th, a panel vote on any tie left and at 10th and 5th) are noted there too.
7. **After the run.** The bucket is listed again and recorded in `fifty_to_one/housekeeping/leftover`, refreshed each tick after. The admin page shows the winner's two files, and anything else left behind by count and entry number (and unfinished uploads by count only), never an account id.

### Readings to check

- **The records' backups.** "Through the guard with its usual backups" means the identity records being deleted are copied to the backups bucket first, and kept there for its 30-day lifecycle. So the writers' names and addresses outlive 8 May by up to 30 days, in that bucket only. That is how every guarded write works; say if you want the identities handled like the manuscripts (a manifest only), which would need its own exemption.
- **Withdraw as a check of an address.** A founder doesn't see names, but could type an address into Withdraw: a mismatch says so. A match deletes the entry at once, so it can't be used to look quietly, and every try is logged by uid.
- **`reopened` never clears by itself.** Once a reopen is recorded, the line shows whenever entries are open, for the rest of the window. Only a reopen sets it, and the window ends at 23:59 on 11 January in any case.

### Tests (all under Node 22)

| suite | result |
|---|---|
| `test:ci` | 2030 passed |
| lint (`lint:ratchet`) | 218, held at the baseline |
| `test:fto:emulator` | 102 passed (101, plus the bucket-check test added after the push) |
| `test:fto:form` (browser) | 19 passed, 1 skipped (the opt-in screenshots) |
| build + page suite | `next build` and its stamps passed; the edge-guard step stops locally without the Pages-only `EDGE_LEDGER_KEY`, as always in the codespace. Page suite 22 passed (11 at 390 px, 11 at 1440 px) |
| `test:account` / `test:account:emulator` | 217 / 33 passed |
| guard: `test:safety-guard:emulator` / `:wrapped` | 15 / 25 and 27 passed |
| `test:limits:emulator` | 17 passed (the account deletion's cost is unchanged: Withdraw reuses its step) |
| `test:program` | 21 passed |
| store webhook / proofs emulators | 28 passed / 104 of 106: the two failures are the CMS quiz-draft subtest (“quizzes: save a draft and approve, on a scheduled story”), and they fail the same on unchanged `bc835c70`, so they predate this round. Not touched here. |

New and changed:
- **Pure** (`tests/ci`): the window's edges and the stored "open" (`fifty-to-one-hero-state`, rewritten for rule 5.3); outcomes, stripped records, the database half, the winner guard, stripping account ids and the leftover (`fifty-to-one-housekeeping`, +3).
- **Emulators** (`demo-calvary-fto`, the clock injected):
  - `withdraw.emulator.test.mjs` (new, 8): a match ignoring case; a mismatch changing nothing; the place freed once (and none for an ineligible entry); a test entry; refused from 8 April and the winner cleared before; a stopped withdrawal finished; 401/403/400/404.
  - `team.emulator`: downloads by role, keeper and founder, test and real.
  - `functions.emulator`: `reopened` in every case, "open" refused as a mode and read as "auto", reopen only within the window.
  - `enter.emulator`: 00:00 on 5 Jan, 23:59:59 on 11 Jan, 00:00 on 12 Jan, a stored "open", closed not full after the window.
  - `house.emulator` (+3): the run's database deletions with the winner's records untouched, published titles kept, account ids gone, the leftover listed; every refusal holding for the records, and a dry run deleting none; a stopped run finishing.
- **Browser:** the keeper downloads a real entry and the founder sees no button on it; the Withdraw dialog through a mismatch, then a match; no Withdraw from 8 April.
- **Page suite** (390 px and 1440 px): the reopen line's text, style (equal to the hero's small text), centring on the button, no sideways scroll; absent when not reopened, full, closed or the rules unpublished; closed, not full, from 12 Jan; an old "open" answer no longer lifts the clock.

### Ikenna: the live trial, what's new

The runbook in `docs/FIFTY-TO-ONE.md` gains one step and changes one:
- **Step 10:** the names keeper now sees the download buttons too. From 5 January only she can download real entries.
- **Step 12 (new), Withdraw one:** on T-002, press **Withdraw**, type a *different* address, **Next**, **Withdraw T-002**: it says "That isn’t the address this entry came from." and nothing changes. Then type the address you entered with (capitals don't matter), **Next**, **Withdraw T-002**: the row says "Withdrawn".

### Live checks and runs

- **Live:** `73128a65` committed and pushed at 01:12 London on 10 Dec (the branch, then `main` by fast-forward). `build.json` showed `73128a65f4b0` at 01:18.
- **GET and HEAD after the deploy** (snapshots in `~/fto-live/`): every answer matched the before-snapshot except the status body, which gained the new yes-or-no: `{"control":"auto","full":false,"reopened":false,"rules":false}`. `GET /api/fifty-to-one/withdraw` answers 404 before and after, like the other POST-only endpoints (`list`, `download`, `admin`).
- **Runs on `73128a65`, watched to the end** (nothing re-run, cancelled or dispatched by me): 27 runs, 25 green. The two red ones both look like one-off flakes:
  - **reader tests (push):** one of the two identical push runs (branch and `main`) failed one Book Store door test at 402×874: "the shop never signalled ready in 3 walks". The other run of the same commit passed it. This round touched no Book Store or door code.
  - **covers · apply · library (01:15):** `covers:verify` failed reading live data (`fetch failed` in `descriptor-fit`), so reconcile was skipped. The next covers run on the same commit (01:27) passed.
- **The housekeeping ticks** (proofs mail, 01:22 and 01:24): the tick answered 200 in one call. Test mode is open, cleared 0/0. Swept 0, no plan, deletion waiting. Bucket check:

  | account | granted | missing |
  |---|---|---|
  | live Functions | `storage.objects.create`, `delete`, `get`, `list` | none |
  | workflow | `storage.objects.create`, `delete`, `get`, `list` | none |

- **A fault of mine from FTO-2.5, fixed in a follow-up commit.** Every tick rewrote the workflow's bucket-check record through the guard, with a small backup, although nothing had changed. The database stores no empty list, so the recorded `missing: []` came back absent and never compared equal. It changed nothing else: the record holds permission names only, and the backups expire in 30 days. The fix compares the two normalised. A new emulator test fails on the old code and passes on the new; `test:fto:emulator` is 102 of 102.
- **The follow-up, `c404c04a`** (pushed 01:37, live 01:41): all 24 runs on it green, both push runs included. Its housekeeping ticks wrote nothing: no guard write, no backup, the same permissions, nothing missing. The live GET and HEAD answers were unchanged.
- No rules deploy was needed.

---

## FTO-2.5 — the winner, the 8 May deletion, test entries, account deletion, the bucket check (9–10 Dec 2026)

Committed `bc835c70` at 19:47 London on 9 Dec, and pushed after 00:00 (the release window).
Contract: `docs/FIFTY-TO-ONE.md`, "Housekeeping (FTO-2.5)" and "The live trial". No rules deploy:
every new node sits under `fifty_to_one`, which is already closed to every client.

### What shipped

1. **The winner.**
   - **Recording it:** a founder uses **Record the winner** on `/admin/fifty-to-one`. It must be one standing entry, chosen by number; the keeper and readers are refused.
   - **What's kept:** `fifty_to_one/winner` holds the number and the names and generations of its two files.
   - **Changing it:** allowed until the dry run writes its plan, and fixed after that (409 `fixed`).
   - **Logging:** each record is logged as `winner`, and each change as `winner:changed`.
2. **The 8 May deletion (F11).**
   - **On the clock:** both steps ride the existing 15-minute tick, a new step in `proofs-mail.yml` running `scripts/fifty-to-one/housekeeping.mjs --apply`, so nothing needs dispatching.
   - **The dry run, from 09:00 London on Monday 3 May 2027:**
     - It writes the plan: every object that goes, and the winner's manuscript and synopsis, which stay. Each object is recorded with its generation and MD5.
     - It deletes nothing.
     - Founders see the plan on the admin page. A staged upload shows only as "staging", because its name carries a uid.
   - **The run, from 09:00 London on Saturday 8 May 2027:**
     - It deletes exactly that plan and nothing else, once, then records `done`.
     - It goes through the guard's new **manifest mode**:
       - for this bucket only;
       - deletes only;
       - each object's name, generation, MD5 and size are written and read back first, never the bytes;
       - each delete is made only at the recorded generation.
     - It is named in `EXEMPT` with a new reason, `manifest-only`. CI fails any other script that asks for manifest mode. That took the exemption cap from 8 to 9, as a reviewed diff.
   - **It refuses**, and the admin page says why in words, if:
     - a founder has pressed **Hold the deletion** (logged; **Release the hold** undoes it);
     - no winner is recorded;
     - there is no plan;
     - the plan includes the winner's files;
     - any object has changed (generation or MD5) since the plan.
   - **One reading of mine:** an object in the plan that is already *gone* is counted, not refused. Only an account deletion or the sweep can take one, and refusing would block the whole deletion for good. Tell me if you want that to refuse too.
3. **The staging sweep.** Each tick deletes any `staging/` object **older** than 24 hours (exactly 24 hours isn't older), through the same manifest mode.
4. **Test entries (F10).**
   - **Clear test entries** (founders, logged) removes every test entry:
     - its files under `test/`;
     - its record and identity;
     - its claim;
     - its mail ledger.
   - The T- tally stays, so a number is never given twice; Resend remembers an idempotency key for a day.
   - **From 00:00 London on Tuesday 5 January 2027:**
     - test mode is off for everyone, whatever a flag says (the form, `/me`, the admin read);
     - turning it on is refused;
     - the tick removes every flag and clears any test entry still there.
5. **Deleting an account (F5).** A new `fiftyToOne` step in `POST /api/account/delete` runs before Auth.
   - **What goes, at once:**
     - the entry's files;
     - its identity record;
     - its claim;
     - its mail ledger.
   - **What's left:** only `{ state: 'void', why: 'withdrawn' }` under its number.
   - **The place:** a standing entry frees its place exactly once (a `place: 'owed'` marker makes a retry safe). The latch is untouched.
   - **Before 8 April:** withdrawing the winner also clears the winner (logged).
   - **From Thursday 8 April 2027:** the winner's manuscript and synopsis stay, and everything else still goes at once.
   - **Cost:** an account with no entry pays 2 subrequests. The limits suite showed today's heaviest deletion already used **44 of its 45** in one call, so it now takes **two** calls. The page makes the second one itself, so the reader sees no difference. The test now caps it at two.
6. **The bucket check.**
   - It is `testIamPermissions` on `calvary-scribblings-fifty-to-one-entries`, read-only, run by the tick as each account:
     - the live Functions' account, from `/api/fifty-to-one/tick`;
     - the workflow's account, from the script.
   - **Output:** the permissions granted and any missing, in the run's log and on the admin page ("The manuscripts bucket"). Nothing else is printed or recorded, and no part of `FIREBASE_SERVICE_ACCOUNT`, its address included.
   - I never called it against production myself. Its first real answers come from the scheduled runs, below.

### What the 8 May run deletes, and what is left afterwards

| node or path | 8 May |
|---|---|
| `gs://calvary-scribblings-fifty-to-one-entries/entries/F2O-nnn/manuscript.*` and `synopsis.txt`, every entry but the winner | **deleted** |
| `…/staging/*` named in the plan (normally none left by then: the sweep takes them at 24 hours) | **deleted** |
| `…/test/*` (normally none: cleared on 5 January) | **deleted** if any remain |
| the winner's `entries/F2O-nnn/manuscript.*` and `synopsis.txt` | **kept** |
| any object that arrived after the plan | **left alone** |
| `fifty_to_one/entries/*` (title, word count, received, country, file and synopsis pointers, consents, eligibility, state) | **left** (ruling: "alone for now"), pointing at deleted objects |
| `fifty_to_one_identities/*` (uid, full name, pen name, email, original file name) | **left** |
| `fifty_to_one/claims/*` (uid → entry number) | **left** |
| `fifty_to_one/mail/*` (attempts, state, Resend id) | **left** |
| `fifty_to_one/tally`, `control`, `keepers`, `access_log`, `winner` | **left** |
| `fifty_to_one/housekeeping/*` (the plan, with object names, the deletion's state, the sweep, the bucket checks) | **left** |
| `gs://calvary-scribblings-default-rtdb-backups/guard/fifty-to-one-housekeeping/…` (the guard's manifests and backups of the housekeeping paths) | **written** by the run; expire after 30 days |

### For the privacy note: everything stored about an entrant

Regions:
- the database and its backups are in `europe-west1` (Belgium);
- the manuscripts bucket is in `europe-west2` (London).

| what | where (region) | who can see it | when it is deleted |
|---|---|---|---|
| Manuscript (the file's bytes) | `gs://calvary-scribblings-fifty-to-one-entries/entries/F2O-nnn/manuscript.{docx,pdf}` (London). No soft delete, no versioning, not in the vault | no client. The Functions' account; founders by a 60-second signed download | on 8 May 2027 (except the winner's), or **at once** on account deletion (the winner's kept from 8 April) |
| Synopsis | `…/entries/F2O-nnn/synopsis.txt` (London), same | the same | the same |
| The upload while it is checked | `…/staging/{uid}/{nonce}` (London) | no client; the Functions' account | at once when the entry finishes or fails; otherwise by the sweep after 24 hours |
| Title, word count, time received, country, file pointer (object name, generation, MD5, size, type), synopsis pointer and word count, rules version, consents, eligibility (status, reason, note, who set it, when), state | `fifty_to_one/entries/F2O-nnn` (Belgium) | no client; founders and the names keeper through the admin list (no names) | on account deletion, replaced by a void marker. 8 May leaves it (ruling). Daily database backups keep it 30 days, and the vault's copy of them at least 30 (its maximum, 60 as set, is Ikenna's open ruling) |
| Full name, pen name, email, account uid, original file name | `fifty_to_one_identities/F2O-nnn` (Belgium) | no client; **the names keeper only** (founders never), each view logged | **at once** on account deletion. 8 May leaves it (ruling). Database backups as above |
| The account's claim (uid → entry number, when) | `fifty_to_one/claims/{uid}` (Belgium) | no client; the Functions | at once on account deletion. Database backups as above |
| The confirmation's ledger (attempts, state, times, Resend's message id; no address) | `fifty_to_one/mail/F2O-nnn` (Belgium) | no client; the Functions | at once on account deletion. Database backups as above |
| The confirmation email itself (address, number, title, file name, size) | sent through Resend | Resend; the writer | under Resend's own retention, which this repo doesn't set (not checked from here) |
| Access log lines naming the entry number (eligibility changes, downloads, withdrawal) | `fifty_to_one/access_log` (Belgium), uids and times only | founders, on the admin page (uids cut to 6 characters) | not deleted yet (no ruling) |
| A staged upload's name in the plan (carries the uid) | `fifty_to_one/housekeeping/plan` and the guard's manifest (Belgium) | founders see it only as "staging" | the manifest expires after 30 days; the plan node stays (no ruling) |
| Test entries (founders only) | `fifty_to_one/test/*` and `…/test/T-nnn/*` | founders and the names keeper | **Clear test entries**, or the tick from 00:00 on 5 January 2027 |
| The account itself (email, sign-in) | Firebase Auth, and the vault's encrypted account export | the site, as for any reader | on account deletion, as for any reader |

Logs (Functions, Actions) carry outcome codes, counts and permission names only: no name, email,
uid, title or file name. The browser stores nothing of an entry.

### Tests

**On the emulators under `demo-calvary-fto`, with Resend stubbed and the clock injected.**
- **`test:fto:emulator`: 85, 21 of them new** (`tests/fifty-to-one/house.emulator.test.mjs`). They cover:
  - Clear test entries;
  - test mode at 00:00 on 5 January, either side;
  - test entries never touching the tally;
  - F5 before 8 April, including for the winner;
  - F5 from 8 April, where the winner's files stay;
  - an account with no entry;
  - the winner: founders only, standing only, changed, then fixed;
  - the dry run deleting nothing;
  - the run: exactly the plan, once, with a manifest and no bytes in the backup bucket;
  - every refusal: held, no winner (so no plan), plan holding the winner's files, a changed object;
  - an object already gone;
  - a dry run of the script writing nothing;
  - the sweep's 24-hour edge;
  - the guard's manifest-mode refusals;
  - the bucket check as both accounts, with no address recorded or printed;
  - nothing reaching outside.
- **The pure decisions:** `tests/ci/fifty-to-one-housekeeping.test.mjs`, 9 tests, including the four dates in London time.
- **The browser** (`test:fto:form`): 16 passed (1 opt-in screenshot test skipped), 3 of them new:
  - recording the winner, holding the deletion, the bucket check and the log;
  - the plan shown after the dry run, the winner fixed, and a refusal said in words;
  - Clear test entries, and test mode showing as closed on 5 January.
- **Under Node 22, all of these passed:**

| suite | result |
|---|---|
| `test:ci` | 2025 |
| lint | held at 218 |
| `test:account` | 217 |
| `test:account:emulator` | 33 |
| guard emulator | 15 |
| guard-wrapped | 25 + 27 |
| `test:limits:emulator` | 17 |
| `test:program` | 21 |
| W3 money | 54 |
| `next build` | passed |
| page suite | 18 |

### Live checks and runs

- **Live:** `bc835c70` pushed at 00:00 London on 10 Dec (branch, then `main` by fast-forward). `build.json` showed `bc835c7031d2` at 00:06.
- **GET and HEAD after the deploy:** every answer matched the before-snapshot except `GET /api/fifty-to-one/tick`, which went from 404 to 405, as expected (it takes POST only, like `mail-tick`). The status body is unchanged: `{"control":"auto","full":false,"rules":false}`.
- **Runs on `bc835c70`:** all finished green. On push: reader tests ×2, rules and hygiene ×2, account scrub. Scheduled and ticker runs: proofs mail, account scrub, covers, index reconcile, edition, push announce, scheduled withdrawals, square horizon. Nothing was re-run, cancelled or dispatched by this round.
- **The first housekeeping tick** (proofs mail, 00:07): the tick answered 200 in one call. Test mode is open, cleared 0 entries and 0 files. Swept 0, no plan, deletion waiting, deleted 0. The guard backed up and wrote one path (the bucket check's record).
- **The bucket check:**

  | account | granted | missing |
  |---|---|---|
  | live Functions | `storage.objects.create`, `delete`, `get`, `list` | none |
  | workflow | `storage.objects.create`, `delete`, `get`, `list` | none |

  The workflow's account also holds `create`, which housekeeping doesn't need. It is reported, not changed.
- No rules deploy was needed.

### Ikenna: the live trial

The steps are in `docs/FIFTY-TO-ONE.md`, "The live trial (Ikenna, test mode)", and here:

1. **Before 00:00 on 5 January,** sign in on your Mac and open **calvaryscribblings.co.uk/admin/fifty-to-one**. Press **Turn test mode on**. It says "On. The form shows for you on the live page…".
2. Open **calvaryscribblings.co.uk/fifty-to-one** and press the button at the top. The form opens for you alone.
3. Enter with a file saved from **Word**. You see **T-001** and "We’ve emailed…", and an email whose subject begins **[Test]** arrives.
4. On the admin page press **Let me enter again**, then enter with a file downloaded from **Google Docs** (File → Download → Microsoft Word). You get **T-002**.
5. **On your phone,** sign in, press **Let me enter again** on the admin page if the form says you've entered, and enter with a **Pages** export (File → Export To → Word). You get **T-003**.
6. Back on the Mac, reload the admin page. Under **Test entries** you see T-001 to T-003, each marked **Test entry**, with no names.
7. Press **Download manuscript** on T-002. It saves as `T-002-manuscript.docx`.
8. In **The names keeper**, type her account's email and press **Grant access**.
9. She signs in on her own device and opens the same page. She sees your three test entries **with** your name, pen name and email, and the eligibility controls, but no downloads and no switch.
10. She (or you) marks T-003 **Ineligible**, picks a reason ("Other" needs a note), and presses **Save**. "Entries standing" stays at 0.
11. Press **Show the access log**. You see the grant, her view, the eligibility change and your download.
12. Press **Clear test entries** and confirm. It says "No test entries yet." Then press **Turn test mode off**. If you forget, it all happens by itself at 00:00 on 5 January.

---

## FTO-2.4b — the admin list (9 Dec 2026)

Live as `990bfd48` (18:23 London), built to Ikenna's rulings of 9 December. Contract:
`docs/FIFTY-TO-ONE.md` (the rulings table, and "The admin list"). No rules deploy: the new nodes
live under `fifty_to_one`, which is already closed to every client.

### What shipped

- **Two views of `/admin/fifty-to-one`,** decided on the server:
  - **A founder** sees every entry **without names**: number, title, word count, time received, country, the confirmation email's state, and eligibility. Downloads are on each entry, next to the switch, test mode, the names keeper and the access log.
  - **The names keeper** sees the same list **with names** (full name, pen name, email) and the eligibility controls. There's no switch and no download, and each time her list opens it's logged.
  - **Anyone else** sees "This page is for the competition team."
  - A founder's answer is built without reading the identities at all, and the tests check it holds no name, pen name, email or file name.
- **The names keeper:**
  - **Granting:** a founder enters her account's email. The server looks the account up, keeps only its uid (`fifty_to_one/keepers/{uid}`) and drops the email; it's never stored, shown back or logged.
  - **Who can be granted:** one keeper at most, never a founder, never an unknown address.
  - **Who can change it:** only founders grant or remove.
  - **The admin page** shows her as "the account ending …" followed by the last six characters of the uid.
- **The access log** (`fifty_to_one/access_log`, uid and time) records:
  - every grant and removal;
  - every view of names;
  - every eligibility change and download.

  Founders can read it on the admin page.
- **Eligibility:** pending, eligible or ineligible, with the 12 reasons in the approved order; "Other" needs a note.
  - Ineligible gives the place back (F2).
  - Undoing it takes the place again, and is refused if 50 stand.
  - The latch is untouched, so reopening stays by hand.
  - Two people saving at once can't free one place twice (compare-and-swap).
  - Founders and the keeper can both set it. The ruling gives founders "the same list", and their downloads are what eligibility questions like "not complete" need.
- **Downloads** (founders): the object's generation is checked against the one recorded on arrival. The link is a 60-second signed URL, and the file saves as `F2O-nnn-manuscript.docx` or `F2O-nnn-synopsis.txt`, never under the writer's own file name.
- **Test entries** appear in their own section, marked "Test entry", so Ikenna's trial exercises the list, eligibility and downloads too.
- **Ruled and recorded for FTO-2.5:** the 8 May deletion keeps a manifest, not the bytes, for the manuscripts bucket. **Recorded:** the full rules go up by Friday 18 December.

### Tests

- **`test:fto:emulator`, 64 in all** (15 new). They cover:
  - the grant by email, stored and logged by uid alone (her email appears nowhere in the database);
  - founders only; never a founder; one keeper; an unknown address;
  - removal;
  - founders' list without names;
  - the keeper's list with names, and its views logged;
  - readers refused;
  - the keeper can't work the switch or download;
  - test entries apart;
  - the 12 reasons and the note;
  - a place freed and retaken, refused at 50, the latch kept;
  - test eligibility off the tally;
  - the signed download's shape and file name;
  - a replaced manuscript refused;
  - the access log for founders, with no email and tails only.
- **`test:fto:form`, 13** (2 new):
  - a founder's admin page: a test entry made through the real form, no name, downloads;
  - granting the keeper;
  - the keeper's page: names, no downloads, no switch, marking ineligible with "Other";
  - the access log without her email;
  - a reader's page.
- **Local, Node 22:** `test:ci` 2015/2015, emulators 64/64, form 13/13, page 18/18, `test:program` passed, lint held at 218.

### Live checks and runs

- **Live:** `build.json` `990bfd4899f5` at 18:23 London.
- **GET and HEAD only:**
  - the twelve usual answers matched what every round has recorded (the scratch folder was cleared again, so there's no fresh before-snapshot);
  - `/admin/fifty-to-one` answers 200;
  - `list`, `eligibility` and `download` answer 404 to a GET (they take POST only);
  - `status` is unchanged.
- **Runs on `990bfd48`:** all 25 passed.
  - `rules and hygiene` passed all five jobs, with the emulator suites and the form and admin browser suite at 13/13.
  - `reader tests` passed all four jobs, with the page suite at 18/18.
  - The 23 scheduled and clock-dispatched runs all passed.

### Ikenna: giving the names keeper access

1. She makes a Calvary account, or uses the one she has, and confirms its email address. Signing in once at calvaryscribblings.co.uk is enough.
2. You sign in to calvaryscribblings.co.uk and open **calvaryscribblings.co.uk/admin/fifty-to-one**.
3. In **The names keeper**, type the email address of her account and press **Grant access**. The card then says "Access granted on …, to the account ending …". That's her account's code, not her name.
4. She opens the same address, **calvaryscribblings.co.uk/admin/fifty-to-one**, signed in to that account. She sees the entries with names and the eligibility controls, and nothing else. Your own test entries show there too, under "Test entries".
5. **To remove her access:** press **Remove access** on the same card. **To see who looked and when:** press **Show the access log**.

Only you and the other founder can grant or remove. If the email isn't on a Calvary account, the page says so, and nothing is stored.

---

## FTO-2.4a — the confirmation email (9 Dec 2026)

Live as `475cf027` (01:42 London). The full admin list waits for Ikenna's ruling on who sees
writers' names (FTO-2.4b). Contract: `docs/FIFTY-TO-ONE.md` › The confirmation email.

### What shipped

- **The email** (`app/lib/fiftyToOneMail.js`): part 4 of the approved mock, word for word, with the entry's own number, title, time received and manuscript (its file name and size).
  - **Safe for mail apps:**
    - tables and inline styles, with no style sheet and no classes;
    - Cormorant Garamond and Cinzel where a mail app loads web fonts, Georgia everywhere else;
    - the logos as PNGs at twice their drawn size, from the live site (`/fifty-to-one-assets/*-email.png`, new; mail apps such as Outlook don't show WebP);
    - a hidden preheader, everything the writer typed escaped, and a plain-text version alongside.
  - I checked it rendered in Chromium twice: once with the web fonts, once with only the fallback.
- **Sending.** The entry Function sends it after the entry is recorded, to the account's **verified** address, from `Calvary Scribblings <FROM_EMAIL>`, `reply_to admin@calvaryscribblings.co.uk`. The subject is "Your Fifty to One entry: F2O-nnn". **Test entries** get the same email, with **"[Test] "** first in the subject.
- **Exactly once,** in two ways:
  - **the ledger:** `fifty_to_one/mail/{entryNo}`, claimed create-only before the first send and by compare-and-swap before each retry;
  - **Resend's `Idempotency-Key`:** one per entry, the same on every attempt, so a send that timed out after Resend took it is never delivered twice.
- **A failed send never fails the entry, and is retried. How:**
  - The writer gets their number regardless, and the failure is recorded in the ledger.
  - **`POST /api/fifty-to-one/mail-tick`** retries it. That's a new second step in `.github/workflows/proofs-mail.yml`, which already runs every 15 minutes on the clock, with the ops token, so there's no new secret and no clock change.
  - It retries a failed send at once, a send left "sending" by a request that died after 10 minutes, and an entry with no ledger record at all.
  - It gives up after six attempts or 23 hours (Resend keeps a key for 24), marking the record `gave_up` for the FTO-2.4b admin. A voided number is never confirmed.
- **The "Sent" screen's line,** "We’ve emailed a confirmation to …", now shows whenever the send succeeded. When it failed and is waiting for a retry, the screen doesn't claim it.

### Tests

All on the emulators under `demo-calvary-fto`, Resend stubbed. The stub keeps Resend's idempotency, so a repeated key delivers nothing.
- **`test:ci` (7, the email itself):**
  - the subject, and "[Test]";
  - the entry's own details in both versions, escaped;
  - none of the mock's samples;
  - the mock's words;
  - no style sheet, Georgia on every font, PNG logos sized and named, no WebP;
  - plain text with no markup.
- **`test:fto:emulator`,** 10 new (49 in all):
  - one email, to the verified address, from `FROM_EMAIL`, with the key;
  - "[Test]" for a test entry;
  - a failed send: the entry stands, `mailSent: false`, then the tick sends it;
  - a timeout after Resend took it: retried, delivered once;
  - a stale "sending";
  - given up at six attempts and at 23 hours;
  - an entry with no ledger record, found and sent;
  - a voided number, never sent;
  - two ticks at once: one email;
  - the tick refusing without the ops token.
- **`test:fto:form`:** the Sent screen now says it was emailed, and the subject is checked.
- **Local, Node 22:** `test:ci` 2015/2015, emulators 49/49, form 11/11, page 18/18, lint 218.

### Live checks and runs

- **Live:** `build.json` `475cf0279f2a` at 01:42 London.
- **GET and HEAD only:**
  - the twelve usual checks were identical to the before-snapshot;
  - both email logos went from 404 to 200, `image/png`;
  - `status` was still `no-store`;
  - the tick answered 405 to a GET (it takes POST only).
- **All 18 runs on `475cf027` passed:**
  - `rules and hygiene` (5 jobs; emulators 49/49, form 11/11);
  - `reader tests` (4 jobs; page 18/18);
  - three **proofs mail** runs, whose new step reached the live tick each time: `HTTP 200 due=0`. That's the ops token working live, and no entry waiting;
  - and the other scheduled runs.

### When Ikenna's trial shows the email

**From now on** (live since 01:42 London on Wednesday 9 December): every test entry he sends
emails him straight away, at the address on his account, with the subject "[Test] Your Fifty to One
entry: T-nnn". The tick found no earlier test entries waiting, so nothing arrives unexpectedly. If
one doesn't come within a minute, check the spam folder. A failed send is tried again within 15
minutes.

---

## FTO-2.3 — the entry (9 Dec 2026)

Built from the form mock Ikenna approved on 8 December (parts 1–3: the form, its other states,
every message), with F13 ruled yes. Live as `420e42ae`, with `ff12a8b9` following (a test guard,
below). The mock file isn't committed and none of its samples ship. Contract:
`docs/FIFTY-TO-ONE.md`. No rules deploy: neither rules file changed.

### What shipped

- **`POST /api/fifty-to-one/enter`.** It checks, in order:
  1. a verified account (F4), then the request's size;
  2. the window by the server's clock, and `RULES_VERSION`;
  3. the fields and the manuscript, in memory;
  4. a create-only claim per account;
  5. the file staged in the entries bucket;
  6. **the place taken with the database's atomic increment**;
  7. the manuscript copied under its number, with the synopsis beside it;
  8. one atomic PATCH (anonymous entry, identity apart, claim, and the latch at the 50th).
- **The increment replaced the planned compare-and-swap loop.** That loop held the cap, but it turned 24 of 60 simultaneous writers away as "busy" while places were free. The increment gives exactly 50 (`F2O-001`–`F2O-050`) and tells the other 10 "full".
- **Failures clean up.** Any failure after staging deletes the staged file at once (Ikenna's point 3). After the number, it also voids the number (F3) and gives the place back.
- **The file's original name lives with the identity, not the entry,** because a writer's name is often in it.
- **`POST /api/fifty-to-one/me`:** the writer's email, whether it's verified, test mode, and their entry. **`status`** now also says whether the rules are published.
- **The form and every state and message from the mock:** signed out, email not confirmed ("Send the link again"), already entered, the form, sending (with real upload progress), sent, closed, full, a file turned away, a field to fix.
  - Every word is in `app/lib/fiftyToOneCopy.js`.
  - The browser runs the same checks as the server, so a refused file is named the moment it's chosen.
  - The synopsis is a `GrowTextarea` (ruling 390).
  - Fields keep the mock's 20 px on phones (`data-field-large`).
- **F13:** a Word file with a binary OLE object is refused with the mock's message. Macros, embedded objects, Word templates and password-protected `.docx` now each have their own reason and message.
- **While `RULES_VERSION` is null** (it is):
  - the public page never shows "Enter your novel", whatever the switch says;
  - the entry Function refuses every real entry;
  - the "rules" in "I agree to the rules" is plain text;
  - `/admin/fifty-to-one` says why.
- **The founder test mode** isn't blocked by any of that (see Ikenna's steps below).
- **Not built, by the brief:** `/fifty-to-one/rules`, "Read the full rules", and the confirmation email (FTO-2.4). The "Sent" screen says "We’ve emailed a confirmation…" only when one was sent, so for now it doesn't.

### Tests

All on the emulators under `demo-calvary-fto`, Resend stubbed, nothing reaching production.
- **`test:fto:emulator` (39).** It checks:
  - signed out and unconfirmed;
  - real entries refused while the rules are unpublished, even with the switch open;
  - an entry with the person kept apart and no file name on the anonymous record;
  - one per account, and a stale claim taken over;
  - fields and every refusal, with nothing written;
  - over 10 MB, both by the file and by the request's declared size;
  - the window, the switch, full and the latch;
  - two at 49 (one wins, the latch is set);
  - **60 at once: exactly 50, numbered 001–050**;
  - a failed copy (number voided, place returned, nothing kept, the next entry gets 002);
  - a failed staging;
  - test mode end to end;
  - a reader unable to turn test mode on;
  - `me`.
- **`test:fto:form` (11).** The form in a real browser (`next dev` with the emulator switch), with the real Functions answering the page:
  - each state, with the mock's words;
  - field errors;
  - each refused file named on choosing;
  - a writer entering and then seeing "you’ve entered";
  - the window closing mid-form (the file isn't kept);
  - closed, full, and 390 px with no sideways scroll;
  - only localhost and Google Fonts reached.
  - New in the rules workflow's browser job.
- **`test:ci`** adds the copy test: every code to a message, house style, the mock's lines.
- **The FTO-1 page suite (18)** now checks that the clock alone no longer opens the page while the rules are unpublished.
- **Local, Node 22:** `test:ci` 2008/2008, `test:fto:emulator` 39/39, `test:fto:form` 11/11, the page suite 18/18, lint held at 218, and every suite in the rules job's node step.

### Live checks and runs

- **The deploy:** `420e42ae` was live at 00:36 London (`build.json` `420e42aef2a0`).
- **GET and HEAD only:**
  - `/`, `/public-library`, `/stories/alive`, `/reader/alive`, `/bookstore`, `/fifty-to-one`, the share image and the sitemap all answered 200.
  - The four old redirects went where they always have.
  - `/fifty-to-one` still reads "Entries open Tuesday 5 January", and its `#enter` section is as FTO-1 drew it.
  - `/api/fifty-to-one/status` returned `{"control":"auto","full":false,"rules":false}`, `no-store`.
  - `/admin/fifty-to-one` answers 200.
  - Nothing was posted to the entry, me or admin endpoints.
- **The scratch folder was cleared during the round,** so the twelve-page before-snapshot was lost. The after-answers match what every earlier round recorded.
- **On `420e42ae`, one job failed:** `rules and hygiene` › "newsletter · lint ratchet · audit" › the Seasonal Reading Program's phase-copy guard. It looks for "now on" (the NOW ON banner word) anywhere in `app/`, and the mock's "how we’ll refer to your novel from now on" matched.
  - The guard now skips "from now on" and still catches NOW ON and "Now on until …".
  - I ran every suite in that job's node step locally, and all passed.
  - Pushed as `ff12a8b9`.
  - The other 18 runs on `420e42ae` passed, including the new form step.
- **Runs on `ff12a8b9`:** all 18 passed.
  - `rules and hygiene` passed all five jobs, including the Fifty to One emulator step and the new form step (11/11 in CI).
  - `reader tests` passed all four jobs, with the page suite at 18/18.
  - The 16 scheduled and clock-dispatched runs all passed.
  - `ff12a8b9b72f` is live.

### Ikenna's trial on the live site

1. Sign in to calvaryscribblings.co.uk with your own account, and open **calvaryscribblings.co.uk/admin/fifty-to-one**.
2. Under **Test mode, for your account**, press **Turn test mode on**.
3. Open **calvaryscribblings.co.uk/fifty-to-one#enter**, in the same browser and signed in. The form appears there, for you only, with a lavender line: "Test mode: this entry is numbered T- and never counts towards the 50."
4. Fill it in and choose a manuscript: a `.docx` saved from **Word**, then from **Pages** (File › Export To › Word), then from **Google Docs** (File › Download › Microsoft Word); or a PDF exported from any of them. Tick every box and press **Send my entry**.
5. You should see **Your entry is in.**, a number from **T-001** upward, the title and the time received. No email yet: that's FTO-2.4.
6. **To try another file,** go back to `/admin/fifty-to-one` and press **Let me enter again**. Reload the page; the form is back.
7. **If a file is refused,** the message says why. Please send me the file, or its name and which app saved it, and I'll check it. `node scripts/fifty-to-one/check-files.mjs <folder>` runs the same check on a computer.
8. When you're done, press **Turn test mode off**. Your test entries stay until they're cleared before 5 January (FTO-2.5). They're apart from the real ones and never touch the count.

### What's next, and what it needs

- **FTO-2.4 (the confirmation email and the full admin):**
  - **Needs:** the email is in the mock's part 4, and the 12 ineligibility reasons are in its header, so nothing more from Ikenna, except confirming Apple's three email sources show as verified.
- **FTO-2.5 (retention):**
  - **Needs:** the guard ruling (a deletion that keeps no copy).
- **Opening entries:**
  - **Needs:** the full rules, their page, and `RULES_VERSION`.

---

## FTO-2.2 — the switch, the status, and the manuscript check fitted to real files (8 Dec 2026)

Live as `bea38df2`. No form, and entries stay blocked by `RULES_VERSION` (null) until the full
rules are published. No rules deploy this round: neither rules file changed. Contract:
`docs/FIFTY-TO-ONE.md`.

### The checkManuscript fix

- **Template links.** Word records the template a file came from as an external relationship in `word/_rels/settings.xml.rels`, almost always a local `Normal.dotm`. The FTO-2.1 check looked for the wrong thing (a part *named* `attachedTemplate`), so it neither refused remote templates nor would it have seen them.
  - It now reads every package relationship. A **local** template passes: Windows `file:///C:\…`, Mac `file:///Users/…`, `file://localhost/…`, a bare name, or a drive path.
  - An external template, sub-document, frame or OLE link to **another machine** is refused as `remote_link`: a web address, a UNC path, `smb:`, or `file://` with a host. Hyperlinks and linked pictures pass.
- **Real files showed three more corrections:**
  1. **Native Word charts** keep their data as an embedded `.xlsx`. A clean embedded Office Open XML package now passes. Binary OLE objects (`oleObject*.bin`, old `.xls` or `.doc`, Equation Editor objects) are still refused (ruling F13 below).
  2. **PDF names are read the way a reader parses them**, from the start of the object that holds each match.
     - A link whose address mentions JavaScript (a real Chrome-made PDF links to Wikipedia's JavaScript page) is text, and passes.
     - A stray `(` planted in bytes a reader never parses can't hide an action.
     - Only the structure and the compressed object streams are searched. Fonts and pictures are left alone: their bytes would sooner or later spell `/JS` by chance.
  3. **Small PDF fixes:**
     - A stream's trailing bytes no longer spoil it.
     - An indirect `/Length` is no longer misread.
     - Encrypted PDFs are refused as `encrypted`.
     - The `%PDF-` header may sit anywhere in the first 1,024 bytes, as the format allows.
- **The main document** is found through the package's own relationships, not assumed to be `word/document.xml`.

### The real-world set

**1,378 files, 1,256 accepted.** Sources:
- Apache POI's Word test documents;
- pdf.js's PDF test suite;
- pandoc's and mammoth's DOCX tests (all public, fetched read-only, never committed);
- a 101,795-word, 30-chapter novel with pictures, made here as DOCX and PDF by LibreOffice 24.2 (installed for this), by pandoc, and by Chromium.

| producer | accepted | refused, and why |
|---|---|---|
| Word for Windows, DOCX | 123 of 127 | 4 carry binary OLE objects (by design, F13) |
| Word for Mac, DOCX | 6 of 6 | |
| LibreOffice, DOCX (incl. the novel, made and round-tripped) | 12 of 12 | |
| pandoc, DOCX (the novel) | 2 of 2 | |
| pandoc and mammoth test files, DOCX | 91 of 92 | 1 holds a picture as an OLE object (by design) |
| Word export, PDF | 24 of 25 | 1 runs a form-field script (by design, F8) |
| macOS Quartz, PDF (Pages, Preview) | 25 of 26 | 1 runs form scripts (by design, F8) |
| Skia, PDF (Google Docs, Chrome; incl. the novel) | 10 of 10 | |
| LibreOffice, PDF (the novel, two ways) | 5 of 5 | |
| everything else | 958 of 1,073 | scripts, attached files and XFA forms (pdf.js tests them); 26 encrypted; 13 fuzzed or truncated DOCX; 2 password-protected Word files; 2 unreadable object streams; 1 not a PDF |

I read the refused files myself, not just their counts. Each sampled active-content refusal holds a real `/S /JavaScript` action, an `/EmbeddedFile`, or an XFA form. **No ordinary export from Word, LibreOffice, Chrome or macOS was refused.**

**Stand-ins (said plainly):**
- **Google Docs DOCX and Pages DOCX:** no real file from either could be made here or found in a public corpus. The nearest are pandoc's 92 DOCX files without `app.xml`, which are built like Google's.
- **Google Docs PDF:** stood in for by Skia, the engine Chromium printed the novel with.
- **Pages PDF:** stood in for by macOS Quartz, with 26 real files.

`node scripts/fifty-to-one/check-files.mjs <folder>` runs the check over local files, so Ikenna's own trial files can be checked before the trial.

### What shipped (`bea38df2`)

- **`GET /api/fifty-to-one/status`:** returns `{ control, full }`, `no-store`, and never a count (F9). It answers 503 when it can't read.
- **The hero button** asks it on load, every five minutes and when the tab returns. Its clock still turns it at 00:00 by itself, and it falls back to the clock alone if the status fails. Today it reads, as before, "Entries open Tuesday 5 January".
- **`POST /api/fifty-to-one/admin`** (founders, by uid on the server; no email path):
  - `read`: the standing count, numbers issued, the switch, the latch, and the button's state by the server's clock;
  - `set` the switch;
  - `reopen`: clears the latch, and is refused while 50 stand;
  - writes are compare-and-swap.
- **`/admin/fifty-to-one`:** n of 50, the switch, and the reopen button.
- **The founder test flag moved to FTO-2.3.** `founder_preview` would need a rules change, and the flag means nothing before the form.
- **Tests:**
  - `tests/fifty-to-one/functions.emulator.test.mjs` (11) and the rules suite (10) run under `demo-calvary-fto` against the Auth and database emulators, with Resend stubbed. They check that nothing leaves for anywhere else and that no email is sent.
  - The page spec (16, at 390 and 1440 px) adds the switch, "full" and a failed status.
  - The unit tests (25) add the template, embedded-object, string, object-stream and header cases.

### Checks and runs

- **Local, Node 22:** `test:ci` 1998/1998, `test:fto:emulator` 21/21, the page suite 16/16, lint held at 218.
- **`main` fast-forwarded to `bea38df2`** at 06:05 London. The live `build.json` read `bea38df2208b` at 06:09.
- **GET and HEAD only:**
  - The twelve usual answers were identical to before the push.
  - `/api/fifty-to-one/status` went from 404 to 200, with `{"control":"auto","full":false}` and `Cache-Control: no-store`.
  - `/admin/fifty-to-one` serves its page.
  - The admin endpoint wasn't called.
- **GitHub runs on `bea38df2`:** all 13 passed.
  - `rules and hygiene` passed all five jobs, with the Fifty to One step at 21/21. Its `permission_denied` log lines are the rules suite's expected refusals.
  - `reader tests` passed all four jobs, with the Fifty to One page at 16/16.
  - The 11 scheduled and clock-dispatched runs all passed.

### Needs Ikenna

- **F13 (new):** are Word files carrying binary OLE objects refused, with modern charts (embedded `.xlsx`) accepted? (Suggested: yes. OLE objects are how macro and Equation Editor exploits travel, and a manuscript needs none.)
- **The FTO-2.1 items still stand:**
  - the guard exemption for deletion;
  - Apple's three email sources shown as verified;
  - the form's mock;
  - the rules' publication date.

### What the next rounds contain, and what each needs before it starts

**FTO-2.3: the entry.**
- **Contains:**
  - `POST /api/fifty-to-one/enter`: verified email (F4), the window by the server's clock, the per-account claim, the fields, `checkManuscript`, staging upload into the entries bucket, the tally CAS (the 50th sets the latch), copy to `entries/F2O-nnn/`, synopsis beside it, one atomic PATCH, and a voided number on failure (F3);
  - the form, drawn from the approved mock, shown only while open or in test mode, with the synopsis counted as they type;
  - the founder test mode (`T-` numbers, its own paths, a flag the admin Function writes, so no rules deploy);
  - `/fifty-to-one/rules` with `RULES_VERSION`, and "Read the full rules" back on the page.
- **Tests:** emulator tests on Storage, Auth and the database: one entry, one per account, two at 49, 60 at once, a failed copy, every refusal and 10 MB + 1.
- **Needs:**
  - **Ikenna:** the approved form mock, covering desktop, phone, signed out, unverified email, already entered, each refusal message, the success screen with its number, closed and full;
  - **Ikenna:** a ruling on F13;
  - **the editorial chat:** the full rules text and its publication date.

**FTO-2.4: the confirmation and the admin.**
- **Contains:**
  - the confirmation email (a composer on the Proofs pattern, sent exactly once through a claimed ledger, to the account's verified address, a failed send never failing the entry);
  - the full `/admin/fifty-to-one`: the list with number, title, word count, time received and country; eligibility (pending, eligible, or ineligible with a reason, which frees a place, F2); synopsis and manuscript downloads through a Function that checks the stored generation and signs a 60 s attachment URL;
  - founders' view of identities.
- **Needs:**
  - **Ikenna:** the email's wording;
  - **Ikenna:** the standard ineligibility reasons;
  - **Ikenna:** whether identities show in the list or only behind a click;
  - **Ikenna:** Apple's email sources confirmed;
  - **you:** nothing new. It uses the existing `RESEND_API_KEY` and `FROM_EMAIL`.

**FTO-2.5: retention and the trial.**
- **Contains:**
  - the deletion script and its dated workflow (dry run Monday 3 May, apply Saturday 8 May 09:00 London, winner kept, F11);
  - the staging sweep;
  - `clear-tests` before 5 January;
  - account deletion withdrawing an entry (F5) in `_deletion.js` and the scrub;
  - recording the winner in the admin;
  - a runbook for Ikenna's live trial with real Google Docs, Pages and Word files.
- **Needs:**
  - **Ikenna:** the guard ruling, because the guard copies every object it deletes into the backup bucket, which breaks "no copy anywhere" (suggested: a manifest-only mode for this bucket, named in `EXEMPT`);
  - **you:** confirm the Actions secret `FIREBASE_SERVICE_ACCOUNT` is the same service account that holds Storage Object Admin on the entries bucket.

---

## FTO-2.1 — the entry system's foundation, hidden (8 Dec 2026)

Ikenna ruled F1–F12 as suggested in FTO-2.0, and added the latch: once the 50th entry is in,
entries stay closed until he reopens them by hand. The contract is `docs/FIFTY-TO-ONE.md`.
Nothing on the site changes; the form waits for its mock and his approval.

### What shipped (`cb44932e`)

- **`heroState`:**
  - F1: "open" lifts the clock, never the cap.
  - The latch: `latched` keeps the state "full" until the admin reopens.
  - The FTO-1 unit test that expected "open" at 50 entries now expects "full", as F1 says.
  - The page still passes the clock alone, so its button is unchanged.
- **`app/lib/fiftyToOneEntry.js`:**
  - the database paths, and the manuscripts' own bucket `calvary-scribblings-fifty-to-one-entries` (F6), with its object names;
  - the limits and `countWords`;
  - the field checks: email from the account (F4), any country from the house list (F12), word count 40,000–100,000 as declared (F7), synopsis ≤500 words, all seven ticks;
  - `RULES_VERSION` (null until the full rules are published, so no entry is possible yet);
  - `checkManuscript`, which judges the bytes:
    - **DOCX:** refused if it holds macros, ActiveX, embedded objects or an attached template, if it is a template, or if it is encrypted, Zip64, over 2,000 parts or over 200 MB unpacked.
    - **PDF:** refused if it holds JavaScript, launch actions, embedded files, rich media or XFA, in the raw file or inside a compressed non-image stream, with `#xx` names decoded. A compressed stream that won't open is refused (F8).
    - **Also refused:** `.doc`, anything else, empty files, files over 10 MB, and a declared type that disagrees with the content.
- **Change from the FTO-2.0 plan:** the **synopsis lives beside its manuscript in the bucket**, not in the database. Deleting the writing then leaves no copy in the database's daily backups or the vault's database archive.
- **Ids:** `entryNo` (`F2O-` and three digits) and `testEntryNo` (`T-` and three digits) in `app/lib/ids.js`.
- **Database rules:** `fifty_to_one` and `fifty_to_one_identities` are `.read: false` and `.write: false`. No other rule changed.
- **Tests:**
  - **`tests/ci/fifty-to-one-entry.test.mjs`** (17) builds every DOCX and PDF in memory: the clean ones and each refusal. A Chromium-printed PDF with an image also passed a local check.
  - **`tests/fifty-to-one/rules.emulator.test.mjs`** (10, `npm run test:fto:emulator`, project `demo-calvary-fto`) runs in the rules job. It proves that every actor, both founders included, reads and writes nothing under either node. A mutation proves it can fail: a founder read grant turned it red.
  - **`tests/rules/helpers.mjs`:** `makeEnv` takes a `demo-` project id.
  - No test touches production; nothing here sends mail, so there was nothing of Resend's to stub yet.

### The bucket

- **The vault can't copy it.** The puller copies only the two buckets its job names (`SITE_FILES_BUCKET`, `SITE_PRIVATE_BUCKET`) and discovers none. Its service account is granted only on those two (`docs/VAULT.md` §4), and its Storage-rules pull covers Firebase-linked buckets only. This bucket is none of those. I confirmed it from the code and the docs, and read nothing from production.
- **Deletion leaves no copy in the bucket:** soft delete is off and there is no versioning. But **the bulk-write guard copies every object it deletes into the backup bucket**, and CLAUDE.md sends every production bulk write through it. FTO-2.5 needs a ruling on that: a manifest-only guard mode for this bucket, named in `EXEMPT`.

### Deploy and live checks

- **Rules:**
  - Live rules backed up to `calvary-private` (`backups/rules-fto-2-1-20261208T051459Z/`). Both live files were byte-identical to `main`'s.
  - `rules:check` on its own showed only this round's eight lines. The database rules were deployed at 05:15 London, and `rules:check` was clean after it.
- **`main` fast-forwarded to `cb44932e`** at 05:15 London. The live `build.json` read `cb44932eba42` at 05:18.
- **GET and HEAD only:** all twelve checks answered as they did before the push. Those are `/`, `/public-library`, `/stories/alive`, `/reader/alive`, `/bookstore`, `/fifty-to-one` (button still "Entries open Tuesday 5 January"), the share image, the sitemap and four old redirects.
- **GitHub runs on `cb44932e`:** all 12 passed.
  - `rules and hygiene` passed all five jobs, including `rules drift (repo === live)` and the new FTO-2.1 step (10/10).
  - `reader tests` passed all four jobs.
  - The 10 scheduled and clock-dispatched runs all passed.
- **Local, Node 22:** `test:ci` 1990/1990, `test:rules` 867/867, `test:fto:emulator` 10/10, lint held at 218.

### Apple's private relay

Apple bounces mail to a `privaterelay.appleid.com` address unless the sender is registered under
Sign in with Apple for Email Communication, and the mail passes SPF (on the envelope domain) or
DKIM (on the From domain).

- **Registration:** `docs/APPLE-WEB-SETUP.md` step 4 records it as done by Ikenna on 27 Nov: `calvaryscribblings.co.uk`, `send.calvaryscribblings.co.uk` (Resend's return path) and Firebase's `noreply@` sender.
- **Public DNS agrees:**
  - Resend's DKIM key is at `resend._domainkey.calvaryscribblings.co.uk`.
  - `send.calvaryscribblings.co.uk` has SPF for Amazon SES and its MX.
- **So** a confirmation from an `@calvaryscribblings.co.uk` sender should reach a relay address.
- **For Ikenna:** confirm in the Apple Developer portal that all three sources show as verified. If `FROM_EMAIL` is ever on another domain, register that domain too.

### Needs Ikenna

1. **FTO-2.5:** may the deletion of manuscripts bypass the guard's backup copy (a manifest-only mode, listed in `EXEMPT`), so that nothing survives deletion?
2. **Apple:** confirm that the three email sources show as verified in the portal.
3. **The form's mock**, before FTO-2.3.
4. **The full rules' publication date,** which becomes `RULES_VERSION`.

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

## FTO-2.0 — recon and plan for the Fifty to One entry system (8 Dec 2026)

Read and plan only. Branch `claude/fifty-to-one-entries`, cut from `main` at `b9abff06`, not
pushed. There were no production reads or writes, no settings, secrets or rules changed, and
nothing was deployed. Secrets are named, never read.

### Findings

**1 · How private files reach admins today** (Book Store masters, series EPUBs)

- **Where they live:** `bookstore_epubs/{titleId}/master.epub` and `series_epubs/{instalmentId}/master.epub` in the main file bucket. The Storage rules are `read: if false` for every client, founders included. Writes are founder-only, with a size cap and an exact `contentType`, and `delete` is split out (`request.resource` is null on a delete).
- **How a caller is verified:** `functions/api/bookstore/stream.js` and `functions/api/series/stream.js` run in this order:
  - the ID token, checked by `verifyIdToken`;
  - the entitlement check: a purchase read that fails closed with a 502, or the series release and membership;
  - `signGetUrl` (`functions/api/bookstore/_lib.js:287`), which signs a GCS V4 URL valid for 300 s with the service account.
  The browser fetches the file straight from `storage.googleapis.com`, so no public URL and no Firebase download token ever exist. Each object's `generation` is read and returned as a version, but downloads are not pinned to it.
- **Caching:** the endpoint's `json()` sends only `Content-Type`, with no `Cache-Control`. Pages Functions' responses aren't cached by the CDN unless a Function asks, so nothing caches them today, but by default rather than by design. The signed URL's response carries the object's own metadata, and these objects set no `cacheControl`.
- **Reuse:**
  - `signGetUrl`, `mintAccessToken`, `lookupUser`, `dbBase` and `json`;
  - the `Budget` (45 subrequests, `functions/api/_budget.js`);
  - the dm-image upload (`functions/api/square/dm-image.js`): `Content-Length` is refused before reading, the size is checked again after, the magic bytes must match the declared type, and the bytes go up as a GCS multipart upload with the admin token.
- **Add for manuscripts:**
  - `Cache-Control: no-store` on every Function response;
  - objects uploaded with `cacheControl: private, no-store, max-age=0` and no download token;
  - a 60 s signed URL carrying a signed `response-content-disposition: attachment; filename=F2O-0nn.docx`;
  - a generation check against the entry record before signing.

**2 · Identity and admin, server and page**

- **Server:** `lookupUser(idToken, NEXT_PUBLIC_FIREBASE_API_KEY)` calls Identity Toolkit `accounts:lookup` and returns the Auth record (`localId`, `email`, `emailVerified`). `verifyIdToken` is its uid-only projection. "Admin" is `isFounder(uid)` from `app/lib/founders.js` (two uids), re-checked in every founder Function; the template is `functions/api/proofs/writers.js`.
- **Page:** `useAuth()` (`app/lib/AuthContext.js`) gives the signed-in user, and `AuthModal` signs in with email and password, Google or Apple (Apple since APPLE-W1). Every call to a Function sends `Authorization: Bearer ${await user.getIdToken()}`. `/admin/*` pages gate on `isFounder(user?.uid)` on the client and rely on the Function's own check.

**3 · Email**

- **How it goes out:** Resend, called straight from Pages Functions (`https://api.resend.com/emails`).
  - Env names: `RESEND_API_KEY` and `FROM_EMAIL`.
  - Sender: `Calvary Scribblings <FROM_EMAIL>`, `reply_to admin@calvaryscribblings.co.uk` (`app/lib/proofMail.js`).
  - The newsletter Worker uses Resend too. Sign-in mail goes through the external auth Worker, which isn't in this repo.
- **The model to copy:** `sendMail` in `functions/api/proofs/_mail.js:132`. It costs one subrequest, doesn't retry, and returns `{sent, emailId}` or `{sent:false, why}`. Each send is claimed in the ledger with a create-only or CAS write first ("a lost email beats a double one", ruling 302), and the recipient comes from the Auth record, never from the request body.
- **What can't be reused:** `raiseAlert` is for editors only, and there is no purchase receipt anywhere to copy.
- **What the confirmation needs:**
  - a composer in `app/lib/` (text and HTML, house style, no emoji);
  - a ledger node so it sends exactly once;
  - a CI test of the words, on the `tests/proofs/mail.test.mjs` pattern;
  - a decision on which address it goes to (ruling F4).

**4 · How tests stay off production**

- **Emulator suites:** `firebase emulators:exec --project demo-…` runs the database, Storage and Auth emulators.
  - A Function is run for real in the test process. `tests/square/dm-route.mjs` maps Google's addresses onto the emulators: `accounts:lookup` to the Auth emulator, `storage.googleapis.com` to the Storage emulator, the database URL to the database emulator. The OAuth token becomes a dummy `owner` token.
  - Anything else is refused.
  - Browser suites hand the page's `/api/*` requests to the Function through `page.route` (`next dev` serves no Functions).
- **Live tests:** signed-in live browser tests run only as the test reader, behind `tests/live/firewall.mjs`.
- **This build:** every FTO-2 test runs that way, under a new `demo-calvary-fto` project, with Resend stubbed in the same fetch harness. No test names a production host.

### Proposals

**5 · Data model and rules.** Everything sits under new top-level nodes. Clients can neither read nor write them, founders included, so every read and write goes through a Function with the service account. `/admin/fifty-to-one` reads through a founder-checked Function.

| path | holds | client rules |
|---|---|---|
| `fifty_to_one/control` | `{ mode: 'auto'\|'open'\|'closed', changedAt, changedBy }`: the switch | `.read: false`, `.write: false` |
| `fifty_to_one/tally` | `{ issued, standing }`. `issued` is the last number given; `standing` is entries not marked ineligible or withdrawn | false / false |
| `fifty_to_one/claims/{uid}` | `{ state: 'pending'\|'entered', at, entryNo? }`, one per account | false / false |
| `fifty_to_one/entries/{entryNo}` | the anonymous record: `title, wordCount, receivedAt, country, file{path,generation,md5,size,type}, rulesVersion, consents{…}, eligibility{status,reason,by,at}, state`. **No uid, no name** | false / false |
| `fifty_to_one/synopses/{entryNo}` | `{ text, words }`, kept apart so judges can later be given synopses without the rest | false / false |
| `fifty_to_one_identities/{entryNo}` | `{ uid, fullName, penName, email }`. The only place that joins a person to an entry, a separate top-level node | false / false |
| `fifty_to_one/mail/{entryNo}` | the confirmation's exactly-once ledger | false / false |
| `fifty_to_one/test/…` | founder test entries (item 9), the same shape | false / false |
| later: `fifty_to_one/judging/{round}/{entryNo}/{judgeId}` | scores and allocations, a new sibling | false / false |
| later: Storage `fifty_to_one_anon/{entryNo}/…` | anonymised copies for judges | read/write false |

- **Storage:**
  - `fifty_to_one_manuscripts/{entryNo}/manuscript.{docx,pdf}` and `fifty_to_one_staging/{uid}/{nonce}`, both `allow read, write: if false`;
  - test entries under `fifty_to_one_test/…`;
  - none of these prefixes may match `storage/lifecycle.json`.
- **Ids:** a new kind in `app/lib/ids.js`, outside the newsletter mirror, as `orderNo` is: `entryNo` matching `/^F2O-\d{3}$/`, and `/^T-\d{3}$/` for tests. Every path built from one goes through `assertId`.
- **Judging needs no migration.** Entries keep their key and fields, and the judging nodes and anonymised copies sit beside them, keyed by `entryNo`.
- **Nothing lists entries publicly.** No node is client-readable, nothing goes into the search index, the sitemap or the export, and logs carry counts only.

**6 · Numbers and the cap, atomically** (`POST /api/fifty-to-one/enter`)

1. **Checks before any write:** the token, then the account, then the window. The window is `heroState({ now, count: standing, control: mode })`, read on the server, and must be `'open'`. Then the fields and the file, all in memory (item 7).
2. **Claim the account:** a create-only `fifty_to_one/claims/{uid}` (`if-match: null_etag`). An `entered` claim means "you have already entered". A `pending` claim older than 15 minutes is stale and may be taken over by CAS.
3. **Upload to staging:** `fifty_to_one_staging/{uid}/{nonce}`, `ifGenerationMatch=0`.
4. **Reserve the number:** a CAS loop on `tally`. Read it with its ETag. If `standing >= 50`, the answer is "full". Otherwise PUT `{ issued+1, standing+1 }` with `if-match`; a 412 means someone else won, so re-read. Up to 6 tries within the Budget. `.sv increment` isn't used because it can't refuse at 50.
5. **Copy staging to its final place:** `fifty_to_one_manuscripts/F2O-0nn/…`, `ifGenerationMatch=0`, then delete the staging object.
6. **One atomic multi-path PATCH:** `entries/{no}`, `synopses/{no}`, `identities/{no}`, and `claims/{uid} = { state:'entered', entryNo }`.
7. **The confirmation:** claim `mail/{no}`, send, record the outcome. A failed email never fails the entry; the screen still shows the number.

- **If a step fails before step 4,** the staging object is deleted and the claim released, and nothing is lost.
- **If the copy or the PATCH fails after step 4,** a compensating CAS takes `standing` back down. The number is **voided**: written as `entries/{no} = { state:'void' }` and never reused. The place returns, and the list has a gap (ruling F3).
- **Two submissions at 49:** only one PUT can carry the ETag both read, so one entry becomes the 50th and the other re-reads and gets "full".
- **Budget:** about 20 subrequests in the worst case, under the 45 limit.
- **Staging clean-up:** staging objects older than a day are swept by the deletion job (item 8).

**7 · Server-side checks** (in one shared `app/lib/fiftyToOneEntry.js`, so the browser and the Function use the same rules)

- **Window:** `heroState` with the server's own `now` and the live tally and switch. The browser's view of the window is never trusted.
- **One entry per account:** the claim in step 2. A verified email is required (`emailVerified` from `lookupUser`); see ruling F4.
- **File by content, never by name:**
  - **PDF:** it must begin `%PDF-`.
  - **DOCX:** it must be a ZIP (`PK\x03\x04`). Its central directory is read without a library, and it must contain `[Content_Types].xml` and `word/document.xml`. It is refused if it holds:
    - `vbaProject.bin` anywhere, or `vbaData.xml`;
    - a `macroEnabled` content type (that file is inflated with `DecompressionStream('deflate-raw')`);
    - `activeX/` entries;
    - more than 2,000 entries or more than 200 MB uncompressed, which guards against a zip bomb.
  - **Refused outright:** `.doc` (OLE `D0 CF 11 E0`), `.docm`, `.rtf` and anything else.
  - The declared type must match the sniffed one, and the stored `contentType` comes from the sniff.
- **Size:** `Content-Length` above 10 MB plus the form's overhead is refused before reading. The manuscript part is checked again after reading: at most 10,485,760 bytes, and not empty.
- **Fields:**
  - full name: 1–120 characters;
  - pen name: optional, ≤120;
  - country: from the house country list (`app/lib/bookstore/countries.js`);
  - title: 1–200 characters;
  - word count: an integer from 40,000 to 100,000, as declared;
  - synopsis: counted on the server with the same `countWords` the form uses, ≤500 words, and ≤5,000 characters as a backstop;
  - all seven ticks: `true`, stored with `rulesVersion`.
  - Control characters are refused.
- **The manuscript's real length isn't measured.** Extracting text from a PDF or DOCX inside a Function is out of scope, so the word count is the writer's declaration, and the admin's eligibility review checks it (ruling F7).

**8 · The deletion on 8 May 2027**

- **The script:** `scripts/fifty-to-one/delete-manuscripts.mjs`, which goes through the guard (`openGuard('fto-delete')`, `guard.storage({ deletes })`, `guard.update` for synopses).
  - It deletes every `fifty_to_one_manuscripts/*` object and every synopsis except the winner's.
  - The winner is read from `fifty_to_one/result/winner`, which the admin sets. With no winner recorded, the script refuses to run.
  - It also sweeps `fifty_to_one_staging/*` and the test prefixes.
- **The schedule:** a one-shot GitHub workflow, run from the clock Worker's `SCHEDULES` or as a dated cron that does nothing before the date.
  - A dry run on Monday 3 May (counts only, in the public log).
  - `--apply` at 09:00 London on Saturday 8 May. Logs carry counts only.
- **What remains after the 8 May deletion** (ruling F6):
  - the guard's copy of each deleted object, which expires after 30 days;
  - the bucket's 30-day soft delete;
  - the database backups, 30 days;
  - **once the vault's puller runs, its copies of every file-bucket object, kept up to 60 days (`docs/VAULT.md`).**

**9 · Ikenna's live trial before 5 January**

- **How it switches on:** a founder-only test mode, on the pattern of `founder_preview/{uid}`. A flag at `founder_preview/{uid}/fiftyToOne` (founder-written, as today) makes the status Function show that founder the form, before the window.
- **What a test entry is:**
  - It runs the **real** Function, end to end, but writes to `fifty_to_one/test/*` and `fifty_to_one_test/*`.
  - It is numbered `T-001…`, never touches `tally`, and doesn't count towards the 50.
  - Its email subject begins "Test entry".
  - The one-entry check uses a test claim that `/admin/fifty-to-one` can clear, so the flow can be tried more than once.
- **The server decides.** A test entry is decided only by `isFounder(uid)` and the flag; nothing a browser sends can make an entry a test entry, or real entries into tests.
- **Clean-up:** a guarded `scripts/fifty-to-one/clear-tests.mjs` clears the test data before 5 January. The deletion job clears it again in May.

**10 · Build rounds** (each shippable alone; the form stays hidden until 5 January except under the founder test mode)

| round | ships | visible? |
|---|---|---|
| **FTO-2.1 foundation** | the database and Storage rules for every node and prefix above (rules deployed before the push), the `entryNo` id kind, the `fiftyToOneEntry.js` validators (word count, fields, DOCX/PDF sniffing), `RULES_VERSION`, unit tests, emulator rules tests | no |
| **FTO-2.2 status and switch** | `GET /api/fifty-to-one/status` (`no-store`; returns the state, not the count), the hero button reading it (falling back to the clock alone if it fails), the founder test flag, and a minimal `/admin/fifty-to-one` with the switch and the count | the button only, and only once a count or the switch acts |
| **FTO-2.3 the entry** | `POST /api/fifty-to-one/enter` (items 6 and 7), the form in `#enter` shown only when the status says open (or test mode), and the emulator suite: one entry, the per-account refusal, 49→50 with two at once, 60 at once (exactly 50 standing), a 412 storm, a failed copy voiding its number, DOCM, `.doc` and zip-bomb refusals, a 10 MB+1 refusal | founders in test mode only |
| **FTO-2.4 mail and admin** | the confirmation composer and the exactly-once ledger, the full `/admin/fifty-to-one` (n of 50, the list, eligibility with a reason, synopsis and manuscript downloads through `POST /api/fifty-to-one/download`) | admin only |
| **FTO-2.5 retention** | the deletion script and its dated workflow (dry run first), the staging sweep, account deletion (ruling F5) in `_deletion.js` and the scrub, and the trial runbook | no |

Then Ikenna's live trial, then `clear-tests` before 5 January. The judging tools follow by 15 January, as new nodes only.

**11 · What the full rules need from the build**

- **A page:** `/fifty-to-one/rules` (static, on the FTO-1 page's styles), with `RULES_VERSION` (a date string) printed on it and stored on every entry with the ticks.
- **Links:** "Read the full rules" returns on the main page (ruling 68 lifted), and "I agree to the rules" links to the page, opening in the same tab after the form's state is saved locally.
- **What the rules must say,** so the build and the words agree:
  - the window, in London time, and that the 50 are counted as standing entries;
  - that entry numbers may have gaps;
  - that one entry per account means one per Calvary account;
  - the file types (DOCX or PDF, no macro-enabled files) and the 10 MB limit;
  - that the word count is declared and checked;
  - how eligibility is decided and that an ineligible entry frees its place;
  - who sees what (the team sees identities, judges see only the number, title, synopsis and manuscript);
  - the deletion date and the backup periods (ruling F6);
  - what deleting the account does to an entry (ruling F5);
  - the prize terms.
- **Rule 13 house style** applies, and the privacy note's sentence about deletion must match ruling F6.

### Rulings needed from Ikenna (suggested answer in brackets)

- **F1.** Does the admin switch's "open" lift the cap, or only the clock? (Only the clock: the server never lets standing entries pass 50.)
- **F2.** Does the cap count standing entries, so that marking one ineligible frees a place? (Yes.)
- **F3.** Is a number whose write fails after reservation voided and never reused, leaving a gap? (Yes.)
- **F4.** Is the email the account's verified address, shown and not editable, with the confirmation sent there? (Yes; entry needs a verified email.)
- **F5.** Does deleting a Calvary account withdraw and delete its entry? (Yes, before the winner is announced; the number stays void.)
- **F6.** Is it acceptable that deleted manuscripts remain in backups for up to 30 more days, and up to 60 in the vault once its puller runs? (No. Keep manuscripts in a separate bucket that the vault doesn't pull and that has no soft delete. That is a console step for Ikenna. Failing that, say "within 60 days" in the rules.)
- **F7.** Is the word count the writer's declaration, checked by the team during eligibility? (Yes.)
- **F8.** Is a PDF containing JavaScript, launch actions or embedded files refused? (Yes, refused.)
- **F9.** Is the hero button's count source the server's `standing`, with the public status endpoint returning only the state and never the number? (Yes.)
- **F10.** Does the founder test mode use separate `T-` numbers and storage, cleared before 5 January? (Yes.)
- **F11.** Is the deletion run on Saturday 8 May at 09:00 London, after a dry run on Monday 3 May? (Yes.)
- **F12.** Are writers outside the UK and Nigeria accepted, with country taken from the house list? (Yes, any country.)

### What threatens the Christmas date

1. **Rulings first.** F1, F2, F4 and F6 shape the rules files and the Function, so they need answers before FTO-2.1.
2. **Release window and rules order.** Each round with new nodes deploys rules before its push, before 19:30 London, as NOTIF-B1 and SHOP-B1 did.
3. **The vault.** If F6 means a separate bucket, it's a console step only Ikenna can take, and FTO-2.1's rules need its name.
4. **The judging tools for 15 January** start on 12 January at the latest. The data shape above is ready for them.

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
