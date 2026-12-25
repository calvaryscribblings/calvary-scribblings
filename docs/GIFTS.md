# Gifts — the contract

A reader gifts one story to one other reader, as The Atlantic's gift links work. GIFT-0 (19 Dec 2026)
was the recon; **GIFT-1** built the server (records, link, free gifts, accepting, the grant), with nothing
visible to readers. **GIFT-2** built paying (switched off: `GIFTS_ON_SALE`), the payment ledger that closed
the two pass holes, and ruling 25. **GIFT-3** built the screens (below). **GIFT-4** turned `GIFTS_ON_SALE` on,
with checkout still founders only until `GIFTS_LAUNCHED`, for Ikenna's live £1 and ₦300 test (below). **GIFT-6**
turned `GIFTS_LAUNCHED` on for everyone (25 Dec 2026, below). Code: `app/lib/gifts.js` (pure),
`functions/api/gifts.js` (the endpoint), `functions/api/story.js` (the grant). Tests:
`tests/ci/gifts.test.mjs`, `tests/ci/gifts-story.test.mjs`, `tests/gifts/gifts.emulator.test.mjs`
(`npm run test:gifts:emulator`).

## Ikenna's rulings (18–19 Dec 2026)

- **Paid gifts:** anyone signed in, at the day-pass price (£1, $1.49, ₦300: `AMOUNTS.day`,
  `app/lib/membershipPasses.js:69-72`), Stripe for GBP/USD and Paystack for NGN, as a pass is bought.
  GIFT-2 builds it.
- **Free gifts:** Gold two a month, Platinum five. A month is a **calendar month in London time**,
  renewing at 00:00 London on the 1st. Unused free gifts lapse.
- **Who earns free gifts:** Gold and Platinum on a monthly or annual plan. Day and week passes earn
  none. A failed payment (past due) earns none until it's paid. Cancelled but paid up still earns.
  **Founders' and comped accounts get their tier's allowance too.** The Winter edition's rule
  (`editionEligibility`) leaves them out because it decides prizes, and that reason doesn't apply
  here: the gift rule is its own pure function, `freeGiftAllowance`, with its own table of tests, and
  `editionEligibility` is unchanged.
- **Giftable:** `isReadableStory(s) && isGateable(s)` (`isGiftable`): a live story that can lock in the
  archive. Not poetry, Spotlights or Book Reader titles; the Series and the Book Store aren't
  `cms_stories` records. Checked when the gift is made; the grant holds afterwards.
- **One gift, one reader:** the first signed-in account to accept it keeps the story for good,
  wherever `/api/story` serves it. The sender can't accept their own.
- **A note:** optional, up to 140 characters, plain text (spaces and line breaks collapse to one space).
- **Unopened gifts never expire**, and the sender can get the link again.
- **The sender is told when a gift is opened, never who opened it.**
- **Deleting an account:** a sender's unopened gifts still work, with their name and note removed (the
  tag reads from "a Calvary reader"); their sent list and allowance go with the account. A reader who
  deletes their account loses their grants with it.
- **Until a launch switch** (`GIFTS_LAUNCHED` in `app/lib/giftsLaunch.js`) that a later round flips on
  Ikenna's word, every action except `view` answers founders only. GIFT-6 flipped it (25 Dec 2026).

## The link

`https://calvaryscribblings.co.uk/gift#k1.<giftId>.<mac>`

- `giftId`: 16 random bytes, base64url, 22 characters (`app/lib/ids.js` kind `giftId`).
- `mac`: base64url HMAC-SHA256 of `"k1.<giftId>"`, keyed with `GIFT_LINK_KEY` (a Pages secret,
  Production and Preview, at least 32 characters). 43 characters.
- `k1` is the key version: `GIFT_KEYS` maps each version to its environment variable, so a new key
  can come in as `k2` one day without breaking an unopened `k1` link. A token with an unknown version,
  a key we don't hold, or a wrong MAC is refused the same way (404), never saying which.
- The token is the fragment: it never reaches a request, a Referer or Cloudflare's logs. `/gift` is one
  static page; its script reads `location.hash` and POSTs the token in a body. The token is never
  stored, logged, or returned to anyone but the gift's own sender (`create`, `list`, `link`); the
  server recomputes it from the gift id.
