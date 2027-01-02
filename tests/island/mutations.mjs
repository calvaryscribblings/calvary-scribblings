// ISLAND-1 — does each test notice? One careless edit at a time; the suite that claims to hold it must go red.
//   node tests/island/mutations.mjs [--only=B1,B2]      (the B ones build the site each time)
import { runMutants } from '../quiz/mutations-lib.mjs';

const UNIT = [process.execPath, ['--test', 'tests/island/island.test.mjs', 'tests/island/data.test.mjs', 'tests/island/api.test.mjs']];
const B = (grep) => ['npx', ['firebase', 'emulators:exec', '--only', 'auth,database', '--project', 'calvary-scribblings', `playwright test -c tests/island/playwright.config.mjs -g "${grep}"`], { emulator: true }];
const WORDS = ['bash', ['-c', 'EDGE_LEDGER=none npx next build >/dev/null 2>&1 && npm run -s test:words:export']];
const API = 'functions/api/island.js', DATA = 'app/lib/island/data.mjs', MARKUP = 'app/components/island/markup.mjs', STORY = 'app/stories/[slug]/page-client.js';

const M = [
  ['A1', 'yesterday is not counted', API, '[utcDayKey(now), utcDayKey(now - DAY_MS)]', '[utcDayKey(now)]', UNIT],
  ['A2', 'a day too many', API, '[utcDayKey(now), utcDayKey(now - DAY_MS)]', '[0, 1, 2].map((d) => utcDayKey(now - d * DAY_MS))', UNIT],
  ['A3', 'a query string is its own answer', API, "new URL('/api/island', request.url)", 'new URL(request.url)', UNIT],
  ['A4', 'a failed read counts as no reads', API, 'if (!res.ok) throw new Error(`${node}: HTTP ${res.status}`);', 'if (!res.ok) return {};', UNIT],
  ['A5', 'an empty read counts as no reads', API, "if (!value || typeof value !== 'object') throw new Error(`${node}: empty`);", 'if (!value) return {};', UNIT],
  ['A6', 'no deadline', API, ', { signal: AbortSignal.timeout(SLOW_MS) }', '', UNIT],
  ['A7', 'a story that isn’t live is counted', API, '.filter(([, s]) => live(s, now))', '', UNIT],
  ['A8', 'the slug goes out with the number', API, 'answer({ reads }, 200', 'answer({ reads, stories }, 200', UNIT],
  ['D1', 'the whole record goes on the card', DATA, 'title: s.title, by:', '...s, title: s.title, by:', UNIT],
  ['D2', 'a free week that has passed', DATA, 'until && until >= now ? until : null', 'until || null', UNIT],
  ['D3', 'the day is UTC’s', DATA, "timeZone: 'Europe/London'", "timeZone: 'UTC'", UNIT],
  ['D4', 'every star is won', DATA, 'won.includes(s.id)', 'true', UNIT],
  ['D5', 'the full cover', DATA, 's.coverSizes?.w360 || s.cover', 's.cover', UNIT],
  ['H1', 'the scripts are not kept', 'public/_headers', '/island/app/*\n', '/island/apps/*\n', UNIT],
  ['W1', 'the page is offered to search', 'app/island/page.js', 'robots: { index: false },', '', WORDS],
  ['B1', 'the signs are not links', MARKUP, 'data-place="${p.id}" href="${esc(p.href)}"', 'data-place="${p.id}"', B('without scripts')],
  ['B2', 'the free week is not said', DATA, "isFreeByPolicy(s) ? 'always' : until && until >= now ? until : null", "isFreeByPolicy(s) ? 'always' : null", B('a phone')],
  ['B3', 'the island is never stopped', 'app/components/island/IslandGateway.js', 'window.CalvaryIsland?.at(el)?.stop();', '', B('out by a link')],
  ['B4', 'the query is dropped on the way Home', MARKUP, "location.replace('/public-library'+location.search)", "location.replace('/public-library')", B('Always open')],
  ['B5', 'the menu’s link goes Home too', MARKUP, '&&!ours&&', '&&', B('Always open')],
  ['B6', 'a locked preview lights', STORY, "!!story?.content && gate?.access !== 'preview' && !story.contentIsPreview", '!!story?.content', B('a story read')],
  ['B7', 'a whole story doesn’t', STORY, 'if (islandPlace) light(islandPlace);', '', B('a story read')],
  ['B8', 'a piece doesn’t', 'app/open-pages/[id]/page-client.js', "if (live) light('open-pages');", '', B('writer’s hut')],
  ['B9', 'the island waits for the page to finish', MARKUP, '<script async src="${esc(app.main)}"></script>', '', B('1.6 Mbps'), [['app/components/island/IslandGateway.js', "    load(script)\n", "    new Promise((ok) => setTimeout(ok, 1500)).then(() => load(script))\n"]]],
  ['B10', 'a story still to come is on its shelf', 'app/lib/gateway-build.js', '.filter(([, s]) => isPublished(s, now))', '', B('no story that isn')],
];
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7).split(',');
runMutants('ISLAND-1', M.filter(([id]) => !only || only.includes(id)).map(([id, name, file, from, to, suite, more = []]) => ({ id, name, edits: [[file, from, to], ...more], suite })));
