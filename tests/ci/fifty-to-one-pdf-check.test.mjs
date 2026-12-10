// FTO-3.3 — the PDF check, rewritten to scan bytes in place, must decide EXACTLY as the FTO-3.2 check
// did. Both run on the same files and every answer must be identical:
//   · every PDF in the test fixtures (the FTO-3.1 producers' files: LibreOffice and Chromium, and the
//     hand-made ones), and the FTO-3.1 producers' full-size files when FTO_BIG_FILES names their folder
//   · the edge cases: JavaScript, launch actions, embedded files, rich media, XFA, names escaped with #,
//     names inside strings and comments, encryption in every spelling, broken and unopenable object
//     streams, a stream with no end, odd line ends, an indirect length, the inflation budget, a scan
//   · a 10 MB file of each kind
//   · FTO-3.4 (object streams read in pieces): names, strings, comments, "<<" and object starts split
//     across the boundary between two pieces, headers longer than a piece, long and odd header
//     numbers, objects said to start inside the header, and streams that inflate to just under,
//     exactly at and just over the inflation budget
// The FTO-3.2 check is frozen in tests/fifty-to-one/legacy/fiftyToOneEntry.fto32.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir, totalmem } from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
import { checkManuscript, LIMITS, HeaderNumber } from '../../app/lib/fiftyToOneEntry.js';
import { checkManuscript as checkBefore } from '../fifty-to-one/legacy/fiftyToOneEntry.fto32.mjs';
import { linesPdf } from '../fifty-to-one/fixtures.mjs';

const B = (s) => Buffer.from(s, 'latin1');
const FONT = '9 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman >>\nendobj\n';
const pdf = (...parts) => new Uint8Array(Buffer.concat([B('%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n'), ...parts.map((p) => (Buffer.isBuffer(p) ? p : B(p))), B('trailer\n<< /Root 1 0 R >>\n%%EOF\n')]));
const objStm = (objects, { filter = '/FlateDecode', deflate = true, length = true, raw = null } = {}) => {
  let body = ''; const pairs = [];
  objects.forEach((o, i) => { pairs.push(`${10 + i} ${body.length}`); body += `${o}\n`; });
  const header = `${pairs.join(' ')}\n`;
  const data = raw ?? (deflate ? deflateSync(B(header + body)) : B(header + body));
  return Buffer.concat([B(`3 0 obj\n<< /Type /ObjStm /N ${objects.length} /First ${header.length}${filter ? ` /Filter ${filter}` : ''}${length ? ` /Length ${data.length}` : ''} >>\nstream\n`), data, B('\nendstream\nendobj\n')]);
};
const stream = (dict, bytes, eol = '\n') => Buffer.concat([B(`4 0 obj\n<< ${dict} /Length ${bytes.length} >>\nstream${eol}`), Buffer.isBuffer(bytes) ? bytes : B(bytes), B('\nendstream\nendobj\n')]);
let seed = 7;
const noise = (n) => { const b = Buffer.alloc(n); for (let i = 0; i < n; i++) { seed = (seed * 1103515245 + 12345) & 0x7fffffff; b[i] = seed & 0xff; } return b; };

