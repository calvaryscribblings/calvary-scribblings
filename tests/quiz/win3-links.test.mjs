// WIN-3, ruling 92 — THE LINKS PAGE'S FIRST ROW, while an edition is in view and hasn't closed. The page is
// built, not run: so here it is rendered for real, as a build at each moment would render it. In test:edition.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { WINTER_2026 } from '../../app/lib/leaderboards.js';
import { builtAt, src } from './links-build.mjs';

const rows = (html) => [...html.slice(html.indexOf('<nav')).split('</nav>')[0].matchAll(/<a [^>]*href="([^"]+)"[^>]*>(.*?)<\/a>/g)].map((m) => [m[1], m[2].replace(/<span[^>]*aria-hidden[^>]*>[^<]*<\/span>/g, '').replace(/<[^>]+>/g, '')]);

const DAY = 86400000;
const EDITION = ['/leaderboard/winter-2026', 'Winter reading edition · 2–16 January'];
const FIRST = ['/public-library', 'Read on Calvary Scribblings'];

describe('WIN-3 · the links page', () => {
  for (const [when, now] of [['the first moment it is in view', WINTER_2026.startsAt - 7 * DAY], ['the day before it opens', WINTER_2026.startsAt - DAY], ['as it opens', WINTER_2026.startsAt], ['its last moment', WINTER_2026.endsAt]]) {
    test(`${when}: the edition first, then the stack as it was`, async () => {
      const r = rows(await builtAt(now));
      assert.deepEqual(r.slice(0, 2), [EDITION, FIRST]);
      assert.equal(r.length, 5);
    });
  }
  for (const [when, now] of [['before it is in view', WINTER_2026.startsAt - 7 * DAY - 1], ['the first build after the close', WINTER_2026.endsAt + 1], ['in the tail, when Home still says Closed', WINTER_2026.endsAt + 10 * DAY], ['long after', WINTER_2026.endsAt + 60 * DAY]]) {
    test(`${when}: no edition`, async () => {
      const html = await builtAt(now);
      assert.deepEqual(rows(html)[0], FIRST);
      assert.equal(rows(html).length, 4);
      assert.doesNotMatch(html.slice(html.indexOf('</style>')), /edition|leaderboard/i);
    });
  }
  test('the page stays static: no client code, no database', () => {
    const code = src.split('\n').filter((l) => !l.trim().startsWith('//') && !l.trim().startsWith('*')).join('\n');
    assert.doesNotMatch(code, /use client|firebase|useEffect|useState|useSyncExternalStore|fetch\(|useContestPhase/);
  });
});
