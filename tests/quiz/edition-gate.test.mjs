// QUIZ-2.2 — THE WINTER DATES, AND NOTHING OPENS UNTIL THE TERMS ARE APPROVED.
//
//   node --test tests/quiz/edition-gate.test.mjs      (npm run test:edition)
//
// Ikenna's dates: opens Saturday 2 January 2027, 00:00 London; Saturday 16 January is its last day,
// so it closes as Sunday 17 January begins. Fifteen London days. And an edition is in view, open,
// scored, listed and closed only when it is dated AND termsApproved: ONE derivation (editionLive),
// read by every consumer. Pure: no database, no network. Mutation twins throughout (mustFail).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import * as LB from '../../app/lib/leaderboards.js';
import { WINTER_2026, SUMMER_2026, PROGRAM_EDITIONS, quizEdition, isDated, editionLive, editionInView, londonMidnight } from '../../app/lib/leaderboards.js';
import { QUIZ_EDITIONS, quizEditionsFrom, editionWindow, openEdition, EDITION_ID } from '../../app/lib/quizEditions.js';
import { previewEditionBoard } from '../../app/lib/editionPreviewPolicy.js';
import { editionsFeed, EDITIONS_FEED_ORIGIN } from '../../app/lib/editionsFeed.js';
import { winterTerms, PROMOTER_ADDRESS_PLACEHOLDER, PROMOTER_ADDRESS } from '../../app/lib/editionTerms.js';
import { datedEditions } from '../../scripts/editions/data.mjs';
import { FOUNDER_UIDS } from '../../app/lib/founders.js';
import * as LB_ACCOUNT from '../../app/lib/accountPage.js';

const ROOT = new URL('../../', import.meta.url);
const src = (p) => readFileSync(new URL(p, ROOT), 'utf8');
const code = (p) => src(p).replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
const DAY = 86400000;
function mustFail(label, fn) {
  let threw = false;
  try { fn(); } catch { threw = true; }
  assert.ok(threw, `MUTATION TWIN DID NOT FAIL: "${label}"`);
}

const OPENS = 1798848000000;   // 2027-01-02T00:00:00Z = 00:00 London (GMT)
const CLOSES = 1800144000000;  // 2027-01-17T00:00:00Z = 00:00 London, exclusive
const APPROVED = { ...WINTER_2026, termsApproved: true };
// WIN-1 (19 Dec 2026): the shipped entry is approved. The gate is still proved, on an unapproved copy.
const UNAPPROVED = { ...WINTER_2026, termsApproved: false };
const FOUNDER = FOUNDER_UIDS[0];
const TODAY = Date.UTC(2026, 11, 3, 12);   // 3 Dec 2026, a day of the build

