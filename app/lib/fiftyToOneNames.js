// FTO-3.6 — the names check, grouped by word. Pure: no I/O. Shared by the names keeper's page
// (app/admin/fifty-to-one/NamesCheck.js) and the tests; the search itself is the job's
// (scripts/fifty-to-one/names-check.mjs). Contract: docs/FIFTY-TO-ONE.md, "The names check".
//
// THE GROUPS, in this order: the writer's full name, the pen name, the first-and-last form of a longer
// name ("Ada Nwosu" for "Ada Q. Nwosu"), then each part, full name's parts before the pen name's; then
// any word the job matched that the names no longer give (never expected; kept, never dropped); and
// last, "Emails, links and handles". Inside a group the hits are in READING ORDER: the title page,
// then PAGE n, then the synopsis. Each hit stays its own decision: nothing here decides a group.

/** The three kinds the contact search finds (a hit with no `kind` is a name). */
export const CONTACT_KINDS = Object.freeze(['email', 'link', 'handle']);
export const CONTACT_HEAD = 'Emails, links and handles';

/** Ruling 48: what a taken-out contact reads in the judges' copy, as a name reads "[name removed]". */
export const CONTACT_REMOVED = Object.freeze({ email: '[email removed]', link: '[link removed]', handle: '[handle removed]' });

const norm = (s) => String(s || '').toLowerCase().replace(/[\s\-‐‑]+/g, ' ').trim();
const trimEnds = (p) => p.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}\p{M}]+$/gu, '');
const whole = (n) => (typeof n === 'string' && n.trim() ? n.trim().replace(/\s+/g, ' ') : null);

/** The words a writer's names give, in the groups' order, each once (case and hyphens aside). */
export function nameWords({ fullName, penName } = {}) {
  const names = [whole(fullName), whole(penName)].filter(Boolean);
  const out = [];
  const add = (w) => { if (w && !out.some((x) => norm(x) === norm(w))) out.push(w); };
  names.forEach(add);
  for (const n of names) { const parts = n.split(/\s+/); if (parts.length >= 3) add(`${parts[0]} ${parts[parts.length - 1]}`); }
  for (const n of names) {
    for (const part of n.split(/[\s\-‐‑]+/)) {
      const p = trimEnds(part);
      if ((p.match(/[\p{L}\p{N}]/gu) || []).length >= 2) add(p);
    }
  }
  return out;
}

const RANK = { title: 0, page: 1, synopsis: 2 };
const readingOrder = (a, b) => (RANK[a.where] ?? 1) - (RANK[b.where] ?? 1) || a.para - b.para || a.start - b.start;

/** The word a name hit matched, for comparing: the name it records (FTO-6), or, in a hits file made before
 *  that, the words on the page with the possessive left off ("Nwosu's" → "nwosu"). */
const matchedWord = (h) => norm(typeof h.name === 'string' && h.name ? h.name : h.suffix ? h.match.slice(0, h.match.length - h.suffix.length) : h.match);

/**
 * The hits, grouped. → [{ key, word, kind: 'name'|'contact', count, hits }], only groups with a hit.
 * `names` is { fullName, penName }: the same the job searched for.
 */
export function groupHits(hits = [], names = {}) {
  const groups = nameWords(names).map((word) => ({ key: `name:${norm(word)}`, word, kind: 'name', hits: [] }));
  const other = [];
  const contact = { key: 'contact', word: CONTACT_HEAD, kind: 'contact', hits: [] };
  for (const h of hits || []) {
    if (CONTACT_KINDS.includes(h.kind)) { contact.hits.push(h); continue; }
    const w = matchedWord(h);
    let g = groups.find((x) => norm(x.word) === w) || other.find((x) => x.key === `name:${w}`);
    if (!g) { g = { key: `name:${w}`, word: h.name || h.match.slice(0, h.match.length - (h.suffix || '').length), kind: 'name', hits: [] }; other.push(g); }
    g.hits.push(h);
  }
  return [...groups, ...other, contact].filter((g) => g.hits.length).map((g) => ({ ...g, count: g.hits.length, hits: [...g.hits].sort(readingOrder) }));
}

/** A group's head: "Nwosu · 12". */
export const groupHead = (g) => `${g.word} · ${g.count}`;
