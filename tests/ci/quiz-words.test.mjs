// WIN-4.2, ruling 101 — the quiz's own words use one apostrophe, the curly one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = (n) => readFileSync(new URL(`../../app/components/${n}.js`, import.meta.url), 'utf8');
const WORDS = { QuizCard: ['wasn’t quite right'], QuizGuidelinesModal: ['it’s strict', 'Don’t paraphrase', 'This isn’t a race'], QuizHardball: ['answer didn’t show', 'That’s not quite the word'] };

for (const [file, lines] of Object.entries(WORDS)) test(`${file}: curly, and no straight one left where it stood`, () => {
  for (const line of lines) {
    assert.ok(src(file).includes(line), line);
    for (const straight of ["'", '&apos;']) assert.ok(!src(file).includes(line.replace('’', straight)), line);
  }
});
