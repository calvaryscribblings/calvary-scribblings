'use client';

// FTO-2.3 — the #enter section: the entry form and its states, built from the mock Ikenna approved
// on 8 December 2026 (parts 1–3), wording and all. Every word is in app/lib/fiftyToOneCopy.js.
//
// WHAT IT DRAWS
//   · entries open to the public (usePublicState), or this founder's test mode (F10) → the flow:
//     signed out · email not confirmed · already entered · the form · sending · sent
//   · full → "All 50 places are taken."      · closed, once the window has opened → "Entries are closed."
//   · otherwise (before 5 January, and while the full rules are unpublished) → `children`, the
//     section as FTO-1 drew it ("The entry form opens here on Tuesday 5 January."). That is also
//     the prerendered HTML, so the static page is unchanged for every reader today.
//
// THE SERVER DECIDES. The form checks the fields and the file as it goes (the same rules, from
// app/lib/fiftyToOneEntry.js) so a writer hears about a problem before sending 10 MB, but
// POST /api/fifty-to-one/enter checks everything again and alone decides what is entered.

import { useMemo, useRef, useState } from 'react';
import { useAuth } from '../lib/AuthContext';
import { useReliableLoad } from '../lib/useReliable';
import { postAuthMail } from '../lib/authMail';
import AuthModal from '../components/AuthModal';
import GrowTextarea from '../components/GrowTextarea';
import { OPENS_MS } from '../lib/fiftyToOne.js';
import { CONSENTS, LIMITS, RULES_VERSION, checkManuscript, oversizeReason, countWords, validateEntryFields, MANUSCRIPT_REASONS, encodeEntryBody } from '../lib/fiftyToOneEntry.js';
import { COUNTRY_NAMES } from '../lib/bookstore/countries.js';
import { ENTRY_COPY as C, MANUSCRIPT_MESSAGES, SEND_MESSAGES, FIELD_MESSAGES, fieldMessage, londonReceived, fileSize, sendMessage } from '../lib/fiftyToOneCopy.js';
import NewsletterAsk from './NewsletterAsk';
import { usePublicState, useWindowOpened } from './usePublicState.js';

const COUNTRIES = Object.entries(COUNTRY_NAMES).sort((a, b) => a[1].localeCompare(b[1], 'en-GB'));
const manuscriptMessage = (reason) => MANUSCRIPT_MESSAGES[MANUSCRIPT_REASONS[reason]] || MANUSCRIPT_MESSAGES.unreadable;

async function askMe(user) {
  const res = await fetch('/api/fifty-to-one/me', { method: 'POST', headers: { Authorization: `Bearer ${await user.getIdToken()}` } });
  if (!res.ok) throw new Error(`me ${res.status}`);
  return res.json();
}

function Warn({ id, children }) {
  return (
    <p id={id} role="alert" className="fto-err">
      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#9B1C31" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10" /><path d="M12 7v6M12 16.5v.5" /></svg>
      <span>{children}</span>
    </p>
  );
}

function Card({ title, children, state }) {
  return (
    <div className="fto-card" data-entry={state}>
      <p className="fto-kicker">{C.kicker}</p>
      <h2 className="fto-card-title">{title}</h2>
      {children}
    </div>
  );
}

export default function EntrySection({ initial, children }) {
  const pub = usePublicState(initial);
  const opened = useWindowOpened(OPENS_MS);
  const { user, loading } = useAuth() || {};
  const me = useReliableLoad(async () => (user ? askMe(user) : null), [user?.uid]);
  const test = me.phase === 'ready' && me.data?.test === true;

  if (test || pub === 'open') {
    return <EntryFlow user={user} authLoading={loading} me={me} test={test} />;
  }
  if (pub === 'full') return <Card state="full" title={C.fullTitle}><p className="fto-card-body">{C.fullBody}</p><NewsletterAsk /></Card>;
  if (pub === 'closed' && opened) return <Card state="closed" title={C.closedTitle}><p className="fto-card-body">{C.closedBody}</p><NewsletterAsk /></Card>;
  return children;
}

