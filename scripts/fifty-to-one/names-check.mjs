// FTO-3.1 — the names check (part 5 of the judging-room mock, approved 10 Dec 2026), the job's half:
// finding the writer's name in a reading copy and its synopsis, and writing the judges' copy once the
// names keeper has cleared it. Pure: no I/O, no printing. Contract: docs/FIFTY-TO-ONE.md, "Judging".
//
// THE SEARCH. The writer's full name, pen name, and each part of them (two letters or more: an initial
// alone would find every "A"), and a first-and-last form of a longer name ("Ada Nwosu" for "Ada Q. Nwosu"),
// as WHOLE words (letters and digits either side end a match), possessives included ("Nwosu's", "Nwosu’s",
// "Nwosus'"). Where one match sits inside a longer one ("Adaeze" inside "Adaeze Nwosu"), only the longer is
// a hit. A character who shares the writer's name is a hit too: the keeper decides ("Not the writer’s name").
//
// HOWEVER IT'S WRITTEN (FTO-6). Both sides are compared FOLDED (foldText): lower case, accents and marks off,
// every apostrophe alike, hooked and barred letters as their plain ones, soft hyphens and zero-width
// characters left out. An apostrophe in a name may be missing on the page. The fold keeps a map back, so a
// hit's start, end and words are always the copy's own, and its end takes in any marks after the last letter.
// Letters set apart ("A D A N W O S U") are found too: findSpaced.
//
// Each name hit carries `name`, the name or part it matched, as the form gives it.
//
// WHERE. The title page is everything before the first chapter heading; after it, a page counted at
// about 300 words a page ("PAGE 212"), from the copy's start. The synopsis is its own place.
//
// A HIT'S KEY is where it starts, `p<paragraph>_<char>` or `s<paragraph>_<char>` for the synopsis: the
// copy never changes, so a decision recorded against a key always means the same words. Keys suit the
// database (no '.', '#', '$', '/', '[' or ']').
//
// CONTACTS (FTO-3.6). The same search also finds emails, links (http and https addresses, www.
// addresses and bare domains such as name.co.uk) and @handles (an @ and 2 to 30 letters, digits, dots
// or underscores, not part of an email). A contact hit carries `kind`; a name hit inside one (the
// writer's name in an email) is dropped, so it is found once, as the contact. A full stop, comma or
// closing quote after a link is not part of it.
//
// THE JUDGES' COPY. Every hit taken out reads "[name removed]" (ruling 2), or "[email removed]",
// "[link removed]", "[handle removed]" for a contact (ruling 48); every paragraph taken out
// reads "[passage removed]" (ruling 3); then the cuts at the first 5,000 and 15,000 words, each at the
// nearest paragraph END. The judging build reads only this file, never the copy.

import { countWords } from '../../app/lib/fiftyToOneEntry.js';
import { paragraphText } from './reading-copy.mjs';
import { CONTACT_REMOVED } from '../../app/lib/fiftyToOneNames.js';

export const WORDS_PER_PAGE = 300;
export const CONTEXT_WORDS = 6;
export const NAME_REMOVED = '[name removed]';
export const PASSAGE_REMOVED = '[passage removed]';
export const CUTS = Object.freeze([5_000, 15_000]);

