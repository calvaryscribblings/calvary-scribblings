// ISLAND-1 — THE ISLAND (rulings 111 to 122, 131 and 132). docs/ISLAND.md.
//
// It replaces the two doors at / on Friday 22 January 2027. Until then it is here: linked from nowhere, not in
// the sitemap, and noindex, with / as its canonical. app/components/island/markup.mjs writes the page;
// public/island/app/island.js runs it. Everything it knows is read once, here, while the site is built:
// a story arrives on the island with the build that gives it a page, and never before.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import IslandGateway from '../components/island/IslandGateway';
import { islandHtml } from '../components/island/markup.mjs';
import { placesWith, starsWith } from '../lib/island/data.mjs';
import { STARS } from '../lib/island/stars.mjs';
import { buildDB, fetchGatewayData } from '../lib/gateway-build';
import { buildReadOptional } from '../lib/build-read.mjs';
import { bookstoreSentence } from '../lib/launch';

export const metadata = {
  title: 'The Island · Calvary Scribblings',
  robots: { index: false },
  alternates: { canonical: '/' },
};

const BASE = '/island/v1/';

/** A script's address, with the first ten characters of its sha256: changed bytes are a new address (public/_headers). */
function script(name) {
  const bytes = readFileSync(join(process.cwd(), 'public', 'island', 'app', name));
  return `/island/app/${name}?v=${createHash('sha256').update(bytes).digest('hex').slice(0, 10)}`;
}

/** The editions whose final board exists. */
const fetchWon = () => buildReadOptional(
  'leaderboards/<edition>/final',
  [],
  'a star on the island is decoration — unread, it says what it says before there is a winner',
  async () => {
    const { ref, get } = await import('firebase/database');
    const db = buildDB();
    const there = await Promise.all(STARS.map(async (s) => (await get(ref(db, `leaderboards/${s.id}/final`))).exists()));
    return STARS.filter((_, i) => there[i]).map((s) => s.id);
  },
);

export default async function IslandPage() {
  const [{ stories, storyCount, titles, titleCount }, won] = await Promise.all([fetchGatewayData(), fetchWon()]);
  const app = { main: script('island.js'), more: script('more.js'), sound: script('sound.js') };
  const html = islandHtml({
    base: BASE,
    app,
    latest: '/api/island',
    places: placesWith(stories),
    stars: starsWith(won),
    onSale: titles,
    counts: { stories: storyCount, books: titleCount },
    shopLine: bookstoreSentence(),
  });
  return (
    <>
      <link rel="preload" as="fetch" crossOrigin="anonymous" href={`${BASE}map-first.webp`} />
      <link rel="preload" as="fetch" crossOrigin="anonymous" href={`${BASE}noise-first.webp`} />
      <IslandGateway html={html} script={app.main} />
    </>
  );
}
