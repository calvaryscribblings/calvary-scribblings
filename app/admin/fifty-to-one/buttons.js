'use client';

// FTO-4.2 — THE ONE BUTTON of the Fifty to One admin: its busy word, and the lock that keeps a second
// press from sending twice. Its classes and every state they have are in buttonsLook.js.

import { useCallback, useRef, useState } from 'react';

/** One look, one press. `busy` shows `busyWord` and swallows a second press; the width holds still. */
export function Button({ kind = 'fa-b', busy = false, busyWord, disabled = false, onClick, type = 'button', children, ...rest }) {
  return (
    <button {...rest} type={type} className={kind} disabled={disabled && !busy} aria-busy={busy ? 'true' : undefined}
      data-idle={busy && typeof children === 'string' ? children : undefined}
      onClick={(e) => { if (busy) { e.preventDefault(); return; } onClick?.(e); }}>
      {busy ? busyWord : children}
    </button>
  );
}

/**
 * One call at a time. `run(key, fn)` marks `key` busy until fn's answer; while it runs, nothing else on
 * this lock is sent. The lock is a ref, so two presses in one frame still send once. A failure is kept
 * under its key, for <Failure> to say beside the button that failed.
 */
export function useAct() {
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState(null);
  const lock = useRef(false);
  const run = useCallback(async (key, fn) => {
    if (lock.current) return false;
    lock.current = true;
    setBusy(key); setErr(null);
    try { await fn(); return true; } catch (e) { setErr({ key, text: e.message }); return false; } finally { lock.current = false; setBusy(''); }
  }, []);
  const clearErr = useCallback(() => setErr(null), []);
  return { busy, err, run, clearErr };
}

/** The failure of any of `keys` (a key, or a prefix ending in ":"), beside its button. */
export function Failure({ err, of, className = 'fa-err' }) {
  if (!err || ![].concat(of).some((k) => (k.endsWith(':') ? err.key.startsWith(k) : err.key === k))) return null;
  return <p role="alert" className={className}>{err.text}</p>;
}
