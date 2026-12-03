// Contest board configuration.
//
// One entry per board. The board component (R1) takes a config object as props
// — boardId, window, prizes, copy — so a new board is an entry here plus a
// route file, not new component work. The weekly board is a config call away:
// add a WEEKLY entry with kind 'weekly' and a Monday 00:00 London window, and
// point a route at it.
//
// Data for every board lives under leaderboards/{boardId} in RTDB:
//   snapshot/{uid} = { points, reads }   opening baseline (absent ⇒ 0/0)
//   final/{uid}    = { points, reads }   closing capture
//   startedAt / closedAt                 ms epoch of each capture
//
// Captured by scripts/leaderboard-snapshot.mjs — see that file for the timing
// discipline and for why `reads` is readCount rather than a readStories count.

// R34 — THE PROGRAM AND ITS EDITIONS.
//
// The program is THE SEASONAL READING PROGRAM. It runs every spring, summer,
// autumn and winter, and each run is an EDITION with its own board, its own
// window and its own certified result. "Summer Reading Program" was the name of
// the first edition mistaken for the name of the thing.
//
// So the name lives here, once, as PROGRAM_NAME, and a board carries an
// `edition` instead of a title. A board that named itself would drift from the
// programme the moment a second edition existed.
//
// What is fixed about the programme is written on PROGRAM_DETAILS_HREF and is
// deliberately short: it is seasonal, and the pool is £100. Nothing here encodes
// a schedule, a season length or a start date beyond the edition actually
// configured below — see app/reading-program/page.js for why.
export const PROGRAM_NAME = 'The Seasonal Reading Program';

// THE POOL IS £100. Ikenna's ruling, 3 Sept 2026: alongside "it is seasonal",
// this is the ONLY thing fixed about the programme. It is a property of the
// programme, not of a board — a future edition may split £100 across a
// different number of places, and the total still has to be £100.
//
// It is stated here rather than derived from SUMMER_2026.prizes because
// deriving it would make one edition's prize table the definition of the
// programme's promise, which is backwards. tests/leaderboard/program.test.mjs
// asserts the two agree, so a board whose places do not sum to the pool fails
// the suite rather than quietly rewriting the promise.
export const PROGRAM_PRIZE_POOL = 100;
export const PROGRAM_CURRENCY = 'GBP';

// How an edition works — the page a reader lands on from the banner. Editions
// come and go; this page is the constant.
export const PROGRAM_DETAILS_HREF = '/reading-program';

// ── THE EDITION BUTTON ──────────────────────────────────────────────────────
// Until QUIZ-2 the Summer 2026 button beside the programme banner was SHOW_SUMMER_2026_BUTTON, a
// hand-flipped boolean naming one edition. It is gone. Every banner now points at the edition IN
// VIEW (editionInView below, useProgramEdition in app/lib/useContestPhase.js): the dated edition
// whose lead-in, window or tail holds now, or nothing. A past board is never taken down: every
// dated board stays reachable from /reading-program, and keeps its route file, config and terms.

