// FTO-3.4, item 1 — four 10 MB entries arriving together in ONE process (an isolate's 128 MB is shared by
// every request it handles at once): the peak of heapUsed + external while all four run, against the bar
// of 100 MB in all. Run by hand, one fresh process a run:
//   firebase emulators:exec --only auth,database,storage --project demo-calvary-fto \
//     "node --expose-gc tests/fifty-to-one/mem4.measure.mjs <10 MB PDF> <10 MB Word>"
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { handleEnter } from '../../functions/api/fifty-to-one/enter.js';
import { OPENS_MS } from '../../app/lib/fiftyToOne.js';
import { ENV, install, wipe, wipeObjects, tokenFor, clearAccounts } from './harness.mjs';
import { goodFields, DOCX } from './fixtures.mjs';
import { entryRequest, entryRequestStreamed } from './entry-request.mjs';
// FTO-3.4: FTO_BODY=stream sends the body as a network delivers it (a byte stream, read straight into
// the reader's buffer); otherwise as a Blob, as FTO-3.1 to FTO-3.3 sent their forms.
const makeRequest = process.env.FTO_BODY === 'stream' && entryRequestStreamed ? entryRequestStreamed : entryRequest;

const [pdfFile, docxFile] = process.argv.slice(2);
const MB = 1024 * 1024;
const used = () => { const m = process.memoryUsage(); return m.heapUsed + m.external; };
install(); await clearAccounts(); await wipe(); await wipeObjects();
const files = [pdfFile, docxFile, pdfFile, docxFile];
const requests = [];
for (const f of files) {
  const w = await tokenFor();
  const bytes = new Uint8Array(readFileSync(f));
  requests.push(makeRequest({ idToken: w.idToken, fields: goodFields(), bytes, name: basename(f), type: f.endsWith('.pdf') ? 'application/pdf' : DOCX }));
}
globalThis.gc?.(); globalThis.gc?.();
const base = used();
let peak = base;
const t = setInterval(() => { const u = used(); if (u > peak) peak = u; }, 1);
const res = await Promise.all(requests.map((request) => handleEnter({ env: ENV, request }, { now: OPENS_MS + 3_600_000 })));
clearInterval(t);
peak = Math.max(peak, used());
console.log(`four together (2 PDF, 2 Word, 10 MB each) | HTTP ${res.map((r) => r.status).join(',')} | baseline ${(base / MB).toFixed(1)} MB | peak ${(peak / MB).toFixed(1)} MB | above baseline ${((peak - base) / MB).toFixed(1)} MB`);
await clearAccounts();
