// GREEN-1 — THE SHELF'S COMPOSITING RATCHET, ON A FIXED CATALOGUE.
//
//   npm run test:layers    (database + auth emulators, `next dev` with NEXT_PUBLIC_FB_EMULATOR=1)
//
// R20 put a ceiling of 260 composited layers on a full shelf, measured on the LIVE shop. On
// 3 Dec 2026 four books were published and the count went to 262: CI went red because the shop
// grew, which is the product working, not a regression. So the ratchet moved here (it was the
// `compositing` block of payload.spec.mjs) and it is now two ceilings, neither of which a new
// book can trip:
//
//   PER BOOK    the layers inside each book's shelf entry: its 3D board (.bb-persp) and the row
//               under it, each book measured on its own.
//               This is the number a real regression moves: a transform, filter or will-change
//               added inside BoundBook adds layers to EVERY board.
//   THE REST    the layers outside every board: the page's own chrome. Fixed, whatever the
//               catalogue holds.
//
// The total ceiling is derived, never typed: books × PER_BOARD_MAX + PAGE_MAX. Publishing a
// book adds one book's allowance to the ceiling along with the book.
//
// The catalogue is tests/bookstore/layers-fixture.mjs, written into the emulator. Nothing here
// reads or writes production: the admin SDK talks to 127.0.0.1 with no credential, and the
// page's Firebase client is pointed at the emulators by the fence in app/lib/firebase.js.
//
// HOW A LAYER IS ATTRIBUTED. The compositor's own layer tree (CDP LayerTree, not CSS inference)
// gives each layer the DOM node that owns it, when there is one. A layer whose node sits inside
// a .shelf-entry belongs to that book; every other layer, node or not, is the page's. Nothing is
// divided or estimated.
import { test, expect } from '@playwright/test';
import { getDatabase } from 'firebase-admin/database';
import { adminApp, closeApp } from '../series/harness.mjs';
import { catalogue, COVER_PATH, COVER_PNG } from './layers-fixture.mjs';

// ── THE CEILINGS ────────────────────────────────────────────────────────────────────────────
//
// Measured 3 Dec 2026 (GREEN-1), next 16.4.6, Chromium, on this fixture, at 390 and 1280, with
// 8 and with 20 books — the same at all four:
//
//   per book    8 = 7 inside the 3D board (preserve-3d parent, hidden backfaces, translateZ
//                   children) + 1 for the readers row under it (div.rd-row)
//   the page   12, whatever the number of books
//
// PER BOOK IS A RATCHET: the measured 8, no margin. The count is exact here (a fixed catalogue,
// a pinned Chromium, layers attributed rather than estimated), so ONE layer added to every book
// is the regression and it fails. Fewer is welcome; lower the number when it happens.
// THE PAGE: the measured 12 plus 4, for chrome that other rounds own (the nav, the tab bar).
// Change either only with a new measurement in the commit that changes it.
const PER_BOARD_MAX = 8;
const PAGE_MAX = 16;
// The total, for any shelf: books × PER_BOARD_MAX + PAGE_MAX (8n + 16). Never a fixed number.

// Two catalogue sizes, so "the ceiling follows the shelf" is proven, not asserted: the per-board
// cost must be the same at both, and the page's share must not grow with the books.
const SIZES = [8, 20];
const PROD_DB = /firebasedatabase\.app|firebaseio\.com/;
const VIEWPORTS = [
  { name: '390 handset', width: 390, height: 844 },
  { name: '1280 laptop', width: 1280, height: 900 },
];

let app;
let db;
test.beforeAll(async () => { app = adminApp('layers-fixture'); db = getDatabase(app); });
test.afterAll(async () => { if (app) await closeApp(app); });

async function seed(count, origin) {
  for (const node of ['bookstore_titles', 'bookstore_publishers', 'bookstore_sections', 'bookstore_signals', 'bookstore_genres']) {
    await db.ref(node).set(null);
  }
  await db.ref().update(catalogue(count, origin));
}

