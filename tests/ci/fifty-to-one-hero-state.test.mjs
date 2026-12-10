// FTO-1 — the Fifty to One hero button follows the clock (app/lib/fiftyToOne.js).
//
//   node --test tests/ci/fifty-to-one-hero-state.test.mjs      (npm run test:ci)
//
// Every boundary, and the minute either side of it, in London time. Entries open at 00:00:00 on
// Tuesday 5 January 2027 and count until 23:59:59 on Monday 11 January (ruling 66), so the button
// reads "closed" from 00:00:00 on Tuesday 12 January. FTO-2.6 (rule 5.3): the switch's "closed",
// then the window's end, then the count and the latch, then the opening. Pure: no network, no database.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CAP, CLOSES_MS, HERO_BUTTON, OPENS_MS, REOPENED_LINE, entryState, heroState, inWindow } from '../../app/lib/fiftyToOne.js';
import { londonWallToUtcMs } from '../../app/lib/londonTime.js';

const at = (wall, extraMs = 0) => londonWallToUtcMs(wall) + extraMs;
const MINUTE = 60_000;

test('the window is 00:00 London on 5 January to 00:00 London on 12 January 2027', () => {
  // January is GMT, so London midnight is UTC midnight. Asserted independently of the helper.
  assert.equal(OPENS_MS, Date.UTC(2027, 0, 5, 0, 0, 0));
  assert.equal(CLOSES_MS, Date.UTC(2027, 0, 12, 0, 0, 0));
  assert.equal(CAP, 50);
});

test('before the opening: "Entries open Tuesday 5 January"', () => {
  for (const now of [Date.UTC(2026, 11, 10, 12), at('2027-01-04T23:58'), at('2027-01-04T23:59'), OPENS_MS - 1]) {
    assert.equal(heroState({ now }), 'soon', new Date(now).toISOString());
  }
});

test('the opening, and the minute after it', () => {
  assert.equal(heroState({ now: OPENS_MS - MINUTE }), 'soon');
  assert.equal(heroState({ now: OPENS_MS - 1 }), 'soon');
  assert.equal(heroState({ now: at('2027-01-05T00:00') }), 'open');
  assert.equal(heroState({ now: at('2027-01-05T00:01') }), 'open');
});

test('entries count until 23:59:59 on Monday 11 January (ruling 66)', () => {
  assert.equal(heroState({ now: at('2027-01-11T23:58') }), 'open');
  assert.equal(heroState({ now: at('2027-01-11T23:59') }), 'open');
  assert.equal(heroState({ now: at('2027-01-11T23:59', 59_999) }), 'open');
});

test('closed from 00:00:00 on Tuesday 12 January, and the minute after', () => {
  assert.equal(heroState({ now: CLOSES_MS - 1 }), 'open');
  assert.equal(heroState({ now: at('2027-01-12T00:00') }), 'closed');
  assert.equal(heroState({ now: at('2027-01-12T00:01') }), 'closed');
  assert.equal(heroState({ now: Date.UTC(2027, 3, 8) }), 'closed');
});

test('FTO-1 passes no count and no control, so only the clock acts', () => {
  assert.equal(heroState({ now: at('2027-01-08T12:00') }), 'open');
  assert.equal(heroState({ now: at('2027-01-08T12:00'), count: null, control: null }), 'open');
  assert.equal(heroState({ now: at('2027-01-08T12:00'), control: 'auto' }), 'open');
});

test('the count: 50 entries fill it, 49 do not', () => {
  const mid = at('2027-01-08T12:00');
  assert.equal(heroState({ now: mid, count: 49 }), 'open');
  assert.equal(heroState({ now: mid, count: 50 }), 'full');
  assert.equal(heroState({ now: mid, count: 51 }), 'full');
});

test('FTO-2.6 (rule 5.3): from 00:00 on 12 January the state is closed whatever the count', () => {
  assert.equal(heroState({ now: at('2027-01-11T23:59', 59_999), count: 50 }), 'full');
  assert.equal(heroState({ now: at('2027-01-12T00:00'), count: 50 }), 'closed');
  assert.equal(heroState({ now: at('2027-01-12T00:01'), count: 50 }), 'closed');
  assert.equal(heroState({ now: at('2027-01-12T00:00'), count: 49, latched: true }), 'closed');
});

