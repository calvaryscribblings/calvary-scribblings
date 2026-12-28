// FTO-2.1 — the Fifty to One entry rules (app/lib/fiftyToOneEntry.js) and the id kinds.
//
//   node --test tests/ci/fifty-to-one-entry.test.mjs      (npm run test:ci)
//
// Pure: no Firebase, no network. Every manuscript here is built in memory: a real .docx-shaped ZIP
// and real PDFs, then one of each thing that must be refused (macros, an old .doc, a template, a
// zip bomb, an encrypted part, JavaScript in a PDF, plain and hidden in a compressed stream).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync, deflateSync, crc32 } from 'node:zlib';
import {
  MANUSCRIPT_REASONS, CONSENTS, DOCX_TYPE, ENTRIES_BUCKET, FTO_PATHS, LIMITS, OBJECTS, PDF_TYPE, RULES_VERSION,
  checkManuscript, countWords, validateEntryFields, wordTextLetters, TEXT_HEAD, oversizeReason, OVERSIZE_READ_MAX,
} from '../../app/lib/fiftyToOneEntry.js';
import { isId } from '../../app/lib/ids.js';
import { MANUSCRIPT_MESSAGES } from '../../app/lib/fiftyToOneCopy.js';
import { oversize } from '../fifty-to-one/fixtures.mjs';

// ── a minimal ZIP writer (stored or deflated parts) ──────────────────────────────────────────
function zip(files, { encryptFirst = false, sizes = {} } = {}) {
  const locals = []; const centrals = []; let offset = 0;
  for (const [i, [name, text, method = 8]] of files.entries()) {
    const raw = typeof text === 'string' ? Buffer.from(text) : Buffer.from(text.buffer ? new Uint8Array(text) : text);
    const data = method === 8 ? deflateRawSync(raw) : raw;
    const nameB = Buffer.from(name);
    const flags = encryptFirst && i === 0 ? 1 : 0;
    const usize = sizes[name] ?? raw.length;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(flags, 6);
    local.writeUInt16LE(method, 8); local.writeUInt32LE(crc32(raw), 14);
    local.writeUInt32LE(data.length, 18); local.writeUInt32LE(usize, 22); local.writeUInt16LE(nameB.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6);
    central.writeUInt16LE(flags, 8); central.writeUInt16LE(method, 10); central.writeUInt32LE(crc32(raw), 16);
    central.writeUInt32LE(data.length, 20); central.writeUInt32LE(usize, 24); central.writeUInt16LE(nameB.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, nameB, data); centrals.push(central, nameB);
    offset += 30 + nameB.length + data.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...locals, cd, end]));
}

const MAIN = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml';
const types = (main = MAIN) => `<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/word/document.xml" ContentType="${main}"/></Types>`;
const DOC_XML = '<w:document><w:body><w:p><w:r><w:t>Chapter One. The road was long, and the dust came in the night, as it always did, so that by morning the city had been sanded down to its outlines.</w:t></w:r></w:p></w:body></w:document>';   // FTO-3.1: enough text for the door check
const docx = (extra = [], main = MAIN) => zip([['[Content_Types].xml', types(main)], ['_rels/.rels', '<Relationships/>'], ['word/document.xml', DOC_XML], ...extra]);

const FONT_OBJ = '9 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman >>\nendobj\n';   // FTO-3.1: the door check needs a font
const pdf = (body) => new Uint8Array(Buffer.from(`%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n${FONT_OBJ}${body}\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n`, 'latin1'));
// An object stream as an exporter writes one: a header of "number offset" pairs, then the objects.
const flateStream = (...objects) => {
  let body = ''; const pairs = [];
  objects.forEach((o, i) => { pairs.push(`${10 + i} ${body.length}`); body += `${o}\n`; });
  const header = `${pairs.join(' ')}\n`;
  const data = deflateSync(Buffer.from(header + body, 'latin1'));
  return Buffer.concat([Buffer.from(`3 0 obj\n<< /Type /ObjStm /N ${objects.length} /First ${header.length} /Filter /FlateDecode /Length ${data.length} >>\nstream\n`, 'latin1'), data, Buffer.from('\nendstream\nendobj\n', 'latin1')]);
};
const pdfWith = (buf) => new Uint8Array(Buffer.concat([Buffer.from(`%PDF-1.7\n${FONT_OBJ}`, 'latin1'), buf, Buffer.from('trailer\n<< /Root 1 0 R >>\n%%EOF\n', 'latin1')]));

