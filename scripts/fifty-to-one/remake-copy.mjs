// FTO-6 — a reading copy, made again. An entry can't be sent twice, and the scheduled job makes a copy once,
// so a copy that comes out wrong needs a way to be made again without touching the entry.
//
//   node scripts/fifty-to-one/remake-copy.mjs --check               read-only: every copy, in numbers
//   node scripts/fifty-to-one/remake-copy.mjs --entry T-001         a dry run: the counts before and after
//   node scripts/fifty-to-one/remake-copy.mjs --entry T-001 --apply makes it again
//
// --apply writes through the guard, the bucket in manifest mode:
//   1. the new copy and its hits, create-only, under new names;
//   2. ONE guarded update: the copy's record (its gen stays the manuscript's, or the job would make the copy
//      again; no judges' copy yet) and the names check, its version raised by one;
//   3. the old copy, its hits and any judges' copy deleted.
// The scheduled job writes the judges' copy on its next run, if the copy is cleared. A run that stops part
// way can be run again: nothing reads a file the record doesn't name, and step 3 takes any left behind.
//
// THE NAMES KEEPER'S WORK stands if every paragraph's words are unchanged: her choices on hits still there
// (the same words in the same place), the passages she took out, and her clearing if nothing is left
// unsettled. An unsettled hit, or something she took out that the new check doesn't find, puts the copy back
// on her list. If any words changed, all of it goes back to her.
//
// It refuses a withdrawn, ineligible or unknown entry, and a real entry already in a round unless no words
// change and its clearing stands. It prints entry numbers and counts, never a word of an entry or a name.

import { pathToFileURL } from 'node:url';
import { openGuard, endpoints } from '../safety/guard.mjs';
import { FTO_PATHS, ENTRIES_BUCKET, countWords } from '../../app/lib/fiftyToOneEntry.js';
import { COPY_PATHS, COPY_OBJECTS } from '../../app/lib/fiftyToOneJudging.js';
import { ROUND_PATHS } from '../../app/lib/fiftyToOneRounds.js';
import { readingCopy, paragraphText, CopyError } from './reading-copy.mjs';
import { findNames, isSpacedOut } from './names-check.mjs';
import { listBucket, downloadObject } from './housekeeping.mjs';

export const NAME = 'fifty-to-one-remake';
export class RemakeRefusal extends Error {}
const TEST_NO = /^T-\d{3}$/, REAL_NO = /^F2O-\d{3}$/;
const jsonOf = (b) => JSON.parse(b.toString('utf8'));

/** A copy in numbers, with what looks wrong about it. */
export function measure(copy) {
  const paras = copy.paragraphs.filter((p) => p.k !== 'break').map((p) => ({ k: p.k, c: p.c === true, text: paragraphText(p) })).map((p) => ({ ...p, n: countWords(p.text) }));
  const words = paras.reduce((n, p) => n + p.n, 0), headings = paras.filter((p) => p.k === 'h');
  const m = {
    kind: copy.from === 'pdf' ? 'PDF' : 'Word', words, headings: headings.length, centred: paras.filter((p) => p.c).length,
    paragraphs: paras.length, longest: paras.reduce((n, p) => Math.max(n, p.n), 0), spaced: paras.filter((p) => isSpacedOut(p.text)).length,
  };
  m.marks = [
    headings.reduce((n, p) => n + p.n, 0) > words / 10 && 'headings over a tenth',
    m.longest > 1_500 && 'a paragraph over 1,500 words',
    m.paragraphs < words / 400 && 'under one paragraph to 400 words',
    m.spaced > 0 && 'letters set apart',
  ].filter(Boolean);
  return m;
}

/** --check: every entry with a copy, in numbers. Read-only. */
export async function checkCopies({ guard, download }) {
  const rows = [];
  for (const test of [false, true]) {
    const copies = (await guard.get(COPY_PATHS.copiesRoot(test))) || {};
    for (const [no, rec] of Object.entries(copies).sort(([a], [b]) => a.localeCompare(b))) {
      if (!(test ? TEST_NO : REAL_NO).test(no) || rec?.state !== 'made') continue;
      rows.push({ no, ...measure(jsonOf(await download(rec.object))) });
    }
  }
  return rows;
}

/** Has this entry been shared out, in either round? */
const inRound = (rounds, no) => Object.values(rounds || {}).some((r) => r && typeof r === 'object'
  && (r.entries?.[no] || r.scores?.[no] || r.thirds?.[no] || Object.values(r.piles || {}).some((pile) => pile?.[no])));

