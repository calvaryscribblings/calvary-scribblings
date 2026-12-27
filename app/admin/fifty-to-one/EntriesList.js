'use client';

// FTO-2.4b — the entries, as /admin/fifty-to-one draws them for a founder (no names) or for the
// names keeper (names). FTO-2.6 (rule 8.2): a REAL entry's files download for the keeper only;
// founders download TEST entries. Both have Withdraw (rules 4.4, 11.3) until 8 April 2027, which
// asks for the address the writer's request came from, then a confirm. What each may see is decided by the server
// (functions/api/fifty-to-one/list.js): this component only draws what it was given. A card per
// entry, so the list reads on a phone too.

import { useState } from 'react';
import { INELIGIBLE_REASONS, NOTE_MAX } from '../../lib/fiftyToOneEntry';
import { countryName } from '../../lib/bookstore/countries';
import { londonReceived } from '../../lib/fiftyToOneCopy';
import { reasonFor, reasonText } from '../../lib/fiftyToOneIneligible';
import { COPY_STATE_WORDS, COPY_FAIL_WORDS } from '../../lib/fiftyToOneJudging';
import { Button, Failure, useAct } from './buttons';

const S = {
  card: { border: '1px solid rgba(240,236,228,0.12)', borderRadius: 10, padding: '0.9rem 1.1rem', marginBottom: '0.75rem', background: '#141419' },
  head: { display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: '6px 14px' },
  no: { fontFamily: 'Cinzel, Georgia, serif', fontWeight: 700, letterSpacing: '0.06em', color: '#c9a84c', fontSize: '1.05rem' },
  title: { fontStyle: 'italic', fontSize: '1.15rem' },
  facts: { margin: '6px 0 0', fontSize: '0.95rem', color: 'rgba(240,236,228,0.7)', lineHeight: 1.55 },
  names: { margin: '8px 0 0', padding: '8px 10px', borderRadius: 8, background: 'rgba(201,168,76,0.08)', fontSize: '1rem', lineHeight: 1.5 },
  row: { display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10, alignItems: 'center' },
  status: { eligible: '#7fd3a0', ineligible: '#f2a7a7', pending: 'rgba(240,236,228,0.6)' },
  void: { opacity: 0.5 },
  flag: { color: '#f2a7a7', fontWeight: 700 },
  dialog: { marginTop: 10, padding: '10px 12px', borderRadius: 8, border: '1px solid rgba(242,167,167,0.35)', background: 'rgba(242,167,167,0.05)' },
};

const MAIL = { sent: 'Sent', sending: 'Sending', failed: 'Failed, retrying', gave_up: 'Not delivered', none: 'Not sent yet', void: '—' };
const REASON = Object.fromEntries(INELIGIBLE_REASONS);
const STATUS = { pending: 'Pending', eligible: 'Eligible', ineligible: 'Ineligible' };

async function post(user, path, body) {
  const res = await fetch(`/api/fifty-to-one/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await user.getIdToken()}` },
    body: JSON.stringify(body),
  });
  const j = await res.json().catch(() => null);
  if (!res.ok) throw new Error(j?.error || `Something went wrong (${res.status}).`);
  return j;
}

// What a ruling amounts to, so a form and a row can be compared: a reason and a note count only when
// ineligible, and the spaces round a note never do.
const rulingOf = ({ status, reason, note }) => JSON.stringify(status === 'ineligible' ? [status, reason || '', (note || '').trim()] : [status]);