// ── the manuscript ─────────────────────────────────────────────────────────────────────────
test('a .docx is accepted by its content, and stored as a .docx', async () => {
  assert.deepEqual(await checkManuscript(docx()), { ok: true, kind: 'docx', ext: 'docx', contentType: DOCX_TYPE });
  assert.equal((await checkManuscript(docx(), DOCX_TYPE)).ok, true);
});

test('a PDF is accepted by its content', async () => {
  assert.deepEqual(await checkManuscript(pdf('')), { ok: true, kind: 'pdf', ext: 'pdf', contentType: PDF_TYPE });
  const clean = pdfWith(flateStream('<< /Type /Page /Contents 4 0 R >>'));
  assert.equal((await checkManuscript(clean, PDF_TYPE)).ok, true);
});

test('macro-enabled Word files are refused, however they are named', async () => {
  assert.equal((await checkManuscript(docx([['word/vbaProject.bin', 'macro']]))).reason, 'macros');
  assert.equal((await checkManuscript(docx([], 'application/vnd.ms-word.document.macroEnabled.main+xml'))).reason, 'macros');
  assert.equal((await checkManuscript(docx([['word/vbaData.xml', '<x/>']]))).reason, 'macros');
  assert.equal((await checkManuscript(docx([['word/activeX/activeX1.xml', '<x/>']]))).reason, 'macros');
  });

// FTO-2.2: Word records the template a document came from as an external relationship. A local
// template must pass (nearly every Word file carries one); a remote one is template injection.
const REL = (type) => `http://schemas.openxmlformats.org/officeDocument/2006/relationships/${type}`;
const withRel = (type, target, file = 'word/_rels/settings.xml.rels') => docx([
  ['word/settings.xml', '<w:settings/>'],
  [file, `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL(type)}" Target="${target}" TargetMode="External"/></Relationships>`],
]);

test('a local attached template passes: Windows, Mac and relative', async () => {
  for (const t of [
    'file:///C:\\Users\\ada\\AppData\\Roaming\\Microsoft\\Templates\\Normal.dotm',
    'file:///C:/Users/ada/Documents/Custom%20Office%20Templates/Novel.dotx',
    'file:///Users/ada/Library/Group%20Containers/UBF8T346G9.Office/User%20Content.localized/Templates.localized/Normal.dotm',
    'file://localhost/Users/ada/Normal.dotm',
    'Normal.dotm',
    'C:\\Templates\\Normal.dotm',
  ]) assert.equal((await checkManuscript(withRel('attachedTemplate', t))).ok, true, t);
});

test('a template, sub-document, frame or OLE link to another machine is refused', async () => {
  for (const [type, t] of [
    ['attachedTemplate', 'http://203.0.113.7/t.dotm'],
    ['attachedTemplate', 'https://example.test/a?x=1&amp;y=2'],
    ['attachedTemplate', '\\\\fileserver\\share\\Normal.dotm'],
    ['attachedTemplate', 'file://fileserver/share/Normal.dotm'],
    ['attachedTemplate', 'smb://fileserver/share/t.dotm'],
    ['subDocument', 'https://example.test/part.docx'],
    ['frame', 'https://example.test/frame.html'],
    ['oleObject', 'http://example.test/o.bin'],
  ]) assert.equal((await checkManuscript(withRel(type, t))).reason, 'remote_link', `${type} ${t}`);
  // the same link in the document's own relationships is found too
  assert.equal((await checkManuscript(withRel('attachedTemplate', 'https://example.test/t.dotm', 'word/_rels/document.xml.rels'))).reason, 'remote_link');
});

