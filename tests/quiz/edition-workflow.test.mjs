// QUIZ-2.1 — TWO RUNS AT ONCE: the workflow half. calvary-clock's dispatch and GitHub's own schedule
// can both start edition.yml in the same minute. One concurrency group for every run of it, whatever
// started it, and a queued run is never cancelled into a running one: the second waits for the first.
// (GitHub keeps at most one run PENDING per group; a third arriving while one waits replaces the
// waiting one, which is harmless: every tick does the same thing.) The jobs' own half, the close's
// claim and the board's conditional write, is in tests/quiz/edition-jobs.emulator.test.mjs.
//
//   node --test tests/quiz/edition-workflow.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const yml = readFileSync(new URL('../../.github/workflows/edition.yml', import.meta.url), 'utf8');

test('edition.yml: one workflow-level concurrency group, a fixed name, never cancel-in-progress', () => {
  const block = yml.match(/^concurrency:\n((?:[ ]+.+\n)+)/m);
  assert.ok(block, 'no workflow-level concurrency block');
  const group = block[1].match(/^\s+group:\s*(.+)$/m)?.[1]?.trim();
  assert.equal(group, 'edition', 'the group must be one fixed name, not one per event or per ref');
  assert.match(block[1], /^\s+cancel-in-progress:\s*false\s*$/m);
});

test('edition.yml: both triggers start the same workflow (so the group covers both)', () => {
  assert.match(yml, /^on:\n(?:.*\n)*?\s+schedule:/m);
  assert.match(yml, /^\s+workflow_dispatch:/m);
  assert.equal(/^\s+concurrency:/m.test(yml.split(/^jobs:/m)[1]), false, 'a job-level group would let two workflow runs start their other steps together');
});
