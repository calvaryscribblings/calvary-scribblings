// BAR-1 — the site bar holds the top of the screen. The pure and source halves; the replayed
// iPhone half (WebKit, /public-library, every state) is tests/storybar/bar-1.spec.mjs.
//
//   node --test tests/ci/bar-1.test.mjs
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { barView, initialBar, viewportShift, isZoomed, nextBar, VIEWPORT_TOLERANCE_PX } from '../../app/lib/storyBar.js';

const code = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const sample = (y, vv) => ({ y, maxY: 10000, h: 874, vv });

describe('BAR-1 · follow the glass at scale 1, hide only when zoomed', () => {
  test('the shift is the visual viewport\'s offsetTop, EITHER sign, past the tolerance; zoomed → 0', () => {
    assert.equal(viewportShift(null), 0);
    assert.equal(viewportShift({ offsetTop: 0, scale: 1 }), 0);
    assert.equal(viewportShift({ offsetTop: VIEWPORT_TOLERANCE_PX, scale: 1 }), 0);
    assert.equal(viewportShift({ offsetTop: -VIEWPORT_TOLERANCE_PX, scale: 1 }), 0);
    assert.equal(viewportShift({ offsetTop: 280, scale: 1 }), 280, 'the keyboard\'s pan');
    assert.equal(viewportShift({ offsetTop: -240, scale: 1 }), -240, 'Ikenna\'s 28 Nov shape: layout top 240 below the glass');
    assert.equal(viewportShift({ offsetTop: 300, scale: 1.8 }), 0, 'zoomed: hidden, not followed');
    assert.equal(isZoomed({ offsetTop: 0, scale: 1.01 }), false);
    assert.equal(isZoomed({ offsetTop: 0, scale: 1.02 }), true);
  });
  test('28 Nov, the site bar: a negative offset at scale 1 used to read as "agree" and paint the bar 240 down; now, once settled, it is shown AND translated back', () => {
    const vv = { offsetTop: -240, scale: 1 };
    const v = barView(barView(initialBar(), { ...sample(900, vv), now: 0 }), { ...sample(900, vv), now: 150 });
    assert.equal(v.view, 'shown');
    assert.equal(v.shift, -240);
    // On the glass: (layout top + shift − offsetTop) × scale = (0 − 240 + 240) × 1 = 0.
    assert.equal((0 + v.shift - (-240)) * 1, 0);
  });
  test('the story bar keeps its scroll-hide under a shift, and the shift is carried in both states', () => {
    const vv = { offsetTop: 200, scale: 1 };
    let s = barView(initialBar(), { ...sample(0, vv), now: 0 }, true);
    s = barView(s, { ...sample(0, vv), now: 200 }, true);
    assert.deepEqual([s.view, s.shift], ['shown', 200]);
    s = barView(s, { ...sample(400, vv), now: 300 }, true);
    s = barView(s, { ...sample(440, vv), now: 400 }, true);
    assert.deepEqual([s.view, s.shift], ['hidden', 200]);
    const z = barView(s, { ...sample(440, { offsetTop: 200, scale: 2 }), now: 500 }, true);
    assert.deepEqual([z.view, z.shift], ['apart', 0]);
    assert.equal(nextBar(initialBar(), { y: 0, maxY: 1000, h: 800, vv }).apart, false);
  });
});

