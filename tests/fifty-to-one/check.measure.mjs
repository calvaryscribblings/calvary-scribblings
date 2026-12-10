// FTO-3.3 — the manuscript check ALONE: its peak memory above a settled baseline and its CPU, one file,
// one fresh process (run by hand: node --expose-gc tests/fifty-to-one/check.measure.mjs <file> [legacy]).
// "legacy" measures the frozen FTO-3.2 check (tests/fifty-to-one/legacy/), for before-and-after.
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
const legacy = process.argv[3] === 'legacy';
const { checkManuscript } = await import(legacy ? './legacy/fiftyToOneEntry.fto32.mjs' : '../../app/lib/fiftyToOneEntry.js');
const MB = 1024 * 1024;
const used = () => { const m = process.memoryUsage(); return m.heapUsed + m.external; };
const bytes = new Uint8Array(readFileSync(process.argv[2]));
globalThis.gc?.(); globalThis.gc?.();
const base = used();
let peak = base;
const t = setInterval(() => { const u = used(); if (u > peak) peak = u; }, 1);
const c0 = process.cpuUsage();
const r = await checkManuscript(bytes);
const cpu = process.cpuUsage(c0);
clearInterval(t);
peak = Math.max(peak, used());
console.log(`${basename(process.argv[2])} | ${legacy ? 'before' : 'after'} | ${r.ok ? 'accepted' : r.reason} | check above baseline ${((peak - base) / MB).toFixed(1)} MB | cpu ${((cpu.user + cpu.system) / 1000).toFixed(1)} ms`);