// ═════════════════════════════════════════════════════════════════════════════════════════
describe('QUIZ-2.2 · 1. the dates, stored once', () => {
  test('opens 2 January 2027 00:00 London; closes as 17 January begins; fifteen London days', () => {
    assert.equal(WINTER_2026.opensAt, OPENS);
    assert.equal(WINTER_2026.opensAt, londonMidnight(2027, 1, 2));
    assert.equal(WINTER_2026.lengthDays, 15);
    assert.equal(WINTER_2026.startsAt, OPENS);
    assert.equal(WINTER_2026.endsAt + 1, CLOSES, 'the close is 00:00 London on 17 January');
    assert.equal(WINTER_2026.endsAt + 1, londonMidnight(2027, 1, 17));
    assert.equal(WINTER_2026.windowLabel, '2 – 16 January 2027');
    assert.equal(WINTER_2026.edition, 'Winter 2026', 'the name stays');
    assert.equal(WINTER_2026.kicker, 'WINTER 2026 EDITION');
    mustFail('the close is the 17th, not the 16th', () => assert.equal(WINTER_2026.endsAt + 1, londonMidnight(2027, 1, 16)));
  });
  test('the length is a field of the entry: no fourteen-day constant anywhere', () => {
    assert.equal(LB.EDITION_LENGTH_DAYS, undefined, 'EDITION_LENGTH_DAYS is still exported');
    const three = quizEdition({ ...WINTER_2026, opensAt: londonMidnight(2027, 3, 1), lengthDays: 3 });
    assert.equal(three.endsAt + 1, londonMidnight(2027, 3, 4));
    assert.throws(() => quizEdition({ ...WINTER_2026, opensAt: OPENS, lengthDays: undefined }), /lengthDays/);
    assert.throws(() => quizEdition({ ...WINTER_2026, opensAt: OPENS, lengthDays: 0 }), /lengthDays/);
    for (const f of ['app/lib/leaderboards.js', 'app/lib/quizEditions.js', 'app/lib/editionPreviewPolicy.js', 'app/lib/editionTerms.js',
      'functions/api/quiz.js', 'scripts/editions/board.mjs', 'scripts/editions/close.mjs', 'scripts/editions/data.mjs']) {
      assert.doesNotMatch(code(f), /EDITION_LENGTH_DAYS|\+\s*14\b|\b14\s*\*\s*(DAY|86400000)/, `${f} restates a length`);
    }
  });
  test('a length across the spring clock change is still London days', () => {
    const spring = quizEdition({ ...WINTER_2026, opensAt: londonMidnight(2027, 3, 20), lengthDays: 15 });
    assert.equal(spring.endsAt + 1, londonMidnight(2027, 4, 4));
    assert.notEqual(spring.endsAt + 1 - spring.startsAt, 15 * DAY, 'the spring edition is an hour short of 15 × 24h');
  });
  test('every consumer reads the same window: the endpoint, the jobs, the feed', () => {
    assert.deepEqual(editionWindow(WINTER_2026), { id: 'winter-2026', opensAt: OPENS, closesAt: CLOSES });
    assert.deepEqual(quizEditionsFrom([APPROVED]), [{ id: 'winter-2026', opensAt: OPENS, closesAt: CLOSES }]);
    const [e] = editionsFeed([APPROVED]).editions;
    assert.equal(e.opensAt, OPENS);
    assert.equal(e.closesAt, CLOSES);
  });
  test('the terms print "2 – 16 January 2027, London time"', () => {
    assert.match(winterTerms(WINTER_2026)[0], /^The Winter 2026 Edition runs 2 – 16 January 2027, London time\./);
    mustFail('the terms carry the date', () => assert.match(winterTerms({ ...WINTER_2026, windowLabel: null })[0], /2 – 16 January 2027/));
  });
});