// The Summer 2026 edition — the board this contest inaugurated.
//
// Window is Europe/London wall-clock: 1 Aug 00:00:00 through 31 Aug 23:59:59.999,
// which is BST (UTC+1) for the whole month. Stored as epoch ms so no client-side
// timezone maths is needed to decide whether the contest is open.
export const SUMMER_2026 = {
  boardId: 'summer-2026',
  kind: 'seasonal',

  // `title` is the PROGRAMME's name and is shared by every edition; `edition`
  // is what distinguishes this board from the next one.
  title: PROGRAM_NAME,
  edition: 'Summer 2026',
  kicker: 'SUMMER 2026 EDITION',
  // Tense-neutral on purpose: this line renders above the board while the
  // edition is open AND for as long as the certified result stands, so a blurb
  // written in either tense goes wrong on one side of the close.
  blurb: 'Read, take quizzes, comment — every Scribble earned inside the window counts toward your place.',

  // 2026-08-01T00:00:00+01:00 → 2026-08-31T23:59:59.999+01:00
  startsAt: 1785538800000,
  endsAt:   1788217199999,
  timeZone: 'Europe/London',
  windowLabel: '1 – 31 August 2026',

  // Thirteen places. Amounts are prize units in `currency`.
  prizes: [
    { place: 1,  amount: 25 },
    { place: 2,  amount: 15 },
    { place: 3,  amount: 10 },
    { place: 4,  amount: 5 },
    { place: 5,  amount: 5 },
    { place: 6,  amount: 5 },
    { place: 7,  amount: 5 },
    { place: 8,  amount: 5 },
    { place: 9,  amount: 5 },
    { place: 10, amount: 5 },
    { place: 11, amount: 5 },
    { place: 12, amount: 5 },
    { place: 13, amount: 5 },
  ],
  currency: 'GBP',

  // Optional. Boards without published terms simply omit it and the board
  // renders no terms line.
  termsHref: '/leaderboard/summer-2026/terms',

  // points/{uid}/total is open to any signed-in user's own writes, so the live
  // delta is a display, not a result. Places are certified by the recompute at
  // the window boundaries (R2). The board must say so.
  provisional: true,
  // QUIZ-2.2: the gate every edition passes (editionLive below). Summer's terms were published with it.
  termsApproved: true,
};

// ── QUIZ-2: THE WINTER 2026 EDITION ─────────────────────────────────────────
//
// Ikenna's rulings (29 Nov 2026): Winter 2026 Edition; two weeks from opening day; every approved
// quiz counts, one fresh edition attempt each; quiz points only; ties to whoever reached the score
// first, the same millisecond to the earlier attempt; £50 / £30 / £20 to the top three, named on
// the website only; only Gold or Platinum members on a monthly or annual plan when the edition
// closes can win (passes don't count; cancelled-but-paid-up past the close does; a failed payment
// doesn't; founders, comped memberships and test accounts are excluded); the board shows only
// readers who can win, and everyone else sees their own score beneath it.
//
// ⭑ QUIZ-2.2 — THE DATES ARE SET, AND THE SWITCH IS `termsApproved`. Ikenna's dates (3 Dec 2026):
// opens Saturday 2 January 2027 at 00:00 London, and Saturday 16 January is its last day, so it
// closes as Sunday 17 January begins: `opensAt` below, and `lengthDays: 15` (London days, so a
// clock change inside an edition never moves its close). The close is derived from the two, so it
// can never disagree with the opening. Everything reads this entry; nothing restates a date.
//
// AN EDITION IS ON ONLY WHEN IT IS DATED AND ITS TERMS ARE APPROVED: editionLive(), below, is the
// one derivation. Until Ikenna has read the terms in the founder preview and `termsApproved` is
// set, it is in view nowhere, the endpoint scores nothing for it (QUIZ_EDITIONS is empty), the
// board and close jobs stand down, editions.json lists nothing, and its board and terms pages show
// readers nothing. The founder preview shows it at its real dates (app/lib/editionPreviewPolicy.js).
//
// The rule itself is app/lib/editionEligibility.js; `eligibility` here is its parameters, so the
// terms page, the board and the close print and apply the same thing.

/** Epoch ms of 00:00 Europe/London on a calendar date (month 1–12), whatever the clocks are doing. */
export function londonMidnight(year, month, day) {
  const guess = Date.UTC(year, month - 1, day);
  const at = (ms) => {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' })
      .formatToParts(new Date(ms)).filter((x) => x.type !== 'literal').map((x) => [x.type, Number(x.value)]));
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - ms;   // London's offset at `ms`
  };
  let ms = guess - at(guess);
  ms = guess - at(ms);
  return ms;
}

const londonParts = (ms) => Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: 'long', day: 'numeric' })
  .formatToParts(new Date(ms)).filter((x) => x.type !== 'literal').map((x) => [x.type, x.value]));

