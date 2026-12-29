'use client';
// WIN-3 (ruling 89): Home's banner, in its own file, on Home and at the top of /quizzes. `reveal` is Home's
// scroll entrance and `inset` its side margin; /quizzes uses neither.
//
// Contest banner for the seasonal board. Renders from a week before the window
// opens until a fortnight after it closes, then disappears on its own — no
// deploy needed to take it down. Pure config read, no network.
//
// R34a — THE THIRD BANNER. R34 replaced `open ? 'Now on' : 'Starts 1 August'`
// with a phase word from one place, and rewired the two banners its guard knew
// about. This one it never saw: the guard censused a typed list of two paths and
// the defect was in the third, so it reported clean for a fortnight while the
// site's landing surface said STARTS 1 AUGUST over a closed and certified board.
// Nothing here spells a phase word or a date any more — the chip, the call to
// action and the window line all come from app/lib/leaderboards.js.
//
// R34b — AND IT IS AN ENTRY POINT, the shape the other two banners and the app
// already ship. The whole card used to be one anchor to the board, so the home
// feed — the landing surface, and for most readers the only page they see —
// offered no route at all to what the programme IS. Now the card body goes to
// /reading-program and a separate pill goes to the board.
//
// TWO ANCHORS, NOT ONE, and that is forced: an <a> inside an <a> is invalid HTML,
// so the gold rectangle is a container and the two destinations are siblings
// inside it. The phase-aware verb rides the PILL rather than the card, because it
// describes the board — "See the results" pointing at an explainer would be the
// same class of lie as "See the prizes" pointing at a closed one.
//
// QUIZ-2: THE BANNER FOLLOWS THE EDITION IN VIEW (useProgramEdition), which replaced the
// hand-flipped SHOW_SUMMER_2026_BUTTON. Between editions, and while the next one has no dates, there
// is no banner at all; a past edition's board stays two taps away (card to /reading-program, then
// its link under Editions), and tests/leaderboard/program.test.mjs asserts that second tap.
import { prizePool, programStatusLabel, programBoardCta, PROGRAM_DETAILS_HREF } from '../lib/leaderboards';
import { useProgramEdition } from '../lib/useContestPhase';
import { BODY, kickerStyle, sectionTitleStyle, seeAllStyle, seeAllChevron } from './libraryShelf';

export default function ProgramBanner({ reveal = false, inset = true }) {
  const { board, visible, phase } = useProgramEdition();
  if (!board || !visible) return null;
  const status = programStatusLabel(phase);
  const pool = prizePool(board);

  return (
    <section style={{ padding: inset ? '0.75rem 0' : 0 }}>
      <div data-program-banner data-reveal={reveal ? 'up' : undefined} style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        gap: 14, flexWrap: 'wrap',
        margin: inset ? '0 4%' : 0, padding: '1.05rem 1.25rem', borderRadius: 14,
        border: '1px solid rgba(201,168,76,0.3)',
        background: 'linear-gradient(135deg, rgba(201,164,76,0.10), rgba(107,47,173,0.07))',
      }}>
        {/* The card — what the programme IS. Survives the switch. */}
        <a data-program-about href={PROGRAM_DETAILS_HREF} style={{
          display: 'block', textDecoration: 'none', minWidth: 0, flex: '1 1 260px',
        }}>
          {status && (
            <span data-program-status style={{ ...kickerStyle, marginBottom: 4 }}>
              {status}
            </span>
          )}
          <h3 style={{ ...sectionTitleStyle, fontSize: '1.35rem' }}>{board.title}</h3>
          <p style={{ fontFamily: BODY, fontSize: '0.92rem', color: 'rgba(245,240,232,0.55)', margin: '6px 0 0', lineHeight: 1.5 }}>
            {board.prizes.length} prize places · £{pool} total · {board.windowLabel}
          </p>
          <span style={{ fontFamily: BODY, fontSize: '0.82rem', color: '#a78bfa', fontWeight: 600, display: 'inline-block', marginTop: 8 }}>
            How it works →
          </span>
        </a>

        {/* The pill — this edition's standings, while it is in view. */}
        {(
          <a data-edition-button href={`/leaderboard/${board.boardId}`} style={{ ...seeAllStyle, flexShrink: 0 }}>
            {programBoardCta(phase)}{seeAllChevron}
          </a>
        )}
      </div>
    </section>
  );
}
