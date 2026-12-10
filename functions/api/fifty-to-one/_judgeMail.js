// FTO-3.5 — sending the judges' emails (words, layouts and when each goes: app/lib/fiftyToOneJudgeMail.js).
// The entrant emails' path (_mail.js): a ledger, an idempotency key for each email, and the mail tick's
// retry for anything that didn't go.
//
//   THE LEDGER: fifty_to_one/judge_mail/{key} (test/judge_mail/{key} for the test round), the key from
//   planJudgeMail: { kind, uid, state: 'sending'|'sent'|'failed'|'gave_up'|'void', at, firstAt, attempts,
//   sentAt?, emailId?, why? }. Claimed create-only before the first send, and by compare-and-swap before
//   every retry, so one request at a time ever sends a key. Resend's idempotency key is the same for every
//   attempt at one key ("fifty-to-one-judge-<key>", "-test-" in the test round), so a send that timed out
//   after Resend took it is never delivered twice. Retries stop at six attempts or 23 hours (gave_up).
//
//   WHO RUNS IT: the action that makes an email due (a grant, "Send the welcome", opening, a third
//   reading, stepping aside, handing over, closing, "Remind those still reading") hands a run to
//   waitUntil, so the email goes at once; and the mail tick (every 15 minutes) runs it for both rounds,
//   which sends what the clock made due (the 09:00 reminders) and retries what failed. Each run plans from
//   the round as it stands, so a judge removed or an entry gone since is never written to: a claimed
//   email no longer planned is closed as 'void'.
//
// The address is read from the judge's account at send time and never stored, logged or returned: the
// ledger keeps the uid only. Logs carry counts and outcome codes only.

import { mintAccessToken, SCOPES } from '../bookstore/_lib.js';
import { ROUND_PATHS } from '../../../app/lib/fiftyToOneRounds.js';
import { planJudgeMail, composeJudgeMail, isRemindKey, REMIND_HOUR, HAND_REMIND_GAP_MS } from '../../../app/lib/fiftyToOneJudgeMail.js';
import { MAIL_SENDER_NAME, MAIL_REPLY_TO } from '../../../app/lib/fiftyToOneMail.js';
import { londonWallToUtcMs, utcToLondonWall } from '../../../app/lib/londonTime.js';
import { readPath, putIfAbsent, putIfUnchanged, patchRoot } from './_fto.js';
import { RESEND_API, RETRY_STALE_MS, MAX_ATTEMPTS, GIVE_UP_AFTER_MS } from './_mail.js';
import { roundContext } from './_rounds.js';

export const judgeMailKey = (key, test) => `fifty-to-one-judge-${test ? 'test-' : ''}${key}`;
const ledgerPath = (key, test) => `${ROUND_PATHS.judgeMail(test)}/${key}`;

/** Is a ledger record due another try? */
export const dueForRetry = (rec, now) => !!rec && typeof rec === 'object'
  && (rec.state === 'failed' || (rec.state === 'sending' && now - (Number(rec.at) || 0) >= RETRY_STALE_MS));

