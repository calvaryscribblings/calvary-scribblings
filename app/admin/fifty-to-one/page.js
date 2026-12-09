'use client';

// FTO-2.2 — /admin/fifty-to-one: the competition's switch, for founders. The entry list, eligibility
// and downloads come in FTO-2.4 (docs/FIFTY-TO-ONE.md). Everything here goes through
// POST /api/fifty-to-one/admin, which checks isFounder on the server; this page's own check only
// decides what to draw. The database nodes are closed to every client, founders included.

import { useState } from 'react';
import { useAuth } from '../../lib/AuthContext';
import { useReliableLoad } from '../../lib/useReliable';
import AdminLoad from '../../components/AdminLoad';
import { isFounder } from '../../lib/founders';
import { HERO_BUTTON } from '../../lib/fiftyToOne';

const FF = 'Cormorant Garamond, Georgia, serif';
const S = {
  page: { minHeight: '100vh', background: '#0c0c10', color: '#f0ece4', padding: '2.5rem 1rem 6rem', fontFamily: FF },
  wrap: { maxWidth: 760, margin: '0 auto' },
  h1: { fontSize: '2rem', fontWeight: 400, margin: '0 0 6px' },
  sub: { color: 'rgba(240,236,228,0.6)', fontSize: '1rem', margin: '0 0 1.5rem', lineHeight: 1.6 },
  card: { border: '1px solid rgba(240,236,228,0.12)', borderRadius: 10, padding: '1.1rem 1.25rem', marginBottom: '1rem', background: '#141419' },
  kind: { fontSize: '0.66rem', letterSpacing: '0.14em', textTransform: 'uppercase', color: '#c9a84c', fontWeight: 700 },
  big: { fontSize: '2.4rem', margin: '4px 0 0' },
  row: { display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  ghost: { background: 'none', border: '1px solid rgba(240,236,228,0.25)', color: 'rgba(240,236,228,0.85)', padding: '9px 14px', minHeight: 44, borderRadius: 8, fontFamily: FF, fontSize: '0.95rem', cursor: 'pointer' },
  on: { background: '#6b2fad', borderColor: '#6b2fad', color: '#fff' },
  quiet: { fontSize: '0.9rem', color: 'rgba(240,236,228,0.55)', lineHeight: 1.5, margin: '8px 0 0' },
  err: { color: '#f2a7a7', margin: '0.6rem 0 0' },
};

const MODE_WORDS = {
  auto: ['Follow the clock', 'Open from 00:00 on Tuesday 5 January to 23:59 on Monday 11 January.'],
  open: ['Open', 'Open now, whatever the clock says. The cap of 50 still holds.'],
  closed: ['Closed', 'Closed now, whatever the clock says.'],
};

async function call(user, body) {
  const res = await fetch('/api/fifty-to-one/admin', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await user.getIdToken()}` },
    body: JSON.stringify(body),
  });
  const j = await res.json().catch(() => null);
  if (!res.ok) throw new Error(j?.error || `Something went wrong (${res.status}).`);
  return j;
}

export default function FiftyToOneAdmin() {
  const { user, loading } = useAuth() || {};
  const founder = isFounder(user?.uid);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const load = useReliableLoad(async () => (user && founder ? call(user, { action: 'read' }) : null), [user, founder]);

  const act = async (body) => {
    setBusy(true); setErr('');
    try { await call(user, body); } catch (e) { setErr(e.message); }
    load.retry();
    setBusy(false);
  };

  if (loading) return <main style={S.page} />;
  if (!founder) return <main style={S.page}><div style={S.wrap}><h1 style={S.h1}>Fifty to One</h1><p style={S.sub}>This page is for the founders.</p></div></main>;

  return (
    <main style={S.page}>
      <div style={S.wrap}>
        <h1 style={S.h1}>Fifty to One</h1>
        <p style={S.sub}>The entry switch. The entries themselves, eligibility and downloads arrive with the entry form.</p>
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
                      <button key={mode} type="button" disabled={busy} aria-pressed={d.mode === mode}
                        style={{ ...S.ghost, ...(d.mode === mode ? S.on : {}) }}
                        onClick={() => act({ action: 'set', mode })}>{label}</button>
                    ))}
                  </div>
                  <p style={S.quiet}>{MODE_WORDS[d.mode][1]}</p>
                </section>
                {!d.rulesPublished && (
                  <section style={S.card} data-rules="unpublished">
                    <div style={S.kind}>Entries can’t open yet</div>
                    <p style={S.quiet}>The full rules aren’t published, so the page never shows “Enter your novel”, whatever the switch says, and no real entry can be made. They open once the rules are published and their date is set as the rules version. Your test mode works now.</p>
                  </section>
                )}
                <section style={S.card} data-test-mode={d.testMode ? 'on' : 'off'}>
                  <div style={S.kind}>Test mode, for your account</div>
                  <p style={S.quiet}>{d.testMode
                    ? 'On. The form shows for you on the live page, whatever the clock says. Your entries are numbered T-001 upward, kept apart from the real ones, and never count towards the 50.'
                    : 'Off. Turn it on to try the form on the live page with your own files.'}</p>
                  <div style={S.row}>
                    <button type="button" disabled={busy} aria-pressed={d.testMode} style={{ ...S.ghost, ...(d.testMode ? S.on : {}) }} onClick={() => act({ action: 'testMode', on: !d.testMode })}>{d.testMode ? 'Turn test mode off' : 'Turn test mode on'}</button>
                    {d.testMode && <button type="button" disabled={busy} style={S.ghost} onClick={() => act({ action: 'clearMyTest' })}>Let me enter again</button>}
                  </div>
                  {d.testMode && <p style={S.quiet}>“Let me enter again” forgets your last test entry for the one-entry rule, so you can send another file. The test entries themselves stay until they are cleared before 5 January.</p>}
                </section>
                {d.latched && (
                  <section style={S.card}>
                    <div style={S.kind}>Held closed</div>
                    <p style={S.quiet}>The 50th entry arrived, so entries are closed until you reopen them, even if a place frees up.</p>
                    <div style={S.row}>
                      <button type="button" disabled={busy || d.standing >= d.cap} style={S.ghost} onClick={() => act({ action: 'reopen' })}>Reopen entries</button>
                    </div>
                    {d.standing >= d.cap && <p style={S.quiet}>Fifty entries still stand. Mark one ineligible first.</p>}
                  </section>
                )}
                {err && <p role="alert" style={S.err}>{err}</p>}
              </>
            );
          }}
        </AdminLoad>
      </div>
    </main>
  );
}
