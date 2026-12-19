# /membership — full copy deck
**Calvary Scribblings · 8 August 2026 · replaces the R11.7 page copy in full**

*(W4, 25 Sep 2026 — **DRAFT for Ikenna.** The free-week lines follow his ruling: every story published this week is free to everyone, Monday to Sunday, London time; on Monday the whole week joins the archive together; the archive opens with membership; the most-recent-5 floor is gone. Changed: the lede, the two 'What stays free' lines about the window and the floor, the Free card's first perk (the floor perk is removed), the Gold card line and the Gold card's first perk.)*

Every string on the page, in order. House style: British English, single quotes, em dashes with spaces, no Oxford comma, titles italicised. Sentence-case headings. No exclamation marks anywhere.

The page makes **one argument**: *the week is free, the archive is what membership opens.* Any line that does not serve that argument has been cut.

---

## 0 · How this deck is read by the test

`tests/membership/deck-parity.test.mjs` reads this file and holds it against the built page. **Editing copy here without editing the page — or the page without editing here — turns it red.** That is the whole point: the deck stops being the source of truth the moment the two can drift apart quietly.

**The convention is the blockquote.** Every `>` line in this deck is a string that ships on `/membership`, and the test asserts each one appears in `out/membership.html`. Prose, headings, bold labels and the italic `*(Amended …)*` rulings are build instructions and history — the test ignores all of them. So:

- **Adding a `>` line adds an assertion.** If it is not literally on the page, the suite fails.
- Whitespace is collapsed on both sides before comparing, because JSX wraps long sentences across source lines and the emitted HTML carries the line break. Markdown emphasis is stripped too, so `The *Calvary Scribblings Series*` matches `The <em>Calvary Scribblings Series</em>`.

**A `>` line that is deliberately not a literal on that page must say so, on the line, with an exemption marker:**

```
{{not-asserted: why}}
```

The reason is required and is read by a human, not the machine — write one. There are **eight** exemptions in this deck today: the three computed shelf lines (§3), the two pass price rows (§4), the held-back answer (§7) and the two `/links` entries (§10). The test counts them, so a marker added to dodge a genuine failure shows up as a jump in that count rather than as silence.

**If the test fails, the page and the deck disagree. Decide which one is right and change the other — never reach for an exemption marker to make it green.**

**A `>` line the page carries only once gifts launch** carries `{{gifts-launch}}` (GIFT-5b, 19 Dec 2026). Like `{{pre-launch}}` it is not an exemption: the test asserts it is **absent** from the page while `GIFTS_LAUNCHED` is false and **on** the page once it is true, so the gift lines can neither appear early nor be missing at the launch. Four lines carry it: the two free-gift perks (§3) and Give a story's heading and line (§4). Their numbers and price are computed (`app/lib/membershipGifts.js`: `FREE_GIFTS` in words, `giftPrice()` in the page's currency), and `tests/membership/gift-copy.test.mjs` holds those lines against the helper in both states. The Give a story line is written here in pounds, the build's currency.

**A `>` line the page carries only until memberships go on sale** carries `{{pre-launch}}` (W25). It is not an exemption: the test asserts it is **on** the page while `MEMBERSHIPS_ON_SALE` is false and **gone** from the page once it is true, so the pre-launch sentence can neither disappear early nor outlive the switch. One line carries it today: the pre-launch box (§6).

---

## 1 · Hero

**Headline**
> Every story is free the week it is published.

**Sub-headline**
> Membership opens everything before that.

**Standfirst** (one paragraph, centred, ~40ch measure)
> The island publishes new stories several times a week, and every story published this week is free to everyone — no account, no card, no membership. On Monday the week’s stories join the archive together, where more than two hundred and thirty stories are waiting. That is what a membership opens.

*(Amended 8 Aug 2026 — ruling 1. The first draft read 'three times a week'. Measured over the eight weeks to 8 Aug the island published 6, 6, 13, 10, 11, 12, 9, 11 stories a week — mean 9.88, never below 6 — across 3 to 7 distinct days. Neither reading of 'three times a week' was true, and it understated the island by about 3×. 'Several' is true at ten a week and still true at four. **The schedule is not the volume, and no number goes next to a promise that does not change.**)*

---

## 2 · What stays free

Sits directly under the hero, **before** the cards. It is the argument, not a footnote — a reader has to believe this before a price means anything.