const CASES = {
  'plain, with a font': pdf(FONT),
  'no font at all (a scan)': pdf(stream('/Type /XObject /Subtype /Image', noise(2000))),
  'a font only inside an object stream': pdf(objStm(['<< /Type /Font /Subtype /Type0 >>'])),
  'JavaScript in the structure': pdf(FONT, '5 0 obj\n<< /S /JavaScript /JS (app.alert(1)) >>\nendobj\n'),
  'JavaScript escaped as /Java#53cript': pdf(FONT, '5 0 obj\n<< /S /Java#53cript >>\nendobj\n'),
  'a launch action': pdf(FONT, '5 0 obj\n<< /S /Launch /F (calc.exe) >>\nendobj\n'),
  'embedded files': pdf(FONT, '5 0 obj\n<< /Names << /EmbeddedFiles 6 0 R >> >>\nendobj\n'),
  'an embedded file': pdf(FONT, '5 0 obj\n<< /Type /EmbeddedFile >>\nendobj\n'),
  'rich media': pdf(FONT, '5 0 obj\n<< /Subtype /RichMedia >>\nendobj\n'),
  'an XFA form': pdf(FONT, '5 0 obj\n<< /AcroForm << /XFA 7 0 R >> >>\nendobj\n'),
  'a name inside a string (a link about JavaScript)': pdf(FONT, '5 0 obj\n<< /URI (https://example.test/wiki/JavaScript) >>\nendobj\n'),
  'a name inside a hex string': pdf(FONT, '5 0 obj\n<< /K <2F4A53> /T (a /JS b) >>\nendobj\n'),
  'a name inside a comment': pdf(FONT, '5 0 obj\n<< /A 1 % /JavaScript here\n>>\nendobj\n'),
  'a name outside every object': pdf(FONT, '/JavaScript\n'),
  'a stray "(" in junk between objects': pdf(FONT, 'junk ( unclosed\n5 0 obj\n<< /S /JavaScript >>\nendobj\n'),
  'JavaScript inside an object stream': pdf(FONT, objStm(['<< /S /JavaScript /JS (x) >>'])),
  'a launch action inside an object stream': pdf(FONT, objStm(['<< /S /Launch >>', '<< /Type /Font >>'])),
  'JavaScript inside a string inside an object stream': pdf(FONT, objStm(['<< /T (see /JavaScript) >>'])),
  'a name in an object stream’s header': pdf(FONT, objStm(['<< >>'], { raw: deflateSync(B('10 0 /JS\n<< >>\n')) })),
  'an object stream that won’t inflate': pdf(FONT, objStm(['<< >>'], { raw: B('not deflate data at all') })),
  'an object stream with a filter we can’t open': pdf(FONT, objStm(['<< >>'], { filter: '/LZWDecode', deflate: false })),
  'an object stream with no filter': pdf(FONT, objStm(['<< /Type /Font >>'], { filter: null, deflate: false })),
  'an object stream with no length': pdf(FONT, objStm(['<< /Type /Font >>'], { length: false })),
  'an object stream with an indirect length': pdf(FONT, Buffer.concat([B('3 0 obj\n<< /Type /ObjStm /N 1 /First 5 /Filter /FlateDecode /Length 8 0 R >>\nstream\n'), deflateSync(B('10 0\n<< /Type /Font >>\n')), B('\r\n\nendstream\nendobj\n')])),
  'an object stream whose /N and offsets disagree': pdf(FONT, Buffer.concat([B('3 0 obj\n<< /Type /ObjStm /N 4 /First 4 /Filter /FlateDecode >>\nstream\n'), deflateSync(B('10 0<< >>')), B('\nendstream\nendobj\n')])),
  'a stream with no end': pdf(FONT, B('4 0 obj\n<< /Length 99 >>\nstream\nbytes that never end')),
  'CR LF after "stream"': pdf(FONT, stream('/Filter /FlateDecode', deflateSync(B('BT ET')), '\r\n')),
  'CR CR LF after "stream" (not a stream start)': pdf(FONT, stream('', B('/JavaScript inside'), '\r\r\n')),
  'a lone CR after "stream"': pdf(FONT, stream('', B('(text)'), '\r')),
  '"endstream" written as a stream keyword': pdf(FONT, B('4 0 obj\n<< >>\nendstream\nstream\n/JS\nendstream\nendobj\n')),
  'a stream whose bytes spell /JavaScript (never read)': pdf(FONT, stream('/Subtype /Image', B('xx /JavaScript /Launch yy'))),
  'encrypted: /Encrypt n g R': pdf(FONT, 'trailer\n<< /Encrypt 5 0 R >>\n'),
  'encrypted: /Encrypt<<': pdf(FONT, '5 0 obj\n<< /Encrypt<< /V 2 >> >>\nendobj\n'),
  'encrypted: NBSP and tabs between': pdf(FONT, Buffer.concat([B('trailer\n<< /Encrypt'), Buffer.from([0xa0, 0x09]), B('12\t0\nR >>\n')])),
  'not encrypted: /Encrypt 5 0 X': pdf(FONT, 'trailer\n<< /Encrypt 5 0 X >>\n'),
  'not encrypted: /EncryptMetadata false': pdf(FONT, '5 0 obj\n<< /EncryptMetadata false >>\nendobj\n'),
  '"/Encrypt" only inside a stream’s bytes': pdf(FONT, stream('/Subtype /Image', B('/Encrypt 5 0 R'))),
  'over the inflation budget': pdf(FONT, objStm(['<< >>'], { raw: deflateSync(Buffer.alloc(LIMITS.pdfInflated + 1024, 0x20)) })),
  'the header later in the first 1 KB': new Uint8Array(Buffer.concat([B(' '.repeat(500)), Buffer.from(pdf(FONT))])),
  'hand-made: three pages of text': linesPdf([[{ x: 72, y: 700, text: 'One line.' }], [{ x: 72, y: 700, text: 'Two.' }], [{ x: 72, y: 700, text: 'Three.' }]]),
  'hand-made: a scan': linesPdf([[], []]),
};

