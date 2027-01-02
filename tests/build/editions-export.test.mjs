// QUIZ-2.2 — /editions.json AND THE /account TITLE, OVER A BUILT out/.
//
//   npx next build && node scripts/stamp-editions.mjs && node --test tests/build/editions-export.test.mjs
//
// `npm run build` writes out/editions.json after the export (scripts/stamp-editions.mjs, as it writes
// build.json); reader-tests' export job runs `next build` alone, so its step runs the stamp first.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { analyseRedirects } from '../../scripts/redirects-limits.mjs';
import { ruleMatches } from '../account/account-paths.mjs';
import { editionsFeed } from '../../app/lib/editionsFeed.js';
import { ACCOUNT_COPY } from '../../app/lib/accountPage.js';

const OUT = 'out';
const FEED = join(OUT, 'editions.json');
const ADDRESSES = ['/editions.json'];

test('out/editions.json is in the export, and is exactly the feed the config makes', () => {
  assert.ok(existsSync(FEED), 'no out/editions.json: run node scripts/stamp-editions.mjs after the build');
  assert.deepEqual(JSON.parse(readFileSync(FEED, 'utf8')), editionsFeed());
});

test('no rule the export ships moves /editions.json (out/_redirects), and no Function answers it', (t) => {
  const { rules } = analyseRedirects(readFileSync(join(OUT, '_redirects'), 'utf8'));
  for (const p of ADDRESSES) {
    assert.deepEqual(rules.filter((r) => ruleMatches(r.from, p)).map((r) => `${r.from} → ${r.to}`), [], `${p} is matched by a redirect`);
  }
  const routes = join(OUT, '_routes.json');
  if (!existsSync(routes)) { t.diagnostic('no out/_routes.json (next build alone): Function routes not checked'); return; }
  const { include = [] } = JSON.parse(readFileSync(routes, 'utf8'));
  assert.deepEqual(include.filter((r) => ADDRESSES.some((p) => ruleMatches(r, p))), [], 'a Function route matches /editions.json');
});

test('/account carries its tab title in the exported HTML, once', () => {
  const html = readFileSync(join(OUT, 'account.html'), 'utf8');
  const titles = [...html.matchAll(/<title>([^<]*)<\/title>/g)].map((m) => m[1]);
  assert.deepEqual(titles, [ACCOUNT_COPY.tabTitle]);
  assert.equal(ACCOUNT_COPY.tabTitle, 'Account — Calvary Scribblings');
});
