// FTO-3.2, item 0 — the entry Function's peak memory on one file, against Cloudflare's 128 MB an isolate.
//
//   firebase emulators:exec --only auth,database,storage --project demo-calvary-fto \
//     "node --expose-gc tests/fifty-to-one/mem.measure.mjs <file>"
//
// Not a test (nothing asserts): a measurement, run by hand, ONE FILE PER PROCESS so nothing earlier is
// still on the heap. A Worker's 128 MB covers its isolate: the JS heap and the ArrayBuffers it holds.
// Under Node that is heapUsed + external (ArrayBuffers are counted in external), sampled every
// millisecond while handleEnter runs (the samples land in the awaits, which is where the request's
// buffers are alive). It reports the peak, the baseline before the request (the modules and the
// harness, which a Worker has too), and the peak above it. A guide, not the runtime itself: workerd's
// own overheads differ, and Node's buffers for the emulators' sockets are counted here.

import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { handleEnter } from '../../functions/api/fifty-to-one/enter.js';
import { OPENS_MS } from '../../app/lib/fiftyToOne.js';
import { ENV, install, wipe, wipeObjects, tokenFor, clearAccounts } from './harness.mjs';
import { goodFields, DOCX } from './fixtures.mjs';

const file = process.argv[2];
const MB = 1024 * 1024;
const used = () => { const m = process.memoryUsage(); return m.heapUsed + m.external; };

install(); await clearAccounts(); await wipe(); await wipeObjects();
const w = await tokenFor();
const bytes = new Uint8Array(readFileSync(file));
const type = file.endsWith('.pdf') ? 'application/pdf' : DOCX;
const form = new FormData();
form.set('entry', JSON.stringify(goodFields()));
form.set('manuscript', new File([bytes], basename(file), { type }));
const request = new Request('https://x.test/api/fifty-to-one/enter', { method: 'POST', headers: { authorization: `Bearer ${w.idToken}` }, body: form });

globalThis.gc?.(); globalThis.gc?.();
const base = used();
let peak = base;
const timer = setInterval(() => { const u = used(); if (u > peak) peak = u; }, 1);
const res = await handleEnter({ env: ENV, request }, { now: OPENS_MS + 3_600_000 });
clearInterval(timer);
peak = Math.max(peak, used());
console.log(`${basename(file)} | ${(bytes.length / MB).toFixed(2)} MB | HTTP ${res.status} | baseline ${(base / MB).toFixed(1)} MB | peak ${(peak / MB).toFixed(1)} MB | above baseline ${((peak - base) / MB).toFixed(1)} MB | of 128 MB: ${Math.round((peak / (128 * MB)) * 100)}%`);
await clearAccounts();
