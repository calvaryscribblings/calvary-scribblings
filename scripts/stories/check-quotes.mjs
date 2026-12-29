// WORDS-1 — is every stored quote what the writer wrote? READ-ONLY: it reads the public catalogue and prints.
//
//   node scripts/stories/check-quotes.mjs
//
// The trailer quote is the largest thing on a shared link, so it has to be the story's own words. Three lists,
// over live stories only:
//   1. quotes that aren't in their story word for word, with up to six words of the quote from where it stops;
//   2. quotes whose quotation marks don't pair up;
//   3. accounts whose live stories carry more than one writer's name (never the uid).
// It never prints the story's own words. Nothing here is a verdict: a person reads the lists.
//
// Ignored, by ruling: tags, spacing, capitals, the kind of quote mark or dash, and any mark or stop at either end.
// "…" and "..." count as the same. Everything else inside the quote counts, commas included.
import { decodeEntities } from '../audit-folded-headings.mjs';
import { DB_URL } from '../safety/guard.mjs';
import { curl } from '../covers/share-card.mjs';
import { isReadableStory } from '../../app/lib/storyAccess.js';

const INLINE = /<\/?(?:em|strong|b|i|u|a|span|sup|sub|small|mark)\b[^>]*>/gi;

/** A story's body as text. A word broken by an inline tag stays one word; any other tag is a space. */
export const bodyText = (html) => decodeEntities(String(html ?? '').replace(/<!--[\s\S]*?-->/g, ' ').replace(INLINE, '').replace(/<[^>]+>/g, ' '))
  .replace(/\s+/g, ' ').trim();

/** Words and marks, each with where it starts. */
function tokens(text) {
  const plain = String(text ?? '').normalize('NFC').replace(/[\u00ad\u200b-\u200d\u2060\ufeff]/g, '');
  const list = [];
  for (const m of plain.matchAll(/[\p{L}\p{N}\p{M}]+|\.{3}|[-‐‑‒–—―−]+|[^\s\p{L}\p{N}\p{M}]/gu)) {
    const t = m[0], word = /^[\p{L}\p{N}]/u.test(t);
    list.push({ word, at: m.index, t: word ? t.toLowerCase() : /^[-‐‑‒–—―−]/.test(t) ? '-' : t === '…' ? '...' : /[‘’‚‛“”„‟«»‹›"'`´]/.test(t) ? "'" : t });
  }
  return { plain, list };
}

/** Null when the quote is in the text word for word, or up to six words of it from where it stops matching. */
export function stopsMatching(quote, text) {
  const { plain, list } = tokens(quote);
  const first = list.findIndex((x) => x.word);
  if (first < 0) return null;
  const want = list.slice(first, list.findLastIndex((x) => x.word) + 1);
  const have = tokens(text).list;
  let best = 0;
  for (let i = 0; i < have.length && best < want.length; i++) {
    let n = 0;
    while (n < want.length && have[i + n]?.t === want[n].t) n++;
    if (n > best) best = n;
  }
  return best === want.length ? null : plain.slice(want[best].at).trim().split(/\s+/).slice(0, 6).join(' ');
}

/** Do the quotation marks pair up? An apostrophe isn't a mark; a ’ that could be either is given the benefit. */
export function marksPair(quote) {
  const s = curl(quote), letter = (c) => /[\p{L}\p{N}]/u.test(c ?? '');
  const walk = (i, open) => {
    for (; i < s.length; i++) {
      const c = s[i];
      if (c === '“' || c === '‘') open = open + c;
      else if (c === '”') { if (open.at(-1) !== '“') return false; open = open.slice(0, -1); }
      else if (c === '’') {
        const before = letter(s[i - 1]), after = letter(s[i + 1]);
        if (before && after) continue;                                                  // don’t
        // ’twas, ’90s; the boys’ hats, droppin’ off
        const apostrophe = (!before && after) || (/[sn]/i.test(s[i - 1] ?? '') && /^\s+\S/.test(s.slice(i + 1)));
        const closes = open.at(-1) === '‘';
        if (apostrophe && closes) return walk(i + 1, open) || walk(i + 1, open.slice(0, -1));
        if (closes) open = open.slice(0, -1);
        else if (!apostrophe) return false;
      }
    }
    return open === '';
  };
  return walk(0, '');
}

/** [slug, record] pairs → the three lists. */
export function checkQuotes(stories) {
  const live = stories.filter(([, s]) => isReadableStory(s)).sort(([a], [b]) => (a < b ? -1 : 1));
  const withQuote = live.filter(([, s]) => String(s.trailerQuote ?? '').trim());
  const accounts = new Map();
  for (const [, s] of live) {
    if (!s.authorUid) continue;
    const names = accounts.get(s.authorUid) ?? accounts.set(s.authorUid, new Map()).get(s.authorUid);
    const name = String(s.author ?? '').trim();
    names.set(name, (names.get(name) ?? 0) + 1);
  }
  const noText = withQuote.filter(([, s]) => !bodyText(s.content)).map(([slug]) => slug);
  return {
    live: live.length, quotes: withQuote.length, noText,
    noAccount: live.filter(([, s]) => !s.authorUid).length,
    notInStory: withQuote.filter(([slug]) => !noText.includes(slug)).map(([slug, s]) => ({ slug, from: stopsMatching(s.trailerQuote, bodyText(s.content)) })).filter((x) => x.from !== null),
    unpaired: withQuote.filter(([, s]) => !marksPair(s.trailerQuote)).map(([slug]) => slug),
    names: [...accounts.values()].filter((n) => n.size > 1).map((n) => [...n].sort((a, b) => b[1] - a[1])).sort((a, b) => (a[0][0] < b[0][0] ? -1 : 1)),
  };
}

async function main() {
  const res = await fetch(`${DB_URL}/cms_stories.json`);
  if (!res.ok) throw new Error(`the catalogue read failed: HTTP ${res.status}`);
  const r = checkQuotes(Object.entries(await res.json()));
  console.log(`${r.live} live stories, ${r.quotes} with a quote. ${r.noAccount} on no account.`);
  if (r.noText.length) console.log(`\nNOT CHECKED, no text to check against: ${r.noText.length}\n  ${r.noText.join('\n  ')}`);
  console.log(`\n1. NOT IN THEIR STORY WORD FOR WORD: ${r.notInStory.length}`);
  for (const { slug, from } of r.notInStory) console.log(`  ${slug}\n      from: ${from}`);
  console.log(`\n2. QUOTATION MARKS DON'T PAIR UP: ${r.unpaired.length}`);
  for (const slug of r.unpaired) console.log(`  ${slug}`);
  console.log(`\n3. ACCOUNTS WITH MORE THAN ONE WRITER'S NAME: ${r.names.length}`);
  for (const n of r.names) console.log(`  ${n.map(([name, c]) => `${name || '(blank)'} ${c}`).join(' · ')}`);
}
if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e.message); process.exit(1); });