test('FTO-2.6: the switch closes, and "open" is gone: a stored "open" acts as "auto"', () => {
  const mid = at('2027-01-08T12:00');
  assert.equal(heroState({ now: mid, control: 'closed' }), 'closed');
  assert.equal(heroState({ now: mid, count: 50, control: 'closed' }), 'closed');
  assert.equal(heroState({ now: OPENS_MS - MINUTE, control: 'closed' }), 'closed');
  // "open" no longer lifts the clock at either end
  assert.equal(heroState({ now: at('2027-01-12T09:00'), control: 'open' }), 'closed');
  assert.equal(heroState({ now: OPENS_MS - MINUTE, control: 'open' }), 'soon');
  assert.equal(heroState({ now: mid, control: 'open' }), heroState({ now: mid, control: 'auto' }));
  assert.equal(heroState({ now: mid, count: 50, control: 'open' }), 'full');
});

test('the window edges: 00:00 on 5 January, 23:59:59 on 11 January, 00:00 on 12 January', () => {
  assert.equal(inWindow(OPENS_MS - 1), false);
  assert.equal(inWindow(at('2027-01-05T00:00')), true);
  assert.equal(inWindow(at('2027-01-11T23:59', 59_999)), true);
  assert.equal(inWindow(at('2027-01-12T00:00')), false);
  assert.equal(inWindow(NaN), false);
});

test('the latch: after the 50th entry, closed until reopened by hand, even with a place free', () => {
  const mid = at('2027-01-08T12:00');
  assert.equal(heroState({ now: mid, count: 49, latched: true }), 'full');
  assert.equal(heroState({ now: mid, count: 49, latched: true, control: 'closed' }), 'closed');
  // the admin's reopen clears the latch: then the window decides
  assert.equal(heroState({ now: mid, count: 49, latched: false }), 'open');
  assert.equal(heroState({ now: at('2027-01-12T09:00'), count: 49, latched: false }), 'closed');
  // anything but true is not latched
  assert.equal(heroState({ now: mid, count: 49, latched: 'yes' }), 'open');
});

test('FTO-2.6: the reopen line is Ikenna’s words', () => {
  assert.equal(REOPENED_LINE, 'Entries have reopened to fill places that freed up.');
});

test('an unreadable clock shows the opening state, never "open"', () => {
  assert.equal(heroState({ now: NaN }), 'soon');
  assert.equal(heroState({}), 'soon');
});

test('the wording and the links are the mock part 2’s', () => {
  assert.deepEqual({ ...HERO_BUTTON.soon }, { label: 'Entries open Tuesday 5 January', href: '#enter' });
  assert.deepEqual({ ...HERO_BUTTON.open }, { label: 'Enter your novel', href: '#enter' });
  assert.deepEqual({ ...HERO_BUTTON.closed }, { label: 'Entries are closed', href: null });
  assert.deepEqual({ ...HERO_BUTTON.full }, { label: 'All 50 places are taken', href: null });
});

test('FTO-2.3: while the rules are unpublished, the public never sees "open", whatever the switch says', () => {
  const mid = at('2027-01-08T12:00');
  assert.equal(entryState({ now: mid }), 'soon');
  assert.equal(entryState({ now: mid, control: 'open' }), 'soon');
  assert.equal(entryState({ now: OPENS_MS - MINUTE, control: 'open' }), 'soon');
  assert.equal(entryState({ now: mid, rulesPublished: true }), 'open');
  // closed and full still show as they are
  assert.equal(entryState({ now: at('2027-01-12T00:00') }), 'closed');
  assert.equal(entryState({ now: mid, control: 'closed' }), 'closed');
  assert.equal(entryState({ now: mid, latched: true }), 'full');
  assert.equal(entryState({ now: mid, rulesPublished: 'yes' }), 'soon');
});