async function openShelf(page, count) {
  await page.addInitScript(() => {
    try {
      localStorage.setItem('cs_cookie_consent', 'accepted');
      localStorage.setItem('cs_bookstore_gate_v1', '1');
      localStorage.setItem('cs_bookstore_currency', 'gbp');
    } catch { /* private mode */ }
  });
  await page.route('**/api/bookstore/region', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"country":"GB"}' }));
  await page.route(`**${COVER_PATH}*`, (r) => r.fulfill({ status: 200, contentType: 'image/png', body: COVER_PNG }));
  // The emulator fence must be ON, or nothing is measured: the hook below exists only in
  // emulator mode (app/lib/firebase.js), so a page talking to production fails here rather than
  // measure the live shelf. The database's HTTP paths (long-poll, REST) to production are aborted
  // as well. The socket is NOT routed here: only tests/live/firewall.mjs may guard a production
  // socket (W17; tests/ci/w17-live-safety.test.mjs), and this suite never signs in or writes.
  await page.route(PROD_DB, (r) => r.abort());
  await page.goto('/bookstore');
  await page.waitForFunction(() => !!window.__FB_EMULATOR_SIGNIN__, null, { timeout: 90000 });
  await expect(page.locator('.shelf-entry .entry-title').first()).toBeVisible({ timeout: 90000 });
  // Every fixture book is on the shelf before anything is counted: a ratchet measured on a
  // half-drawn shelf would pass for the wrong reason.
  await expect.poll(() => page.locator('.shelf-entry .bb-persp').count(), { timeout: 30000 }).toBe(count);
  await page.waitForTimeout(2500);
}

/**
 * The layer tree, attributed: { total, page, boards: [n per board], unattributed }.
 * A missing tree THROWS: a ceiling met because nothing was measured is the defect this guards.
 */
async function attributedLayers(context, page) {
  const cdp = await context.newCDPSession(page);
  let settle;
  const tree = new Promise((resolve) => { settle = resolve; });
  cdp.on('LayerTree.layerTreeDidChange', (e) => { if (e.layers) settle(e.layers); });
  await cdp.send('DOM.enable');
  await cdp.send('DOM.getDocument', { depth: -1 });
  await cdp.send('LayerTree.enable');
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const layers = await Promise.race([tree, new Promise((_, rej) => setTimeout(() => rej(new Error('no layer tree within 15s')), 15000))]);
  if (!layers.length) throw new Error('the layer tree came back empty');

  // Mark every board with its index, then ask each layer's node which board (if any) it is in.
  await page.evaluate(() => {
    document.querySelectorAll('.shelf-entry').forEach((b, i) => b.setAttribute('data-layers-board', String(i)));
  });
  const boardCount = await page.locator('[data-layers-board]').count();
  const boards = new Array(boardCount).fill(0);
  let pageLayers = 0;
  let unattributed = 0;
  let outside = 0;        // layers in a book's entry but outside its 3D board (diagnostic)
  let outsideWhat = null;
  for (const l of layers) {
    if (!l.backendNodeId) { pageLayers++; unattributed++; continue; }
    let idx = -1;
    try {
      const { object } = await cdp.send('DOM.resolveNode', { backendNodeId: l.backendNodeId });
      const { result } = await cdp.send('Runtime.callFunctionOn', {
        objectId: object.objectId,
        functionDeclaration: 'function(){var e=this.nodeType===1?this:this.parentElement;var b=e&&e.closest?e.closest("[data-layers-board]"):null;if(!b)return -1;var inBoard=!!e.closest(".bb-persp");return Number(b.getAttribute("data-layers-board"))*2+(inBoard?0:1)}',
        returnByValue: true,
      });
      idx = result.value;
    } catch { idx = -1; }
    if (idx >= 0) { boards[idx >> 1]++; if (idx & 1) { outside++; if (!outsideWhat) outsideWhat = await describe(cdp, l.backendNodeId); } } else pageLayers++;
  }
  await cdp.send('LayerTree.disable');
  await cdp.detach();
  return { total: layers.length, page: pageLayers, boards, unattributed, outsidePerBook: boardCount ? outside / boardCount : 0, outsideWhat };
}