/** "1 – 14 December 2026": the window's London calendar days, inclusive. */
export function londonWindowLabel(startsAt, endsAt) {
  const a = londonParts(startsAt);
  const b = londonParts(endsAt);
  if (a.year !== b.year) return `${a.day} ${a.month} ${a.year} – ${b.day} ${b.month} ${b.year}`;
  if (a.month !== b.month) return `${a.day} ${a.month} – ${b.day} ${b.month} ${b.year}`;
  return `${a.day} – ${b.day} ${b.month} ${b.year}`;
}

/**
 * A quiz edition from its opening day and its length in London days (`lengthDays`, a field of the
 * entry). `opensAt` null = undated. The window is [startsAt, endsAt], endsAt inclusive (the summer
 * board's convention); the quiz endpoint's is [opensAt, closesAt).
 */
export function quizEdition({ opensAt, ...rest }) {
  if (!Number.isInteger(rest.lengthDays) || rest.lengthDays < 1) throw new Error('quizEdition: lengthDays must be a whole number of London days, 1 or more');
  if (opensAt === null || opensAt === undefined) return { ...rest, opensAt: null, startsAt: null, endsAt: null, windowLabel: null };
  if (!Number.isFinite(opensAt)) throw new Error('quizEdition: opensAt must be epoch ms or null');
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: 'numeric', day: 'numeric' })
    .formatToParts(new Date(opensAt)).filter((x) => x.type !== 'literal').map((x) => [x.type, Number(x.value)]));
  if (londonMidnight(p.year, p.month, p.day) !== opensAt) throw new Error('quizEdition: opensAt must be 00:00 London (midnight) on opening day');
  const closesAt = londonMidnight(p.year, p.month, p.day + rest.lengthDays);
  return { ...rest, opensAt, startsAt: opensAt, endsAt: closesAt - 1, windowLabel: londonWindowLabel(opensAt, closesAt - 1) };
}

export const WINTER_2026 = quizEdition({
  boardId: 'winter-2026',
  kind: 'quiz-edition',
  title: PROGRAM_NAME,
  edition: 'Winter 2026',
  season: 'Winter',
  kicker: 'WINTER 2026 EDITION',
  blurb: 'Every approved quiz counts, once each, for this edition. Quiz points only.',

  // Ikenna's dates (QUIZ-2.2): 00:00 London on Saturday 2 January 2027, for fifteen London days,
  // so the 16th is the last day and it closes as Sunday 17 January begins.
  opensAt: londonMidnight(2027, 1, 2),
  lengthDays: 15,
  timeZone: 'Europe/London',

  prizes: [
    { place: 1, amount: 50 },
    { place: 2, amount: 30 },
    { place: 3, amount: 20 },
  ],
  currency: 'GBP',

  // Who can win: app/lib/editionEligibility.js applies these, at the close (and, during the
  // edition, as things stand). Day and week passes never count.
  eligibility: { tiers: ['gold', 'platinum'], intervals: ['monthly', 'annual'] },

  termsHref: '/leaderboard/winter-2026/terms',
  // ⭑ THE SWITCH. The terms are a DRAFT until Ikenna has read them in the founder preview. While
  // false the edition is off everywhere (editionLive). Setting it is its own round: docs/QUIZZES.md §7a.
  termsApproved: false,
  provisional: true,
});

/** Every edition of the programme, oldest first. */
export const PROGRAM_EDITIONS = Object.freeze([SUMMER_2026, WINTER_2026]);

export const isDated = (b) => !!b && Number.isFinite(b.startsAt) && Number.isFinite(b.endsAt);

/**
 * ⭑ QUIZ-2.2 — IS THIS EDITION ON? Dated AND its terms approved. The ONE derivation: the banners
 * (editionInView), the endpoint and the founders' reset (QUIZ_EDITIONS), the board and close jobs
 * (the same list), editions.json, the board page and the Reading Program entry all ask this, and
 * nothing else decides from the dates alone.
 */
export const editionLive = (b) => isDated(b) && b.termsApproved === true;

/** How long before the opening, and after the close, the website shows an edition (days of 24h). */
export const SHOW_LEAD_IN_DAYS = 7;
export const SHOW_TAIL_DAYS = 14;

