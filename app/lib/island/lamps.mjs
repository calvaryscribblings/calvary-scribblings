// The lamps on the island: a place is lit once this reader has read something from it.
//
// The list lives in the reader's own browser and nowhere else, as place ids: 'horror|poetry'. The pages
// where reading happens call light(); the island shows each new lamp the next time the reader is there.
import { PLACES } from './places.mjs';

const KEY = 'island_lit';
// Places with something to read. Home, the Square and the paperbacks are only doors.
const LAMPS = PLACES.map((p) => p.id).filter((id) => !['home', 'square', 'print'].includes(id));

export function light(id) {
  if (!LAMPS.includes(id)) return;
  try {
    const on = (localStorage.getItem(KEY) || '').split('|').filter((x) => LAMPS.includes(x));
    if (!on.includes(id)) localStorage.setItem(KEY, [...on, id].join('|'));
  } catch { /* no storage: no lamps */ }
}
