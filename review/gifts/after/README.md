# Gift screens — after the finish (GIFT-5c)

Every gift screen as `0c02cc1b` (GIFT-5c, the premium finish built to the v2 mock) draws it, captured 19 Dec 2026 the way GIFT-5a captured the before pictures (`../README.md`): the Firebase emulators, `/api/gifts` mocked, invented stories and words only. Nothing ran against production. **This time the house fonts load** (GETs to fonts.googleapis.com and fonts.gstatic.com only; everything else off localhost refused), so Cormorant Garamond and Cinzel are the real faces here. The before pictures were in a stand-in serif.

- Full-page PNGs at **390 × 844, scale 2** (`-390.png`) and **1280 × 800, scale 1** (`-1280.png`), after `document.fonts.ready`, the Next dev indicator hidden.
- The sheet is `position: fixed`, so in a full-page capture it sits over one viewport of the story page.
- New since GIFT-5a are marked **new**.

## States

| state | what it shows | 390 × 844 @2 | 1280 × 800 @1 |
|---|---|---|---|
| story-pills | Story page: the pill group with Gift this story | [story-pills-390.png](story-pills-390.png) | [story-pills-1280.png](story-pills-1280.png) |
| story-pills-offline **new** | Story page: Save for offline with no connection | [story-pills-offline-390.png](story-pills-offline-390.png) | [story-pills-offline-1280.png](story-pills-offline-1280.png) |
| story-pills-saved **new** | Story page: saved (On your shelf) | [story-pills-saved-390.png](story-pills-saved-390.png) | [story-pills-saved-1280.png](story-pills-saved-1280.png) |
| sheet-loading | Sheet: loading (the allowance not yet answered) | [sheet-loading-390.png](sheet-loading-390.png) | [sheet-loading-1280.png](sheet-loading-1280.png) |
| sheet-free-left | Sheet: a member with free gifts left | [sheet-free-left-390.png](sheet-free-left-390.png) | [sheet-free-left-1280.png](sheet-free-left-1280.png) |
| sheet-allowance-failed **new** | Sheet: the allowance couldn’t be read (Try again, no paying) | [sheet-allowance-failed-390.png](sheet-allowance-failed-390.png) | [sheet-allowance-failed-1280.png](sheet-allowance-failed-1280.png) |
| sheet-none-left | Sheet: a member with no free gifts left (pay, and the renewal line) | [sheet-none-left-390.png](sheet-none-left-390.png) | [sheet-none-left-1280.png](sheet-none-left-1280.png) |
| sheet-note-140 | Sheet: a 140-character note and its counter | [sheet-note-140-390.png](sheet-note-140-390.png) | [sheet-note-140-1280.png](sheet-note-140-1280.png) |
| sheet-sending | Sheet: sending | [sheet-sending-390.png](sheet-sending-390.png) | [sheet-sending-1280.png](sheet-sending-1280.png) |
| sheet-error-free-note | Sheet: error sending a free gift — note (400) | [sheet-error-free-note-390.png](sheet-error-free-note-390.png) | [sheet-error-free-note-1280.png](sheet-error-free-note-1280.png) |
| sheet-error-free-not_giftable | Sheet: error sending a free gift — not_giftable (409) | [sheet-error-free-not_giftable-390.png](sheet-error-free-not_giftable-390.png) | [sheet-error-free-not_giftable-1280.png](sheet-error-free-not_giftable-1280.png) |
| sheet-error-free-none_left | Sheet: error sending a free gift — none_left (409) | [sheet-error-free-none_left-390.png](sheet-error-free-none_left-390.png) | [sheet-error-free-none_left-1280.png](sheet-error-free-none_left-1280.png) |
| sheet-error-free-no_free_gifts | Sheet: error sending a free gift — no_free_gifts (403) | [sheet-error-free-no_free_gifts-390.png](sheet-error-free-no_free_gifts-390.png) | [sheet-error-free-no_free_gifts-1280.png](sheet-error-free-no_free_gifts-1280.png) |
| sheet-error-free-not_yet | Sheet: error sending a free gift — not_yet (403) | [sheet-error-free-not_yet-390.png](sheet-error-free-not_yet-390.png) | [sheet-error-free-not_yet-1280.png](sheet-error-free-not_yet-1280.png) |
| sheet-error-free-signed_out | Sheet: error sending a free gift — signed_out (401) | [sheet-error-free-signed_out-390.png](sheet-error-free-signed_out-390.png) | [sheet-error-free-signed_out-1280.png](sheet-error-free-signed_out-1280.png) |
| sheet-error-free-rate_limited | Sheet: error sending a free gift — rate_limited (429) | [sheet-error-free-rate_limited-390.png](sheet-error-free-rate_limited-390.png) | [sheet-error-free-rate_limited-1280.png](sheet-error-free-rate_limited-1280.png) |
| sheet-error-free-limiter_unavailable | Sheet: error sending a free gift — limiter_unavailable (503) | [sheet-error-free-limiter_unavailable-390.png](sheet-error-free-limiter_unavailable-390.png) | [sheet-error-free-limiter_unavailable-1280.png](sheet-error-free-limiter_unavailable-1280.png) |
| sheet-error-free-unavailable | Sheet: error sending a free gift — unavailable (502) | [sheet-error-free-unavailable-390.png](sheet-error-free-unavailable-390.png) | [sheet-error-free-unavailable-1280.png](sheet-error-free-unavailable-1280.png) |
| sheet-error-free-network | Sheet: error sending a free gift — network (network failure) | [sheet-error-free-network-390.png](sheet-error-free-network-390.png) | [sheet-error-free-network-1280.png](sheet-error-free-network-1280.png) |
| sheet-error-pay-not_configured | Sheet: error opening checkout — not_configured (409) | [sheet-error-pay-not_configured-390.png](sheet-error-pay-not_configured-390.png) | [sheet-error-pay-not_configured-1280.png](sheet-error-pay-not_configured-1280.png) |
| sheet-error-pay-currency | Sheet: error opening checkout — currency (400) | [sheet-error-pay-currency-390.png](sheet-error-pay-currency-390.png) | [sheet-error-pay-currency-1280.png](sheet-error-pay-currency-1280.png) |
| sheet-error-pay-no_email | Sheet: error opening checkout — no_email (400) | [sheet-error-pay-no_email-390.png](sheet-error-pay-no_email-390.png) | [sheet-error-pay-no_email-1280.png](sheet-error-pay-no_email-1280.png) |
| sheet-error-pay-provider | Sheet: error opening checkout — provider (502) | [sheet-error-pay-provider-390.png](sheet-error-pay-provider-390.png) | [sheet-error-pay-provider-1280.png](sheet-error-pay-provider-1280.png) |
| sheet-ready | Sheet: ready, after a free gift | [sheet-ready-390.png](sheet-ready-390.png) | [sheet-ready-1280.png](sheet-ready-1280.png) |
| sheet-ready-copied | Sheet: ready, after Copy | [sheet-ready-copied-390.png](sheet-ready-copied-390.png) | [sheet-ready-copied-1280.png](sheet-ready-copied-1280.png) |
| sheet-ready-copy-failed **new** | Sheet: ready, a Copy that failed (the link selected) | [sheet-ready-copy-failed-390.png](sheet-ready-copy-failed-390.png) | [sheet-ready-copy-failed-1280.png](sheet-ready-copy-failed-1280.png) |
| sheet-nonmember-gbp | Sheet: a non-member, prices in pounds | [sheet-nonmember-gbp-390.png](sheet-nonmember-gbp-390.png) | [sheet-nonmember-gbp-1280.png](sheet-nonmember-gbp-1280.png) |
| sheet-nonmember-ngn | Sheet: a non-member, prices in naira | [sheet-nonmember-ngn-390.png](sheet-nonmember-ngn-390.png) | [sheet-nonmember-ngn-1280.png](sheet-nonmember-ngn-1280.png) |
| gifts-signed-out | /gifts: signed out (the site’s sign-in) | [gifts-signed-out-390.png](gifts-signed-out-390.png) | [gifts-signed-out-1280.png](gifts-signed-out-1280.png) |
| gifts-loading | /gifts: loading (signed in, the gifts not yet answered) | [gifts-loading-390.png](gifts-loading-390.png) | [gifts-loading-1280.png](gifts-loading-1280.png) |
| gifts-full | /gifts: full — the month’s line, Send a gift, Sent with one waiting, one opened, one withdrawn | [gifts-full-390.png](gifts-full-390.png) | [gifts-full-1280.png](gifts-full-1280.png) |
| gifts-empty | /gifts: a reader with no recent reads and nothing sent | [gifts-empty-390.png](gifts-empty-390.png) | [gifts-empty-1280.png](gifts-empty-1280.png) |
| gifts-sent-wrapping | /gifts?sent=: Wrapping your gift… | [gifts-sent-wrapping-390.png](gifts-sent-wrapping-390.png) | [gifts-sent-wrapping-1280.png](gifts-sent-wrapping-1280.png) |
| gifts-sent-slow | /gifts?sent=: wrapping, after 30 seconds | [gifts-sent-slow-390.png](gifts-sent-slow-390.png) | [gifts-sent-slow-1280.png](gifts-sent-slow-1280.png) |
| gifts-sent-ready | /gifts?sent=: ready, after paying | [gifts-sent-ready-390.png](gifts-sent-ready-390.png) | [gifts-sent-ready-1280.png](gifts-sent-ready-1280.png) |
| gifts-list-failed **new** | /gifts: the sent list couldn’t load (Try again; never “nothing sent”) | [gifts-list-failed-390.png](gifts-list-failed-390.png) | [gifts-list-failed-1280.png](gifts-list-failed-1280.png) |
| gifts-sent-stopped **new** | /gifts?sent=: the wait stopped at 2 minutes, with Check again | [gifts-sent-stopped-390.png](gifts-sent-stopped-390.png) | [gifts-sent-stopped-1280.png](gifts-sent-stopped-1280.png) |
| gifts-sent-withdrawn **new** | /gifts?sent=: a withdrawn gift ends the wait | [gifts-sent-withdrawn-390.png](gifts-sent-withdrawn-390.png) | [gifts-sent-withdrawn-1280.png](gifts-sent-withdrawn-1280.png) |
| gift-loading | /gift: loading | [gift-loading-390.png](gift-loading-390.png) | [gift-loading-1280.png](gift-loading-1280.png) |
| gift-tag-note-opening | /gift: the tag, with a note and the opening line | [gift-tag-note-opening-390.png](gift-tag-note-opening-390.png) | [gift-tag-note-opening-1280.png](gift-tag-note-opening-1280.png) |
| gift-signin-after-accept | /gift: signed out, after Accept (the sign-in) | [gift-signin-after-accept-390.png](gift-signin-after-accept-390.png) | [gift-signin-after-accept-1280.png](gift-signin-after-accept-1280.png) |
| gift-tag-plain | /gift: the tag with neither a note nor an opening line | [gift-tag-plain-390.png](gift-tag-plain-390.png) | [gift-tag-plain-1280.png](gift-tag-plain-1280.png) |
| gift-opened-else | /gift: opened by someone else | [gift-opened-else-390.png](gift-opened-else-390.png) | [gift-opened-else-1280.png](gift-opened-else-1280.png) |
| gift-withdrawn | /gift: withdrawn | [gift-withdrawn-390.png](gift-withdrawn-390.png) | [gift-withdrawn-1280.png](gift-withdrawn-1280.png) |
| gift-load-failed **new** | /gift: couldn’t load (offline, 5xx, 429), with Try again | [gift-load-failed-390.png](gift-load-failed-390.png) | [gift-load-failed-1280.png](gift-load-failed-1280.png) |
| gift-bad-link | /gift: a bad link | [gift-bad-link-390.png](gift-bad-link-390.png) | [gift-bad-link-1280.png](gift-bad-link-1280.png) |
| gift-yours | /gift: your own gift | [gift-yours-390.png](gift-yours-390.png) | [gift-yours-1280.png](gift-yours-1280.png) |
| gift-accepting | /gift: accepting | [gift-accepting-390.png](gift-accepting-390.png) | [gift-accepting-1280.png](gift-accepting-1280.png) |
| gift-accept-failed **new** | /gift: an accept that failed (the tag stays) | [gift-accept-failed-390.png](gift-accept-failed-390.png) | [gift-accept-failed-1280.png](gift-accept-failed-1280.png) |
| gift-accepted | /gift: accepted | [gift-accepted-390.png](gift-accepted-390.png) | [gift-accepted-1280.png](gift-accepted-1280.png) |
| gift-already-yours | /gift: already yours, by an earlier gift | [gift-already-yours-390.png](gift-already-yours-390.png) | [gift-already-yours-1280.png](gift-already-yours-1280.png) |
| library-gifted **new** | My Library: Gifted to you — several, one no longer available | [library-gifted-390.png](library-gifted-390.png) | [library-gifted-1280.png](library-gifted-1280.png) |
| library-gifted-none **new** | My Library: no gifts (no Gifted to you head) | [library-gifted-none-390.png](library-gifted-none-390.png) | [library-gifted-none-1280.png](library-gifted-none-1280.png) |
| bell-gift-opened | The bell: the gift_opened row | [bell-gift-opened-390.png](bell-gift-opened-390.png) | [bell-gift-opened-1280.png](bell-gift-opened-1280.png) |