test('hyperlinks and linked pictures are not code, and pass', async () => {
  assert.equal((await checkManuscript(withRel('hyperlink', 'https://calvaryscribblings.co.uk/', 'word/_rels/document.xml.rels'))).ok, true);
  assert.equal((await checkManuscript(withRel('image', 'https://example.test/cover.png', 'word/_rels/document.xml.rels'))).ok, true);
});

test('a link whose address mentions JavaScript is text, not JavaScript', async () => {
  assert.equal((await checkManuscript(pdf('3 0 obj << /S /URI /URI (https://en.wikipedia.org/wiki/JavaScript) >> endobj'))).ok, true);
  assert.equal((await checkManuscript(pdf('3 0 obj << /S /URI /URI (https://example.test/a\\)b/XFA) >> endobj'))).ok, true);
  assert.equal((await checkManuscript(pdfWith(flateStream('<< /S /URI /URI (https://en.wikipedia.org/wiki/JavaScript) >>')))).ok, true);
});

test('a planted "(" cannot hide an action: names are read from the start of their own object', async () => {
  // junk a reader never parses, then a real object
  assert.equal((await checkManuscript(pdf('junk ( \n2 0 obj << /S /JavaScript /JS (x) >> endobj\n )'))).reason, 'pdf_active_content');
  // a name outside every object (in junk or the trailer) refuses the file
  assert.equal((await checkManuscript(pdf('junk /JavaScript junk'))).reason, 'pdf_active_content');
  // inside an object stream, from the offset its header gives, after a harmless object
  assert.equal((await checkManuscript(pdfWith(flateStream('<< /Type /Page >> (', '<< /S /JavaScript /JS (x) >>')))).reason, 'pdf_active_content');
  // an object stream whose header cannot be read is refused
  const bad = Buffer.concat([Buffer.from('3 0 obj\n<< /Type /ObjStm /Filter /FlateDecode >>\nstream\n', 'latin1'), deflateSync(Buffer.from('<< /Type /Page >>')), Buffer.from('\nendstream\nendobj\n', 'latin1')]);
  assert.equal((await checkManuscript(pdfWith(bad))).reason, 'pdf_active_content');
});

test('a native Word chart (an embedded .xlsx) passes; a binary OLE object or a macro sheet does not', async () => {
  const sheet = (extra = []) => Buffer.from(zip([['[Content_Types].xml', types('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml')], ['xl/workbook.xml', '<workbook/>'], ...extra]));
  assert.equal((await checkManuscript(docx([['word/embeddings/Microsoft_Excel_Worksheet.xlsx', sheet(), 0]]))).ok, true);
  assert.equal((await checkManuscript(docx([['word/embeddings/Microsoft_Excel_Worksheet.xlsx', sheet([['xl/vbaProject.bin', 'm']]), 0]]))).reason, 'embedded_object');
  assert.equal((await checkManuscript(docx([['word/embeddings/oleObject1.bin', 'ole']]))).reason, 'embedded_object');
  assert.equal((await checkManuscript(docx([['word/embeddings/Sheet1.xls', 'ole']]))).reason, 'embedded_object');
});

test('a font or picture whose bytes happen to spell a refused name passes', async () => {
  const font = Buffer.concat([Buffer.from('5 0 obj\n<< /Length 12 /Filter /FlateDecode >>\nstream\n', 'latin1'), Buffer.from('xx/JS yy/XFA'), Buffer.from('\nendstream\nendobj\n', 'latin1')]);
  assert.equal((await checkManuscript(pdfWith(font))).ok, true);
});

test('a Word template, a plain ZIP and an old .doc are refused', async () => {
  assert.equal((await checkManuscript(docx([], 'application/vnd.openxmlformats-officedocument.wordprocessingml.template.main+xml'))).reason, 'word_template');
  assert.equal((await checkManuscript(zip([['notes.txt', 'hello']]))).reason, 'not_a_docx');
  const ole = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0, 0, 0]);
  assert.equal((await checkManuscript(ole)).reason, 'old_word_format');
});