- **Preview:** every gift shares the `/gift` page's own preview (GIFT-3 writes it). A per-gift preview
  would need the id in the path and would print the story's title wherever the link went.

## The records (all `.read: false, .write: false`: written by `/api/gifts` alone)

| node | shape |
|---|---|
| `gifts/{giftId}` | `{ slug, from, note?, kind: 'free'\|'paid', state: 'pending'\|'ready'\|'opened'\|'cancelled', month?, payment?: { rail, ref, currency, amount, pi? }, createdAt, readyAt?, openedAt?, openedBy?, cancelledAt?, cancelReason? }` (`payment` on a paid gift, for matching its refunds) |
| `gift_grants/{uid}/{slug}` | `{ giftId, at }`: read by `/api/story` |
| `gifts_sent/{uid}/{giftId}` | `{ slug, kind, at, state, note?, openedAt? }`: the sender's list, its `state` kept in step by every write that changes the gift's |
| `gift_allowance/{uid}/{YYYY-MM}` | `{ used, gifts: { giftId: true } }`: free gifts counted against a London month |
| `inbox/{uid}/gift_opened:{giftId}` | `{ kind: 'gift_opened', subject: { giftId, slug }, at }`: no sender and never the opener (existing node) |

`openedBy` is the server's own record (the grant, and any audit); no response ever carries a uid.
`gift_opened` is a list-only inbox kind (`app/lib/notificationKinds.js`); the bell doesn't draw it until
GIFT-3 words it (`app/lib/bell.js` draws no unknown kind), and it never pushes until Ikenna rules how.

**Deletion** (`functions/api/account/_deletion.js`): `gift_grants`, `gifts_sent` and `gift_allowance`
are `OWNED_NODES`, deleted whole. Before that, the owned step reads `gifts_sent/{uid}` and
`gift_grants/{uid}` and removes `from` and `note` from every gift they sent, and `openedBy` from every
gift they accepted (`STEP_COST.owned` 16 → 18). The census (`tests/account/deletion.test.mjs:20-28`)
passes; the structure ratchet (`tests/rules/structure.test.mjs`) passes closed nodes as they are.

## POST /api/gifts

Every action but `view` takes a verified idToken (`Authorization: Bearer`, or `idToken` in the body).

| action | body | answers |
|---|---|---|
| `allowance` | | `{ month, eligible, reason, tier, cap, used, left }` |
| `create` | `{ slug, note?, free: true }` | `{ giftId, link, state: 'ready', allowance }`; 400 `paid_not_yet` without `free: true` (paid gifts go through `checkout`), `note`, `bad_request`; 409 `not_giftable`, `none_left`; 403 `no_free_gifts` |
| `checkout` | `{ slug, note?, currency }` | `{ url, giftId, rail }` (GIFT-2); 409 `not_configured` while `GIFTS_ON_SALE` is off, `not_giftable`; 400 `currency`, `note`, `no_email` (naira) |
| `status` | `{ giftId }` | the sender's own: `{ giftId, state: 'waiting' }` until the payment has made it, then `{ giftId, state, link? }` |
| `list` | | `{ gifts: [{ giftId, slug, title, author, cover, kind, state, note, createdAt, openedAt, link? }] }` (`author` and `cover`, the small cover first, since GIFT-5c), newest first, 30 at most; `link` only while `ready` |
| `link` | `{ giftId }` | `{ giftId, link }` for its sender; 404 otherwise; 409 `opened` |
| `view` | `{ token }` | anyone: `{ state, slug, title, author, from, note, opening }`; `from` is the sender's display name read server-side, null when they have gone (the tag then reads from "a Calvary reader"); `opening` is the first sentence of the story's public preview. Signed in, also `yours` and `openedByYou`. `{ state: 'cancelled' }` or `{ state: 'unavailable' }` (the story no longer live); 404 for a bad token |
| `accept` | `{ token }` | `{ slug, href }` (`already: true` on a repeat by the same reader); 409 `own_gift`, `opened`, `already_yours` (ruling 25); 410 `cancelled`; 404 |
| `received` | | the reader's own accepted gifts (GIFT-5b, ruling 31): `{ gifts: [{ slug, title, author, cover, from, note, at, available }] }`, newest first by acceptance, 50 at most. `from` is the sender's display name read server-side, null once they have gone (and `note` is then `''`); `cover` is the small cover, else the cover; `available` is false once the story is no longer live (`isReadableStory`, or the record gone), and the shelf shows it dimmed. Never a uid or a gift id |