/** The names check after a remake: what stands of the keeper's work. */
export function carryOver({ sameWords, check, oldHits, newHits }) {
  const decisions = check?.decisions || {};
  const settled = (d) => d === 'out' || d === 'keep';
  if (!sameWords) return { stands: false, dropped: Object.keys(decisions), kept: 0, unsettled: newHits.length, lost: 0 };
  const before = new Map(oldHits.map((h) => [h.key, h]));
  const still = new Set(newHits.filter((h) => { const o = before.get(h.key); return o && o.end === h.end && settled(decisions[h.key]); }).map((h) => h.key));
  // something taken out that no new hit covers would come back into the judges' copy unseen
  const lost = oldHits.filter((o) => decisions[o.key] === 'out' && !newHits.some((h) => h.where === 'synopsis' === (o.where === 'synopsis') && h.para === o.para && h.start <= o.start && h.end >= o.end)).length;
  const unsettled = newHits.length - still.size;
  return { stands: !!check?.cleared?.at && !unsettled && !lost, dropped: Object.keys(decisions).filter((k) => !still.has(k)), kept: still.size, unsettled, lost };
}

/** --entry: → what changed, in numbers. Writes only when the guard was opened to apply. */
export async function remakeCopy({ guard, no, now, list, download }) {
  const test = TEST_NO.test(no || '');
  if (!test && !REAL_NO.test(no || '')) throw new RemakeRefusal('that isn’t an entry number');
  const checkPath = COPY_PATHS.check(no, test);
  const [entry, rec, check, names, rounds] = await Promise.all([
    guard.get(test ? FTO_PATHS.testEntry(no) : FTO_PATHS.entry(no)), guard.get(COPY_PATHS.copy(no, test)), guard.get(checkPath),
    guard.get(`${test ? 'fifty_to_one/test/identities' : 'fifty_to_one_identities'}/${no}`), test ? null : guard.get(ROUND_PATHS.rounds(false)),
  ]);
  if (!entry || typeof entry !== 'object') throw new RemakeRefusal('there is no such entry');
  if (entry.state === 'void') throw new RemakeRefusal('the entry is withdrawn');
  if (entry.state === 'ineligible' || entry.eligibility?.status === 'ineligible') throw new RemakeRefusal('the entry is ineligible');
  const gen = String(entry.file?.generation ?? '0');
  if (!rec || !entry.file?.object || String(rec.gen) !== gen) throw new RemakeRefusal('it has no copy of this manuscript yet; the scheduled job makes it');

  const old = rec.state === 'made' ? jsonOf(await download(rec.object)) : null;
  const oldHits = rec.state === 'made' ? jsonOf(await download(rec.hitsObject)).hits : [];
  const synopsis = entry.synopsis?.object ? (await download(entry.synopsis.object)).toString('utf8') : '';
  let made;
  try {
    made = await readingCopy(await download(entry.file.object), entry.file.type === 'application/pdf' || /\.pdf$/i.test(entry.file.object) ? 'pdf' : 'docx');
  } catch (e) {
    throw new RemakeRefusal(`the copy can’t be made (${e instanceof CopyError ? e.code : 'convert_failed'})`);
  }
  const hits = findNames(made, synopsis, names || {});
  const sameWords = !!old && old.paragraphs.length === made.paragraphs.length && old.paragraphs.every((p, i) => paragraphText(p) === paragraphText(made.paragraphs[i]));
  const work = carryOver({ sameWords, check, oldHits, newHits: hits });
  const wasCleared = !!check?.cleared?.at;
  if (!test && inRound(rounds, no) && !(sameWords && work.stands)) throw new RemakeRefusal('it is already in a round, and its words or its clearing would change');
  const out = {
    no, before: old ? { ...measure(old), hits: oldHits.length } : null, after: { ...measure(made), hits: hits.length },
    sameWords, wasCleared, clearingStands: work.stands, kept: work.kept, unsettled: work.unsettled, lost: work.lost, applied: false,
  };

  // 1. the new files, under new names
  const id = `${gen}-${now}`;
  const objects = { copy: COPY_OBJECTS.copy(no, test, id), hits: COPY_OBJECTS.hits(no, test, id) };
  const file = (name, body) => ({ bucket: ENTRIES_BUCKET, name, body: Buffer.from(JSON.stringify(body)), contentType: 'application/json', cacheControl: 'private, no-store, max-age=0', createOnly: true });
  await guard.storage({ uploads: [file(objects.copy, made), file(objects.hits, { v: 1, hits })] }, { label: 'a reading copy again', manifestOnly: true });

  // 2. the records, unless something moved while the copy was being made
  const [entryNow, recNow, checkNow] = await Promise.all([guard.get(test ? FTO_PATHS.testEntry(no) : FTO_PATHS.entry(no)), guard.get(COPY_PATHS.copy(no, test)), guard.get(checkPath)]);
  const moved = (a, b) => JSON.stringify(a ?? null) !== JSON.stringify(b ?? null);
  if (moved(entry, entryNow) || moved(rec, recNow) || moved(check, checkNow)) {
    if (guard.apply) await sweep(guard, list, no, test, (n) => Object.values(objects).includes(n));
    throw new RemakeRefusal('the entry or its names check changed meanwhile; run it again');
  }
  await guard.update({
    [COPY_PATHS.copy(no, test)]: {
      state: 'made', at: now, gen, words: made.words, footnotes: made.footnotes, from: made.from,
      hits: hits.length, ...(hits.length ? { hitKeys: Object.fromEntries(hits.map((h) => [h.key, true])) } : {}),
      object: objects.copy, hitsObject: objects.hits,
    },
    [`${checkPath}/version`]: (Number(check?.version) || 0) + 1,
    ...Object.fromEntries(work.dropped.map((k) => [`${checkPath}/decisions/${k}`, null])),
    ...(sameWords ? {} : { [`${checkPath}/passages`]: null }),
    ...(work.stands ? {} : { [`${checkPath}/cleared`]: null }),
  }, { label: 'a reading copy again: the records' });
  if (!guard.apply) return out;

  // 3. everything else of this entry's: the old copy and hits, and the judges' copy nothing reads now
  out.removed = await sweep(guard, list, no, test, (n) => !Object.values(objects).includes(n) && !/\/judges-v\d+\.json$/.test(n) || oldJudges(rec, check, n));
  out.applied = true;
  return out;
}
/** A judges' copy up to the version before: the job may already have written the next one. */
const oldJudges = (rec, check, name) => { const m = /\/judges-v(\d+)\.json$/.exec(name); return !!m && Number(m[1]) <= (Number(check?.version) || 0); };
async function sweep(guard, list, no, test, goes) {
  const deletes = (await list(COPY_OBJECTS.prefix(no, test))).filter((o) => goes(o.name)).map((o) => ({ bucket: ENTRIES_BUCKET, name: o.name, generation: o.generation }));
  if (deletes.length) await guard.storage({ deletes }, { label: 'a reading copy again: the old files', manifestOnly: true });
  return deletes.length;
}

