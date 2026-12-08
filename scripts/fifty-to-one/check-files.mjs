// FTO-2.2 — run the entry form's manuscript check over real files, before anyone has to upload one.
//
//   node scripts/fifty-to-one/check-files.mjs <folder or file> [more…]
//
// Prints, for every .docx and .pdf found, whether the entry Function would accept it and, if not,
// why (the same reason codes the form will translate). Reads local files only: no network, no
// database, no Storage, and nothing is written. Use it on the files for Ikenna's trial run, or on a
// writer's file when they report a refusal.

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { checkManuscript } from '../../app/lib/fiftyToOneEntry.js';

const walk = (p) => (statSync(p).isDirectory() ? readdirSync(p).flatMap((f) => walk(join(p, f))) : [p]);
const files = process.argv.slice(2).flatMap(walk).filter((f) => /\.(docx|pdf)$/i.test(f));
if (!files.length) { console.error('usage: node scripts/fifty-to-one/check-files.mjs <folder or file> …'); process.exit(2); }

let refused = 0;
for (const f of files) {
  const bytes = new Uint8Array(readFileSync(f));
  const r = await checkManuscript(bytes);
  if (!r.ok) refused++;
  console.log(`${r.ok ? 'accepted' : `REFUSED (${r.reason})`.padEnd(30)}  ${(bytes.length / 1024).toFixed(0).padStart(6)} KB  ${relative(process.cwd(), f)}`);
}
console.log(`\n${files.length - refused} of ${files.length} accepted.`);
process.exitCode = refused ? 1 : 0;