describe('BAR-1 · the guard re-reads on every event that can move a viewport', () => {
  const h = code('app/components/useBarGuard.js');
  test('pageshow, focusin, focusout, orientationchange, visibilitychange, popstate — and a settle burst after each', () => {
    assert.match(h, /SETTLE_EVENTS = Object\.freeze\(\['pageshow', 'focusin', 'focusout', 'orientationchange', 'visibilitychange', 'popstate'\]\)/);
    assert.match(h, /for \(const ev of SETTLE_EVENTS\) \(ev === 'visibilitychange' \? document : window\)\.addEventListener\(ev, onSettle\)/);
    assert.match(h, /REREAD_MS = Object\.freeze\(\[60, 180, 400, 800, 1500\]\)/);
    assert.match(h, /timers = REREAD_MS\.map\(\(ms\) => setTimeout\(readNow, ms\)\)/);
    assert.match(h, /const readNow = \(\) => \{ if \(raf\) \{ cancelAnimationFrame\(raf\); raf = 0; \} read\(\); \};/);
    assert.match(h, /read\(\);\n\s*settle\(\);/, 'and on mount');
  });
  test('it writes the follow as `translate` (composes with the story bar\'s transform; never transitioned)', () => {
    assert.match(h, /el\.style\.translate = shift \? `0 \$\{shift\}px` : ''/);
    assert.match(h, /let shiftWritten = Number\(el\.getAttribute\('data-shift'\)\) \|\| 0;/, 'a hold keeps the translate it had');
    // Each bar's OWN rule: nothing may transition the follow (a hamburger line's `all` is not the bar).
    for (const [f, sel] of [['app/components/StoryBar.js', '[data-story-bar] {'], ['app/components/Navbar.js', '.cs-nav {'], ['app/components/VerifyEmailBanner.js', '.cs-verify {']]) {
      const src = code(f);
      const at = src.indexOf(sel);
      assert.ok(at >= 0, `${f}: ${sel}`);
      const rule = src.slice(at, src.indexOf('}', at));
      assert.doesNotMatch(rule, /transition:[^;]*\b(all|translate)\b/, `${f}: nothing may transition the follow`);
    }
  });
  test('the visualViewport is re-read after a bfcache restore, never cached for the hook\'s life', () => {
    assert.match(h, /const vvNow = \(\) => window\.visualViewport \|\| null;/);
    assert.match(h, /const onSettle = \(\) => \{ bindVv\(\); settle\(\); \};/);
  });
});

describe('BAR-1 · the site bar\'s only ancestors are <body> and <html>', () => {
  const n = code('app/components/Navbar.js');
  test('after hydration it renders through a portal into ONE host, <body>\'s first child, display: contents', () => {
    assert.match(n, /return host \? createPortal\(tree, host\) : tree;/);
    assert.match(n, /const host = useSyncExternalStore\(noSubscribe, barHost, noHost\);/);
    assert.match(n, /h\.style\.display = 'contents';/);
    assert.match(n, /document\.body\.insertBefore\(h, document\.body\.firstChild\);/);
  });
  test('the guard and the readout re-attach when the bar moves', () => {
    assert.match(n, /useViewportGuard\(navRef, \{ hold: menuOpen, rev: host \? 1 : 0 \}\)/);
    assert.match(n, /useBarReadout\(navRef, host \? 1 : 0\)/);
    assert.match(code('app/components/useBarGuard.js'), /\}, \[ref, hideOnScroll, hold, rev\]\);/);
  });
});

describe('BAR-1 · the readout catches it next time', () => {
  const r = code('app/components/BarReadout.js');
  const g = code('app/components/useBarGuard.js');
  test('BAR-1 go: founders RECORD on every visit; ?debug=bar is live, ?debug=bar-off is off, for the session; founder-gated first', () => {
    assert.match(g, /BAR_DEBUG_KEY = 'cs_debug_bar'/);
    assert.match(g, /if \(q === 'bar-off'\) sessionStorage\.setItem\(BAR_DEBUG_KEY, 'off'\);/);
    assert.match(g, /if \(q === 'bar'\) sessionStorage\.setItem\(BAR_DEBUG_KEY, '1'\);/);
    assert.match(g, /return v === '1' \? 'live' : v === 'off' \? 'off' : 'record';/);
    assert.match(g, /if \(!el \|\| !isFounder\(uid\)\) return undefined;\n\s*const mode = barDebugMode\(\);\n\s*if \(mode === 'off'\) return undefined;/);
    assert.match(g, /m\.mountBarReadout\(el, \{ live: mode === 'live' \}\)/);
  });
  test('BAR-1 go: record mode draws nothing until frozen; a tap clears it; 600ms is the chosen hold; ANCESTOR is instant', () => {
    assert.match(code('app/lib/barFreeze.js'), /export const TRIGGER_HOLD_MS = 600;/);
    assert.match(r, /const show = liveMode \|\| !!frozen;/);
    assert.match(r, /box\.style\.pointerEvents = frozen \? 'auto' : 'none';/);
    assert.match(r, /box\.addEventListener\('click', clear\);/);
    assert.match(code('app/lib/barFreeze.js'), /h\.trigger === 'ANCESTOR' \|\| now - h\.since >= TRIGGER_HOLD_MS/);
    assert.match(r, /const step = holdTrigger\(held, seen, now\);/);
    assert.match(r, /if \(trigger && !frozen && !quiet\)/);
  });
  test('it keeps the last 4 seconds across client-side navigation, and freezes into sessionStorage', () => {
    assert.match(r, /export const LOG_MS = 4000;/);
    assert.match(r, /if \(!window\.__csBarLog\) window\.__csBarLog = \{ samples: \[\], events: \[\] \};/);
    assert.match(r, /sessionStorage\.setItem\(FROZEN_KEY, JSON\.stringify\(frozen\)\)/);
    assert.match(r, /'pageshow', 'pagehide', 'focusin', 'focusout', 'focus', 'blur', 'orientationchange', 'visibilitychange', 'popstate', 'resize'/);
  });
  test('the freeze triggers: off the glass (below the top), following, a short view with no field', async () => {
    const { freezeTrigger } = await import('../../app/lib/barFreeze.js');
    const ok = { painted: true, state: 'shown', screenTop: 0, shift: 0, zoomed: false, field: false, page: true, vvH: 874, innerH: 874 };
    assert.equal(freezeTrigger(ok), null);
    assert.equal(freezeTrigger({ ...ok, screenTop: 240 }), 'OFF-GLASS');
    assert.equal(freezeTrigger({ ...ok, screenTop: -30 }), null, 'a story bar mid-slide is not off the glass');
    assert.equal(freezeTrigger({ ...ok, state: 'apart', painted: false, screenTop: 240 }), null);
    assert.equal(freezeTrigger({ ...ok, shift: -240 }), 'FOLLOWING');
    assert.equal(freezeTrigger({ ...ok, vvH: 600 }), 'SHORT VIEW');
    assert.equal(freezeTrigger({ ...ok, vvH: 600, field: true }), null, 'the keyboard is up: short is right');
  });
});

