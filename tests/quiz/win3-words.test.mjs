// WIN-3 — the edition's words (app/lib/editionWords.js, which the app takes too) and the rule that says
// which reads open a quiz (readCounts, app/lib/quizAttempt.js). In test:edition.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as W from '../../app/lib/editionWords.js';
import { WINTER_2026 } from '../../app/lib/leaderboards.js';
import { STORY_LOCK_COPY } from '../../app/lib/archiveLock.js';
import { readCounts } from '../../app/lib/quizAttempt.js';

const said = (l) => [l.before, l.link, l.after].filter(Boolean).join('');
const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

describe('WIN-3 · the words', () => {
  const winter = { id: WINTER_2026.boardId, closesAt: WINTER_2026.endsAt + 1 };
  test('as Ikenna ruled them (87, 88, 89)', () => {
    assert.equal(W.LOCKED_QUIZ_LINE, 'The quiz opens with the story.');
    assert.equal(said(W.countsLine(winter)), 'This quiz counts for the Winter edition, until 16 January.');
    assert.equal(W.countsLine(winter).link, 'Winter edition');
    assert.equal(W.alsoScoredLine('winter-2026', 40), 'and 40 points for the Winter edition');
    const s = W.scoreLineFor('winter-2026');
    assert.equal(`${s.before}120${s.after}`, 'Your Winter 2026 score: 120 points.');
    assert.equal(W.editionHref('winter-2026'), '/leaderboard/winter-2026');
  });
  test('the last day is the last London day, summer time or not', () => {
    assert.equal(W.lastDay(Date.UTC(2027, 0, 17)), '16 January');
    assert.equal(W.lastDay(Date.UTC(2027, 5, 30, 23)), '30 June');
  });
  test('“From the archive” and its line are the story lock’s own words', () => {
    const lock = JSON.stringify(STORY_LOCK_COPY);
    assert.ok(lock.includes(`"${W.ARCHIVE_QUIZZES.label}"`));
    assert.ok(lock.includes(W.ARCHIVE_QUIZZES.line));
  });
  test('the module names no price, no prize and no money: the app takes it whole', () => {
    const code = read('app/lib/editionWords.js').split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
    assert.doesNotMatch(code, /£|₦|\$\d|prize|pool|price|paid|\bpay\b|membership|\bGold\b/i);
  });
  test('the card, the result, the board page and /quizzes say them from here and nowhere else', () => {
    for (const p of ['app/components/QuizCard.js', 'app/components/QuizResultAnimation.js', 'app/components/EditionBoard.js', 'app/quizzes/page.js']) {
      const src = read(p).split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
      assert.match(src, /lib\/editionWords'/, p);
      assert.doesNotMatch(src, /The quiz opens with|This quiz counts for|points for the|From the archive|Earlier stories are open|\} score: /, p);
    }
  });
});

describe('WIN-3 · readCounts', () => {
  const at = Date.UTC(2026, 11, 31, 9);
  const story = { category: 'short', publishedAtMs: at };
  const can = (o) => readCounts({ story, readAt: at, access: 'preview', ...o });
  test('no read opens nothing, whoever they are', () => { for (const access of ['full', 'reader', 'preview']) for (const readAt of [null, undefined]) assert.equal(can({ access, readAt }), false); });
  test('a reader who can open the story now: any read counts', () => { for (const access of ['full', 'reader']) assert.equal(can({ access, readAt: at + 90 * 86400000 }), true); });
  test('one who can’t: only a read made while it was open to everyone', () => {
    assert.equal(can({}), true);
    assert.equal(can({ readAt: Date.UTC(2027, 0, 4) - 1 }), true);
    assert.equal(can({ readAt: Date.UTC(2027, 0, 4) }), false);
    assert.equal(can({ readAt: Date.UTC(2026, 7, 12), story: { ...story, publishedAtMs: Date.UTC(2026, 4, 1) } }), true, 'before the gate');
  });
  test('a ledger entry that isn’t a time doesn’t count on a locked story', () => { for (const readAt of [true, 'x', {}, NaN]) assert.equal(can({ readAt }), false); });
});