Founders only until `GIFTS_LAUNCHED`: 403 `not_yet` (every action but `view` and `accept`; `received` included). Logs carry outcome codes and counts only.

**Rate limits** (`consume`, which fails closed): the sender's actions (`received` among them) 20 a minute and 200 a day per
uid (`create` 6 and 30); `accept` 10 and 60 per uid and 20 and 300 per IP; `view` 30 and 500 per IP.
Each can be lowered by an environment variable (`GIFTS_<SCOPE>_MINUTE_CAP` / `_DAY_CAP`), never
switched off.

## The races

- **Two people accept at once:** `ready → opened` is one conditional write on `gifts/{giftId}` (its
  ETag, `if-match`). The loser's 412 re-reads and finds it opened. The grant, the sender's list and the
  note follow the winning write; a repeat by the winner heals them.
- **Two free gifts at once with one left:** the gift is written `pending`, then counted by one
  conditional write on `gift_allowance/{uid}/{month}`; a 412 re-reads and decides again. A gift that
  can't be counted is `cancelled` (`no_free_left`); only a counted one becomes `ready`.
- Both are proved on the emulator with `Promise.all` pairs.

## /api/story

`functions/api/story.js` reads `gift_grants/{uid}/{slug}` beside the two membership reads, only when the
answer would otherwise be a preview, for a signed-in reader, with the founder preview off. A grant answers
`{ access: 'full', reason: 'gift' }`; a member keeps `reason: 'tier'`. A failed read degrades as a failed
membership read does (the preview, never the whole story). `grantFor` and the policy tests are unchanged.
The static page needs nothing: the lock script only locks the signed-out view, and the page asks
`/api/story` with the reader's token on load and when the reader changes
(`app/stories/[slug]/page-client.js:957-982`).

## Payments (GIFT-2, built 19 Dec 2026)

Rulings for GIFT-2 (Ikenna, 19 Dec): a paid gift costs the day pass price, bought by anyone signed in, on
Stripe or Paystack the way a pass is, behind **`GIFTS_ON_SALE`** (`app/lib/gifts.js`), off until GIFT-4
turned it on at Ikenna's word (founders only while `GIFTS_LAUNCHED` is off). A full refund or a dispute cancels an unopened gift; an opened gift stays
with the reader; a partial refund keeps the gift.

- **Checkout** is `POST /api/gifts { action: 'checkout', slug, note?, currency }` (`gbp`/`usd` on
  Stripe, `ngn` on Paystack). While `GIFTS_ON_SALE` is off it answers 409 `not_configured`, as
  memberships did before they opened (on test keys a listed test buyer at `ops/test_buyers` may still
  pass, as with passes), before any provider is called. The uid is the verified idToken's; the price
  is `giftPrice(currency)`, the day pass's from `membershipPasses.js`, never the browser's; the
  giftable check runs again. **Nothing is written at checkout.** A new gift id rides in the payment's
  own metadata with the sender, the story and the note: Stripe `metadata { uid, kind: 'gift', giftId,
  slug, note? }` on the session and `{ uid, kind, giftId }` on the PaymentIntent; Paystack reference
  `gf.<the id's 16 bytes as hex>.<nonce>` (Paystack refuses `_`) and the same metadata.
- **The gift is made by its payment** (`functions/api/_giftPayments.js`), once the provider confirms the
  exact amount and currency: Stripe's session `amount_total` and `currency`; Paystack's
  `/transaction/verify`, as books do. Anything else is refused, logged loudly (`REFUSED`) and sent to a
  human (`ops/money_failures`, emailed). The gift is created create-only and its reference counted once,
  so a redelivered event can never make a second gift or touch an opened one. The return page waits
  with `{ action: 'status', giftId }`: `waiting` until the webhook has made it, then its state and link.
