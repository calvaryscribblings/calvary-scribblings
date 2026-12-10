// FTO-3.4 — the entry Function in workerd, Cloudflare's own runtime, against the emulators. Opt-in:
// it needs Miniflare and esbuild (any wrangler 4 install has both; MINIFLARE_DIR names its
// node_modules). Run by hand:
//   MINIFLARE_DIR=<…/node_modules> firebase emulators:exec --only auth,database,storage \
//     --project demo-calvary-fto "node tests/fifty-to-one/workerd.check.mjs <10 MB PDF> <10 MB Word>"
// It proves, on the project's compatibility date (2026-02-25), what Node cannot:
//   · the entry's body is read and its manuscript streamed to staging and copied into place intact
//     (the stored object's bytes equal the file's);
//   · a writer who disconnects partway through still gets a whole entry: the work runs to its end
//     under waitUntil (and, for contrast, the same disconnect WITHOUT waitUntil).
import { createHash, generateKeyPairSync } from 'node:crypto';
// (the bundle is built from the code as it is on disk)
import { readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { OPENS_MS } from '../../app/lib/fiftyToOne.js';
import { FTO_PATHS, ENTRY_BODY_TYPE } from '../../app/lib/fiftyToOneEntry.js';
import { install, wipe, wipeObjects, tokenFor, clearAccounts, get, readObject, listObjects, NS, PROJECT } from './harness.mjs';
import { goodFields, DOCX } from './fixtures.mjs';

const dir = process.env.MINIFLARE_DIR;
if (!dir) { console.log('SKIPPED: MINIFLARE_DIR is not set'); process.exit(0); }
const { Miniflare } = await import(pathToFileURL(join(dir, 'miniflare/dist/src/index.js')).href);
const esbuild = await import(pathToFileURL(join(dir, 'esbuild/lib/main.js')).href);
const files = process.argv.slice(2);
const host = (v, d) => `http://${process.env[v] || d}`;

const built = await esbuild.build({ entryPoints: [new URL('./workerd/worker.mjs', import.meta.url).pathname], bundle: true, format: 'esm', platform: 'browser', conditions: ['worker', 'browser'], write: false, logLevel: 'silent' });
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const worker = () => new Miniflare({
  modules: true,
  script: built.outputFiles[0].text,
  compatibilityDate: '2026-02-25',   // the project's, as the Pages project is set (read, never changed)
  bindings: {
    NEXT_PUBLIC_FIREBASE_API_KEY: 'emulator-api-key', FIREBASE_CLIENT_EMAIL: 'svc@example.iam.gserviceaccount.com', FIREBASE_PRIVATE_KEY: privateKey,
    FIREBASE_DATABASE_URL: 'https://fto.emulator.test', RESEND_API_KEY: 're_test_stub', FROM_EMAIL: 'noreply@example.test',
    DB: host('FIREBASE_DATABASE_EMULATOR_HOST', '127.0.0.1:9000'), AUTH: host('FIREBASE_AUTH_EMULATOR_HOST', '127.0.0.1:9099'),
    STORAGE: host('FIREBASE_STORAGE_EMULATOR_HOST', '127.0.0.1:9199'), NS, PROJECT,
  },
});
install();
await clearAccounts(); await wipe(); await wipeObjects();
const IN = OPENS_MS + 3_600_000;
const md5 = (b) => createHash('md5').update(b).digest('hex');
const body = (fields, bytes, name, type) => new Blob([`${JSON.stringify({ entry: fields, file: { name, type } })}\n`, bytes]);
const send = (mf, token, bytes, name, type, options, signal) => {
  const b = body(goodFields(), bytes, name, type);
  return mf.dispatchFetch('https://x.test/api/fifty-to-one/enter', {
    method: 'POST', body: b, duplex: 'half', signal,
    headers: { authorization: `Bearer ${token}`, 'content-type': ENTRY_BODY_TYPE, 'content-length': String(b.size), 'x-fto-options': JSON.stringify({ now: IN, rulesVersion: '2026-12-20', ...options }) },
  });
};
let failed = 0;
const say = (ok, what) => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); };

// 1. whole entries, each kind: the stored manuscript is the file, byte for byte
{
  const mf = worker();
  for (const f of files) {
    const w = await tokenFor();
    const bytes = new Uint8Array(readFileSync(f));
    const res = await send(mf, w.idToken, bytes, basename(f), f.endsWith('.pdf') ? 'application/pdf' : DOCX, {});
    const j = await res.json();
    const rec = j.entryNo ? await get(FTO_PATHS.entry(j.entryNo)) : null;
    const stored = rec ? await readObject(rec.file.object) : null;
    say(res.status === 200 && rec?.state === 'standing' && stored && md5(stored) === md5(bytes) && rec.file.size === bytes.length && j.mailSent === true,
      `${basename(f)}: HTTP ${res.status}, recorded, emailed, the stored object identical to the file (${(bytes.length / 1048576).toFixed(2)} MB)`);
  }
  say((await listObjects('staging/')).length === 0, 'no staged file left behind');
  await mf.dispose();
}

// 2. a writer who disconnects while the entry is held partway
const small = new Uint8Array(readFileSync(new URL('./files/salt-road.pandoc.docx', import.meta.url)));
for (const noWaitUntil of [false, true]) {
  await wipe(); await wipeObjects();
  const mf = worker();
  const w = await tokenFor();
  const ac = new AbortController();
  const answer = send(mf, w.idToken, small, 'novel.docx', DOCX, { pauseAfterReserveMs: 2500, noWaitUntil }, ac.signal).then(() => 'answered', () => 'disconnected');
  for (let i = 0; i < 100 && !(await get(FTO_PATHS.tally))?.issued; i++) await new Promise((r) => setTimeout(r, 50));
  ac.abort();
  const heard = await answer;
  await new Promise((r) => setTimeout(r, 6000));
  const [tally, claim, entry] = await Promise.all([get(FTO_PATHS.tally), get(FTO_PATHS.claim(w.uid)), get(FTO_PATHS.entry('F2O-001'))]);
  const staged = (await listObjects('staging/')).length;
  const whole = entry?.state === 'standing' && claim?.state === 'entered' && tally?.standing === 1 && tally?.issued === 1 && staged === 0;
  if (!noWaitUntil) {
    say(heard === 'disconnected' && whole, `with waitUntil: the client ${heard}; the entry ran to its end (recorded, place kept, claim entered, staging cleared)`);
  } else {
    console.log(`note without waitUntil: the client ${heard}; record ${entry ? entry.state : 'absent'}, claim ${claim?.state ?? 'absent'}, standing ${tally?.standing}, issued ${tally?.issued}, staged ${staged}`);
  }
  await mf.dispose();
}

await clearAccounts();
console.log(failed ? `${failed} FAILED` : 'all ok');
process.exit(failed ? 1 : 0);
