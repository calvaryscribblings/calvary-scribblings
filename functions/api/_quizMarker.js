// QUIZ-1 — THE MARKER: the Claude call that marks a hardball answer and the essays, its prompts, and
// the caps on it. Used by functions/api/quiz.js (the quiz endpoint). /api/evaluate-quiz, which shared
// it until the switch-over, was retired in QUIZ-1 GO (29 Nov 2026).
//
// Underscore-prefixed, so Pages does not route it.
import { capFromEnv } from './_ratelimit.js';
import { MARKER_DAY_CAP, EDITION_MARKER_DAY_CAP } from '../../app/lib/quizEditions.js';

export const MARKER_MODEL = 'claude-sonnet-4-6';

// ═══════════════════════════════════════════════════════════════════════════════════════
// THE CAPS, AND WHERE THE NUMBERS CAME FROM
// ═══════════════════════════════════════════════════════════════════════════════════════
//
// This endpoint turns a signed-in reader's request into a paid Anthropic call. Before the
// Fortress Audit there was NO ceiling of any kind: `attemptIndex` arrives in the request
// body and only selects which system prompt to use, so one account in a loop was an
// unbounded bill. These caps close that.
//
// ── THE DERIVATION ─────────────────────────────────────────────────────────────────────
//
// Measured against the live database on 23 Aug 2026 — 1,398 submissions by 78 readers
// across 84 days, against the 160 quizzes that exist:
//
//   submissions per reader per day    median 3 · p90 11 · p99 32 · MAX EVER 46
//   submissions per day, platform     median 7 · MAX EVER 119
//   attempts per quiz                 1,248 first attempts, 144 second — never a third
//
// A submission costs at most TWO calls here: one `hardball`, one `essays` batch. So the
// busiest reader-day ever recorded is 46 × 2 = 92 calls, and the busiest platform-day ever
// is 119 × 2 = 238 calls.
//
//   PER READER, PER DAY — 200
//     2.2× the busiest reader-day ever recorded. Also below the ceiling the catalogue
//     itself imposes: 160 quizzes × 2 attempts × 2 calls = 640 calls is the most a reader
//     could EVER generate, and nobody has come within a quarter of that in a day.
//
//   PER READER, PER MINUTE — 12
//     Six submissions a minute. A submission means reading a story and writing essay
//     answers; the busiest reader-day on record averages one submission every thirty
//     minutes. This is an order of magnitude above human pace and it stops a tight loop
//     within seconds rather than within a day.
//
//   PLATFORM, PER DAY — 1,000
//     4.2× the busiest platform-day ever recorded. This is the circuit breaker, not the
//     working limit: at roughly $0.015–0.02 a call (claude-sonnet-4-6 at $3/$15 per Mtok,
//     ~3k input tokens for a median story plus up to 1,024 output), it bounds this
//     endpoint at about $15–20 on its very worst day, against no bound at all before.
//
// ⚠ A LEGITIMATE READER MUST NEVER HIT THE WALL. That is the property these numbers are
// chosen for, and it is why every one of them is a MULTIPLE of the observed maximum rather
// than a percentage above the average. If the library grows past 160 quizzes, or a reading
// contest changes what "busy" means, raise them by env rather than removing them — see
// capFromEnv(), which cannot be set to zero or disabled.
//
// QUIZ-1: the site-wide cap is EDITION_MARKER_DAY_CAP (2,000) while an edition is open, and
// MARKER_DAY_CAP (1,000) otherwise (ruling, 28 Nov). QUIZ_EVAL_GLOBAL_DAY_CAP still overrides both.
export const EVAL_CAPS = (env, uid, { editionOpen = false } = {}) => ([
  { scope: 'evalq', period: 'minute', id: uid, logAs: 'uid', limit: capFromEnv(env, 'QUIZ_EVAL_MINUTE_CAP', 12) },
  { scope: 'evalq', period: 'day', id: uid, logAs: 'uid', limit: capFromEnv(env, 'QUIZ_EVAL_DAY_CAP', 200) },
  { scope: 'evalq', period: 'day', limit: capFromEnv(env, 'QUIZ_EVAL_GLOBAL_DAY_CAP', editionOpen ? EDITION_MARKER_DAY_CAP : MARKER_DAY_CAP) },
]);

