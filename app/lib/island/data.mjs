// ISLAND-1 — what the island's page is built from, as plain functions: app/island/page.js hands them what the
// build read, and tests/island/data.test.mjs hands them invented stories.
import { PLACES, newestByPlace } from './places.mjs';
import { STARS } from './stars.mjs';
import { isFreeByPolicy, freeUntilFor } from '../storyAccess.js';

/** The London day of an instant, as 2027-01-22. */
export const londonDay = (ms) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
};

/** A story as the card shows it, and nothing else of its record. */
function onCard(s, now) {
  const until = freeUntilFor(s);
  return {
    title: s.title, by: s.author || '', slug: s.slug, on: londonDay(s.publishedAtMs),
    cover: s.coverSizes?.w360 || s.cover || '',
    free: isFreeByPolicy(s) ? 'always' : until && until >= now ? until : null,
  };
}

/** PLACES, each with its newest stories. `stories`: the published ones, as fetchGatewayData returns them. */
export function placesWith(stories, now = Date.now()) {
  // A story with no title or no day can't be put on a card, or in order.
  const shelves = newestByPlace(stories.filter((s) => s.slug && s.title && Number.isFinite(s.publishedAtMs)));
  return PLACES.map(({ shelf, ...p }) => (shelf ? { ...p, shelf: shelves[p.id].map((s) => onCard(s, now)) } : p));
}

/** STARS, lit where that edition's final board exists. `won`: the ids that have one. */
export const starsWith = (won) => STARS.map((s) => (won.includes(s.id) ? { ...s, won: true } : s));
