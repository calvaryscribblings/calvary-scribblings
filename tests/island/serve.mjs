// ISLAND-1 — invented stories into the emulator, one real build from them, and that build served with the real
// /api/story and /api/island. Started by playwright.config.mjs. ISLAND_OUT serves an export already built
// this way instead (the mutation runs).
import { execFileSync } from 'node:child_process';
import { existsSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { seed } from '../unreleased/fixture.mjs';
import { serve } from '../unreleased/server.mjs';
import { onRequest as island } from '../../functions/api/island.js';
import { catalogue } from './stories.fixture.mjs';

if (!process.env.FIREBASE_DATABASE_EMULATOR_HOST) throw new Error('run through `npm run test:island:browser`: it needs the emulators');
const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const OUT = join(ROOT, 'out'), KEPT = join(ROOT, `.out-as-found-${process.pid}`), MINE = join(ROOT, `.out-island-${process.pid}`);

await seed(catalogue());
let dir = process.env.ISLAND_OUT;
if (!dir) {
  const putBack = () => { if (existsSync(KEPT)) { rmSync(OUT, { recursive: true, force: true }); renameSync(KEPT, OUT); } };
  if (existsSync(OUT)) renameSync(OUT, KEPT);
  try {
    execFileSync('npx', ['next', 'build'], { cwd: ROOT, stdio: ['ignore', 'ignore', 'inherit'], timeout: 900000, env: { ...process.env, NEXT_PUBLIC_FB_EMULATOR: '1' } });
    renameSync(OUT, MINE);
  } finally { putBack(); }
  dir = MINE;
  for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => process.exit(0));
  process.on('exit', () => rmSync(MINE, { recursive: true, force: true }));
}
await serve(dir, Number(process.env.ISLAND_PORT || 4399), { api: { '/api/island': island }, zip: true });
