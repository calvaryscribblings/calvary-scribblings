// ISLAND-1 — invented stories. CATEGORIES_FIXTURE: one story for every place with a shelf, and one it shares.
import { buildIndexRecord } from '../../app/lib/storyIndex.js';

export const CATEGORIES_FIXTURE = [
  ['short', 'Horror'], ['short', 'Fantasy'], ['short', 'Romance'], ['short', 'Drama'], ['short', 'Historical'], ['short', 'Humour'],
  ['short', 'Slice of Life'], ['short', 'Thriller'], ['news', 'Tech'], ['news', 'Music'], ['poetry', ''], ['inspiring', 'Essay'], ['flash', ''],
  ['short', 'Horror'],
];

const DAY = 864e5;
export const HORROR = ['fixture-gate', 'fixture-stairs', 'fixture-well'];       // newest first; the first in its free week
export const LOCKED = 'fixture-ferry';                                         // Romance, a month old
export const PIECE = '-Oemupiece000000001a';
const NOT_YET = ['fixture-later', 'fixture-hidden'];
export const SECRETS = [...NOT_YET, 'Emu Later Tale', 'Emu Hidden Tale', 'later-cover', 'hidden-cover'];

const prose = (t) => Array.from({ length: 14 }, (_, i) => `<p>${t}, paragraph ${i + 1}. ${'The lamps were lit along the quay one by one. '.repeat(6)}</p>`).join('');
const cover = (n) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="20" height="30"><!--${n}--><rect width="20" height="30" fill="#2a3a5a"/></svg>`)}`;

export function catalogue(now = Date.now()) {
  const one = (title, ago, over = {}) => ({
    title, author: 'Ada Fixture', authorUid: 'emu-author', category: 'short', subcategory: 'Horror', categoryName: 'Short Stories', published: true,
    publishAt: new Date(now - ago).toISOString(), publishedAtMs: now - ago, date: new Date(now - ago).toDateString(), cover: cover('c'), content: prose(title), ...over,
  });
  const stories = {
    [HORROR[0]]: one('Emu Gate Tale', 60e3),
    [HORROR[1]]: one('Emu Stairs Tale', 20 * DAY),
    [HORROR[2]]: one('Emu Well Tale', 30 * DAY),
    'fixture-fourth': one('Emu Fourth Tale', 40 * DAY),
    [LOCKED]: one('Emu Ferry Tale', 30 * DAY, { subcategory: 'Romance' }),
    'fixture-poem': one('Emu Poem', 50 * DAY, { category: 'poetry', subcategory: '' }),
    [NOT_YET[0]]: one('Emu Later Tale', -9 * DAY, { published: false, cover: cover('later-cover') }),
    [NOT_YET[1]]: one('Emu Hidden Tale', 2 * DAY, { published: false, hiddenAt: now - DAY, cover: cover('hidden-cover') }),
  };
  const today = new Date(now).toISOString().slice(0, 10);
  return {
    cms_stories: stories,
    cms_stories_index: Object.fromEntries(Object.entries(stories).map(([k, s]) => [k, buildIndexRecord(k, s)])),
    story_bodies: Object.fromEntries(Object.entries(stories).map(([k, s]) => [k, { content: s.content }])),
    stories: { [HORROR[0]]: { hits: 900, hitsByDay: { [today]: 9 } } },
    users: { 'emu-author': { displayName: 'Ada Fixture', username: 'adafixture' } },
    bookstore_titles: { t1: { slug: 'fixture-book', title: 'Emu Book', status: 'published', publisherId: 'p1' }, t2: { slug: 'fixture-held', title: 'Emu Held Book', status: 'held', publisherId: 'p1' } },
    bookstore_publishers: { p1: { status: 'active' } },
    open_pages: { [PIECE]: { title: 'Emu Piece', body: 'The ferry was late.', authorUid: 'emu-author', authorName: 'Ada Fixture', authorHandle: 'adafixture', genre: 'General', status: 'live', createdAt: now - DAY } },
    leaderboards: { 'summer-2026': { final: { at: 1 } } },
  };
}