/** A 10 MB file of each kind (the size limit, exactly). */
function tenMb(kind) {
  const target = LIMITS.manuscriptBytes;
  const fill = (parts) => { const used = Buffer.concat(parts.map((p) => (Buffer.isBuffer(p) ? p : B(p)))).length + 400; return target - used; };
  if (kind === 'one picture') { const head = [FONT]; return pdf(...head, stream('/Subtype /Image', noise(fill(head) - 60))); }
  if (kind === 'many text streams') {
    const parts = [B(FONT)]; let n = 0, size = parts[0].length;
    while (size < target - 20_000) { const s = stream('/Filter /FlateDecode', deflateSync(B(`BT /F1 12 Tf 72 700 Td (Line ${n++} of the text, and more of it.) Tj ET `.repeat(40)))); parts.push(s); size += s.length; }
    return pdf(...parts);
  }
  if (kind === 'many object streams') {
    const parts = [B(FONT)]; let n = 0, size = parts[0].length;
    while (size < target - 40_000) { const o = objStm(Array.from({ length: 30 }, (_, i) => `<< /Type /Page /N ${n++} /Note (${'x'.repeat(i)}) >>`)); const s = stream('/Subtype /Image', noise(20_000)); parts.push(o, s); size += o.length + s.length; }
    return pdf(...parts);
  }
  if (kind === 'a scan') { const parts = []; return pdf(...parts, stream('/Type /XObject /Subtype /Image', noise(fill(parts) - 60))); }
  if (kind === 'active content at the end') { const tail = '5 0 obj\n<< /S /JavaScript >>\nendobj\n'; const head = [FONT]; return pdf(...head, stream('/Subtype /Image', noise(fill([...head, tail]) - 60)), tail); }
  if (kind === 'encrypted') { const tail = 'trailer\n<< /Encrypt 5 0 R >>\n'; return pdf(FONT, stream('/Subtype /Image', noise(fill([FONT, tail]) - 60)), tail); }
  throw new Error(kind);
}

async function same(name, bytes) {
  const [before, after] = await Promise.all([checkBefore(bytes), checkManuscript(bytes)]);
  assert.deepEqual(after, before, name);
  return after;
}

test('every edge case: the rewritten check answers exactly as the FTO-3.2 check did', async () => {
  const answers = {};
  for (const [name, bytes] of Object.entries(CASES)) answers[name] = (await same(name, bytes)).reason || 'accepted';
  // and the cases mean what they say (so "the same" isn't the same mistake twice)
  assert.equal(answers['plain, with a font'], 'accepted');
  assert.equal(answers['no font at all (a scan)'], 'no_text');
  assert.equal(answers['JavaScript in the structure'], 'pdf_active_content');
  assert.equal(answers['a name inside a string (a link about JavaScript)'], 'accepted');
  assert.equal(answers['JavaScript inside an object stream'], 'pdf_active_content');
  assert.equal(answers['an object stream that won’t inflate'], 'pdf_unreadable');
  assert.equal(answers['encrypted: NBSP and tabs between'], 'encrypted');
  assert.equal(answers['not encrypted: /Encrypt 5 0 X'], 'accepted');
  assert.equal(answers['"/Encrypt" only inside a stream’s bytes'], 'encrypted', 'as before: the whole file is searched');
  assert.equal(answers['over the inflation budget'], 'too_large_unpacked');
  assert.equal(answers['a stream whose bytes spell /JavaScript (never read)'], 'accepted');
});

