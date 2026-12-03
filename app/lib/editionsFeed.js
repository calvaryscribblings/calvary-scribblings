// QUIZ-2.2 — /editions.json, the contract the app was given in QUIZ-A4 and has built against.
// Pure: scripts/stamp-editions.mjs writes it at build (as build.json is written), and the tests read
// it directly. docs/QUIZZES.md §7a is its documentation.
//
//   GET https://calvaryscribblings.co.uk/editions.json
//   {"editions":[{"id","name","season","opensAt","closesAt","showFrom","showUntil","termsUrl"}]}
//
//   id         the board id, the website's edition id rule (EDITION_ID): "winter-2026"
//   name       the config's edition name: "Winter 2026"
//   season     "Winter"
//   opensAt    ms, the opening (00:00 London)
//   closesAt   ms, EXCLUSIVE: the first instant after the last day
//   showFrom   ms, when the website starts showing it: opensAt − 7 days
//   showUntil  ms, EXCLUSIVE, when it stops: closesAt + 14 days (editionInView, exactly)
//   termsUrl   the edition's terms page, on https://calvaryscribblings.co.uk/
//
// ONLY EDITIONS THAT ARE ON are listed: quiz editions that are dated AND approved (editionLive). With
// Winter dated and its terms unapproved the file is {"editions":[]}. The app takes an entry only
// whole (all four times numbers, closesAt after opensAt, the id rule, a terms URL on the site), so an
// entry that would fail that is not shipped half-right: the build fails instead.
import { PROGRAM_EDITIONS, editionLive, SHOW_LEAD_IN_DAYS, SHOW_TAIL_DAYS } from './leaderboards.js';
import { editionWindow, EDITION_ID } from './quizEditions.js';

export const EDITIONS_FEED_ORIGIN = 'https://calvaryscribblings.co.uk';
const DAY_MS = 86400000;

function entryFor(b) {
  const w = editionWindow(b);
  const e = {
    id: w.id,
    name: b.edition,
    season: b.season,
    opensAt: w.opensAt,
    closesAt: w.closesAt,
    showFrom: w.opensAt - SHOW_LEAD_IN_DAYS * DAY_MS,
    showUntil: w.closesAt + SHOW_TAIL_DAYS * DAY_MS,
    termsUrl: `${EDITIONS_FEED_ORIGIN}${b.termsHref || ''}`,
  };
  // The app's own acceptance rule, applied before anything ships.
  if (typeof e.id !== 'string' || !EDITION_ID.test(e.id)) throw new Error(`editions.json: ${String(e.id)} fails the edition id rule`);
  for (const k of ['opensAt', 'closesAt', 'showFrom', 'showUntil']) {
    if (!Number.isFinite(e[k])) throw new Error(`editions.json: ${e.id} has no ${k}`);
  }
  if (!(e.closesAt > e.opensAt)) throw new Error(`editions.json: ${e.id} closes before it opens`);
  if (typeof e.name !== 'string' || !e.name || typeof e.season !== 'string' || !e.season) throw new Error(`editions.json: ${e.id} has no name or season`);
  if (!/^\/[^/]/.test(b.termsHref || '') || !e.termsUrl.startsWith(`${EDITIONS_FEED_ORIGIN}/`)) throw new Error(`editions.json: ${e.id} has no termsUrl on ${EDITIONS_FEED_ORIGIN}/`);
  return e;
}

/** The feed: every quiz edition that is on, oldest first. */
export function editionsFeed(editions = PROGRAM_EDITIONS) {
  return { editions: (editions || []).filter((b) => b && b.kind === 'quiz-edition' && editionLive(b)).map(entryFor) };
}
