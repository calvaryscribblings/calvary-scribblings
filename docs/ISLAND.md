# The island

The front door of Calvary Scribblings: one modelled island under four skies, where every place is a shelf of the site.
Ikenna's rulings 111 to 122, 131 and 132. Live at `/` from Friday 22 January 2027; until then at `/island`, unlinked and noindexed.

## What is where

| File | What it does |
|---|---|
| `app/lib/island/places.mjs` | The twenty places: id, name, card, link, shelf. `placeOf(story)`, `newestByPlace`, `opensByPlace`. |
| `app/lib/island/stars.mjs` | The stars: one for each edition's winner, and Fifty to One's. They name editions, never readers. |
| `app/lib/island/lamps.mjs` | `light(id)`: called where a reader reads something. Kept in their browser only. |
| `app/components/island/markup.mjs` | Writes the whole page as HTML: every sign is a link, with one h1, the words about the site and the data. |
| `app/components/island/css.mjs` | Its styles. They travel inside that HTML, so they leave with it. |
| `app/components/island/IslandGateway.js` | Puts the HTML in React, starts the island, stops it on the way out. |
| `public/island/app/island.js` | Draws and runs everything. Loads `more.js` (lamps, lanterns, stars, fireworks, postcards) and `sound.js` once the island is on the screen. |
| `public/island/v1/` | The pictures. Frozen for a year: a changed picture goes in a new folder. |

## How it starts

The HTML carries a small script that runs at once: it turns the plain list of links into the island, takes a reader who chose
"Always open at Home" there, and starts typing the opening line. `island.js` is loaded beside it and starts the island without
waiting for React. When a reader comes by a link inside the site, `IslandGateway` starts it instead. `CalvaryIsland.start(element)`
is safe to call twice, and `stop()` lets go of every listener, frame, picture and sound.

Without scripts, without the pictures, or if `island.js` hasn't started in fifteen seconds, the page is a still picture over a plain
list of the same links. Without WebGL it is the same island, still.

On `#island`: `data-on` (running), `data-shown` (when the first picture was up, in ms), `data-ready` (signs in place).
`CalvaryIsland.at(element).state()` says what it is doing. Tests use these; nothing else should.

## What it keeps in the browser

| Key | What |
|---|---|
| `island_lit` | Places the reader has read from: `horror\|poetry`. Written by `light()`. |
| `island_told` | Lamps already shown to them, so that a new one lights in front of them. |
| `island_home` | `1` if they chose "Always open at Home" on Home's card. The menu's The Island link still opens the island, where one button (`#again`) undoes the choice. Not `cs_gateway_choice`: everyone who ever used the old Library door has that one. |
| `island_seen`, `island_last`, `island_bare`, `island_sound` | Been here before; when (a second visit within twenty hours has a short way in); signs hidden; sound on. |
| `island_at`, `island_wx` (session) | The place they went into, to come back out of; the weather they left. |

Going into Home or the Book Store it sets `cs_arriving`, as the doors did, and their ArrivalVeil opens it.

## Words and days

Every line with a date in it has an `until` and says something else afterwards (`places.mjs`, `stars.mjs`). The calendar follows the
reader's own date: New Year's fireworks from 18:00 on 31 December to the end of 1 January, green and white on 1 October, Christmas
from 1 December to 1 January. An edition's dress is on between its `from` and `to` in SCENE.editions. **Only Winter 2026 and Christmas
have been drawn: each new edition needs its own pictures.** When an edition's final board is certified its star lights by itself.

The lanterns are the stories opened since yesterday, from `stories/{slug}/hitsByDay` through `/api/island`: a number for each place,
never a reader, a title or a total. At most four float over one place; the card gives the real number.

## Changing the pictures

They come from a Blender model that is not in this repository. SCENE, at the top of `island.js`, holds their numbers (where each
place stands, the camera, the tiles). New pictures and a new SCENE are always made together, into `v2`, and `base` in the page moves
with them. Never edit SCENE by hand. The harbour's houses carry their titles in the picture, so a new book appears there only with a
new harbour; until then "To let" stands for it, and a book that has left the shop opens the shop's front page instead.

A place's `id` is for good. Names, lines and links can change freely.

## The switch at `/`, Friday 22 January 2027

`/` and `Gateway.js` are untouched until then. What the switch has to change:

| What | Where |
|---|---|
| The page | `app/page.js` renders the island as `app/island/page.js` does, and keeps its own metadata and JSON-LD. |
| `/island` | Goes, or redirects to `/`. The rule must be the exact address, never `/island/*`: the pictures and scripts live there. `scripts/generate-redirects.mjs` writes the file. |
| The doors | `Gateway.js`, the exit half of `gatewayTransition.js`, and the wall: `scripts/generate-gateway-wall.mjs` (in `npm run build`), its `_headers` rule, and `wall` and `whispers` in `gateway-build.js`. `ArrivalVeil.js` stays: the island uses it. |
| Immersive routes | `/^\/island$/` leaves `app/lib/immersiveRoutes.js` and `tests/ci/verify-banner.test.mjs`. |
| Tests of the doors | `tests/gateway/*` and its step and paths in `reader-tests.yml`; `tests/build/doors-open.test.mjs`, `launch-literals.test.mjs` and `render-doors.mjs`; `tests/ci/w39-followups.test.mjs`; the wall's lines in `liveness.test.mjs` and `no-u-prerender.test.mjs`. |
| Tests that open the front page | `tests/island/*` moves to `/`; `/island` in `test:words:export`; `tests/bookstore/payload.spec.mjs` weighs `out/index.html`; `scripts/verify-shelf.mjs` reads the front page's words. |
| The service worker | Nothing: it never touches `/`, and the island's files are not shelf files. Its comments say "the gateway". |
| Links | Nothing: the menu's The Island already goes to `/`. |
| Docs | This file, `LAUNCH-RUNBOOK.md`, `APP-DEEP-LINKS.md`. |