test('a PDF header a few bytes in is still a PDF (ISO 32000 allows the first 1,024 bytes)', async () => {
  const shifted = new Uint8Array(Buffer.concat([Buffer.from('\r\n  '), Buffer.from(pdf(''))]));
  assert.equal((await checkManuscript(shifted)).ok, true);
  const late = new Uint8Array(Buffer.concat([Buffer.alloc(2000, 0x20), Buffer.from(pdf(''))]));
  assert.equal((await checkManuscript(late)).reason, 'wrong_type');
});

test('a name or a declared type cannot make a file something it is not', async () => {
  const text = new Uint8Array(Buffer.from('Chapter One. It was a dark night.'));
  assert.equal((await checkManuscript(text, DOCX_TYPE)).reason, 'wrong_type');
  assert.equal((await checkManuscript(pdf(''), DOCX_TYPE)).reason, 'type_mismatch');
  assert.equal((await checkManuscript(docx(), PDF_TYPE)).reason, 'type_mismatch');
});

test('zip bombs, encrypted parts and broken archives are refused', async () => {
  const bomb = docx([['word/media/huge.bin', 'x']]);
  const big = zip([['[Content_Types].xml', types()], ['word/document.xml', DOC_XML], ['word/media/huge.bin', 'x']], { sizes: { 'word/media/huge.bin': LIMITS.zipUncompressed + 1 } });
  assert.equal((await checkManuscript(bomb)).ok, true);
  assert.equal((await checkManuscript(big)).reason, 'too_large_unpacked');
  const many = zip(Array.from({ length: LIMITS.zipEntries + 1 }, (_, i) => [`p${i}.xml`, '<x/>', 0]));
  assert.equal((await checkManuscript(many)).reason, 'too_many_parts');
  assert.equal((await checkManuscript(zip([['[Content_Types].xml', types()], ['word/document.xml', DOC_XML]], { encryptFirst: true }))).reason, 'encrypted');
  assert.equal((await checkManuscript(docx().slice(0, 200))).reason, 'not_a_zip');
});

test('F8: a PDF that can run JavaScript, launch or carry files is refused', async () => {
  assert.equal((await checkManuscript(pdf('2 0 obj << /S /JavaScript /JS (app.alert(1)) >> endobj'))).reason, 'pdf_active_content');
  assert.equal((await checkManuscript(pdf('2 0 obj << /OpenAction << /S /Launch /F (x.exe) >> >> endobj'))).reason, 'pdf_active_content');
  assert.equal((await checkManuscript(pdf('2 0 obj << /Names << /EmbeddedFiles 5 0 R >> >> endobj'))).reason, 'pdf_active_content');
  assert.equal((await checkManuscript(pdf('2 0 obj << /AcroForm << /XFA 6 0 R >> >> endobj'))).reason, 'pdf_active_content');
  // a name written with #xx escapes is the same name
  assert.equal((await checkManuscript(pdf('2 0 obj << /S /J#61vaScript >> endobj'))).reason, 'pdf_active_content');
  // hidden inside a compressed object stream
  assert.equal((await checkManuscript(pdfWith(flateStream('<< /S /JavaScript /JS (x) >>')))).reason, 'pdf_active_content');
  // a word in the text is not a name
  assert.equal((await checkManuscript(pdf('(JavaScript is a language)'))).ok, true);
});

test('a compressed PDF stream that will not open is refused; image streams are not opened', async () => {
  const broken = Buffer.concat([Buffer.from('3 0 obj\n<< /Type /ObjStm /Filter /FlateDecode >>\nstream\n', 'latin1'), Buffer.from('not deflate data at all'), Buffer.from('\nendstream\nendobj\n', 'latin1')]);
  assert.equal((await checkManuscript(pdfWith(broken))).reason, 'pdf_unreadable');
  const image = Buffer.concat([Buffer.from('4 0 obj\n<< /Type /XObject /Subtype /Image /Filter /FlateDecode >>\nstream\n', 'latin1'), Buffer.from([1, 2, 3, 4, 5]), Buffer.from('\nendstream\nendobj\n', 'latin1')]);
  assert.equal((await checkManuscript(pdfWith(image))).ok, true);
});

