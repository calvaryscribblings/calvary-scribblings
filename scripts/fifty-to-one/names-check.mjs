// FTO-3.1 — the names check (part 5 of the judging-room mock, approved 10 Dec 2026), the job's half:
// finding the writer's name in a reading copy and its synopsis, and writing the judges' copy once the
// names keeper has cleared it. Pure: no I/O, no printing. Contract: docs/FIFTY-TO-ONE.md, "Judging".
//
// THE SEARCH. The writer's full name, pen name, and each part of them (two letters or more: an initial
// alone would find every "A"), ignoring case, as WHOLE words (letters and digits either side end a
// match), possessives included ("Nwosu's", "Nwosu’s", "Nwosus'"), and a first-and-last form of a
// longer name ("Ada Nwosu" for "Ada Q. Nwosu"). Where one match sits inside a
// longer one ("Adaeze" inside "Adaeze Nwosu"), only the longer is a hit. A character who shares the
// writer's name is a hit too: the keeper decides ("Not the writer’s name").
//
// WHERE. The title page is everything before the first chapter heading; after it, a page counted at
// about 300 words a page ("PAGE 212"), from the copy's start. The synopsis is its own place.
//
// A HIT'S KEY is where it starts, `p<paragraph>_<char>` or `s<paragraph>_<char>` for the synopsis: the
// copy never changes, so a decision recorded against a key always means the same words. Keys suit the
// database (no '.', '#', '$', '/', '[' or ']').
//
// THE JUDGES' COPY. Every hit taken out reads "[name removed]" (ruling 2); every paragraph taken out
// reads "[passage removed]" (ruling 3); then the cuts at the first 5,000 and 15,000 words, each at the
// nearest paragraph END. The judging build reads only this file, never the copy.

import { countWords } from '../../app/lib/fiftyToOneEntry.js';
import { paragraphText } from './reading-copy.mjs';

export const WORDS_PER_PAGE = 300;
export const CONTEXT_WORDS = 6;
export const NAME_REMOVED = '[name removed]';
export const PASSAGE_REMOVED = '[passage removed]';
export const CUTS = Object.freeze([5_000, 15_000]);

/** The words to look for: each name whole, and each part of two letters or more, longest first. */
export function nameVariants({ fullName, penName } = {}) {
  const out = new Map();
  for (const name of [fullName, penName]) {
    if (typeof name !== 'string' || !name.trim()) continue;
    const whole = name.trim().replace(/\s+/g, ' ');
    out.set(whole.toLowerCase(), whole);
    const parts = whole.split(/\s+/);
    // "Ada Q. Nwosu" is also written "Ada Nwosu": the first and last parts, the middle left out
    if (parts.length >= 3) { const fl = `${parts[0]} ${parts[parts.length - 1]}`; out.set(fl.toLowerCase(), fl); }
    for (const part of whole.split(/[\s\-‐]+/)) {
      const p = part.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
      if ((p.match(/[\p{L}\p{N}]/gu) || []).length >= 2) out.set(p.toLowerCase(), p);
    }
  }
  return [...out.values()].sort((a, b) => b.length - a.length);
}

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/[\s\-‐]+/g, '[\\s\\-‐]+');
/** One regex for every variant: whole words, ignoring case, possessives included. */
export function nameRegex(variants) {
  if (!variants.length) return null;
  // possessives: Nwosu's, Nwosu’s, Jones', and the family's: Nwosus'
  return new RegExp(`(?<![\\p{L}\\p{N}])(?:${variants.map(esc).join('|')})(?<pos>['’]s|s['’]|['’])?(?![\\p{L}\\p{N}])`, 'giu');
}

/** Every match in a text: [{ start, end, match }], the longer kept where two overlap. */
export function findIn(text, re) {
  if (!re) return [];
  const found = [];
  re.lastIndex = 0;
  for (const m of text.matchAll(re)) found.push({ start: m.index, end: m.index + m[0].length, match: m[0], suffix: m.groups?.pos || '' });
  found.sort((a, b) => a.start - b.start || b.end - a.end);
  const out = [];
  for (const f of found) if (!out.length || f.start >= out[out.length - 1].end) out.push(f);
  return out;
}

const before = (t, i) => t.slice(0, i).split(/\s+/).filter(Boolean).slice(-CONTEXT_WORDS).join(' ');
const after = (t, i) => t.slice(i).split(/\s+/).filter(Boolean).slice(0, CONTEXT_WORDS).join(' ');

/**
 * The hits in a copy and its synopsis. → [{ key, where: 'title'|'synopsis'|'page', page?, para, start,
 * end, before, match, after }] — in reading order, the synopsis first.
 */
export function findNames(copy, synopsis, names) {
  const re = nameRegex(nameVariants(names));
  const hits = [];
  const synParas = String(synopsis || '').split(/\n+/);
  synParas.forEach((t, i) => {
    for (const f of findIn(t, re)) hits.push({ key: `s${i}_${f.start}`, where: 'synopsis', para: i, start: f.start, end: f.end, suffix: f.suffix, before: before(t, f.start), match: f.match, after: after(t, f.end) });
  });
  const firstHeading = copy.paragraphs.findIndex((p) => p.k === 'h' && !isTitleLike(p, copy));
  let wordsBefore = 0;
  copy.paragraphs.forEach((p, i) => {
    if (p.k === 'break') return;
    const t = paragraphText(p);
    for (const f of findIn(t, re)) {
      const titlePage = firstHeading < 0 ? false : i < firstHeading;
      const at = wordsBefore + countWords(t.slice(0, f.start));
      hits.push({
        key: `p${i}_${f.start}`, where: titlePage ? 'title' : 'page', ...(titlePage ? {} : { page: Math.floor(at / WORDS_PER_PAGE) + 1 }),
        para: i, start: f.start, end: f.end, suffix: f.suffix, before: before(t, f.start), match: f.match, after: after(t, f.end),
      });
    }
    wordsBefore += countWords(t);
  });
  return hits;
}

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
  for (const s of [...spans].sort((a, b) => b.start - a.start)) {
    const possessive = s.suffix || '';
    t = `${t.slice(0, s.start)}${NAME_REMOVED}${possessive}${t.slice(s.end)}`;
  }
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
    if (passages[i] === true || passages[String(i)] === true) return { k: p.k === 'h' ? 'h' : 'p', runs: [{ t: PASSAGE_REMOVED }] };
    let runs = p.runs;
    for (const h of [...(byPara.get(i) || [])].sort((a, b) => b.start - a.start)) {
      const possessive = h.suffix || '';
      runs = replaceSpan(runs, h.start, h.end, `${NAME_REMOVED}${possessive}`);
    }
    return { k: p.k, runs };
  });
  const synParas = String(synopsis || '').split(/\n+/);
  const synSpans = new Map();
  for (const h of out.filter((x) => x.where === 'synopsis')) { if (!synSpans.has(h.para)) synSpans.set(h.para, []); synSpans.get(h.para).push(h); }
  const syn = synParas.map((t, i) => applyToText(t, synSpans.get(i) || [])).join('\n');
  return { v: 1, words: copy.words, synopsis: syn, paragraphs, cuts: cutsFor(paragraphs) };
}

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
