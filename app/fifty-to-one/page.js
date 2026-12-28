// FTO-1 — Fifty to One, the debut novel competition's page (calvaryscribblings.co.uk/fifty-to-one).
//
// Built from the approved mock (Ikenna, 7 Dec 2026, type option B): same copy, colours, sizes,
// spacing and responsive rules, one fluid layout that is also the phone view at 390 px. Sections in
// order: hero, the prize, who can enter, the judges, how the judging works, key dates, enter, the
// privacy note, questions. FTO-2.7: the rules (/fifty-to-one/rules) and the privacy note
// (/fifty-to-one/privacy) are live, so Questions ends with both links, and the privacy box takes the
// revised text of the mock of 10 December 2026 (part 3) with its "Read the privacy note" link.
//
// A STATIC SERVER COMPONENT, modelled on app/links/page.js: its own metadata, its own scoped
// <style>, plain anchors. The one client piece is the hero button (HeroButton.js), which follows
// the clock. Long reasoning lives in these JS comments because a comment inside the <style>
// literal ships to every reader.
//
// THE SITE'S CHROME. The mock's grey bands stand for the site's own Navbar and Footer, imported
// here as app/about does. The Navbar is fixed, 68 px, and dark; at the top of the page it is a
// black-to-transparent gradient, which over cream would read as a smudge. So the page reserves
// the Navbar's 68 px with a band of the Navbar's own ink (.fto-navband): at rest the gradient sits
// on ink and reads as one solid dark bar, as the mock's header band does, and once the reader
// scrolls the Navbar turns solid over the cream.
//
// TYPE. Cinzel (600, 700) and Cormorant Garamond (500, 600, 700, roman and italic) are already
// loaded for every page by app/layout.js. The only family this page adds is Archivo Black, for
// the FIFTY TO ONE wordmark alone, so its stylesheet asks Google for those letters only (text=),
// and it is loaded HERE, never in the root layout (tests/bookstore/gate-fonts.test.mjs reads that
// link, and every other page would pay for it). There is no CSP to widen (FTO-0).
//
// IMAGES. Width-named WebP files in public/fifty-to-one-assets/, made by
// scripts/fifty-to-one/make-images.mjs, which also writes the widths it made to
// app/lib/fiftyToOneImages.json. The srcsets are built from that manifest, so the 522-wide
// portraits can be dropped in later by rerunning the script, with no change here.
//
// OVERFLOW. The laurels hang 24 px past the hero's edges by design, so the hero clips its own
// x-axis (overflow-x: clip); the prize band clips its own watermark. Nothing clips the page as a
// whole, so a real overflow anywhere else still shows (tests/fifty-to-one/page.spec.mjs).

import { pressStates, PRESS_KEYFRAMES } from '../lib/pressStates.js';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';
import HeroButton from './HeroButton';
import EntrySection from './EntrySection';
import { entryState } from '../lib/fiftyToOne.js';
import { RULES_VERSION } from '../lib/fiftyToOneEntry.js';
import { RULES_PATH, PRIVACY_PATH } from '../lib/fiftyToOneRules.js';
import IMAGES from '../lib/fiftyToOneImages.json';

const BASE_URL = 'https://calvaryscribblings.co.uk';
// Ruling 71: the browser tab and the link card read this, in sentence case.
const TITLE = 'Fifty to One — a debut novel competition';
const DESCRIPTION = 'The first 50 eligible debut novels, read down to one winner over three rounds and a final.';
// Ruling 67: a 1200 x 630 card built from the hero, rendered once by
// scripts/fifty-to-one/share-image.mjs and committed.
const SHARE_IMAGE = `${BASE_URL}/fifty-to-one-share.png`;

