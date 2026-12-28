'use client';
// MKT-1 — the one newsletter tick box, in the sign-up form and the completion step. It starts empty,
// always: `checked` belongs to the form, and the forms start it at false.
import { NEWSLETTER_ASK } from '../lib/newsletterAccount';

export default function NewsletterTick({ id, checked, onChange }) {
  return (
    <div className="nt">
      <style>{`
        .nt { margin: 0 0 1rem; font-family: 'Cormorant Garamond', Georgia, serif; }
        .nt label { display: flex; gap: 12px; align-items: flex-start; min-height: 44px; padding: 4px 0; box-sizing: border-box; cursor: pointer; }
        .nt input { flex: 0 0 auto; width: 20px; height: 20px; margin: 2px 0 0; accent-color: #9b6dff; color-scheme: dark; cursor: pointer; }
        .nt input:focus-visible { outline: 2px solid #f5f0e8; outline-offset: 3px; }
        .nt-words { font-size: 16px; font-weight: 500; line-height: 24px; color: #e8e0d4; text-wrap: pretty; }
        .nt-under { display: block; font-size: 14px; line-height: 20px; color: rgba(255,255,255,0.6); }
      `}</style>
      <label htmlFor={id}>
        <input id={id} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} aria-describedby={`${id}-under`} />
        <span className="nt-words">{NEWSLETTER_ASK.tick}<span className="nt-under" id={`${id}-under`}>{NEWSLETTER_ASK.under}</span></span>
      </label>
    </div>
  );
}
