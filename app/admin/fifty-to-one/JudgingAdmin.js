'use client';

// FTO-3.2 — judging, for the founders (part 4 of the judging-room mock, approved 10 Dec 2026): the
// panel (grant by email, with the name the panel uses), round one's progress while its scores are
// sealed, "Open round one", handing a judge's unscored entries on after the deadline, "Close round
// one", and the result with every judge's own scores. The same on the TEST round, kept apart. The
// server decides (functions/api/fifty-to-one/rounds.js); this only draws what it is given.
// FTO-3.5 (the judges' emails): "Send the welcome" beside a judge given access before the emails were
// built, until it has gone; when each judge was last reminded; and "Remind those still reading", with
// who it would reach now (each judge at most once every 12 hours).
// FTO-4.1: round two, as round one's (its progress while sealed, "Remind those still reading", "Close
// round two" with the three-score rule, and the result around the cut, places 8 to 12), and the panel's
// ties: a tie across the cut left for the panel's vote, recorded here, with who recorded it and when.
// FTO-5: the tables' look is .fa-table (buttonsLook.js), where each row becomes a small card at 743px and
// under. A cell's own colour, italics, type size or width may stay inline; never its padding, border or
// background. The roles are written out because some browsers drop a table's meaning once its rows are grids.

import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { markText } from '../../lib/fiftyToOneRounds';
import { Button, Failure, useAct } from './buttons';
import { useQuestion } from '../../components/useQuestion';
import { ago } from './ago';