const fmt = (n) => n.toLocaleString('en-GB');
export const row = (m) => `${m.kind.padEnd(4)}  words ${fmt(m.words)} · headings ${m.headings} · centred ${m.centred} · paragraphs ${m.paragraphs} · longest ${fmt(m.longest)} · set apart ${m.spaced}${m.hits === undefined ? '' : ` · hits ${m.hits}`}${m.marks.length ? `  ← ${m.marks.join('; ')}` : ''}`;
export function report(o) {
  return [
    `${o.no} before  ${o.before ? row(o.before) : 'none could be made'}`, `${o.no} after   ${row(o.after)}`,
    `every paragraph’s words the same: ${o.sameWords ? 'yes' : 'no'}`,
    `the names check: ${o.kept} choice(s) stand, ${o.unsettled} left to settle${o.lost ? `, ${o.lost} taken out before and not found now` : ''}; ${o.wasCleared ? `its clearing ${o.clearingStands ? 'stands' : 'doesn’t stand: it goes back to the names keeper'}` : 'it wasn’t cleared'}`,
    o.applied ? `made again; ${o.removed} old file(s) deleted` : 'a dry run: nothing written',
  ];
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const { loadServiceAccount } = await import('../security/service-account.mjs');
  const { mintToken } = await import('../rules-pull.mjs');
  const at = process.argv.indexOf('--entry'), no = at > 0 ? process.argv[at + 1] : null, checking = process.argv.includes('--check');
  if (checking === !!no) { console.log('usage: node scripts/fifty-to-one/remake-copy.mjs --check | --entry <number> [--apply]'); process.exit(1); }
  try {
    const ep = endpoints();
    const guard = await openGuard(NAME, checking ? { apply: false } : {});
    const token = ep.emulator ? 'owner' : await mintToken(loadServiceAccount({ env: process.env }));
    const io = { guard, now: Date.now(), list: (p) => listBucket(ep.gcs, token, p), download: (n) => downloadObject(ep.gcs, token, n) };
    if (checking) {
      const rows = await checkCopies(io);
      for (const r of rows) console.log(`${r.no.padEnd(7)} ${row(r)}`);
      console.log(`${rows.length} copies, ${rows.filter((r) => r.marks.length).length} marked`);
    } else for (const line of report(await remakeCopy({ ...io, no }))) console.log(line);
  } catch (e) {
    // a refusal in its own words; anything else a name only: a message could carry what a parser read
    console.log(e instanceof RemakeRefusal ? `refused: ${e.message}. Nothing about the entry was changed.` : `failed: ${String(e?.name || 'Error').replace(/[^\w]/g, '').slice(0, 40)}`);
    process.exit(1);
  }
}