async function describe(cdp, backendNodeId) {
  try {
    const { node } = await cdp.send('DOM.describeNode', { backendNodeId });
    const cls = (node.attributes || []).reduce((acc, v, i, a) => (a[i - 1] === 'class' ? v : acc), '');
    return `${node.nodeName.toLowerCase()}${cls ? '.' + cls.trim().split(/\s+/).join('.') : ''}`;
  } catch { return '?'; }
}

function judge(m) {
  const n = m.boards.length;
  const worst = Math.max(...m.boards);
  return { n, worst, ceiling: n * PER_BOARD_MAX + PAGE_MAX };
}

// ═════════════════════════════════════════════════════════════════════════════════════════
test.describe('compositing, on a fixed catalogue', () => {
  for (const vp of VIEWPORTS) {
    test(`${vp.name}: each board and the page stay under their ceilings, at ${SIZES.join(' and ')} books`, async ({ browser }) => {
      const seen = [];
      for (const size of SIZES) {
        const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, serviceWorkers: 'block' });
        const page = await context.newPage();
        await seed(size, new URL(test.info().project.use.baseURL).origin);
        await openShelf(page, size);
        const m = await attributedLayers(context, page);
        const j = judge(m);
        console.log(`[layers] ${vp.name} · ${size} books: total ${m.total}, page ${m.page} (≤ ${PAGE_MAX}), per book ${[...new Set(m.boards)].join('/')} (≤ ${PER_BOARD_MAX}; ${m.outsidePerBook} outside the 3D board: ${m.outsideWhat}), unattributed ${m.unattributed}, ceiling ${j.ceiling}`);
        expect(j.n, 'the shelf did not draw every fixture book').toBe(size);
        for (const [i, c] of m.boards.entries()) {
          expect(c, `board ${i + 1} composited ${c} layers, over the per-board ceiling of ${PER_BOARD_MAX}. `
            + 'A jump usually means a new promoted element inside BoundBook: a transform, filter or will-change on the board.')
            .toBeLessThanOrEqual(PER_BOARD_MAX);
        }
        expect(m.page, `the page outside the boards composited ${m.page} layers, over ${PAGE_MAX}`).toBeLessThanOrEqual(PAGE_MAX);
        expect(m.total).toBeLessThanOrEqual(j.ceiling);
        seen.push({ size, m });
        await context.close();
      }
      // The ceiling follows the shelf: every board costs the same at both sizes, and the page's
      // share does not grow with the catalogue.
      const [a, b] = seen;
      expect(new Set([...a.m.boards, ...b.m.boards]).size, 'a board costs differently on a bigger shelf').toBe(1);
      expect(b.m.page, 'the page grew with the catalogue — layers outside the boards depend on the books').toBe(a.m.page);
    });
  }

  // THE RATCHET CAN FAIL, PROVEN HERE: enough promoted elements to cross the ceiling by one,
  // added inside every board, must trip it on every book — and must be counted as the books',
  // never the page's. The count is derived from the ceiling, not typed. The source-level proof
  // (a real will-change in BoundBook's CSS) is tests/bookstore/layers-mutation.mjs.
  test('the per-board ceiling is a real ceiling — it trips when layers are added to the boards', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' });
    const page = await context.newPage();
    await seed(SIZES[0], new URL(test.info().project.use.baseURL).origin);
    await openShelf(page, SIZES[0]);
    const before = await attributedLayers(context, page);
    const cost = Math.max(...before.boards);
    const add = PER_BOARD_MAX - cost + 1;
    await page.evaluate((k) => {
      for (const persp of document.querySelectorAll('.shelf-entry .bb-persp')) {
        for (let i = 0; i < k; i++) {
          const d = document.createElement('div');
          d.style.cssText = 'position:absolute;inset:0;transform:translateZ(1px);will-change:transform;pointer-events:none';
          persp.appendChild(d);
        }
      }
    }, add);
    await page.waitForTimeout(1200);
    const after = await attributedLayers(context, page);
    console.log(`[layers] proof: per board ${cost} → ${Math.max(...after.boards)} after adding ${add} each (ceiling ${PER_BOARD_MAX})`);
    for (const c of after.boards) expect(c).toBeGreaterThan(PER_BOARD_MAX);
    expect(after.page, 'the injected layers were counted as the page, not the boards').toBe(before.page);
    await context.close();
  });
});