- **Recognised by its own kind.** The membership Stripe webhook claims `kind: 'gift'` sessions and
  charges (`isGiftSession`); the one Paystack webhook hands every `gf.` event to the gift handler before
  the membership and book split, so neither ever sees one. **The book webhook acts only on books**
  (`isBookPayment` in `bookstore/stripe-webhook.js`): a book's payment is the one that carries no kind,
  so a pass, a gift or anything marked later is never its business, without a skip list.
- **Refunds and disputes:** a full refund or a dispute moves a ready gift to `cancelled` (`gifts` and
  `gifts_sent`): `view` answers `{ state: 'cancelled' }` and `accept` 410. An opened gift stays opened
  (`kept`). A partial refund keeps the gift. A refund that arrives before its payment's own event marks
  the reference counted, so the gift is never made.

## Each payment reference counts once (GIFT-2, ruling 23)

`functions/api/_paymentRefs.js`: `payment_refs/{sha256("<rail>:<ref>")} = { state, kind, at, verdict? }`.
Server-only, with no rules entry (the rules' root grants nothing, so no client can reach it), and
keyed by a hash so no payment reference is a database key. `countOnce` reads the entry; `done` is a
replay; absent is claimed with `claimOnce` (`_ledger.js`); the grant runs; only then is it marked
`done`. A grant that fails leaves it `pending`, and a retry after 10 minutes takes it over: every grant
behind it is safe to run twice on one reference, so a takeover only finishes what a failure left.
Paid gifts and **every pass** go through it (`applyPassPurchase`, both rails).

**The two pass holes GIFT-0 found, closed:**
1. **The Paystack pass webhook now verifies the transaction** (`/transaction/verify`) and checks its
   amount and currency against the catalogue before granting (`_paystack.js`). Before, it trusted the
   event's own status.
2. **An older pass payment delivered again can't extend a pass.** The old guard remembered only the
   latest reference on the pass; the ledger remembers every one.

**References from before the ledger** (paid before `LEDGER_FROM_MS`, 08:46 UTC on 19 Dec 2026, the
moment GIFT-2 was first served) have no entry, and nothing can say whether they were granted. A pass
whose reference is still the one on record is a plain replay and skipped, as before. Any other goes to
a human (`review`, recorded and emailed) and is **never applied automatically**. In practice this is a
redelivery within a provider's retry window (Stripe up to three days, Paystack 72 hours) of a pass paid
before the deploy.

**GIFT-2.1 (19 Dec 2026):** GIFT-2 first set the cutoff to 18:00 UTC, ten hours after its own deploy,
so from 08:46 every new pass's first delivery counted as "before the ledger", went to review and was
marked done, and the reader got no pass. It was moved to 08:46 UTC. The cutoff must never be later than
the deploy that brought the ledger in (`tests/ci/gifts.test.mjs` pins it).

## Accepting (GIFT-2, ruling 25)

A reader who already holds a story through a gift (`gift_grants/{uid}/{slug}`) is refused a second gift
of it (409 `already_yours`), and that gift stays ready for someone else. A member may still accept a
gift, since a gift outlasts a membership.

## The opening line (GIFT-2)

`view`'s `opening` is the first sentence of the first **prose** paragraph of the story's public preview,
found the way the drop cap finds it (`app/lib/prosePredicate.js`: the excluded blocks, then the
front-matter walk), so an epigraph, a content note or a part heading is never the opening line.

## The screens (GIFT-3, 19 Dec 2026)

Rulings for GIFT-3 (Ikenna, 19 Dec): **13** the story page's pills in ink gold #7f6726 (border
rgba(127,103,38,0.45)), the Gift pill matching (live for everyone: light gold on cream measured about
2:1); **18** gifts get their own page at /gifts, linked from Settings and, as a fifth way on, from
/account; **22** every gift link shares one preview, the cream tag on the night ground with "A story for
you", never a story's title; **26** the bell draws gift_opened and it pushes the same words. Until
`GIFTS_LAUNCHED` (`app/lib/giftsLaunch.js`) everything new shows to founders only, and anyone signed in may
accept a gift a founder sent, so Ikenna can walk the whole flow with a second account. No screen promises
Story Island.

