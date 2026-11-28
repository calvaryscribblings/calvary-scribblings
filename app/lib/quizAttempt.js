// QUIZ-1 — WHO MAY TAKE A QUIZ, AND WHAT AN ATTEMPT SCORES. Pure; imports only the tier table.
// The quiz endpoint (functions/api/quiz.js) runs these; tests/quiz/attempt.test.mjs holds them.
//
// THE RULES (docs/QUIZZES.md §5):
//   · ONE ATTEMPT PER STORY, all-time. It scores all-time points by the tier table.
//   · WHILE AN EDITION IS OPEN, everyone also gets ONE EDITION ATTEMPT per approved quiz, quizzes
//     taken before included. An attempt on a quiz the reader had already taken scores for the
//     edition only; a first-ever attempt scores both.
//   · A FOUNDER RESET clears the all-time attempt, so the next attempt scores all-time again (as it
//     always has). For the edition: after an OUR-FAULT reset, the retake replaces the broken
//     attempt's edition score; after any OTHER reset, a reader who had already used their edition
//     attempt on that quiz gets no second one.
//   · An attempt is a hardball (two tries), then the main questions. Two failed tries end it with
//     no points.
import { determineTier } from './quizScoring.js';

export const HARDBALL_TRIES = 2;
export const ESSAY_MIN_CHARS = 30;      // QuizMain's own floor
export const ANSWER_MAX_CHARS = 6000;   // generous: the longest essay on record is a fraction of this
export const RESET_FAULTS = Object.freeze(['ours', 'other']);

/**
 * What a new attempt would score.
 *   submission      quiz_submissions/{uid}/{slug}, or null
 *   edition         the open edition, or null
 *   editionAttempt  editions/{id}/attempts/{uid}/{slug}, or null
 *   editionReset    editions/{id}/resets/{uid}/{slug}, or null
 * → { allTime, edition: id|null, replaces: attemptKey|null }
 */
export function availability({ submission, edition, editionAttempt, editionReset }) {
  const allTime = !submission;
  if (!edition) return { allTime, edition: null, replaces: null };
  if (!editionAttempt) return { allTime, edition: edition.id, replaces: null };
  const ours = editionReset && editionReset.fault === 'ours' && Number(editionReset.at) > Number(editionAttempt.at);
  return ours ? { allTime, edition: edition.id, replaces: editionAttempt.key || null } : { allTime, edition: null, replaces: null };
}
export const canAttempt = (a) => a.allTime || !!a.edition;

/**
 * Check the main answers against the quiz. Returns an error string, or null.
 *   mcqAnswers    one option index per question, each a whole number inside that question's options
 *   essayAnswers  one string per essay, at least ESSAY_MIN_CHARS after trimming, at most ANSWER_MAX_CHARS
 */
export function checkMainAnswers(quiz, mcqAnswers, essayAnswers) {
  const mcqs = quiz.mcqs || [];
  const essays = quiz.essays || [];
  if (!Array.isArray(mcqAnswers) || mcqAnswers.length !== mcqs.length) return 'mcqAnswers must answer every question.';
  for (let i = 0; i < mcqs.length; i++) {
    const n = (mcqs[i].options || []).length;
    if (!Number.isInteger(mcqAnswers[i]) || mcqAnswers[i] < 0 || mcqAnswers[i] >= n) return 'mcqAnswers must answer every question.';
  }
  if (!Array.isArray(essayAnswers) || essayAnswers.length !== essays.length) return 'essayAnswers must answer every essay.';
  for (const e of essayAnswers) {
    if (typeof e !== 'string' || e.trim().length < ESSAY_MIN_CHARS || e.length > ANSWER_MAX_CHARS) return `Each essay needs at least ${ESSAY_MIN_CHARS} characters.`;
  }
  return null;
}

/** Score a finished main section. `answers` is the cms_quiz_answers record; `essayScores` 0/1 each. */
export function scoreMain({ quiz, answers, mcqAnswers, essayScores }) {
  const mcqs = quiz.mcqs || [];
  const essays = quiz.essays || [];
  const key = (answers && answers.mcqs) || [];
  let mcqScore = 0;
  for (let i = 0; i < mcqs.length; i++) if (mcqAnswers[i] === (key[i] || {}).correctAnswer) mcqScore++;
  const essayScore = essayScores.reduce((s, v) => s + (v ? 1 : 0), 0);
  const total = mcqs.length + essays.length;
  const totalPercent = total > 0 ? ((mcqScore + essayScore) / total) * 100 : 0;
  return { mcqScore, essayScore, totalPercent, ...determineTier(totalPercent, quiz.mode || 'story') };
}

/** The history line the card has always written: the slug as a title, then the tier. */
export function historyDescription(slug, label) {
  const title = slug.split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
  return `${title} — ${label}`;
}