export function stripHtml(html) {
  return html
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

export const EVAL_TOOL = {
  name: 'evaluate_answers',
  description: 'Evaluate reader answers against a literary story.',
  input_schema: {
    type: 'object',
    properties: {
      hardball: {
        type: 'object',
        properties: {
          passed: { type: 'boolean' },
          confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
          reasoning: { type: 'string' },
        },
        required: ['passed', 'confidence', 'reasoning'],
      },
      essays: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            score: { type: 'integer', minimum: 0, maximum: 1 },
            reasoning: { type: 'string' },
            strengths: { type: 'string' },
            gaps: { type: 'string' },
          },
          required: ['score', 'reasoning', 'strengths', 'gaps'],
        },
      },
    },
  },
};

export const SYSTEM_PROMPT_STRICT = `You are a close-reading evaluator for a literary platform.
You assess whether a reader's answer demonstrates genuine engagement with a specific story.
Be strict about evidence of close reading — a correct general answer about themes is not enough without grounding in the text.
Be forgiving of synonyms, paraphrases, and imperfect phrasing — reward understanding over word-for-word recall.
A genuine reader who close-read the story should pass. Someone who skimmed or used a summary should not.`;

export const SYSTEM_PROMPT_SOFT = `You are a close-reading evaluator for a literary platform. The reader has already failed one attempt at this question and is now on their second and final try.

Lower the bar slightly. Accept answers that demonstrate engagement with the specific story even when phrased thematically — as long as the reader anchors their answer to the text.

An anchored answer references a specific moment, scene, character action, object, image, line of dialogue, or detail from the story. The reader doesn't need to quote the exact words. They can paraphrase or interpret, as long as you can tell they're pointing at something in the text rather than speaking abstractly.

Pass: anchored thematic readings, paraphrases of specific moments, accurate interpretations grounded in the story.

Fail: answers that stay purely abstract or generic — readings that could apply to any story with similar themes, with no anchor in this specific text. Also fail answers that contradict the story's content.

Be more generous than you would be on a first attempt, but don't pass empty close reading.`;

export function buildHardballPrompt(title, author, storyText, hardball, answer) {
  return `Story: "${title}" by ${author}

Full text:
"""
${storyText}
"""

Comprehension check question:
"${hardball.question}"

Concept hints (specific details or phrasings the quiz creator expected):
${hardball.keywords.join(', ')}

Reader's answer:
"${answer}"

Evaluate whether this answer demonstrates that the reader close-read the story. Call the evaluate_answers tool with a hardball result only.`;
}

export function buildEssaysPrompt(title, author, storyText, essays, answers) {
  const blocks = essays.map((essay, i) => `Essay ${i + 1}:
Question: "${essay.question}"
Thematic keywords: ${essay.keywordPool.join(', ')}
Reader's answer: "${answers[i] || ''}"
`).join('\n');

  return `Story: "${title}" by ${author}

Full text:
"""
${storyText}
"""

${blocks}
Evaluate each essay answer for genuine engagement with the story. Call the evaluate_answers tool with an essays array.`;
}

// ── ONE CALL, AND ONE MORE TRY (WIN-2) ─────────────────────────────────────────────────────
//
// While an edition is open only Claude marks, so a call that failed for a moment is asked once more.
// Both tries share one 45 seconds; the second starts only with 15 of them left. Chosen, not measured.
// The status codes: https://platform.claude.com/docs/en/api/errors
const MARKER_MS = 45_000;
const SECOND_TRY_MS = 15_000;
const WAIT_MS = 1_000;
const WAIT_MAX_MS = 5_000;

/** A type or a code from Claude's reply, only if it is a plain identifier: never a sentence. */
const word = (v) => (typeof v === 'string' && /^[a-z][a-z0-9_]{0,59}$/.test(v) ? v : null);

