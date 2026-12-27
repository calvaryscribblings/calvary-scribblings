// FTO-4.2 — THE BUTTON CENSUS. Every button under app/admin/fifty-to-one is <Button> (buttons.js), so its
// look and all its states are in CSS. A button styled inline can have no hover, press, focus or disabled
// state, which is what Ikenna and the names keeper met on 27 December: nothing moved when pressed.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { FTO_ADMIN_CSS } from '../../app/admin/fifty-to-one/buttonsLook.js';
import { washed, pressStates } from '../../app/lib/pressStates.js';
import { GIFT_CSS } from '../../app/lib/giftLook.js';

const DIR = new URL('../../app/admin/fifty-to-one/', import.meta.url);
const files = readdirSync(DIR).filter((f) => f.endsWith('.js'));

/** Every opening tag of `name`, whole: braces, strings and arrow functions inside it included. */
export function tags(src, name) {
  const out = [];
  const re = new RegExp(`<${name}(?=[\\s>])`, 'g');
  for (let m; (m = re.exec(src));) {
    let depth = 0, quote = '', i = m.index + 1;
    for (; i < src.length; i++) {
      const c = src[i];
      if (quote) { if (c === quote) quote = ''; continue; }
      if (depth === 0 && c === '"') { quote = c; continue; }
      if (c === '{') depth++; else if (c === '}') depth--;
      else if (c === '>' && depth === 0) break;
    }
    out.push(src.slice(m.index, i + 1));
  }
  return out;
}

describe('FTO-4.2: the Fifty to One admin’s buttons', () => {
  test('no button carries an inline style, a mouse handler for its look, or its own markup', () => {
    let seen = 0;
    for (const f of files) {
      const src = readFileSync(new URL(f, DIR), 'utf8');
      const raw = tags(src, 'button');
      assert.equal(raw.length, f === 'buttons.js' ? 1 : 0, `${f}: use <Button> from buttons.js, not a bare <button>`);
      for (const t of [...raw, ...tags(src, 'Button')]) {
        seen++;
        assert.doesNotMatch(t, /\sstyle=/, `${f}: a button with an inline style:\n${t}`);
        assert.doesNotMatch(t, /\son(Mouse|Pointer|Touch)\w*=/, `${f}: a button state in a handler:\n${t}`);
      }
      assert.doesNotMatch(src, /<input[^>]*type="(submit|button)"/, `${f}: an input used as a button`);
    }
    assert.ok(seen > 30, `the census found only ${seen} buttons, so it isn't reading the folder`);
  });

  test('the census sees an inline style past an arrow function and a nested object', () => {
    const [t] = tags('<Button onClick={() => { if (a > b) go({ x: 1 }); }} style={{ color: "red" }}>Go</Button>', 'Button');
    assert.match(t, /\sstyle=/);
  });

  test('every busy word is one word or a short phrase in sentence case, ending in …', () => {
    const words = new Set();
    for (const f of files) for (const t of tags(readFileSync(new URL(f, DIR), 'utf8'), 'Button')) {
      const busy = /\sbusy=/.test(t);
      assert.equal(busy, /\sbusyWord=/.test(t), `busy and its word go together:\n${t}`);
      const v = t.match(/\sbusyWord=("[^"]*"|\{[^}]*\})/)?.[1];
      for (const w of v?.match(/["']([^"']+)["']/g) || []) words.add(w.slice(1, -1));
    }
    assert.ok(words.size > 10);
    for (const w of words) assert.match(w, /^[A-Z][a-z ]+…$/, w);
  });

  test('the states are .g-btn2’s own numbers', () => {
    assert.match(GIFT_CSS, /\.g-btn2:hover \{ background: rgba\(201,168,76,0\.08\); \}/);
    assert.match(GIFT_CSS, /\.g-btn2:active \{ transform: scale\(0\.985\); background: rgba\(201,168,76,0\.14\); \}/);
    assert.equal(washed(null, '#c9a84c', 0.08), 'rgba(201, 168, 76, 0.08)');
    const css = pressStates('.x');
    assert.match(css, /hover:hover\) and \(pointer:fine\)\{[^}]*:hover\{background-color:rgba\(201, 168, 76, 0\.08\)/);
    assert.match(css, /:active\{background-color:rgba\(201, 168, 76, 0\.14\);transform:scale\(0\.985\)\}/);
    assert.match(css, /outline:2px solid #f5f0e8;outline-offset:3px/);
    for (const c of ['.fa-b', '.fa-p', '.fa-pg', '.fa-tab', '.fa-text', '.fa-b.fa-warn']) assert.ok(FTO_ADMIN_CSS.includes(`${c}:focus-visible{`), c);
  });
});
