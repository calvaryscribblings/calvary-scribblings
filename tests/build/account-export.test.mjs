// ACCOUNT-1 — /account IS IN THE STATIC EXPORT, AND NOTHING IN THE EXPORT MOVES IT.
//
//   npx next build && node --test tests/build/account-export.test.mjs
//
// The address is compiled into the Story Island iPhone app (Apple's External Link Account
// Entitlement), so it has to answer 200 with the page itself, for good. Over a BUILT out/ (a step
// after the build in reader-tests.yml): the page is there, headed "Your account" before any script
// runs, carries no refresh, and no rule the export ships (out/_redirects, out/_routes.json when the
// full build wrote one) sends /account anywhere or through a Function.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { analyseRedirects } from '../../scripts/redirects-limits.mjs';
import { ACCOUNT_COPY } from '../../app/lib/accountPage.js';
import { ruleMatches, ACCOUNT_ADDRESSES } from '../account/account-paths.mjs';

const OUT = 'out';
const PAGE = join(OUT, 'account.html');

test('out/ is built', () => {
  assert.ok(existsSync(join(OUT, 'index.html')), 'no out/index.html: run next build first');
});

test('/account is in the export, as account.html (what Pages serves at /account with a 200)', () => {
  assert.ok(existsSync(PAGE), 'no out/account.html: /account would be a 404');
  // Not a directory index: /account/index.html would make Pages answer /account with a 308 to /account/.
  assert.equal(existsSync(join(OUT, 'account', 'index.html')), false);
});

test('the exported page is the page: headed "Your account" before any script runs', () => {
  const html = readFileSync(PAGE, 'utf8');
  assert.match(html, new RegExp(`<h1[^>]*data-account-heading[^>]*>${ACCOUNT_COPY.heading}</h1>`));
  assert.doesNotMatch(html, /http-equiv="?refresh/i, 'a meta refresh in the exported page');
  assert.doesNotMatch(html, /NEXT_REDIRECT/, 'a build-time redirect in the exported page');
});

test('the shipped _redirects matches no spelling of the address', () => {
  const file = join(OUT, '_redirects');
  assert.ok(existsSync(file), 'no out/_redirects in the export');
  const { rules } = analyseRedirects(readFileSync(file, 'utf8'));
  for (const p of ACCOUNT_ADDRESSES) {
    const hit = rules.filter((r) => ruleMatches(r.from, p)).map((r) => `${r.from} → ${r.to}`);
    assert.deepEqual(hit, [], `${p} is matched by a rule in out/_redirects`);
  }
});

test('no Function answers /account (out/_routes.json, when the full build wrote one)', (t) => {
  const file = join(OUT, '_routes.json');
  if (!existsSync(file)) { t.skip('SKIPPED: no out/_routes.json (next build alone; npm run build writes it)'); return; }
  const { include = [] } = JSON.parse(readFileSync(file, 'utf8'));
  const hit = include.filter((r) => ACCOUNT_ADDRESSES.some((p) => ruleMatches(r, p)));
  assert.deepEqual(hit, [], 'a Function route matches /account');
});
