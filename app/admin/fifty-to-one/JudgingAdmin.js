'use client';

// FTO-3.2 — judging, for the founders (part 4 of the judging-room mock, approved 10 Dec 2026): the
// panel (grant by email, with the name the panel uses), round one's progress while its scores are
// sealed, "Open round one", handing a judge's unscored entries on after the deadline, "Close round
// one", and the result with every judge's own scores. The same on the TEST round, kept apart. The
// server decides (functions/api/fifty-to-one/rounds.js); this only draws what it is given.
// FTO-3.5 (the judges' emails): "Send the welcome" beside a judge given access before the emails were
// built, until it has gone; when each judge was last reminded; and "Remind those still reading", with
// who it would reach now (each judge at most once every 12 hours).

import { useEffect, useState, useCallback } from 'react';

const FF = 'Cormorant Garamond, Georgia, serif';
const CZ = 'Cinzel, Georgia, serif';
const S = {
  panel: { marginTop: '1.5rem', background: '#F5F0E8', color: '#1F1430', borderRadius: 16, padding: 'clamp(20px, 4vw, 48px)', fontFamily: FF },
  kicker: { margin: 0, fontFamily: CZ, fontSize: 14, fontWeight: 700, letterSpacing: 3, color: '#4A1A85' },
  h1: { margin: '10px 0 0', fontSize: 40, fontWeight: 700, lineHeight: 1.1, color: '#2A0B4F' },
  nav: { marginTop: 16, display: 'flex', flexWrap: 'wrap', gap: 8 },
  tabOn: { display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 20px', borderRadius: 999, background: '#2A0B4F', fontSize: 18, fontWeight: 700, color: '#FFFFFF', border: 0, fontFamily: FF },
  tab: { display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 20px', borderRadius: 999, border: '1.5px solid #CDBBE3', fontSize: 18, fontWeight: 700, color: '#2A0B4F', background: 'transparent', fontFamily: FF, cursor: 'pointer' },
  h2: { margin: 0, fontFamily: CZ, fontSize: 15, fontWeight: 700, letterSpacing: 2, color: '#2A0B4F' },
  seal: { marginTop: 12, display: 'flex', gap: 12, alignItems: 'center', background: '#FFFFFF', border: '1px solid #E4D8EF', borderRadius: 14, padding: '16px 18px' },
  table: { marginTop: 16, width: '100%', borderCollapse: 'separate', borderSpacing: 0, background: '#FFFFFF', border: '1px solid #E4D8EF', borderRadius: 14, overflow: 'hidden' },
  th: { padding: '12px 16px', textAlign: 'left', borderBottom: '1px solid #E4D8EF', background: '#F7F3FB', fontFamily: CZ, fontSize: 12, fontWeight: 700, letterSpacing: 1.5, color: '#4A1A85' },
  td: { padding: '12px 16px', textAlign: 'left', borderBottom: '1px solid #E4D8EF', fontSize: 19.5, fontWeight: 600, verticalAlign: 'middle' },
  primary: { minHeight: 52, padding: '0 24px', border: 0, borderRadius: 999, background: '#5B23A0', fontFamily: FF, fontSize: 19, fontWeight: 700, color: '#FFFFFF', cursor: 'pointer' },
  ghost: { minHeight: 52, padding: '0 24px', border: '1.5px solid #4A1A85', borderRadius: 999, background: '#FFFFFF', fontFamily: FF, fontSize: 19, fontWeight: 700, color: '#2A0B4F', cursor: 'pointer' },
  off: { minHeight: 52, padding: '0 24px', border: 0, borderRadius: 999, background: '#DCD5E4', fontFamily: FF, fontSize: 19, fontWeight: 700, color: '#4B4458' },
  quiet: { margin: '6px 0 0', fontSize: 15.5, fontWeight: 600, fontStyle: 'italic', lineHeight: 1.4, color: '#5E5470' },
  input: { minHeight: 48, padding: '0 14px', border: '1.5px solid #CDBBE3', borderRadius: 12, fontFamily: FF, fontSize: 18, color: '#1F1430', background: '#FFFFFF', flex: '1 1 220px' },
  err: { margin: '10px 0 0', color: '#9B1C1C', fontSize: 16, fontWeight: 600 },
  tie: { background: '#FFF6DB' },
};

async function call(user, body) {
  const res = await fetch('/api/fifty-to-one/rounds', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await user.getIdToken()}` },
    body: JSON.stringify(body),
  });
  const j = await res.json().catch(() => null);
  if (!res.ok) { const e = new Error(j?.error || `Something went wrong (${res.status}).`); e.blockers = j?.blockers; throw e; }
  return j;
}

const BLOCKERS = {
  not_yet: 'It opens from 00:00 on Friday 15 January.',
  too_few_judges: 'It needs three judges at least.',
  no_entries: 'There are no standing entries.',
  not_all_eligible: 'Every standing entry must be ruled eligible first.',
  not_all_cleared: 'Every standing entry’s reading copy must be cleared by the names keeper first.',
};
const RESULT = { longlist: 'Longlist', tie_reading: 'Tie: third reading', panel: 'Tie: panel votes', out: 'Not longlisted' };
const ago = (ms, now) => {
  if (!ms) return '—';
  const d = new Date(ms), n = new Date(now);
  const t = d.toLocaleTimeString('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit' });
  const day = (x) => x.toLocaleDateString('en-GB', { timeZone: 'Europe/London' });
  if (day(d) === day(n)) return `Today, ${t}`;
  if (day(d) === day(new Date(now - 86_400_000))) return 'Yesterday';
  const days = Math.round((now - ms) / 86_400_000);
  return `${days} days ago`;
};
const WELCOME = { queued: 'Welcome on its way', sending: 'Welcome on its way', failed: 'Welcome not sent yet; trying again', sent: 'Welcome sent' };
const whenShort = (ms) => new Date(ms).toLocaleString('en-GB', { timeZone: 'Europe/London', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const andList = (xs) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
const Lock = () => <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#5B23A0" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={{ flex: '0 0 auto' }}><rect x="4.5" y="10.5" width="15" height="10.5" rx="2.5" /><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" /></svg>;

export default function JudgingAdmin({ user }) {
  const [test, setTest] = useState(false);
  const [d, setD] = useState(null);
  const [round, setRound] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const reload = useCallback(() => setRound((n) => n + 1), []);
  useEffect(() => {
    let off = false;
    call(user, { action: 'state', test }).then((x) => { if (!off) setD(x); }).catch((x) => { if (!off) setErr(x.message); });
    return () => { off = true; };
  }, [user, test, round]);
  const act = async (body, confirmText) => {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusy(true); setErr('');
    let ok = false;
    try { setD(await call(user, { ...body, test })); ok = true; }
    catch (x) { setErr(x.blockers?.length ? x.blockers.map((b) => BLOCKERS[b] || b).join(' ') : x.message); }
    setBusy(false);
    return ok;
  };
  if (!d) return <section style={S.panel} data-judging-admin>{err && <p style={S.err} role="alert">{err}</p>}</section>;
  const r = d.round;
  const names = Object.fromEntries(d.judges.map((j) => [j.uid, j.name]));
  const reminded = Object.fromEntries((r?.reminders || []).map((x) => [x.uid, x]));
  const reach = (r?.reminders || []).filter((x) => x.wouldReach).map((x) => names[x.uid] || '—');
  const rested = (r?.reminders || []).filter((x) => x.left && !x.wouldReach).map((x) => `${names[x.uid] || '—'} (again from ${whenShort(x.nextFrom)})`);
  return (
    <section style={S.panel} data-judging-admin data-test-round={test ? 'on' : 'off'}>
      <p style={S.kicker}>FIFTY TO ONE · ADMIN{test ? ' · TEST ROUND' : ''}</p>
      <h2 style={S.h1}>Judging</h2>
      <div style={S.nav}>
        <button type="button" style={test ? S.tab : S.tabOn} aria-pressed={!test} onClick={() => { setTest(false); setD(null); reload(); }}>The real round</button>
        <button type="button" style={test ? S.tabOn : S.tab} aria-pressed={test} onClick={() => { setTest(true); setD(null); reload(); }}>Test round</button>
      </div>
      {test && <p style={S.quiet}>The test round uses test entries and test judges, kept wholly apart from the real one, and opens at any time. “Clear test entries” removes it.</p>}
      <nav aria-label="Rounds" style={S.nav}>
        <span aria-current="page" style={S.tabOn}>Round one</span>
        {['Round two', 'Round three', 'The final'].map((t) => <span key={t} style={{ ...S.tab, opacity: 0.55, cursor: 'default' }}>{t}</span>)}
      </nav>

      <section style={{ marginTop: 28 }} data-panel>
        <h3 style={S.h2}>THE {test ? 'TEST ' : ''}PANEL · {d.judges.length}</h3>
        <table style={S.table}>
          <tbody>
            {d.judges.map((j) => (
              <tr key={j.uid} data-judge={j.uid}>
                <th scope="row" style={{ ...S.td, fontWeight: 700 }}>{j.name}{j.you ? <span style={{ fontWeight: 600, fontStyle: 'italic', color: '#5E5470' }}> (you)</span> : null}</th>
                <td style={{ ...S.td, fontSize: 16, color: '#5E5470' }}>account ending {j.uid.slice(-6)}</td>
                <td style={{ ...S.td, fontSize: 16 }} data-welcome={j.welcome?.state || 'none'}>
                  {j.canSendWelcome
                    ? <button type="button" disabled={busy} style={{ ...S.ghost, minHeight: 40, fontSize: 16 }} onClick={() => act({ action: 'sendWelcome', uid: j.uid }, `Send ${j.name} the judges’ welcome email?`)}>Send the welcome</button>
                    : <span style={{ fontStyle: 'italic', color: '#5E5470' }}>{WELCOME[j.welcome?.state] || ''}{j.welcome?.state === 'sent' && j.welcome.at ? `, ${whenShort(j.welcome.at)}` : ''}</span>}
                </td>
                <td style={S.td}>{!r && <button type="button" disabled={busy} style={{ ...S.ghost, minHeight: 40, fontSize: 16 }} onClick={() => act({ action: 'removeJudge', uid: j.uid }, `Remove ${j.name} from the panel?`)}>Remove</button>}</td>
              </tr>
            ))}
            {!d.judges.length && <tr><td style={S.td}>No judges yet.</td></tr>}
          </tbody>
        </table>
        {!r && (
          <form style={{ marginTop: 12, display: 'flex', flexWrap: 'wrap', gap: 10 }} onSubmit={(e) => { e.preventDefault(); act({ action: 'grantJudge', email, name }).then((ok) => { if (ok) { setEmail(''); setName(''); } }); }}>
            <input aria-label="The judge’s name, as it appears on the panel" placeholder="Their name, as on the panel" value={name} onChange={(e) => setName(e.target.value)} style={S.input} data-field-large />
            <input aria-label="The email address of their Calvary account" placeholder="Their Calvary account’s email" value={email} onChange={(e) => setEmail(e.target.value)} style={S.input} data-field-large type="email" />
            <button type="submit" disabled={busy || !email.trim() || !name.trim()} style={S.primary}>Make them a judge</button>
          </form>
        )}
        <p style={S.quiet}>The account must exist with a confirmed email; only its user ID is kept, with the name you type, which goes across every page they read. The names keeper can’t be a judge (rule 8.2). Every grant and removal is logged. A new judge gets the welcome email at once.</p>
      </section>

      <section style={{ marginTop: 32 }} data-round-one={r ? r.state : 'not_open'}>
        <h3 style={S.h2}>ROUND ONE · DUE SUNDAY 24 JANUARY</h3>
        {!r && (
          <div style={{ marginTop: 12 }}>
            <button type="button" disabled={busy || d.openBlockers.length > 0} style={d.openBlockers.length ? S.off : S.primary} onClick={() => act({ action: 'open' }, 'Open round one? Each standing entry goes to two judges, and their piles open.')}>Open round one</button>
            {d.openBlockers.map((b) => <p key={b} style={S.quiet} data-blocker={b}>{BLOCKERS[b] || b}</p>)}
          </div>
        )}
        {r && r.state !== 'closed' && (
          <>
            <div style={S.seal} data-sealed><Lock /><p style={{ margin: 0, fontSize: 19, fontWeight: 600, lineHeight: 1.4, color: '#2D2140' }}>Scores are sealed. Nobody sees them, you included, until you close the round.</p></div>
            <table style={S.table} data-progress>
              <thead><tr><th scope="col" style={{ ...S.th, width: '34%' }}>JUDGE</th><th scope="col" style={S.th}>SCORED</th><th scope="col" style={S.th}>THIRD READS</th><th scope="col" style={S.th}>LAST IN</th><th scope="col" style={S.th}>LAST REMINDED</th><th scope="col" style={S.th}><span style={{ position: 'absolute', left: -9999 }}>Hand over</span></th></tr></thead>
              <tbody>
                {r.progress.map((p) => (
                  <tr key={p.uid} data-progress-row={p.uid}>
                    <th scope="row" style={{ ...S.td, fontWeight: 700 }}>{names[p.uid] || '—'}{d.judges.find((j) => j.uid === p.uid)?.you ? <span style={{ fontWeight: 600, fontStyle: 'italic', color: '#5E5470' }}> (you)</span> : null}</th>
                    <td style={S.td}>{p.scored} of {p.of}</td>
                    <td style={S.td}>{p.thirdsWaiting ? `${p.thirdsWaiting} waiting` : p.thirdsDone ? `${p.thirdsDone} done` : 'None'}</td>
                    <td style={{ ...S.td, fontStyle: 'italic', color: '#5E5470' }}>{ago(p.lastIn, d.now)}</td>
                    <td style={{ ...S.td, fontStyle: 'italic', color: '#5E5470' }} data-last-reminded={p.uid}>{reminded[p.uid]?.lastAt ? whenShort(reminded[p.uid].lastAt) : 'Not yet'}</td>
                    <td style={S.td}>{r.canHandOver && p.scored < p.of && <button type="button" disabled={busy} style={{ ...S.ghost, minHeight: 40, fontSize: 16 }} onClick={() => act({ action: 'handover', uid: p.uid }, `Hand ${names[p.uid]}’s ${p.of - p.scored} unscored entries to the least busy judges?`)}>Hand over what’s left</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {r.unassigned.length > 0 && <p style={S.err}>No judge was free to take {r.unassigned.join(', ')}.</p>}
            {r.state === 'settling' && <p style={{ ...S.quiet, fontSize: 18 }} data-settling>A tie at 25th place has gone to third readings (rule 8.3): {r.tieReading.map((t) => t.no).join(', ')}. Close the round again once they are in.</p>}
            <div style={{ marginTop: 20, display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', gap: '12px 16px' }}>
            <div data-remind>
              <button type="button" disabled={busy || !reach.length} style={reach.length ? S.ghost : S.off} onClick={() => act({ action: 'remind' }, `Email a reminder now to ${andList(reach)}?`)}>Remind those still reading</button>
              <p style={{ ...S.quiet, maxWidth: 360 }}>{reach.length ? `It would reach ${andList(reach)}.` : 'Nobody to remind just now.'} Each judge at most once every 12 hours.{rested.length ? ` Reminded lately: ${andList(rested)}.` : ''}</p>
            </div>
            <div>
              <button type="button" disabled={busy || !r.canClose} style={r.canClose ? S.primary : S.off} onClick={() => act({ action: 'close' }, 'Close round one? The marks are worked out and the longlist made.')}>Close round one</button>
              <p style={S.quiet}>{test ? 'Opens once every score and third read is in.' : 'Opens at 00:00 on Monday 25 January, once every score and third read is in.'}</p>
            </div>
            </div>
          </>
        )}
        {r && r.state === 'closed' && r.result && <Result result={r.result} names={names} />}
      </section>
      {err && <p style={S.err} role="alert">{err}</p>}
    </section>
  );
}

function Result({ result, names }) {
  const [copied, setCopied] = useState(false);
  const rows = result.rows;
  const longlistTitles = rows.filter((x) => x.result === 'longlist').map((x) => x.title).join('\n');
  const judges = Object.keys(result.names || names);
  return (
    <div data-result style={{ marginTop: 12 }}>
      <p style={{ ...S.quiet, fontSize: 17 }}>Closed. The longlist ends at 25; {result.longlist.length} made it{result.panel.length ? `, and ${result.panel.length} tie for the last ${25 - result.longlist.length === 1 ? 'place' : 'places'}: the panel votes` : ''}.</p>
      <table style={S.table}>
        <thead><tr><th scope="col" style={S.th}>PLACE</th><th scope="col" style={S.th}>ENTRY</th><th scope="col" style={S.th}>TITLE</th><th scope="col" style={S.th}>SCORES</th><th scope="col" style={S.th}>AVERAGE</th><th scope="col" style={S.th}>RESULT</th></tr></thead>
        <tbody>
          {rows.map((x) => {
            const tie = x.result === 'panel' || x.result === 'tie_reading';
            const c = tie ? S.tie : null;
            return (
              <tr key={x.no} data-result-row={x.no} data-result-kind={x.result}>
                <td style={{ ...S.td, ...c, fontFamily: CZ, fontSize: 16, fontWeight: 700 }}>{x.place}</td>
                <td style={{ ...S.td, ...c, fontFamily: CZ, fontSize: 14, fontWeight: 700, color: '#4A1A85' }}>{x.no}</td>
                <th scope="row" style={{ ...S.td, ...c, fontWeight: 700, fontStyle: 'italic' }}>{x.title}</th>
                <td style={{ ...S.td, ...c }}>{Object.values(x.scores).join(', ')}</td>
                <td style={{ ...S.td, ...c, fontWeight: 700 }}>{x.mark}</td>
                <td style={{ ...S.td, ...c, fontSize: 18, fontWeight: 700, color: tie ? '#5C4A12' : x.result === 'out' ? '#5E5470' : '#2A0B4F', fontStyle: x.result === 'out' ? 'italic' : undefined }}>{RESULT[x.result]}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {result.panel.length > 0 && <p style={{ marginTop: 14, fontSize: 18, fontWeight: 600, lineHeight: 1.45, color: '#2D2140' }} data-panel-tie>{result.panel.join(' and ')} still tie for the last {25 - result.longlist.length === 1 ? 'place' : 'places'} after their third readings, so the panel votes (rule 8.3).</p>}
      <h4 style={{ ...S.h2, marginTop: 28 }}>EVERY JUDGE’S OWN SCORES</h4>
      <p style={S.quiet}>For the founders only. The judges never see these.</p>
      <table style={S.table} data-by-judge>
        <tbody>
          {judges.map((uid) => {
            const mine = rows.filter((x) => x.scores[uid] !== undefined);
            return (
              <tr key={uid} data-by-judge-row={uid}>
                <th scope="row" style={{ ...S.td, fontWeight: 700, width: '30%' }}>{(result.names || names)[uid] || '—'}</th>
                <td style={{ ...S.td, fontSize: 17 }}>{mine.map((x) => `${x.no} ${x.scores[uid]}${x.kinds?.[uid] === 'third' || x.kinds?.[uid] === 'tie' ? ' (third)' : ''}`).join(' · ') || '—'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div style={{ marginTop: 18 }}>
        <button type="button" disabled={result.panel.length > 0} style={result.panel.length ? S.off : S.ghost} onClick={async () => { await navigator.clipboard?.writeText(longlistTitles); setCopied(true); }}>Copy the longlist, titles only</button>
        <p style={S.quiet}>{result.panel.length ? 'Ready once the panel has settled the tie.' : copied ? 'Copied.' : 'The 25 titles, one to a line, for the announcement.'}</p>
      </div>
    </div>
  );
}
