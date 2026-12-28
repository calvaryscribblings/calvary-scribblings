'use client';
// Everything in the root layout that needs the browser. layout.js itself is a server
// component so it can export `metadata` and `viewport` — a 'use client' layout cannot,
// and when it doesn't, Next emits its own default viewport meta alongside any
// hand-written one. See the note in app/layout.js.
import { useEffect } from 'react';
import { AuthProvider } from '../lib/AuthContext';
import { MembershipProvider } from '../lib/MembershipContext';
import CookieBanner from './CookieBanner';
import VerifyEmailBanner from './VerifyEmailBanner';
import ProfileCompletion from './ProfileCompletion';
import DobCheck from './DobCheck';
import NewsletterJoin from './NewsletterJoin';
import ArrivalWatch from './ArrivalWatch';
import SaveToast from './SaveToast';
import GatePreviewBanner from './GatePreview';
import { EditionPreviewPill } from './EditionPreview';
import { KeyboardReveal } from './useKeyboard';

export default function Providers({ children }) {
  // W2 / SPD-09 — THE SERVICE WORKER, SITE-WIDE. It used to register only from the shelf
  // surfaces, so a reader who had never opened My Library had no worker at all, and every tab
  // offline was the browser's own error page. It precaches nothing, and every document stays
  // network-first (public/sw.js, THE ONE RULE), so registering it everywhere costs one small
  // script and buys the house offline page on every later visit. Deferred to idle so it never
  // competes with the page's own first paint. (A reader's VERY first visit with no connection
  // cannot be answered by anything of ours: no page has loaded to install a worker.)
  useEffect(() => {
    const go = () => { import('../lib/shelfWorker').then((m) => m.registerShelfWorker()).catch(() => {}); };
    if ('requestIdleCallback' in window) {
      const id = window.requestIdleCallback(go, { timeout: 5000 });
      return () => window.cancelIdleCallback(id);
    }
    const t = setTimeout(go, 3000);
    return () => clearTimeout(t);
  }, []);

  // W16 — A TAB THAT OUTLIVED A DEPLOY. iOS keeps a Safari tab's page in memory for days, and a
  // back/forward restore hands back the old document whole; either way the page keeps running
  // the build it loaded with. When a reading page comes back (bfcache restore, or visible again
  // after 30s away) and /build.json names a newer build, reload — but only while the reader is
  // in the top zone, where nothing is lost. Mid-story it is left alone: the next navigation is a
  // fresh document anyway (public/sw.js, THE ONE RULE), and the footer's build stamp and the
  // founder readout both say which build is running. Reading routes only — never a page that
  // might hold an unsent form.
  useEffect(() => {
    // W18 / ruling 42: My Library too — on a slow connection the worker shows its saved copy,
    // which may be an older build; the reload waits for the top, as everywhere else.
    const reading = () => /^\/(stories|series)\/|^\/my-library(\/|$)/.test(window.location.pathname);
    let hiddenAt = 0;
    const check = () => {
      if (!reading() || window.scrollY > 80) return;
      import('../lib/buildId').then(async (m) => {
        const live = await m.readLiveBuild();
        if (m.isStaleBuild(m.BUILD_COMMIT, live) && window.scrollY <= 80) window.location.reload();
      }).catch(() => {});
    };
    const onVis = () => {
      if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); return; }
      if (hiddenAt && Date.now() - hiddenAt > 30000) check();
    };
    const onShow = (e) => { if (e.persisted) check(); };
    // Ruling 42: the worker showed a saved copy and the network has now answered.
    const onWorker = (e) => { if (e.data?.type === 'CS_SHELL_REFRESHED') check(); };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pageshow', onShow);
    try { navigator.serviceWorker?.addEventListener('message', onWorker); } catch { /* no worker */ }
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pageshow', onShow);
      try { navigator.serviceWorker?.removeEventListener('message', onWorker); } catch { /* no worker */ }
    };
  }, []);

  // Global scroll-reveal: adds .is-revealed to [data-reveal] elements as they
  // enter the viewport (see globals.css for the animations). The
  // MutationObserver picks up elements added after mount — client-side
  // navigation and async Firebase content.
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-revealed');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.08, rootMargin: '0px 0px -40px 0px' }
    );

    const observe = () => {
      document.querySelectorAll('[data-reveal]:not(.is-revealed)').forEach((el) => {
        observer.observe(el);
      });
    };

    observe();

    const mutationObserver = new MutationObserver(observe);
    mutationObserver.observe(document.body, { childList: true, subtree: true });

    return () => {
      observer.disconnect();
      mutationObserver.disconnect();
    };
  }, []);

  return (
    <AuthProvider>
      {/* INSIDE AuthProvider because it needs the uid, and a separate provider rather than a
          widened AuthContext because AuthContext's `loading` gates /my-library's whole shelf and
          must never wait on a membership lookup — see the header of
          app/lib/MembershipContext.js. It subscribes only when signed in, holds its own
          loading state, and nothing structural waits on it. */}
      <MembershipProvider>
        {children}
        {/* Mounted globally like CookieBanner, and it excludes the reading surfaces itself —
            see IMMERSIVE_ROUTES in the component. It needs AuthProvider, so it stays inside. */}
        <VerifyEmailBanner />
        {/* A signed-in reader with no identity chooses one first — app/lib/profileCompletion.js. */}
        <ProfileCompletion />
        {/* W5 — a stored date of birth under 18 or unreadable is confirmed — app/lib/dobCheck.js. */}
        <DobCheck />
        {/* MKT-1 — a confirmed reader who said yes to the newsletter joins it — app/lib/newsletterAccount.js. */}
        <NewsletterJoin />
        {/* MKT-1 — how this reader got here: ?via=… — app/lib/sources.js. */}
        <ArrivalWatch />
        {/* W5 — "Saved to My Library" / "Removed from My Library" — app/lib/saveToast.js. */}
        <SaveToast />
        <CookieBanner />
        <GatePreviewBanner />
        {/* QUIZ-2.1 — founders only: the edition preview is on, and TURN OFF. */}
        <EditionPreviewPill />
        {/* W55.2 — a field in the page's flow is kept above the phone keyboard — app/components/useKeyboard.js. */}
        <KeyboardReveal />
      </MembershipProvider>
    </AuthProvider>
  );
}