// ── the fold ─────────────────────────────────────────────────────────────────────────────────
const PLAIN = { ɓ: 'b', ɗ: 'd', ƙ: 'k', ƴ: 'y', ŋ: 'n', ɛ: 'e', ɔ: 'o', ø: 'o', ł: 'l', đ: 'd', ı: 'i', ﬀ: 'ff', ﬁ: 'fi', ﬂ: 'fl', ﬃ: 'ffi', ﬄ: 'ffl', ﬅ: 'st', ﬆ: 'st' };
const LEFT_OUT = /[\u00ad\u180e\u200b-\u200f\u2060\ufeff]/;
const APOSTROPHE = /['‘’‚‛`´ʹʻʼʽˈ′＇]/;
/** → { s, from, to }: the folded text, and where each of its characters starts and ends in the text given. */
export function foldText(text) {
  let s = '';
  const from = [], to = [];
  for (let i = 0; i < text.length;) {
    const c = String.fromCodePoint(text.codePointAt(i)), end = i + c.length;
    if (!LEFT_OUT.test(c)) {
      const f = APOSTROPHE.test(c) ? "'" : /[‐‑]/.test(c) ? '-' : [...c.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')].map((x) => PLAIN[x] ?? x).join('');
      if (f) for (let k = 0; k < f.length; k++) { from.push(i); to.push(end); }
      else if (/\p{M}/u.test(c) && to.length) {      // a mark of its own belongs to the letter before it
        const last = to[to.length - 1];
        for (let k = to.length - 1; k >= 0 && to[k] === last; k--) to[k] = end;
      }
      s += f;
    }
    i = end;
  }
  return { s, from, to };
}
const fold = (t) => foldText(t).s;

/** The words to look for: each name whole, its first-and-last form, and each part of two letters or more, longest first. */
export function nameVariants({ fullName, penName } = {}) {
  const out = new Map();
  const add = (w) => { if (fold(w).trim() && !out.has(fold(w))) out.set(fold(w), w); };
  for (const name of [fullName, penName]) {
    if (typeof name !== 'string' || !name.trim()) continue;
    const whole = name.trim().replace(/\s+/g, ' ');
    add(whole);
    const parts = whole.split(/\s+/);
    // "Ada Q. Nwosu" is also written "Ada Nwosu": the first and last parts, the middle left out
    if (parts.length >= 3) add(`${parts[0]} ${parts[parts.length - 1]}`);
    for (const part of whole.split(/[\s\-‐‑]+/)) {
      const p = part.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}\p{M}]+$/gu, '');
      if ((p.match(/[\p{L}\p{N}]/gu) || []).length >= 2) add(p);
    }
  }
  return [...out.values()].sort((a, b) => b.length - a.length);
}

