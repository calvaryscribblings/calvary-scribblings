// FTO-6 §6 — the Fifty to One pages ask on the page (app/components/useQuestion.js), never in a browser
// pop-up: iOS Safari shows none after a swipe back, and answers no. And no test here answers one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const ROOT = new URL('../../', import.meta.url);
const under = (dir) => readdirSync(new URL(dir, ROOT), { recursive: true }).filter((f) => /\.m?jsx?$/.test(f)).map((f) => `${dir}/${f}`);
const code = (f) => readFileSync(new URL(f, ROOT), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
const POPUP = /(?:\b(?:window|globalThis|self)\s*(?:\.|\?\.)\s*|(?<![\w.$]))(?:confirm|alert|prompt)\s*(?:\?\.)?\(/;

test('no browser pop-up on the Fifty to One pages', () => {
  const files = [...under('app/fifty-to-one'), ...under('app/admin/fifty-to-one'), 'app/components/useQuestion.js'];
  assert.ok(files.length > 10);
  for (const f of files) assert.doesNotMatch(code(f), POPUP, f);
  for (const s of ["window.confirm('x')", "if (confirm('x'))", 'alert(`x`)']) assert.match(s, POPUP);
  for (const s of ['STEP_ASIDE.one.confirm)', 'reconfirm(x)', 'q.confirm(x)']) assert.doesNotMatch(s, POPUP);
});

test('no Fifty to One test accepts a browser pop-up', () => {
  for (const f of under('tests/fifty-to-one').filter((f) => !/\/_/.test(f))) assert.doesNotMatch(code(f), /\.accept\(/, f);
});