/**
 * Why a call failed: `reason` is 'credit', 'key', 'busy' or 'other'; `detail` is the status, the type and
 * the error code and nothing else, so it may be logged and mailed. Claude's own message is never kept.
 */
export class MarkerError extends Error {
  constructor(reason, detail, { again = false, waitMs = WAIT_MS } = {}) {
    super(`marker ${detail}`);
    this.name = 'MarkerError';
    Object.assign(this, { reason, detail, again, waitMs });
  }
}

async function refusal(res) {
  const error = (await res.json().catch(() => null))?.error;
  const { status } = res;
  const type = word(error?.type), code = word(error?.details?.error_code);
  const message = typeof error?.message === 'string' ? error.message : '';
  // A tier's spend cap is a 429 with this code. A limit set in the console is a 400 whose message says
  // "API usage limits", and an empty balance is a 400 whose message says "credit".
  const credit = status === 402 || type === 'billing_error' || code === 'enforced_spend_limit_reached'
    || (status === 400 && /credit|billing|spend(ing)? limit|usage limit/i.test(message));
  const passing = [408, 409, 429].includes(status) || status >= 500;
  const reason = credit ? 'credit' : status === 401 || status === 403 ? 'key' : passing ? 'busy' : 'other';
  const told = res.headers.get('x-should-retry');
  const after = Number.parseFloat(res.headers.get('retry-after'));
  return new MarkerError(reason, [status, type, code].filter(Boolean).join(' '), {
    again: told === 'true' || (told !== 'false' && passing && !credit),
    waitMs: after >= 0 ? Math.min(after * 1000, WAIT_MAX_MS) : WAIT_MS,
  });
}

/** No whole reply: too slow (never asked again), or the connection dropped (asked again). */
const noReply = (e) => (e?.name === 'TimeoutError' || e?.name === 'AbortError'
  ? new MarkerError('busy', 'timed out')
  : new MarkerError('busy', 'connection dropped', { again: true }));

async function askOnce(env, { kind, prompt, soft }, timeoutMs) {
  let res, text;
  try {
    res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({
        model: MARKER_MODEL,
        max_tokens: 1024,
        system: soft ? SYSTEM_PROMPT_SOFT : SYSTEM_PROMPT_STRICT,
        tools: [EVAL_TOOL],
        tool_choice: { type: 'tool', name: 'evaluate_answers' },
        messages: [{ role: 'user', content: prompt }],
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (res.ok) text = await res.text();
  } catch (e) { throw noReply(e); }
  if (!res.ok) throw await refusal(res);

  let data = null;
  try { data = JSON.parse(text); } catch { /* malformed, below */ }
  const out = Array.isArray(data?.content) ? data.content.find((b) => b?.type === 'tool_use' && b.name === 'evaluate_answers')?.input : null;
  if (data && !out) throw new MarkerError('other', `${res.status} no result`);
  const malformed = !out
    || (kind === 'hardball' && typeof out.hardball?.passed !== 'boolean')
    || (kind === 'essays' && (!Array.isArray(out.essays) || out.essays.some((e) => typeof e?.score !== 'number')));
  if (malformed) throw new MarkerError('other', `${res.status} malformed result`);
  return out;
}

/**
 * One marking. `kind` is 'hardball' or 'essays'; `soft` picks the second-try prompt. Returns the tool's
 * input ({ hardball } or { essays }), checked for shape. THROWS a MarkerError on any failure: the caller
 * decides between the keyword fallback and refusing, and an edition never falls back.
 * `now` and `wait` are the test seam.
 */
export async function callMarker(env, { kind, prompt, soft = false, now = () => Date.now(), wait = (ms) => new Promise((ok) => setTimeout(ok, ms)) }) {
  if (!env.ANTHROPIC_API_KEY) throw new MarkerError('other', 'no key is set');
  const until = now() + MARKER_MS;
  try {
    return await askOnce(env, { kind, prompt, soft }, MARKER_MS);
  } catch (e) {
    if (!e.again || until - now() - e.waitMs < SECOND_TRY_MS) throw e;
    await wait(e.waitMs);
    return askOnce(env, { kind, prompt, soft }, until - now());
  }
}
