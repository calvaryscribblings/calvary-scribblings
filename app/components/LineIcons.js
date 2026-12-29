// WIN-4 — the readers' pages' line icons, where emoji stood (Ikenna's rule of 4 September: drawn icons, no
// emoji). One size, 16, and one stroke, 1.7: LockIcon's (seriesNotes/Parts.js), so a padlock beside any of
// these is the same hand. They take the colour of the words they stand with.
const SIZE = 16;
const line = (d) => function LineIcon({ size = SIZE, color = 'currentColor' }) {
  return (
    <svg data-line-icon="" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke={color} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
      <path d={d} />
    </svg>
  );
};

export const BookIcon = line('M12 7c-2.4-1.6-5.2-2-8.5-1.6v12.4c3.3-.4 6.1 0 8.5 1.6 2.4-1.6 5.2-2 8.5-1.6V5.4C17.2 5 14.4 5.4 12 7zM12 7v12.4');
export const BubbleIcon = line('M4 5h16v11H11l-5 4v-4H4z');
export const PenIcon = line('M4 20l1.2-4.4L16.4 4.4a1.9 1.9 0 0 1 2.7 0l.5.5a1.9 1.9 0 0 1 0 2.7L8.4 18.8zM14.4 6.4l3.2 3.2');
export const QuizIcon = line('M5 3.5h14v17H5zM8.5 9l1.3 1.3L12 8M14 9.2h2M8.5 15l1.3 1.3L12 14M14 15.2h2');
export const HourglassIcon = line('M6.5 3.5h11M6.5 20.5h11M8 3.5v3.2c0 2.2 4 3.4 4 5.3s-4 3.1-4 5.3v3.2M16 3.5v3.2c0 2.2-4 3.4-4 5.3s4 3.1 4 5.3v3.2');

/** getStreakDisplay's `icon`, drawn. */
export const StreakIcon = ({ name }) => (name === 'hourglass' ? <HourglassIcon /> : <BookIcon />);
