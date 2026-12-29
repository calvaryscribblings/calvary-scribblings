// The link-in-bio page — the one URL that goes in every social profile.
//
// STATIC SERVER COMPONENT, and nothing about that is incidental. There is no interactivity
// here, no auth, no Firebase read, not one client hook: the whole page is a string of HTML and
// a <style> block by the time it reaches Cloudflare. That is what lets it open on hotel wifi
// while a reader is standing in a queue, which is the only condition this page is ever used in.
// The pattern follows app/ai-policy/page.js — the house's other static page with its own
// metadata and its own scoped CSS.
//
// NO CHROME, BY OMISSION. The root layout injects no Navbar and no TabBar (see app/layout.js:
// it renders Providers and nothing else), so chrome is opt-in per page and this page simply
// does not opt in. There is nothing to suppress and no flag to set — importing neither
// component IS the decision. A link-in-bio page with a nav bar on it would be a page that
// argues with the profile that sent the reader here.
//
// WHERE THE LONG REASONING LIVES. Everything below the config is documented in JS comments,
// including the style notes, and the CSS itself carries only short markers. That is not the
// house habit and it is deliberate here: a comment inside the <style> template literal is
// shipped to every reader, and the first draft of this page spent 6 KB of a 14 KB stylesheet
// on prose. JS comments are compiled away. On the one page whose brief is 'loads instantly',
// the reasoning belongs where it costs nothing.
//
// AND THE INTERNAL LINKS ARE PLAIN ANCHORS, not next/link. Measured on the built export: a
// <Link> to /public-library and /bookstore makes the router prefetch both routes' RSC payloads
// the moment this page settles — six requests for two destinations, on the page whose entire
// brief is to open on hotel wifi, for a reader who is about to tap exactly one of them. A
// reader arriving from an Instagram bio is getting a fresh document load at the far end either
// way, so client-side routing buys nothing here and costs the prefetch.

const BASE_URL = 'https://calvaryscribblings.co.uk';
// favicon.png, not cs-logo-512-v3.png: it carries an opaque background so it composites
// predictably in the places that will actually render this card. Same choice, same reason, as
// the gateway (app/page.js).
const OG_IMAGE = `${BASE_URL}/favicon.png`;

// ── THE CONFIG ───────────────────────────────────────────────────────────────
//
// EVERY destination on this page is declared here, in one object, and nowhere else. The page
// was built before the accounts and the store listings existed, so the config is the whole
// point: filling in a real URL is a one-line edit by someone who never has to read the JSX.
//
// A PLACEHOLDER MUST NOT PRODUCE A LINK. Anything still on its TODO value renders visibly but
// inert — dimmed, no href, marked 'coming soon' — because the failure mode this guards against
// is the one that costs trust: a reader taps App Store from an Instagram bio, lands on a 404
// or on the word TODO, and does not tap anything of ours again. Deploying with an honest
// 'coming soon' label is strictly better than deploying one dead link.
//
// The gate is isLive() below, and it is deliberately not 'does this contain the word TODO'. It
// admits a value only if it is an absolute https:// URL or a site-relative path, so a
// half-finished entry ('instagram.com/calvary', 'coming soon', an empty string, a note to
// self) fails closed and renders as 'coming soon' rather than as a broken link.
import { OPENS_SHORT, LAUNCH_DATE_LABEL, doorsOpen } from '../lib/launch';
import { liveStores } from '../lib/appLinks';
import { editionInView } from '../lib/leaderboards';
import { linksLine, editionHref } from '../lib/editionWords';

const LINKS = {
  // ⚠ THE APP URLS ARE NO LONGER DECLARED HERE. They live in app/lib/appLinks.js with the two
  // flags that decide whether either may render, because THIS PAGE HAD THE BUG THAT MODULE
  // EXISTS TO CLOSE. The comment that used to sit here said "Both listings are public, so both
  // are live" and the badges were gated on isLive() — a check on the SHAPE OF THE STRING. Both
  // URLs have been well-formed since July, so on 10 Sep 2026, with Android sitting in Google
  // Play review, this page was rendering a live, tappable Google Play badge from the link in
  // Ikenna's Instagram bio.
  //
  // isLive() is still exactly right for the socials and the own-site rows below: those are
  // config that is either filled in or not. It was never a test of whether a STORE had
  // approved an app, and it cannot be made into one.
  //
  // ⚠ AND THE URLS ARE NOT IMPORTED INTO THIS OBJECT EITHER. appLinks.js keeps them
  // module-private and hands them out only through liveStores(), because an exported binding
  // that this file imports SURVIVES TREE-SHAKING whatever the flag says — putting
  // GOOGLE_PLAY_URL in this literal was, on its own, enough to ship the Play link in three
  // JS chunks with ANDROID_APP_LIVE false. There is no `app` key here any more; the badges
  // below read liveStores() directly.
  // The social accounts. Paste the full profile URL, not the handle. YouTube is the one channel
  // that does not exist yet; it stays on its TODO value so the row renders it dimmed rather
  // than pointing at a handle nobody has claimed.
  //
  // WHATSAPP IS AN INVITE, NOT A PROFILE, and it takes NO FLAG — unlike the Book Store and
  // Membership rows in the stack, the group exists and is open today, so there is no launch
  // date to gate it behind and nothing to flip later.
  //
  // THE BARE INVITE URL. The link as handed over carried `?s=cl&p=a&ilr=4` — WhatsApp's own
  // share-sheet telemetry, describing which sheet the sender copied it from, not which group a
  // reader is joining. It is not part of the invite: the path segment is the whole key, and the
  // tail travels to Meta with every tap. Stripped deliberately; do not paste it back when the
  // link is next refreshed.
  social: {
    instagram: 'https://www.instagram.com/storyislanduk/',
    x: 'https://x.com/storyislanduk',
    tiktok: 'https://www.tiktok.com/@storyislanduk',
    youtube: 'TODO — https://www.youtube.com/@<handle>',
    whatsapp: 'https://chat.whatsapp.com/FDsSSZtMT9L11nqr1DvFmr',
  },
  // Known today, so wired live today. Internal paths stay relative so they never need touching
  // if the domain changes — and relative is also what keeps them out of the external-link
  // branch, which is the one that opens a new tab.
  own: {
    library: '/public-library',
    bookstore: '/bookstore',
    membership: '/membership',
    films: 'https://calvaryfilms.co.uk',
  },
};

