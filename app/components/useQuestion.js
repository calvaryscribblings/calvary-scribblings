'use client';

// FTO-6 §6 — A PAGE'S OWN QUESTION, in place of window.confirm. On iOS Safari, once a reader has gone back on
// a page that uses history.pushState, confirm() shows nothing and answers "no" until the page is loaded again,
// so a judge pressed Submit and nothing happened. This is a native <dialog> opened with showModal(): it holds
// the focus, and the page behind it can't be pressed.
//
//   const [ask, question] = useQuestion({ yes: 'ftj-go', no: 'ftj-again' });   // the page's own button classes
//   if (!(await ask(e.currentTarget, 'Submit 7?', 'Submit 7', 'Not yet'))) return;
//   … {question} anywhere in the page
//
// `at` is the button that asked: the focus goes back to it (Safari doesn't focus a pressed button, so the
// browser can't), and its own words are the yes unless others are given. Escape, a press outside, a move to
// another page and an unmount all answer no. A second press while a question is open answers no, and sends nothing.

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';

const CSS = `
.q-ask{box-sizing:border-box;position:fixed;inset:0;margin:auto;width:calc(100% - 32px);max-width:380px;height:fit-content;max-height:calc(100% - 32px);overflow:auto;overscroll-behavior:contain;padding:0;border:1px solid #E4D8EF;border-radius:20px;background:#FFFFFF;color:#2A0B4F;font-family:'Cormorant Garamond',Georgia,serif;text-align:left;outline:none}
.q-ask::backdrop{background:rgba(31,20,48,.5)}
.q-ask-in{padding:26px}
.q-ask-q{margin:0;font-size:20px;font-weight:600;line-height:1.4;color:#2A0B4F}
.q-ask-acts{margin-top:22px;display:flex;flex-wrap:wrap;gap:12px}
.q-ask-acts>button{flex:1 1 auto;min-height:44px;justify-content:center;text-align:center}
`;

export function useQuestion({ yes, no }) {
  const [q, setQ] = useState(null);
  const open = useRef(null);          // the question being asked: { at, resolve }
  const box = useRef(null);
  const downOutside = useRef(false);
  const id = useId();

  const settle = useCallback((answer) => {
    const was = open.current;
    if (!was) return;
    open.current = null;
    if (box.current?.open) box.current.close();
    was.at?.focus({ preventScroll: true });
    setQ(null);
    was.resolve(answer);
  }, []);

  const ask = useCallback((at, words, yesWords = at.textContent, noWords = 'Not now') => {
    if (open.current) return Promise.resolve(false);
    return new Promise((resolve) => { open.current = { at, resolve }; setQ({ words, yesWords, noWords }); });
  }, []);

  // the question itself takes the focus, not its yes: a key still held down from the press that asked answers nothing
  useLayoutEffect(() => { if (q && !box.current.open) { box.current.showModal(); box.current.focus(); } }, [q]);
  useEffect(() => {
    const away = () => settle(false);
    window.addEventListener('popstate', away);
    return () => { window.removeEventListener('popstate', away); away(); };
  }, [settle]);

  // Tab goes round the two answers, in Safari too, where it would skip a button
  const onKeyDown = (e) => {
    if (e.key !== 'Tab') return;
    e.preventDefault();
    const all = [...box.current.querySelectorAll('button')], i = all.indexOf(document.activeElement);
    all[i < 0 ? (e.shiftKey ? all.length - 1 : 0) : (i + (e.shiftKey ? -1 : 1) + all.length) % all.length].focus();
  };

  const question = q && (
    <dialog ref={box} className="q-ask" tabIndex={-1} aria-labelledby={id} data-question onKeyDown={onKeyDown}
      onCancel={(e) => { e.preventDefault(); settle(false); }} onClose={() => settle(false)}
      onPointerDown={(e) => { downOutside.current = e.target === box.current; }}
      onClick={(e) => { if (e.target === box.current && downOutside.current) settle(false); }}>
      <style>{CSS}</style>
      <div className="q-ask-in">
        <p id={id} className="q-ask-q">{q.words}</p>
        <div className="q-ask-acts">
          <button type="button" className={yes} onClick={() => settle(true)}>{q.yesWords}</button>
          <button type="button" className={no} onClick={() => settle(false)}>{q.noWords}</button>
        </div>
      </div>
    </dialog>
  );
  return [ask, question];
}