// A folded name as a pattern: any space or hyphen for another, an apostrophe there or not.
const pattern = (v) => fold(v).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/[\s-]+/g, '[\\s-]+').replace(/'/g, "'?");
const squeeze = (t) => fold(t).replace(/[^\p{L}\p{N}]/gu, '');
/** Everything the search needs from a writer's names, or null when there are none. */
export function nameSearch(names) {
  const variants = nameVariants(names);
  if (!variants.length) return null;
  const wholes = new Set([names.fullName, names.penName].filter((n) => typeof n === 'string').map(squeeze));
  return {
    // possessives: Nwosu's, Jones', and the family's: Nwosus'
    re: new RegExp(`(?<![\\p{L}\\p{N}])(?:${variants.map((v, i) => `(?<v${i}>${pattern(v)})`).join('|')})(?<pos>'s|s'|')?(?![\\p{L}\\p{N}])`, 'gu'),
    variants,
    // in letters set apart: the whole names first, then the rest, longest first
    spaced: variants.map((name) => ({ name, letters: squeeze(name) })).filter((v) => v.letters.length >= 2)
      .sort((a, b) => Number(wholes.has(b.letters)) - Number(wholes.has(a.letters)) || b.letters.length - a.letters.length),
  };
}

/**
 * The runs of letters set apart in a folded text: four or more words of one or two letters, at least three
 * quarters of them single letters (marks standing alone, such as "·", neither count nor end a run).
 * → [[{ t, at }]]
 */
function spacedRuns(s) {
  const runs = [];
  let run = [];
  const end = () => {
    const words = run.filter((w) => w.n);
    run = [];
    if (words.length >= 4 && words.filter((w) => w.n === 1).length >= words.length * 0.75) runs.push(words);
  };
  for (const m of s.matchAll(/\S+/g)) {
    const n = (m[0].match(/[\p{L}\p{N}]/gu) || []).length;
    if (n > 2) end(); else run.push({ t: m[0], at: m.index, n });
  }
  end();
  return runs;
}
export const isSpacedOut = (text) => spacedRuns(foldText(text).s).length > 0;

/** A name in letters set apart: each run's letters read as one, whole names first, then the parts in
 *  what's left. → [{ start, end, name }] in the folded text. */
function findSpaced(s, spaced) {
  const found = [];
  for (const words of spacedRuns(s)) {
    const at = [];
    let letters = '';
    for (const w of words) for (const m of w.t.matchAll(/[\p{L}\p{N}]/gu)) { for (let k = 0; k < m[0].length; k++) at.push(w.at + m.index + k); letters += m[0]; }
    for (const v of spaced) {
      for (let i = letters.indexOf(v.letters); i >= 0; i = letters.indexOf(v.letters, i + 1)) {
        found.push({ start: at[i], end: at[i + v.letters.length - 1] + 1, name: v.name });
        letters = letters.slice(0, i) + '\0'.repeat(v.letters.length) + letters.slice(i + v.letters.length);
      }
    }
  }
  return found;
}

/** Every name in a text, in order: [{ start, end, match, suffix, name }], the longer kept where two overlap. */
export function findIn(text, search) {
  if (!search) return [];
  const { s, from, to } = foldText(text);
  const found = [];
  const add = (a, b, name, pos = '') => {
    const start = from[a], end = to[b - 1];
    found.push({ start, end, match: text.slice(start, end), suffix: pos ? text.slice(from[b - pos.length], end) : '', name });
  };
  for (const m of s.matchAll(search.re)) add(m.index, m.index + m[0].length, search.variants.find((_, i) => m.groups[`v${i}`] !== undefined), m.groups.pos);
  for (const f of findSpaced(s, search.spaced)) add(f.start, f.end, f.name);
  found.sort((a, b) => (b.end - b.start) - (a.end - a.start) || a.start - b.start);
  const out = [];
  for (const f of found) if (out.every((o) => f.end <= o.start || f.start >= o.end)) out.push(f);
  return out.sort((a, b) => a.start - b.start);
}

// ── contacts (FTO-3.6) ──────────────────────────────────────────────────────────────────────
// Bare domains are found only under these endings, so "end.Then" with a space missed is not a link.
// GIFT-6 added ee, gl, social, edu, gov and eu (linktr.ee, goo.gl, bsky.social), and be (youtu.be).
// "in" and "it" are left out: they're English words. These match in any case:
const TLDS = 'com|net|org|info|biz|io|co|uk|ng|app|dev|blog|xyz|online|site|art|ink|page|ca|au|ie|us|za|gh|ke|de|fr|tv|ly|link|bio|studio|life|world|email|press|news|store|shop|ai|fm|substack|ee|gl|social|edu|gov|eu';
// …and these, which are also English words, only in lower case, as real addresses are written, so a
// missed space before a capital ("came.Be", "home.To") stays prose:
const TLDS_LOWER = 'be|me|so|to';
const LABEL = '[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?';
export const CONTACT_PATTERNS = Object.freeze({
  email: new RegExp(`(?<![A-Za-z0-9._%+-])[A-Za-z0-9._%+-]+@${LABEL}(?:\\.${LABEL})*\\.[A-Za-z]{2,}(?![A-Za-z0-9-])`, 'g'),
  url: /(?<![\p{L}\p{N}])https?:\/\/[^\s<>"]+/giu,
  www: /(?<![\p{L}\p{N}.\/@-])www\.[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+[^\s<>"]*/giu,
  domain: new RegExp(`(?<![\\p{L}\\p{N}@./_-])(?:${LABEL}\\.)+(?:${TLDS})(?![\\p{L}\\p{N}_-])(?:/[^\\s<>"]*)?`, 'giu'),
  domainLower: new RegExp(`(?<![\\p{L}\\p{N}@./_-])(?:${LABEL}\\.)+(?:${TLDS_LOWER})(?![\\p{L}\\p{N}_-])(?:/[^\\s<>"]*)?`, 'gu'),
  handle: /(?<![A-Za-z0-9._%+@-])@[A-Za-z0-9._]+/g,
});

/** A link's end: no full stop, comma, colon or closing quote after it, nor a ")" it didn't open. */
function trimLink(m) {
  let s = m;
  for (;;) {
    const last = s.slice(-1);
    if (/[.,;:!?'"’”\]]/.test(last)) { s = s.slice(0, -1); continue; }
    if (last === ')' && (s.match(/\(/g) || []).length < (s.match(/\)/g) || []).length) { s = s.slice(0, -1); continue; }
    return s;
  }
}

/** Every email, link and @handle in a text: [{ start, end, match, kind }], none overlapping. */
export function findContacts(text) {
  const kept = [];
  const free = (a, b) => kept.every((k) => b <= k.start || a >= k.end);
  const take = (re, kind, fix = (s) => s) => {
    re.lastIndex = 0;
    for (const m of text.matchAll(re)) {
      const match = fix(m[0]);
      if (!match) continue;
      const start = m.index, end = m.index + match.length;
      if (free(start, end)) kept.push({ start, end, match, kind });
    }
  };
  take(CONTACT_PATTERNS.email, 'email');
  take(CONTACT_PATTERNS.url, 'link', trimLink);
  take(CONTACT_PATTERNS.www, 'link', trimLink);
  take(CONTACT_PATTERNS.domain, 'link', trimLink);
  take(CONTACT_PATTERNS.domainLower, 'link', trimLink);
  // an @handle: 2 to 30 after the @, a sentence's full stop left off; longer is not a handle
  take(CONTACT_PATTERNS.handle, 'handle', (s) => { const h = s.replace(/\.+$/, ''); return h.length >= 3 && h.length <= 31 ? h : ''; });
  return kept.sort((a, b) => a.start - b.start);
}

const before = (t, i) => t.slice(0, i).split(/\s+/).filter(Boolean).slice(-CONTEXT_WORDS).join(' ');
const after = (t, i) => t.slice(i).split(/\s+/).filter(Boolean).slice(0, CONTEXT_WORDS).join(' ');

/**
 * The hits in a copy and its synopsis. → [{ key, where: 'title'|'synopsis'|'page', page?, para, start,
 * end, before, match, after }] — in reading order, the synopsis first.
 */
export function findNames(copy, synopsis, names) {
  const search = nameSearch(names || {});
  const hits = [];
  const synParas = String(synopsis || '').split(/\n+/);
  synParas.forEach((t, i) => {
    for (const f of findAll(t, search)) hits.push({ key: `s${i}_${f.start}`, where: 'synopsis', para: i, start: f.start, end: f.end, ...shape(f), before: before(t, f.start), match: f.match, after: after(t, f.end) });
  });
  const firstHeading = copy.paragraphs.findIndex((p) => p.k === 'h' && !isTitleLike(p, copy));
  let wordsBefore = 0;
  copy.paragraphs.forEach((p, i) => {
    if (p.k === 'break') return;
    const t = paragraphText(p);
    for (const f of findAll(t, search)) {
      const titlePage = firstHeading < 0 ? false : i < firstHeading;
      const at = wordsBefore + countWords(t.slice(0, f.start));
      hits.push({
        key: `p${i}_${f.start}`, where: titlePage ? 'title' : 'page', ...(titlePage ? {} : { page: Math.floor(at / WORDS_PER_PAGE) + 1 }),
        para: i, start: f.start, end: f.end, ...shape(f), before: before(t, f.start), match: f.match, after: after(t, f.end),
      });
    }
    wordsBefore += countWords(t);
  });
  return hits;
}

// Names and contacts in one text, in order; a name inside a contact is the contact's, found once.
function findAll(t, search) {
  const contacts = findContacts(t);
  const names = findIn(t, search).filter((n) => contacts.every((c) => n.end <= c.start || n.start >= c.end));
  return [...names, ...contacts].sort((a, b) => a.start - b.start);
}
const shape = (f) => (f.kind ? { kind: f.kind } : { suffix: f.suffix, name: f.name });

/** What a hit taken out reads in the judges' copy. */
export const removedWords = (h) => CONTACT_REMOVED[h.kind] || `${NAME_REMOVED}${h.suffix || ''}`;

// A heading that is the book's own title, at the very top, is not the first CHAPTER heading.
function isTitleLike(p, copy) {
  return copy.paragraphs.indexOf(p) === 0 && !/^(chapter|part|book|prologue|one|1|i)\b/i.test(paragraphText(p).trim());
}

/** Is every hit settled? decisions: { [key]: 'out'|'keep' }. */
export const allSettled = (hitKeys, decisions = {}) => hitKeys.every((k) => decisions[k] === 'out' || decisions[k] === 'keep');

/** Replace [start, end) of a paragraph's runs with `text`, keeping the marks either side. */
function replaceSpan(runs, start, end, text) {
  const out = [];
  let pos = 0, placed = false;
  for (const r of runs) {
    const a = pos, b = pos + r.t.length;
    pos = b;
    if (b <= start || a >= end) { if (a >= end && !placed) { out.push({ t: text }); placed = true; } out.push(r); continue; }
    if (a < start) out.push({ ...r, t: r.t.slice(0, start - a) });
    if (!placed) { out.push({ t: text, ...(r.i ? { i: true } : {}) }); placed = true; }
    if (b > end) out.push({ ...r, t: r.t.slice(end - a) });
  }
  if (!placed) out.push({ t: text });
  return out.filter((r) => r.t);
}

/** Apply the "out" decisions to one text's spans (right to left, so offsets hold). */
function applyToText(text, spans) {
  let t = text;
  for (const s of [...spans].sort((a, b) => b.start - a.start)) t = `${t.slice(0, s.start)}${removedWords(s)}${t.slice(s.end)}`;
  return t;
}

/**
 * The judges' copy: { v, words, synopsis, paragraphs, cuts: { 5000: n, 15000: n } } where a cut is
 * the number of paragraphs the judge reads up to it. `hits` from findNames; `decisions` and
 * `passages` ({ [paragraph]: true }) from the keeper.
 */
export function judgesCopy(copy, synopsis, hits, decisions = {}, passages = {}) {
  const out = hits.filter((h) => decisions[h.key] === 'out');
  const byPara = new Map();
  for (const h of out.filter((x) => x.where !== 'synopsis')) { if (!byPara.has(h.para)) byPara.set(h.para, []); byPara.get(h.para).push(h); }
  const paragraphs = copy.paragraphs.map((p, i) => {
    if (p.k === 'break') return { k: 'break' };
    if (passages[i] === true || passages[String(i)] === true) return { k: p.k === 'h' ? 'h' : 'p', ...centred(p), runs: [{ t: PASSAGE_REMOVED }] };
    let runs = p.runs;
    for (const h of [...(byPara.get(i) || [])].sort((a, b) => b.start - a.start)) runs = replaceSpan(runs, h.start, h.end, removedWords(h));
    return { k: p.k, ...centred(p), runs };
  });
  const synParas = String(synopsis || '').split(/\n+/);
  const synSpans = new Map();
  for (const h of out.filter((x) => x.where === 'synopsis')) { if (!synSpans.has(h.para)) synSpans.set(h.para, []); synSpans.get(h.para).push(h); }
  const syn = synParas.map((t, i) => applyToText(t, synSpans.get(i) || [])).join('\n');
  return { v: 1, words: copy.words, synopsis: syn, paragraphs, cuts: cutsFor(paragraphs) };
}

/** Ruling 79: a centred line stays centred, taken out or not. */
const centred = (p) => (p.c === true ? { c: true } : {});

/** Where each cut falls: the paragraph end nearest the count (a tie goes to the later end). */
export function cutsFor(paragraphs) {
  const ends = [];
  let total = 0;
  for (const p of paragraphs) { total += p.k === 'break' ? 0 : countWords(paragraphText(p)); ends.push(total); }
  const cuts = {};
  for (const target of CUTS) {
    if (!ends.length || total <= target) { cuts[target] = paragraphs.length; continue; }
    let best = 0, bestDist = Infinity;
    ends.forEach((e, i) => { const d = Math.abs(e - target); if (d <= bestDist) { best = i + 1; bestDist = d; } });
    while (best < paragraphs.length && paragraphs[best - 1]?.k === 'break') best--;
    cuts[target] = best;
  }
  return cuts;
}