// ═════════════════════════════════════════════════════════════════════════════════════════
describe('QUIZ-2.2 · 2. nothing opens until the terms are approved — one derivation', () => {
  test('WIN-1: the shipped Winter entry is dated AND approved, so it is live', () => {
    assert.equal(isDated(WINTER_2026), true);
    assert.equal(WINTER_2026.termsApproved, true, 'WIN-1 switched Winter on (19 Dec 2026)');
    assert.equal(editionLive(WINTER_2026), true);
    assert.deepEqual(QUIZ_EDITIONS, [{ id: 'winter-2026', opensAt: OPENS, closesAt: CLOSES }], 'the endpoint scores Winter, and nothing else');
    assert.deepEqual(editionsFeed().editions.map((e) => e.id), ['winter-2026'], '/editions.json lists Winter');
    assert.deepEqual(datedEditions({}), [{ id: 'winter-2026', opensAt: OPENS, closesAt: CLOSES }], 'the jobs see Winter');
    assert.equal(editionInView(OPENS - 7 * DAY)?.boardId, 'winter-2026', 'the banners show it from the lead-in');
    assert.equal(editionInView(OPENS - 7 * DAY - 1), null, 'and not before');
  });
  test('an unapproved, dated edition is not live', () => {
    assert.equal(isDated(UNAPPROVED), true);
    assert.equal(editionLive(UNAPPROVED), false);
    assert.equal(editionLive(APPROVED), true);
    assert.equal(editionLive({ ...APPROVED, opensAt: null, startsAt: null, endsAt: null }), false, 'approved but undated');
    assert.equal(editionLive({ ...APPROVED, termsApproved: 'yes' }), false, 'only true approves');
    mustFail('approval is required', () => assert.equal(editionLive(UNAPPROVED), true));
  });
  test('the endpoint and the founders\' reset: no edition, at any instant of the window', () => {
    assert.deepEqual(quizEditionsFrom([UNAPPROVED]), [], 'the endpoint would score an unapproved edition');
    for (const t of [OPENS, OPENS + 5 * DAY, CLOSES - 1]) assert.equal(openEdition(quizEditionsFrom([UNAPPROVED]), t), null);
    for (const t of [OPENS, OPENS + 5 * DAY, CLOSES - 1]) assert.equal(openEdition(QUIZ_EDITIONS, t)?.id, 'winter-2026', 'shipped: open from 2 January');
    assert.equal(openEdition(QUIZ_EDITIONS, OPENS - 1), null, 'shipped: not before the opening');
    assert.equal(openEdition(quizEditionsFrom([APPROVED]), OPENS)?.id, 'winter-2026', 'the approved edition opens');
    assert.equal(openEdition(quizEditionsFrom([APPROVED]), CLOSES), null, 'closesAt is exclusive');
    for (const f of ['functions/api/quiz.js', 'functions/api/admin/reset-attempt.js', 'functions/api/account/_deletion.js']) {
      assert.match(code(f), /QUIZ_EDITIONS/, `${f} no longer reads the gated list`);
    }
  });
  test('the banners: nothing in view from the lead-in to the end of the tail', () => {
    for (const t of [OPENS - 7 * DAY, OPENS - DAY, OPENS, CLOSES - 1, CLOSES + 13 * DAY]) {
      assert.equal(editionInView(t, [SUMMER_2026, UNAPPROVED]), null, `in view at ${new Date(t).toISOString()}`);
      assert.equal(editionInView(t, [SUMMER_2026, APPROVED])?.boardId, 'winter-2026', 'approved, it shows');
    }
  });
  test('the jobs (board, close) read the gated list, and the workflow asks it', () => {
    assert.deepEqual(quizEditionsFrom([UNAPPROVED]), [], 'unapproved, the jobs would stand down');
    // The jobs' test seam dates AND approves, and goes through the same gate.
    const seam = datedEditions({ FIREBASE_DATABASE_EMULATOR_HOST: '127.0.0.1:9000', EDITION_TEST_OPENS_AT: String(OPENS) });
    assert.deepEqual(seam, [{ id: 'winter-2026', opensAt: OPENS, closesAt: CLOSES }]);
    assert.deepEqual(datedEditions({ EDITION_TEST_OPENS_AT: String(OPENS + DAY) }), [{ id: 'winter-2026', opensAt: OPENS, closesAt: CLOSES }], 'the seam works only with the emulator: without it, the shipped dates');
    const yml = src('.github/workflows/edition.yml');
    assert.match(yml, /import \{ QUIZ_EDITIONS \} from '\.\/app\/lib\/quizEditions\.js'; console\.log\('yes=' \+ \(QUIZ_EDITIONS\.length > 0\)\)/);
    for (const f of ['scripts/editions/board.mjs', 'scripts/editions/close.mjs']) assert.match(code(f), /datedEditions\(/, `${f} reads its own list`);
  });
  test('editions.json: an unapproved edition is never listed', () => {
    assert.deepEqual(editionsFeed([SUMMER_2026, UNAPPROVED]), { editions: [] });
    assert.equal(editionsFeed([SUMMER_2026, APPROVED]).editions.length, 1);
  });
  test('the pages: the board, the Reading Program entry, the terms and the preview switch all ask editionLive', () => {
    assert.match(code('app/components/EditionBoard.js'), /const show = !!previewed \|\| editionLive\(board\);/);
    assert.match(code('app/reading-program/page.js'), /if \(!winter\.preview && !editionLive\(winter\)\) return null;/);
    assert.match(code('app/leaderboard/winter-2026/terms/page.js'), /!board\.termsApproved && !previewed/);
    assert.equal((code('app/components/EditionPreview.js').match(/editionLive\(WINTER_2026\)/g) || []).length, 2, 'the toggle and the pill');
    assert.match(code('scripts/leaderboard-audit.mjs'), /editionLive\(board\)/);
  });
  test('ONE derivation: no consumer re-decides "is it on" from the dates alone', () => {
    const consumers = ['app/components/EditionBoard.js', 'app/reading-program/page.js', 'app/components/EditionPreview.js',
      'app/lib/useContestPhase.js', 'app/lib/quizEditions.js', 'scripts/leaderboard-audit.mjs', 'app/rewards/page.js',
      'app/leaderboard/page.js', 'app/public-library/page.js', 'app/components/QuizCard.js'];
    for (const f of consumers) assert.doesNotMatch(code(f), /\bisDated\(/, `${f} decides from the dates alone`);
    assert.match(code('app/lib/leaderboards.js'), /export const editionLive = \(b\) => isDated\(b\) && b\.termsApproved === true;/);
  });
  test('a summer board stays itself: approved, past, never in view now', () => {
    assert.equal(SUMMER_2026.termsApproved, true);
    assert.equal(editionLive(SUMMER_2026), true);
    assert.equal(editionInView(TODAY, [SUMMER_2026]), null);
    assert.deepEqual(quizEditionsFrom([SUMMER_2026]), [], 'a seasonal board is not a quiz edition');
    assert.deepEqual(quizEditionsFrom(PROGRAM_EDITIONS).map((e) => e.id), ['winter-2026'], 'of the programme, Winter alone');
  });
});

describe('QUIZ-2.2 · 2. the founder preview keeps working, with the real dates', () => {
  test('a founder with it on sees Winter at its real dates, drawn as on its opening day', () => {
    const p = previewEditionBoard(UNAPPROVED, { uid: FOUNDER, stored: true, now: TODAY });
    assert.ok(p, 'the preview stopped working once the dates were set');
    assert.equal(p.preview, true);
    assert.equal(p.startsAt, OPENS);
    assert.equal(p.endsAt + 1, CLOSES);
    assert.equal(p.windowLabel, '2 – 16 January 2027');
    assert.equal(p.previewAt, OPENS, 'before the opening the preview stands on its first moment');
    assert.equal(previewEditionBoard(UNAPPROVED, { uid: FOUNDER, stored: true, now: OPENS + 3 * DAY }).previewAt, OPENS + 3 * DAY);
    assert.equal(previewEditionBoard(UNAPPROVED, { uid: FOUNDER, stored: true, now: CLOSES + DAY }).previewAt, CLOSES - 1);
  });
  test('nobody else, and nothing once the edition is live', () => {
    assert.equal(previewEditionBoard(UNAPPROVED, { uid: 'a-reader', stored: true, now: TODAY }), null);
    assert.equal(previewEditionBoard(UNAPPROVED, { uid: FOUNDER, stored: false, now: TODAY }), null);
    assert.equal(previewEditionBoard(APPROVED, { uid: FOUNDER, stored: true, now: TODAY }), null, 'approved, the real edition is what everyone sees');
    assert.equal(previewEditionBoard(WINTER_2026, { uid: FOUNDER, stored: true, now: TODAY }), null, 'WIN-1: shipped approved, no preview');
  });
  test('undated, it still previews as if opened today (the old case, kept)', () => {
    const undated = quizEdition({ ...UNAPPROVED, opensAt: null });
    const p = previewEditionBoard(undated, { uid: FOUNDER, stored: true, now: TODAY });
    assert.equal(p.startsAt, londonMidnight(2026, 12, 3));
    assert.equal(p.endsAt + 1, londonMidnight(2026, 12, 18), 'the entry\'s own fifteen days');
  });
  test('every phase reads the preview\'s instant: the banners draw it open before 2 January', () => {
    assert.match(code('app/lib/useContestPhase.js'), /board\.preview && Number\.isFinite\(board\.previewAt\) \? board\.previewAt : clock/);
  });
});

// ═════════════════════════════════════════════════════════════════════════════════════════
// The app's acceptance rule (QUIZ-A4), written out here independently: an entry only whole.
const APP_ORIGIN = 'https://calvaryscribblings.co.uk/';
function appTakes(e) {
  const keys = ['id', 'name', 'season', 'opensAt', 'closesAt', 'showFrom', 'showUntil', 'termsUrl'];
  if (!e || Object.keys(e).sort().join() !== [...keys].sort().join()) return false;
  if (!['opensAt', 'closesAt', 'showFrom', 'showUntil'].every((k) => typeof e[k] === 'number' && Number.isFinite(e[k]))) return false;
  if (!(e.closesAt > e.opensAt)) return false;
  if (typeof e.id !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(e.id)) return false;
  return typeof e.termsUrl === 'string' && e.termsUrl.startsWith(APP_ORIGIN);
}

describe('QUIZ-2.2 · 3. editions.json, the contract the app built against (QUIZ-A4)', () => {
  test('one whole entry per approved, dated quiz edition, in ms, exclusive ends', () => {
    const feed = editionsFeed([SUMMER_2026, APPROVED]);
    assert.deepEqual(feed, { editions: [{
      id: 'winter-2026', name: 'Winter 2026', season: 'Winter',
      opensAt: OPENS, closesAt: CLOSES,
      showFrom: OPENS - 7 * DAY, showUntil: CLOSES + 14 * DAY,
      termsUrl: 'https://calvaryscribblings.co.uk/leaderboard/winter-2026/terms',
    }] });
    assert.ok(appTakes(feed.editions[0]), 'the app would drop it');
    assert.equal(EDITIONS_FEED_ORIGIN, 'https://calvaryscribblings.co.uk');
    assert.ok(EDITION_ID.test(feed.editions[0].id));
  });
  test('showFrom/showUntil are exactly when the website shows it (editionInView), showUntil exclusive', () => {
    const [e] = editionsFeed([APPROVED]).editions;
    const inView = (t) => editionInView(t, [APPROVED])?.boardId === 'winter-2026';
    assert.equal(inView(e.showFrom - 1), false);
    assert.equal(inView(e.showFrom), true);
    assert.equal(inView(e.showUntil - 1), true);
    assert.equal(inView(e.showUntil), false);
    mustFail('showUntil is exclusive', () => assert.equal(inView(e.showUntil), true));
  });
  test('an entry the app would not take whole fails the build instead of shipping', () => {
    assert.throws(() => editionsFeed([{ ...APPROVED, termsHref: 'https://elsewhere.example/terms' }]), /termsUrl/);
    assert.throws(() => editionsFeed([{ ...APPROVED, boardId: 'Winter_2026' }]), /id/);
  });
  test('the build writes out/editions.json from the config, as it writes build.json', () => {
    assert.match(JSON.parse(src('package.json')).scripts.build, /node scripts\/stamp-build-info\.mjs && node scripts\/stamp-editions\.mjs/);
    const dir = mkdtempSync(join(tmpdir(), 'editions-'));
    execFileSync(process.execPath, [new URL('scripts/stamp-editions.mjs', ROOT).pathname], { env: { ...process.env, EDITIONS_OUT_DIR: dir }, stdio: 'pipe' });
    assert.ok(existsSync(join(dir, 'editions.json')));
    assert.deepEqual(JSON.parse(readFileSync(join(dir, 'editions.json'), 'utf8')), editionsFeed([SUMMER_2026, APPROVED]), 'WIN-1: the build lists Winter, whole');
  });
  test('a cache-busted fetch gets the current file: revalidated every time, never cached by the service worker', () => {
    const headers = src('public/_headers');
    const block = headers.slice(headers.indexOf('\n/editions.json\n'));
    assert.ok(headers.includes('\n/editions.json\n'), 'no _headers rule for /editions.json');
    assert.match(block.split('\n\n')[0], /Cache-Control: public, max-age=0, must-revalidate/);
    assert.doesNotMatch(src('public/sw.js'), /editions\.json/, 'the service worker names the feed');
  });
});

// ═════════════════════════════════════════════════════════════════════════════════════════
describe('QUIZ-2.2 · 4. the terms draft', () => {
  const t = winterTerms(WINTER_2026);
  test('winners are contacted within seven days of the close, not of certification', () => {
    assert.ok(t.some((l) => l.includes('Winners are contacted through their account email within seven days of the close and paid')));
    assert.ok(!t.join(' ').includes('of certification'));
  });
  test('prizes are for readers aged 18 or over, in any country', () => {
    assert.ok(t.includes('Prizes are for readers aged 18 or over, in any country.'));
  });
  test('WIN-1: the promoter\'s line carries the address exactly as Ikenna gave it, and no placeholder', () => {
    assert.ok(t.includes('The promoter is Calvary Media UK Ltd, 1 Grenard Close, Flat 8 Middleton House, London SE15 5GZ.'));
    assert.equal(PROMOTER_ADDRESS, '1 Grenard Close, Flat 8 Middleton House, London SE15 5GZ');
    assert.ok(!t.join(' ').includes(PROMOTER_ADDRESS_PLACEHOLDER));
    assert.ok(!/FOR IKENNA|\[PROMOTER/.test(t.join(' ')), 'a marker is in the terms');
    assert.match(PROMOTER_ADDRESS_PLACEHOLDER, /^\[.*FOR IKENNA.*\]$/, 'the marker is kept, for the guard below');
  });
  test('⚠ the terms can never be approved while the placeholder stands', () => {
    for (const b of PROGRAM_EDITIONS.filter((x) => x.kind === 'quiz-edition')) {
      if (b.termsApproved === true) assert.ok(!winterTerms(b).join(' ').includes(PROMOTER_ADDRESS_PLACEHOLDER), `${b.boardId} approved with no promoter address`);
    }
    assert.ok(!code('app/lib/editionTerms.js').includes('${PROMOTER_ADDRESS_PLACEHOLDER}'), 'the terms print the placeholder again');
    // the guard's twin: terms that printed the placeholder, approved, are refused
    const withMarker = winterTerms(APPROVED).map((l) => l.replace(PROMOTER_ADDRESS, PROMOTER_ADDRESS_PLACEHOLDER));
    mustFail('the guard trips', () => assert.ok(!withMarker.join(' ').includes(PROMOTER_ADDRESS_PLACEHOLDER)));
  });
});

describe('QUIZ-2.2 · 5. the copy, for Ikenna in the preview', () => {
  test('/rewards: a quiz edition in view says its own line, not the summer Scribbles one', () => {
    const r = code('app/rewards/page.js');
    assert.match(r, /board\.kind === 'quiz-edition'\s*\?\s*board\.blurb/);
    assert.equal(WINTER_2026.blurb, 'Every approved quiz counts, once each, for this edition. Quiz points only.');
  });
  test('the withheld-name row reads "A member"', () => {
    assert.match(code('app/components/EditionBoard.js'), /\{r\.name \|\| 'A member'\}/);
    assert.doesNotMatch(code('app/components/EditionBoard.js'), /'A reader'/);
  });
  test('the Reading Program line ends " The terms.", shown in the preview too', () => {
    const rp = src('app/reading-program/page.js');
    assert.match(rp, />The terms<\/a>\./);
    assert.doesNotMatch(rp, />Its terms</);
    assert.match(code('app/reading-program/page.js'), /\(winter\.termsApproved \|\| winter\.preview\) &&/);
  });
  test('/account has the tab title "Account — Calvary Scribblings" (ruling 129), from the page\'s own copy, with no layout added', () => {
    const { ACCOUNT_COPY } = LB_ACCOUNT;
    assert.equal(ACCOUNT_COPY.tabTitle, 'Account — Calvary Scribblings');
    assert.match(code('app/account/page.js'), /<title>\{ACCOUNT_COPY\.tabTitle\}<\/title>/);
    assert.equal(existsSync(new URL('app/account/layout.js', ROOT)), false);
  });
  test('the quiz card\'s header is left alone (a ruling is pending)', () => {
    const card = src('app/components/QuizCard.js');
    assert.match(card, /Test your reading/);
    assert.match(card, /Take the Quiz/);
  });
});