// ── BAR-1 GO: FOLLOW ONLY A SETTLED OFFSET ──────────────────────────────────────────────────────
// Written before the rule, and watched failing on 771ee531 (which followed any offset at once).
describe('BAR-1 go · a bar follows only a settled offset: no field, still for 150ms, not overscrolled', async () => {
  const { FOLLOW_SETTLE_MS } = await import('../../app/lib/storyBar.js');
  const at = (s, y, vv, now, field = false, hideOnScroll = false) => barView(s, { y, maxY: 10000, h: 874, vv, now, field }, hideOnScroll);
  const stuck = (o) => ({ offsetTop: o, scale: 1 });
  test('150ms is the chosen settle time', () => assert.equal(FOLLOW_SETTLE_MS, 150));
  for (const hideOnScroll of [false, true]) {
    const bar = hideOnScroll ? 'story bar' : 'site bar';
    test(`${bar}: the stuck 240 offset after coming back from a story is followed once it has held for 150ms`, () => {
      let s = at(initialBar(), 900, stuck(-240), 1000, false, hideOnScroll);
      assert.equal(s.shift, 0, 'not on the first sample');
      s = at(s, 900, stuck(-240), 1000 + FOLLOW_SETTLE_MS - 1, false, hideOnScroll);
      assert.equal(s.shift, 0, 'not before 150ms');
      s = at(s, 900, stuck(-240), 1000 + FOLLOW_SETTLE_MS, false, hideOnScroll);
      assert.equal(s.shift, -240, 'followed');
      assert.notEqual(s.view, 'apart');
    });
    test(`${bar}: typing while the keyboard pans never follows (a field has focus); W16 hides a panned bar`, () => {
      let s = at(initialBar(), 900, stuck(0), 0, true, hideOnScroll);
      for (let t = 0; t <= 2000; t += 100) {
        s = at(s, 900, stuck(280), t, true, hideOnScroll);
        assert.equal(s.shift, 0, `t=${t}`);
        assert.equal(s.view, 'apart', `t=${t}: W16's behaviour, hidden`);
      }
    });
    test(`${bar}: an offset that keeps moving never follows`, () => {
      let s = initialBar();
      for (let t = 0, o = 40; t <= 2000; t += 50, o += 7) { s = at(s, 900, stuck(o), t, false, hideOnScroll); assert.equal(s.shift, 0, `t=${t}`); }
    });
    test(`${bar}: a rubber band at the top and at the bottom never follows, however long it holds`, () => {
      let s = initialBar();
      for (let t = 0; t <= 1000; t += 50) { s = at(s, -60, stuck(-60), t, false, hideOnScroll); assert.equal(s.shift, 0, `top t=${t}`); }
      s = initialBar();
      for (let t = 0; t <= 1000; t += 50) { s = at(s, 10000 + 80, stuck(40), t, false, hideOnScroll); assert.equal(s.shift, 0, `bottom t=${t}`); }
    });
    test(`${bar}: when the field loses focus with the offset still there, it follows 150ms AFTER focus leaves`, () => {
      let s = at(initialBar(), 900, stuck(120), 0, true, hideOnScroll);
      s = at(s, 900, stuck(120), 500, true, hideOnScroll);
      assert.equal(s.shift, 0);
      s = at(s, 900, stuck(120), 600, false, hideOnScroll);
      assert.equal(s.shift, 0, 'the clock starts when the bar may follow, not when the offset appeared');
      s = at(s, 900, stuck(120), 600 + FOLLOW_SETTLE_MS, false, hideOnScroll);
      assert.equal(s.shift, 120);
    });
    test(`${bar}: a rubber band ending — the scroll comes back before the offset does — does not follow`, () => {
      let s = initialBar();
      for (let t = 0; t <= 800; t += 50) s = at(s, -60, stuck(-60), t, false, hideOnScroll);
      s = at(s, 0, stuck(-60), 850, false, hideOnScroll);            // released: y is back, the offset not yet
      assert.equal(s.shift, 0, 'the 800ms it held were all overscrolled');
      s = at(s, 0, stuck(0), 900, false, hideOnScroll);              // and then the offset goes too
      assert.equal(s.shift, 0);
    });
    // BAR-1.2: the guard reads on EVENTS, not every 50ms. A held bounce gives one read as it begins and
    // the next only when the scroll comes back. The two tests above sampled densely, so the last
    // overscrolled sample was always within 150ms, and they passed on the code that followed at once.
    test(`${bar}: a held rubber band read only as it began and as the scroll came back does not follow (BAR-1.2)`, () => {
      let s = at(initialBar(), -60, stuck(-60), 0, false, hideOnScroll);
      s = at(s, 0, stuck(-60), 800, false, hideOnScroll);            // the next read: y is back, the offset not yet
      assert.equal(s.shift, 0, 'none of the 800ms counts: they were overscrolled');
      assert.equal(s.waitMs, FOLLOW_SETTLE_MS, 'the clock starts now');
      s = at(s, 0, stuck(0), 806, false, hideOnScroll);
      assert.equal(s.shift, 0);
      s = at(initialBar(), 10000 + 80, stuck(40), 0, false, hideOnScroll);
      s = at(s, 10000, stuck(40), 800, false, hideOnScroll);
      assert.equal(s.shift, 0, 'bottom');
    });
    test(`${bar}: a field focused for 600ms, read only then and when focus leaves, waits 150ms from focus leaving (BAR-1.2)`, () => {
      let s = at(initialBar(), 900, stuck(120), 0, true, hideOnScroll);
      s = at(s, 900, stuck(120), 600, false, hideOnScroll);
      assert.equal(s.shift, 0);
      s = at(s, 900, stuck(120), 600 + FOLLOW_SETTLE_MS - 1, false, hideOnScroll);
      assert.equal(s.shift, 0);
      s = at(s, 900, stuck(120), 600 + FOLLOW_SETTLE_MS, false, hideOnScroll);
      assert.equal(s.shift, 120);
    });
  }
  test('the guard schedules its own re-read for when an offset will have settled', () => {
    const s = at(initialBar(), 900, stuck(-240), 1000);
    assert.equal(s.waitMs, FOLLOW_SETTLE_MS);
    const h = code('app/components/useBarGuard.js');
    assert.match(h, /if \(s\.waitMs > 0\) \{ clearTimeout\(settleTimer\); settleTimer = setTimeout\(readNow, s\.waitMs \+ 16\); \}/);
    assert.match(h, /now: performance\.now\(\), field: isField\(document\.activeElement\)/);
  });
});

