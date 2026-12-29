// WORDS-1 — eleven stories' stored words, as Ikenna approved on 29 Dec 2026. A one-off: once it has run, retire
// it (scripts/RETIRED-SCRIPTS.md).
//
//   node scripts/stories/eleven-stories.mjs            # dry: each value, before and after
//   node scripts/stories/eleven-stories.mjs --apply    # one update, through the guard, then read back
//
// It writes nothing at all unless every value is stored as described and every index record keeps its fields.
import { openGuard } from '../safety/guard.mjs';
import { INDEX_PATH, buildIndexRecord, isIndexed } from '../../app/lib/storyIndex.js';
import { isReadableStory } from '../../app/lib/storyAccess.js';
import { assertId } from '../../app/lib/ids.js';
import { bodyText } from './check-quotes.mjs';

export const renamed = (from, to) => ({ field: 'author', to: (s) => (s.author === from ? to : null), sameAccountAs: to });
const paragraphs = (s) => [...String(s.content ?? '').matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/g)].map((m) => bodyText(m[1])).filter(Boolean);
const only = (list) => (list.length === 1 ? list[0] : null);

/** slug → the field, and its new value from the record, or null when it isn't as described. */
export const FIXES = {
  'the-ghost-at-the-dinning-table': { field: 'title', to: (s) => (String(s.title).split('Dinning').length === 2 ? s.title.replace('Dinning', 'Dining') : null) },
  'become-a-content-creator-the-step-by-step-guide': renamed('Ufedo Adaji', 'Ufedo-Ojo Adaji'),
  'in-your-20-s': renamed('Ufedo Adaji', 'Ufedo-Ojo Adaji'),
  'it-can-never-be-me': renamed('Ufedo Adaji', 'Ufedo-Ojo Adaji'),
  'may-nigeria-never-happen-to-you': renamed('Ufedo Adaji', 'Ufedo-Ojo Adaji'),
  'tilting-scales': renamed('Ufedo Adaji', 'Ufedo-Ojo Adaji'),
  'london-tube-strike': renamed('chioma nnenna', 'Chioma Okonkwo'),
  'netflix-harry-styles': renamed('chioma nnenna', 'Chioma Okonkwo'),
  'knicks-in-5': { field: 'trailerQuote', to: (s) => only(paragraphs(s).flatMap((p) => [...p.matchAll(/(?<![^\s])On Saturday night in San Antonio.*?[.!?](?=\s|$)/g)].map((m) => m[0]))) },
  'starmer-steps-down': { field: 'trailerQuote', to: (s) => paragraphs(s)[0]?.match(/^[^.!?]*?(paving the way[^.!?]*in a decade)\.(?=\s|$)/)?.[1] ?? null },
  'room-14': { field: 'trailerQuote', to: (s) => (/^We only .*‘I know\.$/s.test(s.trailerQuote) ? `‘${s.trailerQuote}’` : null) },
};
const show = (field, v) => (field !== 'trailerQuote' ? v : !v ? '(none)' : `${v.split(' ').slice(0, 2).join(' ')} … ${v.split(' ').slice(-4).join(' ')}`);

/** Every change, from the catalogue as it stands → { updates, wanted, refused, lines }. */
export function plan(stories, index) {
  const updates = {}, wanted = {}, refused = [], lines = [];
  for (const [slug, { field, to, sameAccountAs }] of Object.entries(FIXES)) {
    assertId('slug', slug);
    const story = stories[slug], after = story ? to(story) : null;
    if (after === null) { refused.push(`${slug}: ${field} is not as described`); continue; }
    if (sameAccountAs) {
      const theirs = new Set(Object.values(stories).filter((s) => s.author === sameAccountAs && isReadableStory(s)).map((s) => s.authorUid || ''));
      if (theirs.size !== 1 || !story.authorUid || !theirs.has(story.authorUid)) { refused.push(`${slug}: not on the account behind the other stories by ${sameAccountAs}`); continue; }
    }
    if (!isIndexed(story) || !index[slug]) { refused.push(`${slug}: it has no index record to keep in step`); continue; }
    const record = buildIndexRecord(slug, { ...story, [field]: after });
    const lost = Object.keys(index[slug]).filter((k) => !(k in record));
    if (lost.length) { refused.push(`${slug}: the new index record would lose ${lost.join(', ')}`); continue; }
    const canon = (v) => JSON.stringify(v, (_, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort()) : x));
    const also = Object.keys(record).filter((k) => k !== field && canon(index[slug][k]) !== canon(record[k]));
    lines.push(`${slug}  ${field}${sameAccountAs ? '  (same account: yes)' : ''}\n   before  ${show(field, story[field])}\n   after   ${show(field, after)}${also.length ? `\n   the index record also brings up to date: ${also.join(', ')}` : ''}`);
    updates[`cms_stories/${slug}/${field}`] = after;
    updates[`${INDEX_PATH}/${slug}`] = record;
    wanted[slug] = [field, after];
  }
  return { updates, wanted, refused, lines };
}

async function main() {
  const guard = await openGuard('eleven-stories');
  const { updates, wanted, refused, lines } = plan(await guard.get('cms_stories'), await guard.get(INDEX_PATH));
  console.log(lines.join('\n'));
  if (refused.length) { console.error(`\nREFUSED, nothing written:\n  ${refused.join('\n  ')}`); process.exit(1); }
  const { applied } = await guard.update(updates, { label: 'stored words' });
  if (!applied) return;
  for (const [slug, [field, v]] of Object.entries(wanted)) {
    const now = await Promise.all([guard.get(`cms_stories/${slug}/${field}`), guard.get(`${INDEX_PATH}/${slug}/${field}`)]);
    if (now.some((x) => x !== v)) { console.error(`${slug}: read back different`); process.exit(1); }
  }
  console.log(`read back: ${Object.keys(wanted).length} stories, the same in both places.`);
}
if (import.meta.url === `file://${process.argv[1]}`) await main();