// The Book Store is built and browsable, so the link is live — only the label carries the date.
//
// ⭑ THIS IS A CALENDAR QUESTION, SO IT IS DERIVED. `const BOOKSTORE_LAUNCHED = false` was a
// second hand-flipped opinion about opening day, and two opinions about opening day is exactly
// what put the shop behind a curtain on the morning it was supposed to open. It now reads
// doorsOpen() over the one LAUNCH constant, like the curtain does.
//
// ⚠ BUT THIS PAGE IS A SERVER COMPONENT, so this is evaluated AT BUILD TIME and baked into the
// static export. The label is therefore correct on any build made on or after opening day and
// stale on one made before — which is a deploy on the morning, not a code change. It is in
// docs/LAUNCH-RUNBOOK.md for exactly that reason. The alternative — making the link-in-bio page
// a client component so one suffix could update itself — is a worse trade than a deploy.
const BOOKSTORE_LABEL = doorsOpen() ? 'Book Store' : `Book Store · ${OPENS_SHORT}`;

// WIN-3, ruling 92: while an edition is in view and hasn't closed, it is the first row of the stack.
// ⚠ WORKED OUT WHEN THE SITE BUILDS, like BOOKSTORE_LABEL above: nothing on this page runs in the browser.
// The first build after the close drops the row; until that build it stays, and so does the row's arrival
// with the first build inside the lead-in. The season and the dates come from the edition's config.
const EDITION = (() => {
  const now = Date.now();
  const board = editionInView(now);
  return board && now <= board.endsAt ? board : null;
})();

// The membership page is built and readable, so the link is live from today — only the wording
// changes on launch day.
//
// ⚠⚠ THIS ONE IS DELIBERATELY *NOT* DERIVED FROM doorsOpen(), AND THE DISTINCTION IS THE WHOLE
// POINT OF THE ROUND THAT DERIVED THE OTHERS.
//
// The Book Store label above asks "has the calendar reached the day". This one does not. It
// chooses between "opens 30 September. Read the tiers" and "OPEN THE ARCHIVE" — and the second
// is a LIE unless memberships are actually purchasable, which is a question about whether live
// Stripe and Paystack price ids exist, not about what day it is. A clock here would promise an
// open archive on a morning when every checkout answers 409.
//
// ⚠ AND IT IS NOT MEMBERSHIPS_ON_SALE EITHER. That flag (app/lib/membershipPrices.js) governs
// whether a buy button exists anywhere; this one governs a sentence. They flip on the same day
// but they are not the same switch, and wiring this to that would mean a copy change could not
// ship without a payments change. That ruling stands.
//
// So this stays a hand-flipped boolean, on purpose, because the thing it describes is a
// CONFIGURATION and not a date. Flip it beside MEMBERSHIPS_ON_SALE.
const MEMBERSHIP_LAUNCHED = true;
const MEMBERSHIP_LABEL = MEMBERSHIP_LAUNCHED
  ? <><strong>Membership</strong> — open the archive</>
  : <><strong>Membership</strong> — opens {LAUNCH_DATE_LABEL}. Read the tiers</>;

/**
 * A destination is live only if it is unambiguously a destination: an absolute https:// URL or
 * a site-relative path. Everything else — a TODO line, a bare domain, a stray note, undefined
 * — is treated as not yet filled in, which is the safe direction to be wrong in.
 */
function isLive(value) {
  if (typeof value !== 'string') return false;
  const v = value.trim();
  return v.startsWith('/') || v.startsWith('https://');
}

const isExternal = (href) => href.startsWith('https://');