## Filmstrips at 390 × 844 @2

With every `/api/gifts` answer held for 600 ms; each frame its own run. Layout shift and movers from the 2000 ms run.

### sheet: tapping Gift this story — CLS 0

| target | actual | file |
|---|---|---|
| 0 ms | 77 ms | [film-sheet-0000ms-390.png](film-sheet-0000ms-390.png) |
| 100 ms | 103 ms | [film-sheet-0100ms-390.png](film-sheet-0100ms-390.png) |
| 250 ms | 251 ms | [film-sheet-0250ms-390.png](film-sheet-0250ms-390.png) |
| 500 ms | 501 ms | [film-sheet-0500ms-390.png](film-sheet-0500ms-390.png) |
| 1000 ms | 1001 ms | [film-sheet-1000ms-390.png](film-sheet-1000ms-390.png) |
| 2000 ms | 2002 ms | [film-sheet-2000ms-390.png](film-sheet-2000ms-390.png) |

### gifts: opening /gifts — CLS 0.0322

| target | actual | file |
|---|---|---|
| 0 ms | 50 ms | [film-gifts-0000ms-390.png](film-gifts-0000ms-390.png) |
| 100 ms | 179 ms | [film-gifts-0100ms-390.png](film-gifts-0100ms-390.png) |
| 250 ms | 254 ms | [film-gifts-0250ms-390.png](film-gifts-0250ms-390.png) |
| 500 ms | 505 ms | [film-gifts-0500ms-390.png](film-gifts-0500ms-390.png) |
| 1000 ms | 1003 ms | [film-gifts-1000ms-390.png](film-gifts-1000ms-390.png) |
| 2000 ms | 2002 ms | [film-gifts-2000ms-390.png](film-gifts-2000ms-390.png) |

