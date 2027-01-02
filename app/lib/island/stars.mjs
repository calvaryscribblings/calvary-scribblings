// The stars over the island: one for the winner of every edition, and the brightest for Fifty to One.
// A star names its edition, never the reader who won it, so nothing here has to change if an account closes.
//
// Each star says what is true on the day. `won` is set at build time, once the edition's final board
// exists (leaderboards/<id>/final), and then the star is lit and says what `gold` says.
// The Quill has twelve points. They are taken in this order: a, b, c, d, tip, u1, u2, u3, l1, l2, l3; `nib` is Fifty to One's.

const WINTER_CLOSES = 1800144000000;             // 00:00 on Sunday 17 January 2027, London
const FTO_WINNER = Date.UTC(2027, 3, 7, 23);     // 00:00 on Thursday 8 April 2027, London (British Summer Time)

export const STARS = [
  {
    at: 'a', id: 'summer-2026', name: 'Summer 2026', href: '/leaderboard/summer-2026', cta: 'See the board',
    gold: { sub: 'the first star', title: 'The first star', line: 'It belongs to the winner of the Summer 2026 Edition.' },
    states: [{ sub: 'the first star', title: 'The first star', line: 'It belongs to the winner of the Summer 2026 Edition.' }],
  },
  {
    at: 'b', id: 'winter-2026', name: 'Winter 2026', href: '/leaderboard/winter-2026', cta: 'See the board', next: 1,
    gold: { sub: 'the second star', title: 'The second star', line: 'It belongs to the winner of the Winter 2026 Edition.' },
    states: [
      { until: WINTER_CLOSES, sub: 'waiting for its winner', title: 'The next star', line: 'It goes to the winner of the Winter 2026 Edition, on until 16 January.' },
      { sub: 'its winner is on the way', title: 'The next star', line: 'The Winter 2026 Edition has closed. Its winner’s star is on the way.' },
    ],
  },
  {
    at: 'nib', id: 'fifty-to-one', name: 'Fifty to One', href: '/fifty-to-one', cta: 'See the competition', side: 'below',
    gold: { sub: 'the brightest star', title: 'The brightest star', line: 'It belongs to the winner of Fifty to One.' },
    states: [
      { until: FTO_WINNER, sub: 'to be named on 8 April', title: 'The brightest star', line: 'Kept for the winner of Fifty to One, to be named on 8 April 2027.' },
      { sub: 'its winner has been named', title: 'The brightest star', line: 'Kept for the winner of Fifty to One. The competition’s page says who.' },
    ],
  },
];
