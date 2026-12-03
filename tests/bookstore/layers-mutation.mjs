// GREEN-1 — THE LAYER RATCHET, RED ON A REAL REGRESSION.
//
//   node tests/bookstore/layers-mutation.mjs     (starts the emulators and `next dev` per mutant)
//
// Each mutant adds a real promoted element to BoundBook's own CSS, the way a careless round
// would, and runs the ratchet (tests/bookstore/layers.spec.mjs). The ratchet must go RED. The
// unmutated suite must be GREEN first. BoundBook.js is copied aside and back (in a finally and on
// SIGINT), never `git stash` (CLAUDE.md, "Parallel workers"); an anchor that no longer occurs
// exactly once fails this script.
import { readFileSync, writeFileSync, copyFileSync, unlinkSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FILE = join(root, 'app/bookstore/components/BoundBook.js');
const BAK = `${FILE}.layers-mutation-backup`;
const SUITE = ['npm', ['run', 'test:layers']];

// [name, anchor, replacement]
const MUTANTS = [
  ['will-change on the sheen (one per board)', '.bb-sheen{position:absolute;inset:0;pointer-events:none;', '.bb-sheen{position:absolute;inset:0;pointer-events:none;will-change:transform;'],
  ['will-change on the cover image itself', "objectFit: 'cover' }}", "objectFit: 'cover', willChange: 'transform' }}"],
  // NOT MUTANTS, measured: will-change on .bb-foreedge (translateZ(-7px) in the preserve-3d board)
  // or on .bb-shadow (filter:blur) leaves the count at 8 per book. Both are already their own
  // layer, so neither edit is a layer regression and the ratchet is right not to move.
  ['will-change on the spine (front and back)', '.bb-spine{position:absolute;', '.bb-spine{will-change:opacity;position:absolute;'],
];

function restore() { if (existsSync(BAK)) { copyFileSync(BAK, FILE); unlinkSync(BAK); } }
process.on('SIGINT', () => { restore(); process.exit(130); });
const run = () => spawnSync(SUITE[0], SUITE[1], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const counts = (r) => [...String(r.stdout).matchAll(/\[layers\] 1280 laptop · 8 books: [^\n]*/g)].map((m) => m[0]).slice(-1)[0] || '(no measurement printed)';

const base = run();
if (base.status !== 0) { console.error('The unmutated ratchet is not green — fix that first.\n' + String(base.stdout).slice(-3000)); process.exit(1); }
console.log(`green     unmutated  ${counts(base)}`);

const src = readFileSync(FILE, 'utf8');
let killed = 0; const survivors = []; const broken = [];
try {
  for (const [name, from, to] of MUTANTS) {
    const n = src.split(from).length - 1;
    if (n !== 1) { broken.push(`${name}: anchor occurs ${n} times`); continue; }
    copyFileSync(FILE, BAK);
    try {
      writeFileSync(FILE, src.replace(from, to));
      const r = run();
      if (r.status === 0) survivors.push(name); else killed++;
      console.log(`${r.status === 0 ? 'SURVIVED' : 'killed  '}  ${name}  ${counts(r)}`);
    } finally { restore(); }
  }
} finally { restore(); }
console.log(`\n${killed} of ${MUTANTS.length} mutants killed.`);
if (broken.length) console.error(`Broken anchors:\n  ${broken.join('\n  ')}`);
if (survivors.length) console.error(`Survivors:\n  ${survivors.join('\n  ')}`);
process.exit(survivors.length || broken.length ? 1 : 0);