### gift: opening /gift (signed out) — CLS 0.0215

| target | actual | file |
|---|---|---|
| 0 ms | 52 ms | [film-gift-0000ms-390.png](film-gift-0000ms-390.png) |
| 100 ms | 106 ms | [film-gift-0100ms-390.png](film-gift-0100ms-390.png) |
| 250 ms | 251 ms | [film-gift-0250ms-390.png](film-gift-0250ms-390.png) |
| 500 ms | 501 ms | [film-gift-0500ms-390.png](film-gift-0500ms-390.png) |
| 1000 ms | 1000 ms | [film-gift-1000ms-390.png](film-gift-1000ms-390.png) |
| 2000 ms | 2004 ms | [film-gift-2000ms-390.png](film-gift-2000ms-390.png) |

### accept: tapping Accept your gift — CLS 0.0285

| target | actual | file |
|---|---|---|
| 0 ms | 40 ms | [film-accept-0000ms-390.png](film-accept-0000ms-390.png) |
| 100 ms | 102 ms | [film-accept-0100ms-390.png](film-accept-0100ms-390.png) |
| 250 ms | 251 ms | [film-accept-0250ms-390.png](film-accept-0250ms-390.png) |
| 500 ms | 501 ms | [film-accept-0500ms-390.png](film-accept-0500ms-390.png) |
| 1000 ms | 1001 ms | [film-accept-1000ms-390.png](film-accept-1000ms-390.png) |
| 2000 ms | 2002 ms | [film-accept-2000ms-390.png](film-accept-2000ms-390.png) |