test('every PDF in the test fixtures: the same answers', async () => {
  const dir = new URL('../fifty-to-one/files/', import.meta.url);
  const pdfs = readdirSync(dir).filter((f) => f.endsWith('.pdf'));
  assert.ok(pdfs.length >= 2);
  for (const f of pdfs) assert.equal((await same(f, new Uint8Array(readFileSync(new URL(f, dir))))).ok, true, f);
});

test('the FTO-3.1 producers’ full-size files (FTO_BIG_FILES), when they are here: the same answers', { skip: !process.env.FTO_BIG_FILES && 'FTO_BIG_FILES not set: the full-size files are made by scripts/fifty-to-one/make-test-files.mjs and kept out of the repo' }, async () => {
  const dir = process.env.FTO_BIG_FILES;
  assert.ok(existsSync(dir));
  const pdfs = readdirSync(dir).filter((f) => f.endsWith('.pdf'));
  assert.ok(pdfs.length >= 3, 'the LibreOffice, Chromium and 10 MB PDFs');
  for (const f of pdfs) await same(f, new Uint8Array(readFileSync(join(dir, f))));
});

test('a 10 MB file of each kind: the same answers', async () => {
  const want = { 'one picture': 'accepted', 'many text streams': 'accepted', 'many object streams': 'accepted', 'a scan': 'no_text', 'active content at the end': 'pdf_active_content', encrypted: 'encrypted' };
  for (const [kind, expected] of Object.entries(want)) {
    const bytes = tenMb(kind);
    assert.ok(bytes.length <= LIMITS.manuscriptBytes && bytes.length > LIMITS.manuscriptBytes - 100_000, `${kind}: ${bytes.length} bytes`);
    assert.equal((await same(kind, bytes)).reason || 'accepted', expected, kind);
  }
});

// ── FTO-3.4: object streams are read in pieces ───────────────────────────────────────────────
const PIECE = 16384;                                     // DecompressionStream's pieces here (asserted below)
const objStmOf = (text, n, first, { filter = true } = {}) => {
  const data = filter ? deflateSync(B(text)) : B(text);
  return Buffer.concat([B(`3 0 obj\n<< /Type /ObjStm /N ${n} /First ${first}${filter ? ' /Filter /FlateDecode' : ''} /Length ${data.length} >>\nstream\n`), data, B('\nendstream\nendobj\n')]);
};
/** Where each piece of a deflated stream's text ends, as the check reads it. */
async function pieceEnds(text) {
  const r = new Blob([deflateSync(B(text))]).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
  const ends = new Set();
  for (let at = 0; ;) { const { value, done } = await r.read(); if (done) break; at += value.length; ends.add(at); }
  return ends;
}
/** Two objects; `prefix + inner + suffix` is the second, with `inner` starting at text position `at`. */
function placed(prefix, inner, suffix, at) {
  for (let pad = 0; pad < at; pad++) {
    const obj0 = `<< /P${' '.repeat(pad)}>>\n`;
    const header = `10 0 11 ${obj0.length}\n`;
    if (header.length + obj0.length + prefix.length === at) return { text: header + obj0 + prefix + inner + suffix, n: 2, first: header.length };
  }
  throw new Error(`can't place at ${at}`);
}

