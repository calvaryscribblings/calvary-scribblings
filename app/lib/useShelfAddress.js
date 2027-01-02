'use client';
// SHELF-1 — A SHELF'S ADDRESS, for /short, /flash, /poetry, /news and /inspiring: /short?shelf=horror.
//
//   const [activeTab, setActiveTab] = useShelfAddress(cat, shelf);   // shelf: the page's useReliableLoad
//
// The address says which button is pressed, so a reload, a shared link and Back from a story all return to the
// same shelf. It is written with replaceState, so Back never steps through the buttons. An address that is no
// shelf, or a shelf with no story, is All, and the parameter goes. The words are taxonomy.js's.
//
// The pages are static, so the server draws All and the browser corrects it as the page starts: before any story
// is read, and while the row is still hidden by its entrance ([data-reveal], globals.css).
import { useEffect, useState, useSyncExternalStore } from 'react';
import { ALL_TAB, inSubcategory, shelfFromSlug, shelfSlug } from './taxonomy';

const PARAM = 'shelf';
const ALL = ALL_TAB.value;
const subscribe = (fn) => { window.addEventListener('popstate', fn); return () => window.removeEventListener('popstate', fn); };
const here = () => window.location.search;
const onServer = () => null;   // not read yet, which is not the same as no shelf

function write(value) {
  try {
    const url = new URL(window.location.href);
    if (value === ALL) {
      if (!url.searchParams.has(PARAM)) return;
      url.searchParams.delete(PARAM);
    } else url.searchParams.set(PARAM, shelfSlug(value));
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
  } catch { /* the address is a convenience; the buttons work without it */ }
}

export function useShelfAddress(category, shelf) {
  const search = useSyncExternalStore(subscribe, here, onServer);
  // The last button pressed, and the address as it stood then. It counts until the address changes again, so a
  // browser that refuses the change still gets its shelf.
  const [pressed, setPressed] = useState(null);

  const asked = pressed?.search === search ? pressed.value : shelfFromSlug(category, new URLSearchParams(search ?? '').get(PARAM)) ?? ALL;
  const empty = shelf.phase === 'ready' && asked !== ALL && !shelf.data.some((s) => inSubcategory(s, asked));
  const active = empty ? ALL : asked;

  useEffect(() => { if (search !== null && active === ALL) write(ALL); }, [active, search]);

  const press = (value) => { write(value); setPressed({ value, search: here() }); };
  return [active, press];
}
