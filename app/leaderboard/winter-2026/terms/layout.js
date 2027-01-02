// TITLES-1: the page is a client component, so its metadata is set here. The words, and what this does to the
// pages underneath, are in app/lib/pageWords.js.
import { pageMetadata } from '../../../lib/pageWords';

export const metadata = pageMetadata('/leaderboard/winter-2026/terms');

export default function LeaderboardWinter2026TermsLayout({ children }) {
  return children;
}