test('FTO-3.4: names split across two pieces, in every setting: the same answers', async () => {
  const names = ['/JavaScript', '/JS', '/Java#53cript', '/Launch', '/EmbeddedFiles', '/XFA', '/JSX', '/Ja#76aScript#20'];
  const settings = { name: ['<< /S ', ' >>\n'], string: ['<< /T (see ', ') >>\n'], hex: ['<< /K <', '> >>\n'], comment: ['<< /A 1 % ', '\n>>\n'] };
  let cases = 0, refused = 0;
  for (const name of names) {
    for (const [setting, [prefix, suffix]] of Object.entries(settings)) {
      for (let k = 0; k <= name.length; k++) {
        const o = placed(prefix, name, suffix, PIECE - k);
        if (k === 1) assert.ok((await pieceEnds(o.text)).has(PIECE), 'the stream is read in 16 KB pieces');
        const answer = await same(`${name} in a ${setting}, ${k} before the boundary`, pdf(FONT, objStmOf(o.text, o.n, o.first)));
        cases++; if (answer.reason === 'pdf_active_content') refused++;
      }
    }
  }
  assert.ok(cases > 300 && refused > 50 && refused < cases, `${cases} cases, ${refused} refused`);
});

test('FTO-3.4: strings, <hex>, comments, "<<" and object starts split across two pieces: the same answers', async () => {
  const want = {};
  const at = (text, n, first) => pdf(FONT, objStmOf(text, n, first));
  const filler = (len) => 'w '.repeat(Math.ceil(len / 2)).slice(0, len);
  const one = (body) => { const h = '10 0\n'; return { text: h + body, first: h.length, n: 1 }; };
  const c = {};
  const lead = (text, upTo) => text + filler(upTo - text.length);
  // a string opened before the boundary and still open after it
  { const o = one(''); const b = lead(`<< /T (a long string ${'('}`, PIECE - o.first - 10); c['a string open across the boundary'] = one(`${b}${filler(20)} /JavaScript ) >>\n`); }
  // "\" the last character of a piece, escaping the ")" that opens the next
  { const o = one(''); const b = lead('<< /T (escaped ', PIECE - o.first - 1); c['"\\" last in a piece, escaping ")"'] = one(`${b}\\) /JavaScript ) >>\n`); }
  // "<" last in a piece: "<<" across it, then a name (a dictionary: refused)
  { const o = one(''); const b = lead('<< /A ', PIECE - o.first - 1); c['"<" last in a piece, "<" first in the next'] = one(`${b}<< /JavaScript 1 >> >>\n`); }
  // "<" last in a piece, then a name: a <hex> string
  { const o = one(''); const b = lead('<< /A ', PIECE - o.first - 1); c['"<" last in a piece, then a name (a hex string)'] = one(`${b}</JavaScript> >>\n`); }
  // a comment across the boundary; a name in it; and a name on the next line
  { const o = one(''); const b = lead('<< /A 1 % comment ', PIECE - o.first - 3); c['a comment across the boundary, a name in it'] = one(`${b}xxxxx /JavaScript\n>>\n`); }
  { const o = one(''); const b = lead('<< /A 1 % comment ', PIECE - o.first - 3); c['a comment ending after the boundary, then a name'] = one(`${b}xxx\r/JavaScript >>\n`); }
  // an object starting exactly at the boundary, after one whose string never closed
  {
    let header = '';
    for (let first = 10; first < 30; first++) { const h = `10 0 11 ${PIECE - first}\n`; if (h.length === first) header = h; }
    const first = header.length;
    assert.ok(first > 0);
    const obj0 = lead('<< /T (never closed ', PIECE);
    const text = header + obj0.slice(0, PIECE - first) + '/JavaScript >>\n';             // object 11 starts at PIECE, on the name
    c['an object starting exactly at the boundary, after an unclosed string'] = { text, n: 2, first };
    const text2 = header + obj0.slice(0, PIECE - first) + '(x /JavaScript) >>\n';
    c['an object starting exactly at the boundary, its name in a string'] = { text: text2, n: 2, first };
  }
  // a font marker split at every point, and one with a long run of spaces in it
  for (let k = 0; k <= 11; k++) { const o = placed('<< ', '/Type /Font', ' >>\n', PIECE - k); want[`/Type /Font split ${k} before`] = pdf(objStmOf(o.text, o.n, o.first)); }
  for (let k = 0; k <= 12; k++) { const o = placed('<< ', '/Type /Fonts', ' >>\n', PIECE - k); want[`/Type /Fonts split ${k} before`] = pdf(objStmOf(o.text, o.n, o.first)); }
  { const o = placed('<< ', `/Type${' '.repeat(40000)}/Font`, ' >>\n', PIECE - 3); want['/Type, 40,000 spaces, /Font'] = pdf(objStmOf(o.text, o.n, o.first)); }
  { const o = placed('<< ', '/Type /Type /Font', ' >>\n', PIECE - 7); want['/Type /Type /Font across the boundary'] = pdf(objStmOf(o.text, o.n, o.first)); }
  // not inflated: the file's own bytes in 64 KB pieces
  { const o = placed('<< /S ', '/JavaScript', ' >>\n', 65536 - 4); want['no filter: a name split at 64 KB'] = pdf(FONT, objStmOf(o.text, o.n, o.first, { filter: false })); }
  { const o = placed('<< /T (', '/JavaScript', ') >>\n', 65536 - 4); want['no filter: a name in a string, split at 64 KB'] = pdf(FONT, objStmOf(o.text, o.n, o.first, { filter: false })); }
  for (const [name, o] of Object.entries(c)) want[name] = at(o.text, o.n, o.first);
  const answers = {};
  for (const [name, bytes] of Object.entries(want)) answers[name] = (await same(name, bytes)).reason || 'accepted';
  assert.equal(answers['a string open across the boundary'], 'accepted');
  assert.equal(answers['"<" last in a piece, "<" first in the next'], 'pdf_active_content');
  assert.equal(answers['"<" last in a piece, then a name (a hex string)'], 'accepted');
  assert.equal(answers['a comment ending after the boundary, then a name'], 'pdf_active_content');
  assert.equal(answers['an object starting exactly at the boundary, after an unclosed string'], 'pdf_active_content');
  assert.equal(answers['/Type /Font split 5 before'], 'accepted');
  assert.equal(answers['/Type /Fonts split 5 before'], 'no_text');
  assert.equal(answers['/Type, 40,000 spaces, /Font'], 'accepted');
  assert.equal(answers['no filter: a name split at 64 KB'], 'pdf_active_content');
});

