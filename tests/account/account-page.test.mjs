// ACCOUNT-1 — /account, the page Story Island's reader link opens (Apple's External Link Account
// Entitlement). The source half; the export half is tests/build/account-export.test.mjs (over a built
// out/), the browser half tests/account/account.spec.mjs (against the emulators).
//
//   · the words: every one already printed somewhere on the site, none written for this page
//   · no navigation away: the page and every component it draws carry no router, location or
//     redirect on the signed-out or failed paths (or any other); no layout above it; no query read
//   · no redirect rule matches it: the committed _redirects, the generator's own list, next.config,
//     and no Function under /account
//   · a new account made here completes its handle and date of birth first, as everywhere
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { ACCOUNT_COPY, ACCOUNT_LINKS, ACCOUNT_PATH, accountName } from '../../app/lib/accountPage.js';
import { SHOP_COPY } from '../../app/lib/shopHandoff.js';
import { completionExempt } from '../../app/lib/profileCompletion.js';
import { analyseRedirects } from '../../scripts/redirects-limits.mjs';
import { ruleMatches, ACCOUNT_ADDRESSES } from './account-paths.mjs';

const ROOT = new URL('../../', import.meta.url).pathname;
const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const PAGE = 'app/account/page.js';

// ── the words ──────────────────────────────────────────────────────────────────────────────────
describe('the words: every one the site already prints', () => {
  test('pinned, as built', () => {
    assert.deepEqual({ ...ACCOUNT_COPY }, {
      heading: 'Your account',
      tabTitle: 'Account — Calvary Scribblings',
      signIn: 'Sign in or create an account',
      fallbackName: 'Reader',
    });
    assert.deepEqual(ACCOUNT_LINKS.map((l) => [l.href, l.label]), [
      ['/my-library', 'My Library'],
      ['/bookstore', 'Book Store'],
      ['/membership', 'Membership'],
      ['/settings', 'Settings'],
      ['/gifts', 'Gifts'],   // GIFT-3 (ruling 18): the fifth way on, founders only until gifts launch
    ]);
    assert.deepEqual(ACCOUNT_LINKS.filter((l) => l.founders).map((l) => l.key), ['gifts']);
    assert.equal(ACCOUNT_PATH, '/account');
  });

  test('the sign-in button IS /account/shop\'s, not a copy of it', () => {
    assert.equal(ACCOUNT_COPY.signIn, SHOP_COPY.signIn);
    assert.match(read('app/lib/accountPage.js'), /signIn: SHOP_COPY\.signIn/);
  });

  test('each label is the one the site already uses for that address', () => {
    const where = {
      '/my-library': ['app/components/TabBar.js', /href: '\/my-library',\s+Icon: \w+,\s+label: 'My Library'/],
      '/bookstore': ['app/components/TabBar.js', /href: '\/bookstore',\s+Icon: \w+,\s+label: 'Book Store'/],
      '/membership': ['app/components/Navbar.js', /<a href="\/membership"[^\n]*?>Membership<\/a>/],
      '/settings': ['app/components/VerifyEmailBanner.js', /<a href="\/settings">Settings<\/a>/],
      // GIFT-3: Settings carries the Gifts link first, so this label is one the site already prints
      '/gifts': ['app/settings/page.js', /<Link href="\/gifts"[^>]*>Gifts<\/Link>/],
    };
    for (const l of ACCOUNT_LINKS) {
      const [file, re] = where[l.href];
      assert.ok(re.test(read(file)), `${l.label} → ${l.href} is not the label ${file} uses`);
    }
    // The name: as /profile and the header drawer show it, "Reader" when there is none.
    assert.match(read('app/profile/page.js'), /profileData\?\.displayName \|\| authUser\.displayName \|\| 'Reader'/);
    assert.match(read('app/components/Navbar.js'), /user\.displayName \|\| 'Reader'/);
  });

  test('the name, as /profile shows it', () => {
    assert.equal(accountName('Ada Obi', 'ada'), 'Ada Obi');
    assert.equal(accountName(null, 'Ada'), 'Ada');
    assert.equal(accountName('', ''), 'Reader');
    assert.equal(accountName(undefined, null), 'Reader');
    assert.equal(accountName('   ', 'Ada'), 'Ada');
  });

  test('the page prints no sentence of its own', () => {
    const page = read(PAGE);
    const jsx = page.slice(page.indexOf('function Chevron'));
    const text = [...jsx.matchAll(/(?<!=)>([^<>{}]+)</g)].map((m) => m[1].trim())
      .filter((t) => /[A-Za-z]/.test(t) && !/^[;)]*\s*return\s*\($/.test(t));
    assert.deepEqual(text, [], `literal text in the page: ${JSON.stringify(text)}`);
    // No subject on the unavailable state: a subject builds a lead line, and the frame's own words stand.
    assert.doesNotMatch(page, /subject=/);
  });

  test('no prices and no promotion: no currency, no plan, no price module', () => {
    const src = read(PAGE) + read('app/lib/accountPage.js');
    assert.doesNotMatch(src, /[£$₦€]\s?\d|membershipPrices|pricing|currency|APP_PITCH|See plans|See what membership/i);
  });
});