describe('BAR-1 go · re-attaching does not drop a follow (the drawer closing)', () => {
  test('a guard that re-attaches to a bar already following an offset counts that offset as settled', () => {
    const h = code('app/components/useBarGuard.js');
    assert.match(h, /const had = Number\(el\.getAttribute\('data-shift'\)\) \|\| 0;\n\s*if \(had\) s = \{ \.\.\.s, off: had, offSince: -Infinity \};/);
    const s = barView({ ...initialBar(), off: -240, offSince: -Infinity }, { y: 900, maxY: 10000, h: 874, vv: { offsetTop: -240, scale: 1 }, now: 5 });
    assert.equal(s.shift, -240);
  });
});

// ── BAR-1.1: THE RECORDER'S FALSE ALARM ─────────────────────────────────────────────────────────
// Ikenna's panel froze twice (28 Nov, 18:05:13 and 18:38:34, /stories/spotlight-rosemary-okafor…) on
// SHORT VIEW while he tapped Safari's address bar to copy the link: Safari's own keyboard shrank the
// visual viewport (666 → 395.3 with the app banner; 714 → 443) with no field on the page focused. The
// bar was on the glass throughout (shown, barScr 0.0, shift 0). SHORT VIEW now needs the PAGE to have
// focus (document.hasFocus()). The readings below are rebuilt from the figures of those two records;
// they did not carry a focus column, so `page: false` during the address-bar edit is the hypothesis
// the new column will confirm or refute on his phone (docs/BAR-1-BAR-ON-THE-GLASS.md).
describe('BAR-1.1 · SHORT VIEW freezes only when the page itself has focus', async () => {
  const { freezeTrigger, holdTrigger, TRIGGER_HOLD_MS } = await import('../../app/lib/barFreeze.js');
  const base = { painted: true, state: 'shown', screenTop: 0, shift: 0, zoomed: false, field: false, page: true };
  // Run readings (one per 16ms frame) through the same two functions the recorder runs; the first freeze.
  const replay = (readings) => {
    let held = null;
    for (const r of readings) {
      const step = holdTrigger(held, freezeTrigger(r), r.t);
      held = step.held;
      if (step.trigger) return { trigger: step.trigger, t: r.t };
    }
    return null;
  };
  const frames = (from, to, x) => { const out = []; for (let t = from; t < to; t += 16) out.push({ ...base, t, ...x }); return out; };
  const ikenna = (innerH, shortH) => [
    ...frames(0, 1000, { innerH, vvH: innerH }),                       // reading the story
    ...frames(1000, 6000, { innerH, vvH: shortH, page: false }),       // address bar tapped: Safari's keyboard, the page blurred
    ...frames(6000, 7000, { innerH, vvH: innerH }),                    // dismissed: focus back, view back
  ];

  test('600ms is still the hold', () => assert.equal(TRIGGER_HOLD_MS, 600));
  test('18:05:13 replayed (app banner showing, vvH 666 → 395.3): no freeze', () => {
    assert.equal(replay(ikenna(666, 395.3)), null);
  });
  test('18:38:34 replayed (vvH 714 → 443, no field, bar on the glass): no freeze', () => {
    assert.equal(replay(ikenna(714, 443)), null);
  });
  test('a short view that outlives a page field\'s keyboard freezes, 600ms after the field lets go', () => {
    const hit = replay([
      ...frames(0, 500, { innerH: 714, vvH: 714 }),
      ...frames(500, 3000, { innerH: 714, vvH: 443, field: true }),     // typing: short is right
      ...frames(3000, 5000, { innerH: 714, vvH: 443 }),                 // field blurred, page focused, view never came back
    ]);
    assert.equal(hit?.trigger, 'SHORT VIEW');
    assert.ok(hit.t >= 3000 + TRIGGER_HOLD_MS && hit.t < 3000 + TRIGGER_HOLD_MS + 32, `froze at ${hit.t}`);
  });
  test('a short view still there after the address bar is dismissed freezes, 600ms after the page has focus back', () => {
    const hit = replay([
      ...frames(0, 500, { innerH: 714, vvH: 714 }),
      ...frames(500, 4000, { innerH: 714, vvH: 443, page: false }),     // address bar: nothing may freeze
      ...frames(4000, 6000, { innerH: 714, vvH: 443 }),                 // dismissed, focus back, view still short
    ]);
    assert.equal(hit?.trigger, 'SHORT VIEW');
    assert.ok(hit.t >= 4000 + TRIGGER_HOLD_MS && hit.t < 4000 + TRIGGER_HOLD_MS + 32, `froze at ${hit.t}, not while the address bar held the keyboard`);
  });
  test('page focus gates SHORT VIEW only: a bar off the glass or followed freezes whatever has focus', () => {
    assert.equal(freezeTrigger({ ...base, innerH: 714, vvH: 714, page: false, screenTop: 240 }), 'OFF-GLASS');
    assert.equal(freezeTrigger({ ...base, innerH: 714, vvH: 714, page: false, shift: -240 }), 'FOLLOWING');
  });
  test('the recorder reads document.hasFocus() into every reading, the record keeps it, and window focus / blur are logged', () => {
    const r = code('app/components/BarReadout.js');
    assert.match(r, /const page = document\.hasFocus\(\);/);
    assert.match(r, /zoomed, field, page,/);
    assert.match(r, /x\.page \? 'P' : '-'/);
    assert.match(r, /'focus', 'blur'/);
    assert.match(r, /from '\.\.\/lib\/barFreeze'/);
  });
});
