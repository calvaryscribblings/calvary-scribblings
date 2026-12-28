// FTO-2.7 — what the two Fifty to One documents share (/fifty-to-one/rules and /fifty-to-one/privacy):
// the site's Navbar and Footer, the lilac header band with "Back to Fifty to One", the title,
// subtitle and "Last updated", the arches above the footer, the page's own scoped CSS, and the link
// card. Parts 1 and 2 of the mock Ikenna approved on 10 December 2026: sizes, colours and spacing as
// drawn, one fluid layout that is also the phone view at 390 px.
//
// A static server component, as app/fifty-to-one/page.js is. The Navbar is fixed and dark, so the
// page reserves its 68 px with a band of its own ink, as the competition page does.
//
// Marked: draws a run of text with links and a bold lead applied to words already in it, so the
// text the reader sees is the data module's, character for character (the tests compare it).

import Navbar from '../components/Navbar';
import Footer from '../components/Footer';

const BASE_URL = 'https://calvaryscribblings.co.uk';
const SHARE_IMAGE = `${BASE_URL}/fifty-to-one-share.png`;
const SHARE_ALT = 'Fifty to One, a debut novel competition from Calvary Scribblings and Linea House Publishing. Submissions 5–11 January 2027.';
const ARCHES = ['#2B1B40', '#4A1A85', '#9B6FD6', '#2B1B40', '#4A1A85', '#9B6FD6', '#2B1B40', '#4A1A85', '#9B6FD6'];

/** The page's metadata: the same link card as /fifty-to-one. */
export function docMetadata({ title, description, path }) {
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: {
      type: 'website', url: `${BASE_URL}${path}`, siteName: 'Calvary Scribblings', title, description,
      images: [{ url: SHARE_IMAGE, width: 1200, height: 630, alt: SHARE_ALT }],
    },
    twitter: { card: 'summary_large_image', title, description, images: [SHARE_IMAGE] },
  };
}

/** Text with links and a bold lead laid over words already in it. Never adds or drops a character. */
export function Marked({ text, links = [], lead = null }) {
  const out = [];
  let rest = text;
  if (lead && rest.startsWith(lead)) {
    out.push(<strong key="lead" className="ftd-strong">{lead}</strong>);
    rest = rest.slice(lead.length);
  }
  let k = 0;
  while (rest) {
    let best = null;
    for (const [words, href] of links) {
      const i = rest.indexOf(words);
      if (i >= 0 && (!best || i < best.i)) best = { i, words, href };
    }
    if (!best) { out.push(rest); break; }
    if (best.i) out.push(rest.slice(0, best.i));
    out.push(<a key={`l${k++}`} href={best.href}>{best.words}</a>);
    rest = rest.slice(best.i + best.words.length);
  }
  return <>{out}</>;
}

const CSS = `
.ftd{min-height:100vh;display:flex;flex-direction:column;background:#F5F0E8;font-family:'Cormorant Garamond',Georgia,serif;color:#1F1430}
.ftd *,.ftd *::before,.ftd *::after{box-sizing:border-box}
.ftd a{color:#4A1A85}.ftd a:hover{color:#2A0B4F}
.ftd li::marker{color:#5B23A0}
.ftd-navband{height:68px;flex:0 0 68px;background:#0a0a0a}
.ftd-head{background:#E9E0F2;padding:clamp(36px,6vw,80px) 24px clamp(32px,4vw,52px)}
.ftd-head-inner{margin:0 auto}
.ftd-back{margin:0;font-size:18px;font-weight:700;line-height:1.2}
.ftd-back a{display:inline-flex;align-items:center;gap:6px;text-decoration:none}
.ftd-titles{margin-top:24px;text-align:center}
.ftd-h1{margin:0;font-size:clamp(40px,5vw,64px);font-weight:700;line-height:1.05;color:#2A0B4F}
.ftd-sub{margin:14px auto 0;max-width:640px;font-size:clamp(19px,1.6vw,22px);font-weight:600;font-style:italic;line-height:1.4;color:#4A1A85}
.ftd-updated{margin:10px 0 0;font-size:17px;font-weight:600;line-height:1.4;color:#5E5470}
.ftd-changed{max-width:640px;margin-inline:auto;text-wrap:balance}
.ftd-main{padding:clamp(32px,5vw,64px) 24px clamp(56px,7vw,96px)}
.ftd-h2{margin:0;font-size:clamp(26px,2.3vw,32px);font-weight:700;line-height:1.15;color:#2A0B4F}
.ftd-h2-n{color:#5B23A0}
.ftd-body{margin:0;font-size:clamp(18px,1.32vw,19px);font-weight:500;line-height:1.55;color:#2D2140}
.ftd-list{margin:8px 0 0;padding:0 0 0 22px;display:block;list-style:disc}
.ftd-list li+li{margin-top:4px}
.ftd-strong{font-weight:700;color:#2A0B4F}
.ftd-end{margin:48px 0 0;display:flex;flex-wrap:wrap;gap:8px 22px;font-size:20px;font-weight:700;line-height:1.4}
.ftd-arches{display:flex;justify-content:center;height:120px;overflow:hidden}
.ftd-arches div{flex:0 0 240px;height:120px;margin:0 -20px;border-radius:120px 120px 0 0}
`;

export default function DocShell({ width, title, subtitle, updated, changed = null, css = '', children, section }) {
  return (
    <div className="ftd" data-doc={section}>
      <style>{CSS + css}</style>
      <Navbar />
      <div className="ftd-navband" aria-hidden="true" />
      <header className="ftd-head">
        <div className="ftd-head-inner" style={{ maxWidth: width }}>
          <p className="ftd-back">
            <a href="/fifty-to-one">
              <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18l-6-6 6-6" /></svg>
              Back to Fifty to One
            </a>
          </p>
          <div className="ftd-titles">
            <h1 className="ftd-h1">{title}</h1>
            <p className="ftd-sub">{subtitle}</p>
            <p className="ftd-updated" data-updated>Last updated: {updated}</p>
            {changed && <p className="ftd-updated ftd-changed" data-changed>{changed}</p>}
          </div>
        </div>
      </header>
      <main className="ftd-main">{children}</main>
      <div className="ftd-arches" aria-hidden="true">
        {ARCHES.map((c, i) => <div key={i} style={{ background: c }} />)}
      </div>
      <Footer />
    </div>
  );
}
