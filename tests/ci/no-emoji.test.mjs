// WIN-4 — NO EMOJI ON A READERS' PAGE (Ikenna's rule of 4 September: drawn icons, no emoji).
//
// Read from the code itself, parsed: every string, template and piece of JSX text under app/ and functions/,
// and public/'s own pages. Outside it: the admin, comments, and what readers write themselves (that is data;
// it is never in the code). ✦ ❦ ❖ ⚜ ♥ ♪ ✓ ✗ are type and stay, as do © ® ™, and anything asked for as text with
// U+FE0E. A picture is drawn instead: app/components/LineIcons.js, or LockIcon in seriesNotes/Parts.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { parse } from '@babel/parser';

const TYPE = new Set('✦❦❖⚜♥♪✓✗©®™');
const EMOJI = /(?:\p{Extended_Pictographic}|\p{Regional_Indicator}|[0-9#*]\uFE0F?\u20E3)[\uFE0E\uFE0F]?/gu;
const MARKUP = /\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->/g;   // comments inside a stylesheet or a page kept as a string
const blank = (m) => m.replace(/[^\n]/g, ' ');
const decode = (s) => s
  .replace(/\\u\{([0-9a-f]+)\}|((?:\\u[0-9a-f]{4})+)/gi, (_, one, run) => (one ? String.fromCodePoint(parseInt(one, 16)) : run.replace(/\\u([0-9a-f]{4})/gi, (__, h) => String.fromCharCode(parseInt(h, 16)))))
  .replace(/&#(?:x([0-9a-f]+)|(\d+));/gi, (_, h, d) => String.fromCodePoint(h ? parseInt(h, 16) : +d));

/** The emoji a piece of drawn text holds. */
const emojiIn = (text) => (decode(text).match(EMOJI) || []).filter((e) => !e.endsWith('\uFE0E') && !(TYPE.has(e)));

/** `file:line emoji` for every emoji in a source file's strings, templates and JSX text. */
export function drawnEmoji(file, src) {
  const out = [];
  const look = (text, line) => text.replace(MARKUP, blank).split('\n').forEach((l, i) => { for (const e of emojiIn(l)) out.push(`${file}:${line + i} ${e}`); });
  if (!/\.(jsx?|mjs|tsx?)$/.test(file)) { look(src, 1); return out; }
  for (const t of parse(src, { sourceType: 'module', plugins: ['jsx'], tokens: true }).tokens) {
    if (t.type === 'CommentBlock' || t.type === 'CommentLine' || t.type.label === 'regexp') continue;
    look(src.slice(t.start, t.end), t.loc.start.line);
  }
  return out;
}

test('no readers’ page draws an emoji', () => {
  const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard', 'app', 'functions', 'public'], { encoding: 'utf8' }).split('\n')
    .filter((f) => /\.(jsx?|mjs|tsx?)$/.test(f) ? /^(app|functions)\//.test(f) : /^(app|public)\/.*\.(html|css|svg|webmanifest)$/.test(f))
    .filter((f) => !/^(app|functions\/api)\/admin\/|^public\/vendor\//.test(f));
  assert.ok(files.length > 200, 'the sweep reads the site');
  const found = files.flatMap((f) => { let src; try { src = readFileSync(f, 'utf8'); } catch { return []; } return drawnEmoji(f, src); });
  assert.deepEqual(found, [], 'draw an icon instead (app/components/LineIcons.js)');
});

test('the guard sees every way of writing one, and lets type and comments be', () => {
  const at = (src) => drawnEmoji('x.js', src).map((l) => l.split(' ')[1]);
  assert.deepEqual(at('const a = "📚"; const b = <p>🔒 Shut</p>; const c = `${a} ⏳`;'), ['📚', '🔒', '⏳']);
  assert.deepEqual(at(String.raw`const a = '\u{1F389}'; const b = '\uD83D\uDCDA';`), ['🎉', '📚']);
  assert.deepEqual(at('const a = <i>&#128214;</i>; const b = "✍️";'), ['📖', '✍️']);
  assert.deepEqual(at('const a = "✦ ❦ ❖ ⚜ ♥ ♪ ✓ ✗ © ❉ ✕ → · ↗\uFE0E 10"; // 📚\n/* 🔒 */ const css = `/* ⛔ */ .a{}`; const r = /🎉/u;'), []);
  assert.deepEqual(drawnEmoji('x.html', '<!-- 📚 --><p>🎉</p>'), ['x.html:1 🎉']);
});