- **The story page** (`app/stories/[slug]/page-client.js`, `app/lib/storyPills.js`): the Book Reader,
  Save for offline and Gift this story pills sit in one group (`.story-pills`) that wraps as one onto the
  line under the back link on a phone; all three share `STORY_PILL`. The Gift pill
  (`components/gifts/GiftPill.js`) shows only on a giftable story; signed out (after launch) it opens the
  site's sign-in.
- **The sheet** (`components/gifts/GiftSheet.js`): a bottom sheet on a phone, a centred dialog up to 440px
  from 600px wide; the story row, the note with its counter, then "Send it free" with "One of your two free
  gifts left this month." (numbers in words, from the real allowance), or "Pay £1 and get the link" ($1.49,
  ₦300 by the reader's currency, `useCurrency`) with "Your free gifts renew on 1 January." for a member who
  has used theirs. A real dialog: focus moves in and is trapped, Escape closes, focus returns to the pill.
- **Gift ready** (`components/gifts/GiftReady.js`): in the sheet after a free gift; on /gifts?sent= after
  paying, which polls `status` every 2 seconds ("Wrapping your gift…", and after 30 seconds the longer line).
- **/gift** (`app/gift/`): the token is read from the fragment and sent in a body. The tag
  (`components/gifts/GiftTag.js`), the note in single quotes, HOW IT BEGINS, Accept your gift, and the other
  states: opened by someone else, opened by you (the accepted view), your own (with Copy), withdrawn, a bad
  link, already yours. **The shared preview** is `public/gift-share.png` (1200 × 630, rendered once by
  `scripts/gifts/share-image.mjs`; enlarged by ruling 29 in GIFT-4), og:title "A story for you", og:description "Someone has sent you a
  story on Calvary Scribblings."; the page's static markup carries no story title.
- **/gifts** (`app/gifts/`): the month's free gifts with their renewal date, Send a gift from the reader's
  recently read giftable stories (`reading_position`, `cms_stories_index`), Sent with each gift's state
  (Waiting to be opened / Opened <date> / Withdrawn) and its link while unopened, the empty state. Signed out,
  the site's sign-in; before launch, anyone but a founder gets the site's 404.
- **Settings** carries a Gifts link first, so **/account's fifth way on** (`ACCOUNT_LINKS` `gifts`,
  `founders: true`, drawn through `visibleAccountLinks`) uses a label the site already prints. /account
  still never navigates by itself.
- **The bell** (`app/lib/bell.js`): `gift_opened` draws as ‘Your gift of <i>Title</i> was opened.’ on a
  gift tile, to /gifts. The record now carries the story's `title` (read when the gift is opened), so the
  row and the push need no other read. **The push** says the same words (`pushWords`), at once but held for
  08:00 London and inside the day's cap like every personal push, and opens `/notifications`
  (`pushHref`), a page the app already handles. It has no switch of its own (`alwaysPush`): a switch needs
  a rules child under `notify_prefs`.
- **Tests:** `tests/gifts/ui.spec.mjs` (`npm run test:gifts:ui`, Playwright on `next dev` against the
  emulators, /api/gifts mocked): every state at 320, 375, 390, 768 and 1280 wide, the pills wrapping as one
  group with no overlap, no overflow at 320 × 568, text contrast at or above 4.5:1 (3:1 at 24px and over),
  the dialog's focus and Escape, the bell row, the shared preview with no title in the markup.

## GIFT-4: on sale for founders, the live test (19 Dec 2026)

Rulings for GIFT-4 (Ikenna, 19 Dec): paid gifts on for founders only, ready for his live £1 (Stripe) and ₦300
(Paystack) test; **29** the shared preview enlarged.

