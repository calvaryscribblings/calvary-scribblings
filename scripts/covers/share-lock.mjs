// THE SHARED-LINK PICTURE'S OWN DESIGN LOCK (SHARE-1). The same idea as design-lock.mjs, for share-card.mjs:
// frozen, invented records are drawn and hashed, and on-publish.mjs draws no picture while a hash differs
// from SHARE-LOCK.json. Covers and releases carry on; the run says so and ends red.
//
//   node scripts/covers/share-lock.mjs            # check
//   node scripts/covers/share-lock.mjs --write    # approve a design change (raise CARD_VERSION first)
//
// The cover in a probe is a flat stand-in, and the hash is of the pixels: neither sharp nor the JPEG encoder
// is in it, so a runner with another processor gets the same answer.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCanvas } from '@napi-rs/canvas';
import { CARD, CARD_VERSION, drawShareCard } from './share-card.mjs';
import { sha } from './store.mjs';

export const SHARE_LOCK_FILE = resolve(dirname(fileURLToPath(import.meta.url)), 'SHARE-LOCK.json');

const base = { title: 'The Invented Tale', author: 'Ada Fixture', category: 'short' };
const fill = (n) => Array.from({ length: n }, () => 'tide').join(' ');
export const SHARE_PROBES = Object.freeze({
  // every livery
  ...Object.fromEntries(['short', 'poetry', 'flash', 'inspiring', 'news'].map((category) => [`livery-${category}`, { ...base, category, quote: 'The tide keeps what the town forgets.' }])),
  // every quote size
  'quote-76': { ...base, quote: 'The sea came in.' },
  'quote-68': { ...base, quote: `${fill(15)}.` },
  'quote-60': { ...base, quote: `${fill(20)}.` },
  'quote-52': { ...base, quote: `${fill(30)}.` },
  'quote-46': { ...base, quote: `${fill(38)}.` },
  'quote-42': { ...base, quote: `${fill(47)}.` },
  // every title size, for a story with no quote or one too long
  'title-104': { ...base, title: 'Harbour' },
  'title-88': { ...base, title: 'What the Harbour Kept' },
  'title-74': { ...base, title: 'A Lighthouse at the Edge of the Winter Sea' },
  'title-62': { ...base, title: 'What the Harbour Kept for the Winter and Who Came to Ask' },
  'title-52': { ...base, title: 'What the Harbour Kept for the Winter and Who Came to Ask for It on the Last Day' },
  'quote-too-long': { ...base, quote: fill(120) },
  // its marks, its breaks, its writer
  'marks-straight': { ...base, quote: '"I don\'t know," she said. "I never did, and I \'ve stopped asking."' },
  'marks-own': { ...base, quote: '“Leave it,” he said.' },
  'f-before-a-mark': { ...base, quote: 'The tide keeps the reef to itself' },
  'dash-tied': { ...base, quote: 'The harbour waited — assuming the boats would come home.' },
  'writer-long': { ...base, author: 'Anne-Marie Fixture-Montgomery of the Invented Isles', quote: 'The sea came in.' },
  'writer-accents': { ...base, title: 'Àkúdáàya', author: 'Céline Adékúnlé', quote: 'Ẹ káàárọ̀, said the sea.' },
  'writer-none': { ...base, author: '', quote: 'The sea came in.' },
});

function standIn() {
  const c = createCanvas(CARD.cover.w, CARD.cover.h), x = c.getContext('2d');
  x.fillStyle = '#5a5a5a'; x.fillRect(0, 0, CARD.cover.w, CARD.cover.h);
  return c;
}
export function drawProbes() {
  const cover = standIn(), out = {};
  for (const [name, story] of Object.entries(SHARE_PROBES)) {
    const { canvas, plan } = drawShareCard(story, cover);
    out[name] = { size: `${plan.kind} ${plan.size}`, sha: sha(Buffer.from(canvas.getContext('2d').getImageData(0, 0, CARD.w, CARD.h).data.buffer)) };
  }
  return out;
}
export const readShareLock = () => JSON.parse(readFileSync(SHARE_LOCK_FILE, 'utf8'));

/** → { ok, moved: [names], version: { lock, now } } */
export function checkShareLock(lock = readShareLock()) {
  const now = drawProbes();
  const moved = [...new Set([...Object.keys(now), ...Object.keys(lock.probes)])].filter((k) => now[k]?.sha !== lock.probes[k]?.sha);
  return { ok: !moved.length && lock.version === CARD_VERSION, moved, version: { lock: lock.version, now: CARD_VERSION }, now };
}
/** The lock to record, or a refusal: a probe that moved needs a higher CARD_VERSION, or nothing would be redrawn. */
export function nextShareLock(lock, now, version = CARD_VERSION) {
  const moved = lock ? Object.keys(lock.probes).filter((k) => now[k] && now[k].sha !== lock.probes[k].sha) : [];
  if (moved.length && version <= lock.version) throw new Error(`${moved.length} probe(s) moved: raise CARD_VERSION in share-card.mjs above ${lock.version}, then record the lock`);
  return { version, probes: now };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  if (process.argv.includes('--write')) {
    let lock = null;
    try { lock = readShareLock(); } catch { /* the first one */ }
    const next = nextShareLock(lock, drawProbes());
    writeFileSync(SHARE_LOCK_FILE, `${JSON.stringify(next, null, 2)}\n`);
    console.log(`wrote ${Object.keys(next.probes).length} probes, version ${next.version}`);
  } else {
    const r = checkShareLock();
    if (r.ok) console.log(`share lock OK — ${Object.keys(r.now).length} probes unchanged`);
    else { console.error(`the shared-link picture no longer matches SHARE-LOCK.json: ${r.moved.join(', ') || `version ${r.version.lock} → ${r.version.now}`}`); process.exit(3); }
  }
}
