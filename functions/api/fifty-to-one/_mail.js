// FTO-2.4a — the Fifty to One confirmation email: sent once, by the entry Function, and retried by
// the mail tick when a send fails. Words and layout: app/lib/fiftyToOneMail.js.
//
// EXACTLY ONCE, TWO WAYS.
//   1. THE LEDGER (fifty_to_one/mail/{entryNo}, or test/mail/{T-nnn}): a create-only claim before the
//      first send, and a compare-and-swap before every retry, so only one request ever sends for an
//      entry at a time. The outcome is recorded after: sent (with Resend's id) or failed (why).
//   2. RESEND'S IDEMPOTENCY KEY, the same for every attempt at one entry ("fifty-to-one-<entryNo>"):
//      a send that timed out after Resend accepted it, and is then retried, is answered with the
//      first send's result and never delivered twice. Resend keeps a key for 24 hours, so retries
//      stop at 23 hours (GIVE_UP_AFTER_MS) and the entry is marked gave_up for the admin to see.
//
// A FAILED SEND NEVER FAILS THE ENTRY. The entry is recorded before the email is tried; a failure is
// written to the ledger, the writer's screen simply doesn't claim an email went, and the mail tick
// (/api/fifty-to-one/mail-tick, run every 15 minutes by .github/workflows/proofs-mail.yml) tries
// again: a failed send at once, a send left "sending" by a request that died after 10 minutes, up to
// six attempts in all.
//
// Logs carry counts and outcome codes only: never an address, a name, a title or a number.

import { isId } from '../../../app/lib/ids.js';
import { FTO_PATHS } from '../../../app/lib/fiftyToOneEntry.js';
import { composeConfirmation, MAIL_SENDER_NAME, MAIL_REPLY_TO } from '../../../app/lib/fiftyToOneMail.js';
import { readPath, readKeys, putIfAbsent, putIfUnchanged, patchRoot } from './_fto.js';

export const RESEND_API = 'https://api.resend.com/emails';
export const RETRY_STALE_MS = 10 * 60_000;
export const MAX_ATTEMPTS = 6;
export const GIVE_UP_AFTER_MS = 23 * 3_600_000;
export const idempotencyKey = (entryNo) => `fifty-to-one-${entryNo}`;
const ledgerPath = (entryNo, test) => (test ? `${FTO_PATHS.testMailRoot}/${entryNo}` : FTO_PATHS.mail(entryNo));

/** One send through Resend. { sent: true, emailId } or { sent: false, why }. Never throws. */
export async function sendConfirmation(env, to, entry, { within } = {}) {
  if (!env.RESEND_API_KEY || !env.FROM_EMAIL) return { sent: false, why: 'mail_not_configured' };
  if (typeof to !== 'string' || !to.includes('@')) return { sent: false, why: 'no_address' };
  const m = composeConfirmation(entry);
  try {
    const res = await fetch(RESEND_API, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey(entry.entryNo) },
      body: JSON.stringify({ from: `${MAIL_SENDER_NAME} <${env.FROM_EMAIL}>`, to: [to], reply_to: MAIL_REPLY_TO, subject: m.subject, html: m.html, text: m.text }),
      signal: AbortSignal.timeout(Math.max(1, Math.min(10_000, Number.isFinite(within) ? within : 10_000))),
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

/**
 * The first send, from the entry Function, after the entry is recorded. Never throws. FTO-3.4:
 * `within` (ms) is the time the entry has left; a send cut short is the mail tick's to finish.
 */
export async function claimAndSend(env, token, { to, entry, now, within }) {
  const path = ledgerPath(entry.entryNo, entry.test);
  const base = { firstAt: now, attempts: 1 };
  const started = Date.now();
  const left = () => (Number.isFinite(within) ? Math.max(1, within - (Date.now() - started)) : undefined);
  try {
    if (!(await putIfAbsent(env, token, path, { ...base, state: 'sending', at: now }, { within: left() }))) return { sent: false, why: 'claimed' };
  } catch {
    return { sent: false, why: 'ledger_unavailable' };   // nothing claimed and nothing sent; the tick finds an entry with no ledger
  }
  const r = await sendConfirmation(env, to, entry, { within: left() });
  try { await patchRoot(env, token, { [path]: outcome(r, base, now) }, { within: left() }); } catch { /* the tick will find it "sending" and retry */ }
  return r;
}

/** Is this ledger record due another try now? */
export function dueForRetry(rec, now) {
  if (!rec || typeof rec !== 'object') return false;
  if (rec.state === 'failed') return true;
  return rec.state === 'sending' && now - (Number(rec.at) || 0) >= RETRY_STALE_MS;
}

/**
 * One batch of retries, for the mail tick. Reads both ledgers, retries what is due (up to `limit`),
 * and marks as gave_up what has had six attempts or passed 23 hours. Returns counts only.
 */
export async function runRetries(env, token, { now = Date.now(), limit = 5 } = {}) {
  const counts = { due: 0, retried: 0, sent: 0, failed: 0, gaveUp: 0, raced: 0, more: false };
  const roots = [
    [FTO_PATHS.mailRoot, `${FTO_PATHS.entry('').replace(/\/$/, '')}`, false],
    [FTO_PATHS.testMailRoot, `${FTO_PATHS.testEntry('').replace(/\/$/, '')}`, true],
  ];
  const work = [];
  for (const [root, entriesRoot, test] of roots) {
    const [all, entryKeys] = await Promise.all([readPath(env, token, root).then((r) => r.value || {}), readKeys(env, token, entriesRoot)]);
    const valid = (no) => (test ? isId('testEntryNo', no) : isId('entryNo', no));
    for (const [no, rec] of Object.entries(all)) if (valid(no) && dueForRetry(rec, now)) work.push({ no, test });
    // An entry whose first claim never reached the ledger (the database blinked) has no record at
    // all: it is due too. Claimed create-only below, so it can't race the entry Function into a
    // second send. A voided number has an entry record of { state: 'void' }, filtered when read.
    for (const no of entryKeys) if (valid(no) && !(no in all)) work.push({ no, test, unclaimed: true });
  }
  counts.due = work.length;
  for (const { no, test, unclaimed } of work.slice(0, limit)) {
    const path = ledgerPath(no, test);
    let base;
    if (unclaimed) {
      base = { firstAt: now, attempts: 1 };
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
      base = { firstAt, attempts };
      if (!(await putIfUnchanged(env, token, path, { ...base, state: 'sending', at: now }, etag))) { counts.raced++; continue; }
    }
    const [recEntry, who] = await Promise.all([
      readPath(env, token, test ? FTO_PATHS.testEntry(no) : FTO_PATHS.entry(no)),
      readPath(env, token, test ? FTO_PATHS.testIdentity(no) : FTO_PATHS.identity(no)),
    ]);
    const e = recEntry.value || {};
    if (e.state === 'void' || !e.title) {   // a voided number: nothing to confirm; close its ledger
      await patchRoot(env, token, { [path]: { ...base, state: 'void', at: now } }).catch(() => {});
      continue;
    }
    const id = who.value || {};
    const r = await sendConfirmation(env, id.email, {
      entryNo: no, title: e.title, receivedAt: e.receivedAt, fileName: id.fileName, size: e.file?.size || 0, test,
    });
    await patchRoot(env, token, { [path]: outcome(r, base, now) }).catch(() => {});
    counts.retried++;
    r.sent ? counts.sent++ : counts.failed++;
  }
  counts.more = work.length > limit;
  return counts;
}

