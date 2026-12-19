// QUIZ-2 — THE WINTER 2026 TERMS, as text. Pure: the terms page prints it, the test reads every line.
// Approved by Ikenna in the founder preview, 19 Dec 2026 (WIN-1; WINTER_2026.termsApproved). Adapted from the Summer 2026 terms
// (app/leaderboard/summer-2026/terms/page.js); the dates, prizes and eligibility come from the config.
import { WINTER_2026, ordinal } from './leaderboards.js';

export const CONTACT_EMAIL = 'contact@calvaryscribblings.co.uk';

/**
 * QUIZ-2.2 — THE PROMOTER'S ADDRESS IS IKENNA'S TO GIVE. Until he gave it, this marker stood where it
 * goes. WIN-1 (19 Dec 2026): Ikenna's address, exactly as he gave it, is PROMOTER_ADDRESS. The marker is
 * kept so tests/quiz/edition-gate.test.mjs can refuse approval if it ever comes back into the terms.
 */
export const PROMOTER_ADDRESS_PLACEHOLDER = '[PROMOTER’S ADDRESS — FOR IKENNA TO ADD BEFORE THE TERMS ARE APPROVED]';
export const PROMOTER_ADDRESS = '1 Grenard Close, Flat 8 Middleton House, London SE15 5GZ';

const NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
  'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];
const daysInWords = (n) => `${NUMBER_WORDS[n] || n} days`;

/** The two lines the app's stores require. On the terms page and the board. */
export const NOT_SPONSORS = Object.freeze([
  'Apple is not a sponsor of, or involved in, this competition.',
  'Google is not a sponsor of, or involved in, this competition.',
]);

/** The terms, paragraph by paragraph. */
export function winterTerms(board = WINTER_2026) {
  const dates = board.windowLabel ? `${board.windowLabel}, London time` : `${daysInWords(board.lengthDays)} from its opening day, London time (the dates are announced before it opens)`;
  const prizes = board.prizes.map((p) => `${ordinal(p.place)} £${p.amount}`).join(' · ');
  return [
    `The ${board.edition} Edition runs ${dates}. Every Calvary Scribblings reader with an account can take part; joining is automatic. One account per reader.`,
    'Prizes are for readers aged 18 or over, in any country.',
    'Only Gold and Platinum members on a monthly or annual plan when the edition closes can win a prize. Day and week passes don’t count. A member who has cancelled but is paid up past the close can win; a member whose payment has failed can’t. Founders, complimentary memberships and test accounts can’t win.',
    'Only quiz points count. Every approved quiz counts, and each one gives you a single edition attempt, including quizzes you took before the edition opened, which then score for the edition only. A comprehension check failed twice uses up that quiz’s edition attempt, with no points.',
    'Answers are marked by the same marker throughout, with no keyword fallback: if an answer can’t be marked, nothing is saved and your attempt isn’t used. If a quiz breaks on our side we may reset it, and your retake then replaces the broken attempt’s edition score.',
    'The board shows only the members who can win; everyone else sees their own score beneath it. Places go by points. If two readers have the same points, the one who reached that score first ranks higher; if they reached it in the same millisecond, the one who began their attempt first. Standings are provisional while the edition runs. At the close each leading reader’s membership is checked and every score is rebuilt from the record of their attempts; accounts found abusing the quizzes are disqualified without appeal.',
    `Prizes: ${prizes}. Winners are contacted through their account email within seven days of the close and paid by bank transfer or an agreed equivalent. If a winner doesn’t respond within fourteen days, the place passes down the board.`,
    'A note on visibility: a member who has opted out of leaderboards stays on this board, without their name, so that the places stay true.',
    `The promoter is Calvary Media UK Ltd, ${PROMOTER_ADDRESS}.`,
  ];
}

