'use client';

// FTO-3.2 — the judging room's two views (the judging-room mock of 10 Dec 2026, wording and all):
//   · THE PILE (part 1): the round, its deadline, how many are scored, the sealed notice, any third
//     read first, then what's still to score and what's scored. By entry number and title only.
//   · READING AND SCORING (part 2), at ?read=F2O-017: the judges' copy, the judge's name and the entry
//     number faint across every page, the synopsis, the first 5,000 words ending "The first 5,000 words
//     end here.", the score 1–10, the private note saved as it's typed, "Submit your score" (locked
//     after), and "I recognise this entry".
// Ruling of 10 Dec 2026: the reading view blocks copying, printing (a blank page) and right-clicking.
// ?test=1 is the test round. The server decides everything; this page only draws it.
// FTO-4.1: round two draws the same, with its own words from the server (the name, the 15,000-word cut,
// Thursday 18 February) and its own step-aside line: no replacement, the mark comes from the other judges.

// The step-aside's words, by round (round two's approved by Ikenna, 10 Dec 2026)
export const STEP_ASIDE = Object.freeze({
  one: Object.freeze({ hint: 'If you know who wrote it, or you’ve read it before, step aside and it goes to another judge.', confirm: 'Step aside on this entry? It goes to another judge, and leaves your pile.' }),
  two: Object.freeze({ hint: 'If you know who wrote it, or you’ve read it before, step aside, and its mark comes from the other judges alone.', confirm: 'Step aside on this entry? It leaves your pile, and its mark comes from the other judges alone.' }),
});

import { useEffect, useRef, useState, useCallback, useSyncExternalStore } from 'react';
import { useAuth } from '../../lib/AuthContext';
import GrowTextarea from '../../components/GrowTextarea';
import { useQuestion } from '../../components/useQuestion';
import { pressStates, PRESS_KEYFRAMES } from '../../lib/pressStates';

const FF = "'Cormorant Garamond', Georgia, serif";
const CZ = "'Cinzel', Georgia, serif";

