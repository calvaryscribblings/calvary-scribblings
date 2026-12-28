'use client';
// MKT-1 — where readers come from: the label maker, and the Sources card.
// The figures are sourceRows (app/lib/analyticsMetrics.js); what is kept, and where, is app/lib/sources.js.
import { useState } from 'react';
import { db } from '../../lib/firebase';
import { BUILT_IN, LABEL_MAX, labelledLink, tidyLabel } from '../../lib/sources';

const CSS = `
.src { font-family: 'Cormorant Garamond', Georgia, serif; color: #e8e8e8; }
.src-title { font-size: 0.78rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.12em; color: rgba(255,255,255,0.6); margin: 0 0 6px; }
.src-note { font-size: 0.95rem; line-height: 1.45; font-weight: 500; color: rgba(255,255,255,0.6); margin: 0 0 16px; }
.src-form { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 1fr) auto; gap: 16px; align-items: end; }
.src-form label { display: block; font-size: 0.95rem; font-weight: 600; color: rgba(255,255,255,0.75); margin-bottom: 6px; }
.src-form input, .src-link { width: 100%; box-sizing: border-box; height: 44px; padding: 0 12px; border-radius: 6px; background: #171717; border: 1px solid rgba(255,255,255,0.4); color: #fff; font: 500 16px/1.2 'Cormorant Garamond', Georgia, serif; }
.src-btn { min-width: 136px; box-sizing: border-box; height: 44px; padding: 0 20px; border-radius: 6px; border: 0; background: #7c3aed; color: #fff; font: 700 1rem 'Cormorant Garamond', Georgia, serif; white-space: nowrap; cursor: pointer; }
.src-btn[aria-disabled='true'] { cursor: progress; }
.src-btn:focus-visible, .src-form input:focus-visible, .src-link:focus-visible { outline: 2px solid #f5f0e8; outline-offset: 2px; }
@media (hover: hover) { .src-btn:hover { background: #6d28d9; } }
.src-btn:active { background: #5b21b6; }
.src-out { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 16px; margin-top: 16px; }
.src-say { min-height: 24px; margin: 8px 0 0; font-size: 1rem; line-height: 24px; font-weight: 500; color: rgba(255,255,255,0.75); }
.src-say[data-bad='true'] { color: #fca5a5; }
.src-wrap { overflow-x: auto; }
.src table { width: 100%; min-width: 620px; border-collapse: collapse; font-variant-numeric: lining-nums tabular-nums; }
.src th { font-size: 0.85rem; font-weight: 700; color: rgba(255,255,255,0.6); text-align: right; padding: 6px 8px; white-space: nowrap; }
.src td { font-size: 1rem; font-weight: 500; text-align: right; padding: 8px; border-top: 1px solid rgba(255,255,255,0.08); white-space: nowrap; }
.src th:first-child, .src td:first-child { text-align: left; padding-left: 0; }
.src td:first-child { white-space: normal; }
.src-kind { color: rgba(255,255,255,0.6); }
@media (max-width: 599px) { .src-form, .src-out { grid-template-columns: minmax(0, 1fr); } }
`;

const WORDS = {
  share: 'share (the Share button)', gift: 'gift (a gift link)', newsletter: 'Friday newsletter', direct: 'Direct: no website sent them',
  unknown: 'Not known: they had moved between pages without accepting cookies',
  none: 'No record, such as accounts made in the app', before: 'Joined before counting began',
};
const nameOf = (r) => (r.kind === 'none' || r.kind === 'before' ? WORDS[r.kind] : r.kind === 'site' || BUILT_IN.includes(r.key) ? WORDS[r.key] || r.key : r.key);

export function SourcesTable({ rows, note }) {
  return (
    <div className="src">
    <style>{CSS}</style>
    <p className="src-note">{note}</p>
    <div className="src-wrap" tabIndex={0} role="region" aria-label="Sources">
      <table>
        <thead><tr>{['Came from', 'Arrivals', 'Accounts made', 'Read a story', 'Active in week four', 'Members now'].map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} data-source={r.id}>
              <td className={r.kind === 'label' ? undefined : 'src-kind'}>{nameOf(r)}</td>
              <td>{r.arrivals === null ? '—' : r.arrivals.toLocaleString('en-GB')}</td>
              <td>{r.accounts}</td>
              <td>{r.read}</td>
              <td>{r.due ? `${r.active} of ${r.due}` : '—'}</td>
              <td>{r.members}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    </div>
  );
}

export function LabelMaker({ labels, onMade }) {
  const [address, setAddress] = useState('');
  const [label, setLabel] = useState('');
  const [link, setLink] = useState('');
  const [say, setSay] = useState(null);      // { text, bad }
  const [busy, setBusy] = useState(false);
  const change = (set) => (e) => { set(e.target.value); setLink(''); setSay(null); };

  async function make(e) {
    e.preventDefault();
    if (busy) return;
    const name = tidyLabel(label);
    setLabel(name); setLink('');
    if (!name) { setSay({ bad: true, text: 'Type a label: letters, numbers and hyphens.' }); return; }
    if (BUILT_IN.includes(name)) { setSay({ bad: true, text: `The site uses ‘${name}’ itself. Choose another.` }); return; }
    const made = labelledLink(address, name);
    if (!made) { setSay({ bad: true, text: 'Paste the address of a page on calvaryscribblings.co.uk.' }); return; }
    if (!labels?.[name]) {
      setBusy(true); setSay({ text: 'Making…' });
      try {
        const { ref, set } = await import('firebase/database');
        const { readWithDeadline } = await import('../../lib/reliableRead');
        await readWithDeadline(() => set(ref(db, `source_labels/${name}`), { at: Date.now() }));
        onMade(name);
      } catch { setSay({ bad: true, text: 'The label wasn’t saved. Try again in a moment.' }); return; } finally { setBusy(false); }
    }
    setLink(made);
    setSay({ text: 'Ready. Copy the link.' });
  }
  async function copy() {
    try { await navigator.clipboard.writeText(link); setSay({ text: 'Link copied.' }); } catch { setSay({ bad: true, text: 'Couldn’t copy the link.' }); }
  }

  return (
    <form className="src" onSubmit={make} noValidate>
      <style>{CSS}</style>
      <h3 className="src-title">Make a labelled link</h3>
      <p className="src-note">The label is counted each time someone arrives through the link, and kept with any account they make.</p>
      <div className="src-form">
        <div><label htmlFor="src-address">Page address</label><input id="src-address" value={address} onChange={change(setAddress)} inputMode="url" autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="https://calvaryscribblings.co.uk/…" /></div>
        <div><label htmlFor="src-label">Label</label><input id="src-label" value={label} onChange={change(setLabel)} onBlur={() => setLabel((v) => tidyLabel(v))} maxLength={LABEL_MAX * 2} autoComplete="off" autoCapitalize="none" spellCheck={false} /></div>
        <button className="src-btn" type="submit" aria-disabled={busy || undefined} aria-busy={busy || undefined}>{busy ? 'Making…' : 'Make the link'}</button>
      </div>
      {link && (
        <div className="src-out">
          <input className="src-link" readOnly value={link} aria-label="The finished link" onFocus={(e) => e.target.select()} />
          <button className="src-btn" type="button" onClick={copy}>Copy the link</button>
        </div>
      )}
      <p className="src-say" role="status" data-bad={say?.bad || undefined}>{say?.text}</p>
    </form>
  );
}