test('size: empty and over 10 MB are refused; exactly 10 MB is allowed', async () => {
  assert.equal((await checkManuscript(new Uint8Array(0))).reason, 'empty');
  const over = new Uint8Array(LIMITS.manuscriptBytes + 1); over.set(Buffer.from('%PDF-'));
  assert.equal((await checkManuscript(over)).reason, 'too_large');
  const exact = new Uint8Array(LIMITS.manuscriptBytes); exact.set(Buffer.from(`%PDF-1.7\n${FONT_OBJ}`));   // FTO-3.1: with a font
  assert.equal((await checkManuscript(exact)).ok, true);
});

test('FTO-5: over 10 MB the form learns whether it is a scan; checkManuscript still answers by size alone', async () => {
  const file = (bytes, size = bytes.length) => { const f = { size, reads: 0, arrayBuffer: async () => { f.reads += 1; return bytes; } }; return f; };
  for (const [kind, reason] of [['scan', 'no_text'], ['pdf', 'too_large'], ['docx', 'too_large'], ['junk', 'too_large']]) {
    const bytes = oversize(kind, 11);
    assert.equal(await oversizeReason(new Blob([bytes])), reason, kind);
    assert.deepEqual(await checkManuscript(bytes), { ok: false, reason: 'too_large' }, kind);
  }
  // up to 100 MB is read; a byte more isn't
  assert.equal(OVERSIZE_READ_MAX, 100 * 1024 * 1024);
  const scan = oversize('scan', 11);
  const edge = file(scan, OVERSIZE_READ_MAX), past = file(scan, OVERSIZE_READ_MAX + 1);
  assert.deepEqual([await oversizeReason(edge), edge.reads], ['no_text', 1]);
  assert.deepEqual([await oversizeReason(past), past.reads], ['too_large', 0]);
  assert.equal(await oversizeReason({ size: 11 * 1024 * 1024, arrayBuffer: async () => { throw new Error('gone'); } }), 'too_large');
  assert.equal(MANUSCRIPT_MESSAGES.too_large, 'This file is over 10 MB. Save a smaller copy and choose it again.');
  // the form alone uses it
  const { readFileSync } = await import('node:fs');
  assert.doesNotMatch(readFileSync(new URL('../../functions/api/fifty-to-one/enter.js', import.meta.url), 'utf8'), /oversizeReason/);
});

test('FTO-3.1, ruling 5: the door check — a file with no readable text is turned away, decided from its structure', async () => {
  // a scanned PDF: pages of pictures, no font anywhere
  const scan = new Uint8Array(Buffer.from('%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n3 0 obj\n<< /Type /XObject /Subtype /Image /Width 10 /Height 10 >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n', 'latin1'));
  assert.equal((await checkManuscript(scan)).reason, 'no_text');
  // a font inside a compressed object stream counts (every modern exporter packs them there)
  const packed = new Uint8Array(Buffer.concat([Buffer.from('%PDF-1.7\n', 'latin1'), flateStream('<< /Type /Font /Subtype /Type0 /BaseFont /ABCDEF+Garamond >>'), Buffer.from('trailer\n<< /Root 1 0 R >>\n%%EOF\n', 'latin1')]));
  assert.equal((await checkManuscript(packed)).ok, true);
  assert.equal((await checkManuscript(new Uint8Array(Buffer.concat([Buffer.from('%PDF-1.7\n', 'latin1'), flateStream('<< /Type /XObject /Subtype /Image >>'), Buffer.from('trailer\n<< /Root 1 0 R >>\n%%EOF\n', 'latin1')])))).reason, 'no_text');
  // a Word file of pictures: next to no text in the document part
  const pictures = zip([['[Content_Types].xml', types()], ['_rels/.rels', '<Relationships/>'], ['word/document.xml', '<w:document><w:body><w:p><w:r><w:drawing/></w:r></w:p><w:p><w:r><w:t>1</w:t></w:r></w:p></w:body></w:document>']]);
  assert.equal((await checkManuscript(pictures)).reason, 'no_text');
  assert.equal(wordTextLetters('<w:t xml:space="preserve">Ab 12 !</w:t><w:t>c</w:t>'), 5);
  // ordinary text passes; a document part still going past TEXT_HEAD with little text is let through
  assert.equal((await checkManuscript(docx())).ok, true);
  const long = zip([['[Content_Types].xml', types()], ['_rels/.rels', '<Relationships/>'], ['word/document.xml', `<w:document><w:body>${'<w:p><w:r><w:drawing/></w:r></w:p>'.repeat(Math.ceil(TEXT_HEAD / 30))}</w:body></w:document>`]]);
  assert.equal((await checkManuscript(long)).ok, true);
  assert.equal(MANUSCRIPT_REASONS.no_text, 'no_text');
});