export const metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: '/fifty-to-one' },
  openGraph: {
    type: 'website',
    url: `${BASE_URL}/fifty-to-one`,
    siteName: 'Calvary Scribblings',
    title: TITLE,
    description: DESCRIPTION,
    images: [{ url: SHARE_IMAGE, width: 1200, height: 630, alt: 'Fifty to One, a debut novel competition from Calvary Scribblings and Linea House Publishing. Submissions 5–11 January 2027.' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: TITLE,
    description: DESCRIPTION,
    images: [SHARE_IMAGE],
  },
};

const ASSET = '/fifty-to-one-assets';
const srcSet = (name, widths) => widths.map((w) => `${ASSET}/${name}-w${w}.webp ${w}w`).join(', ');
// The fallback src: the smallest file at least `want` wide, or the largest there is.
const pick = (widths, want) => widths.find((w) => w >= want) ?? widths[widths.length - 1];

function Logo({ name, alt, className, sizes, fallback }) {
  const { width, height, widths } = IMAGES.logos[name];
  return (
    // eslint-disable-next-line @next/next/no-img-element -- static export, hand-built srcset (images.unoptimized)
    <img className={className} src={`${ASSET}/${name}-w${pick(widths, fallback)}.webp`} srcSet={srcSet(name, widths)}
      sizes={sizes} width={width} height={height} alt={alt} decoding="async" />
  );
}

const CS_LOGO = 'calvary-scribblings-logo';
const LINEA_LOGO = 'linea-house-publishing-logo';

const JUDGES = [
  { file: 'ezioma-kalu', name: 'Ezioma Kalu', lead: 'Author of the forthcoming', book: 'On Rainy Days, I Think of Flowers' },
  { file: 'ever-obi', name: 'Ever Obi', lead: 'Author of', book: 'Some Angels Don’t See God' },
  { file: 'rosemary-okafor', name: 'Rosemary Okafor', lead: 'Author of', book: 'Akwaugo' },
  { file: 'ikenna-okeh', name: 'Ikenna Okeh', lead: 'Author of', book: 'Rogues of the East' },
  { file: 'ikenna-okpara', name: 'Ikenna Okpara', lead: 'Author of', book: 'Love Letters' },
];

const ELIGIBILITY = [
  'Your debut novel',
  'Complete, unpublished and unagented',
  'Adult fiction, written in English',
  'Between 40,000 and 100,000 words',
  'One entry each',
  'The first 50 eligible entries are accepted',
];

const ROUNDS = [
  { from: 50, to: 25, name: 'ROUND ONE', text: 'Each entry goes to two judges, who read its synopsis and first 5,000 words and score it out of ten against one question: how much do I want to read the rest of this book? If the two scores are five or more points apart, a third judge reads it. The 25 highest make the longlist.' },
  { from: 25, to: 10, name: 'ROUND TWO', text: 'All five judges read the synopsis and first 15,000 words of every longlisted entry. The ten highest make the shortlist.' },
  { from: 10, to: 5, name: 'ROUND THREE', text: 'All five judges read the ten shortlisted novels in full and rank them. The five with the best average ranking are the finalists.' },
  { from: 5, to: 1, name: 'THE FINAL', text: 'The panel meets to choose the winner.' },
];

const DATES = [
  { day: 'TUE 5 JAN', what: 'Submissions open' },
  { day: 'MON 11 JAN', what: 'Submissions close', note: 'Sooner if the 50th entry arrives' },
  { day: 'THU 28 JAN', what: 'Longlist of 25' },
  { day: 'THU 25 FEB', what: 'Shortlist of ten' },
  { day: 'THU 25 MAR', what: 'Five finalists, each with a Spotlight interview' },
  { day: 'THU 8 APR', what: 'Winner announced', final: true },
];

const HAVE_READY = [
  'Your Calvary account. You’ll sign in to enter, one entry per account.',
  'Your novel’s title and its word count',
  'A synopsis of up to 500 words',
  'The complete manuscript, as a .docx or .pdf of up to 10 MB',
  'Your name kept out of the manuscript and the synopsis, because entries are judged blind',
];

const QUESTIONS = [
  { q: 'Is there a fee?', a: 'No. Entering is free.' },
  { q: 'Can I enter a self-published novel?', a: 'No. Your novel must be unpublished, and that includes self-published.' },
  { q: 'I have an agent. Can I enter?', a: 'No. Fifty to One is for unagented writers only.' },
  { q: 'Can I enter more than one novel?', a: 'No. It’s one entry each.' },
  { q: 'Can Calvary Scribblings contributors enter?', a: 'Yes.' },
];

const WATERMARK = Array(10).fill('FIFTY TO ONE').join(' · ');
const ARCHES = ['#2B1B40', '#4A1A85', '#9B6FD6', '#2B1B40', '#4A1A85', '#9B6FD6', '#2B1B40', '#4A1A85', '#9B6FD6'];

const LEAVES = [
  [42.9, 35.9, 17.8, 6.8, 66.6], [86.7, 27.4, 16.9, 6.5, -22.6], [108.9, 68.7, 15.9, 6.2, 79.7],
  [155.3, 74.1, 15.0, 5.8, -10.6], [174.5, 119.5, 14.1, 5.5, 90.5], [221.4, 138.5, 13.2, 5.2, -1.1],
  [239.5, 188.9, 12.2, 4.8, 98.8], [280.2, 213.3, 11.5, 4.6, 5.7],
];

function Laurel({ side }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 300 260" className={`fto-laurel fto-laurel-${side}`}>
      <path d="M0 10 Q150 40 285 235" fill="none" stroke="#CDBBE3" strokeWidth="3" strokeLinecap="round" />
      {LEAVES.map(([cx, cy, rx, ry, r]) => (
        <ellipse key={`${cx}`} cx={cx} cy={cy} rx={rx} ry={ry} transform={`rotate(${r} ${cx} ${cy})`} fill="#D9CCEA" />
      ))}
    </svg>
  );
}

