// SHARE-1 — the covers job's own run (reconcile), over made-up records and an in-memory Storage and database.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { reconcile } from '../../scripts/covers/on-publish.mjs';
import { storiesInScope } from '../../scripts/covers/store.mjs';
import { renderShareCard } from '../../scripts/covers/share-card.mjs';

let db, stored, patches, hooks, drawn, said, broken;
const story = (over = {}) => ({ title: 'The Invented Tale', author: 'Ada Fixture', category: 'flash', trailerQuote: 'The tide keeps what the town forgets.', published: true, ...over });
const io = {
  putCover: async (dir) => { const at = (f) => `https://s.test/o/${encodeURIComponent(`${dir}/${f}`)}?t`; return { cover: at('cover.png'), coverSizes: { w360: at('w360.webp'), w720: at('w720.webp') } }; },
  putShare: async (path, jpeg) => { stored[path] = jpeg.length; return `https://s.test/o/${encodeURIComponent(path)}?t`; },
  patch: async (updates, label) => {
    if (broken === 'patch' || (broken === 'pictures patch' && label)) throw new Error('refused');
    patches.push(updates);
    for (const [k, v] of Object.entries(updates)) { const [node, slug, field] = k.split('/'); if (node !== 'cms_stories') continue; if (v === null) delete db[slug][field]; else db[slug][field] = v; }
  },
  body: async () => ({ content: '<p>Invented.</p>', extractedText: '' }),
  notify: async () => 0,
  rebuild: async (what) => { hooks.push(what); return 'fired'; },
  draw: async (r, png) => { if (broken === 'draw') throw new Error('no picture'); drawn.push(r.title); return renderShareCard(r, png); },
};
const run = (opts = {}) => { patches = []; hooks = []; drawn = []; said = []; return reconcile(storiesInScope(db, {}).stories, io, { apply: true, say: (l) => said.push(l), delay: 0, ...opts }); };
const share = (slug = 'tale') => db[slug].shareCard;
before(() => { stored = {}; });
const start = (records) => { db = records; stored = {}; broken = null; };

test('a new story, held for its cover: cover, picture and release in one patch, one rebuild', async () => {
  start({ tale: story({ published: false, coverHold: true }) });
  const n = await run();
  assert.equal(patches.length, 1);
  assert.equal(db.tale.published, true);
  assert.match(decodeURIComponent(share()), /\/share-cards\/tale\/[0-9a-f]{12}\.jpg\?/);
  assert.equal(Object.keys(patches[0]).filter((k) => /shareCard/.test(JSON.stringify([k, patches[0][k]]))).join(), 'cms_stories/tale/shareCard');   // the index hasn't got it
  assert.deepEqual([n.flipped, n.wentLive, n.pictures, n.pictureFailed, hooks.length], [1, 1, 1, 0, 1]);

  // a quiet run: nothing drawn, stored, written or rebuilt
  const kept = Object.keys(stored).length, q = await run();
  assert.deepEqual([drawn, patches, hooks, Object.keys(stored).length, q.current, q.pictureStale], [[], [], [], kept, 1, 0]);

  // a changed quote: the picture alone, one patch, one rebuild
  const was = share(), cover = db.tale.cover;
  db.tale.trailerQuote = 'The town forgets what the tide keeps.';
  await run();
  assert.notEqual(share(), was);
  assert.equal(db.tale.cover, cover);
  assert.deepEqual([patches.map(Object.keys), hooks.length], [[['cms_stories/tale/shareCard']], 1]);

  // a changed cover (its descriptor): both, together
  const then = share();
  db.tale.descriptorPending = 'tide. stone. salt.';
  await run();
  assert.notEqual(db.tale.cover, cover); assert.notEqual(share(), then);
  assert.equal(patches.length, 1); assert.ok('cms_stories/tale/cover' in patches[0] && 'cms_stories/tale/shareCard' in patches[0]);
  assert.equal(hooks.length, 1);
});
test('several live stories owed one: one patch and one rebuild between them', async () => {
  start({ a: story(), b: story({ title: 'Harbour', trailerQuote: '' }) });
  await run();                                                   // their covers, and pictures with them
  delete db.a.shareCard; delete db.b.shareCard;
  const n = await run();
  assert.deepEqual([Object.keys(patches[0]).sort(), patches.length, hooks.length, n.pictures], [['cms_stories/a/shareCard', 'cms_stories/b/shareCard'], 1, 1, 2]);
});
test('a picture that fails: the story still goes out with its cover, and the run counts it', async () => {
  start({ tale: story({ published: false, coverHold: true }) });
  broken = 'draw';
  const n = await run();
  assert.deepEqual([db.tale.published, 'coverHold' in db.tale, share(), n.failed, n.pictureFailed, hooks.length], [true, false, undefined, 0, 1, 1]);
  assert.ok(said.some((l) => /its shared-link picture failed/.test(l)));
  broken = null;
  assert.equal((await run()).pictures, 1);                         // the next run draws it
  // and one whose address the database refuses is counted, not called done
  delete db.tale.shareCard; broken = 'pictures patch';
  const r = await run();
  assert.deepEqual([r.pictures, r.pictureFailed, hooks.length], [0, 1, 0]);
});
test('a story that isn’t live gets a cover and no picture, and its name isn’t said', async () => {
  start({ 'the-quiet-one': story({ published: false, coverHold: true, publishAt: new Date(Date.now() + 86400000).toISOString() }), hidden: story({ published: false, hiddenAt: 1 }) });
  const n = await run();
  assert.equal(db['the-quiet-one'].published, false);
  assert.ok(db['the-quiet-one'].cover);
  assert.deepEqual([share('the-quiet-one'), drawn, stored, hooks, n.pictureStale], [undefined, [], {}, [], 0]);
  assert.ok(!said.join().includes('the-quiet-one'));
  assert.equal(db.hidden.cover, undefined);
  db['the-quiet-one'].published = true;                            // the clock lets it out: the next run draws it
  await run();
  assert.ok(share('the-quiet-one')); assert.equal(hooks.length, 1);
});
test('the picture’s lock moved: covers and releases carry on, no picture is drawn', async () => {
  start({ tale: story({ published: false, coverHold: true }) });
  await run({ drawPictures: false });
  assert.deepEqual([db.tale.published, share(), drawn], [true, undefined, []]);
});
test('a plan writes nothing', async () => {
  start({ tale: story() });
  const n = await reconcile(storiesInScope(db, {}).stories, null, { say: () => {} });
  assert.deepEqual([n.stale, n.pictureStale, n.flipped, n.pictures], [1, 1, 0, 0]);
});