function EntryFlow({ user, authLoading, me, test }) {
  const [signingIn, setSigningIn] = useState(false);
  const [linkState, setLinkState] = useState('');
  const resending = useRef(false);   // one link per press, two presses in one frame included
  const [sent, setSent] = useState(null);

  if (authLoading) return null;
  if (!user) {
    return (
      <Card state="signed-out" title={C.formTitle}>
        <p className="fto-card-body">{C.signedOutBody}</p>
        <button type="button" className="fto-light-btn" onClick={() => setSigningIn(true)}>{C.signIn}</button>
        <p className="fto-card-hint">{C.signedOutHint}</p>
        {signingIn && <AuthModal onClose={() => setSigningIn(false)} />}
      </Card>
    );
  }
  if (me.phase !== 'ready' || !me.data) return null;
  const { email, verified, entered } = me.data;

  if (sent) return <Sent result={sent} email={email} test={test} />;
  if (entered) {
    const [before, after] = C.enteredBody(entered.entryNo);
    return (
      <Card state="entered" title={C.enteredTitle}>
        {test && <p className="fto-card-hint">{C.testMode}</p>}
        <p className="fto-card-body">{before}<i>{entered.title}</i>.{after}</p>
        <p className="fto-card-body">{C.longlist}</p>
      </Card>
    );
  }
  if (!verified) {
    const resend = async () => {
      if (resending.current) return;
      resending.current = true; setLinkState('sending');
      try { await postAuthMail('send-verification', user, user.displayName?.split(' ')[0]); setLinkState('sent'); } catch { setLinkState(''); }
      resending.current = false;
    };
    return (
      <Card state="unverified" title={C.unverifiedTitle}>
        <p className="fto-card-body">{C.unverifiedBody(email)}</p>
        <button type="button" className="fto-outline-btn" disabled={linkState !== ''} aria-busy={linkState === 'sending' ? 'true' : undefined} onClick={resend}>{linkState === 'sent' ? C.linkSent : linkState === 'sending' ? C.sendingButton : C.sendLinkAgain}</button>
        <p className="fto-card-hint">{C.wrongAddress[0]}<a href="/account">{C.wrongAddress[1]}</a>{C.wrongAddress[2]}</p>
      </Card>
    );
  }
  return <EntryForm user={user} email={email} test={test} onSent={setSent} onAlready={() => me.retry()} />;
}

function Sent({ result, email, test }) {
  return (
    <Card state="sent" title={C.sentTitle}>
      {test && <p className="fto-card-hint">{C.testMode}</p>}
      <div className="fto-number-box">
        <p className="fto-number-label">{C.yourNumber}</p>
        <p className="fto-number" data-entry-no>{result.entryNo}</p>
      </div>
      <p className="fto-card-body fto-card-body-tight">{C.keepNumber}{result.mailSent ? C.emailed(email) : ''}</p>
      <div className="fto-sent-facts">
        <p><span className="fto-fact-label">{C.titleLabel}</span><br /><i>{result.title}</i></p>
        <p><span className="fto-fact-label">{C.receivedLabel}</span><br /><span>{londonReceived(result.receivedAt)}</span></p>
      </div>
      <p className="fto-card-body fto-card-body-tight">{C.longlist}</p>
    </Card>
  );
}

