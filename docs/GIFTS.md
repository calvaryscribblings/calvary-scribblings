# Gifts — the contract

A reader gifts one story to one other reader, as The Atlantic's gift links work. GIFT-0 (19 Dec 2026)
was the recon; **GIFT-1** built the server (records, link, free gifts, accepting, the grant), with nothing
visible to readers. GIFT-2 builds paying; GIFT-3 the screens. Code: `app/lib/gifts.js` (pure),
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
- **Until a launch switch** (`GIFTS_LAUNCHED` in `app/lib/gifts.js`) that a later round flips on
  Ikenna's word, every action except `view` answers founders only.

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
| `gifts/{giftId}` | `{ slug, from, note?, kind: 'free'\|'paid', state: 'pending'\|'ready'\|'opened'\|'cancelled', month?, createdAt, readyAt?, openedAt?, openedBy?, cancelledAt?, cancelReason? }` |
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
| `create` | `{ slug, note?, free: true }` | `{ giftId, link, state: 'ready', allowance }`; 400 `paid_not_yet` without `free: true` (GIFT-2), `note`, `bad_request`; 409 `not_giftable`, `none_left`; 403 `no_free_gifts` |
| `list` | | `{ gifts: [{ giftId, slug, title, kind, state, note, createdAt, openedAt, link? }] }`, newest first, 30 at most; `link` only while `ready` |
| `link` | `{ giftId }` | `{ giftId, link }` for its sender; 404 otherwise; 409 `opened` |
| `view` | `{ token }` | anyone: `{ state, slug, title, author, from, note, opening }`; `from` is the sender's display name read server-side, null when they have gone (the tag then reads from "a Calvary reader"); `opening` is the first sentence of the story's public preview. Signed in, also `yours` and `openedByYou`. `{ state: 'cancelled' }` or `{ state: 'unavailable' }` (the story no longer live); 404 for a bad token |
| `accept` | `{ token }` | `{ slug, href }` (`already: true` on a repeat by the same reader); 409 `own_gift`, `opened`; 410 `cancelled`; 404 |

Founders only until `GIFTS_LAUNCHED`: 403 `not_yet`. Logs carry outcome codes and counts only.

**Rate limits** (`consume`, which fails closed): the sender's actions 20 a minute and 200 a day per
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

## Payments (GIFT-2)

- Stripe `gift-checkout` cloned from `membership/pass-checkout.js` (`mode=payment`, inline price from
  `passAmount('day', currency)`, metadata `{ uid, kind: 'gift', giftId }` on the session and the
  PaymentIntent); Paystack `paystack-gift-checkout`, reference `gf.<giftId>.<nonce>`.
- The bookstore Stripe webhook skips only `kind === 'pass'` (`bookstore/stripe-webhook.js:241`): it must
  skip `'gift'` too. Paystack must route `gf.` before the membership and book split.
- `pending → ready` by compare-and-swap, only when the amount and currency match (Paystack through
  `/transaction/verify`, as books do). A redelivery finds `ready` and writes nothing.
- A full refund or a dispute cancels an unopened gift (`gifts` and `gifts_sent` both); an opened gift
  stays opened and the event goes to review. A partial refund keeps the gift.
- A `GIFTS_ON_SALE` interlock, off until Ikenna says.

## The app (Story Island)

Free gifts only: `allowance`, `create` with `free: true`, `list`, `link`, with the idToken. On iPhone with
no free gift left: "You can send gifts from your account." then the existing reader link to `/account`,
word for word. Android shows no link. Story Island doesn't read stories through `/api/story` (in the 30
days to 18 Dec, `story_clients` counted 1,738 web reads and none from the app), so until it does, an
accepted gift opens on the web and not in the app.

## Still to rule

- Whether a reader who already holds a story by a gift may accept a second gift of it (today: yes; the
  second gift is used up).
- How `gift_opened` pushes, and its words in the bell (GIFT-3).
- `/gifts` and its links from `/account` and Settings.

## Deployed (GIFT-1, 19 Dec 2026)

`GIFT_LINK_KEY` set as a secret on Production and Preview (generated where it was set, never printed);
the live rules backed up, checked (the only drift was this round's four nodes) and deployed; the
Functions live from 00:39 London (`3d93abd7`). The STORY-SERVING-CONTRACT §7.4 signed-out probe is in
the commit that added this section. Its grep for "The rest of this story is in the archive" finds
nothing on any page now: that line is gone, and the archive lock is drawn in the browser
(`app/components/StoryGate.js`). The static page's own tell is its preview marker.
