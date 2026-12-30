#!/usr/bin/env node
// WIN-4.1, RULING 103 — A STORY'S QUIZ HAS ONE ESSAY. A one-off: it runs once the site that expects one
// essay is live, and is retired after (scripts/RETIRED-SCRIPTS.md).
//
//   node scripts/quizzes/one-essay.mjs            dry run: counts only, nothing written
//   node scripts/quizzes/one-essay.mjs --apply    through the guard: backup, verify, write
//
// For every story-mode quiz with more than one essay, approved or draft, it keeps the first in both
// records and sets the others aside, whole, with their keywords, at
// cms_quiz_answers/{slug}/setAsideEssays: a name nothing reads, private to the founders and the server.
// Reader-mode quizzes stay as they are. It writes three paths a quiz and nothing else: no submission,
// attempt, point or score. All of it is ONE update, so no two readers sit different quizzes for longer
// than a write takes. A second run finds nothing to do.
//
// It stops, writing nothing, if the essay that would stay has no question, or no keywords at its own
// position: marking it against another essay's keywords would be worse than leaving two.
//
// It prints counts only: never a slug, a question or an answer (the repository and Actions logs are
// public). It writes through scripts/safety/guard.mjs (SAFETY-1).
import { pathToFileURL } from 'node:url';
import { openGuard } from '../safety/guard.mjs';
import { asList } from '../../app/lib/quizSplit.js';

/** [[position, value]…] in order. RTDB hands a list back as an array (gaps as null) or as an object. */
const entries = (v) => (v && typeof v === 'object' ? Object.entries(v) : []).filter(([, x]) => x !== null && x !== undefined).sort(([a], [b]) => a - b);
/** The endpoint's own reading: anything that isn't 'reader' is a story's quiz (functions/api/quiz.js). */
const isStory = (rec) => rec.mode !== 'reader';
const same = (a, b) => a.question === b.question && JSON.stringify(asList(a.keywordPool)) === JSON.stringify(asList(b.keywordPool));

/** The plan: { updates, counts }. Pure. */
export function planOneEssay(quizzes, answers) {
  const counts = { records: 0, reader: 0, story: 0, already: 0, toChange: 0, approved: 0, drafts: 0, setAside: 0, noEssay: 0, unsafe: 0 };
  const updates = {};
  for (const [slug, rec] of Object.entries(quizzes || {})) {
    if (!rec || typeof rec !== 'object') continue;
    counts.records++;
    if (!isStory(rec)) { counts.reader++; continue; }
    counts.story++;
    const pub = entries(rec.essays);
    const key = entries(answers?.[slug]?.essays);
    if (!pub.length) { counts.noEssay++; continue; }
    if (pub.length === 1 && key.length === 1) { counts.already++; continue; }
    counts.toChange++;
    counts[rec.approvedAt ? 'approved' : 'drafts']++;
    const keyAt = new Map(key);
    const [at, first] = pub[0];
    if (!first.question || !asList(keyAt.get(at)?.keywordPool).length) { counts.unsafe++; continue; }
    const kept = asList(answers[slug].setAsideEssays);
    const added = [...new Set([...pub, ...key].map(([i]) => i))].sort((a, b) => a - b).filter((i) => i !== at)
      .map((i) => ({ ...(pub.find(([p]) => p === i)?.[1] || {}), ...(keyAt.get(i) || {}) }))
      .filter((e) => !kept.some((k) => same(k, e)));
    counts.setAside += added.length;
    updates[`cms_quizzes/${slug}/essays`] = [first];
    updates[`cms_quiz_answers/${slug}/essays`] = [keyAt.get(at)];
    if (added.length) updates[`cms_quiz_answers/${slug}/setAsideEssays`] = [...kept, ...added];
  }
  return { updates, counts };
}

/** Story-mode quizzes that do not have exactly one essay in both records. */
export function notOne(quizzes, answers) {
  return Object.entries(quizzes || {}).filter(([slug, r]) => r && typeof r === 'object' && isStory(r) && (entries(r.essays).length !== 1 || entries(answers?.[slug]?.essays).length !== 1)).length;
}

/** Read, plan, write through the guard, read back and count again. */
export async function runOneEssay(guard, { log = console.log } = {}) {
  const read = () => Promise.all([guard.get('cms_quizzes'), guard.get('cms_quiz_answers')]);
  const [quizzes, answers] = await read();
  const { updates, counts } = planOneEssay(quizzes, answers);
  const c = counts;
  log(`one-essay: ${c.records} quiz record(s): ${c.reader} reader mode (left alone), ${c.story} story mode.`);
  log(`one-essay: story mode: ${c.already} already have one essay; ${c.toChange} to change (${c.approved} approved, ${c.drafts} drafts), ${c.setAside} essay(s) to set aside; ${c.noEssay} with none.`);
  if (c.unsafe) {
    log(`one-essay: STOPPED. ${c.unsafe} quiz(zes) whose first essay has no question, or no keywords of its own. Nothing written.`);
    process.exitCode = 1;
    return { counts, wrong: notOne(quizzes, answers) };
  }
  if (Object.keys(updates).length) await guard.update(updates, { label: 'one essay' });
  guard.summary();
  if (!guard.apply) return { counts, wrong: notOne(quizzes, answers) };
  const wrong = notOne(...await read());
  log(`one-essay: read back; ${c.story - wrong} of ${c.story} story-mode quiz(zes) have exactly one essay in both records.`);
  if (wrong) process.exitCode = 1;
  return { counts, wrong };
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const guard = await openGuard('quiz-one-essay');
  await runOneEssay(guard);
}
