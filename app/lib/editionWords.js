// WIN-3 — AN OPEN EDITION'S WORDS, AND A LOCKED QUIZ'S (Ikenna's rulings 87–89, 29 Dec 2026). The website draws
// them from here and the app takes them from here (docs/QUIZZES.md §7), so this module names no price, no
// prize and no money: the app may not. Pure. The season and the dates come from the config
// (app/lib/leaderboards.js); nothing here restates one.
//
// A line with a link in it is its parts, { before, link, after }, and the link goes to editionHref(id).
import { PROGRAM_EDITIONS, WINTER_2026 } from './leaderboards.js';

const boardOf = (editionId) => PROGRAM_EDITIONS.find((b) => b.boardId === editionId) || WINTER_2026;
/** "Winter": the season word an edition's lines use, for the edition the server named. */
export const seasonOf = (editionId) => boardOf(editionId).season || WINTER_2026.season;
export const editionHref = (editionId) => `/leaderboard/${editionId}`;

/** "16 January": an edition's last London day. `closesAt` is exclusive. */
export const lastDay = (closesAt) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', day: 'numeric', month: 'long' }).format(closesAt - 1);

/** Ruling 87: the card on a story this reader can't open. */
export const LOCKED_QUIZ_LINE = 'The quiz opens with the story.';

/** Ruling 88: "This quiz counts for the Winter edition, until 16 January." `edition` is { id, closesAt }. */
export const countsLine = (edition) => ({ before: 'This quiz counts for the ', link: `${seasonOf(edition.id)} edition`, after: `, until ${lastDay(edition.closesAt)}.` });

/** Under "Added to your wallet", when one attempt scored for both: "and 40 points for the Winter edition". */
export const alsoScoredLine = (editionId, points) => `and ${points} points for the ${seasonOf(editionId)} edition`;

/** "Your Winter 2026 score: 120 points.": the board page's own line, and the card's. */
export const scoreLine = (editionName) => ({ before: `Your ${editionName} score: `, after: ' points.' });
export const scoreLineFor = (editionId) => scoreLine(boardOf(editionId).edition);

/** "2–16 January", or "28 December – 11 January": an edition's London dates, from its config. */
export function editionDates({ startsAt, endsAt }) {
  const [a, b] = [startsAt, endsAt].map((t) => lastDay(t + 1).split(' '));
  return a[1] === b[1] ? `${a[0]}–${b[0]} ${b[1]}` : `${a.join(' ')} – ${b.join(' ')}`;
}
/** Ruling 92: the links page's first row. */
export const linksLine = (board) => `${board.season} reading edition · ${editionDates(board)}`;
/** Ruling 91: the way into a quiz on the edition's page. */
export const TAKE_A_QUIZ = 'Take a quiz';

/** Ruling 89: /quizzes, over the quizzes a reader who isn't a member can't take yet. Both are the story lock's own words (archiveLock.js). */
export const ARCHIVE_QUIZZES = Object.freeze({ label: 'From the archive', line: 'Earlier stories are open to members.' });