**Section heading**
> What stays free

**Body**
> Every story published this week, Monday to Sunday, is free to read, in full, to anyone who finds it.
>
> On Monday the week’s stories join the archive together, and a new free week begins.
>
> All poetry is free. Always, and to everyone.
>
> Every Spotlight is free. Always, and to everyone.
>
> The Square is free — every conversation and every competition in it.
>
> Every quiz on every free story is free to take.

**Closing line for the section**
> None of that is a trial, and none of it expires.

---

## 3 · The cards

Three cards. Currency and monthly/yearly toggles above them, unchanged in function.

**Strings that must stay computed, not literal.** The shelf line on each card is generated from `capFor('story', tier)` so the marketing figure and the enforced save limit cannot drift apart. That guarantee is worth more than the wording. Where the lists below give a shelf line, treat it as the *template* for the computed string, not a literal to hardcode.

Also unchanged, because they are already right: `Always. No card, no trial.` (Free price subtitle), the interval subtitles, and `A year for the price of ten months.`

### Free

**Price** — `Free` (the literal word in all three currencies, never ₦0)

**Card line**
> Read the island as it is published.

**List**
> This week’s stories, free to everyone, Monday to Sunday
> All poetry, always
> Every quiz on every free story
> The Square, and every competition in it
> Two stories saved for offline reading *(computed)* {{not-asserted: generated by shelfLine() from capFor('story', tier) — a template, not a literal}}

**CTA** — `You already have this.` is cut; it reads as condescension. The Free card takes **no CTA at all**. If the card layout needs the slot filled for alignment, use `Start reading` pointing at the island, never a disabled button.

### Gold — £2.99 / $3.99 / ₦1,500 a month · £29.99 / $39.99 / ₦15,000 a year

**Card line**
> The archive opens with membership.

**Bridge line** (italic, above the list — replaces 'Everything in Free')
> Everything on the free island, and —

**List**
> The whole archive: more than two hundred and thirty stories, all the way back
> Twenty stories saved for offline reading {{not-asserted: generated by shelfLine() from capFor('story', tier) — a template, not a literal}}
> Two free gifts a month: any story in the archive, to anyone {{gifts-launch}}