// ── no navigation away ─────────────────────────────────────────────────────────────────────────
// A call that moves the reader without a tap. Links (<Link href>, <a href>) are what a reader taps.
const NAVIGATES = [
  [/useRouter\b/, 'useRouter'],
  [/\brouter\s*\.\s*(push|replace|back|forward|refresh|prefetch)\b/, 'router.<move>'],
  [/\blocation\s*\.\s*(assign|replace|reload)\s*\(/, 'location.assign/replace/reload'],
  [/\blocation(\.href)?\s*=[^=]/, 'location = …'],
  [/\bredirect\s*\(|permanentRedirect\s*\(|RedirectType/, 'redirect()'],
  [/http-equiv\s*=\s*["']?refresh/i, 'meta refresh'],
  [/\bhistory\s*\.\s*(pushState|replaceState|back|go)\b/, 'history.*'],
  [/window\.open\s*\(/, 'window.open'],
  [/useSearchParams|location\.search|searchParams/, 'a query read'],
];

/** The page and each local module it imports (one level: the page's own components and libs). */
function drawnBy(file) {
  const src = read(file);
  const out = [file];
  for (const m of src.matchAll(/(?:import|from)\s*\(?\s*['"](\.{1,2}\/[^'"]+)['"]/g)) {
    let p = resolve(ROOT, dirname(file), m[1]).slice(ROOT.length);
    for (const ext of ['', '.js', '.jsx', '.mjs']) if (existsSync(join(ROOT, p + ext)) && !p.endsWith('/')) { p += ext; break; }
    if (existsSync(join(ROOT, p))) out.push(p);
  }
  return [...new Set(out)];
}

describe('⛔ no navigation away, in any state: the address is compiled into the app', () => {
  test('the page has none: no router, no location, no redirect, no query read', () => {
    const src = read(PAGE).replace(/^\s*\/\/.*$/gm, '');
    for (const [re, what] of NAVIGATES) assert.doesNotMatch(src, re, `${PAGE}: ${what}`);
  });

  test('nor does anything it draws on the signed-out or failed paths', () => {
    const files = drawnBy(PAGE);
    // The frame, the sign-in, the unavailable state, and the tab bar inside the frame.
    for (const f of ['app/components/AccountFrame.js', 'app/components/AuthModal.js', 'app/components/Unavailable.js', 'app/lib/useReliable.js']) {
      assert.ok(files.includes(f), `the page no longer draws ${f}: re-read this test`);
    }
    files.push('app/components/TabBar.js');
    for (const f of files) {
      const src = read(f).replace(/^\s*\/\/.*$/gm, '');
      for (const [re, what] of NAVIGATES) {
        if (what === 'a query read' && f !== PAGE) continue;   // only the page's own address matters
        assert.doesNotMatch(src, re, `${f}: ${what}`);
      }
    }
  });

  test('no layout or template above it under /account that could move the reader', () => {
    for (const f of ['app/account/layout.js', 'app/account/template.js', 'app/account/loading.js', 'app/account/route.js', 'app/account/default.js']) {
      assert.equal(existsSync(join(ROOT, f)), false, `${f} exists: it wraps /account, re-read this test`);
    }
  });

  test('the frame\'s unavailable state is what a failed read draws, with its Retry', () => {
    const src = read(PAGE).slice(read(PAGE).indexOf('export default function AccountPage'));
    assert.match(src, /phase === 'failed'[\s\S]{0,200}<Unavailable kind=\{failure\} onRetry=\{retry\}/);
    // The heading stands in every state: one Page, and each return goes through it.
    const returns = [...src.matchAll(/\breturn\s*(?:\(\s*)?<(\w+)/g)].map((m) => m[1]);
    assert.equal(returns.length, 5, `five states drawn: ${returns}`);
    assert.ok(returns.every((t) => t === 'Page'), `a state draws without the heading: ${returns}`);
  });
});

// ── no redirect rule matches it ────────────────────────────────────────────────────────────────
describe('⛔ no redirect rule matches /account', () => {
  test('the matcher sees what Cloudflare would (proved on rules that DO match)', () => {
    assert.equal(ruleMatches('/account', '/account'), true);
    assert.equal(ruleMatches('/account', '/account/'), true);
    assert.equal(ruleMatches('/account/', '/account'), true);
    assert.equal(ruleMatches('/*', '/account'), true);
    assert.equal(ruleMatches('/:page', '/account'), true);
    assert.equal(ruleMatches('/acc*', '/account'), true);
    assert.equal(ruleMatches('/Account', '/account'), true);
    assert.equal(ruleMatches('/u/:handle', '/account'), false);
    assert.equal(ruleMatches('/accounts', '/account'), false);
  });

  test('the committed public/_redirects: none of its rules matches any spelling of the address', () => {
    const { rules } = analyseRedirects(read('public/_redirects'));
    assert.ok(rules.length > 100, 'the file parsed to almost nothing: re-read this test');
    for (const p of ACCOUNT_ADDRESSES) {
      const hit = rules.filter((r) => ruleMatches(r.from, p));
      assert.deepEqual(hit.map((r) => `${r.from} → ${r.to} ${r.status}`), [], `${p} is matched by a redirect rule`);
    }
  });

  test('nor the generator\'s own list of static rules (the file is rebuilt from it on every deploy)', () => {
    const gen = read('scripts/generate-redirects.mjs');
    assert.doesNotMatch(gen, /\[\s*'\/account(?:\.html|\/)?'\s*,/i, 'scripts/generate-redirects.mjs names /account as a source');
    assert.doesNotMatch(gen, /\[\s*'\/(\*|:\w+)'\s*,/, 'a catch-all source in the generator would match /account');
  });

  test('next.config.mjs has no redirects or rewrites, and no Function answers under /account', () => {
    assert.doesNotMatch(read('next.config.mjs'), /redirects\s*\(|rewrites\s*\(|trailingSlash\s*:\s*true/);
    assert.equal(existsSync(join(ROOT, 'functions/account')), false);
    assert.equal(existsSync(join(ROOT, 'functions/account.js')), false);
    assert.equal(existsSync(join(ROOT, 'functions/_middleware.js')), false);
    assert.doesNotMatch(read('public/_headers'), /^\/account\b[\s\S]*?Location:/m);
  });
});

// ── the completion step ────────────────────────────────────────────────────────────────────────
describe('a new account made here completes its handle and date of birth first, as everywhere', () => {
  test('/account is not exempt; /account/deleted still is', () => {
    assert.equal(completionExempt('/account'), false);
    assert.equal(completionExempt('/account/'), false);
    assert.equal(completionExempt('/account/deleted'), true);
  });

  test('the page opens the site\'s own sign-in at once when signed out, as /account/shop does', () => {
    const src = read(PAGE);
    assert.match(src, /import AuthModal from '\.\.\/components\/AuthModal'/);
    assert.match(src, /!dismissed && <AuthModal onClose=\{\(\) => setDismissed\(true\)\} \/>/);
    // skipVerify is the shop page's alone (ruling, 24 Nov 2026).
    assert.doesNotMatch(src, /skipVerify/);
  });
});