/**
 * The edition a banner should point at, at `now`: the latest LIVE edition whose lead-in, window or
 * tail holds now. Null between editions, and while the next one is undated or unapproved: no chip,
 * no button. Shown from opensAt − 7 days to closesAt + 14 days, the end exclusive (editions.json's
 * showFrom and showUntil are exactly these).
 */
export function editionInView(now, editions = PROGRAM_EDITIONS, leadInDays = SHOW_LEAD_IN_DAYS, tailDays = SHOW_TAIL_DAYS) {
  const DAY_MS = 86400000;
  let best = null;
  for (const b of editions) {
    if (!editionLive(b)) continue;
    if (now < b.startsAt - leadInDays * DAY_MS || now > b.endsAt + tailDays * DAY_MS) continue;
    if (!best || b.startsAt > best.startsAt) best = b;
  }
  return best;
}

export const BOARDS = { [SUMMER_2026.boardId]: SUMMER_2026, [WINTER_2026.boardId]: WINTER_2026 };

export function getBoard(boardId) {
  return BOARDS[boardId] ?? null;
}

// Total prize pool, derived rather than restated so it cannot drift from the array.
export function prizePool(board) {
  return board.prizes.reduce((sum, p) => sum + p.amount, 0);
}

export function prizeForPlace(board, place) {
  return board.prizes.find((p) => p.place === place) ?? null;
}

// Collapse runs of consecutive places paying the same amount into one band.
// Thirteen places where ten of them pay £5 is ten identical tiles — on a phone
// that is seven rows of chrome between the reader and the actual standings.
// Bands render as "4th – 13th · £5 each" instead. Fully general: a board with
// thirteen distinct amounts produces thirteen bands and nothing is collapsed.
export function prizeBands(board) {
  const bands = [];
  for (const p of board.prizes) {
    const last = bands[bands.length - 1];
    if (last && last.amount === p.amount && last.to === p.place - 1) last.to = p.place;
    else bands.push({ from: p.place, to: p.place, amount: p.amount });
  }
  return bands;
}

// The one word a programme banner says about where the current edition stands.
//
// R34 shipped this as a helper rather than a ternary at each banner because the
// bug it replaces was a ternary at each banner: `open ? 'Now on' : 'Starts 1
// August'` in two files, both of which went on saying "Starts 1 August" for the
// fortnight AFTER the edition closed. Two copies of a decision are two chances
// to get it wrong, and both took it.
//
// `phase` comes from useContestPhase and is 'hidden' | 'pre' | 'open' | 'closed'.
// 'hidden' returns null: it is both the prerender snapshot and the state between
// editions, and there is no honest word that covers a static build's guess about
// the clock. The banner renders without a chip in that case rather than printing
// something it cannot know.
export function programStatusLabel(phase) {
  if (phase === 'open')   return 'Now on';
  if (phase === 'closed') return 'Closed';
  if (phase === 'pre')    return 'Opening soon';
  return null;
}

// The banner's own call to action, which is a phase word wearing a verb.
//
// R34a — the home feed's banner was the THIRD copy of the R34 defect, and it had
// it twice: `open ? 'NOW ON' : 'STARTS 1 AUGUST'` on the chip and
// `open ? 'View standings' : 'See the prizes'` underneath it. The second is the
// worse of the two, because a chip that is merely stale reads as a mistake while
// "See the prizes" over a certified board reads as an invitation to prizes that
// were paid a fortnight ago. Both come from here now, for the same reason the
// chip does: a decision written out at each banner is a decision each banner can
// get wrong on its own.
//
// 'hidden' cannot render on any current banner (they all return null when the
// phase is not visible), but it is answered rather than left to fall through —
// the whole point of switching on `phase` is that every case has a word.
export function programBoardCta(phase) {
  if (phase === 'open')   return 'View standings';
  if (phase === 'closed') return 'See the results';
  if (phase === 'pre')    return 'See the prizes';
  return 'View the board';
}

const ORDINALS = ['0th', '1st', '2nd', '3rd'];
export function ordinal(n) {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  return ORDINALS[n % 10] ? `${n}${ORDINALS[n % 10].slice(1)}` : `${n}th`;
}