- **Founders only, proved before the switch moved.** `functions/api/gifts.js` refuses every action but
  `view` and `accept` with 403 `not_yet` for anyone `canUseGifts` refuses, *before* the rate limiter, the
  database token and `checkout()`, so `GIFTS_ON_SALE` is never consulted for a non-founder.
  `tests/gifts/payments.emulator.test.mjs` (GIFT-4) sends a non-founder's checkout on both rails, in all three
  currencies, with `GIFTS_ON_SALE` on and off and with the Function's own deployed defaults, as a listed test
  buyer on test keys, and with a forged `uid` in the body: 27 refusals, the limiter never reached, no call
  to Stripe or Paystack, nothing written. The same founder calls reach the stubbed provider, so the refusal
  is the founder check and nothing else. `tests/ci/gifts.test.mjs` pins the gate's place in the source, and that
  no other Function that opens a Stripe session or a Paystack transaction can carry `kind: 'gift'` or a `gf.`
  reference. No path let a non-founder through; nothing needed closing.
- **The switch:** `GIFTS_ON_SALE = true`; `GIFTS_LAUNCHED` stays `false`. The sheet offers "Pay £1 and get
  the link" (or $1.49, ₦300 by the reader's currency) only when the free gifts are gone.
- **/gifts?sent= names the story.** The page read the sent list before the payment had made the gift, so the
  ready block read "Whoever accepts it first keeps ." with no title. It now reads the list again when the gift
  turns ready; the UI spec's mock no longer lists the paid gift before then.
- **The preview (ruling 29).** The tag is drawn at 1.5× GIFT-3's (body 375 × 450 before its −4° turn), so the
  tag and its bow run from y 26 to y 554: 528 of 630, 84%. A body alone at 85% (535px) would have put the bow
  110px above it, 645px in all, more than the card has. "A STORY FOR YOU" is Cinzel 600 at 52px (cap height 38px),
  centred in the body below the hole (the block's centre at y 341, the body's below the hole at about y 345),
  the hairline 108px wide under it. Ink #6b5520 on the tag measures 5.69:1 at its darker lower ground. The
  wordmark moved to the lower left in two lines, since a tag that tall leaves no room beneath it. Downscaled
  to 330 wide, the words stand about 10px tall and read clearly. Rendered as GIFT-3 did
  (`node scripts/gifts/share-image.mjs`, which now prints its measurements).

## GIFT-5b: /membership, the preview, received (19 Dec 2026)

Rulings 30, 31 and 33–36 (Ikenna, 19 Dec). No gift screen changed.

- **/membership** (`app/membership/page.js`, `audit/membership-copy-deck.md`, which change together):
  - Off the page, never built: 'Island Games in full', 'A Gold mark on your profile', 'A Platinum mark on
    your profile' and 'First word on what we publish next'. The deck's §9 records the removal.
  - The Series line is 'The *Calvary Scribblings Series*', undated: it's live.
  - The archive's figure is 'more than two hundred and thirty stories', in both places. A read-only count
    through the guard on 19 Dec found 237 stories that can lock, live, published before Monday 14 Dec
    00:00 London; rounded down to the ten.
  - **Once `GIFTS_LAUNCHED`** (not yet): Gold 'Two free gifts a month: any story in the archive, to anyone',
    Platinum 'Five …', and after the passes a 'Give a story' section: 'Send a story from the archive to
    someone for £1. Whoever accepts it first keeps it for good.' The number comes from `FREE_GIFTS` in
    words and the price from `giftPrice()` in the page's currency (`app/lib/membershipGifts.js`). The deck
    carries the four lines with `{{gifts-launch}}`: `deck-parity.test.mjs` asserts them absent before the
    launch and present after, and `tests/membership/gift-copy.test.mjs` checks the words of both states
    against the helper.
