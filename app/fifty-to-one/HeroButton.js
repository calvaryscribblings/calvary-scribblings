'use client';

// FTO-1 — the hero button. Its state is the public's (usePublicState: the clock, the status from
// /api/fifty-to-one/status, and never "open" while the full rules are unpublished, FTO-2.3).
// The prerendered HTML carries the state at build time (`initial`), so hydration matches it.

import { HERO_BUTTON } from '../lib/fiftyToOne.js';
import { usePublicState } from './usePublicState.js';

export default function HeroButton({ initial }) {
  const state = usePublicState(initial);
  const { label, href } = HERO_BUTTON[state];
  return href
    ? <a className={`fto-btn fto-btn-${state}`} data-state={state} href={href}>{label}</a>
    : <p className={`fto-btn fto-btn-${state}`} data-state={state}>{label}</p>;
}