// FTO-4.2: Save → Saving… → Saved (disabled), until the next change makes it Save again. The form
// outlives the list's re-read that follows a save, so "Saved" is still there when the new row arrives.
function Eligibility({ user, row, onSaved }) {
  const e = row.eligibility;
  const server = rulingOf(e);
  const [status, setStatus] = useState(e.status);
  const [reason, setReason] = useState(e.reason || '');
  const [note, setNote] = useState(e.note || '');
  const [seen, setSeen] = useState(server);
  const [saved, setSaved] = useState(null);   // the ruling this form last saved
  const { busy, err, run } = useAct();
  if (server !== seen) {
    // the row changed: by this form's own save (keep what's on screen), or by someone else (show theirs)
    setSeen(server);
    if (server !== saved) { setStatus(e.status); setReason(e.reason || ''); setNote(e.note || ''); setSaved(null); }
  }
  const form = rulingOf({ status, reason, note });
  const changed = form !== (saved ?? server);
  const save = () => run('save', async () => {
    await post(user, 'eligibility', { entryNo: row.entryNo, status, reason: status === 'ineligible' ? reason : null, note: status === 'ineligible' ? note : null });
    setSaved(form); onSaved();
  });
  return (
    <div data-eligibility={row.entryNo}>
      <div className="fa-elig">
        <select aria-label={`Eligibility of ${row.entryNo}`} value={status} disabled={!!busy} onChange={(x) => setStatus(x.target.value)} className="fa-field" data-field-large>
          {Object.entries(STATUS).map(([k, w]) => <option key={k} value={k}>{w}</option>)}
        </select>
        {status === 'ineligible' && (
          <select aria-label={`Reason for ${row.entryNo}`} value={reason} disabled={!!busy} onChange={(x) => setReason(x.target.value)} className="fa-field fa-reason" data-field-large>
            <option value="">Choose a reason</option>
            {INELIGIBLE_REASONS.map(([k, w]) => <option key={k} value={k}>{w}</option>)}
          </select>
        )}
        {status === 'ineligible' && (
          <input aria-label={`Note for ${row.entryNo}`} type="text" maxLength={NOTE_MAX} placeholder={reason === 'other' ? 'A note (needed for “Other”)' : 'A note (optional)'} value={note} disabled={!!busy} onChange={(x) => setNote(x.target.value)} className="fa-field fa-note" data-field-large />
        )}
        <Button kind={saved !== null && !changed ? 'fa-b fa-done' : 'fa-b'} disabled={!changed} busy={busy === 'save'} busyWord="Saving…" onClick={save}>{saved !== null && !changed ? 'Saved' : 'Save'}</Button>
      </div>
      <Failure err={err} of="save" />
    </div>
  );
}

// FTO-2.7 — "Email the writer", on an entry ruled ineligible (rule 7.1; parts 4 and 5 of the mock of
// 10 December 2026). The confirm step shows the reason exactly as the writer will read it. For
// "Other" it asks which rule the entry breaks, and says the note goes to the writer word for word.
// The server sends once per decision and never shows the address.
const MAIL_STATE = { sent: 'sent', sending: 'on its way', failed: 'not sent yet: it is tried again every 15 minutes', gave_up: 'not delivered', superseded: '' };
function IneligibleMail({ user, row, onDone }) {
  const e = row.eligibility;
  const m = row.ineligibleMail;
  const [open, setOpen] = useState(false);
  const [rule, setRule] = useState('');
  const { busy, err, run, clearErr } = useAct();
  if (m && m.state !== 'superseded') {
    return <p style={S.facts} data-ineligible-mail={m.state}>Ineligibility email {MAIL_STATE[m.state] || m.state}{m.sentAt ? `, ${londonReceived(m.sentAt, { year: true })}` : ''}.</p>;
  }
  const r = reasonFor({ reason: e.reason, note: e.note, rule: rule.trim() });
  const send = () => run('send', async () => {
    await post(user, 'ineligible-mail', { entryNo: row.entryNo, ...(e.reason === 'other' ? { rule: rule.trim() } : {}) });
    setOpen(false); onDone();
  });
  if (!open) return <Button data-ineligible-mail-open={row.entryNo} onClick={() => setOpen(true)}>Email the writer</Button>;
  return (
    <div style={S.dialog} role="group" aria-label={`Email the writer of ${row.entryNo}`} data-ineligible-dialog={row.entryNo}>
      {e.reason === 'other' && (
        <>
          <p style={{ ...S.facts, margin: 0 }}>Your note goes to the writer word for word, then the rule it breaks.</p>
          <div style={S.row}>
            <input aria-label={`The rule ${row.entryNo} breaks`} placeholder="4.1" value={rule} onChange={(x) => setRule(x.target.value)} className="fa-field" style={{ flex: '0 1 120px', minWidth: 0 }} data-field-large autoComplete="off" />
            <span style={S.facts}>the clause number on the rules page</span>
          </div>
        </>
      )}
      <p style={{ ...S.facts, color: '#f0ece4' }}>The writer of {row.entryNo} will read, under ‘The reason’:</p>
      <p style={{ ...S.names, fontStyle: 'normal' }} data-reason-preview>{r.ok ? reasonText(r) : (r.error === 'rule' ? 'Choose the rule it breaks.' : 'This reason can’t be sent.')}</p>
      <div style={S.row}>
        <Button disabled={!r.ok} busy={busy === 'send'} busyWord="Sending…" onClick={send}>Send the email</Button>
        <Button disabled={!!busy} onClick={() => { setOpen(false); clearErr(); }}>Cancel</Button>
      </div>
      <Failure err={err} of="send" />
    </div>
  );
}

