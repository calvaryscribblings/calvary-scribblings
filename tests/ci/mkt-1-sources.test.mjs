// MKT-1 part 2 — where readers come from: the decisions, and /api/arrive against a stand-in database.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { isLabel, isRobot, keepFirst, labelledLink, readArrival, tidyLabel } from '../../app/lib/sources.js';
import { extractActivity, sourceRows } from '../../app/lib/analyticsMetrics.js';
import { onRequestPost } from '../../functions/api/arrive.js';

const O = 'https://calvaryscribblings.co.uk';

test('labels tidy themselves, and only a tidy one is a label', () => {
  for (const [typed, made] of [['Lynda', 'lynda'], ['  Ada’s Book Club! ', 'adas-book-club'], ['São Paulo', 'sao-paulo'], ['--a__b--', 'a-b'], ['!!!', ''], ['x'.repeat(40), 'x'.repeat(32)], [`${'x'.repeat(31)} y`, 'x'.repeat(31)]]) {
    assert.equal(tidyLabel(typed), made);
    if (made) assert.ok(isLabel(made));
  }
  for (const bad of ['', 'Lynda', 'a b', 'a--b', '-a', 'a-', 'x'.repeat(33), '../x', null, 3]) assert.equal(isLabel(bad), false);
});

test('a link is made for a page of ours, and nowhere else', () => {
  assert.equal(labelledLink(`${O}/membership`, 'lynda'), `${O}/membership?via=lynda`);
  assert.equal(labelledLink('/stories/a-tale?via=old&x=1#end', 'lynda'), `${O}/stories/a-tale?via=lynda&x=1#end`);
  assert.equal(labelledLink('www.calvaryscribblings.co.uk', 'lynda'), `${O}/?via=lynda`);
  for (const no of ['', 'https://example.com/', 'calvaryscribblings.co.uk.example.com', 'javascript:alert(1)', '//example.com/x', 'words']) assert.equal(labelledLink(no, 'lynda'), null);
  assert.equal(labelledLink('/', 'Not Tidy'), null);
});

test('an arrival is read from the address, then from the page before, then from the site that sent them', () => {
  const at = (href, referrer = '') => readArrival({ href: O + href, referrer, origin: O });
  assert.deepEqual(at('/membership?via=lynda', 'https://www.example.com/a?b=c'), { label: 'lynda', site: 'example.com', arrived: true });
  assert.deepEqual(at('/gift'), { label: 'gift', site: 'direct', arrived: true });
  assert.deepEqual(at('/about', `${O}/membership?via=lynda`), { label: 'lynda', site: null, arrived: false });
  assert.deepEqual(at('/about', `${O}/membership`), { label: null, site: null, arrived: false });
  assert.deepEqual(at('/?via=Not%20A%20Label'), { label: null, site: 'direct', arrived: false });
  assert.deepEqual(at('/', 'https://news.example.com/a/private/path?q=words'), { label: null, site: 'news.example.com', arrived: false });
});

test('the first label is kept; a label beats a site; the first site stands until then', () => {
  assert.deepEqual(keepFirst(null, { label: 'a', site: 'direct' }), { label: 'a' });
  assert.deepEqual(keepFirst({ label: 'a' }, { label: 'b' }), { label: 'a' });
  assert.deepEqual(keepFirst({ site: 'x.com' }, { label: 'b' }), { label: 'b' });
  assert.deepEqual(keepFirst({ site: 'x.com' }, { label: null, site: 'y.com' }), { site: 'x.com' });
  assert.equal(keepFirst(null, { label: null, site: null }), null);
});

test('link previews are robots; the browsers inside apps are people', () => {
  for (const ua of ['WhatsApp/2.23.20.0 A', 'facebookexternalhit/1.1 Facebot Twitterbot/1.0', 'Twitterbot/1.0', 'Slackbot-LinkExpanding 1.0', 'TelegramBot (like TwitterBot)', 'Mozilla/5.0 (compatible; Googlebot/2.1)', 'Mozilla/5.0 SkypeUriPreview Preview/0.5', '', null]) assert.equal(isRobot(ua), true, String(ua));
  for (const ua of ['Mozilla/5.0 (iPhone; CPU iPhone OS 19_1 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Instagram 350.0', 'Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 [FBAN/FBIOS;FBAV/450.0]', 'Mozilla/5.0 (Linux; Android 14; CUBOT NOTE 50) Chrome/140 Mobile Safari/537.36']) assert.equal(isRobot(ua), false, ua);
});

test('the card: each account on one line, no launch date to keep', () => {
  const now = Date.now(), ago = (d) => now - d * 86400000;
  const raw = {
    users: { a: { joinDate: ago(60), membership: 'gold' }, b: { joinDate: ago(5) }, c: { joinDate: ago(90) }, d: {}, e: { joinDate: ago(4) }, f: { joinDate: ago(3) } },
    storyReads: { s: { a: ago(30), b: ago(4) } },
    sourceLabels: { lynda: { at: ago(61) } }, arrivals: { lynda: { '2026-01-01': 2, '2026-01-02': 3 } },
    signupSources: { a: { label: 'lynda', at: ago(60) }, b: { site: 'example.com', at: ago(5) }, e: { site: 'direct', at: ago(4) } },
  };
  const rows = Object.fromEntries(sourceRows(raw, extractActivity(raw), now).map(({ id, kind, key, ...r }) => [id, r]));
  assert.deepEqual(rows['label:lynda'], { arrivals: 5, accounts: 1, read: 1, due: 1, active: 1, members: 1 });
  assert.deepEqual(rows['site:example.com'], { arrivals: null, accounts: 1, read: 1, due: 0, active: 0, members: 0 });
  assert.equal(rows['none:'].accounts, 1);      // f: made since, with no record
  assert.equal(rows['before:'].accounts, 2);    // c before the first label; d has no date
  assert.equal(Object.values(rows).reduce((n, r) => n + r.accounts, 0), 6);
});

