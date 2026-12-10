// FTO-2.2 — GET /api/fifty-to-one/status: what the hero button needs beyond the clock.
//
//   200 { control: 'auto'|'closed', full: boolean, rules: boolean, reopened: boolean }   no-store
//   503 { error }                                              the button falls back to the clock
//
// Ruling F9: the public is told the switch and whether entries are full, NEVER the count. `full` is
// true at 50 standing entries, or while the latch holds (closed after the 50th entry until Ikenna
// reopens). The browser combines this with its own clock through heroState, so the button still
// turns at 00:00 London without asking again. Signed out, no body, no parameters.

import { json, readState, publicState, serviceToken } from './_fto.js';
import { RULES_VERSION } from '../../../app/lib/fiftyToOneEntry.js';

// FTO-2.6: `reopened` is true while entries are open after a reopen (rule 5.3): a yes or no, never
// a count. The hero then shows "Entries have reopened to fill places that freed up."
export async function handleStatus({ env }, { now = Date.now(), rulesPublished = RULES_VERSION !== null } = {}) {
  try {
    const token = await serviceToken(env);
    // FTO-2.3: `rules` says whether the full rules are published; until they are, the page never
    // reads "open" (entryState), whatever the switch says. (Tests pass `rulesPublished`, as the
    // entry tests pass `rulesVersion`.)
    return json({ ...publicState(await readState(env, token), { now, rulesPublished }), rules: rulesPublished });
  } catch (e) {
    console.error('[fifty-to-one/status] unavailable:', String(e?.message || e).slice(0, 40));
    return json({ error: 'unavailable' }, 503);
  }
}

export const onRequestGet = (context) => handleStatus(context);