test('FTO-3.4: object-stream headers — longer than a piece, long and odd numbers, objects starting inside the header: the same answers', async () => {
  const want = {};
  // 2,000 objects: the header alone is longer than a piece, its numbers split across the boundary
  const many = (inner) => {
    const objs = Array.from({ length: 2000 }, (_, i) => (i === 1500 ? inner : `<< /N ${i} >>`));
    let body = ''; const pairs = [];
    objs.forEach((o, i) => { pairs.push(`${10 + i} ${body.length}`); body += `${o}\n`; });
    const header = `${pairs.join(' ')}\n`;
    return pdf(FONT, objStmOf(header + body, objs.length, header.length));
  };
  want['2,000 objects, a name in a string'] = many('<< /T (see /JavaScript) >>');
  want['2,000 objects, a name'] = many('<< /S /JavaScript >>');
  // one header token longer than any piece of reading would keep whole
  const tok = (t, inner = '<< /T (see /JavaScript) >>') => {
    const header = `10 0 11 ${t}\n`;
    return pdf(FONT, objStmOf(`${header}<< /A 1 >>\n${' '.repeat(20)}${inner}\n`, 2, header.length));
  };
  const Z = '0'.repeat(120);
  const odd = {
    'leading zeros': `${Z}11`, 'a long fraction of zeros': `11.${Z}`, 'a fraction that is not whole': `${Z}11.5`, 'a fraction lost to rounding': `11.${Z}1`,
    'rounded to a whole number': `9007199254740993.${'0'.repeat(80)}1`, 'a long exponent': `1.1e${Z}1`,
    'a tiny exponent': `11e-${Z}1`, 'too large': `1${'0'.repeat(400)}`, 'a point far along': `0.${'0'.repeat(300)}11e302`,
    'hex with leading zeros': `0x${Z}b`, 'a signed hex': `-0x${Z}b`, 'octal': `0o${Z}13`, 'binary': `0b${Z}1011`,
    'a plus sign': `+${Z}11`, 'a minus sign': `-${Z}11`, 'a lone point': `.${Z}`, 'an exponent with no digits': `${Z}11e`,
    'an underscore': `1_1${Z}`, 'a long string of nines': '9'.repeat(900), 'a long hex': `0x${'f'.repeat(300)}`,
  };
  for (const [name, t] of Object.entries(odd)) {
    want[`header token: ${name}`] = tok(t);
    want[`header token: ${name}, a name outside a string`] = tok(t, '<< /S /JavaScript >>');
  }
  // a long token straddling the first piece's end
  { const pad = '0'.repeat(PIECE); want['header token straddling the boundary'] = tok(`${pad}11`); }
  // where objects start: inside the header (read a second time), at 0, before 0, twins, past the end
  const starts = (pairs, body) => { const header = `${pairs}\n`; return pdf(FONT, objStmOf(header + body, pairs.split(' ').length / 2, header.length)); };
  want['an object starting inside the header'] = starts('10 -4 11 11', '<< /A 1 >> (x /JavaScript) >>\n');
  want['an object starting inside the header, a name outside'] = starts('10 -4 11 11', '<< /A 1 >> /JavaScript >>\n');
  want['an object starting at 0'] = starts('10 -12 11 11', '<< /A 1 >> (x /JavaScript) >>\n');
  want['an object starting before 0'] = starts('10 -99 11 11', '<< /A 1 >> (x /JavaScript) >>\n');
  want['twin starts'] = starts('10 3 11 3', '<< /T (x /JavaScript) >>\n');
  want['an object past the end'] = starts('10 0 11 99999', '<< /T (x /JavaScript) >>\n');
  want['/N larger than the header'] = pdf(FONT, objStmOf('10 0\n<< /A 1 >>\n', 5, 5));
  want['/First past the end'] = pdf(FONT, objStmOf('10 0\n<< /A 1 >>\n', 1, 999));
  want['/First 0, /N 0'] = pdf(FONT, objStmOf('<< /A 1 >>\n', 0, 0));
  want['/First 0, /N 0, a name'] = pdf(FONT, objStmOf('<< /S /JS >>\n', 0, 0));
  want['a header of spaces'] = pdf(FONT, objStmOf('     << /A 1 >>\n', 0, 5));
  want['a name in the header, cut by /First'] = pdf(FONT, objStmOf('10 0 /JSX\n<< >>\n', 1, 8));
  const answers = {};
  for (const [name, bytes] of Object.entries(want)) answers[name] = (await same(name, bytes)).reason || 'accepted';
  assert.equal(answers['2,000 objects, a name in a string'], 'accepted');
  assert.equal(answers['2,000 objects, a name'], 'pdf_active_content');
  assert.equal(answers['header token: leading zeros'], 'accepted');
  assert.equal(answers['header token: a fraction that is not whole'], 'pdf_active_content');
  assert.equal(answers['an object starting inside the header'], 'accepted');
  assert.equal(answers['twin starts'], 'pdf_active_content');
});