// FTO-2.6 — Withdraw: the address the request came from, then a confirm, then one call. The server
// compares the address; the page never sees the stored one.
function Withdraw({ user, row, onDone }) {
  const [step, setStep] = useState('closed');   // closed → address → confirm
  const [email, setEmail] = useState('');
  const { busy, err, run, clearErr } = useAct();
  const close = () => { setStep('closed'); setEmail(''); clearErr(); };
  const go = () => run('withdraw', async () => {
    try { await post(user, 'withdraw', { entryNo: row.entryNo, email }); } catch (x) { setStep('address'); throw x; }
    close(); onDone();
  });
  if (step === 'closed') {
    return <Button data-withdraw-open={row.entryNo} onClick={() => setStep('address')}>Withdraw</Button>;
  }
  return (
    <div style={S.dialog} role="group" aria-label={`Withdraw ${row.entryNo}`} data-withdraw={row.entryNo} data-step={step}>
      {step === 'address' ? (
        <>
          <p style={{ ...S.facts, margin: 0 }}>A writer asks to withdraw by email. Enter the address their request came from: it must be the one this entry came from.</p>
          <div style={S.row}>
            <input aria-label={`The address the request for ${row.entryNo} came from`} type="email" autoComplete="off" maxLength={254} value={email} onChange={(x) => setEmail(x.target.value)} className="fa-field" style={{ flex: '1 1 220px', minWidth: 0 }} data-field-large />
            <Button disabled={!email.trim()} onClick={() => { clearErr(); setStep('confirm'); }}>Next</Button>
            <Button onClick={close}>Cancel</Button>
          </div>
        </>
      ) : (
        <>
          <p style={{ ...S.facts, margin: 0, color: '#f0ece4' }}>Withdraw {row.entryNo}? If the address matches, its manuscript, synopsis and every detail of the writer are deleted now and can’t be brought back. {row.test ? 'This is a test entry.' : 'Its place frees up; entries stay closed if they’re held closed.'}</p>
          <div style={S.row}>
            <Button kind="fa-b fa-warn" busy={busy === 'withdraw'} busyWord="Withdrawing…" onClick={go}>{`Withdraw ${row.entryNo}`}</Button>
            <Button disabled={!!busy} onClick={close}>Cancel</Button>
          </div>
        </>
      )}
      <Failure err={err} of="withdraw" />
    </div>
  );
}

// A download asks the server for a signed link that lasts 60 seconds, then the browser saves the file.
function Downloads({ user, entryNo }) {
  const { busy, err, run } = useAct();
  const download = (what) => run(what, async () => { const { url } = await post(user, 'download', { entryNo, what }); window.location.assign(url); });
  return (
    <>
      <div style={S.row} data-downloads={entryNo}>
        <Button disabled={!!busy} busy={busy === 'manuscript'} busyWord="Opening…" onClick={() => download('manuscript')}>Download manuscript</Button>
        <Button disabled={!!busy} busy={busy === 'synopsis'} busyWord="Opening…" onClick={() => download('synopsis')}>Download synopsis</Button>
      </div>
      <Failure err={err} of={['manuscript', 'synopsis']} />
    </>
  );
}

