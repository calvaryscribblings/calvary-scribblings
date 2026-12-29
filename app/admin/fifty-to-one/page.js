'use client';

// /admin/fifty-to-one — the competition's admin (FTO-2.2 switch, FTO-2.3 test mode, FTO-2.4b list).
//
// TWO VIEWS (Ikenna's rulings, 9 Dec 2026):
//   · A FOUNDER: the count, the switch, the rules note, their test mode, the names keeper (grant by
//     her account's email, remove, the access log), and the entries WITHOUT names, with
//     eligibility and downloads. Founders' test entries in their own section.
//   · THE NAMES KEEPER (one non-judging person a founder grants): the entries WITH names (full
//     name, pen name, email) and the eligibility controls. No switch, no downloads.
// Everything goes through the Fifty to One Functions, which decide on the server who sees what;
// this page's own checks only decide what to draw. The database nodes are closed to every client.

import { useState } from 'react';
import { useAuth } from '../../lib/AuthContext';
import { useReliableLoad } from '../../lib/useReliable';
import AdminLoad from '../../components/AdminLoad';
import { isFounder } from '../../lib/founders';
import { HERO_BUTTON } from '../../lib/fiftyToOne';
import EntriesList from './EntriesList';
import NamesCheck from './NamesCheck';
import JudgingAdmin from './JudgingAdmin';
import HouseCards from './HouseCards';
import { Button, Failure, useAct } from './buttons';
import { FTO_ADMIN_CSS } from './buttonsLook';
import { useQuestion } from '../../components/useQuestion';

const FF = 'Cormorant Garamond, Georgia, serif';
const S = {
  page: { minHeight: '100vh', background: '#0c0c10', color: '#f0ece4', padding: '2.5rem 1rem 6rem', fontFamily: FF },
  wrap: { maxWidth: 760, margin: '0 auto' },
  h1: { fontSize: '2rem', fontWeight: 400, margin: '0 0 6px' },
  h2: { fontSize: '1.4rem', fontWeight: 400, margin: '2rem 0 0.75rem' },
  sub: { color: 'rgba(240,236,228,0.6)', fontSize: '1rem', margin: '0 0 1.5rem', lineHeight: 1.6 },
  card: { border: '1px solid rgba(240,236,228,0.12)', borderRadius: 10, padding: '1.1rem 1.25rem', marginBottom: '1rem', background: '#141419' },
  kind: { fontSize: '0.66rem', letterSpacing: '0.14em', textTransform: 'uppercase', color: '#c9a84c', fontWeight: 700 },
  big: { fontSize: '2.4rem', margin: '4px 0 0' },
  row: { display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  quiet: { fontSize: '0.9rem', color: 'rgba(240,236,228,0.55)', lineHeight: 1.5, margin: '8px 0 0' },
  input: { flex: '1 1 240px', background: '#0c0c10', color: '#f0ece4', border: '1px solid rgba(240,236,228,0.25)', borderRadius: 8, padding: '0 12px', height: 44, fontFamily: FF, fontSize: '1rem' },
  err: { color: '#f2a7a7', margin: '0.6rem 0 0' },
  log: { margin: '8px 0 0', padding: 0, listStyle: 'none', fontSize: '0.9rem', lineHeight: 1.6, color: 'rgba(240,236,228,0.75)' },
};

const MODE_WORDS = {
  auto: ['Follow the clock', 'Open from 00:00 on Tuesday 5 January to 23:59 on Monday 11 January, while places are free. Entries never reopen after that (rule 5.3).'],
  closed: ['Closed', 'Closed now, whatever the clock says.'],
};

const LOG_WORDS = {
  'withdraw:mismatch': 'tried to withdraw, but the address didn’t match',
  ineligible_mail: 'emailed the writer the reason for ineligibility of',
  // FTO-3.1: the names check
  view_names_check: 'opened the names check', read_copy: 'read the reading copy of',
  // FTO-3.2: judging (test_ in front for the test round)
  'judge:grant': 'made a judge of the account ending', 'judge:remove': 'removed from the panel the account ending',
  'round:open': 'opened round one', 'round:close': 'closed round one', 'round:handover': 'handed on the unscored entries of the account ending',
  'round:tie_reading': 'gave the tie at 25th place its third readings', 'round:third': 'gave a third read of',
  'judge:read': 'read, as a judge,', 'judge:submit': 'submitted a score for', 'judge:step_aside': 'stepped aside on',
  'names_check:out': 'took a name out of', 'names_check:keep': 'kept a name (not the writer’s) in', 'names_check:undo': 'undid a names-check decision on',
  'names_check:passage': 'took a passage out of', 'names_check:passage_back': 'put a passage back in', 'names_check:clear': 'cleared for the judges', 'names_check:reopen': 'reopened',
  grant: 'gave names access to the account ending', remove: 'removed names access from the account ending',
  view_names: 'viewed the list with names', 'eligibility:eligible': 'marked eligible', 'eligibility:ineligible': 'marked ineligible',
  'eligibility:pending': 'marked pending', 'download:manuscript': 'downloaded the manuscript of', 'download:synopsis': 'downloaded the synopsis of',
  // FTO-2.5
  winner: 'recorded the winner:', 'winner:changed': 'changed the winner to', 'winner:cleared': 'cleared the winner, because the entry was withdrawn:',
  hold: 'held the 8 May deletion', 'hold:released': 'released the hold on the 8 May deletion', clear_tests: 'deleted the test entries',
  withdrawn: 'withdrew, on an account deletion,',
};
const BY_WORDS = (l) => (l.by === 'founder' ? 'A founder' : l.by === 'system' ? 'The site' : l.by === 'judge' ? `A judge (…${l.byTail})` : `The names keeper (…${l.byTail})`);
const when = (ms) => (ms ? new Date(ms).toLocaleString('en-GB', { timeZone: 'Europe/London', dateStyle: 'medium', timeStyle: 'short' }) : '');

async function post(user, path, body) {
  const res = await fetch(`/api/fifty-to-one/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await user.getIdToken()}` },
    body: JSON.stringify(body),
  });
  const j = await res.json().catch(() => null);
  if (!res.ok) {
    const e = new Error(j?.error || `Something went wrong (${res.status}).`);
    e.status = res.status;
    throw e;
  }
  return j;
}