test('FTO-3.4: header numbers read in pieces equal Number()', () => {
  let seed2 = 11;
  const rnd = (n) => { seed2 = (seed2 * 1103515245 + 12345) & 0x7fffffff; return seed2 % n; };
  const alphabet = '0000000123456789+-.eExXoObBI_nfity';
  const samples = [];
  for (let i = 0; i < 4000; i++) { let t = ''; const len = 1 + rnd(140); for (let k = 0; k < len; k++) t += alphabet[rnd(alphabet.length)]; samples.push(t); }
  for (let i = 0; i < 2000; i++) {
    const d = (n) => Array.from({ length: n }, () => '0123456789'[rnd(10)]).join('');
    samples.push(`${['', '+', '-'][rnd(3)]}${'0'.repeat(rnd(90))}${d(rnd(900))}${rnd(2) ? `.${d(rnd(900))}` : ''}${rnd(2) ? `e${['', '+', '-'][rnd(3)]}${'0'.repeat(rnd(80))}${d(1 + rnd(4))}` : ''}`);
    samples.push(`0${'xob'[rnd(3)]}${'0'.repeat(rnd(90))}${d(rnd(200)).replace(/[89]/g, '1')}`);
  }
  samples.push('Infinity', '-Infinity', '+Infinity', `${'0'.repeat(70)}`, `-${'0'.repeat(70)}`, `0x${'0'.repeat(70)}`, `${'1'.repeat(70)}.`, `.${'5'.repeat(70)}`);
  for (const t of samples) {
    const h = new HeaderNumber();
    for (let i = 0; i < t.length;) { const k = 1 + rnd(40); h.feed(t.slice(i, i + k)); i += k; }
    assert.ok(Object.is(h.value(), Number(t)), `${t.slice(0, 60)}… (${t.length})`);
  }
});

