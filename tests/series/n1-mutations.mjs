// SERIES-N1 — MUTATION CHECKS for "the number is a label; the key is permanent".
//
//   node tests/series/n1-mutations.mjs                 unit mutants (no emulator)
//   node tests/series/n1-mutations.mjs --emulator      unit + rules mutants (starts the emulator
//                                                       for each rules run; demo- project only)
//
// Each mutant breaks ONE N1 guarantee the way a careless edit would, runs the suite that claims to
// hold it, and asserts that suite goes RED. A survivor exits 1. Files are copied aside and back
// after every mutant (and in a finally, and on SIGINT), never `git stash` (CLAUDE.md, "Parallel
// workers"). An anchor that no longer occurs exactly once fails THIS script.
import { readFileSync, writeFileSync, copyFileSync, unlinkSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const EMULATOR = process.argv.includes('--emulator');

const UNIT = [process.execPath, ['--test', 'tests/ci/series-n1-numbering.test.mjs', 'tests/ci/series-deletion.test.mjs']];
// N1_FIREBASE_CONFIG=<firebase.json with other ports> runs the emulator beside another session's
// (tests/rules/helpers.mjs follows the ports emulators:exec exports).
const CONFIG = process.env.N1_FIREBASE_CONFIG ? ['--config', process.env.N1_FIREBASE_CONFIG] : [];
const RULES = ['npx', ['firebase', 'emulators:exec', ...CONFIG, '--only', 'database,storage', '--project', 'demo-calvary-rules',
  'node --test --test-concurrency=1 tests/rules/series-n1.test.mjs']];

const NUM = 'app/lib/series/numbering.js';
const WRITES = 'app/lib/series/admin-writes.js';
const DEL = 'app/lib/series/deletion.js';

// [name, file, anchor, replacement, suite]
const MUTANTS = [
  ['the key is built from the number again', WRITES, 'id = await mintInstalmentKey(seriesId, keyIsTaken);', 'id = `${seriesId}-i${ordinal}`;', UNIT],
  ['the alphabet gains an i (a key could read as -i3)', NUM, "'0123456789abcdefghjkmnpqrstvwxyz'", "'0123456789abcdefghikmnpqrstvwxyz'", UNIT],
  ['the mint ignores isTaken (a taken or retired key is issued)', NUM, 'if (!(await isTaken(key))) return key;', 'return key;', UNIT],
  ['the mint forgets the tombstone', WRITES, 'return row.exists() || detail.exists() || dead.exists();', 'return row.exists() || detail.exists();', UNIT],
  ['the next number counts the dead again', NUM, 'const ords = toList(rows).map(', 'const ords = [...toList(rows), ...toList(arguments[1])].map(', UNIT],
  ['the next number skips the deleted top', NUM, 'return Math.max(0, ...ords) + 1;', 'return Math.max(0, ...ords) + 2;', UNIT],
  ['an instalment clashes with itself (except ignored)', NUM, '&& r.id !== except)', ')', UNIT],
  ['create skips the clash check', WRITES, 'if (ordinalHolder(await seriesRows(seriesId), ordinal)) return { ok: false, errors: [NUMBER_COPY.taken(ordinal)] };', '', UNIT],
  ['renumber skips the clash check', WRITES, 'if (ordinalHolder(await seriesRows(row.seriesId), ordinal, { except: id })) {', 'if (false) {', UNIT],
  ['renumber moves the record to a number-shaped key', NUM, '[`${INSTALMENTS_PATH}/${id}/ordinal`]: ordinal,', '[`${INSTALMENTS_PATH}/${seriesId}-i${ordinal}/ordinal`]: ordinal,', UNIT],
  ['the delete stops retiring the key', WRITES, 'patch[plan.tombstonePath] = plan.tombstone;', '', UNIT],
  ['isTombstoned answers no', DEL, 'return !!(tombstones && Object.prototype.hasOwnProperty.call(tombstones, id));', 'return false;', UNIT],
  ['the number is 0-based', NUM, 'return Number.isInteger(v) && v >= 1 ? null : NUMBER_COPY.notANumber;', 'return Number.isInteger(v) && v >= 0 ? null : NUMBER_COPY.notANumber;', UNIT],
];
const RULES_MUTANTS = [
  ['rules: the mint ignores isTaken (a retired key is reissued)', NUM, 'if (!(await isTaken(key))) return key;', 'return key;', RULES],
  ['rules: the key is the number again', NUM, 'return `${seriesId}-${suffix}`;', "return `${seriesId}-i${3}`;", RULES],
  ['rules: the next number counts the dead again', NUM, 'const ords = toList(rows).map(', 'const ords = [...toList(rows), { ordinal: 3 }].map(', RULES],
  ['rules: the clash check finds nothing', NUM, "return toList(rows).find((r) => r.ordinal === ordinal && r.id !== except) || null;", 'return null;', RULES],
  ['rules: renumber touches a reader record', NUM, '[`${SERIES_PATH}/${seriesId}/updatedAt`]: now,', '[`${SERIES_PATH}/${seriesId}/updatedAt`]: now, [`series_finished/AAAAowner0000000000000000001/${id}`]: null,', RULES],
];

const backups = new Map();
function restoreAll() {
  for (const [file, bak] of backups) {
    try { if (existsSync(bak)) { copyFileSync(bak, file); unlinkSync(bak); } } catch { /* nothing to restore */ }
  }
  backups.clear();
}
process.on('SIGINT', () => { restoreAll(); process.exit(130); });

function run([cmd, args, env = {}]) {
  const r = spawnSync(cmd, args, { cwd: root, encoding: 'utf8', env: { ...process.env, ...env }, maxBuffer: 64 * 1024 * 1024 });
  return r.status === 0;
}

const list = EMULATOR ? [...MUTANTS, ...RULES_MUTANTS] : MUTANTS;
const suites = new Map(list.map((m) => [JSON.stringify(m[4]), m[4]]));
for (const s of suites.values()) {
  if (!run(s)) { console.error(`The unmutated suite is not green — fix that first: ${s[0]} ${s[1].join(' ')}`); process.exit(1); }
}

let killed = 0;
const survivors = [];
const broken = [];
try {
  for (const [name, rel, from, to, suite] of list) {
    const file = join(root, rel);
    const src = readFileSync(file, 'utf8');
    const n = src.split(from).length - 1;
    if (n !== 1) { broken.push(`${name}: anchor occurs ${n} times in ${rel}`); continue; }
    const bak = `${file}.n1-mutation-backup`;
    copyFileSync(file, bak);
    backups.set(file, bak);
    try {
      writeFileSync(file, src.replace(from, to));
      const green = run(suite);
      if (green) survivors.push(name); else killed += 1;
      console.log(`${green ? 'SURVIVED' : 'killed  '}  ${name}`);
    } finally {
      copyFileSync(bak, file);
      unlinkSync(bak);
      backups.delete(file);
    }
  }
} finally { restoreAll(); }

console.log(`\n${killed} of ${list.length} mutants killed.`);
if (broken.length) console.error(`Broken anchors:\n  ${broken.join('\n  ')}`);
if (survivors.length) console.error(`Survivors:\n  ${survivors.join('\n  ')}`);
process.exit(survivors.length || broken.length ? 1 : 0);
