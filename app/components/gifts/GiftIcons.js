// GIFT-5c — ONE ICON FAMILY for the story page's buttons and the gift screens: 24-unit drawings, 1.5
// stroke, round caps and joins, currentColor, 16px unless asked. No emoji, no text glyphs (the house rule
// since R39). `draw` strokes a path in (the ready ring, the accepted tick), through the motion module.

const Svg = ({ size = 16, stroke = 1.5, children, fill = 'none', label }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill={fill} stroke="currentColor" strokeWidth={stroke}
    strokeLinecap="round" strokeLinejoin="round" aria-hidden={label ? undefined : 'true'} role={label ? 'img' : undefined}
    aria-label={label} focusable="false">{children}</svg>
);
const drawn = (draw, delay = 0) => (draw ? { className: 'g-draw', pathLength: 1, style: { animationDelay: `${delay}ms` } } : {});

export const GiftIcon = ({ size, stroke, draw = false }) => (
  <Svg size={size} stroke={stroke}>
    <path {...drawn(draw)} d="M4.5 10.5h15v9.5h-15z" />
    <path {...drawn(draw, 60)} d="M3.5 7.5h17v3h-17z" />
    <path {...drawn(draw, 120)} d="M12 7.5v12.5" />
    <path {...drawn(draw, 180)} d="M12 7.5c-1.6-3-5.2-3.4-5.2-1.1 0 1.1 2.6 1.1 5.2 1.1z M12 7.5c1.6-3 5.2-3.4 5.2-1.1 0 1.1-2.6 1.1-5.2 1.1z" />
  </Svg>
);
export const BookmarkIcon = ({ size, filled = false }) => (
  <Svg size={size} fill={filled ? 'currentColor' : 'none'}><path d="M7 4.5h10v15.5l-5-3.6-5 3.6z" /></Svg>
);
export const OpenBookIcon = ({ size }) => (
  <Svg size={size}><path d="M12 7c-1.8-1.4-4.4-2-7.5-2v12.5c3.1 0 5.7.6 7.5 2 1.8-1.4 4.4-2 7.5-2V5c-3.1 0-5.7.6-7.5 2z M12 7v12.5" /></Svg>
);
export const ShareIcon = ({ size }) => (
  <Svg size={size}><path d="M12 15V4 M8 8l4-4 4 4 M6 11.5v7.5h12v-7.5" /></Svg>
);
export const TickIcon = ({ size, stroke = 1.8, draw = false }) => (
  <Svg size={size} stroke={stroke}><path {...drawn(draw)} d="M5 12.5l4.5 4.5L19 7.5" /></Svg>
);
export const WifiOffIcon = ({ size }) => (
  <Svg size={size}><path d="M3 3l18 18 M8.5 16.4a5 5 0 0 1 7 0 M5 12.9a10 10 0 0 1 4.2-2.6 M14.6 10.4a10 10 0 0 1 4.4 2.5 M2 9.3a15 15 0 0 1 4.4-2.9 M10.8 5.5A15 15 0 0 1 22 9.3 M12 20h.01" /></Svg>
);
export const AlertIcon = ({ size = 18 }) => (
  <Svg size={size}><circle cx="12" cy="12" r="9" /><path d="M12 7.5v5.5 M12 16.5h.01" /></Svg>
);
export const CloseIcon = ({ size = 18 }) => (
  <Svg size={size} stroke={1.6}><path d="M6 6l12 12M18 6L6 18" /></Svg>
);
/** A turning ring, in an icon's place while something is in flight. */
export const TurningRing = ({ size = 16 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false" className="g-turning sp-turning">
    <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeOpacity="0.25" strokeWidth="1.5" />
    <path d="M12 3.5a8.5 8.5 0 0 1 8.5 8.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
  </svg>
);
