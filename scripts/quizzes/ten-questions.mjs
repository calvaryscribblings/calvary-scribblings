#!/usr/bin/env node
// WIN-4.2, RULING 105 — A STORY'S QUIZ HAS TEN QUESTIONS. A one-off for the one story quiz made at a bound book's
// size (fifteen). It runs once the site that drops a page's extra answers is live, and is retired after Winter
// (scripts/RETIRED-SCRIPTS.md).
//
//   node scripts/quizzes/ten-questions.mjs            dry run: counts only, nothing written
//   node scripts/quizzes/ten-questions.mjs --apply    through the guard: backup, verify, write
//
// It keeps the first ten questions, in the order they are in, so a result already earned still lines up with
// them. The rest go whole, with their answers and explanations, to cms_quiz_answers/{slug}/setAsideQuestions: a
// name nothing reads, private to the founders and the server, which a founder's save leaves alone
// (quizSavePaths, app/lib/quizSplit.js). Three paths, ONE update: no submission, attempt, point or score.
//
// It writes only when EXACTLY ONE story-mode quiz is without ten questions, that one has more than ten, and
// each of its questions stands beside its own answer. Anything else: it stops.
//
// It prints counts only: never a slug, a question or an answer (the repository and Actions logs are public).
import { pathToFileURL } from 'node:url';
import { openGuard } from '../safety/guard.mjs';
import { asList } from '../../app/lib/quizSplit.js';

export const QUESTIONS = 10;
/** [[position, value]…] in order. RTDB hands a list back as an array (gaps as null) or as an object. */
const entries = (v) => (v && typeof v === 'object' ? Object.entries(v) : []).filter(([, x]) => x !== null && x !== undefined).sort(([a], [b]) => a - b);
/** The endpoint's own reading: anything that isn't 'reader' is a story's quiz (functions/api/quiz.js). */
const isStory = (rec) => rec.mode !== 'reader';
/** A question that can be marked: words, options, and an answer among them. */
const whole = (q, a) => !!q?.question && Number.isInteger(a?.correctAnswer) && a.correctAnswer >= 0 && a.correctAnswer < asList(q.options).length;

/** The plan: { updates, counts }. Pure. `updates` is empty unless it is safe to write. */
export function planTenQuestions(quizzes, answers) {
  const counts = { records: 0, reader: 0, story: 0, ten: 0, not: 0, approved: 0, had: 0, setAside: 0, unsafe: 0 };
  const updates = {};
  for (const [slug, rec] of Object.entries(quizzes || {})) {
    if (!rec || typeof rec !== 'object') continue;
    counts.records++;
    if (!isStory(rec)) { counts.reader++; continue; }
    counts.story++;
    const pub = entries(rec.mcqs);
    const key = entries(answers?.[slug]?.mcqs);
    if (pub.length === QUESTIONS && key.length === QUESTIONS) { counts.ten++; continue; }
    counts.not++;
    if (rec.approvedAt) counts.approved++;
    counts.had = Math.max(counts.had, pub.length);
    const paired = pub.length === key.length && pub.every(([at, q], i) => key[i][0] === at && whole(q, key[i][1]));
    if (pub.length <= QUESTIONS || !paired) { counts.unsafe++; continue; }
    const aside = pub.slice(QUESTIONS).map(([, q], i) => ({ ...q, ...key[QUESTIONS + i][1] }));
    counts.setAside += aside.length;
    updates[`cms_quizzes/${slug}/mcqs`] = pub.slice(0, QUESTIONS).map(([, q]) => q);
    updates[`cms_quiz_answers/${slug}/mcqs`] = key.slice(0, QUESTIONS).map(([, a]) => a);
    // Put back by a stale save and cut again: what was set aside before stays, never twice.
    const kept = asList(answers[slug].setAsideQuestions);
    const added = aside.filter((q) => !kept.some((k) => k.question === q.question));
    if (added.length) updates[`cms_quiz_answers/${slug}/setAsideQuestions`] = [...kept, ...added];
  }
  return { updates: counts.not === 1 && !counts.unsafe ? updates : {}, counts };
}

/** Read, plan, write through the guard, read back and count again. */
export async function runTenQuestions(guard, { log = console.log } = {}) {
  const read = () => Promise.all([guard.get('cms_quizzes'), guard.get('cms_quiz_answers')]);
  const { updates, counts: c } = planTenQuestions(...await read());
  log(`ten-questions: ${c.records} quiz record(s): ${c.reader} reader mode (left alone), ${c.story} story mode.`);
  log(`ten-questions: story mode: ${c.ten} have ${QUESTIONS} questions; ${c.not} do not.`);
  if (c.not === 0) { log('ten-questions: nothing to change.'); return { counts: c, wrong: 0 }; }
  if (c.not !== 1 || c.unsafe) {
    log(c.not !== 1 ? `ten-questions: STOPPED. Expected exactly 1, found ${c.not}. Nothing written.`
      : `ten-questions: STOPPED. The one found has too few questions, or a question without its own answer. Nothing written.`);
    process.exitCode = 1;
    return { counts: c, wrong: c.not };
  }
  log(`ten-questions: it has ${c.had} (${c.approved ? 'approved' : 'a draft'}); ${c.setAside} to set aside.`);
  await guard.update(updates, { label: 'ten questions' });
  guard.summary();
  if (!guard.apply) return { counts: c, wrong: c.not };
  const after = planTenQuestions(...await read()).counts;
  log(`ten-questions: read back; ${after.ten} of ${after.story} story-mode quiz(zes) have exactly ${QUESTIONS} questions in both records.`);
  if (after.not) process.exitCode = 1;
  return { counts: c, wrong: after.not };
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  await runTenQuestions(await openGuard('quiz-ten-questions'));
}
