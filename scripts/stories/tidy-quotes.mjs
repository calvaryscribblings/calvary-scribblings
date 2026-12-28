// SHARE-1.1 — seven stored trailer quotes, tidied as Ikenna approved on 28 Dec 2026. A one-off: once it has
// run, retire it (scripts/RETIRED-SCRIPTS.md).
//
//   node scripts/stories/tidy-quotes.mjs            # dry: each quote's ending, before and after
//   node scripts/stories/tidy-quotes.mjs --apply    # one update, through the guard, then read back
//
// It writes nothing at all unless every quote is stored as described and every index record keeps its fields.
import { openGuard } from '../safety/guard.mjs';
import { INDEX_PATH, buildIndexRecord, isIndexed } from '../../app/lib/storyIndex.js';
import { assertId } from '../../app/lib/ids.js';

// slug → the change, or null when the stored quote isn't as described
const cutNote = (ending) => (q) => { const at = q.indexOf('”'); return at > 0 && q.slice(0, at).endsWith(ending) ? q.slice(0, at) : null; };
const FIXES = {
  'puppy-love': cutNote('still had louvers.'),
  'lust-is-a-symphony-of-colours': cutNote('illuminates my world.'),
  'ladies-diaries': (q) => (/[’'”"]$/.test(q) ? q.replace(/[’'”"]$/, '').replace(/^[‘'“"]/, '') : null),
  'room-14': (q) => (/‘I know\.’$/.test(q) ? q.slice(0, -1) : null),
  // it opens on speech that closes mid-line and stores no last mark: with its own opening mark, the site adds none
  'release-the-footage-how-the-henry-nowak-case-became-an-international-debate': (q) => (/^[^‘'“"].*Henry Nowak$/s.test(q) ? `‘${q}.` : null),
  'murdoch-s-torment': (q) => (q.endsWith(',') ? q.slice(0, -1) : null),
  'mr-potential': (q) => (q.split('/').length === 2 && q.includes(' / ') ? q.replace(' / ', ' ') : null),
};
const tail = (q) => `…${String(q).split(' ').slice(-4).join(' ')}`;

const guard = await openGuard('tidy-quotes');
const updates = {}, wanted = {}, refused = [];
for (const [slug, fix] of Object.entries(FIXES)) {
  assertId('slug', slug);
  const [story, index] = await Promise.all([guard.get(`cms_stories/${slug}`), guard.get(`${INDEX_PATH}/${slug}`)]);
  const before = story?.trailerQuote, after = typeof before === 'string' ? fix(before) : null;
  if (after === null) { refused.push(`${slug}: not stored as described (${before ? tail(before) : 'no quote'})`); continue; }
  if (!isIndexed(story) || !index) { refused.push(`${slug}: it has no index record to keep in step`); continue; }
  const record = buildIndexRecord(slug, { ...story, trailerQuote: after });
  const lost = Object.keys(index).filter((k) => !(k in record));
  if (lost.length) { refused.push(`${slug}: the new index record would lose ${lost.join(', ')}`); continue; }
  const also = Object.keys(record).filter((k) => k !== 'trailerQuote' && JSON.stringify(index[k]) !== JSON.stringify(record[k]) && typeof record[k] !== 'object');
  console.log(`${slug}${after[0] === before[0] ? '' : '  (and a mark at the start)'}\n   before  ${tail(before)}\n   after   ${tail(after)}${also.length ? `\n   the index record also brings up to date: ${also.join(', ')}` : ''}`);
  updates[`cms_stories/${slug}/trailerQuote`] = after;
  updates[`${INDEX_PATH}/${slug}`] = record;
  wanted[slug] = after;
}
if (refused.length) {
  console.error(`\nREFUSED, nothing written:\n  ${refused.join('\n  ')}`);
  process.exit(1);
}
const { applied } = await guard.update(updates, { label: 'quotes' });
if (applied) {
  for (const [slug, q] of Object.entries(wanted)) {
    const now = await Promise.all([guard.get(`cms_stories/${slug}/trailerQuote`), guard.get(`${INDEX_PATH}/${slug}/trailerQuote`)]);
    if (now.some((v) => v !== q)) { console.error(`${slug}: read back different`); process.exit(1); }
  }
  console.log(`read back: ${Object.keys(wanted).length} quotes, the same in both places.`);
}
