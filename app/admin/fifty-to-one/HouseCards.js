'use client';

// FTO-2.5 — the founders' housekeeping cards on /admin/fifty-to-one: the winner, the 8 May deletion
// (its plan, its state, the hold) and the bucket check. What they show is decided on the server
// (functions/api/fifty-to-one/_house.js); a staged upload is named only as "staging", never by the
// uid in its name. Every button here is logged in the access log.

import { useState } from 'react';

const when = (ms) => (ms ? new Date(ms).toLocaleString('en-GB', { timeZone: 'Europe/London', dateStyle: 'medium', timeStyle: 'short' }) : '');
const day = (ms) => (ms ? new Date(ms).toLocaleString('en-GB', { timeZone: 'Europe/London', weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : '');
const dateOnly = (ms) => new Date(ms).toLocaleDateString('en-GB', { timeZone: 'Europe/London', weekday: 'long', day: 'numeric', month: 'long' });
const kb = (n) => (n < 1024 ? `${n} bytes` : n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1048576).toFixed(1)} MB`);

const STATE_WORDS = {
  waiting: 'The plan is written. Nothing has been deleted.',
  done: 'Done.',
};

export default function HouseCards({ d, busy, act, S }) {
  const h = d.house;
  const [no, setNo] = useState('');
  if (!h) return null;
  const del = h.deletion;
  const recordWinner = (e) => {
    e.preventDefault();
    const entryNo = no.trim().toUpperCase();
    act({ action: 'setWinner', entryNo }, () => setNo(''));
  };
  const perms = (c) => {
    if (!c) return 'Not checked yet. The 15-minute tick checks it.';
    if (c.error) return `The check couldn’t run (${when(c.at)}).`;
    return `Granted: ${c.granted.length ? c.granted.join(', ') : 'none'}. Missing: ${c.missing?.length ? c.missing.join(', ') : 'nothing'}. Checked ${when(c.at)}.`;
  };

  return (
    <>
      <section style={S.card} data-winner={h.winner ? h.winner.entryNo : 'none'}>
        <div style={S.kind}>The winner</div>
        <p style={{ ...S.quiet, color: '#f0ece4' }}>{h.winner
          ? `The winner is ${h.winner.entryNo}, recorded ${when(h.winner.at)}.`
          : 'No winner is recorded yet.'}</p>
        {h.winnerChangeable ? (
          <form style={S.row} onSubmit={recordWinner}>
            <input aria-label="The winning entry’s number" placeholder="F2O-000" value={no} onChange={(e) => setNo(e.target.value)} style={{ ...S.input, flex: '0 1 180px' }} data-field-large autoComplete="off" />
            <button type="submit" disabled={busy || !no.trim()} style={S.ghost}>Record the winner</button>
          </form>
        ) : (
          <p style={S.quiet} data-winner-fixed>Fixed: the dry run’s plan was made around it.</p>
        )}
        <p style={S.quiet}>One standing entry, by its number. It can be changed until the dry run on {day(h.dates.planAt)}. From {dateOnly(h.dates.winnerAnnounced)}, when the winner is announced, an account deletion keeps the winner’s manuscript and synopsis, and 8 May keeps them too.</p>
      </section>

      <section style={S.card} data-deletion-state={del?.state || 'none'} data-hold={h.hold ? 'on' : 'off'}>
        <div style={S.kind}>The 8 May deletion</div>
        <p style={S.quiet}>On {day(h.dates.planAt)} a dry run writes the plan: every file that goes, and the winner’s two that stay. On {day(h.dates.deleteAt)} exactly that plan is deleted, once. No copy of any manuscript is kept anywhere, only a list of what went.</p>
        {h.plan ? (
          <div data-plan>
            <p style={{ ...S.quiet, color: '#f0ece4' }}>Plan written {when(h.plan.at)}, around the winner {h.plan.winner}: {h.plan.count} file{h.plan.count === 1 ? '' : 's'} go ({kb(h.plan.bytes)}), and {h.plan.keeps.length} stay.</p>
            <details style={S.quiet}>
              <summary style={{ cursor: 'pointer' }}>The files</summary>
              <ul style={S.log}>
                {h.plan.keeps.map((n) => <li key={`k-${n}`}>Stays: {n}</li>)}
                {h.plan.deletes.map((n, i) => <li key={`d-${i}`}>Goes: {n}</li>)}
              </ul>
            </details>
          </div>
        ) : <p style={S.quiet}>No plan yet.</p>}
        {del && (
          <p style={del.state === 'refused' ? S.err : { ...S.quiet, color: '#f0ece4' }} data-deletion-words>
            {del.state === 'refused' ? `It won’t run: ${del.words || del.reason}` : STATE_WORDS[del.state] || del.state}
            {del.state === 'done' ? ` ${del.deleted} file${del.deleted === 1 ? '' : 's'} deleted on ${when(del.at)}${del.gone ? `; ${del.gone} had already gone` : ''}.` : ''}
          </p>
        )}
        {del?.state !== 'done' && (
          <div style={S.row}>
            {h.hold
              ? <button type="button" disabled={busy} style={{ ...S.ghost, ...S.on }} onClick={() => act({ action: 'hold', on: false })}>Release the hold</button>
              : <button type="button" disabled={busy} style={S.ghost} onClick={() => { if (window.confirm('Hold the deletion? It won’t run until a founder releases the hold.')) act({ action: 'hold', on: true }); }}>Hold the deletion</button>}
          </div>
        )}
        {h.hold && <p style={S.quiet}>Held since {when(h.hold.at)}. The deletion won’t run until the hold is released.</p>}
        {h.sweep && <p style={S.quiet}>Unfinished uploads are swept after 24 hours. Last sweep: {when(h.sweep.at)}, {h.sweep.swept} removed.</p>}
      </section>

      <section style={S.card} data-bucket-check>
        <div style={S.kind}>The manuscripts bucket</div>
        <p style={S.quiet}>A read-only check of what each account may do in the bucket that holds the manuscripts.</p>
        <p style={S.quiet} data-bucket="functions"><strong>The site’s Functions</strong> (entries, downloads, account deletions). {perms(h.bucketCheck.functions)}</p>
        <p style={S.quiet} data-bucket="workflow"><strong>The scheduled job</strong> (the sweep and the 8 May deletion). {perms(h.bucketCheck.workflow)}</p>
      </section>
    </>
  );
}
