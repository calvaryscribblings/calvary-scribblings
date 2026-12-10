'use client';

// FTO-1 — the hero button. Its state is the public's (usePublicState: the clock, the status from
// /api/fifty-to-one/status, and never "open" while the full rules are unpublished, FTO-2.3).
// The prerendered HTML carries the state at build time (`initial`), so hydration matches it.

//
// FTO-2.6 (rule 5.3: "we'll say so on the page"): while entries are open after a reopen, Ikenna's
// line sits under the button, in the hero's small text, centred on it. Never at build time: the
// prerendered page can't know, so the line arrives with the status.

import { HERO_BUTTON, REOPENED_LINE } from '../lib/fiftyToOne.js';
import { usePublicState, useReopened } from './usePublicState.js';

export default function HeroButton({ initial }) {
  const state = usePublicState(initial);
  const reopened = useReopened();
  const { label, href } = HERO_BUTTON[state];
  const button = href
    ? <a className={`fto-btn fto-btn-${state}`} data-state={state} href={href}>{label}</a>
    : <p className={`fto-btn fto-btn-${state}`} data-state={state}>{label}</p>;
  if (!(state === 'open' && reopened)) return button;
  return <>{button}<p className="fto-reopened" data-reopened="">{REOPENED_LINE}</p></>;
}