export default function EntriesList({ user, role, rows, onChanged, emptyLine, withdrawOpen = false }) {
  if (!rows.length) return <p style={S.facts}>{emptyLine}</p>;
  return (
    <div>
      {rows.map((r) => (
        <article key={r.entryNo} style={{ ...S.card, ...(r.state === 'void' ? S.void : {}) }} data-entry-row={r.entryNo} data-state={r.state}>
          <div style={S.head}>
            <span style={S.no}>{r.entryNo}</span>
            {r.state === 'void'
              ? <span style={S.facts} data-void={r.withdrawn ? 'withdrawn' : 'failed'}>{r.withdrawn ? 'Withdrawn: its files and the writer’s details are deleted, and its number isn’t reused.' : 'Voided: the entry didn’t complete, and its number isn’t reused.'}</span>
              : <span style={S.title}>{r.title}</span>}
            {r.test && <span style={{ ...S.facts, margin: 0, color: '#c9a84c' }}>Test entry</span>}
          </div>
          {r.state !== 'void' && (
            <>
              {role === 'keeper' && r.names && (
                <div style={S.names} data-names>
                  <div><b>{r.names.fullName}</b>{r.names.penName ? <> (writes as {r.names.penName})</> : null}</div>
                  <div>{r.names.email}</div>
                </div>
              )}
              <p style={S.facts}>
                {r.country ? countryName(r.country) : '—'} · received {r.receivedAt ? londonReceived(r.receivedAt, { year: true }) : '—'}
                <br /><span data-word-counts>
                  <span style={r.wordFlags?.declared ? S.flag : null} data-flag-declared={r.wordFlags?.declared ? 'out' : 'in'}>{r.wordCount?.toLocaleString('en-GB')} words, the writer’s count</span>
                  {' · '}
                  {Number.isInteger(r.copy?.words)
                    ? <span style={r.wordFlags?.copy ? S.flag : null} data-flag-copy={r.wordFlags?.copy ? 'out' : 'in'}>{r.copy.words.toLocaleString('en-GB')} in the reading copy</span>
                    : <span>no reading copy count yet</span>}
                  {(r.wordFlags?.declared || r.wordFlags?.copy) ? <span style={S.flag}> · outside 40,000–100,000</span> : null}
                </span>
                {r.copy && <><br /><span data-copy-state={r.copy.state}>{COPY_STATE_WORDS[r.copy.state]}{r.copy.state === 'failed' && r.copy.code ? `: ${COPY_FAIL_WORDS[r.copy.code] || r.copy.code} (${r.copy.code})` : ''}{r.copy.footnotes ? ` · ${r.copy.footnotes} footnote${r.copy.footnotes === 1 ? '' : 's'} left out of it` : ''}</span></>}
                <br />Confirmation email: {MAIL[r.mail] || r.mail} · <span style={{ color: S.status[r.eligibility.status] }}>{STATUS[r.eligibility.status]}</span>
                {r.eligibility.status === 'ineligible' && r.eligibility.reason ? <> — {REASON[r.eligibility.reason]}{r.eligibility.note ? `: ${r.eligibility.note}` : ''}</> : null}
              </p>
              <Eligibility user={user} row={r} onSaved={onChanged} />
              {(role === 'keeper' || r.test) && <Downloads user={user} entryNo={r.entryNo} />}
              {r.eligibility.status === 'ineligible' && <div style={S.row}><IneligibleMail key={`${r.eligibility.at}`} user={user} row={r} onDone={onChanged} /></div>}
              {withdrawOpen && <div style={S.row}><Withdraw user={user} row={r} onDone={onChanged} /></div>}
            </>
          )}
        </article>
      ))}
    </div>
  );
}