export const metadata = {
  title: 'Calvary Scribblings — Links',
  description:
    'Everything Calvary Scribblings in one place — the Public Library, the Book Store, Story Island and Calvary Films.',
  alternates: { canonical: '/links' },
  openGraph: {
    type: 'website',
    url: `${BASE_URL}/links`,
    siteName: 'Calvary Scribblings',
    title: 'Calvary Scribblings — Links',
    description:
      'Everything Calvary Scribblings in one place — the Public Library, the Book Store, Story Island and Calvary Films.',
    images: [{ url: OG_IMAGE, width: 1206, height: 1168, alt: 'Calvary Scribblings' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Calvary Scribblings — Links',
    description: 'Everything Calvary Scribblings in one place.',
    images: [OG_IMAGE],
  },
};

// ── THE ENTRANCE ─────────────────────────────────────────────────────────────
//
// One cascade, top to bottom, and it is CSS only: no observer, no mount effect, no hydration
// gate. A server-rendered page can run an animation from first paint, and the moment it needs
// JavaScript to become visible it also needs JavaScript to become visible on a slow phone —
// which is the one machine this page exists for. (The global scroll-reveal in Providers is not
// used here for the same reason: it would hold the page at opacity 0 until a client bundle
// arrives.)
//
// The delays live here rather than in the stylesheet so the rhythm is readable as a list. Each
// element carries its own --lk-at, and the buttons are 60 ms apart: enough to read as a
// sequence, not enough to make a reader wait for the third one.
const AT = {
  mark: '40ms',
  wordmark: '110ms',
  tagline: '210ms',
  // FOUR now, still 60 ms apart — the membership row joined the stack. Everything below it
  // shifts by one step so the divider does not land 20 ms after the last button and collapse
  // the beat between the stack and the app section.
  // An edition's row (EDITION) comes with the wordmark's end, one step before the first.
  edition: '240ms',
  buttons: ['300ms', '360ms', '420ms', '480ms'],
  divider: '560ms',
  appHead: '620ms',
  badges: '680ms',
  socials: '760ms',
  // The group line lands one beat after the marks it belongs to, on the same 60 ms step as the
  // buttons, and the footer moves down by that step rather than arriving alongside it.
  group: '820ms',
  footer: '880ms',
};

// ── THE SOCIAL MARKS ─────────────────────────────────────────────────────────
//
// The four platforms' own monochrome glyphs, inlined as one path each on a 24-unit box (the
// Simple Icons geometry, which is the platforms' own artwork normalised to a common box). They
// are inline rather than files for two reasons: a request per logo on the page whose brief is
// hotel wifi is four requests too many, and an <img> cannot be tinted — fill:currentColor is
// what lets one rule move all four from gold to cream on the same 200ms as the buttons.
//
// SIZE IS PER MARK, and that is the whole trick to a row of logos that does not look assembled
// by accident. A 24-unit box is not an optical size: Instagram's rounded square fills it edge
// to edge, X's mark is dense and solid black across most of it, TikTok's note is tall and
// narrow, and YouTube's rounded rectangle is the width of the box but two-thirds of its height.
// Drawn at one number they read as four different sizes. These four numbers were set by eye at
// 360px against each other and the ✦ divider above; ~22px is the nominal, and each mark sits
// within 2px of it. Change one and check it against the other three, not against the number.
const SOCIALS = [
  {
    key: 'instagram',
    label: 'Instagram',
    href: LINKS.social.instagram,
    size: 22,
    path: 'M12 0C8.74 0 8.333.015 7.053.072 5.775.132 4.905.333 4.14.63c-.789.306-1.459.717-2.126 1.384S.935 3.35.63 4.14C.333 4.905.131 5.775.072 7.053.012 8.333 0 8.74 0 12s.015 3.667.072 4.947c.06 1.277.261 2.148.558 2.913.306.788.717 1.459 1.384 2.126.667.666 1.336 1.079 2.126 1.384.766.296 1.636.499 2.913.558C8.333 23.988 8.74 24 12 24s3.667-.015 4.947-.072c1.277-.06 2.148-.262 2.913-.558.788-.306 1.459-.718 2.126-1.384.666-.667 1.079-1.335 1.384-2.126.296-.765.499-1.636.558-2.913.06-1.28.072-1.687.072-4.947s-.015-3.667-.072-4.947c-.06-1.277-.262-2.149-.558-2.913-.306-.789-.718-1.459-1.384-2.126C21.319 1.347 20.651.935 19.86.63c-.765-.297-1.636-.499-2.913-.558C15.667.012 15.26 0 12 0zm0 2.16c3.203 0 3.585.016 4.85.071 1.17.055 1.805.249 2.227.415.562.217.96.477 1.382.896.419.42.679.819.896 1.381.164.422.36 1.057.413 2.227.057 1.266.07 1.646.07 4.85s-.015 3.585-.074 4.85c-.061 1.17-.256 1.805-.421 2.227-.224.562-.479.96-.899 1.382-.419.419-.824.679-1.38.896-.42.164-1.065.36-2.235.413-1.274.057-1.649.07-4.859.07-3.211 0-3.586-.015-4.859-.074-1.171-.061-1.816-.256-2.236-.421-.569-.224-.96-.479-1.379-.899-.421-.419-.69-.824-.9-1.38-.165-.42-.359-1.065-.42-2.235-.045-1.26-.061-1.649-.061-4.844 0-3.196.016-3.586.061-4.861.061-1.17.255-1.814.42-2.234.21-.57.479-.96.9-1.381.419-.419.81-.689 1.379-.898.42-.166 1.051-.361 2.221-.421 1.275-.045 1.65-.06 4.859-.06l.045.03zm0 3.678c-3.405 0-6.162 2.76-6.162 6.162 0 3.405 2.76 6.162 6.162 6.162 3.405 0 6.162-2.76 6.162-6.162 0-3.405-2.76-6.162-6.162-6.162zM12 16c-2.209 0-4-1.79-4-4 0-2.209 1.79-4 4-4 2.209 0 4 1.79 4 4 0 2.209-1.79 4-4 4zm7.846-10.405c0 .795-.646 1.44-1.44 1.44-.795 0-1.44-.646-1.44-1.44 0-.794.646-1.439 1.44-1.439.793-.001 1.44.645 1.44 1.439z',
  },
  {
    key: 'x',
    label: 'X',
    href: LINKS.social.x,
    // The densest of the four — a solid glyph reads larger than an outlined one at the same box.
    size: 20,
    path: 'M18.901 1.153h3.68l-8.04 9.19L24 22.846h-7.406l-5.8-7.584-6.638 7.584H.474l8.6-9.83L0 1.154h7.594l5.243 6.932ZM17.61 20.644h2.039L6.486 3.24H4.298Z',
  },
  {
    key: 'tiktok',
    label: 'TikTok',
    href: LINKS.social.tiktok,
    size: 21,
    path: 'M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z',
  },
  {
    key: 'youtube',
    label: 'YouTube',
    href: LINKS.social.youtube,
    // Box-width but only two-thirds box-height, so it takes the largest number to weigh the same
    // — but it is also the only solid mark here, and solid reads heavier than outline. Checked
    // at full gold beside the other three at 21/22/23/24 (it ships dimmed, so its live weight
    // has to be judged deliberately): 24 came out visibly wider than Instagram's square, 22
    // came out short. 23 is the one that matches.
    size: 23,
    path: 'M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z',
  },
  {
    key: 'whatsapp',
    label: 'WhatsApp',
    href: LINKS.social.whatsapp,
    // The only entry that overrides the row's naming formula, because the formula would lie
    // here: the other four are Story Island's own profiles, and this is an invitation into a
    // room. 'Story Island on WhatsApp' would announce a channel we broadcast on rather than a
    // group a reader joins.
    name: 'The Calvary Scribblings readers’ group on WhatsApp',
    // 22, and this one was measured rather than judged, because the row finally contains a mark
    // it can be measured AGAINST. WhatsApp's bubble is the same KIND of glyph as Instagram's
    // square — outlined, and filling its box corner to corner — where X, TikTok and YouTube are
    // solid marks that fill only part of theirs. Rendered ink at 3× (path bounding box × the
    // box scale), across the row:
    //
    //   Instagram 22.0 × 22.0   area 484     ← the sibling: outlined, full box
    //   WhatsApp  21.9 × 22.0   area 482     ← at size 22
    //   YouTube   23.0 × 16.2   area 373     ) solid marks, and solid reads heavier per unit
    //   TikTok    18.2 × 21.0   area 383     ) of ink — which is why their boxes are smaller
    //   X         20.0 × 18.1   area 362     ) and their areas are not comparable to these two
    //
    // At 21 the ink comes to 439 and sits visibly short of the only mark built like it; at 23 it
    // comes to 526 and becomes the largest ink box in the row. 22 lands within 2 units of
    // Instagram, which is the match that matters. Judge any change against the row, never
    // against the number — and against Instagram first.
    size: 22,
    path: 'M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z',
  },
];

// The invitation under the row. The five marks say WHERE we are; this says what the group is
// FOR, which is the one thing a mark cannot. Kept in the socials' register — lower case, italic
// Cormorant, an arrow — rather than the stack's Cinzel capitals, because it is a community
// channel and not a product door.
const GROUP_LINE = 'the readers’ group on WhatsApp →';

// ── STYLE NOTES ──────────────────────────────────────────────────────────────
//
// THE GLASS is adopted from the source of truth (app/voices/[slug]/page-client.js,
// '.cs-vp-chip') by way of the gateway: same fill, blur, saturate, border and inset
// highlights, same @supports solid fallback. Do not fork those values here — change them at
// the canonical site.
//
// AND backdrop-filter IS DECLARED BARE, EXACTLY ONCE, per the house rule: hand-writing the
// -webkit- form beside it makes the build's autoprefixer skip its own pass, after which the
// minifier collapses the pair to the -webkit- property alone and Chrome ships with no blur at
// all (the failure documented at app/components/NewsletterInvite.js).
//
// ONE THING ABOUT THAT RULE DOES NOT HOLD ON THIS PAGE, and it is worth stating rather than
// quietly relying on. The rule's premise is a prefixer. This page's CSS is a raw style element
// in a server component: PostCSS runs on globals.css and styled-jsx runs on its own tagged
// blocks, and this is neither — measured, the built out/links.html contains exactly the bare
// property I wrote, and the built CSS chunks contain no -webkit- form anywhere. Safari shipped
// backdrop-filter unprefixed in 18; on iOS 17 and earlier, bare means no blur, and the
// canonical @supports fallback does NOT catch it (that engine supports the -webkit- form, so
// the condition is false) — the glass would render as an unblurred translucent smudge on the
// exact platform most likely to open a link from a bio.
//
// So the canonical rule stays bare and unforked, and old WebKit is served separately, in a
// nested @supports that only that engine can enter. It is not a hand-written pair: the two
// declarations are in different rules under mutually exclusive conditions, and no prefixer or
// minifier is present to collapse anything.
//
// NOTHING IN THIS STYLESHEET MAY CONTAIN THE LITERAL SEQUENCE '<' + 'style'. React's server
// renderer escapes it inside a style element (it emits a CSS hex escape, so the raw text cannot
// close the tag early) and the client render does not, so the two text nodes differ and the page
// throws a hydration error — React 418 — in production only. Dev does not reproduce it. It cost
// a bisect to find, and the culprit was a COMMENT: a sentence in this very block that named the
// element it was describing. Describe it in prose, never in markup.
//
// THE BADGES, AND WHY THEIR BOXES DIFFER. Both files are the platform owners' own artwork,
// unmodified. Apple's SVG is 119.66x40 with the badge flush to the box; Google's PNG is 646x250
// with the badge occupying 564x168 at the centre — Google bakes its mandated clear space into
// the file, 41 px on every side. Render both at one box height and Google's badge comes out a
// quarter smaller than Apple's, which is the misalignment this page would be judged on. So the
// dial is the INK height (--lk-badge-ink) and Google's box is scaled by 250/168 to put the same
// badge on the glass; its baked padding then serves as the gap between them, which is what it
// is for. Both are centred in a flex row, so the two badges share a centreline.
//
// THE ORNAMENT APPEARS ONCE in the body of the page — the ✦ divider between the stack and the
// app section. The mark above the wordmark is the masthead's, not the body's. Sprinkling ✦ down
// a page is what makes a house mark read as decoration instead of as a signature.
//
// HOVER IS GATED on a real pointer. On a phone :hover sticks after a tap, and a button left
// glowing after the reader has already navigated is a bug that only shows up on the device
// nobody tests on. The pressed state is therefore not left to hover — it is the one state a
// touch reader actually sees.
//
// NO MOTION is a real path, not a switch-off: the cascade and the breathing both stop, and
// everything they were animating is asserted into its finished state, so a reader with the
// preference set gets the whole page immediately at full opacity — never a page held at
// opacity 0 by a cancelled animation.
const CSS = `
  .cs-lk {
    --lk-ink:#080610;
    --lk-violet:#6b2fad;
    --lk-gold:#c9a84c;
    --lk-cream:#f5f0e8;
    --lk-display:'Cinzel',Georgia,serif;
    --lk-serif:'Cormorant Garamond',Georgia,serif;
    /* The rhythm, declared once: 8 / 16 / 28 / 44. Every gap on this page is one of these. */
    --lk-s1:8px; --lk-s2:16px; --lk-s3:28px; --lk-s4:44px;
    --lk-badge-ink:40px;          /* badge INK height — see the style notes */
    position:relative;
    min-height:100vh;
    min-height:100dvh;
    /* The ground is a colour: no cover wall, nothing to decode. */
    background:var(--lk-ink);
    color:var(--lk-cream);
    font-family:var(--lk-serif);
    overflow-x:hidden;            /* the glow layer is wider than the viewport */
    padding:calc(var(--lk-s4) + env(safe-area-inset-top)) 20px
            calc(var(--lk-s4) + env(safe-area-inset-bottom));
  }
  .cs-lk *,.cs-lk *::before,.cs-lk *::after { box-sizing:border-box; }

  /* ── The glow: one violet radial, lighter than the gateway's, breathing on 12s ── */
  .cs-lk-glow {
    position:fixed; left:50%; top:-18vh; transform:translateX(-50%);
    width:160vw; height:110vh; max-width:none;
    pointer-events:none; z-index:0;
    background:radial-gradient(50% 50% at 50% 50%,
      rgba(107,47,173,.34) 0%, rgba(107,47,173,.16) 42%, rgba(107,47,173,0) 72%);
    animation:csLkBreathe 12s ease-in-out infinite;
    will-change:opacity;          /* opacity only — the compositor carries it, nothing relayouts */
  }
  @keyframes csLkBreathe { 0%,100% { opacity:.72; } 50% { opacity:1; } }

  .cs-lk-inner {
    position:relative; z-index:1;
    width:100%; max-width:420px; margin:0 auto;
    display:flex; flex-direction:column; align-items:center;
  }

  /* ── The head ───────────────────────────────────────────────────────────── */
  /* The header is a shrink-to-fit flex child (its parent centres it), so its own children
     inherit left alignment and the masthead mark lands off-centre beside the wordmark unless
     the header centres them itself. */
  .cs-lk-head { display:flex; flex-direction:column; align-items:center; width:100%; }
  .cs-lk-mark {
    font-family:var(--lk-display); font-size:15px; line-height:1;
    color:var(--lk-gold); opacity:.9; margin-bottom:var(--lk-s2);
  }
  .cs-lk-wordmark {
    font-family:var(--lk-display); font-weight:600;
    /* Nineteen characters of a wide display serif, on one line at 360px: the vw term shrinks
       it there without shrinking it on a larger phone. */
    font-size:clamp(1.32rem,6vw,1.72rem);
    letter-spacing:.055em; white-space:nowrap;
    color:var(--lk-cream); text-align:center; margin:0;
  }
  .cs-lk-tagline {
    font-family:var(--lk-serif); font-style:italic;
    /* 17px floor: allowed to wrap to two lines rather than be set smaller. */
    font-size:clamp(1.0625rem,4.2vw,1.1875rem); line-height:1.5;
    color:rgba(245,240,232,.82); text-align:center;
    margin:var(--lk-s1) 0 0; max-width:22em;
  }

  /* ── Canonical glass — do not fork these values here ─────────────────────── */
  .cs-lk-glass {
    background:linear-gradient(180deg, rgba(245,240,232,.055), rgba(91,43,160,.10));
    backdrop-filter:blur(14px) saturate(1.35);
    border:1px solid rgba(201,168,76,.35);
    box-shadow:inset 0 1px 0 rgba(245,240,232,.14), inset 0 -1px 0 rgba(0,0,0,.25);
  }
  @supports not ((backdrop-filter: blur(14px)) or (-webkit-backdrop-filter: blur(14px))) {
    .cs-lk-glass { background:rgba(11,7,22,.88); }
  }
  /* iOS 17 and earlier only — nothing prefixes this stylesheet. See the style notes. */
  @supports not (backdrop-filter: blur(1px)) {
    @supports (-webkit-backdrop-filter: blur(1px)) {
      .cs-lk-glass { -webkit-backdrop-filter:blur(14px) saturate(1.35); }
    }
  }

  /* ── The stack ──────────────────────────────────────────────────────────── */
  .cs-lk-stack {
    width:100%; margin-top:var(--lk-s4);
    display:flex; flex-direction:column; gap:var(--lk-s2);
  }
  .cs-lk-btn {
    display:flex; align-items:center; justify-content:center; gap:10px;
    min-height:56px; padding:10px 18px;   /* the whole row is the hit area */
    border-radius:14px;
    text-decoration:none; color:var(--lk-cream);
    font-family:var(--lk-display); font-weight:500;
    font-size:.78rem; letter-spacing:.16em; text-transform:uppercase; text-align:center;
    transition:transform 200ms ease-out, border-color 200ms ease-out,
               box-shadow 200ms ease-out, background-color 200ms ease-out;
  }
  /* One line at 390: thirty-seven letters, so tighter tracking; the size steps down below 390. */
  .cs-lk-btn.is-line { white-space:nowrap; padding-inline:12px; letter-spacing:.08em; font-size:clamp(.6rem,3.2vw,.78rem); }
  /* The two long rows, on one line from 320 up: their size steps down as the Winter row's does. */
  .cs-lk-btn.is-fit { white-space:nowrap; padding-inline:12px; font-size:clamp(.6rem,3.2vw,.78rem); }
  /* The capitals' own height is what the row centres: Cinzel's line box puts them .17em high. */
  .cs-lk-lab { text-box:trim-both cap alphabetic; }
  @supports not (text-box:trim-both cap alphabetic) { .cs-lk-lab { position:relative; top:.17em; } }
  /* ❦ is a printer's ornament, and it must not be resolved to a colour emoji by a platform
     whose fallback chain happens to reach one first — a coloured floret among gold Cinzel
     capitals. Verified here (Chromium, CDP platform-fonts) that both marks land on a
     monochrome text face and take the gold; the serif stack, font-variant-emoji and the
     U+FE0E selector in the markup are the request that keeps that true on a device whose
     fallback we cannot inspect. All three are inert where they are already unnecessary. */
  .cs-lk-orn {
    font-family:var(--lk-serif); font-variant-emoji:text;
    font-size:.9rem; line-height:1; color:var(--lk-gold); opacity:.85;
    position:relative; top:1.5px;   /* level with the centred capitals */
  }

  @media (hover:hover) and (pointer:fine) {
    .cs-lk-btn:not(.is-soon):hover {
      transform:translateY(-1px);
      border-color:rgba(201,168,76,.62);
      background-color:rgba(201,168,76,.04);
      box-shadow:inset 0 1px 0 rgba(245,240,232,.14), inset 0 -1px 0 rgba(0,0,0,.25),
                 0 0 0 1px rgba(201,168,76,.16), 0 10px 26px -14px rgba(201,168,76,.5);
    }
  }
  .cs-lk-btn:not(.is-soon):active {
    transform:translateY(1px);
    box-shadow:inset 0 1px 0 rgba(245,240,232,.14), inset 0 -1px 0 rgba(0,0,0,.25),
               0 0 0 1px rgba(201,168,76,.22);
  }
  .cs-lk-btn:focus-visible,
  .cs-lk-social:focus-visible,
  .cs-lk-badge:focus-visible {
    outline:2px solid var(--lk-gold); outline-offset:3px; border-radius:14px;
  }

  /* ── Not yet filled in: designed, not broken ─────────────────────────────── */
  /* The socials are not in this list: their dim lands on the glyph alone, in the socials block
     below, because a caption already set in 75% cream would be unreadable at .4 of that. */
  .cs-lk-btn.is-soon, .cs-lk-badge.is-soon {
    opacity:.4; cursor:default;
  }
  .cs-lk-soon {
    font-family:var(--lk-serif); font-style:italic; font-weight:400;
    font-size:.8rem; letter-spacing:.02em; text-transform:none;
    color:rgba(245,240,232,.75);
  }
  .cs-lk-soon-line {
    font-family:var(--lk-serif); font-style:italic; font-size:.9rem;
    color:rgba(245,240,232,.5); text-align:center; margin:var(--lk-s2) 0 0;
  }

  /* ── The one ornament in the body ────────────────────────────────────────── */
  .cs-lk-divider {
    display:flex; align-items:center; gap:var(--lk-s2);
    width:100%; margin:var(--lk-s4) 0;
    font-family:var(--lk-display); font-size:.7rem; color:var(--lk-gold);
  }
  .cs-lk-divider::before, .cs-lk-divider::after {
    content:''; flex:1 1 auto; height:1px;
    background:linear-gradient(90deg, rgba(201,168,76,0), rgba(201,168,76,.34), rgba(201,168,76,0));
  }

  /* ── The app section ────────────────────────────────────────────────────── */
  .cs-lk-app { width:100%; display:flex; flex-direction:column; align-items:center; }
  .cs-lk-app-h {
    font-family:var(--lk-display); font-weight:500;
    font-size:.74rem; letter-spacing:.2em; text-transform:uppercase;
    color:var(--lk-gold); text-align:center; margin:0;
  }
  .cs-lk-badges {
    display:flex; align-items:center; justify-content:center;
    gap:var(--lk-s1); margin-top:var(--lk-s3); width:100%;
  }
  .cs-lk-badge {
    display:flex; align-items:center; justify-content:center;
    min-height:48px;              /* the artwork is 40px; the tap target is not */
    border-radius:10px;
    transition:transform 200ms ease-out, box-shadow 200ms ease-out;
  }
  @media (hover:hover) and (pointer:fine) {
    .cs-lk-badge:not(.is-soon):hover {
      transform:translateY(-1px); box-shadow:0 10px 26px -16px rgba(201,168,76,.55);
    }
  }
  .cs-lk-badge:not(.is-soon):active { transform:translateY(1px); box-shadow:none; }
  .cs-lk-badge img { display:block; width:auto; max-width:100%; }
  /* Equal INK, unequal boxes: Google bakes 41px of clear space into a 646x250 file. */
  .cs-lk-badge-apple { height:var(--lk-badge-ink); }
  .cs-lk-badge-google { height:calc(var(--lk-badge-ink) * 250 / 168); }

  /* ── The socials ────────────────────────────────────────────────────────── */
  /* ONE ROW, AND STILL PROVABLY SO — but the proof changed when WhatsApp made it five.
     FIVE 48px targets and four 16px gaps come to 304px, and a 320px viewport at this page's
     narrow padding leaves 288px. The four-mark arithmetic (240px, which cleared 288 easily) no
     longer holds, and nowrap would have overflowed rather than wrapped — a silently clipped
     mark, which is worse than the wrap this rule exists to prevent. So the gap steps down to
     the small rhythm below 360px: 5×48 + 4×8 = 272px, inside 288px with 16px to spare. Above
     360px the large gap fits with room (304px inside 328px) and nothing changes.
     The gap stays the large step wherever it can, because five bare glyphs at 8px apart read as
     one smeared object where five tracked words at 8px read as five words — the small step is a
     concession to the narrowest phones, not the new default.
     That is why the wrap has gone: with text labels the row's width depended on how long the
     handles were and flex-wrap was the net under that unknown; a row of squares has no such
     unknown, and nowrap says so rather than leaving a rule that would only ever fire as a bug
     (YouTube alone on a second line). */
  .cs-lk-socials {
    display:flex; align-items:center; justify-content:center;
    flex-wrap:nowrap; gap:var(--lk-s2);
    width:100%; margin:var(--lk-s4) 0 0; padding:0; list-style:none;
  }
  /* THE TARGET IS THE ANCHOR, THE ARTWORK IS THE GLYPH, and the padding between them is the
     whole point: 48x48 of anchor around ~22px of ink. Growing the logo to meet the 48px
     guideline instead would put four oversized marks under a 40px store badge. */
  .cs-lk-social {
    position:relative;
    display:inline-flex; align-items:center; justify-content:center;
    width:48px; height:48px;
    color:var(--lk-gold); text-decoration:none;
    transition:color 200ms ease-out, opacity 200ms ease-out;
  }
  /* currentColor is what makes the tint one rule instead of four fills — and the 200ms matches
     the buttons above, so a pointer crossing the page meets one timing, not two. */
  .cs-lk-social svg { display:block; fill:currentColor; }
  @media (hover:hover) and (pointer:fine) {
    .cs-lk-social:not(.is-soon):hover { color:var(--lk-cream); }
  }
  .cs-lk-social:not(.is-soon):active { color:var(--lk-cream); opacity:.75; }
  /* A square target takes a round ring; the shared focus rule's 14px is for the wide buttons. */
  .cs-lk-social:focus-visible { border-radius:50%; }

  .cs-lk-social.is-soon { cursor:default; }
  .cs-lk-social.is-soon svg { opacity:.4; }
  /* Out of flow, so the one dimmed mark keeps the row's shared centreline — a caption in flow
     would make its item taller and push its glyph off the line the other three sit on. */
  .cs-lk-social .cs-lk-soon {
    position:absolute; left:50%; top:calc(50% + 12px); transform:translateX(-50%);
    font-size:.62rem; line-height:1; white-space:nowrap;
    color:rgba(245,240,232,.6);
  }

  /* ── The readers' group ─────────────────────────────────────────────────── */
  /* The socials' register, not the stack's: lower case, italic, no glass, no border. A
     community channel does not get a door. Cream rather than the row's gold so the five marks
     stay the brightest thing in this block and the line reads as their caption; the gold
     arrives on hover, which is the same trade the marks make in reverse. */
  .cs-lk-group {
    display:inline-block;
    font-family:var(--lk-serif); font-style:italic; font-size:.95rem; line-height:1.4;
    color:rgba(245,240,232,.78); text-decoration:none; text-align:center;
    margin:var(--lk-s2) 0 0; padding:6px 10px; border-radius:10px;
    transition:color 200ms ease-out;
  }
  @media (hover:hover) and (pointer:fine) {
    .cs-lk-group:hover { color:var(--lk-gold); }
  }
  .cs-lk-group:active { color:var(--lk-gold); }
  .cs-lk-group:focus-visible { outline:2px solid var(--lk-gold); outline-offset:2px; }
  @media (prefers-reduced-motion:reduce) { .cs-lk-group { transition:none; } }

  .cs-lk-footer {
    font-family:var(--lk-serif); font-size:.8rem; letter-spacing:.02em;
    color:rgba(245,240,232,.42); text-align:center; margin:var(--lk-s4) 0 0;
  }

  /* ── The cascade: each element carries its own --lk-at from the AT table ─── */
  @keyframes csLkRise {
    from { opacity:0; transform:translateY(10px); }
    to   { opacity:1; transform:none; }
  }
  .cs-lk-rise { animation:csLkRise 520ms cubic-bezier(.22,1,.36,1) var(--lk-at,0ms) both; }

  @media (prefers-reduced-motion:reduce) {
    .cs-lk-rise { animation:none; opacity:1; transform:none; }
    .cs-lk-glow { animation:none; opacity:.86; }
    .cs-lk-btn, .cs-lk-badge, .cs-lk-social { transition:none; }
  }

  /* Below 380px the two badges plus Google's baked clear space stop fitting side by side, so
     the ink comes down 4px rather than the row wrapping. */
  @media (max-width:379px) {
    .cs-lk { --lk-badge-ink:36px; padding-left:16px; padding-right:16px; }
  }

  /* The five-mark row's own threshold, and deliberately NOT 379px. The badges stop fitting at
     380px; the socials do not stop fitting until 360px (see the arithmetic above the row), and
     tightening the gap 20px earlier than it is needed would cost spacing on a phone that has
     the room for it. Two different constraints, two different numbers. */
  @media (max-width:359px) {
    .cs-lk-socials { gap:var(--lk-s1); }
  }
`;

/**
 * One row of the stack. Live entries are anchors; TODO entries are <span>s — not disabled
 * anchors, because an <a> without an href is still focusable in some engines and still reads as
 * a link to a screen reader. A span with aria-disabled says the true thing: this is a label,
 * and there is nowhere to go yet.
 */
function StackRow({ ornament, label, href, at, line = '' }) {   // line: 'is-line' or 'is-fit', the rows that step their size down
  const live = isLive(href);
  const inner = (
    <>
      {ornament ? <span className="cs-lk-orn" aria-hidden="true">{ornament}</span> : null}
      <span className="cs-lk-lab">{label}</span>
      {live ? null : <span className="cs-lk-soon">coming soon</span>}
    </>
  );

  if (!live) {
    return (
      <span className="cs-lk-btn cs-lk-glass cs-lk-rise is-soon" aria-disabled="true" style={{ '--lk-at': at }}>
        {inner}
      </span>
    );
  }
  if (isExternal(href)) {
    return (
      <a
        className="cs-lk-btn cs-lk-glass cs-lk-rise"
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        style={{ '--lk-at': at }}
      >
        {inner}
      </a>
    );
  }
  return (
    <a className={`cs-lk-btn cs-lk-glass cs-lk-rise ${line}`} href={href} style={{ '--lk-at': at }}>
      {inner}
    </a>
  );
}

/** A store badge: an anchor when the listing exists, a dimmed span until it does. */
function Badge({ href, src, className, alt, width, height }) {
  const live = isLive(href);
  const img = (
    <img className={className} src={src} alt={alt} width={width} height={height} />
  );
  return live ? (
    <a className="cs-lk-badge" href={href} target="_blank" rel="noopener noreferrer">
      {img}
    </a>
  ) : (
    <span className="cs-lk-badge is-soon" aria-disabled="true">
      {img}
    </span>
  );
}

/**
 * One social logo, drawn at its own optical size (see the SOCIALS table).
 *
 * WHO CARRIES THE NAME depends on what wraps it, and it must be exactly one of them. A live
 * entry is an anchor and the anchor takes the aria-label, so the glyph is decoration and is
 * hidden — label both and a screen reader announces the platform twice. A not-yet entry is a
 * span, and a span with no role cannot be labelled at all, so there the glyph carries the name
 * itself via role="img". With the text labels gone this is the only accessible name on the row;
 * there is no visible fallback left to lean on.
 */
function SocialGlyph({ icon, label }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={icon.size}
      height={icon.size}
      role={label ? 'img' : undefined}
      aria-label={label || undefined}
      aria-hidden={label ? undefined : 'true'}
      focusable="false"
    >
      <path d={icon.path} />
    </svg>
  );
}

export default function LinksPage() {
  // ⭑ THE STORES ARE GATED ON THE FLAGS, AND A STORE THAT IS NOT LIVE IS NOT MENTIONED.
  //
  // This block used to derive liveness from isLive(url) and then caption the gap — 'Google Play
  // coming soon' under a dimmed badge. Both halves are now wrong:
  //
  //   · the gate is IOS_APP_LIVE / ANDROID_APP_LIVE, which are about the STORES rather than
  //     about whether someone has pasted a URL. See app/lib/appLinks.js.
  //   · there is no 'coming soon' any more. The ruling for this round is that when exactly one
  //     store is live the page offers that one HONESTLY AND WITHOUT APOLOGY, and says nothing
  //     whatever about the other. A reader on an Android phone in launch week does not need a
  //     dimmed badge telling them they are second; they need the page not to waste their tap.
  //
  // The all-missing caption survives, because a section headed 'the reading app' with nothing
  // under it at all is the one state that genuinely reads as broken rather than as quiet.
  const stores = liveStores();
  const appStoreHref = stores.find((s) => s.platform === 'ios')?.href;
  const googlePlayHref = stores.find((s) => s.platform === 'android')?.href;
  const appNote = stores.length ? null : 'coming soon to both stores';

  // Same rule for the socials row: all four missing is one line under the row; a partial state
  // marks the individual entries instead, since a shared line could not say which.
  const liveSocials = SOCIALS.filter((s) => isLive(s.href)).length;
  const socialsAllSoon = liveSocials === 0;

  return (
    <main className="cs-lk">
      <style>{CSS}</style>

      <div className="cs-lk-glow" aria-hidden="true" />

      <div className="cs-lk-inner">
        <header className="cs-lk-head">
          <div className="cs-lk-mark cs-lk-rise" aria-hidden="true" style={{ '--lk-at': AT.mark }}>
            &#10022;
          </div>
          <h1 className="cs-lk-wordmark cs-lk-rise" style={{ '--lk-at': AT.wordmark }}>
            Calvary Scribblings
          </h1>
          <p className="cs-lk-tagline cs-lk-rise" style={{ '--lk-at': AT.tagline }}>
            The Story Island — original fiction, poetry and essays
          </p>
        </header>

        <nav className="cs-lk-stack" aria-label="Calvary Scribblings">
          {EDITION && <StackRow line="is-line" label={linksLine(EDITION)} href={editionHref(EDITION.boardId)} at={AT.edition} />}
          <StackRow
            ornament="&#10022;"
            line="is-fit"
            label="Read on Calvary Scribblings"
            href={LINKS.own.library}
            at={AT.buttons[0]}
          />
          <StackRow
            ornament="&#10086;&#65038;"
            label={BOOKSTORE_LABEL}
            href={LINKS.own.bookstore}
            at={AT.buttons[1]}
          />
          {/* Directly below the Book Store, above the socials (deck §10). It sits with the two
              Calvary Scribblings destinations rather than after Calvary Films, which is a
              different brand on a different domain — the three own-site rows read as a group
              and the external one closes the stack. */}
          <StackRow
            ornament="&#10022;"
            line="is-fit"
            label={MEMBERSHIP_LABEL}
            href={LINKS.own.membership}
            at={AT.buttons[2]}
          />
          <StackRow label="Calvary Films" href={LINKS.own.films} at={AT.buttons[3]} />
        </nav>

        <div className="cs-lk-divider cs-lk-rise" aria-hidden="true" style={{ '--lk-at': AT.divider }}>
          &#10022;
        </div>

        <section className="cs-lk-app" aria-labelledby="cs-lk-app-h">
          <h2 className="cs-lk-app-h cs-lk-rise" id="cs-lk-app-h" style={{ '--lk-at': AT.appHead }}>
            Story Island — the reading app
          </h2>
          {/* ⚠ A STORE THAT IS NOT LIVE RENDERS NO BADGE AT ALL — not a dimmed one. The badge
              is the artwork Apple and Google license for POINTING AT A LIVE LISTING, and a
              greyed-out Play badge over a caption is both a worse reader experience and a
              looser reading of their guidelines than simply not drawing it.
              ⭑ With both flags false this collapses to an empty row under the caption below,
              which is the state the note is written for. */}
          <div className="cs-lk-badges cs-lk-rise" style={{ '--lk-at': AT.badges }}>
            {appStoreHref && (
              <Badge
                href={appStoreHref}
                src="/badges/download-on-the-app-store.svg"
                className="cs-lk-badge-apple"
                alt="Download Story Island on the App Store"
                width="120"
                height="40"
              />
            )}
            {googlePlayHref && (
              <Badge
                href={googlePlayHref}
                src="/badges/google-play-badge.png"
                className="cs-lk-badge-google"
                alt="Get Story Island on Google Play"
                width="646"
                height="250"
              />
            )}
          </div>
          {appNote ? (
            <p className="cs-lk-soon-line cs-lk-rise" style={{ '--lk-at': AT.badges }}>
              {appNote}
            </p>
          ) : null}
        </section>

        <ul className="cs-lk-socials cs-lk-rise" style={{ '--lk-at': AT.socials }}>
          {SOCIALS.map((s) => {
            const name = s.name || `Story Island on ${s.label}`;
            return (
              <li key={s.key}>
                {isLive(s.href) ? (
                  <a
                    className="cs-lk-social"
                    href={s.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={name}
                  >
                    <SocialGlyph icon={s} />
                  </a>
                ) : (
                  <span className="cs-lk-social is-soon" aria-disabled="true">
                    <SocialGlyph icon={s} label={name} />
                    {socialsAllSoon ? null : <span className="cs-lk-soon">soon</span>}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
        {socialsAllSoon ? (
          <p className="cs-lk-soon-line cs-lk-rise" style={{ '--lk-at': AT.socials }}>
            social accounts coming soon
          </p>
        ) : null}

        {/* Under the marks, above the footer — with the socials, not in the stack. It is a
            community channel rather than a product door, which is why it is a line of italic
            prose here instead of a fifth glass button up there beside Membership.

            GUARDED BY isLive() like every other destination on this page: if the invite is ever
            blanked or replaced with a note, this renders NOTHING rather than a dead link. There
            is no 'coming soon' state for it — the group either exists or the line is absent,
            and an unlive invite is a mistake to fix, not a date to announce. */}
        {isLive(LINKS.social.whatsapp) ? (
          <a
            className="cs-lk-group cs-lk-rise"
            href={LINKS.social.whatsapp}
            target="_blank"
            rel="noopener noreferrer"
            style={{ '--lk-at': AT.group }}
          >
            {GROUP_LINE}
          </a>
        ) : null}

        <p className="cs-lk-footer cs-lk-rise" style={{ '--lk-at': AT.footer }}>
          © Calvary Media UK Ltd
        </p>
      </div>
    </main>
  );
}
