// FTO-3.1, item 0 — what one entry costs in CPU. (Measured against the free plan's 10 ms a request; FTO-3.2
// corrected that: the account is on Workers Paid since 18 Nov 2026, 30 s of CPU a request by default.)
//
//   firebase emulators:exec --only auth,database,storage --project demo-calvary-fto \
//     "node tests/fifty-to-one/cpu.measure.mjs <dir with the files>"
//
// Not a test (nothing asserts): a measurement, run by hand. process.cpuUsage() (user + system) under
// Node is a GUIDE to the Workers runtime: the same V8, but not the same machine or isolate. For each
// file:
//   · checks   checkManuscript alone: the first call (cold), and the median of five more (warm)
//   · request  the entry Function's whole work for one entry (handleEnter: the form parse, the checks,
//              the claim, the upload and copy, the record, the confirmation), on the emulators, so
//              the time the emulators spend is not counted, only this process's
// Files: made by scripts/fifty-to-one/make-test-files.mjs (the novel at about 100,000 words from four
// producers, and 10 MB Word and PDF files padded with a picture).

import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { checkManuscript } from '../../app/lib/fiftyToOneEntry.js';
import { handleEnter } from '../../functions/api/fifty-to-one/enter.js';
import { OPENS_MS } from '../../app/lib/fiftyToOne.js';
import { ENV, install, wipe, wipeObjects, tokenFor, clearAccounts } from './harness.mjs';
import { goodFields, DOCX } from './fixtures.mjs';

const dir = process.argv[2];
const ms = (u) => (u.user + u.system) / 1000;
const cpu = async (fn) => { const s = process.cpuUsage(); const r = await fn(); return [ms(process.cpuUsage(s)), r]; };
const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
const files = readdirSync(dir).filter((f) => /^novel\..*\.(docx|pdf)$/.test(f)).sort();

install(); await clearAccounts(); await wipe(); await wipeObjects();
// every account made first: a long CPU-bound stretch lets the Auth emulator close an idle connection
const writers = [];
for (let i = 0; i < files.length; i++) writers.push(await tokenFor());
const rows = [];
for (const [i, f] of files.entries()) {
  const bytes = new Uint8Array(readFileSync(join(dir, f)));
  const [cold, first] = await cpu(() => checkManuscript(bytes));
  const warm = [];
  for (let i = 0; i < 5; i++) warm.push((await cpu(() => checkManuscript(bytes)))[0]);
  const w = writers[i];
  const type = f.endsWith('.pdf') ? 'application/pdf' : DOCX;
  const form = new FormData();
  form.set('entry', JSON.stringify(goodFields()));
  form.set('manuscript', new File([bytes], f, { type }));
  const req = new Request('https://x.test/api/fifty-to-one/enter', { method: 'POST', headers: { authorization: `Bearer ${w.idToken}` }, body: form });
  const [whole, res] = await cpu(async () => { const r = await handleEnter({ env: ENV, request: req }, { now: OPENS_MS + 3_600_000 }); return r.status; });
  rows.push({ file: f, mb: (bytes.length / 1048576).toFixed(2), ok: first.ok ? 'accepted' : first.reason, checksCold: cold.toFixed(1), checksWarm: median(warm).toFixed(1), request: whole.toFixed(1), status: res });
}
console.log('file | MB | checks | checks, cold ms | checks, warm ms (median of 5) | whole request ms | HTTP');
for (const r of rows) console.log(`${r.file} | ${r.mb} | ${r.ok} | ${r.checksCold} | ${r.checksWarm} | ${r.request} | ${r.status}`);
await clearAccounts();
