// FTO-2.7 — the Fifty to One ineligibility email: sent once per eligibility decision, by the team's
// "Email the writer" (ineligible-mail.js), and retried by the 15-minute mail tick when a send fails.
// Words and layout: app/lib/fiftyToOneIneligible.js. Contract: docs/FIFTY-TO-ONE.md.
//
// ONCE PER DECISION. A decision is the entry's eligibility record, identified by its `at` (set by
// /api/fifty-to-one/eligibility on every change). The ledger, fifty_to_one/ineligible_mail/{no} (or
// test/ineligible_mail/{T-nnn}), holds { decision, reason, rule, state, at, attempts, firstAt,
// sentAt?, emailId?, why? }: claimed create-only (or by compare-and-swap over an OLDER decision's
// record) before the send, so two presses can't both send; and Resend's idempotency key is the same
// for every attempt at one decision ("fifty-to-one-ineligible-F2O-017-<decision>"), so a send that
// timed out after Resend took it is never delivered twice. A new decision (marked eligible, then
// ineligible again) is a new email.
//
// The address is read from the identity record at send time and never stored, logged or returned.
// Logs carry counts and outcome codes only.

import { isId } from '../../../app/lib/ids.js';
import { FTO_PATHS, FTO_ROOT } from '../../../app/lib/fiftyToOneEntry.js';
import { composeIneligible } from '../../../app/lib/fiftyToOneIneligible.js';
import { MAIL_SENDER_NAME, MAIL_REPLY_TO } from '../../../app/lib/fiftyToOneMail.js';
import { readPath, putIfAbsent, putIfUnchanged, patchRoot } from './_fto.js';
import { RESEND_API, RETRY_STALE_MS, MAX_ATTEMPTS, GIVE_UP_AFTER_MS } from './_mail.js';

export const INELIGIBLE_MAIL_ROOT = `${FTO_ROOT}/ineligible_mail`;
export const TEST_INELIGIBLE_MAIL_ROOT = `${FTO_ROOT}/test/ineligible_mail`;
export const ineligibleMailPath = (no, test) => `${test ? TEST_INELIGIBLE_MAIL_ROOT : INELIGIBLE_MAIL_ROOT}/${no}`;
export const ineligibleKey = (no, decision) => `fifty-to-one-ineligible-${no}-${decision}`;

/** The decision an entry's eligibility record stands for, or null when it isn't ineligible. */
export function decisionOf(entry) {
  const e = entry?.eligibility;
  if (!entry || entry.state === 'void' || e?.status !== 'ineligible' || !Number.isFinite(Number(e.at))) return null;
  return { at: Number(e.at), reason: e.reason, note: e.note ?? null };
}