/** The judge's address, from their account, now. Used for the send and dropped. */
async function addressOf(env, uid, cache) {
  if (!cache.token) cache.token = await mintAccessToken(env.FIREBASE_CLIENT_EMAIL, env.FIREBASE_PRIVATE_KEY, `${SCOPES} https://www.googleapis.com/auth/identitytoolkit`);
  const res = await fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cache.token}` },
    body: JSON.stringify({ localId: [uid] }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`lookup_${res.status}`);
  const u = (await res.json())?.users?.[0];
  return typeof u?.email === 'string' && u.email.includes('@') && u.disabled !== true ? u.email : null;
}

/** One send through Resend. { sent: true, emailId } or { sent: false, why }. Never throws. */
async function send(env, to, mail, key) {
  if (!env.RESEND_API_KEY || !env.FROM_EMAIL) return { sent: false, why: 'mail_not_configured' };
  if (typeof to !== 'string' || !to.includes('@')) return { sent: false, why: 'no_address' };
  try {
    const res = await fetch(RESEND_API, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json', 'Idempotency-Key': key },
      body: JSON.stringify({ from: `${MAIL_SENDER_NAME} <${env.FROM_EMAIL}>`, to: [to], reply_to: MAIL_REPLY_TO, subject: mail.subject, html: mail.html, text: mail.text }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return { sent: false, why: `resend_${res.status}` };
    const j = await res.json().catch(() => ({}));
    return { sent: true, emailId: typeof j?.id === 'string' ? j.id : null };
  } catch (e) {
    return { sent: false, why: e?.name === 'TimeoutError' ? 'resend_timeout' : 'resend_error' };
  }
}

/** 09:00 London today, as an instant. */
const nineToday = (now) => londonWallToUtcMs(`${utcToLondonWall(now).slice(0, 10)}T${String(REMIND_HOUR).padStart(2, '0')}:00`);
const isAutoRemind = (key) => /^(two_)?remind_[^_]+_\d{4}-\d{2}-\d{2}$/.test(key);
/** A founder's last "Remind those still reading" to a judge, in either round (FTO-4.1). */
export const handRemindedAt = (ctx, uid) => Math.max(Number(ctx.round?.reminders?.[uid]) || 0, Number(ctx.roundTwo?.reminders?.[uid]) || 0) || null;

/**
 * One run for one round (test or real): plan, then claim and send what's new, retry what failed, and
 * close what is no longer planned. → counts only: { planned, due, sent, failed, gaveUp, void, raced, more }.
 */
export async function runJudgeMail(env, token, { now = Date.now(), test = false, limit = 10 } = {}) {
  const counts = { planned: 0, due: 0, sent: 0, failed: 0, gaveUp: 0, void: 0, raced: 0, more: false };
  const ctx = await roundContext(env, token, test);
  const ledger = (await readPath(env, token, ROUND_PATHS.judgeMail(test))).value || {};
  const plan = planJudgeMail({ round: ctx.round, roundTwo: ctx.roundTwo, judges: ctx.judges, activeNos: ctx.activeNos, activeTwo: ctx.activeTwo, now, test });
  counts.planned = plan.size;

  // claimed and failed, but no longer planned (a judge removed, entries gone, the moment passed): closed
  for (const [key, rec] of Object.entries(ledger)) {
    if (plan.has(key) || !dueForRetry(rec, now)) continue;
    const { value, etag } = await readPath(env, token, ledgerPath(key, test), { etag: true });
    if (!dueForRetry(value, now)) { counts.raced++; continue; }
    if (await putIfUnchanged(env, token, ledgerPath(key, test), { ...value, state: 'void', at: now }, etag)) counts.void++;
    else counts.raced++;
  }

  const work = [];
  for (const p of plan.values()) {
    const rec = ledger[p.key];
    if (!rec) {
      // FTO-3.5b: no judge gets two reminders within 12 hours, whichever came first. The 09:00 reminder
      // skips a judge reminded in the 12 hours before 09:00, or since (by hand); the button counts every
      // reminder (rounds.js)
      if (isAutoRemind(p.key) && reminded(ledger, p.uid, nineToday(now) - HAND_REMIND_GAP_MS, handRemindedAt(ctx, p.uid))) continue;
      work.push({ p, fresh: true });
    } else if (dueForRetry(rec, now)) work.push({ p });
  }
  counts.due = work.length;
  const cache = {};
  for (const { p, fresh } of work.slice(0, limit)) {
    const path = ledgerPath(p.key, test);
    let base;
    if (fresh) {
      base = { kind: p.kind, uid: p.uid, firstAt: now, attempts: 1 };
      if (!(await putIfAbsent(env, token, path, { ...base, state: 'sending', at: now }))) { counts.raced++; continue; }
    } else {
      const { value: rec, etag } = await readPath(env, token, path, { etag: true });
      if (!dueForRetry(rec, now)) { counts.raced++; continue; }
      const firstAt = Number(rec.firstAt) || now;
      const attempts = (Number(rec.attempts) || 1) + 1;
      if (attempts > MAX_ATTEMPTS || now - firstAt >= GIVE_UP_AFTER_MS) {
        if (await putIfUnchanged(env, token, path, { ...rec, state: 'gave_up', at: now }, etag)) counts.gaveUp++;
        else counts.raced++;
        continue;
      }
      base = { kind: p.kind, uid: p.uid, firstAt, attempts };
      if (!(await putIfUnchanged(env, token, path, { ...base, state: 'sending', at: now }, etag))) { counts.raced++; continue; }
    }
    let r;
    try {
      const mail = composeJudgeMail(p.kind, p.data, { test });
      const to = await addressOf(env, p.uid, cache).catch(() => undefined);
      r = to === undefined ? { sent: false, why: 'lookup' } : await send(env, to, mail, judgeMailKey(p.key, test));
    } catch {
      r = { sent: false, why: 'compose' };
    }
    const done = r.sent ? { ...base, state: 'sent', at: now, sentAt: now, emailId: r.emailId ?? null } : { ...base, state: 'failed', at: now, why: r.why };
    await patchRoot(env, token, { [path]: done }).catch(() => {});
    r.sent ? counts.sent++ : counts.failed++;
  }
  counts.more = work.length > limit;
  return counts;
}

/** Has this judge had a reminder (on its way, or sent) since `since`? */
function reminded(ledger, uid, since, handAt) {
  if (Number(handAt) >= since) return true;
  return Object.entries(ledger).some(([key, rec]) => isRemindKey(key, uid) && rec && typeof rec === 'object'
    && rec.state !== 'void' && rec.state !== 'gave_up' && (Number(rec.sentAt) || Number(rec.firstAt) || 0) >= since);
}

/**
 * After an action that makes an email due: a run for that round, handed to waitUntil so it outlives the
 * response. Without waitUntil (a test calling the handler), nothing: the mail tick sends it.
 */
export function sendSoon(context, token, { test = false, now = Date.now() } = {}) {
  const waitUntil = context?.waitUntil;
  if (typeof waitUntil !== 'function') return;
  const run = runJudgeMail(context.env, token, { now, test }).catch((e) => {
    console.error(`[fifty-to-one/judge-mail] run failed (${e?.name || 'Error'})`);
  });
  waitUntil.call(context, run);
}
