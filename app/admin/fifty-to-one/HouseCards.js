'use client';

// FTO-2.5 — the founders' housekeeping cards on /admin/fifty-to-one: the winner, the 8 May deletion
// (its plan, its state, the hold) and the bucket check. What they show is decided on the server
// (functions/api/fifty-to-one/_house.js); a staged upload is named only as "staging", never by the
// uid in its name. Every button here is logged in the access log.

import { useState } from 'react';
import { Button, Failure } from './buttons';
import { useQuestion } from '../../components/useQuestion';

const when = (ms) => (ms ? new Date(ms).toLocaleString('en-GB', { timeZone: 'Europe/London', dateStyle: 'medium', timeStyle: 'short' }) : '');
const day = (ms) => (ms ? new Date(ms).toLocaleString('en-GB', { timeZone: 'Europe/London', weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : '');
const dateOnly = (ms) => new Date(ms).toLocaleDateString('en-GB', { timeZone: 'Europe/London', weekday: 'long', day: 'numeric', month: 'long' });
const kb = (n) => (n < 1024 ? `${n} bytes` : n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1048576).toFixed(1)} MB`);

const STATE_WORDS = {
  waiting: 'The plan is written. Nothing has been deleted.',
  files_done: 'The files are deleted; the records go on the next tick.',
  done: 'Done.',
};
// FTO-2.6: the records the run deletes, as counts (ruled 10 Dec 2026)
const recordsWords = (r) => (r
  ? `${r.entries} entry record${r.entries === 1 ? '' : 's'} cut to number, outcome and any published title; ${r.identities} identity record${r.identities === 1 ? '' : 's'}, ${r.claims} claim${r.claims === 1 ? '' : 's'} and ${r.mail} mail ledger${r.mail === 1 ? '' : 's'} deleted${r.copies ? `, with ${r.copies} reading cop${r.copies === 1 ? 'y’s' : 'ies’'} names-check record${r.copies === 1 ? '' : 's'}` : ''}`
  : '');

export default function HouseCards({ d, busy, err, act, S }) {
  const h = d.house;
  const [no, setNo] = useState('');
  const [ask, question] = useQuestion({ yes: 'fa-p', no: 'fa-pg' });
  if (!h) return null;
  const del = h.deletion;
  const recordWinner = (e) => {
    e.preventDefault();
    const entryNo = no.trim().toUpperCase();
    act('winner', { action: 'setWinner', entryNo }, () => setNo(''));
  };
  const perms = (c) => {
    if (!c) return 'Not checked yet. The 15-minute tick checks it.';
    if (c.error) return `The check couldn’t run (${when(c.at)}).`;
    return `Granted: ${c.granted.length ? c.granted.join(', ') : 'none'}. Missing: ${c.missing?.length ? c.missing.join(', ') : 'nothing'}. Checked ${when(c.at)}.`;
  };

  return (
    <>
      {question}
      <section style={S.card} data-winner={h.winner ? h.winner.entryNo : 'none'}>
        <div style={S.kind}>The winner</div>
        <p style={{ ...S.quiet, color: '#f0ece4' }}>{h.winner
          ? `The winner is ${h.winner.entryNo}, recorded ${when(h.winner.at)}.`
          : 'No winner is recorded yet.'}</p>
        {h.winnerChangeable ? (
          <form style={S.row} onSubmit={recordWinner}>
            <input aria-label="The winning entry’s number" placeholder="F2O-000" value={no} onChange={(e) => setNo(e.target.value)} style={{ ...S.input, flex: '0 1 180px' }} data-field-large autoComplete="off" />
            <Button type="submit" disabled={!!busy || !no.trim()} busy={busy === 'winner'} busyWord="Recording…">Record the winner</Button>
          </form>
        ) : (
          <p style={S.quiet} data-winner-fixed>Fixed: the dry run’s plan was made around it.</p>
        )}
        <Failure err={err} of="winner" />
        <p style={S.quiet}>One standing entry, by its number. It can be changed until the dry run on {day(h.dates.planAt)}. From {dateOnly(h.dates.winnerAnnounced)}, when the winner is announced, an account deletion keeps the winner’s manuscript and synopsis, and 8 May keeps them too.</p>
      </section>

      <section style={S.card} data-deletion-state={del?.state || 'none'} data-hold={h.hold ? 'on' : 'off'}>
        <div style={S.kind}>The 8 May deletion</div>
        <p style={S.quiet}>On {day(h.dates.planAt)} a dry run writes the plan: every file that goes, and the winner’s two that stay. On {day(h.dates.deleteAt)} exactly that plan is deleted, once. No copy of any manuscript is kept anywhere, only a list of what went. For every entry but the winner’s, the run also deletes the writer’s details, the claim and the mail record, and cuts the entry to its number, its outcome and its title if the results published it.</p>
        {h.plan ? (
          <div data-plan>
            <p style={{ ...S.quiet, color: '#f0ece4' }}>Plan written {when(h.plan.at)}, around the winner {h.plan.winner}: {h.plan.count} file{h.plan.count === 1 ? '' : 's'} go ({kb(h.plan.bytes)}), and {h.plan.keeps.length} stay.</p>
            {h.plan.records && <p style={S.quiet} data-plan-records>In the database: {recordsWords(h.plan.records)}. The winner’s records stay.</p>}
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
            {del.state === 'done' && del.records ? ` ${recordsWords(del.records)}.` : ''}
          </p>
        )}
        {h.leftover && (
          <div data-leftover={h.leftover.others}>
            <p style={{ ...S.quiet, color: '#f0ece4' }}>In the bucket now ({when(h.leftover.at)}): the winner’s {h.leftover.winnerFiles} file{h.leftover.winnerFiles === 1 ? '' : 's'}{h.leftover.others ? `, and ${h.leftover.others} other${h.leftover.others === 1 ? '' : 's'} left behind` : ', and nothing else'}.</p>
            {h.leftover.others > 0 && (
              <p style={S.err} data-leftover-detail>
                {h.leftover.entries.length ? `Under entries ${h.leftover.entries.join(', ')}. ` : ''}
                {h.leftover.staging ? `${h.leftover.staging} unfinished upload${h.leftover.staging === 1 ? '' : 's'}. ` : ''}
                {h.leftover.unknown ? `${h.leftover.unknown} elsewhere in the bucket. ` : ''}
                Arrived after the plan, so the run left them alone.
              </p>
            )}
          </div>
        )}
        {del?.state !== 'done' && (
          <div style={S.row}>
            {h.hold
              ? <Button kind="fa-b fa-on" disabled={!!busy} busy={busy === 'hold'} busyWord="Releasing…" onClick={() => act('hold', { action: 'hold', on: false })}>Release the hold</Button>
              : <Button disabled={!!busy} busy={busy === 'hold'} busyWord="Holding…" onClick={async (e) => { if (await ask(e.currentTarget, 'Hold the deletion? It won’t run until a founder releases the hold.')) act('hold', { action: 'hold', on: true }); }}>Hold the deletion</Button>}
          </div>
        )}
        <Failure err={err} of="hold" />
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
