// QUIZ-1 — A QUIZ'S QUESTIONS AND ITS ANSWERS LIVE IN TWO NODES. Pure, no imports.
//
//   cms_quizzes/{slug}         public: the questions and the options, and the editorial fields
//   cms_quiz_answers/{slug}    founders and the server only: everything that marks an answer
//
// The answers node holds, by position:
//   mcqs[i]     { correctAnswer, explanation }
//   hardball    { keywords, minMatches }
//   essays[i]   { keywordPool, requiredMatches }
//   setAsideEssays   the essays ruling 103 took off a story's quiz, whole. Nothing reads them.
//   setAsideQuestions   the same, for the five questions ruling 105 took off the one quiz that had fifteen.
//
// helperText stays public: QuizHardball shows it to the reader under the question.
//
// Used by the founders' quiz page (saves the split, reads it back merged), the quiz endpoint (reads
// the answers), and scripts/quizzes/split-answers.mjs (the one-off migration).

export const MCQ_ANSWER_FIELDS = Object.freeze(['correctAnswer', 'explanation']);
export const HARDBALL_ANSWER_FIELDS = Object.freeze(['keywords', 'minMatches']);
export const ESSAY_ANSWER_FIELDS = Object.freeze(['keywordPool', 'requiredMatches']);

const pick = (o, keys) => {
  const out = {};
  for (const k of keys) if (o && o[k] !== undefined) out[k] = o[k];
  return out;
};
const omit = (o, keys) => {
  const out = {};
  for (const [k, v] of Object.entries(o || {})) if (!keys.includes(k)) out[k] = v;
  return out;
};
// RTDB hands back an array as an object when it has gaps; read either by position.
const list = (v) => (Array.isArray(v) ? v : v && typeof v === 'object' ? Object.keys(v).sort((a, b) => a - b).map((k) => v[k]) : []);

/** { public, answers } from a whole quiz (what generate-quiz returns, or a legacy record). */
export function splitQuiz(quiz) {
  const q = quiz || {};
  const pub = omit(q, ['mcqs', 'hardball', 'essays']);
  const answers = {};
  if (q.mcqs !== undefined) {
    pub.mcqs = list(q.mcqs).map((m) => omit(m, MCQ_ANSWER_FIELDS));
    answers.mcqs = list(q.mcqs).map((m) => pick(m, MCQ_ANSWER_FIELDS));
  }
  if (q.hardball !== undefined) {
    pub.hardball = omit(q.hardball, HARDBALL_ANSWER_FIELDS);
    answers.hardball = pick(q.hardball, HARDBALL_ANSWER_FIELDS);
  }
  if (q.essays !== undefined) {
    pub.essays = list(q.essays).map((e) => omit(e, ESSAY_ANSWER_FIELDS));
    answers.essays = list(q.essays).map((e) => pick(e, ESSAY_ANSWER_FIELDS));
  }
  return { public: pub, answers };
}

/**
 * What the founders' page writes when it saves a quiz: the public record whole, and the three parts of the
 * private record a quiz owns, one path each. setAsideEssays and setAsideQuestions (what rulings
 * 103 and 105 took off, scripts/quizzes/) are nobody's to write here, so a save leaves them where they are.
 */
export function quizSavePaths(slug, quiz) {
  const { public: pub, answers } = splitQuiz(quiz);
  const paths = { [`cms_quizzes/${slug}`]: pub };
  for (const part of ['mcqs', 'hardball', 'essays']) paths[`cms_quiz_answers/${slug}/${part}`] = answers[part] ?? null;
  return paths;
}

/** The whole quiz again, from its two halves. Answers win over anything left in the public half. */
export function mergeQuiz(pub, answers) {
  const q = { ...(pub || {}) };
  const a = answers || {};
  if (q.mcqs !== undefined || a.mcqs !== undefined) {
    const pm = list(q.mcqs); const am = list(a.mcqs);
    q.mcqs = pm.map((m, i) => ({ ...m, ...(am[i] || {}) }));
  }
  if (q.hardball !== undefined || a.hardball !== undefined) q.hardball = { ...(q.hardball || {}), ...(a.hardball || {}) };
  if (q.essays !== undefined || a.essays !== undefined) {
    const pe = list(q.essays); const ae = list(a.essays);
    q.essays = pe.map((e, i) => ({ ...e, ...(ae[i] || {}) }));
  }
  return q;
}

/** Does a public record still carry any answer field? (The migration's own check, and a test's.) */
export function carriesAnswers(pub) {
  const q = pub || {};
  if (list(q.mcqs).some((m) => MCQ_ANSWER_FIELDS.some((k) => m && m[k] !== undefined))) return true;
  if (q.hardball && HARDBALL_ANSWER_FIELDS.some((k) => q.hardball[k] !== undefined)) return true;
  if (list(q.essays).some((e) => ESSAY_ANSWER_FIELDS.some((k) => e && e[k] !== undefined))) return true;
  return false;
}

/** Read by position: the quiz's mcqs / essays as arrays, whatever RTDB returned. */
export const asList = list;
