'use client';

// FTO-3.1 — the names check, for the names keeper only (part 5 of the judging-room mock Ikenna approved
// on 10 December 2026, wording and all). Before anything reaches a judge she checks each reading copy for
// its writer's name: every hit the job found gets "Take it out" or "Not the writer’s name", each with
// "Undo"; "Read the whole copy" lets her take out a whole paragraph that would give the writer away
// (ruling 3); "Clear for the judges" works once every hit is settled, and a cleared copy can be reopened.
// FTO-3.6: the hits are grouped under the word they matched ("Nwosu · 12"), names first, then
// "Emails, links and handles"; each hit keeps its own actions, and nothing is decided for a group.
// The server decides who may see this (functions/api/fifty-to-one/names-check.js): founders get 403.
// The copy and its hits are files the scheduled job prepared, streamed through as they are.

import { useEffect, useState, useCallback } from 'react';
import { COPY_FAIL_WORDS } from '../../lib/fiftyToOneJudging';
import { groupHits, groupHead } from '../../lib/fiftyToOneNames';
import { Button, Failure, useAct } from './buttons';

const FF = 'Cormorant Garamond, Georgia, serif';
const CZ = 'Cinzel, Georgia, serif';
const S = {
  panel: { marginTop: '1.5rem', background: '#F5F0E8', color: '#1F1430', borderRadius: 16, padding: 'clamp(20px, 4vw, 48px)', fontFamily: FF },
  kicker: { margin: 0, fontFamily: CZ, fontSize: 14, fontWeight: 700, letterSpacing: 3, color: '#4A1A85' },
  h1: { margin: '10px 0 0', fontSize: 'clamp(30px, 4vw, 40px)', fontWeight: 700, lineHeight: 1.1, color: '#2A0B4F' },
  lede: { margin: '12px 0 0', fontSize: 19.5, fontWeight: 600, lineHeight: 1.45, color: '#2D2140' },
  bar: { marginTop: 8, height: 10, borderRadius: 999, background: '#E4D8EF', overflow: 'hidden' },
  card: { marginTop: 24, background: '#FFFFFF', border: '1px solid #E4D8EF', borderRadius: 16, padding: 24 },
  row: { marginTop: 16, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '10px 16px', background: '#FFFFFF', border: '1px solid #E4D8EF', borderRadius: 14, padding: '16px 20px' },
  no: { margin: 0, fontFamily: CZ, fontSize: 13, fontWeight: 700, letterSpacing: 1.5, color: '#4A1A85' },
  title: { margin: '4px 0 0', fontSize: 24, fontWeight: 700, fontStyle: 'italic', lineHeight: 1.2 },
  writer: { margin: '4px 0 0', fontSize: 17, fontWeight: 600, lineHeight: 1.4, color: '#5E5470' },
  badge: { display: 'inline-flex', alignItems: 'center', minHeight: 30, padding: '0 12px', borderRadius: 999, background: '#FFF6DB', border: '1px solid #C9A84C', fontSize: 15, fontWeight: 700, color: '#5C4A12' },
  hit: { marginTop: 12, border: '1px solid #E4D8EF', borderRadius: 12, padding: 16 },
  hitOpen: { border: '1.5px solid #C9A84C' },
  group: { margin: '28px 0 0', fontFamily: CZ, fontSize: 15, fontWeight: 700, letterSpacing: 1.5, color: '#2A0B4F', borderBottom: '1px solid #E4D8EF', paddingBottom: 6 },
  where: { margin: 0, fontFamily: CZ, fontSize: 12, fontWeight: 700, letterSpacing: 1.5, color: '#4A1A85' },
  text: { margin: '8px 0 0', fontSize: 19, fontWeight: 500, lineHeight: 1.45 },
  mark: { background: '#F5E7B8', color: '#1F1430', padding: '0 3px', borderRadius: 3 },
  btns: { marginTop: 12, display: 'flex', flexWrap: 'wrap', gap: 10 },
  done: { margin: '10px 0 0', display: 'flex', alignItems: 'center', gap: 10, fontSize: 17, fontWeight: 700, color: '#2A0B4F' },
  quiet: { margin: 0, fontSize: 16, fontWeight: 600, fontStyle: 'italic', lineHeight: 1.4, color: '#5E5470' },
  err: { margin: '8px 0 0', color: '#9B1C1C', fontSize: 16, fontWeight: 600 },
  para: { margin: '10px 0 0', fontSize: 18, lineHeight: 1.5 },
};

