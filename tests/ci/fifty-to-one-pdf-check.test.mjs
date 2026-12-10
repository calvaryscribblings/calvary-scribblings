// FTO-3.3 — the PDF check, rewritten to scan bytes in place, must decide EXACTLY as the FTO-3.2 check
// did. Both run on the same files and every answer must be identical:
//   · every PDF in the test fixtures (the FTO-3.1 producers' files: LibreOffice and Chromium, and the
//     hand-made ones), and the FTO-3.1 producers' full-size files when FTO_BIG_FILES names their folder
//   · the edge cases: JavaScript, launch actions, embedded files, rich media, XFA, names escaped with #,
//     names inside strings and comments, encryption in every spelling, broken and unopenable object
//     streams, a stream with no end, odd line ends, an indirect length, the inflation budget, a scan
//   · a 10 MB file of each kind
// The FTO-3.2 check is frozen in tests/fifty-to-one/legacy/fiftyToOneEntry.fto32.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { checkManuscript, LIMITS } from '../../app/lib/fiftyToOneEntry.js';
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
