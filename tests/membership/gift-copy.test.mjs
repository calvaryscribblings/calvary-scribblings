// GIFT-5b — /membership's gift copy, both states (rulings 33–36, Ikenna, 19 Dec 2026). The page renders
// one state per build (GIFTS_LAUNCHED), so deck-parity.test.mjs checks the built state and this file
// checks the words of both, held against the deck's {{gifts-launch}} lines.
//
//   node --test tests/membership/gift-copy.test.mjs      (npm run test:membership)
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { giftPerkLine, giveLine, giftPriceText, GIVE_HEADING } from '../../app/lib/membershipGifts.js';
import { FREE_GIFTS, giftPrice } from '../../app/lib/gifts.js';
import { GIFTS_LAUNCHED } from '../../app/lib/giftsLaunch.js';

const ROOT = new URL('../../', import.meta.url);
const src = (p) => readFileSync(new URL(p, ROOT), 'utf8');
const deckGiftLines = () => src('audit/membership-copy-deck.md').split('\n')
  .map((l) => /^>\s?(.*)\{\{gifts-launch\}\}\s*$/.exec(l)).filter(Boolean).map((m) => m[1].trim());

describe('unlaunched (explicit false): no gift line anywhere on the page', () => {
  test('GIFT-6: the switch is on (Ikenna, 25 Dec 2026)', () => assert.equal(GIFTS_LAUNCHED, true));
  test('the perk lines and Give a story are null when unlaunched', () => {
    for (const tier of ['free', 'gold', 'platinum']) assert.equal(giftPerkLine(tier, false), null);
    for (const c of ['gbp', 'usd', 'ngn']) assert.equal(giveLine(c, false), null);
  });
  test('by default (launched) they are the launched words', () => {
    for (const tier of ['free', 'gold', 'platinum']) assert.equal(giftPerkLine(tier), giftPerkLine(tier, true));
    for (const c of ['gbp', 'usd', 'ngn']) assert.equal(giveLine(c), giveLine(c, true));
  });
});

describe('after the launch: the words, from the allowance and the catalogue', () => {
  test('Gold two, Platinum five, in words, from FREE_GIFTS; Free has none', () => {
    assert.equal(giftPerkLine('gold', true), 'Two free gifts a month: any story in the archive, to anyone');
    assert.equal(giftPerkLine('platinum', true), 'Five free gifts a month: any story in the archive, to anyone');
    assert.equal(giftPerkLine('free', true), null);
    assert.deepEqual({ ...FREE_GIFTS }, { gold: 2, platinum: 5 }, 'the allowance moved: the words above follow it');
  });
  test('Give a story: the day pass price in the page’s currency, £1, $1.49, ₦300', () => {
    assert.equal(GIVE_HEADING, 'Give a story');
    assert.equal(giveLine('gbp', true), 'Send a story from the archive to someone for £1. Whoever accepts it first keeps it for good.');
    assert.equal(giveLine('usd', true), 'Send a story from the archive to someone for $1.49. Whoever accepts it first keeps it for good.');
    assert.equal(giveLine('ngn', true), 'Send a story from the archive to someone for ₦300. Whoever accepts it first keeps it for good.');
    for (const c of ['gbp', 'usd', 'ngn']) assert.ok(giftPrice(c), `giftPrice(${c})`);
    assert.equal(giftPriceText('eur'), '£1', 'an unknown currency falls back to pounds');
  });
  test('the deck’s {{gifts-launch}} lines are exactly what the page prints once launched (pounds)', () => {
    assert.deepEqual(deckGiftLines(), [
      giftPerkLine('gold', true), giftPerkLine('platinum', true), GIVE_HEADING, giveLine('gbp', true),
    ]);
  });
});

describe('the page asks the helper, and nothing else', () => {
  // code only: comments may name what was removed
  const page = src('app/membership/page.js').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
  test('the free-gifts lines are computed, never literal', () => {
    assert.match(page, /p === GIFTS \? giftPerkLine\(t\)/);
    assert.match(page, /filter\(\(p\) => p !== GIFTS \|\| giftPerkLine\(t\)\)/);
    assert.doesNotMatch(page, /free gifts a month/, 'a gift line was pasted into the page');
  });
  test('Give a story is drawn only from giveLine(currency), its price in lining figures (ruling 45)', () => {
    assert.match(page, /\{giveLine\(currency\) && \(/);
    assert.match(page, /<Priced text=\{giveLine\(currency\)\} price=\{giftPriceText\(currency\)\} \/>/);
    assert.doesNotMatch(page, /someone for £1/);
  });
  test('the four unbuilt perks and every dated clause are gone (rulings 33–36)', () => {
    for (const s of ['Island Games', 'Gold mark', 'Platinum mark', 'First word on what we publish next', 'from October', 'from November', 'hundred and sixty']) {
      assert.ok(!page.includes(s), `${s} is still in the page`);
    }
    assert.match(page, /<>The <em>Calvary Scribblings Series<\/em><\/>/);
  });
});
