// The mutation runner the QUIZ-2.x scripts share. Each mutant breaks ONE thing the way a careless edit
// would, runs the suite that claims to hold it, and must turn it RED. The unmutated suites must be
// GREEN first. Files are copied aside and back (in a finally, and on SIGINT), never `git stash`
// (CLAUDE.md, "Parallel workers"). An anchor that does not occur exactly once fails the run.
import { readFileSync, writeFileSync, copyFileSync, unlinkSync, existsSync } from 'node:fs';
import { spawnSync, execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

/** Wait until no emulator port is in use (another session on this machine may hold them). */
function waitForPorts() {
  for (;;) {
    let busy = '';
    try { busy = execSync('ss -ltn', { encoding: 'utf8' }); } catch { return; }
    if (!/:(9000|9099|9199|4400|4500) /.test(busy)) return;
    spawnSync('sleep', ['5']);
  }
}

export function run([cmd, args, opts = {}]) {
  if (opts.emulator) waitForPorts();
  const r = spawnSync(cmd, args, { cwd: ROOT, encoding: 'utf8', env: { ...process.env, ...(opts.env || {}) }, maxBuffer: 128 * 1024 * 1024 });
  return { ok: r.status === 0, out: `${r.stdout}\n${r.stderr}` };
}

export function runMutants(title, mutants) {
  const backups = new Map();
  const restoreAll = () => {
    for (const [file, bak] of backups) { try { if (existsSync(bak)) { copyFileSync(bak, file); unlinkSync(bak); } } catch { /* nothing */ } }
    backups.clear();
  };
  process.on('SIGINT', () => { restoreAll(); process.exit(130); });

  const suites = new Map(mutants.map((m) => [JSON.stringify(m.suite), m.suite]));
  for (const s of suites.values()) {
    const r = run(s);
    if (!r.ok) { console.error(`The unmutated suite is not green — fix that first: ${s[0]} ${s[1].join(' ')}\n${r.out.slice(-3000)}`); process.exit(1); }
  }
  console.log(`${title}: ${mutants.length} mutants\n`);
  let killed = 0;
  const survivors = [], broken = [];
  try {
    for (const m of mutants) {
      const edits = m.edits || [[m.file, m.from, m.to]];
      const originals = [];
      let bad = null;
      for (const [rel, from] of edits) {
        const n = readFileSync(join(ROOT, rel), 'utf8').split(from).length - 1;
        if (n !== 1) bad = `${m.id} ${m.name}: anchor occurs ${n} times in ${rel}`;
      }
      if (bad) { broken.push(bad); console.log(`BROKEN    ${m.id}  ${m.name}`); continue; }
      try {
        for (const [rel, from, to] of edits) {
          const file = join(ROOT, rel);
          const bak = `${file}.mutation-backup`;
          if (!backups.has(file)) { copyFileSync(file, bak); backups.set(file, bak); originals.push(file); }
          writeFileSync(file, readFileSync(file, 'utf8').replace(from, to));
        }
        const r = run(m.suite);
        if (r.ok) survivors.push(`${m.id} ${m.name}`); else killed++;
        console.log(`${r.ok ? 'SURVIVED' : 'killed  '}  ${m.id.padEnd(4)} ${m.name}`);
      } finally { restoreAll(); }
    }
  } finally { restoreAll(); }
  console.log(`\n${killed} of ${mutants.length} mutants killed.`);
  if (broken.length) console.error(`Broken anchors:\n  ${broken.join('\n  ')}`);
  if (survivors.length) console.error(`Survivors:\n  ${survivors.join('\n  ')}`);
  process.exit(survivors.length || broken.length ? 1 : 0);
}

export const UNIT = [process.execPath, ['--test', 'tests/quiz/edition.test.mjs', 'tests/quiz/edition-gate.test.mjs', 'tests/quiz/edition-preview.test.mjs', 'tests/quiz/edition-workflow.test.mjs']];
export const QUIZ_EMU = ['npm', ['run', 'test:quiz:emulator'], { emulator: true }];
export const EDITION_EMU = ['npm', ['run', 'test:edition:emulator'], { emulator: true }];
export const EXPORT = ['bash', ['-c', 'node scripts/stamp-editions.mjs && node --test tests/build/editions-export.test.mjs']];
export const BROWSER = (grep) => ['npx', ['firebase', 'emulators:exec', '--only', 'auth,database', '--project', 'calvary-scribblings',
  `playwright test -c tests/quiz/playwright.card.config.mjs -g "${grep}"`], { emulator: true }];
