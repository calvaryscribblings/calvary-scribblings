'use client';
// The island's place in React. markup.mjs wrote everything inside it, and public/island/app/island.js
// runs it: React only puts the page there, and takes it away again.
//
// On a first visit the island's own script starts it, before React has woken up. When a reader comes
// here by a link inside the site, no script in `html` runs, so this starts it. start() is the same
// call either way, and a second call returns the island that is already running.
import { useLayoutEffect, useRef } from 'react';

let loading = null;
const load = (src) => {
  if (window.CalvaryIsland) return Promise.resolve();
  loading ||= new Promise((ok, no) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = ok;
    s.onerror = () => { loading = null; s.remove(); no(new Error('The island’s script did not load.')); };
    document.head.append(s);
  });
  return loading;
};

export default function IslandGateway({ html, script }) {
  const ref = useRef(null);

  useLayoutEffect(() => {
    const el = ref.current;
    let left = false;
    el.classList.add('js');                       // before the first paint: no plain list flashes past
    load(script)
      .then(() => { if (!left) window.CalvaryIsland.start(el); })
      .catch(() => { if (!left) el.classList.remove('js'); });      // the plain list of places instead
    return () => { left = true; window.CalvaryIsland?.at(el)?.stop(); };
  }, [script]);

  return <div id="island" ref={ref} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: html }} />;
}