// ── the fields ─────────────────────────────────────────────────────────────────────────────
const ALL_TICKS = Object.fromEntries(CONSENTS.map(([k]) => [k, true]));
const good = (over = {}) => ({
  fullName: '  Ada Writer ', penName: '', title: 'The Long Road', country: 'NG', wordCount: 72000,
  synopsis: 'A woman walks home.\n\nShe finds the house gone.', consents: ALL_TICKS, ...over,
});

test('countWords counts words, not spaces or punctuation', () => {
  assert.equal(countWords('one two  three\nfour\tfive'), 5);
  assert.equal(countWords(' — … '), 0);
  assert.equal(countWords('Ọmọ ọba, 1967.'), 3);
  assert.equal(countWords(null), 0);
});

test('a complete entry passes, cleaned', () => {
  const r = validateEntryFields(good(), { rulesVersion: '2026-12-20' });
  assert.equal(r.ok, true);
  assert.equal(r.value.fullName, 'Ada Writer');
  assert.equal(r.value.penName, null);
  assert.equal(r.value.wordCount, 72000);
  assert.equal(r.value.synopsisWords, 9);
  assert.equal(r.value.rulesVersion, '2026-12-20');
  assert.equal(Object.keys(r.value.consents).length, 7);
});

test('the word count: 40,000 to 100,000, whole numbers only', () => {
  const at = (wordCount) => validateEntryFields(good({ wordCount }), { rulesVersion: 'v' });
  assert.equal(at(40000).ok, true);
  assert.equal(at(100000).ok, true);
  assert.equal(at('85000').ok, true);
  assert.equal(at(39999).errors.wordCount, 'too_short');
  assert.equal(at(100001).errors.wordCount, 'too_long');
  assert.equal(at(50000.5).errors.wordCount, 'invalid');
  assert.equal(at('85,000').errors.wordCount, 'invalid');
  assert.equal(at('').errors.wordCount, 'required');
});

test('the synopsis: up to 500 words', () => {
  const words = (n) => Array.from({ length: n }, (_, i) => `w${i}`).join(' ');
  assert.equal(validateEntryFields(good({ synopsis: words(500) }), { rulesVersion: 'v' }).ok, true);
  assert.equal(validateEntryFields(good({ synopsis: words(501) }), { rulesVersion: 'v' }).errors.synopsis, 'too_long');
  assert.equal(validateEntryFields(good({ synopsis: 'x'.repeat(LIMITS.synopsisChars + 1) }), { rulesVersion: 'v' }).errors.synopsis, 'too_long');
  assert.equal(validateEntryFields(good({ synopsis: 'bad\u0000byte' }), { rulesVersion: 'v' }).errors.synopsis, 'invalid');
  assert.equal(validateEntryFields(good({ synopsis: '   ' }), { rulesVersion: 'v' }).errors.synopsis, 'required');
});