const FF = 'Cormorant Garamond, Georgia, serif';
const CZ = 'Cinzel, Georgia, serif';
const S = {
  panel: { marginTop: '1.5rem', background: '#F5F0E8', color: '#1F1430', borderRadius: 16, padding: 'clamp(20px, 4vw, 48px)', fontFamily: FF },
  kicker: { margin: 0, fontFamily: CZ, fontSize: 14, fontWeight: 700, letterSpacing: 3, color: '#4A1A85' },
  h1: { margin: '10px 0 0', fontSize: 40, fontWeight: 700, lineHeight: 1.1, color: '#2A0B4F' },
  nav: { marginTop: 16, display: 'flex', flexWrap: 'wrap', gap: 8 },
  later: { display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 20px', borderRadius: 999, border: '1.5px solid #CDBBE3', fontSize: 18, fontWeight: 700, color: '#2A0B4F', opacity: 0.55 },
  h2: { margin: 0, fontFamily: CZ, fontSize: 15, fontWeight: 700, letterSpacing: 2, color: '#2A0B4F' },
  seal: { marginTop: 12, display: 'flex', gap: 12, alignItems: 'center', background: '#FFFFFF', border: '1px solid #E4D8EF', borderRadius: 14, padding: '16px 18px' },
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
const BLOCKERS_TWO = {
  not_yet: 'It opens from 00:00 on Friday 29 January.',
  round_one_not_final: 'Round one’s result must be final first: closed, and any tie settled by the panel.',
  too_few_judges: 'It needs three judges at least.',
  no_entries: 'No longlisted entry is still in the running.',
  not_all_cleared: 'Every longlisted entry’s reading copy must still be cleared, and current, first.',
};
const RESULT = { longlist: 'Longlist', shortlist: 'Shortlist', tie_reading: 'Tie: third reading', panel: 'Tie: panel votes', out: 'Not longlisted' };
const RESULT_TWO = { ...RESULT, out: 'Not shortlisted' };
const WELCOME = { queued: 'Welcome on its way', sending: 'Welcome on its way', failed: 'Welcome not sent yet; trying again', sent: 'Welcome sent' };
const whenShort = (ms) => new Date(ms).toLocaleString('en-GB', { timeZone: 'Europe/London', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const andList = (xs) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
// FTO-6: what holds a round up, by number: ten at most, then how many more
const HELD = [['not_all_eligible', 'eligible', 'Still to be ruled eligible'], ['not_all_cleared', 'keeper', 'Still to be cleared by the names keeper'], ['not_all_cleared', 'ready', 'Cleared, and ready for the judges within 15 minutes']];
const numbers = (nos) => (nos.length > 10 ? `${nos.slice(0, 10).join(', ')} and ${nos.length - 10} more` : andList(nos));
function HeldUp({ blockers, held, words }) {
  return blockers.map((b) => {
    const lines = HELD.filter(([of, key]) => of === b && held?.[key]?.length);
    return lines.length
      ? lines.map(([, key, text]) => <p key={key} style={S.quiet} data-blocker={b} data-held={key}>{text}: {numbers(held[key])}.</p>)
      : <p key={b} style={S.quiet} data-blocker={b}>{words[b] || b}</p>;
  });
}
const Lock = () => <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#5B23A0" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={{ flex: '0 0 auto' }}><rect x="4.5" y="10.5" width="15" height="10.5" rx="2.5" /><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" /></svg>;

/** `changed` (FTO-6) goes up whenever an entry in the lists below was ruled on, withdrawn or deleted. */
export default function JudgingAdmin({ user, changed = 0 }) {
  const [test, setTest] = useState(false);
  const [d, setD] = useState(null);
  const [tab, setTab] = useState(null);
  const [loadErr, setLoadErr] = useState('');
  const { busy, err, run } = useAct();
  const [ask, question] = useQuestion({ yes: 'fa-p', no: 'fa-pg' });
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  useEffect(() => {
    let off = false;
    // FTO-4.1: the round shown is chosen once, when the page first loads: round two's once round one's
    // result is final; closing a round never moves the view away from its result
    call(user, { action: 'state', test: false }).then((x) => { if (!off) { setD(x); setTab((t) => t ?? (x.roundTwo || x.round?.result?.final ? 'two' : 'one')); } }).catch((x) => { if (!off) setLoadErr(x.message); });
    return () => { off = true; };
  }, [user]);
  // FTO-6: the panel reads its state again, for the round on screen, after a change in the lists below and when
  // the tab comes back into view. Quietly: a read that fails leaves what's shown, and one overtaken by a
  // press (whose own answer is newer) or by another read is dropped.
  const seq = useRef(0), pressing = useRef(false);
  const again = useCallback(async () => {
    if (pressing.current) return;
    const mine = ++seq.current;
    try { const x = await call(user, { action: 'state', test }); if (mine === seq.current) setD(x); } catch { /* what's shown stays */ }
  }, [user, test]);
  const latest = useRef(again);
  useEffect(() => { latest.current = again; }, [again]);
  useEffect(() => { if (changed) latest.current(); }, [changed]);
  useEffect(() => {
    const back = () => { if (document.visibilityState === 'visible') latest.current(); };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, []);
  const pressed = (key, fn) => run(key, async () => { seq.current++; pressing.current = true; try { await fn(); } finally { pressing.current = false; } });
  // the real round or the test one: what is on screen stays until the other has arrived
  const show = (next) => pressed(`show:${next}`, async () => { const x = await call(user, { action: 'state', test: next }); setTest(next); setD(x); });
  const act = async (key, body, confirmText, at) => {
    if (confirmText && !(await ask(at, confirmText))) return false;
    return pressed(key, async () => {
      try { setD(await call(user, { ...body, test })); }
      catch (x) { throw x.blockers?.length ? new Error(x.blockers.map((b) => (body.round === 'two' ? BLOCKERS_TWO : BLOCKERS)[b] || b).join(' ')) : x; }
    });
  };
  if (!d) return <section style={S.panel} data-judging-admin>{loadErr && <p style={S.err} role="alert">{loadErr}</p>}</section>;
  const r = d.round;
  const names = Object.fromEntries(d.judges.map((j) => [j.uid, j.name]));
  const shown = tab || 'one';
  const reminded = Object.fromEntries((r?.reminders || []).map((x) => [x.uid, x]));
  const reach = (r?.reminders || []).filter((x) => x.wouldReach).map((x) => names[x.uid] || '—');
  const rested = (r?.reminders || []).filter((x) => x.left && !x.wouldReach).map((x) => `${names[x.uid] || '—'} (again from ${whenShort(x.nextFrom)})`);
  return (
    <section style={S.panel} data-judging-admin data-test-round={test ? 'on' : 'off'}>
      {question}
      <p style={S.kicker}>FIFTY TO ONE · ADMIN{test ? ' · TEST ROUND' : ''}</p>
      <h2 style={S.h1}>Judging</h2>
      <div style={S.nav}>
        <Button kind="fa-tab" disabled={!!busy} busy={busy === 'show:false'} busyWord="Opening…" aria-pressed={!test} onClick={() => show(false)}>The real round</Button>
        <Button kind="fa-tab" disabled={!!busy} busy={busy === 'show:true'} busyWord="Opening…" aria-pressed={test} onClick={() => show(true)}>Test round</Button>
      </div>
      <Failure err={err} of="show:" className="fa-err-panel" />
      {test && <p style={S.quiet}>The test round uses test entries and test judges, kept wholly apart from the real one, and opens at any time. “Delete test entries” removes it.</p>}
      <nav aria-label="Rounds" style={S.nav}>
        {[['one', 'Round one'], ['two', 'Round two']].map(([id, t]) => (
          <Button key={id} kind="fa-tab" aria-current={shown === id ? 'page' : undefined} onClick={() => setTab(id)} data-round-tab={id}>{t}</Button>
        ))}
        {['Round three', 'The final'].map((t) => <span key={t} style={S.later}>{t}</span>)}
      </nav>

      <section style={{ marginTop: 28 }} data-panel>
        <h3 style={S.h2}>THE {test ? 'TEST ' : ''}PANEL · {d.judges.length}</h3>
        <table role="table" className="fa-table fa-t-panel">
          <tbody role="rowgroup">
            {d.judges.map((j) => (
              <tr role="row" key={j.uid} data-judge={j.uid}>
                <th role="rowheader" scope="row" style={{ fontWeight: 700 }}>{j.name}{j.you ? <span style={{ fontWeight: 600, fontStyle: 'italic', color: '#5E5470' }}> (you)</span> : null}</th>
                <td role="cell" style={{ fontSize: 16, color: '#5E5470' }}>account ending {j.uid.slice(-6)}</td>
                <td role="cell" style={{ fontSize: 16 }} data-welcome={j.welcome?.state || 'none'}>
                  {j.canSendWelcome
                    ? <Button kind="fa-pg fa-row" disabled={!!busy} busy={busy === `judge:welcome:${j.uid}`} busyWord="Sending…" onClick={(e) => act(`judge:welcome:${j.uid}`, { action: 'sendWelcome', uid: j.uid }, `Send ${j.name} the judges’ welcome email?`, e.currentTarget)}>Send the welcome</Button>
                    : <span style={{ fontStyle: 'italic', color: '#5E5470' }}>{WELCOME[j.welcome?.state] || ''}{j.welcome?.state === 'sent' && j.welcome.at ? `, ${whenShort(j.welcome.at)}` : ''}</span>}
                </td>
                <td role="cell">{!r && !d.roundTwo && <Button kind="fa-pg fa-row" disabled={!!busy} busy={busy === `judge:remove:${j.uid}`} busyWord="Removing…" onClick={(e) => act(`judge:remove:${j.uid}`, { action: 'removeJudge', uid: j.uid }, `Remove ${j.name} from the panel?`, e.currentTarget)}>Remove</Button>}</td>
              </tr>
            ))}
            {!d.judges.length && <tr role="row"><td role="cell">No judges yet.</td></tr>}
          </tbody>
        </table>
        <Failure err={err} of={['judge:welcome:', 'judge:remove:']} className="fa-err-panel" />
        {!r && (
          <form style={{ marginTop: 12, display: 'flex', flexWrap: 'wrap', gap: 10 }} onSubmit={(e) => { e.preventDefault(); act('judge:grant', { action: 'grantJudge', email, name }).then((ok) => { if (ok) { setEmail(''); setName(''); } }); }}>
            <input aria-label="The judge’s name, as it appears on the panel" placeholder="Their name, as on the panel" value={name} onChange={(e) => setName(e.target.value)} style={S.input} data-field-large />
            <input aria-label="The email address of their Calvary account" placeholder="Their Calvary account’s email" value={email} onChange={(e) => setEmail(e.target.value)} style={S.input} data-field-large type="email" />
            <Button kind="fa-p" type="submit" disabled={!!busy || !email.trim() || !name.trim()} busy={busy === 'judge:grant'} busyWord="Granting…">Make them a judge</Button>
          </form>
        )}
        <Failure err={err} of="judge:grant" className="fa-err-panel" />
        <p style={S.quiet}>The account must exist with a confirmed email; only its user ID is kept, with the name you type, which goes across every page they read. The names keeper can’t be a judge (rule 8.2). Every grant and removal is logged. A new judge gets the welcome email at once.</p>
      </section>

      {shown === 'two' && <RoundTwo d={d} names={names} busy={busy} err={err} act={act} test={test} />}
      {shown === 'one' && <section style={{ marginTop: 32 }} data-round-one={r ? r.state : 'not_open'}>
        <h3 style={S.h2}>ROUND ONE · DUE SUNDAY 24 JANUARY</h3>
        {!r && (
          <div style={{ marginTop: 12 }}>
            <Button kind="fa-p" disabled={!!busy || d.openBlockers.length > 0} busy={busy === 'one:open'} busyWord="Opening…" onClick={(e) => act('one:open', { action: 'open' }, 'Open round one? Each standing entry goes to two judges, and their piles open.', e.currentTarget)}>Open round one</Button>
            <Failure err={err} of="one:open" className="fa-err-panel" />
            <HeldUp blockers={d.openBlockers} held={d.openHeld} words={BLOCKERS} />
          </div>
        )}
        {r && r.state !== 'closed' && (
          <>
            <div style={S.seal} data-sealed><Lock /><p style={{ margin: 0, fontSize: 19, fontWeight: 600, lineHeight: 1.4, color: '#2D2140' }}>Scores are sealed. Nobody sees them, you included, until you close the round.</p></div>
            <table role="table" className="fa-table fa-t-progress" data-progress>
              <thead role="rowgroup"><tr role="row"><th role="columnheader" scope="col" style={{ width: '34%' }}>JUDGE</th><th role="columnheader" scope="col">SCORED</th><th role="columnheader" scope="col">THIRD READS</th><th role="columnheader" scope="col">LAST IN</th><th role="columnheader" scope="col">LAST REMINDED</th><th role="columnheader" scope="col"><span style={{ position: 'absolute', left: -9999 }}>Hand over</span></th></tr></thead>
              <tbody role="rowgroup">
                {r.progress.map((p) => (
                  <tr role="row" key={p.uid} data-progress-row={p.uid}>
                    <th role="rowheader" scope="row" style={{ fontWeight: 700 }}>{names[p.uid] || '—'}{d.judges.find((j) => j.uid === p.uid)?.you ? <span style={{ fontWeight: 600, fontStyle: 'italic', color: '#5E5470' }}> (you)</span> : null}</th>
                    <td role="cell" data-label="Scored">{p.scored} of {p.of}</td>
                    <td role="cell" data-label="Third reads">{p.thirdsWaiting ? `${p.thirdsWaiting} waiting` : p.thirdsDone ? `${p.thirdsDone} done` : 'None'}</td>
                    <td role="cell" data-label="Last in" style={{ fontStyle: 'italic', color: '#5E5470' }}>{ago(p.lastIn, d.now)}</td>
                    <td role="cell" data-label="Last reminded" style={{ fontStyle: 'italic', color: '#5E5470' }} data-last-reminded={p.uid}>{reminded[p.uid]?.lastAt ? whenShort(reminded[p.uid].lastAt) : 'Not yet'}</td>
                    <td role="cell">{r.canHandOver && p.scored < p.of && <Button kind="fa-pg fa-row" disabled={!!busy} busy={busy === `handover:${p.uid}`} busyWord="Handing over…" onClick={(e) => act(`handover:${p.uid}`, { action: 'handover', uid: p.uid }, `Hand ${names[p.uid]}’s ${p.of - p.scored} unscored entries to the least busy judges?`, e.currentTarget)}>Hand over what’s left</Button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Failure err={err} of="handover:" className="fa-err-panel" />
            {r.unassigned.length > 0 && <p style={S.err}>No judge was free to take {r.unassigned.join(', ')}.</p>}
            {r.state === 'settling' && <p style={{ ...S.quiet, fontSize: 18 }} data-settling>A tie at 25th place has gone to third readings (rule 8.3): {r.tieReading.map((t) => t.no).join(', ')}. Close the round again once they are in.</p>}
            <div style={{ marginTop: 20, display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', gap: '12px 16px' }}>
            <div data-remind>
              <Button kind="fa-pg" disabled={!!busy || !reach.length} busy={busy === 'one:remind'} busyWord="Sending…" onClick={(e) => act('one:remind', { action: 'remind' }, `Email a reminder now to ${andList(reach)}?`, e.currentTarget)}>Remind those still reading</Button>
              <Failure err={err} of="one:remind" className="fa-err-panel" />
              <p style={{ ...S.quiet, maxWidth: 360 }}>{reach.length ? `It would reach ${andList(reach)}.` : 'Nobody to remind just now.'} Each judge at most once every 12 hours.{rested.length ? ` Reminded lately: ${andList(rested)}.` : ''}</p>
            </div>
            <div>
              <Button kind="fa-p" disabled={!!busy || !r.canClose} busy={busy === 'one:close'} busyWord="Closing…" onClick={(e) => act('one:close', { action: 'close' }, 'Close round one? The marks are worked out and the longlist made.', e.currentTarget)}>Close round one</Button>
              <Failure err={err} of="one:close" className="fa-err-panel" />
              <p style={S.quiet}>{test ? 'Opens once every score and third read is in.' : 'Opens at 00:00 on Monday 25 January, once every score and third read is in.'}</p>
            </div>
            </div>
          </>
        )}
        {r && r.state === 'closed' && r.result && <Result id="one" result={r.result} names={names} busy={busy} err={err} act={act} judges={d.judges} me={d.me} />}
      </section>}
    </section>
  );
}

/** FTO-4.1: round two, for the founders. */
function RoundTwo({ d, names, busy, err, act, test }) {
  const t = d.roundTwo;
  const reminded = Object.fromEntries((t?.reminders || []).map((x) => [x.uid, x]));
  const reach = (t?.reminders || []).filter((x) => x.wouldReach).map((x) => names[x.uid] || '—');
  const rested = (t?.reminders || []).filter((x) => x.left && !x.wouldReach).map((x) => `${names[x.uid] || '—'} (again from ${whenShort(x.nextFrom)})`);
  const closeText = t && !t.allIn
    ? 'Close round two with the scores that are in? Not every judge has finished, but every entry has three scores at least. The marks are worked out and the shortlist made.'
    : 'Close round two? The marks are worked out and the shortlist made.';
  return (
    <section style={{ marginTop: 32 }} data-round-two={t ? t.state : 'not_open'}>
      <h3 style={S.h2}>ROUND TWO · DUE THURSDAY 18 FEBRUARY</h3>
      {!t && (
        <div style={{ marginTop: 12 }}>
          <Button kind="fa-p" disabled={!!busy || d.openTwoBlockers.length > 0} busy={busy === 'two:open'} busyWord="Opening…" onClick={(e) => act('two:open', { action: 'open', round: 'two' }, 'Open round two? Every judge gets every longlisted entry, bar any they stepped aside on in round one, and their piles open.', e.currentTarget)}>Open round two</Button>
          <Failure err={err} of="two:open" className="fa-err-panel" />
          <HeldUp blockers={d.openTwoBlockers} held={d.openTwoHeld} words={BLOCKERS_TWO} />
        </div>
      )}
      {t && t.state !== 'closed' && (
        <>
          <div style={S.seal} data-sealed><Lock /><p style={{ margin: 0, fontSize: 19, fontWeight: 600, lineHeight: 1.4, color: '#2D2140' }}>Scores are sealed. Nobody sees them, you included, until you close the round.</p></div>
          <table role="table" className="fa-table fa-t-progress" data-progress>
            <thead role="rowgroup"><tr role="row"><th role="columnheader" scope="col" style={{ width: '34%' }}>JUDGE</th><th role="columnheader" scope="col">SCORED</th><th role="columnheader" scope="col">LAST IN</th><th role="columnheader" scope="col">LAST REMINDED</th></tr></thead>
            <tbody role="rowgroup">
              {t.progress.map((p) => (
                <tr role="row" key={p.uid} data-progress-row={p.uid}>
                  <th role="rowheader" scope="row" style={{ fontWeight: 700 }}>{names[p.uid] || '—'}{d.judges.find((j) => j.uid === p.uid)?.you ? <span style={{ fontWeight: 600, fontStyle: 'italic', color: '#5E5470' }}> (you)</span> : null}</th>
                  <td role="cell" data-label="Scored">{p.scored} of {p.of}</td>
                  <td role="cell" data-label="Last in" style={{ fontStyle: 'italic', color: '#5E5470' }}>{ago(p.lastIn, d.now)}</td>
                  <td role="cell" data-label="Last reminded" style={{ fontStyle: 'italic', color: '#5E5470' }} data-last-reminded={p.uid}>{reminded[p.uid]?.lastAt ? whenShort(reminded[p.uid].lastAt) : 'Not yet'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div style={{ marginTop: 20, display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', gap: '12px 16px' }}>
            <div data-remind>
              <Button kind="fa-pg" disabled={!!busy || !reach.length} busy={busy === 'two:remind'} busyWord="Sending…" onClick={(e) => act('two:remind', { action: 'remind', round: 'two' }, `Email a reminder now to ${andList(reach)}?`, e.currentTarget)}>Remind those still reading</Button>
              <Failure err={err} of="two:remind" className="fa-err-panel" />
              <p style={{ ...S.quiet, maxWidth: 360 }}>{reach.length ? `It would reach ${andList(reach)}.` : 'Nobody to remind just now.'} Each judge at most once every 12 hours.{rested.length ? ` Reminded lately: ${andList(rested)}.` : ''}</p>
            </div>
            <div>
              <Button kind="fa-p" disabled={!!busy || !t.canClose} busy={busy === 'two:close'} busyWord="Closing…" onClick={(e) => act('two:close', { action: 'close', round: 'two' }, closeText, e.currentTarget)}>Close round two</Button>
              <Failure err={err} of="two:close" className="fa-err-panel" />
              <p style={S.quiet} data-close-rule>{test ? 'Opens once every judge has scored every entry they haven’t stepped aside on' : 'Opens at 00:00 on Friday 19 February, once every judge has scored every entry they haven’t stepped aside on'}; or, if a judge hasn’t finished, with the scores that are in, once every entry has three at least.</p>
            </div>
          </div>
        </>
      )}
      {t && t.state === 'closed' && t.result && <Result id="two" result={t.result} names={names} busy={busy} err={err} act={act} judges={d.judges} me={d.me} />}
    </section>
  );
}

/** FTO-4.1: the panel's tie, recorded by a founder once the panel has voted off the site. */
function PanelRecord({ id, result, busy, err, act, judges, me }) {
  const [picked, setPicked] = useState([]);
  const places = result.size - (result[result.list] || []).length;
  const word = id === 'two' ? 'shortlist' : 'longlist';
  if (result.panelChoice) {
    const by = judges.find((j) => j.uid === result.panelChoice.by);
    const who = result.panelChoice.by === me ? 'you' : by ? by.name : `the founder on the account ending ${String(result.panelChoice.by).slice(-6)}`;
    return <p style={{ marginTop: 14, fontSize: 18, fontWeight: 600, lineHeight: 1.45, color: '#2D2140' }} data-panel-choice>The panel’s choice: {andList(result.panelChoice.nos)}, recorded by {who} on {whenShort(result.panelChoice.at)}.</p>;
  }
  if (!result.pending.length) return null;
  const toggle = (no) => setPicked((xs) => (xs.includes(no) ? xs.filter((x) => x !== no) : [...xs, no]));
  return (
    <div style={{ marginTop: 14, background: '#FFF6DB', border: '1px solid #C9A84C', borderRadius: 14, padding: '16px 18px' }} data-panel-record>
      <p style={{ margin: 0, fontSize: 18, fontWeight: 600, lineHeight: 1.45, color: '#2D2140' }}>{andList(result.pending)} tie for the last {places === 1 ? 'place' : `${count(places)} places`} on the {word}, so the panel votes. Once it has, record its choice here.</p>
      <div style={{ marginTop: 10, display: 'flex', flexWrap: 'wrap', gap: '6px 18px' }}>
        {result.pending.map((no) => (
          <label key={no} style={{ display: 'inline-flex', alignItems: 'center', gap: 8, minHeight: 44, fontFamily: CZ, fontSize: 15, fontWeight: 700, color: '#4A1A85' }}>
            <input type="checkbox" checked={picked.includes(no)} onChange={() => toggle(no)} style={{ width: 20, height: 20 }} data-panel-pick={no} />{no}
          </label>
        ))}
      </div>
      <Button kind="fa-p" disabled={!!busy || picked.length !== places} busy={busy === 'panel'} busyWord="Recording…" onClick={(e) => act('panel', { action: 'recordPanel', round: id, nos: picked }, `Record the panel’s choice: ${andList([...picked].sort())}? The result then settles.`, e.currentTarget)}>Record the panel’s choice</Button>
      <Failure err={err} of="panel" className="fa-err-panel" />
      <p style={S.quiet}>Choose {places === 1 ? 'the one entry' : `the ${count(places)} entries`} the panel chose. It is saved as the panel’s choice, with who recorded it and when.</p>
    </div>
  );
}

function Result({ id = 'one', result, names, busy, err, act, judges = [], me }) {
  if (id === 'two') return <ResultTwo result={result} names={names} busy={busy} err={err} act={act} judges={judges} me={me} />;
  return <ResultOne result={result} names={names} busy={busy} err={err} act={act} judges={judges} me={me} />;
}

function ByJudge({ result, names, rows }) {
  const judges = Object.keys(result.names || names);
  return (
    <>
      <h4 style={{ ...S.h2, marginTop: 28 }}>EVERY JUDGE’S OWN SCORES</h4>
      <p style={S.quiet}>For the founders only. The judges never see these.</p>
      <table role="table" className="fa-table fa-t-own" data-by-judge>
        <tbody role="rowgroup">
          {judges.map((uid) => {
            const mine = rows.filter((x) => x.scores[uid] !== undefined);
            return (
              <tr role="row" key={uid} data-by-judge-row={uid}>
                <th role="rowheader" scope="row" style={{ fontWeight: 700, width: '30%' }}>{(result.names || names)[uid] || '—'}</th>
                <td role="cell" style={{ fontSize: 17 }}>{mine.length ? mine.map((x, i) => <Fragment key={x.no}>{i > 0 && ' '}<span className="fa-one">{`${x.no} ${x.scores[uid]}${x.kinds?.[uid] === 'third' || x.kinds?.[uid] === 'tie' ? ' (third)' : ''}${i < mine.length - 1 ? ' ·' : ''}`}</span></Fragment>) : '—'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </>
  );
}

function Rows({ rows, labels }) {
  return (
    <table role="table" className="fa-table fa-t-rows">
      <thead role="rowgroup"><tr role="row"><th role="columnheader" scope="col">PLACE</th><th role="columnheader" scope="col">ENTRY</th><th role="columnheader" scope="col">TITLE</th><th role="columnheader" scope="col">SCORES</th><th role="columnheader" scope="col">AVERAGE</th><th role="columnheader" scope="col">RESULT</th></tr></thead>
      <tbody role="rowgroup">
        {rows.map((x) => {
          const tie = x.result === 'panel' || x.result === 'tie_reading';
          return (
            <tr role="row" key={x.no} style={tie ? S.tie : undefined} data-result-row={x.no} data-result-kind={x.result}>
              <td role="cell" style={{ fontFamily: CZ, fontSize: 16, fontWeight: 700 }}>{x.place}</td>
              <td role="cell" style={{ fontFamily: CZ, fontSize: 14, fontWeight: 700, color: '#4A1A85' }}>{x.no}</td>
              <th role="rowheader" scope="row" style={{ fontWeight: 700, fontStyle: 'italic' }}>{x.title}</th>
              <td role="cell">{Object.values(x.scores).join(', ') || '—'}</td>
              <td role="cell" style={{ fontWeight: 700 }} data-mark>{Number.isFinite(x.sum) && Number.isFinite(x.count) ? markText(x) : x.mark}</td>
              <td role="cell" style={{ fontSize: 18, fontWeight: 700, color: tie ? '#5C4A12' : x.result === 'out' ? '#5E5470' : '#2A0B4F', fontStyle: x.result === 'out' ? 'italic' : undefined }}>{labels[x.result]}{x.byPanel ? ' (the panel)' : ''}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** Rows i to j (0-based), and any entry in a tie across the cut, wherever it falls. */
function around(rows, from, to) {
  return rows.filter((x, i) => (i >= from && i <= to) || x.result === 'panel' || x.byPanel);
}
const COUNT = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const count = (n) => COUNT[n] || String(n);

function ResultTwo({ result, names, busy, err, act, judges, me }) {
  const [all, setAll] = useState(false);
  const rows = result.rows;
  const shown = all ? rows : around(rows, 7, 11);
  const before = result.shortlist.length - (result.panelChoice ? result.panelChoice.nos.length : 0);
  return (
    <div data-result style={{ marginTop: 12 }}>
      <p style={{ ...S.quiet, fontSize: 17 }}>Closed{result.withScoresIn ? ', with the scores that were in' : ''}. The shortlist ends at ten; {before} made it{result.panel.length ? `, and ${result.panel.length} tie for the last ${10 - before === 1 ? 'place' : 'places'}: the panel votes` : ''}.</p>
      <h4 style={{ ...S.h2, marginTop: 18 }} data-around-cut>{all ? 'EVERY ENTRY' : 'AROUND THE CUT · PLACES 8 TO 12'}</h4>
      <Rows rows={shown} labels={RESULT_TWO} />
      <div style={{ marginTop: 12 }}><Button kind="fa-pg" onClick={() => setAll((x) => !x)}>{all ? 'Show places 8 to 12' : `Show all ${rows.length}`}</Button></div>
      <PanelRecord id="two" result={result} busy={busy} err={err} act={act} judges={judges} me={me} />
      <ByJudge result={result} names={names} rows={rows} />
    </div>
  );
}

function ResultOne({ result, names, busy, err, act, judges, me }) {
  const [copied, setCopied] = useState(false);
  const rows = result.rows;
  const longlistTitles = rows.filter((x) => x.result === 'longlist').map((x) => x.title).join('\n');
  const before = result.longlist.length - (result.panelChoice ? result.panelChoice.nos.length : 0);
  const places = 25 - before;
  return (
    <div data-result style={{ marginTop: 12 }}>
      <p style={{ ...S.quiet, fontSize: 17 }}>Closed. The longlist ends at 25; {before} made it{result.panel.length ? `, and ${result.panel.length} tie for the last ${places === 1 ? 'place' : 'places'}: the panel votes` : ''}.</p>
      <Rows rows={rows} labels={RESULT} />
      {result.pending.length > 0 && <p style={{ marginTop: 14, fontSize: 18, fontWeight: 600, lineHeight: 1.45, color: '#2D2140' }} data-panel-tie>{andList(result.panel)} still tie for the last {places === 1 ? 'place' : 'places'} after their third readings, so the panel votes (rule 8.3).</p>}
      <PanelRecord id="one" result={result} busy={busy} err={err} act={act} judges={judges} me={me} />
      <ByJudge result={result} names={names} rows={rows} />
      <div style={{ marginTop: 18 }}>
        <Button kind="fa-pg" disabled={!result.final} onClick={async () => { await navigator.clipboard?.writeText(longlistTitles); setCopied(true); }}>Copy the longlist, titles only</Button>
        <p style={S.quiet}>{!result.final ? 'Ready once the panel has settled the tie.' : copied ? 'Copied.' : 'The 25 titles, one to a line, for the announcement.'}</p>
      </div>
    </div>
  );
}
