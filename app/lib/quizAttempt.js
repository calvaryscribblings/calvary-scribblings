// QUIZ-1 — WHO MAY TAKE A QUIZ, AND WHAT AN ATTEMPT SCORES. Pure; imports the tier table and the
// site's own access rule (WIN-3).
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
import { grantFor } from './storyAccess.js';

export const HARDBALL_TRIES = 2;
export const ESSAY_MIN_CHARS = 30;      // QuizMain's own floor
export const ANSWER_MAX_CHARS = 6000;   // generous: the longest essay on record is a fraction of this
export const RESET_FAULTS = Object.freeze(['ours', 'other']);

/**
 * WIN-3, ruling 87 — DOES THIS READ OPEN THE QUIZ? Asked by the endpoint and by the card. A read counts if
 * the story was open to everyone when it was made, or if this reader can open the whole story now.
 *   story   its record or index entry
 *   readAt  storyReads/{slug}/{uid}: when /api/hit claimed the read, in ms; null for no read
 *   access  what this reader may open now: 'full' | 'preview' | 'reader', by grantFor, and 'full' for a gift
 */
export function readCounts({ story, readAt, access }) {
  if (readAt === null || readAt === undefined) return false;
  if (access !== 'preview') return true;
  return Number.isFinite(readAt) && grantFor(story, { tier: 'free', now: readAt }).access !== 'preview';
}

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

// ── RULING 1 (Ikenna, 29 Nov 2026): ALL-TIME POINTS AFTER A FOUNDER RESET ─────────────────────────
// After an OUR-FAULT reset the retake's points REPLACE the earlier attempt's; after ANY OTHER reset
// the retake earns no all-time points. Points are never paid twice.
//
// A reset deletes the submission, so it first keeps what that submission had paid in
// quiz_resets/{uid}/{slug}.prior (functions/api/admin/reset-attempt.js). The retake's submission then
// carries `pointsAwarded` = what this quiz has paid into points/{uid}/total ALL TOLD, and `paid`, the
// dated pieces that make it up, so the audit's windowed quiz term (quizPointsInWindow) certifies a
// total that moved twice: once for the first attempt, once for the retake's change.

/** The dated payments a submission stands for: its `paid` ledger, or (older shape) one piece. */
export function paidPieces(sub) {
  if (!sub || typeof sub !== 'object') return [];
  if (Array.isArray(sub.paid)) {
    return sub.paid.filter((p) => p && Number(p.amount)).map((p) => ({ at: Number(p.at) || 0, amount: Number(p.amount) }));
  }
  const n = Number(sub.pointsAwarded) || 0;
  return n ? [{ at: Number(sub.submittedAt) || 0, amount: n }] : [];
}

/**
 * What an all-time attempt pays.
 *   prior   quiz_resets/{uid}/{slug}.prior (what the reset submission had paid), or null
 *   fault   that reset's fault, 'ours' | 'other'
 *   earned  this attempt's points by the tier table
 * → { pointsAwarded, change, paid }
 *   pointsAwarded  the quiz's all-time points from now on (the submission's field)
 *   change         what points/{uid}/total moves by (its history line's amount)
 *   paid           the submission's ledger, or null for a first attempt (the shape before QUIZ-1)
 */
export function allTimePayment({ prior, fault, earned, now }) {
  if (!prior) return { pointsAwarded: earned, change: earned, paid: null };
  const before = Number(prior.pointsAwarded) || 0;
  const pointsAwarded = fault === 'ours' ? earned : before;
  const change = pointsAwarded - before;
  const pieces = paidPieces(prior);
  return { pointsAwarded, change, paid: change !== 0 ? [...pieces, { at: now, amount: change }] : pieces };
}

/** The leaderboard audit's quiz term for one submission: the points it paid inside the window. */
export function quizPointsInWindow(sub, inWindow) {
  if (!sub || typeof sub !== 'object') return 0;
  if (Array.isArray(sub.paid)) return paidPieces(sub).reduce((s, p) => s + (inWindow(p.at) ? p.amount : 0), 0);
  return inWindow(sub.submittedAt) && typeof sub.pointsAwarded === 'number' ? sub.pointsAwarded : 0;
}

/** The history line of a retake that changed the total. */
export function retakeDescription(slug, label, before) {
  return `${historyDescription(slug, label)} (retake, replaces ${before})`;
}
