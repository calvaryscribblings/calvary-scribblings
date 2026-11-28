#!/usr/bin/env node
// QUIZ-1 — MOVE EVERY QUIZ'S ANSWERS OUT OF PUBLIC VIEW. A one-off: it runs in the go round, after
// a backup, and is retired once it has (scripts/RETIRED-SCRIPTS.md).
//
//   node scripts/quizzes/split-answers.mjs            dry run: counts only, nothing written
//   node scripts/quizzes/split-answers.mjs --apply    through the guard: backup, verify, write
//
// For each cms_quizzes/{slug} that still carries an answer field (app/lib/quizSplit.js), it writes
// the record back with questions and options only, and puts the answers at cms_quiz_answers/{slug}.
// Where cms_quiz_answers/{slug} already exists (the founders' page saved the split since), the
// existing answers stay and only the public record is stripped. A record with nothing to move is
// left alone, so a second run writes nothing.
//
// ORDER (docs/QUIZZES.md §9): the site carrying /api/quiz is live first, then the rules, then this.
// The endpoint reads the answer key from either place, so no quiz is unmarkable at any moment.
//
// It prints counts only: never a slug, a question or an answer (the repository and Actions logs are
// public). It writes through scripts/safety/guard.mjs (SAFETY-1).
import { pathToFileURL } from 'node:url';
import { openGuard } from '../safety/guard.mjs';
import { splitQuiz, carriesAnswers } from '../../app/lib/quizSplit.js';

const BATCH = 40;

/** The plan: { batches: [update…], counts }. Pure. */
export function planSplit(quizzes, answers = {}) {
  const counts = { quizzes: 0, toSplit: 0, alreadyClean: 0, answersAlreadyThere: 0 };
  const updates = [];
  for (const [slug, rec] of Object.entries(quizzes || {})) {
    if (!rec || typeof rec !== 'object') continue;
    counts.quizzes++;
    if (!carriesAnswers(rec)) { counts.alreadyClean++; continue; }
    counts.toSplit++;
    const split = splitQuiz(rec);
    const u = { [`cms_quizzes/${slug}`]: split.public };
    if (answers && answers[slug]) counts.answersAlreadyThere++;
    else u[`cms_quiz_answers/${slug}`] = split.answers;
    updates.push(u);
  }
  const batches = [];
  for (let i = 0; i < updates.length; i += BATCH) batches.push(Object.assign({}, ...updates.slice(i, i + BATCH)));
  return { batches, counts };
}

/** Read, plan, write through the guard, and check. Returns the counts. */
export async function runSplit(guard, { log = console.log } = {}) {
  const [quizzes, answers] = await Promise.all([guard.get('cms_quizzes'), guard.get('cms_quiz_answers')]);
  const { batches, counts } = planSplit(quizzes || {}, answers || {});
  log(`split-answers: ${counts.quizzes} quiz record(s); ${counts.toSplit} carry answers (${counts.answersAlreadyThere} of them already have an answers record); ${counts.alreadyClean} already clean.`);
  for (let i = 0; i < batches.length; i++) await guard.update(batches[i], { label: `split ${i + 1}/${batches.length}` });
  guard.summary();
  if (!guard.apply || !batches.length) return { ...counts, remaining: counts.toSplit };
  const after = await guard.get('cms_quizzes');
  const remaining = Object.values(after || {}).filter((r) => r && typeof r === 'object' && carriesAnswers(r)).length;
  log(`split-answers: re-read; ${remaining} record(s) still carry answers.`);
  if (remaining) process.exitCode = 1;
  return { ...counts, remaining };
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const guard = await openGuard('quiz-split-answers');
  await runSplit(guard);
}