*(Amended 19 Dec 2026 — GIFT-5b, rulings 33–36. 'Island Games in full, from November' and 'A Gold mark on your profile, from October' came off: nothing was built for either (§9). The archive's figure is a read-only count of 19 Dec: 237 stories that can lock, published before Monday 14 December, written as 'more than two hundred and thirty', rounded down to the ten. The free-gifts line arrives with the gifts launch; its number is `FREE_GIFTS.gold` in words.)*

*(Amended 8 Aug 2026 — rulings 2 and 3. 'Island Games in full' moved from October to **November**: October already carries the Series and both profile marks, in the month straight after launch, and Gold's real differentiator is the archive, so Games can afford the later date. The internal board is not the page; the page is a contract. 'The Book Reader Collection, to the halfway mark' is **cut** — see the note under Platinum.)*

### Platinum — £4.99 / $6.49 / ₦2,500 a month · £49.99 / $64.99 / ₦25,000 a year

**Card line**
> Nothing held back.

**Bridge line**
> Everything in Gold, and —

**List**
> As many stories saved as your device will hold {{not-asserted: generated by shelfLine() for the unlimited cap — a template, not a literal}}
> The *Calvary Scribblings Series*
> Five free gifts a month: any story in the archive, to anyone {{gifts-launch}}

*(Amended 19 Dec 2026 — GIFT-5b, rulings 33–36. The Series is live, so its line carries no date. 'A Platinum mark on your profile, from October' and 'First word on what we publish next, from November' came off: nothing was built for either (§9). The free-gifts line arrives with the gifts launch; its number is `FREE_GIFTS.platinum` in words.)*

*(Amended 8 Aug 2026 — ruling 3. **Both Book Reader Collection lines are cut**, Gold's 'to the halfway mark' and Platinum's 'whole'.*
*They were the worst lines in the deck and worth recording why. They carried **no date**, so unlike the dated perks they read as claims about what a membership gives you today — and they were false on day one. There is no halfway mechanic anywhere in the codebase (`grep halfway` finds nothing) and the collection has no tier gating at all: `app/lib/readerCollection.js` defines membership by the `readerMode`/`bookReader` flag and says nothing about tiers. Worse, `app/lib/storyAccess.js` **declines to gate these by design** — reader-mode returns `access:'reader'` because the body is an EPUB behind a public URL and the endpoint "does not serve it and does not pretend to gate it". All 10 collection stories are free to everyone today, signed out included.*
*It is boarded as a **DESIGN question, not a copy one**: 'half the Collection' must mean half the TITLES — five of ten, trivially implementable and honest — never half of each book. Stopping a reader at the midpoint of a novel is the harshest gate on the platform and the likeliest source of refund requests. When that split is decided the lines come back, dated, with the five titles named.*
*Platinum still holds without them: the Series, unlimited saves, the mark, first word.)*

**Treatment for the dated lines** *(no line carries a date since 19 Dec 2026; kept for the next one)* — the date is set as a quiet italic clause on the same line, not a badge. 'from October' reads as confidence; 'COMING SOON' reads as a placeholder, and a placeholder on a pricing page reads as a page that is not finished.

---

## 4 · Passes

**Section heading**
> A pass, if a subscription is not what you want

**Body**
> Some readers want the archive for an afternoon, or for one long journey with no signal at the end of it. A pass opens the Gold shelf for a day — or, in naira, for a week — once. There is nothing to cancel and nothing to remember.

**Prices**
> A day — £1 / $1.49 / ₦300 {{not-asserted: deck notation for all three currencies; the page renders one at a time from the selector}}
> A week — ₦500 *(naira only; omit the row entirely in GBP and USD)* {{not-asserted: naira only, so it is absent from the page in two of the three currencies}}

**Line beneath**
> A pass is a one-off. It ends on its own.

### Give a story *(GIFT-5b, ruling 36, 19 Dec 2026)*

After the passes, in the passes section's style. Shown only once gifts launch. The price is `giftPrice()` in the page's currency (£1, $1.49, ₦300); the line below is the pounds version.

**Heading**
> Give a story {{gifts-launch}}

**Body**
> Send a story from the archive to someone for £1. Whoever accepts it first keeps it for good. {{gifts-launch}}

**Overlap to resolve.** The live passes paragraph already contains 'we do not take saved stories back', and the pass card carries 'What you save is yours to keep afterwards'. §5 now states the ruling properly, so: **strip the sentence from the passes paragraph** (the same sentence twice on one page weakens both), and **keep the pass-card perk line** — it belongs there, in the context of a thing that expires.

---

## 5 · What you keep

New section. States the confiscation ruling to the customer, which is a real differentiator and costs nothing to promise because it is already how the code behaves.

**Heading**
> What you keep

**Body**
> Anything you have saved is yours. If a pass runs out, or a membership ends, or you simply stop — the stories already on your device stay there, and stay readable.
>
> We do not take saved stories back.

---

## 6 · Pre-launch and founding

Two boxes, in this order. Both keep the shape of the current copy, which was the strongest writing on the old page.

**Pre-launch box**
> Memberships open on 30 September. Everything on this page is the real price — nothing here changes on the day. We wanted you to be able to read it first. {{pre-launch}}

**Founding box: retired.** *(Ruling 108, 28 Sep 2026: every reader-facing mention of a founding price comes off the page, so this box and its sentence are gone. Billing is unchanged.)*

*(Heading note: neither box needs a heading. The first sentence of each does the work.)*

*(Corrected 8 Aug 2026. The first draft of this note read "both old headings were negatives — 'NOT YET ON SALE' and 'NOT READY TO SUBSCRIBE?'". It named the wrong pair. The two BOX headings being deleted are `NOT YET ON SALE` (pre-launch) and `FOUNDING MEMBERS` (founding) — the latter went unmentioned. `NOT READY TO SUBSCRIBE?` is the **passes section** heading, and it is not deleted at all: §4 replaces it with 'A pass, if a subscription is not what you want'. Three headings change, in two different ways, and the note previously described neither correctly.)*

---

## 7 · Short answers

Three ship. A fourth is drafted below but held back — see the note.

**Can I cancel?**
> Any time, and you keep everything until the period you have paid for runs out. Card and naira memberships both cancel from your settings; naira members can also use the “Manage subscription” link in Paystack’s emails.

**What happens to the archive if I stop?**
> New stories stay free to you, as they are to everyone. The archive closes. Anything you had saved stays saved.

**Why is poetry free?**
> Poetry is always free on the island. It is short, it is better stumbled upon than sought out, and putting it behind anything felt wrong.

**Does this change what writers are paid?**
> *[HELD BACK — do not ship. Ikenna supplies this line.]* {{not-asserted: held back — copy.spec.mjs asserts its question is ABSENT from the page}}

---

## 8 · Footer

**Final line, centred**
> New stories every week, free to everyone. That does not change.

*(Replaces 'Stories stay free for everyone, members or not.', which stops being true on 30 September and would read as a broken promise beside a gate.)*

*(Amended 8 Aug 2026 — ruling 1, same reason as the standfirst. This is a standing promise and it has to survive a quiet month. 'Three new stories a week' put a number beside 'that does not change' and would have been a broken commitment the first week the island published two.)*

---

## 9 · The dated promises, and what each one commits you to

**Four** perks have no implementation behind them today. They stay on the page with a month attached. A month on a pricing page is a commitment a paying member can hold you to.

*(Amended 8 Aug 2026 — ruling 2. This section said 'three' and enumerated the Series, the profile marks and first word. **Island Games was missing**, while §3 shipped it on the Gold card as a dated line — so the page carried a dated promise this section did not account for. That is exactly the gap this section exists to close, and it is now the fourth entry below.)*

**The *Calvary Scribblings Series* — October. BUILT.** *(Amended 16 Aug 2026 — this entry said "ordered **episodes**" and was the only place in the repo, code or prose, that used that word. The build standardised on **instalment**, British single-L, everywhere the vocabulary touches: `app/lib/series/schema.js`, the row labels in `app/lib/series/format.js`, the refusal copy in `app/lib/series/access.js`, the endpoint's log lines. A deck that is asserted against the live page by `tests/membership/deck-parity.test.mjs` cannot name the thing differently from the schema that stores it, so the word was corrected in the same round that shipped the schema rather than left to be found later.)*

What it needed and now has: a parent record with its own poster (`series/{seriesId}`), ordered **instalments** (`series_instalments/{id}`, each with an `ordinal`, its own `releaseAtMs` and its own complete EPUB), a browsing surface (`/series`, public, in the sitemap), and a gate that actually gates (`functions/api/series/stream.js` — signed URLs over a `read: false` prefix, subscription-tier entitlement, release checked before tier). Instalments that exist are the remaining half, and that is editorial rather than structural.

**The profile marks — October.** A decision blocks the date, not a build. Gold and Platinum already mean quiz-score tiers, and the profile already renders those earned badges. Nothing can be built until the paid mark is given a different name, shape or place.

**First word on what we publish next — November.** No channel exists: newsletter subscribers are keyed by email, membership by uid, no join between them, and the send path takes no segment. Needs a data join, a Worker change, and a standing editorial commitment.

**Island Games in full — November.** *(Added 8 Aug 2026, ruling 2.)* `grep -rn "Island Games"` across the whole repo returns only this deck: no route, no component, no flag, no record. It is the only one of the four with **nothing at all** behind it — the other three have at least a surface or a schema to extend. It sits on the Gold card, and Gold's real differentiator is the archive, which ships on day one; Games is the perk Gold can most afford to wait for. November rather than October because October already carries the Series and both profile marks in the month straight after launch.

**Came off unbuilt, 19 Dec 2026 (GIFT-5b, rulings 33–36).** Island Games in full, the Gold mark, the Platinum mark and first word on what we publish next were removed from the page on 19 December 2026. None of the four was ever built. The Series was built and is live, so its line now carries no date. No dated promise is left on the page.

**Standing rule:** if a date is going to slip, the page is edited *before* 30 September, not after. Review mid-September, before the live prices are created.

---

## 10 · /links wiring

The membership entry joins the existing link list at `/links`, behind a flag mirroring `BOOKSTORE_LAUNCHED`.

**Flag** — `MEMBERSHIP_LAUNCHED`, false until 30 September, flipped in the same change as the live prices.

**Pre-launch entry**
> **Membership** — opens 30 September. Read the tiers → {{not-asserted: ships on /links, not /membership}}

**Post-launch entry**
> **Membership** — open the archive → {{not-asserted: ships on /links, not /membership}}

Both point at `/membership`. Order in the list: below the Book Store entry, above the socials.