// The frozen FTO-3.2 check needs about 2.4 GB and 8 seconds for each of these files, so it runs only
// when FTO_BUDGET_LEGACY is set (as the full-size files' part runs only with FTO_BIG_FILES); every
// run checks today's answers, which that comparison showed to be the frozen check's.
const WITH_LEGACY = Boolean(process.env.FTO_BUDGET_LEGACY) && totalmem() >= 6 * 1024 ** 3;
test(`FTO-3.4: a stream that inflates to just under, exactly at and just over the budget: ${WITH_LEGACY ? 'the same answers as the frozen check' : 'the answers (the frozen check’s comparison: FTO_BUDGET_LEGACY=1)'}`, async () => {
  const budget = LIMITS.pdfInflated;
  const file = (size, tail = '') => {
    const header = '10 0\n';
    const obj = '<< /Type /Page >>';
    const text = Buffer.concat([B(header + obj), Buffer.alloc(size - header.length - obj.length - tail.length, 0x20), B(tail)]);
    assert.equal(text.length, size);
    return pdf(FONT, objStmOf(text.toString('latin1'), 1, header.length));
  };
  const files = {
    'just under the budget': file(budget - 1),
    'exactly at the budget': file(budget),
    'exactly at the budget, a refused name as its last bytes': file(budget, ' /JavaScript'),
    'exactly at the budget, a name in a string at its end': file(budget, ' (/JavaScript)'),
    'just over the budget': file(budget + 1),
  };
  const dir = mkdtempSync(join(tmpdir(), 'fto34-budget-'));
  try {
    for (const [name, bytes] of Object.entries(files)) writeFileSync(join(dir, `${name}.pdf`), bytes);
    // the frozen check builds the whole text as one string: it runs in its own process, with room
    const legacy = fileURLToPath(new URL('../fifty-to-one/legacy/fiftyToOneEntry.fto32.mjs', import.meta.url));
    const code = `import { readFileSync } from 'node:fs'; const { checkManuscript } = await import(${JSON.stringify(legacy)}); const out = {};
      for (const n of ${JSON.stringify(Object.keys(files))}) out[n] = await checkManuscript(new Uint8Array(readFileSync(${JSON.stringify(dir)} + '/' + n + '.pdf')));
      console.log(JSON.stringify(out));`;
    let before = null;
    if (WITH_LEGACY) {
      const run = spawnSync(process.execPath, ['--max-old-space-size=6144', '--input-type=module', '-e', code], { encoding: 'utf8', timeout: 600_000, maxBuffer: 1 << 20 });
      assert.equal(run.status, 0, `the frozen check's process: status ${run.status}, signal ${run.signal}; ${run.stderr.slice(-300)}`);
      before = JSON.parse(run.stdout.trim().split('\n').pop());
    }
    const answers = {};
    for (const [name, bytes] of Object.entries(files)) {
      const after = await checkManuscript(bytes);
      if (before) assert.deepEqual(after, before[name], name);
      answers[name] = after.reason || 'accepted';
    }
    assert.deepEqual(answers, {
      'just under the budget': 'accepted',
      'exactly at the budget': 'accepted',
      'exactly at the budget, a refused name as its last bytes': 'pdf_active_content',
      'exactly at the budget, a name in a string at its end': 'accepted',
      'just over the budget': 'too_large_unpacked',
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