- **The preview, ruling 30** (`public/gift-share.png`, `scripts/gifts/share-image.mjs`):
  - The wordmark is back on one line, centred under the tag: the logo at 32px, 12px, then CALVARY
    SCRIBBLINGS in Cinzel 600 at 20px, tracked 0.2em, #cfc6b6.
  - An equal 32px above the bow, between the tag and the wordmark, and below the wordmark.
  - The tag fills the rest at 1.424× GIFT-3's, with 'A STORY FOR YOU' at 49.4px.
  - The tag's bounding box (its −4° turn included) and the wordmark are each centred on x 600.
  - The script measures the inked pixels and corrects until every edge is within half a pixel: bow top
    32, tag bottom 534, tag centre 600.0; wordmark ink 567–598 (the logo's box 566–598), centre 600.0.
    Margins 32 / 33 (32 to the logo's box) / 32.
- **`received`** (above): the 'Gifted to you' shelf's server side. Its screen comes with the finish.
  Tested in `tests/gifts/gifts.emulator.test.mjs`: none yet; several, newest first; at most 50; a
  sender who has gone; a story taken down and one deleted; founders only before launch; the sender's caps.

## GIFT-5c: the premium finish (19 Dec 2026)

Built to Claude's v2 mock, which Ikenna approved on 19 Dec with rulings 38 and 40–44, answering GIFT-5a's 22
Premium Bar findings. `GIFTS_LAUNCHED` stays false.

- **One look, one place.** `app/lib/giftLook.js` (with `components/gifts/GiftStyle.js` and the icon family in
  `components/gifts/GiftIcons.js`) is the only source of type, space, colour and motion for every gift
  screen:
  - **Type:** Cormorant Garamond for words; labels in Cinzel 600 at 12px, tracked 0.2em. Sizes 14, 16, 18,
    20, 26 and 36 only. Headings balance and prose wraps pretty. The tag artwork keeps its own sizes.
  - **Space and corners:** space in 8s. Corners 12 (buttons, fields, rows, cards), 20 (the sheet's top),
    16 (the dialog); capsules are round.
  - **Buttons:** the gold button (ruling 42) is 52px in sentence case, pressed at 98.5%, and busy with
    `aria-busy` and a sliding foot bar, never `disabled`. The second-rank button is 44px. Every target is
    44px or more.
  - **Colours:** night, paper, body, soft, quiet #a8a093, gold, light gold, rose for failures, sage for
    opened, stamp.
- **Motion, one grammar.** 120ms press, 240ms swap, 360ms the sheet arriving, 600ms the tag. Arrivals ease
  out (0.22,1,0.36,1); departures ease in (0.4,0,1,1). Under Reduce Motion each is a 120ms fade and nothing
  moves, turns or draws; `tests/gifts/ui.spec.mjs` checks that no running animation carries a transform.
  AuthModal's fade-and-rise has the same guard; nothing else in it changed.
- **The story page's buttons** (`app/lib/storyPills.js`):
  - Capsules 36px tall with a 44px hit area, in #6f5a21 (ruling 41), Cormorant 600 at 15px, sentence case.
  - One 16px icon family (bookmark, gift, open book); no emoji or text glyphs.
  - Every state is in CSS: hover (pointer devices only), pressed, focus, saving, saved (filled) and no
    connection (dashed, `aria-disabled`).
  - On a phone the group takes its own line under the back link, 8px apart.
- **The words** (`giftUi.failureWords`): every failure says what happened and what to do, by code, and no
  server or browser message reaches the screen. `callGifts` turns a request that never reached the server
  into code `offline`, and a reply that isn't the endpoint's JSON into `unavailable`. none_left and
  no_free_gifts turn the free button into the pay button. signed_out opens the site's sign-in inside the
  sheet, so the note survives it.
- **The sheet:**
  - The page dims as the sheet rises (from 600px wide, the dialog fades up 12px). States cross-fade and the
    sheet's height eases between them.
  - The action block keeps its height. Loading shows a skeleton button, never a price before the allowance
    is known. An allowance that can't be read says so, offers Try again, and offers no paying.
  - Escape closes the sheet from anywhere, including while it sends (the GIFT-5a defect).
  - Ready is centred. Share the link (ruling 40) shares the link alone and appears only where
    `navigator.share` exists. Copy announces itself, and a failed copy selects the link.
- **/gift:**
  - The brand is centred at the top, as a 44px link. Loading is the tag's outline, pulsing.
  - The tag drops in and its bow draws.
  - Accepted: the tag lifts away as a tick draws, then one centred column. "yours." never stands alone.
  - Spent gifts carry a stamp (ruling 43): OPENED, WITHDRAWN or ALREADY YOURS, in #7a1f2b on the tag at 38%.
  - A bad link (404 only) and a gift that couldn't load (offline, 5xx, 429) are different screens.
  - An accept that fails for any reason but the four known codes keeps the tag and says so.
- **/gifts:**
  - Every part loads, fails and retries on its own. "You haven't sent a gift yet." appears only when the
    list truly answered empty.
  - Members see a gift glyph per free gift.
  - Rows carry the story's 40×60 cover and a status dot. `list` now answers each gift's `author` and
    `cover` for this.
  - With no recent reads, a card says where gifts start.
  - After paying, the wait stops at 2 minutes with Check again, and a withdrawn gift ends it.
- **The /gifts ground, a ruled divergence.** /gifts stays on the account pages' ground (#0d0d0d) with its
  tab bar, as /account and /settings do. The sheet and /gift keep the night ground (#0c0918).
- **My Library, Gifted to you** (ruling 31):
  - Shown in STORIES above the saved shelf, from `received`, only when the reader has a gift.
  - Each gift is a volume in the shelf's own grammar with a gift seal, who it's from in light gold, and
    the note held to two lines so the READs sit level.
  - A story no longer live stays in place, dimmed, saying so, with no READ.
  - Gifts live on the account, not the device, so they never count against the offline cap.
  - The saved shelf has its own head, SAVED FOR OFFLINE.
- **The Winter terms** (ruling 38): an approved edition's terms render at once, without waiting for
  sign-in, so they're in the static HTML. The founder preview applies only while an edition is unapproved.

## GIFT-6: launched to everyone (25 Dec 2026)

- **Ikenna's word:** he walked GIFT-5c and GIFT-5d on the live site and approved them on 25 Dec 2026.
- **The switch:** `GIFTS_LAUNCHED = true` (`app/lib/giftsLaunch.js`), in commit `9a50e38d`, pushed
  after 00:00 London on 26 Dec (the release window). Nothing else changed: the prices (£1, $1.49, ₦300),
  the free allowance (Gold two, Platinum five a month) and every rule are as they were.
- **What it opens:** every action on `POST /api/gifts` for every signed-in reader (free and paid gifts,
  the lists, `received`); Gift this story on the story page; /gifts and its /account link; Gifted to you
  in My Library; and /membership's two perk lines and Give a story with its price.
- **The founders-only path stays proved,** against an explicit `launched: false`, as WIN-1 did for the
  edition: `canUseGifts(uid, false)`, `visibleAccountLinks(uid, false)` (its new test parameter),
  `giftPerkLine(tier, false)` and `giveLine(currency, false)`, and the GIFT-4 emulator test (a
  non-founder refused before the limiter and any provider, on both rails), which now also shows a
  reader reaching the provider through the Function's deployed defaults.
- **The review branch** `review/gift-finish` (images and indexes only, never merged) is **kept** for
  now, on Ikenna's word (25 Dec 2026): its pictures are the reference for the app's story-page buttons
  round, and it goes once that round is done.

## The app (Story Island)

Free gifts only: `allowance`, `create` with `free: true`, `list`, `link`, with the idToken. On iPhone with
no free gift left: "You can send gifts from your account." then the existing reader link to `/account`,
word for word. Android shows no link. Story Island doesn't read stories through `/api/story` (in the 30
days to 18 Dec, `story_clients` counted 1,738 web reads and none from the app), so until it does, an
accepted gift opens on the web and not in the app.

## Still to rule

- Whether gift_opened should have a push switch of its own (it needs a rules change).

## Deployed (GIFT-1, 19 Dec 2026)

`GIFT_LINK_KEY` set as a secret on Production and Preview (generated where it was set, never printed);
the live rules backed up, checked (the only drift was this round's four nodes) and deployed; the
Functions live from 00:39 London (`3d93abd7`). The STORY-SERVING-CONTRACT §7.4 signed-out probe is in
the commit that added this section. Its grep for "The rest of this story is in the archive" finds
nothing on any page now: that line is gone, and the archive lock is drawn in the browser
(`app/components/StoryGate.js`). The static page's own tell is its preview marker.