/** One send through Resend. { sent: true, emailId } or { sent: false, why }. Never throws. */
export async function sendIneligible(env, to, mail, key) {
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

const outcome = (r, base, now) => (r.sent
  ? { ...base, state: 'sent', at: now, sentAt: now, emailId: r.emailId ?? null }
  : { ...base, state: 'failed', at: now, why: r.why });

/** Compose and send for one entry and decision, then record the outcome. → the send's result. */
async function sendAndRecord(env, token, { no, test, entry, decision, rule, base, now }) {
  const path = ineligibleMailPath(no, test);
  const id = (await readPath(env, token, test ? FTO_PATHS.testIdentity(no) : FTO_PATHS.identity(no))).value || {};
  let mail;
  try {
    mail = composeIneligible({ entryNo: no, title: entry.title, reason: decision.reason, note: decision.note, rule, test });
  } catch {
    await patchRoot(env, token, { [path]: { ...base, state: 'failed', at: now, why: 'reason' } }).catch(() => {});
    return { sent: false, why: 'reason' };
  }
  const r = await sendIneligible(env, id.email, mail, ineligibleKey(no, decision.at));
  await patchRoot(env, token, { [path]: outcome(r, base, now) }).catch(() => {});
  return r;
}

/**
 * The team's "Email the writer". → { ok: true, state, sentAt } | { ok: false, code }.
 *   not_ineligible  the entry isn't (now) ineligible     already  this decision has its email
 */
export async function claimAndSendIneligible(env, token, { no, test, rule = null, now }) {
  const entry = (await readPath(env, token, test ? FTO_PATHS.testEntry(no) : FTO_PATHS.entry(no))).value;
  if (!entry || entry.state === 'void' || !entry.title) return { ok: false, code: 'no_entry' };
  const decision = decisionOf(entry);
  if (!decision) return { ok: false, code: 'not_ineligible' };
  const keepRule = decision.reason === 'other' ? rule : null;
  const path = ineligibleMailPath(no, test);
  const base = { decision: decision.at, reason: decision.reason, rule: keepRule, firstAt: now, attempts: 1 };
  const claim = { ...base, state: 'sending', at: now };
  const { value: prior, etag } = await readPath(env, token, path, { etag: true });
  if (prior && Number(prior.decision) === decision.at) return { ok: false, code: 'already', state: prior.state, sentAt: prior.sentAt || null };
  const claimed = prior ? await putIfUnchanged(env, token, path, claim, etag) : await putIfAbsent(env, token, path, claim);
  if (!claimed) return { ok: false, code: 'already', state: 'sending', sentAt: null };
  const r = await sendAndRecord(env, token, { no, test, entry, decision, rule: keepRule, base, now });
  return { ok: true, state: r.sent ? 'sent' : 'failed', sentAt: r.sent ? now : null };
}

const due = (rec, now) => rec && typeof rec === 'object'
  && (rec.state === 'failed' || (rec.state === 'sending' && now - (Number(rec.at) || 0) >= RETRY_STALE_MS));

/**
 * The mail tick's half for these emails: retry what failed or was left sending, give up after six
 * attempts or 23 hours, and close a record whose decision has since changed ('superseded'). Counts only.
 */
export async function runIneligibleRetries(env, token, { now = Date.now(), limit = 5 } = {}) {
  const counts = { due: 0, retried: 0, sent: 0, failed: 0, gaveUp: 0, superseded: 0, raced: 0, more: false };
  const work = [];
  for (const [root, test] of [[INELIGIBLE_MAIL_ROOT, false], [TEST_INELIGIBLE_MAIL_ROOT, true]]) {
    const all = (await readPath(env, token, root)).value || {};
    for (const [no, rec] of Object.entries(all)) {
      if ((test ? isId('testEntryNo', no) : isId('entryNo', no)) && due(rec, now)) work.push({ no, test });
    }
  }
  counts.due = work.length;
  for (const { no, test } of work.slice(0, limit)) {
    const path = ineligibleMailPath(no, test);
    const { value: rec, etag } = await readPath(env, token, path, { etag: true });
    if (!due(rec, now)) { counts.raced++; continue; }
    const entry = (await readPath(env, token, test ? FTO_PATHS.testEntry(no) : FTO_PATHS.entry(no))).value;
    const decision = decisionOf(entry);
    if (!decision || decision.at !== Number(rec.decision)) {
      if (await putIfUnchanged(env, token, path, { ...rec, state: 'superseded', at: now }, etag)) counts.superseded++;
      else counts.raced++;
      continue;
    }
    const firstAt = Number(rec.firstAt) || now;
    const attempts = (Number(rec.attempts) || 1) + 1;
    if (attempts > MAX_ATTEMPTS || now - firstAt >= GIVE_UP_AFTER_MS) {
      if (await putIfUnchanged(env, token, path, { ...rec, state: 'gave_up', at: now }, etag)) counts.gaveUp++;
      else counts.raced++;
      continue;
    }
    const base = { decision: decision.at, reason: decision.reason, rule: rec.rule ?? null, firstAt, attempts };
    if (!(await putIfUnchanged(env, token, path, { ...base, state: 'sending', at: now }, etag))) { counts.raced++; continue; }
    const r = await sendAndRecord(env, token, { no, test, entry, decision, rule: rec.rule ?? null, base, now });
    counts.retried++;
    r.sent ? counts.sent++ : counts.failed++;
  }
  counts.more = work.length > limit;
  return counts;
}

/** For the admin list: the email's state for the entry's CURRENT decision, or null. */
export function mailForRow(entry, rec) {
  const d = decisionOf(entry);
  if (!d || !rec || Number(rec.decision) !== d.at) return null;
  return { state: rec.state, sentAt: rec.sentAt || null, rule: rec.rule || null };
}
