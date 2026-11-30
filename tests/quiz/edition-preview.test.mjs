// QUIZ-2.1 — the founder preview of a quiz edition: the policy, pure.
//
// A founder who has turned it on (founder_preview/{uid}/edition = true) sees the edition with no
// dates as readers will once the dates are set: as if it had opened at 00:00 London today. Nobody
// else ever does, and once the edition has real dates there is nothing left to preview.
//
//   node --test tests/quiz/edition-preview.test.mjs
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { editionPreviewPath, editionPreviewOn, previewEditionBoard, EDITION_PREVIEW_CHILD } from '../../app/lib/editionPreviewPolicy.js';
import { WINTER_2026, SUMMER_2026, londonMidnight, isDated, quizEdition, EDITION_LENGTH_DAYS } from '../../app/lib/leaderboards.js';
import { FOUNDER_UIDS } from '../../app/lib/founders.js';
import { founderPreviewPath } from '../../app/lib/gatePreviewPolicy.js';

const [FA, FB] = FOUNDER_UIDS;
const READER = 'quiz21previewreader000000001';
// 15:20 London on 30 Nov 2026 (GMT).
const NOW = Date.UTC(2026, 10, 30, 15, 20);
const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

describe('QUIZ-2.1 · the flag', () => {
  test('lives on the node the web and the app already share, as its `edition` child', () => {
    assert.equal(EDITION_PREVIEW_CHILD, 'edition');
    assert.equal(editionPreviewPath(FA), `${founderPreviewPath(FA)}/edition`);
  });
  test('is on only for a founder, and only when the stored value is exactly true', () => {
    assert.equal(editionPreviewOn(FA, true), true);
    assert.equal(editionPreviewOn(FB, true), true);
    for (const v of [false, null, undefined, 'true', 1, {}]) assert.equal(editionPreviewOn(FA, v), false, String(v));
    for (const u of [READER, null, undefined, '']) assert.equal(editionPreviewOn(u, true), false, String(u));
  });
});

describe('QUIZ-2.1 · the previewed edition', () => {
  test('a founder with the preview on sees Winter 2026 as if it opened at 00:00 London today: open, two weeks long', () => {
    assert.equal(isDated(WINTER_2026), false, 'the shipped config has no dates (this round leaves opensAt null)');
    const b = previewEditionBoard(WINTER_2026, { uid: FA, stored: true, now: NOW });
    assert.ok(b);
    assert.equal(b.preview, true);
    assert.equal(b.boardId, 'winter-2026');
    assert.equal(b.startsAt, londonMidnight(2026, 11, 30));
    assert.equal(b.endsAt + 1, londonMidnight(2026, 11, 30 + EDITION_LENGTH_DAYS));
    assert.ok(b.startsAt <= NOW && NOW <= b.endsAt, 'open now');
    assert.equal(b.windowLabel, '30 November – 13 December 2026');
    // Everything else is the config, untouched.
    for (const k of ['prizes', 'eligibility', 'termsHref', 'termsApproved', 'edition', 'season', 'kicker', 'blurb']) assert.deepEqual(b[k], WINTER_2026[k], k);
  });
  test('at 23:59 London it is still today; at 00:00 the preview has opened a day later', () => {
    const late = londonMidnight(2026, 12, 1) - 60000;
    assert.equal(previewEditionBoard(WINTER_2026, { uid: FA, stored: true, now: late }).startsAt, londonMidnight(2026, 11, 30));
    assert.equal(previewEditionBoard(WINTER_2026, { uid: FA, stored: true, now: late + 60000 }).startsAt, londonMidnight(2026, 12, 1));
  });
  test('in summer time the day is London\'s, not UTC\'s: at 00:30 BST it opened that morning', () => {
    const early = londonMidnight(2027, 6, 15) + 30 * 60000;   // 00:30 London = 23:30 UTC on the 14th
    assert.equal(previewEditionBoard(WINTER_2026, { uid: FA, stored: true, now: early }).startsAt, londonMidnight(2027, 6, 15));
  });
  test('nobody else: a reader, signed out, a founder with it off', () => {
    assert.equal(previewEditionBoard(WINTER_2026, { uid: READER, stored: true, now: NOW }), null);
    assert.equal(previewEditionBoard(WINTER_2026, { uid: null, stored: true, now: NOW }), null);
    assert.equal(previewEditionBoard(WINTER_2026, { uid: FA, stored: false, now: NOW }), null);
    assert.equal(previewEditionBoard(WINTER_2026, { uid: FA, stored: null, now: NOW }), null);
  });
  test('once the edition has real dates there is nothing to preview: the real dates win', () => {
    const dated = quizEdition({ ...WINTER_2026, opensAt: londonMidnight(2026, 12, 7) });
    assert.equal(previewEditionBoard(dated, { uid: FA, stored: true, now: NOW }), null);
  });
  test('only a quiz edition is previewed, never a past seasonal board', () => {
    assert.equal(previewEditionBoard(SUMMER_2026, { uid: FA, stored: true, now: NOW }), null);
  });
});

describe('QUIZ-2.1 · every surface takes the preview from one place', () => {
  test('the banners (useProgramEdition) and the card (useOpenQuizEdition) read the previewed edition', () => {
    const src = read('app/lib/useContestPhase.js');
    assert.match(src, /useEditionPreviewBoard\(\)/);
    const fn = (name) => src.slice(src.indexOf(`export function ${name}`)).split('\nexport ')[0];
    assert.match(fn('useProgramEdition'), /const board = previewed \?\? /, 'the banners take the previewed edition first');
    assert.match(fn('useOpenQuizEdition'), /preview: true/);
  });
  test('the board and the terms show to a founder only with the preview on', () => {
    const board = read('app/components/EditionBoard.js');
    assert.match(board, /useEditionPreviewBoard\(/);
    assert.equal(/const show = dated \|\| founder;/.test(board), false, 'a founder sees the board whatever the switch says');
    const terms = read('app/leaderboard/winter-2026/terms/page.js');
    assert.match(terms, /useEditionPreviewBoard\(/);
    assert.equal(/!board\.termsApproved && !founder\)/.test(terms), false, 'a founder sees the terms whatever the switch says');
  });
  test('in preview the card asks the endpoint nothing about editions, and TAKE IT FOR THE EDITION sends nothing', () => {
    const card = read('app/components/QuizCard.js');
    assert.match(card, /openEditionNow\?\.preview/);
    assert.match(card, /onBeginEdition=\{previewing \? /);
  });
  test('the hook: a reader\'s browser never reads the flag, and "on" goes through the policy', () => {
    const src = read('app/lib/editionPreview.js');
    const follow = src.slice(src.indexOf('function follow('), src.indexOf('const subscribe'));
    assert.match(follow, /bump\(\);\n\s+if \(!isFounder\(uid\)\) return;/, 'follow() must stop before any read for a non-founder');
    assert.match(src, /on: mine && editionPreviewOn\(uid, state\.stored\)/);
  });
  test('the switch: a toggle in /admin, and a pill with TURN OFF on every page, founders only', () => {
    assert.match(read('app/admin/page.js'), /<EditionPreviewToggle \/>/);
    assert.match(read('app/components/Providers.js'), /<EditionPreviewPill \/>/);
  });
});