test('names, title and country', () => {
  const v = (o) => validateEntryFields(good(o), { rulesVersion: 'v' });
  assert.equal(v({ fullName: '' }).errors.fullName, 'required');
  assert.equal(v({ fullName: 'x'.repeat(121) }).errors.fullName, 'too_long');
  assert.equal(v({ fullName: 'Ada\nWriter' }).errors.fullName, 'invalid');
  assert.equal(v({ penName: 'A. W.' }).value.penName, 'A. W.');
  assert.equal(v({ title: 'x'.repeat(201) }).errors.title, 'too_long');
  assert.equal(v({ country: 'ZZ' }).errors.country, 'invalid');
  assert.equal(v({ country: '' }).errors.country, 'required');
  assert.equal(v({ country: 'GB' }).ok, true);
});

test('every tick box must be ticked, and no entry is possible before the rules are published', () => {
  const ticks = { ...ALL_TICKS, nameKeptOut: false };
  assert.deepEqual(validateEntryFields(good({ consents: ticks }), { rulesVersion: 'v' }).errors.consents, ['nameKeptOut']);
  assert.equal(validateEntryFields(good({ consents: { ...ALL_TICKS, adult: 'yes' } }), { rulesVersion: 'v' }).ok, false);
  // FTO-2.7: the rules are published, so RULES_VERSION is their London date and the entry stores it;
  // with no version (as before 10 Dec 2026) nothing can be entered
  assert.match(RULES_VERSION, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(validateEntryFields(good()).value.rulesVersion, RULES_VERSION);
  assert.equal(validateEntryFields(good(), { rulesVersion: null }).errors.rules, 'not_published');
});

// ── names, ids and places ──────────────────────────────────────────────────────────────────
test('entry numbers and test numbers are id kinds', () => {
  assert.ok(isId('entryNo', 'F2O-001'));
  assert.ok(isId('entryNo', 'F2O-050'));
  assert.ok(!isId('entryNo', 'F2O-1'));
  assert.ok(!isId('entryNo', 'f2o-001'));
  assert.ok(!isId('entryNo', 'F2O-001/x'));
  assert.ok(isId('testEntryNo', 'T-001'));
  assert.ok(!isId('testEntryNo', 'F2O-001'));
});

test('where things live: two closed nodes and the manuscripts’ own bucket', () => {
  assert.equal(FTO_PATHS.entry('F2O-001'), 'fifty_to_one/entries/F2O-001');
  assert.equal(FTO_PATHS.identity('F2O-001'), 'fifty_to_one_identities/F2O-001');
  assert.equal(OBJECTS.manuscript('F2O-001', 'pdf'), 'entries/F2O-001/manuscript.pdf');
  assert.equal(OBJECTS.synopsis('F2O-001'), 'entries/F2O-001/synopsis.txt');
  assert.equal(ENTRIES_BUCKET, 'calvary-scribblings-fifty-to-one-entries');
  assert.notEqual(ENTRIES_BUCKET, 'calvary-scribblings.firebasestorage.app');
});

test('a password-protected .docx is reported as password-protected, not as an old .doc', async () => {
  const name = Buffer.from('EncryptedPackage', 'utf16le');
  const ole = new Uint8Array(Buffer.concat([Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), Buffer.alloc(500), name, Buffer.alloc(100)]));
  assert.equal((await checkManuscript(ole)).reason, 'encrypted');
});

test('every reason the check can give has a message group', async () => {
  const seen = new Set(['wrong_type', 'old_word_format', 'word_template', 'too_large', 'empty', 'not_a_zip', 'zip64', 'too_many_parts',
    'too_large_unpacked', 'not_a_docx', 'pdf_unreadable', 'encrypted', 'type_mismatch', 'macros', 'embedded_object', 'remote_link', 'pdf_active_content']);
  const src = (await import('node:fs')).readFileSync(new URL('../../app/lib/fiftyToOneEntry.js', import.meta.url), 'utf8');
  for (const m of src.matchAll(/reason: '([a-z_0-9]+)'/g)) seen.add(m[1]);
  for (const m of src.matchAll(/return '([a-z_0-9]+)';/g)) seen.add(m[1]);
  for (const r of seen) assert.ok(MANUSCRIPT_REASONS[r], `no message group for ${r}`);
});