function Tick({ size, fill, stroke, strokeWidth, className }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" className={className}>
      <circle cx="12" cy="12" r="12" fill={fill} />
      <path d="M7 12.5l3.2 3.2L17 9" fill="none" stroke={stroke} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const STAR = '50.0,0.0 59.3,15.2 75.0,6.7 75.5,24.5 93.3,25.0 84.8,40.7 100.0,50.0 84.8,59.3 93.3,75.0 75.5,75.5 75.0,93.3 59.3,84.8 50.0,100.0 40.7,84.8 25.0,93.3 24.5,75.5 6.7,75.0 15.2,59.3 0.0,50.0 15.2,40.7 6.7,25.0 24.5,24.5 25.0,6.7 40.7,15.2';

const CSS = `
${PRESS_KEYFRAMES}
.fto{min-height:100vh;display:flex;flex-direction:column;background:#F5F0E8;font-family:'Cormorant Garamond',Georgia,serif;color:#1F1430}
.fto *,.fto *::before,.fto *::after{box-sizing:border-box}
.fto a{color:#4A1A85}.fto a:hover{color:#2A0B4F}
.fto-navband{height:68px;flex:0 0 68px;background:#0a0a0a}
.fto-cinzel{font-family:'Cinzel',Georgia,serif}
.fto-kicker{margin:0;font-family:'Cinzel',Georgia,serif;font-size:14px;font-weight:700;letter-spacing:3px;color:#4A1A85;text-align:center}
.fto-h2{margin:10px auto 0;max-width:820px;text-align:center;font-size:clamp(36px,4.4vw,58px);font-weight:700;line-height:1.04;color:#2A0B4F}
.fto-wrap{max-width:1120px;margin:0 auto}
.fto-aside{font-size:19px;font-weight:600;font-style:italic;line-height:1.4;color:#4A1A85;text-align:center}

.fto-hero{position:relative;padding:clamp(44px,7vw,88px) 24px clamp(48px,8vw,104px);text-align:center;overflow-x:clip}
.fto-laurel{position:absolute;top:-14px;width:clamp(150px,25vw,360px);height:auto}
.fto-laurel-left{left:-24px}
.fto-laurel-right{right:-24px;transform:scaleX(-1)}
.fto-hero-inner{position:relative;max-width:1120px;margin:0 auto;display:flex;flex-direction:column;align-items:center}
.fto-logos{display:flex;align-items:center;justify-content:center;gap:clamp(12px,2.4vw,28px)}
.fto-logo-cs{height:clamp(64px,9vw,120px);width:auto;display:block}
.fto-logo-linea{height:clamp(50px,7vw,92px);width:auto;display:block}
.fto-x{font-size:clamp(24px,2.8vw,34px);font-weight:600;color:#6B2FAD;line-height:1}
.fto-tag{margin:clamp(24px,4vw,48px) 0 0;font-family:'Cinzel',Georgia,serif;font-weight:700;font-size:clamp(14px,1.9vw,24px);line-height:1.25;letter-spacing:.08em;color:#3D1470}
.fto-tag-dates{margin-top:clamp(18px,2.4vw,30px)}
.fto-mark{margin:clamp(10px,1.4vw,16px) 0 0;font-family:'Archivo Black','Arial Black',sans-serif;font-weight:400;font-size:clamp(62px,10vw,132px);line-height:.96;letter-spacing:-1px;color:#5B23A0;text-shadow:1px 1px 0 #2A0B4F,2px 2px 0 #2A0B4F,3px 3px 0 #2A0B4F,4px 4px 0 #2A0B4F,5px 5px 0 #2A0B4F,6px 6px 0 #2A0B4F,9px 12px 16px rgba(42,11,79,.22)}
.fto-lede{margin:18px auto 0;max-width:580px;font-size:clamp(19px,1.7vw,24px);font-weight:600;line-height:1.4;color:#2D2140}
.fto-btn{margin:30px 0 0;display:inline-flex;align-items:center;justify-content:center;min-height:56px;padding:0 clamp(22px,2.4vw,36px);border-radius:999px;border:2px solid transparent;font-weight:700;font-size:clamp(19px,1.5vw,22px);text-decoration:none;white-space:nowrap}
.fto a.fto-btn-soon,.fto a.fto-btn-soon:hover{background:#E4D8EF;border-color:#4A1A85;color:#2A0B4F}
.fto a.fto-btn-open,.fto a.fto-btn-open:hover{background:#5B23A0;border-color:#5B23A0;color:#FFFFFF;box-shadow:0 6px 16px rgba(42,11,79,.22)}
${pressStates('.fto a.fto-btn-soon', { bg: '#E4D8EF', wash: '#4A1A85', ring: '#4A1A85' })}
${pressStates('.fto a.fto-btn-open', { bg: '#5B23A0', wash: '#F5F0E8', ring: '#4A1A85' })}
.fto-btn-closed,.fto-btn-full{background:#DCD5E4;border-color:#DCD5E4;color:#4B4458}
.fto-free{margin:14px 0 0;font-size:18px;font-weight:600;font-style:italic;line-height:1.4;color:#4A1A85}
.fto-reopened{margin:14px 0 0;max-width:30ch;text-align:center;font-size:18px;font-weight:600;font-style:italic;line-height:1.4;color:#4A1A85}

.fto-prize{position:relative;background:#E9E0F2;padding:clamp(44px,8vw,104px) 24px;overflow:hidden}
.fto-watermark{position:absolute;left:0;right:0;top:18px;display:flex;flex-direction:column;gap:6px;font-family:'Cinzel',Georgia,serif;font-size:15px;font-weight:700;letter-spacing:3px;line-height:16px;color:#6B2FAD;opacity:.1;white-space:nowrap}
.fto-watermark div:nth-child(2){margin-left:-90px}
.fto-prize-inner{position:relative;max-width:1120px;margin:0 auto;text-align:center}
.fto-prize .fto-h2{margin-left:0;margin-right:0;max-width:none}
.fto-prizes{margin-top:40px;display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:14px 24px}
.fto-prize-card{flex:1 1 300px;max-width:460px;background:#FFFFFF;border-radius:20px;padding:clamp(22px,2.4vw,32px) clamp(20px,2.2vw,28px);box-shadow:0 1px 0 rgba(42,11,79,.06),0 12px 32px rgba(42,11,79,.10)}
.fto-prize-logo{height:52px;width:auto;display:block;margin:0 auto}
.fto-prize-what{margin:16px 0 0;font-family:'Cinzel',Georgia,serif;font-weight:700;font-size:clamp(21px,2vw,26px);line-height:1.2;letter-spacing:.04em;color:#2A0B4F}
.fto-prize-who{margin:6px 0 0;font-size:20px;font-weight:600;font-style:italic;line-height:1.35;color:#4A1A85}
.fto-and{flex:0 0 auto;margin:0;font-size:clamp(34px,3.2vw,44px);font-weight:600;font-style:italic;line-height:1;color:#6B2FAD}
.fto-prize-note{margin:26px 0 0}

.fto-who{padding:clamp(44px,8vw,104px) 24px}
.fto-checks{margin:36px 0 0;padding:0;list-style:none;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(320px,100%),1fr));gap:14px}
.fto-check{display:flex;gap:14px;align-items:center;background:#FFFFFF;border:1px solid #E4D8EF;border-radius:14px;padding:16px 18px;font-size:20px;font-weight:600;line-height:1.3;color:#1F1430}
.fto-check svg,.fto-ready svg{flex:0 0 auto}
.fto-who .fto-aside{margin:22px 0 0}

.fto-judges{padding:0 24px clamp(44px,8vw,104px)}
.fto-judges-inner{max-width:1120px;margin:0 auto;display:flex;flex-direction:column;align-items:center}
.fto-judges-head{display:flex;align-items:center;gap:16px}
.fto-judges-head svg{flex:0 0 auto}
.fto-judges-title{margin:0;background:#E4D8EF;border-radius:10px;padding:10px 24px;font-family:'Cinzel',Georgia,serif;font-size:clamp(18px,2vw,24px);font-weight:700;letter-spacing:.08em;line-height:1.25;color:#1F1430}
.fto-panel{margin:40px 0 0;padding:0;list-style:none;width:100%;display:flex;flex-wrap:wrap;justify-content:center;gap:28px 20px}
.fto-judge{width:clamp(146px,calc((100vw - 68px) / 2),196px);display:flex;flex-direction:column;align-items:center;gap:14px}
.fto-portrait{width:100%;aspect-ratio:522/630;border-radius:14px;overflow:hidden;background:radial-gradient(ellipse 80% 60% at 50% 32%,#B993EA 0%,rgba(185,147,234,0) 70%),linear-gradient(180deg,#8F62CF 0%,#3C1670 100%)}
.fto-portrait img{width:100%;height:100%;object-fit:cover;display:block}
.fto-judge-text{text-align:center}
.fto-judge-name{margin:0 0 4px;font-family:'Cinzel',Georgia,serif;font-size:clamp(14px,1.15vw,16px);font-weight:700;letter-spacing:.06em;line-height:22px;color:#1F1430}
.fto-judge-lead{margin:0;font-size:17px;font-weight:600;line-height:21px;color:#4A1A85}
.fto-judge-book{margin:0;font-size:19px;font-weight:700;font-style:italic;line-height:23px;color:#1F1430}

.fto-judging{background:#E9E0F2;padding:clamp(44px,8vw,104px) 24px}
.fto-rounds{margin-top:36px;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(480px,100%),1fr));gap:18px}
.fto-round{background:#FFFFFF;border-radius:20px;padding:clamp(20px,2.4vw,30px);display:flex;flex-direction:column;gap:12px}
.fto-round-head{display:flex;align-items:baseline;flex-wrap:wrap;gap:4px 14px}
.fto-round-count{margin:0;font-family:'Cinzel',Georgia,serif;font-weight:700;font-size:clamp(30px,3vw,40px);line-height:1;color:#5B23A0}
.fto-round-count span{font-size:.5em;letter-spacing:1px;color:#3D1470}
.fto-round-name{margin:0;font-family:'Cinzel',Georgia,serif;font-weight:700;font-size:16px;letter-spacing:2px;color:#3D1470}
.fto-body{margin:0;font-size:clamp(18px,1.4vw,20px);font-weight:500;line-height:1.5;color:#2D2140}
.fto-blind{margin-top:18px;background:#2A0B4F;border-radius:20px;padding:clamp(20px,2.4vw,30px);display:flex;flex-wrap:wrap;gap:14px 20px;align-items:flex-start}
.fto-blind svg,.fto-privacy-card svg{flex:0 0 auto}
.fto-grow{flex:1 1 280px;min-width:0}
.fto-blind-title{margin:0;font-family:'Cinzel',Georgia,serif;font-weight:700;font-size:18px;letter-spacing:2px;line-height:1.3;color:#FFFFFF}
.fto-blind .fto-body{margin-top:8px;color:#EFE8F7}

.fto-dates{padding:clamp(44px,8vw,104px) 24px}
.fto-dates .fto-h2{max-width:none}
.fto-date-list{margin:36px 0 0;padding:0;list-style:none;display:flex;flex-wrap:wrap;gap:14px}
.fto-date{flex:1 1 160px;min-width:0;background:#FFFFFF;border:1px solid #E4D8EF;border-radius:16px;padding:18px}
.fto-date-day{margin:0;font-family:'Cinzel',Georgia,serif;font-weight:700;font-size:15px;letter-spacing:1.5px;color:#4A1A85}
.fto-date-what{margin:6px 0 0;font-size:20px;font-weight:700;line-height:1.25;color:#1F1430}
.fto-date-note{margin:4px 0 0;font-size:16px;font-weight:600;font-style:italic;line-height:1.3;color:#5E5470}
.fto-date-final{background:#5B23A0;border-color:#5B23A0}
.fto-date-final .fto-date-day{color:#E4D8EF}
.fto-date-final .fto-date-what{color:#FFFFFF}

.fto-enter{background:#2A0B4F;padding:clamp(44px,8vw,104px) 24px}
.fto-enter-inner{max-width:760px;margin:0 auto;text-align:center}
.fto-enter .fto-kicker{color:#CDBBE3}
.fto-enter-title{margin:10px 0 0;font-size:clamp(34px,4vw,52px);font-weight:700;line-height:1.08;color:#FFFFFF}
.fto-enter-when{margin:16px auto 0;max-width:600px;font-size:clamp(19px,1.6vw,22px);font-weight:600;line-height:1.45;color:#E4D8EF}
.fto-ready-box{margin-top:32px;text-align:left;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.16);border-radius:20px;padding:clamp(20px,2.4vw,30px)}
.fto-ready-title{margin:0;font-family:'Cinzel',Georgia,serif;font-weight:700;font-size:17px;letter-spacing:2px;color:#FFFFFF}
.fto-ready{margin:14px 0 0;padding:0;list-style:none;display:flex;flex-direction:column;gap:12px}
.fto-ready li{display:flex;gap:12px;align-items:flex-start;font-size:clamp(18px,1.4vw,20px);font-weight:500;line-height:1.45;color:#F5F0E8}
.fto-ready svg{margin-top:4px}

.fto-card{text-align:left}
.fto-card .fto-kicker{text-align:left}
.fto-card-title{margin:10px 0 0;font-size:clamp(30px,3.4vw,40px);font-weight:700;line-height:1.08;color:#FFFFFF}
.fto-card-body{margin:10px 0 0;font-size:clamp(19px,1.6vw,21px);font-weight:600;line-height:1.45;color:#E4D8EF}
.fto-card-body-tight{margin-top:14px}
.fto-card-hint{margin:12px 0 0;font-size:16.5px;font-weight:600;font-style:italic;line-height:1.4;color:#CDBBE3}
.fto-card-hint a,.fto-card a{color:#FFFFFF}
.fto-light-btn{margin-top:18px;display:inline-flex;align-items:center;justify-content:center;min-height:56px;padding:0 28px;border-radius:999px;border:0;background:#F5F0E8;font-family:inherit;font-size:20px;font-weight:700;color:#2A0B4F;cursor:pointer}
.fto-outline-btn{margin-top:18px;display:inline-flex;align-items:center;justify-content:center;min-height:56px;padding:0 28px;border-radius:999px;border:2px solid #E4D8EF;background:transparent;font-family:inherit;font-size:20px;font-weight:700;color:#FFFFFF;cursor:pointer}
${pressStates('.fto-light-btn', { bg: '#F5F0E8', wash: '#4A1A85' })}
${pressStates('.fto-outline-btn', { wash: '#F5F0E8' })}
.fto-outline-btn:disabled:not([aria-busy="true"]){opacity:.7}
.fto-news{margin-top:24px;padding-top:24px;border-top:1px solid rgba(255,255,255,.16)}
.fto-news-line,.fto-news-done{margin:0;font-size:clamp(19px,1.6vw,21px);font-weight:600;line-height:1.45;color:#E4D8EF;text-wrap:pretty}
.fto-news-done{margin-top:16px;font-weight:700;color:#FFFFFF}
.fto-news form{margin-top:16px}
.fto-news .fto-label{color:#FFFFFF}
.fto-news-row{margin-top:8px;display:flex;flex-wrap:wrap;gap:12px}
.fto-news-row .fto-field{flex:1 1 280px;min-width:0;margin:0;height:56px}
.fto-news-row .fto-light-btn{flex:0 0 auto;margin:0}
.fto-news .fto-field:focus-visible{outline:2px solid #F5F0E8;outline-offset:3px}
.fto-news-err{color:#FFD3D9}
@media (max-width:640px){.fto-news-row .fto-field,.fto-news-row .fto-light-btn{flex:1 0 100%}}
.fto-number-box{margin-top:18px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.16);border-radius:16px;padding:20px;text-align:center}
.fto-number-label{margin:0;font-family:'Cinzel',Georgia,serif;font-size:13px;font-weight:700;letter-spacing:2px;color:#CDBBE3}
.fto-number{margin:6px 0 0;font-family:'Cinzel',Georgia,serif;font-size:44px;font-weight:700;letter-spacing:2px;line-height:1.1;color:#C9A84C}
.fto-sent-facts{margin-top:14px;display:flex;flex-direction:column;gap:8px;border-top:1px solid rgba(255,255,255,.16);padding-top:14px}
.fto-sent-facts p{margin:0;font-size:18px;font-weight:600;line-height:1.4;color:#FFFFFF}
.fto-fact-label{font-family:'Cinzel',Georgia,serif;font-size:12px;font-weight:700;letter-spacing:2px;color:#CDBBE3}

.fto-form-head{text-align:center}
.fto-form{margin:40px 0 0;background:#FFFFFF;border-radius:20px;padding:clamp(22px,3vw,40px);text-align:left;color:#1F1430}
.fto-test-note{margin:0 0 14px;padding:10px 14px;border-radius:10px;background:#E9E0F2;font-size:17px;font-weight:700;line-height:1.4;color:#2A0B4F}
.fto-signed-in{margin:0;font-size:17px;font-weight:600;font-style:italic;line-height:1.4;color:#4A1A85}
.fto-link-btn{display:inline-flex;align-items:center;min-height:44px;margin:-10px -6px;padding:0 6px;border:0;border-radius:8px;background:none;font:inherit;font-style:italic;color:#4A1A85;text-decoration:underline;cursor:pointer}
${pressStates('.fto-link-btn', { wash: '#4A1A85', ring: '#4A1A85' })}
.fto-fieldset{margin:24px 0 0;padding:0;border:0;min-width:0}
.fto-fieldset:focus{outline:none}
.fto-rule+.fto-fieldset{margin-top:0}
.fto-legend{padding:0;font-family:'Cinzel',Georgia,serif;font-size:15px;font-weight:700;letter-spacing:2px;line-height:1.3;color:#2A0B4F}
.fto-grid{margin-top:18px;display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:22px 24px}
.fto-stack{margin-top:18px;display:flex;flex-direction:column;gap:22px}
.fto-stack-tight{margin-top:18px}
.fto-narrow{max-width:320px}
.fto-label{display:block;margin:0;font-size:19px;font-weight:700;line-height:1.3;color:#1F1430}
.fto-opt{font-weight:600;font-style:italic;color:#5E5470}
.fto-field{margin-top:8px;width:100%;height:52px;padding:0 16px;border:1.5px solid #CDBBE3;border-radius:12px;background:#FFFFFF;font-family:'Cormorant Garamond',Georgia,serif;font-size:20px;font-weight:600;color:#1F1430}
.fto-field-bad{border:2px solid #9B1C31}
.fto-field-locked{margin-top:0;padding-right:112px;border-color:#E4D8EF;background:#F5F0E8;color:#2D2140}
.fto-rel{position:relative;margin-top:8px}
.fto-rel .fto-field{margin-top:0}
.fto-verified{position:absolute;right:14px;top:50%;transform:translateY(-50%);display:inline-flex;align-items:center;gap:6px;font-size:16px;font-weight:700;color:#4A1A85}
.fto-select{appearance:none;-webkit-appearance:none;padding-right:44px}
.fto-chev{position:absolute;right:16px;top:50%;transform:translateY(-50%);pointer-events:none}
.fto-textarea{display:block;height:auto;min-height:220px;padding:14px 16px;font-size:19px;font-weight:500;line-height:1.45;resize:vertical}
.fto-hint{margin:6px 0 0;font-size:16.5px;font-weight:600;font-style:italic;line-height:1.4;color:#5E5470}
.fto-hint-above{margin-top:6px}
.fto-center{text-align:center;margin-top:12px}
.fto-count{margin:8px 0 0;text-align:right;font-size:16.5px;font-weight:700;line-height:1.4;color:#4A1A85}
.fto-count-over{color:#9B1C31}
.fto-err{margin:10px 0 0;display:flex;gap:8px;align-items:flex-start;font-size:16.5px;font-weight:700;line-height:1.4;color:#9B1C31}
.fto-err svg{flex:0 0 auto;margin-top:3px}
.fto-rule{height:1px;margin:32px 0 28px;background:#E4D8EF}
.fto-filebox{position:relative;margin-top:8px;display:flex;flex-wrap:wrap;align-items:center;gap:12px 14px;border:1.5px solid #CDBBE3;border-radius:14px;padding:16px}
.fto-filebox-bad{border:2px solid #9B1C31}
.fto-filebox svg{flex:0 0 auto}
.fto-filemeta{flex:1 1 180px;min-width:0}
.fto-filename{margin:0;font-size:19px;font-weight:700;line-height:1.3;color:#1F1430;overflow-wrap:anywhere}
.fto-filekind{margin:2px 0 0;font-size:16.5px;font-weight:600;font-style:italic;line-height:1.4;color:#5E5470}
.fto-file-btn{display:inline-flex;align-items:center;min-height:44px;padding:0 20px;border:1.5px solid #4A1A85;border-radius:999px;font-size:18px;font-weight:700;color:#2A0B4F;cursor:pointer}
.fto-file-input{position:absolute;width:1px;height:1px;opacity:0;pointer-events:none}
${pressStates('.fto-file-btn', { wash: '#4A1A85', ring: '#4A1A85' })}
.fto-filebox:has(.fto-file-input:focus-visible) .fto-file-btn{outline:2px solid #4A1A85;outline-offset:3px}
.fto-ticks{margin-top:18px;display:flex;flex-direction:column;gap:12px}
.fto-tick{display:flex;gap:12px;align-items:flex-start;font-size:19px;font-weight:600;line-height:1.35;color:#1F1430}
.fto-tick input{flex:0 0 auto;margin:1px 0 0;width:24px;height:24px;accent-color:#5B23A0}
.fto-send{margin-top:32px;width:100%;min-height:58px;border:0;border-radius:999px;background:#5B23A0;box-shadow:0 6px 16px rgba(42,11,79,.22);font-family:'Cormorant Garamond',Georgia,serif;font-size:21px;font-weight:700;color:#FFFFFF;cursor:pointer}
${pressStates('.fto-send', { bg: '#5B23A0', wash: '#F5F0E8', ring: '#4A1A85' })}
.fto-send-busy{margin-top:16px;background:#DCD5E4;box-shadow:none;color:#4B4458;font-size:20px}
.fto-sending{margin-top:32px}
.fto-sending-row{display:flex;justify-content:space-between;gap:12px;font-size:19px;font-weight:700;line-height:1.3;color:#1F1430}
.fto-bar{margin-top:10px;height:10px;border-radius:999px;background:#E4D8EF;overflow:hidden}
.fto-bar div{height:100%;border-radius:999px;background:#5B23A0}

.fto-privacy{padding:clamp(44px,8vw,96px) 24px 0}
.fto-privacy-card{max-width:760px;margin:0 auto;display:flex;flex-wrap:wrap;gap:14px 20px;align-items:flex-start;background:#FFFFFF;border:1px solid #E4D8EF;border-radius:20px;padding:clamp(20px,2.4vw,30px)}
.fto-privacy-title{margin:0;font-family:'Cinzel',Georgia,serif;font-weight:700;font-size:18px;letter-spacing:2px;line-height:1.3;color:#2A0B4F}
.fto-privacy .fto-body{margin-top:8px}
.fto-privacy-link{margin:12px 0 0;font-size:clamp(18px,1.4vw,20px);font-weight:700;line-height:1.4}

.fto-questions{padding:clamp(44px,7vw,88px) 24px clamp(44px,8vw,104px)}
.fto-questions-inner{max-width:760px;margin:0 auto}
.fto-questions-title{margin:0;font-size:clamp(36px,4.2vw,54px);font-weight:700;line-height:1.04;color:#2A0B4F}
.fto-qa-list{margin-top:20px;border-bottom:1px solid #DCCFEA}
.fto-qa{border-top:1px solid #DCCFEA;padding:18px 0}
.fto-q{margin:0;font-size:23px;font-weight:700;line-height:1.25;color:#2A0B4F}
.fto-a{margin:6px 0 0;font-size:20px;font-weight:500;line-height:1.45;color:#2D2140}
.fto-more{margin:22px 0 0;display:flex;flex-wrap:wrap;gap:8px 22px;font-size:20px;font-weight:700}

.fto-arches{display:flex;justify-content:center;height:120px;overflow:hidden}
.fto-arches div{flex:0 0 240px;height:120px;margin:0 -20px;border-radius:120px 120px 0 0}
`;

// The button's state when the export is built: the prerendered HTML's, and the button's server
// snapshot (HeroButton.js). Module scope, so it is read once per build, not on each render.
const BUILD_STATE = entryState({ now: Date.now(), rulesPublished: RULES_VERSION !== null });

export default function FiftyToOnePage() {
  return (
    <div className="fto">
      {/* eslint-disable-next-line @next/next/no-page-custom-font -- this page alone needs Archivo Black, never the root layout (gate-fonts.test.mjs) */}
      <link rel="stylesheet" precedence="default"
        href="https://fonts.googleapis.com/css2?family=Archivo+Black&text=FIFTY%20TO%20ONE&display=swap" />
      <style>{CSS}</style>
      <Navbar />
      <div className="fto-navband" aria-hidden="true" />

      <main>
        <section id="top" className="fto-hero" data-section="hero">
          <Laurel side="left" />
          <Laurel side="right" />
          <div className="fto-hero-inner">
            <div className="fto-logos">
              <Logo name={CS_LOGO} alt="Calvary Scribblings" className="fto-logo-cs" fallback={110}
                sizes="(max-width: 711px) 59px, (max-width: 1333px) 8.22vw, 110px" />
              <span aria-hidden="true" className="fto-x">×</span>
              <Logo name={LINEA_LOGO} alt="Linea House Publishing" className="fto-logo-linea" fallback={212}
                sizes="(max-width: 714px) 116px, (max-width: 1314px) 16.12vw, 212px" />
            </div>
            <p className="fto-tag">A DEBUT NOVEL COMPETITION</p>
            <h1 className="fto-mark">FIFTY<br />TO ONE</h1>
            <p className="fto-tag fto-tag-dates">SUBMISSIONS 5–11 JANUARY 2027</p>
            <p className="fto-lede">{DESCRIPTION}</p>
            <HeroButton initial={BUILD_STATE} />
            <p className="fto-free">Free to enter · Writers anywhere, aged 18 and over</p>
          </div>
        </section>

        <section id="prize" className="fto-prize" data-section="prize">
          <div className="fto-watermark" aria-hidden="true">
            <div>{WATERMARK}</div><div>{WATERMARK}</div><div>{WATERMARK}</div>
          </div>
          <div className="fto-prize-inner">
            <p className="fto-kicker">THE PRIZE</p>
            <h2 className="fto-h2">What the winner gets</h2>
            <div className="fto-prizes">
              <div className="fto-prize-card">
                <Logo name={LINEA_LOGO} alt="" className="fto-prize-logo" fallback={120} sizes="120px" />
                <p className="fto-prize-what">A PUBLISHING DEAL</p>
                <p className="fto-prize-who">with Linea House Publishing</p>
              </div>
              <p className="fto-and">and</p>
              <div className="fto-prize-card">
                <Logo name={CS_LOGO} alt="" className="fto-prize-logo" fallback={48} sizes="48px" />
                <p className="fto-prize-what">A £150 CASH PRIZE</p>
                <p className="fto-prize-who">from Calvary Scribblings</p>
              </div>
            </div>
            <p className="fto-aside fto-prize-note">Details of the publishing deal to follow.</p>
          </div>
        </section>

        <section id="who" className="fto-who" data-section="who">
          <div className="fto-wrap">
            <p className="fto-kicker">WHO CAN ENTER</p>
            <h2 className="fto-h2">Writers anywhere, aged 18 and over</h2>
            <ul className="fto-checks">
              {ELIGIBILITY.map((line) => (
                <li key={line} className="fto-check">
                  <Tick size={24} fill="#5B23A0" stroke="#FFFFFF" strokeWidth="2.4" />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
            <p className="fto-aside">Submissions close early once the 50th entry arrives.</p>
          </div>
        </section>

        <section id="judges" className="fto-judges" data-section="judges">
          <div className="fto-judges-inner">
            <div className="fto-judges-head">
              <svg aria-hidden="true" width="48" height="48" viewBox="0 0 100 100"><polygon points={STAR} fill="#C9A84C" /></svg>
              <h2 className="fto-judges-title">OUR JUDGES</h2>
            </div>
            <ul className="fto-panel">
              {JUDGES.map((j) => {
                const { width, height, widths } = IMAGES.judges[j.file];
                return (
                  <li key={j.file} className="fto-judge" data-judge={j.name}>
                    <div className="fto-portrait">
                      {/* eslint-disable-next-line @next/next/no-img-element -- static export, hand-built srcset (images.unoptimized) */}
                      <img src={`${ASSET}/${j.file}-w${pick(widths, 196)}.webp`} srcSet={srcSet(j.file, widths)}
                        sizes="(max-width: 459px) calc((100vw - 68px) / 2), 196px" width={width} height={height}
                        alt={j.name} loading="lazy" decoding="async" />
                    </div>
                    <div className="fto-judge-text">
                      <h3 className="fto-judge-name">{j.name.toUpperCase()}</h3>
                      <p className="fto-judge-lead">{j.lead}</p>
                      <p className="fto-judge-book">{j.book}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        </section>

        <section id="judging" className="fto-judging" data-section="judging">
          <div className="fto-wrap">
            <p className="fto-kicker">HOW THE JUDGING WORKS</p>
            <h2 className="fto-h2">From fifty to one, in three rounds and a final</h2>
            <div className="fto-rounds">
              {ROUNDS.map((r) => (
                <div key={r.name} className="fto-round">
                  <div className="fto-round-head">
                    <p className="fto-round-count">{r.from} <span>TO</span> {r.to}</p>
                    <h3 className="fto-round-name">{r.name}</h3>
                  </div>
                  <p className="fto-body">{r.text}</p>
                </div>
              ))}
            </div>
            <div className="fto-blind">
              <svg aria-hidden="true" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#CDBBE3" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 3l18 18" /><path d="M10.6 5.1A10.4 10.4 0 0 1 12 5c6 0 9.5 7 9.5 7a17 17 0 0 1-3.1 4.1" />
                <path d="M6.6 6.6A17 17 0 0 0 2.5 12s3.5 7 9.5 7a9.8 9.8 0 0 0 5.4-1.6" /><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
              </svg>
              <div className="fto-grow">
                <h3 className="fto-blind-title">JUDGED BLIND</h3>
                <p className="fto-body">Someone who is not judging removes writers’ names before the judges see anything. The longlist and shortlist are announced by title only, and the writers are named with the five finalists. A judge who recognises an entry steps aside on it.</p>
              </div>
            </div>
          </div>
        </section>

        <section id="dates" className="fto-dates" data-section="dates">
          <div className="fto-wrap">
            <p className="fto-kicker">KEY DATES</p>
            <h2 className="fto-h2">5 January to 8 April 2027</h2>
            <ul className="fto-date-list">
              {DATES.map((d) => (
                <li key={d.day} className={`fto-date${d.final ? ' fto-date-final' : ''}`}>
                  <p className="fto-date-day">{d.day}</p>
                  <p className="fto-date-what">{d.what}</p>
                  {d.note && <p className="fto-date-note">{d.note}</p>}
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="enter" className="fto-enter" data-section="enter">
          <div className="fto-enter-inner">
            {/* FTO-2.3: the form and its states draw here once entries open (or in a founder's
                test mode); until then, and in the prerendered HTML, the section reads as FTO-1. */}
            <EntrySection initial={BUILD_STATE}>
            <div className="fto-enter-static">
            <p className="fto-kicker">ENTER</p>
            <h2 className="fto-enter-title">The entry form opens here on Tuesday 5 January.</h2>
            <p className="fto-enter-when">At 00:00 London time. It closes at 23:59 on Monday 11 January, or as soon as 50 entries are in.</p>
            <div className="fto-ready-box">
              <h3 className="fto-ready-title">HAVE THESE READY</h3>
              <ul className="fto-ready">
                {HAVE_READY.map((line) => (
                  <li key={line}>
                    <Tick size={20} fill="#C9A84C" stroke="#2A0B4F" strokeWidth="2.6" />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            </div>
            </div>
            </EntrySection>
          </div>
        </section>

        <section id="privacy" className="fto-privacy" data-section="privacy">
          <div className="fto-privacy-card">
            <svg aria-hidden="true" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#5B23A0" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <rect x="4.5" y="10.5" width="15" height="10.5" rx="2.5" /><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" />
            </svg>
            <div className="fto-grow">
              <h2 className="fto-privacy-title">YOUR NOVEL IS SAFE WITH US</h2>
              <p className="fto-body">Your manuscript and synopsis are never made public. They’re stored where no reader can reach them, and only the competition team and the judges can open them. Judges see only your entry number, title, synopsis and manuscript. They learn your name only if your novel is a finalist. We delete every manuscript 30 days after the winner is announced, except the winner’s.</p>
              <p className="fto-privacy-link"><a href={PRIVACY_PATH}>Read the privacy note</a></p>
            </div>
          </div>
        </section>

        <section id="questions" className="fto-questions" data-section="questions">
          <div className="fto-questions-inner">
            <h2 className="fto-questions-title">Questions</h2>
            <div className="fto-qa-list">
              {QUESTIONS.map(({ q, a }) => (
                <div key={q} className="fto-qa">
                  <h3 className="fto-q">{q}</h3>
                  <p className="fto-a">{a}</p>
                </div>
              ))}
            </div>
            <p className="fto-more"><a href={RULES_PATH}>Read the full rules</a><a href={PRIVACY_PATH}>Privacy note</a></p>
          </div>
        </section>
      </main>

      <div className="fto-arches" aria-hidden="true">
        {ARCHES.map((c, i) => <div key={i} style={{ background: c }} />)}
      </div>
      <Footer />
    </div>
  );
}