async function call(user, body) {
  const res = await fetch('/api/fifty-to-one/names-check', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await user.getIdToken()}` },
    body: JSON.stringify(body),
  });
  const j = await res.json().catch(() => null);
  if (!res.ok) throw new Error(j?.error || `Something went wrong (${res.status}).`);
  return j;
}

const Tick = () => <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#2A0B4F" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>;
const WHERE = (h) => (h.where === 'title' ? 'TITLE PAGE' : h.where === 'synopsis' ? 'SYNOPSIS' : `PAGE ${h.page}, IN THE TEXT`);
const left = (n) => (n === 1 ? 'One left to check.' : `${n} left to check.`);
const runText = (p) => (p.runs || []).map((r) => r.t).join('');

function Entry({ user, row, onChanged }) {
  const [hits, setHits] = useState(null);
  const [state, setState] = useState(null);   // { decisions, passages, cleared, hits, settled }
  const [copy, setCopy] = useState(null);
  const [loadErr, setLoadErr] = useState('');
  const { busy, err, run } = useAct();
  useEffect(() => {
    if (row.state !== 'to_check' && row.state !== 'cleared') return undefined;
    let off = false;
    Promise.all([call(user, { action: 'hits', entryNo: row.entryNo }), call(user, { action: 'state', entryNo: row.entryNo })])
      .then(([h, s]) => { if (!off) { setHits(h.hits || []); setState(s); } })
      .catch((x) => { if (!off) setLoadErr(x.message); });
    return () => { off = true; };
  }, [user, row.entryNo, row.state]);
  const act = (key, body) => run(key, async () => { setState(await call(user, { entryNo: row.entryNo, ...body })); onChanged?.(); });
  const readAll = () => run('read', async () => setCopy(await call(user, { action: 'copy', entryNo: row.entryNo })));

  const decisions = state?.decisions || {};
  const passages = state?.passages || {};
  const cleared = state ? !!state.cleared : row.state === 'cleared';
  const total = hits ? hits.length : row.hits;
  const settled = hits ? hits.filter((h) => decisions[h.key] === 'out' || decisions[h.key] === 'keep').length : row.settled;
  const writer = `Writer: ${row.names.fullName || '—'} · ${row.names.penName ? `pen name ${row.names.penName}` : 'no pen name'}`;

  if (row.state === 'none' || row.state === 'failed') {
    return (
      <div style={S.row} data-names-entry={row.entryNo} data-copy-state={row.state}>
        <p style={{ ...S.no, flex: '0 0 96px' }}>{row.entryNo}</p>
        <div style={{ flex: '1 1 240px', minWidth: 0 }}>
          <p style={{ ...S.title, fontSize: 21, margin: 0 }}>{row.title}</p>
          <p style={{ ...S.quiet, marginTop: 2 }}>{row.state === 'none' ? 'The reading copy isn’t made yet. It is made within 15 minutes of the entry arriving.' : `The reading copy couldn’t be made: ${COPY_FAIL_WORDS[row.code] || row.code}. The team decides what to do.`}</p>
        </div>
      </div>
    );
  }
  if (!total && !copy) {
    return (
      <div style={S.row} data-names-entry={row.entryNo} data-copy-state={cleared ? 'cleared' : 'to_check'}>
        <p style={{ ...S.no, flex: '0 0 96px' }}>{row.entryNo}</p>
        <div style={{ flex: '1 1 240px', minWidth: 0 }}>
          <p style={{ ...S.title, fontSize: 21, margin: 0 }}>{row.title}</p>
          <p style={{ ...S.quiet, marginTop: 2 }}>{cleared ? 'Cleared for the judges' : 'No name found in the copy'}</p>
        </div>
        {cleared
          ? <Button kind="fa-pg" disabled={!!busy} busy={busy === 'reopen'} busyWord="Reopening…" onClick={() => act('reopen', { action: 'reopen' })}>Reopen</Button>
          : <Button kind="fa-p" disabled={!!busy} busy={busy === 'clear'} busyWord="Clearing…" onClick={() => act('clear', { action: 'clear' })}>Clear for the judges</Button>}
        <Button kind="fa-text" disabled={!!busy} busy={busy === 'read'} busyWord="Opening…" onClick={readAll}>Read the whole copy</Button>
        <Failure err={err} of={['clear', 'reopen', 'read']} className="fa-err-panel" />
        {loadErr && <p role="alert" style={S.err}>{loadErr}</p>}
      </div>
    );
  }
  return (
    <div style={S.card} data-names-entry={row.entryNo} data-copy-state={cleared ? 'cleared' : 'to_check'}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', justifyContent: 'space-between', gap: '10px 16px' }}>
        <div style={{ minWidth: 0 }}>
          <p style={S.no}>{row.entryNo}</p>
          <p style={S.title}>{row.title}</p>
          <p style={S.writer}>{writer}</p>
        </div>
        {!cleared && total - settled > 0 && <span style={S.badge}>{total - settled} to check</span>}
      </div>
      {groupHits(hits || [], row.names).map((g) => (
        <section key={g.key} data-names-group={g.key} data-group-count={g.count} aria-label={groupHead(g)}>
          <h3 style={S.group}>{groupHead(g)}</h3>
          {g.hits.map((h) => {
            const d = decisions[h.key];
            return (
              <div key={h.key} style={{ ...S.hit, ...(d ? {} : S.hitOpen) }} data-hit={h.key} data-decision={d || 'open'} {...(h.kind ? { 'data-kind': h.kind } : {})}>
                <p style={S.where}>{WHERE(h)}</p>
                <p style={S.text}>
                  …{h.before ? `${h.before} ` : ''}
                  {d === 'out' ? <s style={{ color: '#5E5470' }}>{h.match}</s> : <mark style={S.mark}>{h.match}</mark>}
                  {h.after ? ` ${h.after}` : ''}…
                </p>
                {d ? (
                  <p style={S.done}><Tick />{d === 'out' ? 'Taken out' : 'Not the writer’s name'}
                    {!cleared && <Button kind="fa-text" disabled={!!busy} busy={busy === `hit:${h.key}:undo`} busyWord="Undoing…" onClick={() => act(`hit:${h.key}:undo`, { action: 'decide', key: h.key, decision: null })}>Undo</Button>}</p>
                ) : (
                  <div style={S.btns}>
                    <Button kind="fa-p" disabled={!!busy || cleared} busy={busy === `hit:${h.key}:out`} busyWord="Taking out…" onClick={() => act(`hit:${h.key}:out`, { action: 'decide', key: h.key, decision: 'out' })}>Take it out</Button>
                    <Button kind="fa-pg" disabled={!!busy || cleared} busy={busy === `hit:${h.key}:keep`} busyWord="Saving…" onClick={() => act(`hit:${h.key}:keep`, { action: 'decide', key: h.key, decision: 'keep' })}>Not the writer’s name</Button>
                  </div>
                )}
                <Failure err={err} of={`hit:${h.key}:`} className="fa-err-panel" />
              </div>
            );
          })}
        </section>
      ))}
      {copy && (
        <div style={{ ...S.hit, maxHeight: 520, overflow: 'auto' }} data-whole-copy>
          <p style={S.where}>THE WHOLE COPY · {copy.words?.toLocaleString('en-GB')} WORDS</p>
          {copy.paragraphs.map((p, i) => (p.k === 'break'
            ? <p key={i} style={{ ...S.para, textAlign: 'center' }} aria-label="Scene break">* * *</p>
            : (
              <div key={i} data-para={i}>
                <p style={{ ...S.para, ...(p.k === 'h' ? { fontWeight: 700 } : {}), ...(p.c ? { textAlign: 'center' } : {}), ...(passages[i] ? { textDecoration: 'line-through', color: '#5E5470' } : {}) }}>{runText(p)}</p>
                {!cleared && (
                  <Button kind="fa-text" disabled={!!busy} busy={busy === `para:${i}`} busyWord={passages[i] ? 'Putting back…' : 'Taking out…'} onClick={() => act(`para:${i}`, { action: 'passage', para: i, on: !passages[i] })}>
                    {passages[i] ? 'Put this paragraph back' : 'Take this paragraph out'}
                  </Button>
                )}
                <Failure err={err} of={`para:${i}`} className="fa-err-panel" />
              </div>
            )))}
        </div>
      )}
      <div style={{ marginTop: 20, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px 14px' }}>
        {cleared ? (
          <>
            <p style={S.done}><Tick />Cleared for the judges</p>
            <Button kind="fa-pg" disabled={!!busy} busy={busy === 'reopen'} busyWord="Reopening…" onClick={() => act('reopen', { action: 'reopen' })}>Reopen</Button>
          </>
        ) : (
          <>
            <Button kind="fa-p" disabled={!!busy || settled < total} busy={busy === 'clear'} busyWord="Clearing…" onClick={() => act('clear', { action: 'clear' })}>Clear for the judges</Button>
            {settled < total && <p style={S.quiet}>{left(total - settled)}</p>}
          </>
        )}
        {!copy && <Button kind="fa-text" disabled={!!busy} busy={busy === 'read'} busyWord="Opening…" onClick={readAll}>Read the whole copy</Button>}
      </div>
      <Failure err={err} of={['clear', 'reopen', 'read']} className="fa-err-panel" />
      {loadErr && <p role="alert" style={S.err}>{loadErr}</p>}
    </div>
  );
}

export default function NamesCheck({ user }) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [round, setRound] = useState(0);
  const load = useCallback(() => setRound((n) => n + 1), []);
  useEffect(() => {
    let off = false;
    call(user, { action: 'overview' }).then((d) => { if (!off) setData(d); }).catch((x) => { if (!off) setErr(x.message); });
    return () => { off = true; };
  }, [user, round]);
  if (err) return <section style={S.panel} data-names-check><p style={S.err} role="alert">{err}</p></section>;
  if (!data) return null;
  const pct = data.total ? Math.round((data.cleared / data.total) * 100) : 0;
  return (
    <section style={S.panel} data-names-check>
      <p style={S.kicker}>FIFTY TO ONE · NAMES CHECK</p>
      <h2 style={S.h1}>Clear the reading copies</h2>
      <p style={S.lede}>Before anything reaches a judge, check each copy for its writer’s name. Only you see names here, and the judges get a copy only once you’ve cleared it.</p>
      <div style={{ marginTop: 20, maxWidth: 420 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 18, fontWeight: 700, lineHeight: 1.3 }} data-names-progress>
          <span>{data.cleared} of {data.total} cleared</span>
          <span style={{ fontWeight: 600, fontStyle: 'italic', color: '#5E5470' }}>{data.total - data.cleared} to go</span>
        </div>
        <div aria-hidden="true" style={S.bar}><div style={{ width: `${pct}%`, height: '100%', borderRadius: 999, background: '#C9A84C' }} /></div>
      </div>
      {data.rows.map((r) => <Entry key={`${r.entryNo}-${r.state}`} user={user} row={r} onChanged={load} />)}
    </section>
  );
}