function EntryForm({ user, email, test, onSent, onAlready }) {
  const [f, setF] = useState({ fullName: '', penName: '', country: '', title: '', wordCount: '', synopsis: '' });
  const [ticks, setTicks] = useState({});
  const [file, setFile] = useState(null);            // { file, name, size, kind, ok, reason, reading }
  const [errors, setErrors] = useState({});
  const [sendError, setSendError] = useState('');
  const [progress, setProgress] = useState(null);    // null, or 0–100 while sending
  const fileInput = useRef(null);
  const picks = useRef(0);                           // the latest file chosen: an answer about an earlier one is dropped
  const words = useMemo(() => countWords(f.synopsis), [f.synopsis]);
  const set = (k) => (e) => { setF((x) => ({ ...x, [k]: e.target.value })); setErrors((x) => ({ ...x, [k]: undefined })); };

  // FTO-5.1: a browser says nothing when the file chosen is the one the input already holds, so a smaller copy
  // saved over the original was never looked at. Pressed, the input forgets its file, and any choice is a new
  // one. The form keeps its own (`file`), so closing the chooser changes nothing.
  const newChoice = (e) => { e.currentTarget.value = ''; };
  const chooseFile = async (e) => {
    const picked = e.target.files?.[0];
    if (!picked) return;
    const pick = ++picks.current;
    const base = { file: picked, name: picked.name, size: picked.size, kind: /\.pdf$/i.test(picked.name) || picked.type === 'application/pdf' ? 'pdf' : 'docx' };
    setErrors((x) => ({ ...x, manuscript: undefined }));
    if (picked.size > LIMITS.manuscriptBytes) {
      // FTO-5: refused already, whatever it holds; `reading` only holds the message back until we know which
      setFile({ ...base, ok: false, reason: 'too_large', reading: true });
      const reason = await oversizeReason(picked);
      if (pick !== picks.current) return;
      setErrors((x) => ({ ...x, manuscript: undefined }));
      setFile({ ...base, ok: false, reason });
      return;
    }
    // a file the browser can't read has the message for one we couldn't open ('unreadable')
    const r = await picked.arrayBuffer().then((b) => checkManuscript(new Uint8Array(b), picked.type || '')).catch(() => ({ ok: false, reason: 'unreadable' }));
    if (pick !== picks.current) return;
    setFile({ ...base, ok: r.ok, reason: r.ok ? null : r.reason, kind: r.ok ? r.kind : base.kind });
  };

  const parseWords = (t) => { const s = String(t).replace(/[,\s]/g, ''); return /^\d{1,7}$/.test(s) ? Number(s) : (s === '' ? '' : NaN); };

  const check = () => {
    const wc = parseWords(f.wordCount);
    const v = validateEntryFields({ ...f, wordCount: Number.isNaN(wc) ? 'x' : wc, consents: ticks }, { rulesVersion: 'form' });
    const out = {};
    if (!v.ok) for (const [k, code] of Object.entries(v.errors)) if (k !== 'rules') out[k] = fieldMessage(k, code, { synopsisWords: words });
    if (!file) out.manuscript = FIELD_MESSAGES.manuscript;
    else if (!file.ok) out.manuscript = manuscriptMessage(file.reason);
    return { out, value: v.ok ? v.value : null, wc };
  };

  const submit = async (e) => {
    e.preventDefault();
    setSendError('');
    const { out, wc } = check();
    setErrors(out);
    const first = Object.keys(out).find((k) => out[k]);
    if (first) {
      document.getElementById(first === 'consents' ? 'f-consents' : `f-${first}`)?.focus?.();
      return;
    }
    // FTO-3.4: one body, a line of the fields then the file as it is (encodeEntryBody)
    const body = encodeEntryBody({ fields: { ...f, wordCount: wc, consents: ticks }, file: { name: file.file.name, type: file.file.type } }, file.file);
    setProgress(0);
    // FTO-5.1: the browser won't read a file that has changed or moved since it was chosen, and the request then
    // fails exactly as a dropped connection does. So one byte is read first. An earlier copy is never sent
    // instead: it could be the one with the writer's name still in it.
    const pick = picks.current;
    try { await file.file.slice(0, 1).arrayBuffer(); } catch {
      setProgress(null);
      if (pick === picks.current) { setErrors({ manuscript: FIELD_MESSAGES.manuscriptChanged }); document.getElementById('f-manuscript')?.focus(); }
      return;
    }
    user.getIdToken().then((token) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', '/api/fifty-to-one/enter');
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);
      xhr.upload.onprogress = (ev) => { if (ev.lengthComputable) setProgress(Math.min(99, Math.round((ev.loaded / ev.total) * 100))); };
      // the connection dropped before the page heard back: the entry may still have arrived (FTO-3.4)
      xhr.onerror = () => { setProgress(null); setSendError(SEND_MESSAGES.dropped); };
      xhr.onload = () => {
        setProgress(null);
        let j = null;
        try { j = JSON.parse(xhr.responseText); } catch { /* below */ }
        if (xhr.status === 200 && j?.entryNo) { onSent(j); return; }
        const code = j?.code;
        if (code === 'fields') {
          const map = {};
          for (const [k, c] of Object.entries(j.errors || {})) if (k !== 'rules') map[k] = k === 'manuscript' ? FIELD_MESSAGES.manuscript : fieldMessage(k, c, { synopsisWords: words });
          setErrors(map);
          return;
        }
        if (code === 'manuscript') { setErrors({ manuscript: manuscriptMessage(j.reason) }); setFile((x) => (x ? { ...x, ok: false, reason: j.reason } : x)); return; }
        if (code === 'email_unverified') postAuthMail('send-verification', user, user.displayName?.split(' ')[0]).catch(() => {});
        if (code === 'already_entered') onAlready();
        setSendError(sendMessage(xhr.status, code));
      };
      xhr.send(body);
    }).catch(() => { setProgress(null); setSendError(SEND_MESSAGES.failed); });
  };

  const { logout } = useAuth() || {};
  const err = (k) => errors[k] && <Warn id={`e-${k}`}>{errors[k]}</Warn>;
  const inv = (k) => (errors[k] ? { 'aria-invalid': 'true', 'aria-describedby': `e-${k}`, className: 'fto-field fto-field-bad' } : { className: 'fto-field' });
  const sending = progress !== null;

  return (
    <div className="fto-form-wrap" data-entry="form">
      <div className="fto-form-head">
        <p className="fto-kicker">{C.kicker}</p>
        <h2 className="fto-enter-title">{C.formTitle}</h2>
        <p className="fto-enter-when">{C.formWhen}</p>
      </div>
      <form className="fto-form" onSubmit={submit} noValidate>
        {test && <p className="fto-test-note">{C.testMode}</p>}
        <p className="fto-signed-in">{C.signedInAs(email)}<button type="button" className="fto-link-btn" onClick={() => logout?.()}>{C.signOut}</button></p>

        <fieldset className="fto-fieldset">
          <legend className="fto-legend">{C.aboutYou}</legend>
          <div className="fto-grid">
            <div>
              <label htmlFor="f-fullName" className="fto-label">{C.fullName}</label>
              <input id="f-fullName" type="text" autoComplete="name" maxLength={LIMITS.nameChars} data-field-large value={f.fullName} onChange={set('fullName')} {...inv('fullName')} />
              <p className="fto-hint">{C.fullNameHint}</p>
              {err('fullName')}
            </div>
            <div>
              <label htmlFor="f-penName" className="fto-label">{C.penName} <span className="fto-opt">{C.optional}</span></label>
              <input id="f-penName" type="text" maxLength={LIMITS.nameChars} data-field-large value={f.penName} onChange={set('penName')} {...inv('penName')} />
              <p className="fto-hint">{C.penNameHint}</p>
            </div>
            <div>
              <label htmlFor="f-email" className="fto-label">{C.email}</label>
              <div className="fto-rel">
                <input id="f-email" type="email" readOnly data-field-large value={email || ''} className="fto-field fto-field-locked" />
                <span className="fto-verified"><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24"><circle cx="12" cy="12" r="12" fill="#C9A84C" /><path d="M7 12.5l3.2 3.2L17 9" fill="none" stroke="#2A0B4F" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></svg>{C.verified}</span>
              </div>
              <p className="fto-hint">{C.emailHint}</p>
            </div>
            <div>
              <label htmlFor="f-country" className="fto-label">{C.country}</label>
              <div className="fto-rel">
                <select id="f-country" data-field-large value={f.country} onChange={set('country')} {...inv('country')} className={`${inv('country').className} fto-select`}>
                  <option value="">{C.countryChoose}</option>
                  {COUNTRIES.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
                </select>
                <svg aria-hidden="true" className="fto-chev" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#4A1A85" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M6 9l6 6 6-6" /></svg>
              </div>
              {err('country')}
            </div>
          </div>
        </fieldset>

        <div aria-hidden="true" className="fto-rule" />

        <fieldset className="fto-fieldset">
          <legend className="fto-legend">{C.yourNovel}</legend>
          <div className="fto-stack">
            <div>
              <label htmlFor="f-title" className="fto-label">{C.title}</label>
              <input id="f-title" type="text" maxLength={LIMITS.titleChars} data-field-large value={f.title} onChange={set('title')} {...inv('title')} />
              {err('title')}
            </div>
            <div className="fto-narrow">
              <label htmlFor="f-wordCount" className="fto-label">{C.wordCount}</label>
              <input id="f-wordCount" type="text" inputMode="numeric" data-field-large value={f.wordCount} onChange={set('wordCount')} {...inv('wordCount')} />
              <p className="fto-hint">{C.wordCountHint}</p>
              {err('wordCount')}
            </div>
            <div>
              <label htmlFor="f-synopsis" className="fto-label">{C.synopsis}</label>
              <p className="fto-hint fto-hint-above">{C.synopsisHint}</p>
              <GrowTextarea id="f-synopsis" rows={8} data-field-large value={f.synopsis} onChange={set('synopsis')} {...inv('synopsis')} className={`${inv('synopsis').className} fto-textarea`} />
              <p className={`fto-count${words > LIMITS.synopsisWords ? ' fto-count-over' : ''}`} aria-live="polite">{C.synopsisCount(words)}</p>
              {err('synopsis')}
            </div>
          </div>
        </fieldset>

        <div aria-hidden="true" className="fto-rule" />

        <fieldset className="fto-fieldset">
          <legend className="fto-legend">{C.yourManuscript}</legend>
          <div className="fto-stack-tight">
            <p className="fto-label">{C.manuscript}</p>
            <div className={`fto-filebox${errors.manuscript || (file && !file.ok && !file.reading) ? ' fto-filebox-bad' : ''}`}>
              <svg aria-hidden="true" width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#5B23A0" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5" /><path d="M9 13h6M9 17h6" /></svg>
              <div className="fto-filemeta">
                <p className="fto-filename">{file ? file.name : C.noFile}</p>
                {file && <p className="fto-filekind">{C.fileKind(file.kind, fileSize(file.size))}</p>}
              </div>
              <label htmlFor="f-manuscript" className="fto-file-btn">{file ? C.change : C.choose}</label>
              <input id="f-manuscript" ref={fileInput} type="file" accept=".docx,.pdf" className="fto-file-input" onClick={newChoice} onChange={chooseFile} aria-describedby={errors.manuscript ? 'e-manuscript' : undefined} />
            </div>
            <p className="fto-hint">{C.manuscriptHint}</p>
            {errors.manuscript ? err('manuscript') : (file && !file.ok && !file.reading && <Warn id="e-manuscript">{manuscriptMessage(file.reason)}</Warn>)}
          </div>
        </fieldset>

        <div aria-hidden="true" className="fto-rule" />

        <fieldset className="fto-fieldset" id="f-consents" tabIndex={-1}>
          <legend className="fto-legend">{C.beforeYouSend}</legend>
          <div className="fto-ticks">
            {CONSENTS.map(([k]) => (
              <label key={k} className="fto-tick">
                <input type="checkbox" checked={ticks[k] === true} onChange={(e) => { setTicks((t) => ({ ...t, [k]: e.target.checked })); setErrors((x) => ({ ...x, consents: undefined })); }} />
                {k === 'agreeRules'
                  ? <span>{C.consents.agreeRules[0]}{RULES_VERSION ? <a href="/fifty-to-one/rules" target="_blank" rel="noopener" data-rules-link>{C.consents.agreeRules[1]}</a> : C.consents.agreeRules[1]}{C.consents.agreeRules[2]}</span>
                  : <span>{C.consents[k]}</span>}
              </label>
            ))}
          </div>
          {err('consents')}
        </fieldset>

        {sending ? (
          <div className="fto-sending" role="status">
            <div className="fto-sending-row"><span>{C.sending}</span><span>{progress}%</span></div>
            <div aria-hidden="true" className="fto-bar"><div style={{ width: `${progress}%` }} /></div>
            <p className="fto-hint">{C.sendingHint}</p>
            <button type="button" disabled aria-busy="true" className="fto-send fto-send-busy">{C.sendingButton}</button>
          </div>
        ) : (
          <>
            {sendError && <Warn id="e-send">{sendError}</Warn>}
            <button type="submit" className="fto-send">{C.send}</button>
            <p className="fto-hint fto-center">{C.sendHint}</p>
          </>
        )}
      </form>
    </div>
  );
}
