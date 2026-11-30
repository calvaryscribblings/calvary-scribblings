'use client';

// The Winter 2026 Edition board (QUIZ-2). A literal route segment, like summer-2026: all the work is
// in EditionBoard, all the configuration in app/lib/leaderboards.js. Until WINTER_2026.opensAt is set
// it shows readers nothing about the edition; founders see a preview.

import EditionBoard from '../../components/EditionBoard';
import { WINTER_2026 } from '../../lib/leaderboards';

export default function WinterEditionBoardPage() {
  return <EditionBoard board={WINTER_2026} />;
}