export default function FiftyToOneAdmin() {
  const { user, loading } = useAuth() || {};
  if (loading) return <main style={S.page} />;
  if (!user) return <main style={S.page}><div style={S.wrap}><h1 style={S.h1}>Fifty to One</h1><p style={S.sub}>Sign in to see this page.</p></div></main>;
  return isFounder(user.uid) ? <FounderView user={user} /> : <KeeperView user={user} />;
}

// ── the names keeper ────────────────────────────────────────────────────────────────────────
function KeeperView({ user }) {
  const list = useReliableLoad(async () => {
    try { return await post(user, 'list', {}); } catch (e) { if (e.status === 403) return { role: null }; throw e; }
  }, [user.uid]);
  return (
    <main style={S.page}>
      <style>{FTO_ADMIN_CSS}</style>
      <div style={S.wrap}>
        <h1 style={S.h1}>Fifty to One</h1>
        <AdminLoad load={list} subject="Fifty to One" isEmpty={() => false}>
          {(d) => (d.role !== 'keeper'
            ? <p style={S.sub} data-role="none">This page is for the competition team.</p>
            : (
              <div data-role="keeper">
                <p style={S.sub}>The entries with their writers’ names, for checking eligibility. The judges never see these names. Each time this list opens, it is logged.</p>
                <p style={S.quiet}>{d.standing} of {d.cap} entries stand.</p>
                <NamesCheck user={user} />
                <h2 style={S.h2}>Entries</h2>
                <EntriesList user={user} role="keeper" rows={d.entries} onChanged={list.retry} emptyLine="No entries yet." withdrawOpen={d.withdrawOpen} />
                {d.tests.length > 0 && (
                  <>
                    <h2 style={S.h2}>Test entries</h2>
                    <p style={S.quiet}>The founders’ trial entries. They never count towards the 50.</p>
                    <EntriesList user={user} role="keeper" rows={d.tests} onChanged={list.retry} emptyLine="" withdrawOpen={d.withdrawOpen} />
                  </>
                )}
              </div>
            ))}
        </AdminLoad>
      </div>
    </main>
  );
}