async function call(user, body) {
  const res = await fetch('/api/fifty-to-one/judging', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await user.getIdToken()}` },
    body: JSON.stringify(body),
  });
  const j = await res.json().catch(() => null);
  if (!res.ok) { const e = new Error(j?.error || `Something went wrong (${res.status}).`); e.code = j?.code; e.status = res.status; throw e; }
  return j;
}

const PLUM = '#4A1A85';
const CSS = `
${PRESS_KEYFRAMES}
.ftj{min-height:100vh;background:#F5F0E8;font-family:${FF};color:#1F1430}
.ftj *,.ftj *::before,.ftj *::after{box-sizing:border-box}
.ftj a{color:#4A1A85}.ftj a:hover{color:#2A0B4F}
.ftj-band{background:#2A0B4F;padding:clamp(32px,5vw,56px) 24px clamp(32px,4vw,44px)}
.ftj-band-in{max-width:960px;margin:0 auto}
.ftj-kicker{margin:0;font-family:${CZ};font-size:14px;font-weight:700;letter-spacing:3px;color:#CDBBE3}
.ftj-h1{margin:10px 0 0;font-size:clamp(38px,4vw,52px);font-weight:700;line-height:1.08;color:#FFFFFF}
.ftj-lede{margin:12px 0 0;max-width:680px;font-size:clamp(19px,1.6vw,21px);font-weight:600;line-height:1.45;color:#E4D8EF}
.ftj-prog{margin-top:22px;max-width:480px}
.ftj-prog-row{display:flex;justify-content:space-between;gap:12px;font-size:18px;font-weight:700;line-height:1.3;color:#FFFFFF}
.ftj-prog-row span+span{font-weight:600;font-style:italic;color:#CDBBE3}
.ftj-bar{margin-top:8px;height:10px;border-radius:999px;background:rgba(255,255,255,.16);overflow:hidden}
.ftj-bar div{height:100%;border-radius:999px;background:#C9A84C}
.ftj-who{margin:14px 0 0;font-size:16.5px;font-weight:600;font-style:italic;line-height:1.4;color:#CDBBE3}
.ftj-main{max-width:960px;margin:0 auto;padding:36px 24px 80px;display:flex;flex-direction:column;gap:32px}
.ftj-seal{display:flex;gap:14px;align-items:flex-start;background:#FFFFFF;border:1px solid #E4D8EF;border-radius:16px;padding:18px 20px}
.ftj-seal p{margin:0;font-size:19px;font-weight:600;line-height:1.45;color:#2D2140}
.ftj-h2{margin:0;font-family:${CZ};font-size:15px;font-weight:700;letter-spacing:2px;color:#2A0B4F}
.ftj-list{margin-top:12px;display:flex;flex-direction:column;gap:10px}
.ftj-card{display:flex;flex-wrap:wrap;align-items:center;gap:10px 16px;background:#FFFFFF;border:1px solid #E4D8EF;border-radius:14px;padding:16px 20px}
.ftj-card.third{border:1.5px solid #C9A84C}
.ftj-no{margin:0;flex:0 0 96px;font-family:${CZ};font-size:14px;font-weight:700;letter-spacing:1.5px;color:#4A1A85}
.ftj-mid{flex:1 1 240px;min-width:0}
.ftj-title{margin:0;font-size:22px;font-weight:700;font-style:italic;line-height:1.25}
.ftj-sub{margin:2px 0 0;font-size:16.5px;font-weight:600;font-style:italic;line-height:1.4;color:#5E5470}
.ftj-badge{display:inline-flex;align-items:center;min-height:30px;padding:0 12px;border-radius:999px;background:#EFE8F6;font-size:15px;font-weight:700;color:#4A1A85}
.ftj-badge.prog{background:#FFF6DB;border:1px solid #C9A84C;color:#5C4A12}
.ftj-badge.done{background:#2A0B4F;color:#FFFFFF}
.ftj-go{display:inline-flex;align-items:center;min-height:44px;padding:0 22px;border-radius:999px;background:#5B23A0;font-size:18px;font-weight:700;color:#FFFFFF !important;text-decoration:none;border:0;font-family:${FF};cursor:pointer}
.ftj-again{display:inline-flex;align-items:center;min-height:44px;padding:0 20px;border-radius:999px;border:1.5px solid #4A1A85;font-size:18px;font-weight:700;color:#2A0B4F !important;text-decoration:none;background:#FFFFFF;font-family:${FF};cursor:pointer}
${pressStates('.ftj-go', { bg: '#5B23A0', wash: '#F5F0E8', ring: PLUM })}
${pressStates('.ftj-again', { bg: '#FFFFFF', wash: PLUM, ring: PLUM })}
.ftj-more{align-self:flex-start;min-height:44px;margin:0 -8px;padding:0 8px;border:0;border-radius:8px;font-size:18px;font-weight:700;background:none;color:#4A1A85;text-decoration:underline;cursor:pointer;font-family:${FF}}
${pressStates('.ftj-more', { wash: PLUM, ring: PLUM })}
.ftj-topbar{border-bottom:1px solid #E4D8EF;padding:12px 24px}
.ftj-topbar-in{max-width:1180px;margin:0 auto;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px 20px}
.ftj-back{display:inline-flex;align-items:center;gap:6px;min-height:44px;font-size:18px;font-weight:700;text-decoration:none;background:none;border:0;border-radius:8px;margin:0 -8px;padding:0 8px;color:#4A1A85;cursor:pointer;font-family:${FF}}
${pressStates('.ftj-back', { wash: PLUM, ring: PLUM })}
.ftj-due{margin:0;font-family:${CZ};font-size:13px;font-weight:700;letter-spacing:2px;color:#4A1A85}
.ftj-read{max-width:1180px;margin:0 auto;padding:32px 24px 80px;display:flex;flex-wrap:wrap;align-items:flex-start;gap:40px 48px}
.ftj-article{flex:999 1 560px;max-width:720px;min-width:0;position:relative;overflow:hidden;background:#FFFFFF;border:1px solid #E4D8EF;border-radius:8px;padding:clamp(24px,4vw,56px);user-select:none;-webkit-user-select:none;-webkit-touch-callout:none}
.ftj-wm{position:absolute;inset:0;overflow:hidden;pointer-events:none}
.ftj-wm p{position:absolute;left:-80px;margin:0;transform-origin:0 0;transform:rotate(-24deg);font-family:${CZ};font-size:15px;font-weight:700;letter-spacing:3px;line-height:64px;color:#2A0B4F;opacity:.06;white-space:nowrap}
.ftj-body{position:relative}
.ftj-eyebrow{margin:0;font-family:${CZ};font-size:13px;font-weight:700;letter-spacing:2px;color:#4A1A85}
.ftj-rtitle{margin:10px 0 0;font-size:clamp(32px,3.2vw,40px);font-weight:700;font-style:italic;line-height:1.15;color:#2A0B4F}
.ftj-rsub{margin:8px 0 0;font-size:17px;font-weight:600;font-style:italic;line-height:1.4;color:#5E5470}
.ftj-syn{margin-top:24px;background:#F3EEF8;border-radius:14px;padding:20px 24px}
.ftj-syn p{margin:8px 0 0;font-size:19px;font-weight:500;line-height:1.45;color:#2D2140}
.ftj-syn p:first-child{margin:0;font-family:${CZ};font-size:13px;font-weight:700;letter-spacing:2px;color:#4A1A85}
.ftj-orn{display:block;margin:32px auto 0}
.ftj-ch{margin:24px 0 0;text-align:center;font-family:${CZ};font-size:15px;font-weight:700;letter-spacing:4px;color:#2A0B4F}
.ftj-p{margin:0;text-indent:1.5em;font-size:21px;font-weight:500;line-height:1.6}
.ftj-p.first{margin-top:18px;text-indent:0}
.ftj-p.c{text-align:center;text-indent:0}
.ftj-break{margin:22px 0 4px;text-align:center;color:#C9A84C;letter-spacing:8px}
.ftj-end{margin:28px 0 0;padding-top:16px;border-top:1px solid #E4D8EF;text-align:center;font-size:17px;font-weight:600;font-style:italic;line-height:1.4;color:#5E5470}
.ftj-aside{flex:1 1 320px;max-width:380px;position:sticky;top:24px;background:#FFFFFF;border:1px solid #E4D8EF;border-radius:20px;padding:26px}
.ftj-aside h2{margin:10px 0 0;font-size:24px;font-weight:700;line-height:1.2;color:#2A0B4F}
.ftj-scores{margin-top:16px;display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:8px}
.ftj-scores button{height:52px;border:1.5px solid #CDBBE3;border-radius:12px;background:#FFFFFF;font-family:${CZ};font-size:18px;font-weight:700;color:#2A0B4F;cursor:pointer}
.ftj-scores button[aria-pressed="true"]{border-color:#5B23A0;background:#5B23A0;color:#FFFFFF}
${pressStates('.ftj-scores button', { bg: '#FFFFFF', wash: PLUM, ring: PLUM })}
${pressStates('.ftj-scores button[aria-pressed="true"]', { bg: '#5B23A0', wash: '#F5F0E8', ring: PLUM })}
.ftj-scores button[aria-pressed="true"]:disabled{opacity:1}
.ftj-ends{margin-top:10px;display:flex;justify-content:space-between;gap:12px;font-size:15.5px;font-weight:600;font-style:italic;line-height:1.4;color:#5E5470}
.ftj-rule{height:1px;margin:22px 0;background:#E4D8EF}
.ftj-note-l{display:block;font-size:19px;font-weight:700;line-height:1.3}
.ftj-hint{margin:4px 0 0;font-size:15.5px;font-weight:600;font-style:italic;line-height:1.4;color:#5E5470}
.ftj-note{display:block;margin-top:8px;width:100%;min-height:120px;padding:12px 14px;border:1.5px solid #CDBBE3;border-radius:12px;font-family:${FF};font-size:18px;font-weight:500;line-height:1.45;color:#1F1430;resize:vertical;user-select:text;-webkit-user-select:text}
.ftj-saved{margin:10px 0 0;display:flex;align-items:center;gap:6px;font-size:16px;font-weight:700;color:#4A1A85;min-height:22px}
.ftj-submit{margin-top:16px;width:100%;min-height:56px;border:0;border-radius:999px;background:#5B23A0;box-shadow:0 6px 16px rgba(42,11,79,.22);font-family:${FF};font-size:20px;font-weight:700;color:#FFFFFF;cursor:pointer}
${pressStates('.ftj-submit', { bg: '#5B23A0', wash: '#F5F0E8', ring: PLUM })}
.ftj-recog{min-height:44px;margin:0 -8px;padding:0 8px;border:0;border-radius:8px;background:transparent;font-family:${FF};font-size:18px;font-weight:700;color:#4A1A85;text-decoration:underline;cursor:pointer}
${pressStates('.ftj-recog', { wash: PLUM, ring: PLUM })}
.ftj-err{margin:10px 0 0;color:#9B1C1C;font-size:16px;font-weight:600}
.ftj-msg{max-width:960px;margin:0 auto;padding:48px 24px;font-size:21px;font-weight:600}
`;
// printing the reading view gives a blank page (ruling of 10 Dec 2026)
const PRINT_BLANK = '@media print{body{display:none !important}}';

const Lock = ({ size = 26 }) => <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="#5B23A0" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={{ flex: '0 0 auto', marginTop: 2 }}><rect x="4.5" y="10.5" width="15" height="10.5" rx="2.5" /><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" /></svg>;
const Tick = () => <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#4A1A85" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>;
const dayOf = (ms) => new Date(ms).toLocaleDateString('en-GB', { timeZone: 'Europe/London', weekday: 'long', day: 'numeric', month: 'long' });
const timeOf = (ms) => new Date(ms).toLocaleTimeString('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit' });
const words = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];

const subscribe = (on) => { window.addEventListener('popstate', on); return () => window.removeEventListener('popstate', on); };
const search = () => window.location.search;
function paramsOf(qs) {
  const q = new URLSearchParams(qs || '');
  return { read: q.get('read'), test: q.get('test') === '1' };
}
function go(read, test) {
  const q = new URLSearchParams();
  if (test) q.set('test', '1');
  if (read) q.set('read', read);
  window.history.pushState(null, '', `${window.location.pathname}${q.toString() ? `?${q}` : ''}`);
  window.dispatchEvent(new Event('popstate'));
}

export default function JudgingRoom() {
  const { user, loading } = useAuth() || {};
  const params = paramsOf(useSyncExternalStore(subscribe, search, () => ''));
  return (
    <div className="ftj" data-judging>
      <style>{CSS}</style>
      {loading ? null
        : !user ? <p className="ftj-msg">Sign in to open the judging room.</p>
          : params.read ? <Reading user={user} no={params.read} test={params.test} />
            : <Pile user={user} test={params.test} />}
    </div>
  );
}

function Card({ item, kind, test, dueThird, roundDue }) {
  const third = item.kind === 'third' || item.kind === 'tie';
  let sub, badge, button;
  if (item.state === 'scored') {
    sub = `Submitted on ${dayOf(item.submittedAt)}`;
    badge = <span className="ftj-badge done">Your score: {item.score}</span>;
    button = <button type="button" className="ftj-again" onClick={() => go(item.no, test)}>Look again</button>;
  } else {
    // FTO-3.5: each reading's own due date, the same as its email's (a tie reading 27 January; one handed
    // over after the deadline 26 January)
    const due = item.due || dueThird;
    if (third && kind === 'third') sub = item.kind === 'tie' ? `It tied for 25th place, so yours is a third reading (rule 8.3). Due ${due}.` : `Its two scores were five or more apart, so yours is the third. Due ${due}.`;
    else sub = `${item.score ? `Scored ${item.score}, not submitted yet` : item.state === 'in_progress' ? 'Opened, not scored yet' : 'Not opened yet'}${item.due && item.due !== roundDue ? `. Due ${item.due}.` : ''}`;
    badge = item.state === 'in_progress' ? <span className="ftj-badge prog">In progress</span> : <span className="ftj-badge">To read</span>;
    button = <button type="button" className="ftj-go" onClick={() => go(item.no, test)}>{item.state === 'in_progress' ? 'Carry on' : 'Read'}</button>;
  }
  return (
    <div className={`ftj-card${kind === 'third' ? ' third' : ''}`} data-pile-item={item.no} data-state={item.state}>
      <p className="ftj-no">{item.no}</p>
      <div className="ftj-mid"><p className="ftj-title">{item.title}</p><p className="ftj-sub">{sub}</p></div>
      {badge}{button}
    </div>
  );
}

function Section({ title, items, show, kind, test, dueThird, roundDue, testid }) {
  const [all, setAll] = useState(false);
  if (!items.length) return null;
  const shown = all ? items : items.slice(0, show);
  return (
    <section data-pile-section={testid}>
      <h2 className="ftj-h2">{title} · {items.length}</h2>
      <div className="ftj-list">
        {shown.map((i) => <Card key={i.no} item={i} kind={kind} test={test} dueThird={dueThird} roundDue={roundDue} />)}
        {items.length > shown.length && <button type="button" className="ftj-more" onClick={() => setAll(true)}>Show the other {items.length - shown.length}</button>}
      </div>
    </section>
  );
}

function Pile({ user, test }) {
  const [d, setD] = useState(null);
  const [err, setErr] = useState(null);
  useEffect(() => {
    let off = false;
    call(user, { action: 'pile', test }).then((x) => { if (!off) setD(x); }).catch((x) => { if (!off) setErr(x); });
    return () => { off = true; };
  }, [user, test]);
  if (err) return <p className="ftj-msg" data-judging-refused={err.code || err.status}>{err.code === 'not_a_judge' ? 'This page is for the judges.' : err.message}</p>;
  if (!d) return null;
  if (!d.round) return <p className="ftj-msg" data-round="none">Round one hasn’t opened yet. Your pile will be here when it does.</p>;
  const p = d.pile;
  const pct = p.total ? Math.round((p.done / p.total) * 100) : 0;
  return (
    <>
      <section className="ftj-band" data-pile>
        <div className="ftj-band-in">
          <p className="ftj-kicker">FIFTY TO ONE · JUDGING ROOM{test ? ' · TEST ROUND' : ''}</p>
          <h1 className="ftj-h1">{d.round.name}</h1>
          <p className="ftj-lede">Your {p.total} entries: the synopsis and the first {d.round.cut.toLocaleString('en-GB')} words of each. Scores are due by {d.round.dueLong}.</p>
          <div className="ftj-prog">
            <div className="ftj-prog-row" data-pile-progress><span>{p.done} of {p.total} scored</span><span>{p.total - p.done} to go</span></div>
            <div className="ftj-bar" aria-hidden="true"><div style={{ width: `${pct}%` }} /></div>
          </div>
          <p className="ftj-who">Signed in as {d.judge.name}</p>
        </div>
      </section>
      <main className="ftj-main">
        <div className="ftj-seal" data-sealed><Lock /><p>Your scores are sealed. Nobody sees them, and you see no one else’s, until the round closes. Every entry here reaches you without its writer’s name.</p></div>
        <Section title="THIRD READ" items={p.thirds} show={50} kind="third" test={test} dueThird={d.round.thirdDue} roundDue={d.round.due} testid="third" />
        <Section title="STILL TO SCORE" items={p.toScore} show={4} kind="score" test={test} roundDue={d.round.due} testid="to_score" />
        <Section title="SCORED" items={p.scored} show={2} kind="scored" test={test} testid="scored" />
      </main>
    </>
  );
}

// The judge's name down the whole page, however long it is (FTO-6): one turned line every 70px, which is 64px
// between lines at 24 degrees, from above the top to past the end. Counted from the article's measured size,
// and again whenever that changes. Ordinary text, not an SVG pattern: WebKit drew the pattern without its
// letter-spacing, and blurred.
const WM_STEP = 70, WM_RISE = Math.tan((24 * Math.PI) / 180);
function Watermark({ name, no }) {
  const box = useRef(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const seen = new ResizeObserver(([e]) => { const w = Math.ceil(e.contentRect.width), h = Math.ceil(e.contentRect.height); setSize((s) => (s.w === w && s.h === h ? s : { w, h })); });
    seen.observe(box.current);
    return () => seen.disconnect();
  }, []);
  // a line starts 80px off the left edge and rises to the right, so the last ones start below the end
  const lines = size.h ? Math.ceil((size.h + size.w * WM_RISE) / WM_STEP) + 1 : 0;
  const pair = [`${name.toUpperCase()} · ${no}`, `${no} · ${name.toUpperCase()}`];
  const times = Math.ceil(((size.w + 80) * 1.2) / (pair[0].length * 8)) + 1;   // 8px is less than any letter with its spacing
  return (
    <div ref={box} className="ftj-wm" aria-hidden="true" data-watermark>
      {Array.from({ length: lines }, (_, i) => <p key={i} style={{ top: i * WM_STEP }}>{Array(times).fill(pair[i % 2]).join(' · ')}</p>)}
    </div>
  );
}

// Does a paragraph start afresh, with no indent and a little air? After a heading or a break, and (ruling 79)
// where centred lines begin or end; one centred line after another follows on.
const starts = (prev, p) => prev?.k !== 'p' || !!prev.c !== !!p.c;

function Reading({ user, no, test }) {
  const [d, setD] = useState(null);
  const [err, setErr] = useState(null);
  const [score, setScore] = useState(null);
  const [note, setNote] = useState('');
  const [savedAt, setSavedAt] = useState(null);
  const [submittedAt, setSubmittedAt] = useState(null);
  const [busy, setBusy] = useState('');
  const [saving, setSaving] = useState(0);
  const [ask, question] = useQuestion({ yes: 'ftj-go', no: 'ftj-again' });
  const lock = useRef(false);   // one submit or step-aside at a time, two presses in one frame included
  const [actErr, setActErr] = useState('');
  const timer = useRef(null);
  useEffect(() => {
    let off = false;
    call(user, { action: 'read', entryNo: no, test }).then((x) => {
      if (off) return;
      setD(x); setScore(x.score); setNote(x.note || ''); setSavedAt(x.savedAt); setSubmittedAt(x.submittedAt);
    }).catch((x) => { if (!off) setErr(x); });
    return () => { off = true; };
  }, [user, no, test]);
  const save = useCallback(async (patch) => {
    setSaving((n) => n + 1);
    try { const r = await call(user, { action: 'save', entryNo: no, test, ...patch }); setSavedAt(r.savedAt); setActErr(''); }
    catch (x) { setActErr(x.message); }
    setSaving((n) => n - 1);
  }, [user, no, test]);
  const onNote = (v) => { setNote(v); clearTimeout(timer.current); timer.current = setTimeout(() => save({ note: v }), 700); };
  const pick = (n) => { if (submittedAt || (n === score && !actErr)) return; setScore(n); save({ score: n }); };
  const submit = async (e) => {
    if (!score || submittedAt || lock.current) return;
    if (!(await ask(e.currentTarget, `Submit ${score}? Once you submit, your score is locked.`, `Submit ${score}`, 'Not yet'))) return;
    lock.current = true; setBusy('submit');
    try { clearTimeout(timer.current); if (note) await call(user, { action: 'save', entryNo: no, test, note }); const r = await call(user, { action: 'submit', entryNo: no, test, score }); setSubmittedAt(r.submittedAt); setActErr(''); }
    catch (x) { setActErr(x.message); }
    lock.current = false; setBusy('');
  };
  const stepAside = async (e) => {
    if (lock.current) return;
    if (!(await ask(e.currentTarget, (STEP_ASIDE[d?.round?.id] || STEP_ASIDE.one).confirm, 'Step aside', 'Keep reading'))) return;
    lock.current = true; setBusy('aside');
    try { await call(user, { action: 'stepAside', entryNo: no, test }); go(null, test); }
    catch (x) { setActErr(x.message); lock.current = false; setBusy(''); }
  };
  const block = (e) => e.preventDefault();
  if (err) return <p className="ftj-msg" data-judging-refused={err.code || err.status}>{err.code === 'not_yours' ? 'That entry isn’t in your pile.' : err.code === 'not_a_judge' ? 'This page is for the judges.' : err.message}</p>;
  if (!d) return <p className="ftj-msg" role="status">Opening…</p>;
  const firstPara = d.paragraphs.findIndex((p) => p.k === 'p');
  return (
    <>
      <style>{PRINT_BLANK}</style>
      {question}
      <div className="ftj-topbar"><div className="ftj-topbar-in">
        <button type="button" className="ftj-back" onClick={() => go(null, test)}><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#4A1A85" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 6l-6 6 6 6" /></svg>Back to your pile</button>
        <p className="ftj-due">{d.round.name.toUpperCase()} · DUE {(d.due || d.round.due).toUpperCase()}</p>
      </div></div>
      <div className="ftj-read">
        <article className="ftj-article" data-reading={no} onCopy={block} onCut={block} onContextMenu={block} onDragStart={block}>
          <Watermark name={d.judge.name} no={no} />
          <div className="ftj-body">
            <p className="ftj-eyebrow">{no} · {d.round.name.toUpperCase()}</p>
            <h1 className="ftj-rtitle">{d.title}</h1>
            <p className="ftj-rsub">The synopsis and the first {d.round.cut.toLocaleString('en-GB')} words{d.words ? ` · ${d.words.toLocaleString('en-GB')} words in all` : ''}</p>
            <div className="ftj-syn" data-synopsis><p>SYNOPSIS</p>{d.synopsis.split('\n').map((t, i) => <p key={i}>{t}</p>)}</div>
            <svg aria-hidden="true" width="64" height="12" viewBox="0 0 64 12" className="ftj-orn"><path d="M12 1l5 5-5 5-5-5z M32 1l5 5-5 5-5-5z M52 1l5 5-5 5-5-5z" fill="#C9A84C" /></svg>
            <div data-text>
              {d.paragraphs.map((p, i) => (p.k === 'break' ? <p key={i} className="ftj-break" aria-label="Scene break">* * *</p>
                : p.k === 'h' ? <p key={i} className="ftj-ch">{(p.runs || []).map((r) => r.t).join('').toUpperCase()}</p>
                  : <p key={i} className={`ftj-p${i === firstPara || starts(d.paragraphs[i - 1], p) ? ' first' : ''}${p.c ? ' c' : ''}`}>{(p.runs || []).map((r, k) => (r.i || r.b ? <span key={k} style={{ fontStyle: r.i ? 'italic' : undefined, fontWeight: r.b ? 700 : undefined }}>{r.t}</span> : r.t))}</p>))}
            </div>
            {d.endsAt && <p className="ftj-end" data-cut>The first {d.endsAt.toLocaleString('en-GB')} words end here.</p>}
          </div>
        </article>
        <aside className="ftj-aside" data-scoring>
          <p className="ftj-eyebrow">YOUR SCORE</p>
          <h2>How much do you want to read the rest of this book?</h2>
          <div role="group" aria-label="Score from 1 to 10" className="ftj-scores">
            {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
              <button key={n} type="button" aria-pressed={score === n} aria-label={`${n}, ${words[n]}`} disabled={!!submittedAt || !!busy} onClick={() => pick(n)}>{n}</button>
            ))}
          </div>
          <div className="ftj-ends"><span>1 · not at all</span><span>10 · I can’t wait</span></div>
          <div className="ftj-rule" aria-hidden="true" />
          <label htmlFor="j-note" className="ftj-note-l">Private note</label>
          <p className="ftj-hint">Only you see it, until the panel meets for the final.</p>
          <GrowTextarea id="j-note" rows={4} className="ftj-note" value={note} onChange={(e) => onNote(e.target.value)} readOnly={!!submittedAt} data-field-large />
          <p className="ftj-saved" data-saved>{saving ? 'Saving…' : savedAt ? <><Tick />Saved at {timeOf(savedAt)}</> : null}</p>
          {submittedAt ? (
            <p className="ftj-hint" data-locked style={{ marginTop: 16, fontSize: 18, fontStyle: 'normal', fontWeight: 700, color: '#2A0B4F' }}>Submitted on {dayOf(submittedAt)}. Your score of {score} is locked.</p>
          ) : (
            <>
              <button type="button" className="ftj-submit" disabled={!score || busy === 'aside'} aria-busy={busy === 'submit' ? 'true' : undefined} onClick={submit}>{busy === 'submit' ? 'Submitting…' : 'Submit your score'}</button>
              <p className="ftj-hint" style={{ marginTop: 8, textAlign: 'center' }}>Once you submit, your score is locked.</p>
              <div className="ftj-rule" aria-hidden="true" style={{ margin: '22px 0 14px' }} />
              <button type="button" className="ftj-recog" disabled={busy === 'submit'} aria-busy={busy === 'aside' ? 'true' : undefined} onClick={stepAside}>{busy === 'aside' ? 'Stepping aside…' : 'I recognise this entry'}</button>
              <p className="ftj-hint" style={{ marginTop: 2 }} data-step-aside-line>{(STEP_ASIDE[d.round.id] || STEP_ASIDE.one).hint}</p>
            </>
          )}
          {actErr && <p className="ftj-err" role="alert">{actErr}</p>}
        </aside>
      </div>
    </>
  );
}
