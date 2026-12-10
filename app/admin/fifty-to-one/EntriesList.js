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

const FF = 'Cormorant Garamond, Georgia, serif';
const S = {
  card: { border: '1px solid rgba(240,236,228,0.12)', borderRadius: 10, padding: '0.9rem 1.1rem', marginBottom: '0.75rem', background: '#141419' },
  head: { display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: '6px 14px' },
  no: { fontFamily: 'Cinzel, Georgia, serif', fontWeight: 700, letterSpacing: '0.06em', color: '#c9a84c', fontSize: '1.05rem' },
  title: { fontStyle: 'italic', fontSize: '1.15rem' },
  facts: { margin: '6px 0 0', fontSize: '0.95rem', color: 'rgba(240,236,228,0.7)', lineHeight: 1.55 },
  names: { margin: '8px 0 0', padding: '8px 10px', borderRadius: 8, background: 'rgba(201,168,76,0.08)', fontSize: '1rem', lineHeight: 1.5 },
  row: { display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10, alignItems: 'center' },
  ghost: { background: 'none', border: '1px solid rgba(240,236,228,0.25)', color: 'rgba(240,236,228,0.85)', padding: '7px 12px', minHeight: 40, borderRadius: 8, fontFamily: FF, fontSize: '0.95rem', cursor: 'pointer' },
  select: { background: '#0c0c10', color: '#f0ece4', border: '1px solid rgba(240,236,228,0.25)', borderRadius: 8, padding: '7px 10px', minHeight: 40, fontFamily: FF, fontSize: '0.95rem' },
  input: { flex: '1 1 220px', background: '#0c0c10', color: '#f0ece4', border: '1px solid rgba(240,236,228,0.25)', borderRadius: 8, padding: '7px 10px', minHeight: 40, fontFamily: FF, fontSize: '0.95rem' },
  status: { eligible: '#7fd3a0', ineligible: '#f2a7a7', pending: 'rgba(240,236,228,0.6)' },
  err: { color: '#f2a7a7', margin: '6px 0 0', fontSize: '0.95rem' },
  void: { opacity: 0.5 },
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

function Eligibility({ user, row, onSaved }) {
  const e = row.eligibility;
  const [status, setStatus] = useState(e.status);
  const [reason, setReason] = useState(e.reason || '');
  const [note, setNote] = useState(e.note || '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const changed = status !== e.status || (status === 'ineligible' && (reason !== (e.reason || '') || note !== (e.note || '')));
  const save = async () => {
    setBusy(true); setErr('');
    try { await post(user, 'eligibility', { entryNo: row.entryNo, status, reason: status === 'ineligible' ? reason : null, note: status === 'ineligible' ? note : null }); onSaved(); }
    catch (x) { setErr(x.message); }
    setBusy(false);
  };
  return (
    <div data-eligibility={row.entryNo}>
      <div style={S.row}>
        <select aria-label={`Eligibility of ${row.entryNo}`} value={status} onChange={(x) => setStatus(x.target.value)} style={S.select} data-field-large>
          {Object.entries(STATUS).map(([k, w]) => <option key={k} value={k}>{w}</option>)}
        </select>
        {status === 'ineligible' && (
          <select aria-label={`Reason for ${row.entryNo}`} value={reason} onChange={(x) => setReason(x.target.value)} style={S.select} data-field-large>
            <option value="">Choose a reason</option>
            {INELIGIBLE_REASONS.map(([k, w]) => <option key={k} value={k}>{w}</option>)}
          </select>
        )}
        {status === 'ineligible' && (
          <input aria-label={`Note for ${row.entryNo}`} type="text" maxLength={NOTE_MAX} placeholder={reason === 'other' ? 'A note (needed for “Other”)' : 'A note (optional)'} value={note} onChange={(x) => setNote(x.target.value)} style={S.input} data-field-large />
        )}
        <button type="button" disabled={!changed || busy} style={S.ghost} onClick={save}>Save</button>
      </div>
      {err && <p role="alert" style={S.err}>{err}</p>}
    </div>
  );
}

// FTO-2.6 — Withdraw: the address the request came from, then a confirm, then one call. The server
// compares the address; the page never sees the stored one.
function Withdraw({ user, row, onDone }) {
  const [step, setStep] = useState('closed');   // closed → address → confirm
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const close = () => { setStep('closed'); setEmail(''); setErr(''); };
  const go = async () => {
    setBusy(true); setErr('');
    try { await post(user, 'withdraw', { entryNo: row.entryNo, email }); close(); onDone(); }
    catch (x) { setErr(x.message); setStep('address'); }
    setBusy(false);
  };
  if (step === 'closed') {
    return <button type="button" style={S.ghost} data-withdraw-open={row.entryNo} onClick={() => setStep('address')}>Withdraw</button>;
  }
  return (
    <div style={S.dialog} role="group" aria-label={`Withdraw ${row.entryNo}`} data-withdraw={row.entryNo} data-step={step}>
      {step === 'address' ? (
        <>
          <p style={{ ...S.facts, margin: 0 }}>A writer asks to withdraw by email. Enter the address their request came from: it must be the one this entry came from.</p>
          <div style={S.row}>
            <input aria-label={`The address the request for ${row.entryNo} came from`} type="email" autoComplete="off" maxLength={254} value={email} onChange={(x) => setEmail(x.target.value)} style={S.input} data-field-large />
            <button type="button" disabled={!email.trim() || busy} style={S.ghost} onClick={() => { setErr(''); setStep('confirm'); }}>Next</button>
            <button type="button" style={S.ghost} onClick={close}>Cancel</button>
          </div>
        </>
      ) : (
        <>
          <p style={{ ...S.facts, margin: 0, color: '#f0ece4' }}>Withdraw {row.entryNo}? If the address matches, its manuscript, synopsis and every detail of the writer are deleted now and can’t be brought back. {row.test ? 'This is a test entry.' : 'Its place frees up; entries stay closed if they’re held closed.'}</p>
          <div style={S.row}>
            <button type="button" disabled={busy} style={{ ...S.ghost, borderColor: '#f2a7a7', color: '#f2a7a7' }} onClick={go}>Withdraw {row.entryNo}</button>
            <button type="button" disabled={busy} style={S.ghost} onClick={close}>Cancel</button>
          </div>
        </>
      )}
      {err && <p role="alert" style={S.err}>{err}</p>}
    </div>
  );
}

export default function EntriesList({ user, role, rows, onChanged, emptyLine, withdrawOpen = false }) {
  const [dlErr, setDlErr] = useState('');
  if (!rows.length) return <p style={S.facts}>{emptyLine}</p>;
  const download = async (entryNo, what) => {
    setDlErr('');
    try { const { url } = await post(user, 'download', { entryNo, what }); window.location.assign(url); } catch (x) { setDlErr(x.message); }
  };
  return (
    <div>
      {dlErr && <p role="alert" style={S.err}>{dlErr}</p>}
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
                {r.wordCount?.toLocaleString('en-GB')} words · {r.country ? countryName(r.country) : '—'} · received {r.receivedAt ? londonReceived(r.receivedAt, { year: true }) : '—'}
                <br />Confirmation email: {MAIL[r.mail] || r.mail} · <span style={{ color: S.status[r.eligibility.status] }}>{STATUS[r.eligibility.status]}</span>
                {r.eligibility.status === 'ineligible' && r.eligibility.reason ? <> — {REASON[r.eligibility.reason]}{r.eligibility.note ? `: ${r.eligibility.note}` : ''}</> : null}
              </p>
              <Eligibility key={`${r.eligibility.status}|${r.eligibility.reason}|${r.eligibility.note}`} user={user} row={r} onSaved={onChanged} />
              {(role === 'keeper' || r.test) && (
                <div style={S.row} data-downloads={r.entryNo}>
                  <button type="button" style={S.ghost} onClick={() => download(r.entryNo, 'manuscript')}>Download manuscript</button>
                  <button type="button" style={S.ghost} onClick={() => download(r.entryNo, 'synopsis')}>Download synopsis</button>
                </div>
              )}
              {withdrawOpen && <div style={S.row}><Withdraw user={user} row={r} onDone={onChanged} /></div>}
            </>
          )}
        </article>
      ))}
    </div>
  );
}