// ── a founder ───────────────────────────────────────────────────────────────────────────────
function FounderView({ user }) {
  const { busy, err, run } = useAct();
  const [ask, question] = useQuestion({ yes: 'fa-p', no: 'fa-pg' });
  const [email, setEmail] = useState('');
  const [log, setLog] = useState(null);
  // FTO-6: a ruling, a withdrawal or a deletion in the lists below: the Judging panel reads its state again
  const [changed, setChanged] = useState(0);
  const entriesChanged = () => setChanged((n) => n + 1);
  const load = useReliableLoad(async () => post(user, 'admin', { action: 'read' }), [user.uid]);
  const list = useReliableLoad(async () => post(user, 'list', {}), [user.uid]);

  // The button stays busy until the page shows what the press did: the answer, then the two reads.
  // `reload`, not `retry`: the write just went through, so the connection needs no re-dial.
  const act = (key, body, after) => run(key, async () => {
    try { await post(user, 'admin', body); } catch (e) { load.reload(); list.reload(); throw e; }
    after?.();
    await Promise.all([load.reload(), list.reload()]);
  });
  const showLog = () => run('log', async () => setLog((await post(user, 'admin', { action: 'accessLog' })).lines));

  return (
    <main style={S.page}>
      <style>{FTO_ADMIN_CSS}</style>
      {question}
      <div style={S.wrap} data-role="founder">
        <h1 style={S.h1}>Fifty to One</h1>
        <p style={S.sub}>The switch, the entries and who can see writers’ names.</p>
        <AdminLoad load={load} subject="Fifty to One" isEmpty={() => false}>
          {(d) => {
            const state = HERO_BUTTON[d.state] ? d.state : 'soon';
            return (
              <>
                <section style={S.card}>
                  <div style={S.kind}>Entries standing</div>
                  <p style={S.big} data-standing={d.standing}>{d.standing} of {d.cap}</p>
                  <p style={S.quiet}>Numbers issued: {d.issued}. The page’s button reads “{HERO_BUTTON[state].label}”.</p>
                </section>
                <section style={S.card}>
                  <div style={S.kind}>The switch</div>
                  <div style={S.row}>
                    {Object.entries(MODE_WORDS).map(([mode, [label]]) => (
                      <Button key={mode} disabled={!!busy} busy={busy === `set:${mode}`} busyWord="Saving…" aria-pressed={d.mode === mode}
                        onClick={() => act(`set:${mode}`, { action: 'set', mode })}>{label}</Button>
                    ))}
                  </div>
                  <Failure err={err} of="set:" />
                  <p style={S.quiet}>{(MODE_WORDS[d.mode] || MODE_WORDS.auto)[1]}</p>
                </section>
                {!d.rulesPublished && (
                  <section style={S.card} data-rules="unpublished">
                    <div style={S.kind}>Entries can’t open yet</div>
                    <p style={S.quiet}>The full rules aren’t published, so the page never shows “Enter your novel”, whatever the switch says, and no real entry can be made. They open once the rules are published and their date is set as the rules version. Your test mode works now.</p>
                  </section>
                )}
                <section style={S.card} data-test-mode={d.testMode ? 'on' : d.house && d.house.now >= d.house.dates.testModeEnds ? 'closed' : 'off'}>
                  <div style={S.kind}>Test mode, for your account</div>
                  {d.house && d.house.now >= d.house.dates.testModeEnds ? (
                    <p style={S.quiet}>Closed at 00:00 on Tuesday 5 January, when entries opened. Any test entries left were deleted.</p>
                  ) : (<>
                  <p style={S.quiet}>{d.testMode
                    ? 'On. The form shows for you on the live page, whatever the clock says. Your entries are numbered T-001 upward, kept apart from the real ones, and never count towards the 50.'
                    : 'Off. Turn it on to try the form on the live page with your own files.'}</p>
                  <div style={S.row}>
                    <Button disabled={!!busy} busy={busy === 'test:mode'} busyWord="Saving…" aria-pressed={d.testMode} onClick={() => act('test:mode', { action: 'testMode', on: !d.testMode })}>{d.testMode ? 'Turn test mode off' : 'Turn test mode on'}</Button>
                    {d.testMode && <Button disabled={!!busy} busy={busy === 'test:again'} busyWord="Clearing…" onClick={() => act('test:again', { action: 'clearMyTest' })}>Let me enter again</Button>}
                  </div>
                  <Failure err={err} of="test:" />
                  {d.testMode && <p style={S.quiet}>“Let me enter again” forgets your last test entry for the one-entry rule, so you can send another file. The test entries themselves stay until you delete them (below the list), or until 00:00 on 5 January, when test mode closes and they are deleted.</p>}
                  </>)}
                </section>
                {d.latched && (
                  <section style={S.card}>
                    <div style={S.kind}>Held closed</div>
                    <p style={S.quiet}>The 50th entry arrived, so entries are closed until you reopen them, even if a place frees up.</p>
                    <div style={S.row}>
                      <Button disabled={!!busy || d.standing >= d.cap || !d.inWindow} busy={busy === 'reopen'} busyWord="Reopening…" onClick={() => act('reopen', { action: 'reopen' })}>Reopen entries</Button>
                    </div>
                    <Failure err={err} of="reopen" />
                    {d.standing >= d.cap && <p style={S.quiet}>Fifty entries still stand. Mark one ineligible first.</p>}
                    {!d.inWindow && <p style={S.quiet} data-reopen-outside="">Entries can only be reopened between 00:00 on Tuesday 5 January and 23:59 on Monday 11 January.</p>}
                    {d.inWindow && <p style={S.quiet}>Once reopened, the page says so under its button: “Entries have reopened to fill places that freed up.”</p>}
                  </section>
                )}
                <section style={S.card} data-keeper={d.keeper ? 'granted' : 'none'}>
                  <div style={S.kind}>The names keeper</div>
                  <p style={S.quiet}>One person who isn’t judging sees the writers’ names, to check eligibility. Founders never see them. Every grant, removal and view of names is logged.</p>
                  {d.keeper ? (
                    <>
                      <p style={{ ...S.quiet, color: '#f0ece4' }}>Access granted on {when(d.keeper.grantedAt)}, to the account ending {d.keeper.uidTail}. She opens this same page, signed in to that account.</p>
                      <div style={S.row}>
                        <Button disabled={!!busy} busy={busy === 'keeper:remove'} busyWord="Removing…" onClick={async (e) => { if (await ask(e.currentTarget, 'Remove names access? She will no longer see the list.')) act('keeper:remove', { action: 'removeKeeper' }); }}>Remove access</Button>
                      </div>
                    </>
                  ) : (
                    <form style={S.row} onSubmit={(e) => { e.preventDefault(); act('keeper:grant', { action: 'grantKeeper', email }, () => setEmail('')); }}>
                      <input type="email" required autoComplete="off" aria-label="Her account’s email address" placeholder="Her account’s email address" value={email} onChange={(e) => setEmail(e.target.value)} style={S.input} data-field-large />
                      <Button type="submit" disabled={!!busy || !email.trim()} busy={busy === 'keeper:grant'} busyWord="Granting…">Grant access</Button>
                    </form>
                  )}
                  <Failure err={err} of="keeper:" />
                  <div style={S.row}><Button disabled={!!busy} busy={busy === 'log'} busyWord={log ? 'Refreshing…' : 'Opening…'} onClick={showLog}>{log ? 'Refresh the access log' : 'Show the access log'}</Button></div>
                  <Failure err={err} of="log" />
                  {log && (log.length
                    ? <ul style={S.log} data-access-log>{log.map((l, i) => (
                      <li key={`${l.at}-${i}`}>{when(l.at)} · {BY_WORDS(l)} {(l.action === 'withdrawn' && l.by !== 'system' ? 'withdrew, at the writer’s request,' : LOG_WORDS[l.action] || (l.action.startsWith('test_') && LOG_WORDS[l.action.slice(5)] ? `${LOG_WORDS[l.action.slice(5)]} (test round)` : null)) || l.action}{l.target ? ` ${l.target}` : ''}</li>
                    ))}</ul>
                    : <p style={S.quiet}>Nothing logged yet.</p>)}
                </section>
                <HouseCards d={d} busy={busy} err={err} act={act} S={S} />
                <JudgingAdmin user={user} changed={changed} />
              </>
            );
          }}
        </AdminLoad>
        <AdminLoad load={list} subject="the entries" isEmpty={() => false}>
          {(l) => (
            <>
              <h2 style={S.h2}>Entries</h2>
              <p style={S.quiet}>Without names: those are for the names keeper only. So are real entries’ manuscripts and synopses (rule 8.2: the names come out before a judge reads them). You can download your test entries.</p>
              <EntriesList user={user} role="founder" rows={l.entries} onChanged={() => { list.retry(); load.retry(); entriesChanged(); }} emptyLine="No entries yet." withdrawOpen={l.withdrawOpen} />
              <h2 style={S.h2}>Test entries</h2>
              <p style={S.quiet}>Your trial entries, marked as tests. They never count towards the 50.</p>
              <EntriesList user={user} role="founder" rows={l.tests} onChanged={() => { list.retry(); entriesChanged(); }} emptyLine="No test entries yet." withdrawOpen={l.withdrawOpen} />
              {l.tests.length > 0 && (
                <div style={S.row}>
                  <Button disabled={!!busy} busy={busy === 'clearTests'} busyWord="Deleting…" onClick={async (e) => { if (await ask(e.currentTarget, 'Delete every test entry? Their records, files, claims and emails’ records go, and can’t be brought back.')) act('clearTests', { action: 'clearTests' }, entriesChanged); }}>Delete test entries</Button>
                </div>
              )}
              <Failure err={err} of="clearTests" />
            </>
          )}
        </AdminLoad>
      </div>
    </main>
  );
}
