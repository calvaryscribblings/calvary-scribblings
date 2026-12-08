// FTO-2.2 — GET /api/fifty-to-one/status: what the hero button needs beyond the clock.
//
//   200 { control: 'auto'|'open'|'closed', full: boolean }     Cache-Control: no-store
//   503 { error }                                              the button falls back to the clock
//
// Ruling F9: the public is told the switch and whether entries are full, NEVER the count. `full` is
// true at 50 standing entries, or while the latch holds (closed after the 50th entry until Ikenna
// reopens). The browser combines this with its own clock through heroState, so the button still
// turns at 00:00 London without asking again. Signed out, no body, no parameters.

import { json, readState, publicState, serviceToken } from './_fto.js';

export async function handleStatus({ env }) {
  try {
    const token = await serviceToken(env);
    return json(publicState(await readState(env, token)));
  } catch (e) {
    console.error('[fifty-to-one/status] unavailable:', String(e?.message || e).slice(0, 40));
    return json({ error: 'unavailable' }, 503);
  }
}

export const onRequestGet = (context) => handleStatus(context);
