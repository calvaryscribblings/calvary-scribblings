// The night ground, the brand at the top and the one centred column: /gift's page (GIFT-5c), and
// /newsletter/leave's, which is made from the same parts (SHARE-1).
import Link from 'next/link';
import { GIFT_COPY as C } from '../../lib/giftUi';
import { CAPS, MOTION } from '../../lib/giftLook';

export const GROUND_CSS = `
.gr-page { min-height: 100vh; background: #0c0918; color: #e6e0d6; position: relative; overflow: hidden; }
.gr-page::before { content: ''; position: absolute; left: 50%; top: 120px; width: 520px; height: 520px; transform: translateX(-50%); background: radial-gradient(circle, rgba(201,168,76,0.16), rgba(201,168,76,0) 62%); pointer-events: none; }
.gr-page::after { content: ''; position: absolute; left: 50%; bottom: -220px; width: 760px; height: 460px; transform: translateX(-50%); background: radial-gradient(ellipse, rgba(107,47,173,0.28), rgba(107,47,173,0) 65%); pointer-events: none; }
.gr-body { position: relative; z-index: 1; max-width: 460px; margin: 0 auto; padding: 16px 24px 64px; box-sizing: border-box; }
.gr-brand { display: flex; align-items: center; justify-content: center; gap: 8px; min-height: 44px; margin: 0 auto; width: max-content; padding: 0 8px; text-decoration: none; border-radius: 12px; }
.gr-brand:focus-visible { outline: 2px solid #f5f0e8; outline-offset: 3px; }
.gr-next { animation: g-up12 ${MOTION.swap}ms ${MOTION.arrive} both; }
.gr-col { display: flex; flex-direction: column; align-items: center; text-align: center; }
`;

export function Brand() {
  return (
    <Link href="/" className="gr-brand" data-gift-brand>
      {/* eslint-disable-next-line @next/next/no-img-element -- a 24px mark; the export has no image optimiser */}
      <img src="/cs-logo-512-v3.png" alt="" width={24} height={24} style={{ width: 24, height: 24, objectFit: 'contain' }} />
      <span style={{ fontFamily: CAPS, fontWeight: 600, fontSize: 12, letterSpacing: '0.2em', color: '#a8a093' }}>{C.brand}</span>
    </Link>
  );
}