// ── /api/arrive ─────────────────────────────────────────────────────────────────────────────────
const pem = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' });
const ENV = { FIREBASE_CLIENT_EMAIL: 'fixture@example.test', FIREBASE_PRIVATE_KEY: pem, FIREBASE_DATABASE_URL: 'https://db.example.test' };
const PERSON = 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_1 like Mac OS X) AppleWebKit/605.1.15';
const real = globalThis.fetch, error = console.error, warn = console.warn;
let calls, total, broken;
beforeEach(() => {
  calls = []; total = 1; broken = false; console.error = () => {}; console.warn = () => {};
  globalThis.fetch = async (url, init = {}) => {
    const u = new URL(String(url));
    if (u.hostname === 'oauth2.googleapis.com') return Response.json({ access_token: 'x' });
    assert.equal(u.hostname, 'db.example.test');
    calls.push(`${init.method || 'GET'} ${u.pathname}`);
    if (u.pathname.startsWith('/rate_limits/')) return Response.json(total);
    if (broken) return new Response('{}', { status: 500 });
    if (u.pathname.startsWith('/source_labels/')) return Response.json(u.pathname === '/source_labels/lynda.json' ? { at: true } : null);
    return Response.json(1);
  };
});
afterEach(() => { globalThis.fetch = real; console.error = error; console.warn = warn; });
const arrive = async (body, { ua = PERSON, ip = '203.0.113.7' } = {}) => {
  const res = await onRequestPost({ env: ENV, request: new Request('https://x.test/api/arrive', { method: 'POST', headers: { 'User-Agent': ua, ...(ip && { 'CF-Connecting-IP': ip }) }, body: typeof body === 'string' ? body : JSON.stringify(body) }) });
  return { status: res.status, ...(await res.json()) };
};
const beyondLimiter = () => calls.filter((c) => !c.includes('/rate_limits/'));

test('a label a founder made adds one to its day, and nothing else is written', async () => {
  assert.deepEqual(await arrive({ via: 'lynda' }), { status: 200, known: true, counted: true });
  const day = new Date().toISOString().slice(0, 10);
  assert.deepEqual(beyondLimiter(), ['GET /source_labels/lynda.json', `PUT /arrivals/lynda/${day}.json`]);
  assert.equal(calls.filter((c) => c.startsWith('PUT /rate_limits/')).length, 4);
  calls = [];
  assert.equal((await arrive({ via: 'share' })).counted, true);
  assert.deepEqual(beyondLimiter(), [`PUT /arrivals/share/${day}.json`]);
});
test('a label nobody made, or one that isn’t a label, writes nothing', async () => {
  assert.deepEqual(await arrive({ via: 'nobody' }), { status: 200, known: false, counted: false });
  assert.deepEqual(beyondLimiter(), ['GET /source_labels/nobody.json']);
  calls = [];
  for (const bad of [{ via: '../users' }, { via: 'Lynda' }, { via: 'x'.repeat(33) }, { via: 4 }, {}, 'not json']) assert.equal((await arrive(bad)).status, 400);
  assert.deepEqual(calls, []);
});
test('a preview fetcher, a caller with no address, a full limiter and a broken database all count nothing', async () => {
  assert.equal((await arrive({ via: 'lynda' }, { ua: 'WhatsApp/2.23.20.0 A' })).counted, false);
  assert.equal((await arrive({ via: 'lynda' }, { ip: null })).status, 429);
  assert.deepEqual(calls, []);
  total = 1e6;
  assert.equal((await arrive({ via: 'lynda' })).status, 429);
  assert.deepEqual(beyondLimiter(), []);
  total = 1; broken = true;
  assert.equal((await arrive({ via: 'lynda' })).status, 503);
});

// ── the wiring ──────────────────────────────────────────────────────────────────────────────────
const src = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
test('neither sign-up waits for the record', () => {
  for (const p of ['app/components/AuthModal.js', 'app/components/ProfileCompletion.js']) {
    assert.match(src(p), /^\s*recordSource\((?:joined|user)\);/m, p);
    assert.doesNotMatch(src(p), /(?:await|return)\s+recordSource/, p);
  }
});
test('no page loads Google Analytics, and the privacy page says so', () => {
  const page = src('app/privacy/page.js');
  assert.match(page, /We don’t use Google Analytics or any advertising tracker on our website\./);
  assert.doesNotMatch(page, /measurement ID|uses Google Analytics/);
  for (const p of ['app/layout.js', 'app/components/Providers.js']) assert.doesNotMatch(src(p), /googletagmanager|gtag\(|google-analytics/, p);
});
