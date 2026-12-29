// WIN-2 — WHEN QUIZ MARKING STOPS, IKENNA HEARS. Used by functions/api/quiz.js; not a route.
//
// One email through the editors' alert service (./_alerts.js), sent in waitUntil: the reader never waits for
// it, and nothing that goes wrong with it can change their answer. A message carries a time, a reason and
// Claude's status, type and error code. Never a reader, a story, an answer, a key or Claude's own words.
import { raiseAlert } from './_alerts.js';

/** The London date and time, in parts. */
function london(at) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London', hourCycle: 'h23', weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit',
  }).formatToParts(at).map((x) => [x.type, x.value]));
  const month = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', month: '2-digit' }).format(at);
  return { time: `${p.hour}:${p.minute}`, day: `${p.weekday} ${p.day} ${p.month}`, date: `${p.year}-${month}-${p.day.padStart(2, '0')}`, hour: p.hour };
}

function raise(context, alert) {
  try { context.waitUntil(raiseAlert(context.env, alert)); }
  catch (e) { console.error(`[quiz] the alert could not be handed over: ${e?.name || 'Error'}`); }
}

const WHY = {
  credit: () => "The site's Claude credit or spending limit has run out. Top it up on the Billing page at platform.claude.com.",
  key: () => "Claude refused the site's key. Ask for the steps to replace it in the platform chat.",
  busy: () => 'Claude was busy or slow to answer. That usually clears by itself.',
  other: (detail) => `Claude's reply wasn't one we expected: ${detail}. Take this line to the platform chat.`,
};

/** A marking failed for good (a MarkerError). At most one email an hour for each reason;
 *  busy, outside an edition, one a day (ruling 90). */
export function markerFailed(context, { error, editionOpen, now, token }) {
  const { reason, detail } = error;
  const at = london(now);
  const stopped = reason === 'credit' || reason === 'key';
  raise(context, {
    kind: 'quiz_marker',
    key: `${reason}-${at.date}${reason === 'busy' && !editionOpen ? '' : `-${at.hour}`}`,
    subject: editionOpen ? "Quizzes can't be marked" : 'Quizzes are being marked by keywords',
    lines: [
      `A reader's quiz couldn't be marked at ${at.time} on ${at.day}, London time.`,
      editionOpen ? "Their try wasn't used." : 'It was marked by keywords instead.',
      ...(editionOpen && stopped ? ['Nobody can finish a quiz until this is put right.'] : []),
      WHY[reason](detail),
    ],
    token,
  });
}

/** The site-wide cap refused an answer (consume's verdict). One email for each of the limiter's days. */
export function siteCapReached(context, { verdict, token }) {
  const reset = Math.round((Date.now() + verdict.retryAfter * 1000) / 60_000) * 60_000;
  raise(context, {
    kind: 'quiz_marker_cap',
    key: new Date(reset - 1).toISOString().slice(0, 10),
    subject: "Quizzes have reached today's limit",
    lines: [`Readers have had ${verdict.limit.toLocaleString('en-GB')} answers marked today, the most the site allows. Marking starts again at ${london(reset).time}, London time.`],
    token,
  });
}
