// FTO-3.1 — the reading copy (ruling 1) and the names check (rulings 2, 3), pure: no network, no
// database. scripts/fifty-to-one/reading-copy.mjs and names-check.mjs.
//
//   · real producers: the same invented novel as Word from pandoc and LibreOffice, and as PDF from
//     LibreOffice and Chromium (Skia, the engine Google Docs' PDFs are drawn with), made by
//     scripts/fifty-to-one/make-test-files.mjs --small and committed (tests/fifty-to-one/files/): all
//     four must read the same
//   · made-up Word edge cases: tracked changes, hidden text, fields, footnotes, headers and footers,
//     comments, text boxes, scene breaks, headings
//   · made-up PDFs: running headers, page numbers, hyphenation, italics by the font's name, a scan
//   · the name search; the judges' copy (names and passages out, never a name taken out left in); the cuts

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readingCopy, paragraphText, CopyError, looksLikeHeading, looksLikeBreak } from '../../scripts/fifty-to-one/reading-copy.mjs';
import { findNames, judgesCopy, nameVariants, cutsFor, NAME_REMOVED, PASSAGE_REMOVED, allSettled, findContacts } from '../../scripts/fifty-to-one/names-check.mjs';
import { groupHits, groupHead, nameWords, CONTACT_HEAD, CONTACT_REMOVED } from '../../app/lib/fiftyToOneNames.js';
import { countWords } from '../../app/lib/fiftyToOneEntry.js';
import { HIT_KEY, copyStateOf, outOfRange, settledCount } from '../../app/lib/fiftyToOneJudging.js';
import { zip, linesPdf } from '../fifty-to-one/fixtures.mjs';
import { pagesDocx, pagesNovel, prose, OPENING, SIGN, PAGES_STYLES } from '../fifty-to-one/pages-files.mjs';

const file = (n) => readFileSync(new URL(`../fifty-to-one/files/${n}`, import.meta.url));
const texts = (c) => c.paragraphs.map((p) => (p.k === 'break' ? '* * *' : `${p.k}:${paragraphText(p)}`));
const NAMES = { fullName: 'Ada Q. Nwosu', penName: null };

// ── real producers ──────────────────────────────────────────────────────────────────────────
test('the same novel from four producers reads the same: words, paragraphs, headings, italics', async () => {
  const copies = {};
  for (const [n, kind] of [['salt-road.pandoc.docx', 'docx'], ['salt-road.libreoffice.docx', 'docx'], ['salt-road.libreoffice.pdf', 'pdf'], ['salt-road.chromium.pdf', 'pdf']]) copies[n] = await readingCopy(file(n), kind);
  const base = copies['salt-road.pandoc.docx'];
  assert.equal(base.words, 2432);
  assert.deepEqual(texts(base).slice(0, 3), ['h:The Salt Road', 'p:a novel by Ada Q. Nwosu', 'h:Chapter 1']);
  for (const [n, c] of Object.entries(copies)) {
    assert.equal(c.words, base.words, n);
    assert.deepEqual(texts(c), texts(base), `${n}: the same paragraphs, in order, word for word`);
    assert.equal(c.paragraphs.filter((p) => p.k === 'h').length, 4, n);
    const italics = c.paragraphs.flatMap((p) => (p.runs || []).filter((r) => r.i).map((r) => r.t.trim()));
    assert.deepEqual(italics, base.paragraphs.flatMap((p) => (p.runs || []).filter((r) => r.i).map((r) => r.t.trim())), `${n}: italics`);
    assert.ok(italics.includes('twice'), n);
  }
  // the running header ("The Salt Road" atop every Chromium page) and its page numbers are gone
  const chromium = copies['salt-road.chromium.pdf'];
  assert.equal(chromium.paragraphs.filter((p) => paragraphText(p) === 'The Salt Road').length, 1, 'the title once, not on every page');
  // and the names check finds the same hits in all four
  const hitsOf = (c) => findNames(c, '', NAMES).map((h) => `${h.where}${h.page ? h.page : ''}:${h.match}`);
  for (const c of Object.values(copies)) assert.deepEqual(hitsOf(c), ['title:Ada Q. Nwosu', 'page3:Ada', 'page3:Nwosu’s']);
});

// ── Word edge cases ─────────────────────────────────────────────────────────────────────────
const MAIN = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml';
const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office"';
const wordFile = (body, extra = []) => zip([
  ['[Content_Types].xml', `<Types><Override PartName="/word/document.xml" ContentType="${MAIN}"/></Types>`],
  ['word/document.xml', `<?xml version="1.0"?><w:document ${W}><w:body>${body}</w:body></w:document>`],
  ['word/styles.xml', `<w:styles ${W}><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/></w:style><w:style w:type="paragraph" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>`],
  ['word/header1.xml', `<w:hdr ${W}><w:p><w:r><w:t>Ada Nwosu — The Salt Road — header</w:t></w:r></w:p></w:hdr>`],
  ['word/footer1.xml', `<w:ftr ${W}><w:p><w:r><w:t>Page </w:t></w:r><w:fldSimple w:instr="PAGE"><w:r><w:t>1</w:t></w:r></w:fldSimple></w:p></w:ftr>`],
  ['word/footnotes.xml', `<w:footnotes ${W}><w:footnote w:id="1"><w:p><w:r><w:t>A footnote naming Ada Nwosu.</w:t></w:r></w:p></w:footnote></w:footnotes>`],
  ['word/comments.xml', `<w:comments ${W}><w:comment w:id="0"><w:p><w:r><w:t>Comment by Ada Nwosu</w:t></w:r></w:p></w:comment></w:comments>`],
  ...extra,
]);
const p = (inner, ppr = '') => `<w:p>${ppr ? `<w:pPr>${ppr}</w:pPr>` : ''}${inner}</w:p>`;
const r = (t, rpr = '') => `<w:r>${rpr ? `<w:rPr>${rpr}</w:rPr>` : ''}<w:t xml:space="preserve">${t}</w:t></w:r>`;

test('Word: tracked changes, hidden text, fields, footnotes, comments, headers and footers', async () => {
  const body = [
    p(r('My Story'), '<w:pStyle w:val="Heading1"/>'),
    p(`${r('Kept ')}<w:ins w:id="1" w:author="x">${r('inserted ')}</w:ins><w:del w:id="2" w:author="x"><w:r><w:delText>deleted </w:delText></w:r></w:del>${r('and ')}<w:moveFrom w:id="3">${r('moved-from ')}</w:moveFrom><w:moveTo w:id="4">${r('moved-to.')}</w:moveTo>`),
    p(`${r('Seen ')}${r('hidden ', '<w:vanish/>')}${r('and seen again ', '<w:vanish w:val="0"/>')}${r('end.')}`),
    // a complex field: the code dropped, the RESULT kept (a name in a field reaches the check)
    p(`${r('Author: ')}<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText> AUTHOR \\* MERGEFORMAT </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>${r('Ada Nwosu')}<w:r><w:fldChar w:fldCharType="end"/></w:r>${r('.')}`),
    p(`<w:fldSimple w:instr=" DOCPROPERTY Title ">${r('Simple Result')}</w:fldSimple>${r(' text')}`),
    p(`${r('A note')}<w:r><w:footnoteReference w:id="1"/></w:r>${r(' here')}<w:commentRangeStart w:id="0"/><w:r><w:commentReference w:id="0"/></w:r>${r('.')}`),
    p(`${r('Plain, ')}${r('italic', '<w:i/>')}${r(', not italic', '<w:i w:val="0"/>')}${r(' and ')}${r('bold', '<w:b/>')}${r('.')}`),
    p(r('* * *')),
    p(r('#')),
    p(`<w:r><w:pict><v:rect o:hr="t"/></w:pict></w:r>`),
    // a text box: once, from mc:Choice; the legacy fallback skipped
    p(`<w:r><mc:AlternateContent><mc:Choice Requires="wps"><w:drawing><w:txbxContent>${p(r('In a text box.'))}</w:txbxContent></w:drawing></mc:Choice><mc:Fallback><w:pict><w:txbxContent>${p(r('In a text box.'))}</w:txbxContent></w:pict></mc:Fallback></mc:AlternateContent></w:r>`),
    p(r('PROLOGUE')),
    p(r('The end, with a &lt;b&gt;tag&lt;/b&gt; &amp; an entity.')),
  ].join('');
  const c = await readingCopy(wordFile(body), 'docx');
  const t = texts(c);
  assert.deepEqual(t, [
    'h:My Story',
    'p:Kept inserted and moved-to.',
    'p:Seen and seen again end.',
    'p:Author: Ada Nwosu.',
    'p:Simple Result text',
    'p:A note here.',
    'p:Plain, italic, not italic and bold.',
    '* * *',
    'p:In a text box.',
    'h:PROLOGUE',
    'p:The end, with a <b>tag</b> & an entity.',
  ]);
  assert.equal(c.footnotes, 1, 'the footnote is counted, its text left out');
  const all = t.join(' ');
  for (const gone of ['deleted', 'moved-from', 'hidden', 'AUTHOR', 'MERGEFORMAT', 'footnote naming', 'Comment by', 'header', 'Page 1']) assert.ok(!all.includes(gone), gone);
  const marks = c.paragraphs[6].runs;
  assert.deepEqual(marks.map((x) => [x.t, !!x.i, !!x.b]), [['Plain, ', false, false], ['italic', true, false], [', not italic and ', false, false], ['bold', false, true], ['.', false, false]]);
  assert.equal(c.words, countWords(t.filter((x) => x !== '* * *').map((x) => x.slice(2)).join(' ')));
});

test('Word: an unreadable file, and one with no text, are codes, never a parser’s message', async () => {
  await assert.rejects(readingCopy(new Uint8Array([1, 2, 3]), 'docx'), (e) => e instanceof CopyError && e.code === 'docx_unreadable');
  await assert.rejects(readingCopy(wordFile(p('<w:r><w:drawing/></w:r>')), 'docx'), (e) => e.code === 'no_text');
  await assert.rejects(readingCopy(new Uint8Array(Buffer.from('%PDF-1.4 nonsense')), 'pdf'), (e) => e.code === 'pdf_unreadable');
  await assert.rejects(readingCopy(new Uint8Array([1]), 'rtf'), (e) => e.code === 'unknown_kind');
});

// ── FTO-6: outline levels, the safety net, centred lines (ruling 79) ─────────────────────────
const kinds = (c) => c.paragraphs.map((x) => `${x.k}${x.c ? 'c' : ''}:${paragraphText(x)}`);
const heads = (c) => c.paragraphs.filter((x) => x.k === 'h').map(paragraphText);
const centredLines = (c) => c.paragraphs.filter((x) => x.c).map(paragraphText);

test('FTO-6: a Pages novel, Word and PDF: chapters are headings, prose is prose, centred lines stay centred', async () => {
  const word = await readingCopy(pagesDocx(pagesNovel()), 'docx');
  assert.ok(word.words > 1_500);
  assert.deepEqual(heads(word), ['The Second Ferry', 'The Clerk', 'The Lamp', 'The Tin'], '“Heading” by its name, whatever its level; nothing in “Body”');
  assert.deepEqual(centredLines(word), [...OPENING, SIGN]);
  assert.equal(word.paragraphs.filter((x) => x.k === 'p' && !x.c).length, 21);
  assert.deepEqual(kinds(await readingCopy(file('pages-novel.libreoffice.pdf'), 'pdf')), kinds(word), 'the same novel as a PDF');
  // short, the same: the net's tenth is for copies of 1,000 words or more
  const short = await readingCopy(pagesDocx([['Heading', 'The Clerk'], ['Body', 'by the harbour', { jc: 'center' }], ['Body', prose(1, 2)]]), 'docx');
  assert.deepEqual(kinds(short).map((x) => x.split(':')[0]), ['h', 'pc', 'p']);
});

test('FTO-6: a level is a heading’s only from 0 to 8, inherited, the paragraph’s own first', async () => {
  const styles = {
    ...PAGES_STYLES,
    Heading1: { name: 'heading 1', level: 0 }, Opening: { basedOn: 'Heading1' }, Deeper: { basedOn: 'Opening' }, Letter: { basedOn: 'Heading1', level: 9 },
    Eight: { level: 8 }, Loop: { basedOn: 'Loop2' }, Loop2: { basedOn: 'Loop' },
  };
  const c = await readingCopy(pagesDocx([
    ['Opening', 'Down by the water'], ['Deeper', 'And further down'], ['Letter', 'Dear Sir, the boat is late'], ['Eight', 'A low heading'], ['Loop', 'Round and round'],
    ['Body', 'Raised on its own', { level: 2 }], ['Body', 'Left where it was', { level: 9 }], ['Opening', 'Lowered on its own', { level: 9 }], ['Heading', 'Named, so it stands', { level: 9 }],
    ['Body', 'It used to be a heading', { was: '<w:pStyle w:val="Heading1"/><w:jc w:val="center"/><w:outlineLvl w:val="0"/>' }], ['Body', prose(2)],
  ], styles), 'docx');
  assert.deepEqual(kinds(c).slice(0, 10).map((x) => x.split(':')[0]), ['h', 'h', 'p', 'h', 'p', 'h', 'p', 'p', 'h', 'p']);
});

test('FTO-6: a centred line: from the paragraph or its style, the paragraph’s own first, 40 words or fewer', async () => {
  const styles = { ...PAGES_STYLES, Sign: { jc: 'center', level: 9 }, Board: { basedOn: 'Sign' } };
  const c = await readingCopy(pagesDocx([
    ['Board', 'Mind the step'], ['Board', 'Not this one', { jc: 'left' }], ['Body', 'This one', { jc: 'center' }],
    ['Body', 'w '.repeat(40).trim(), { jc: 'center' }], ['Body', 'w '.repeat(41).trim(), { jc: 'center' }], ['Body', '* * *', { jc: 'center' }], ['Body', 'Chapter 3', { jc: 'center' }],
  ], styles), 'docx');
  assert.deepEqual(kinds(c).map((x) => x.split(':')[0]), ['pc', 'p', 'pc', 'pc', 'p', 'break', 'h'], 'a heading is a heading, a scene break a break');
  assert.ok(c.paragraphs.every((x) => !x.c || x.c === true));
});

test('FTO-6: the safety net: a style holding over a tenth of a long copy isn’t a heading style; a heading is 40 words at most', async () => {
  // the whole book set in “Title”: only the lines that read as headings are
  const body = Array.from({ length: 24 }, (_, i) => ['Title', prose(i, i % 3 ? 7 : 1)]);
  const book = await readingCopy(pagesDocx([['Title', 'Chapter 1'], ...body, ['Title', 'ONE'], ['Title', 'He left.']]), 'docx');
  assert.ok(book.words >= 1_000);
  assert.deepEqual(heads(book), ['Chapter 1', 'ONE']);
  assert.deepEqual(centredLines(book), [], 'and it is centred throughout, so nothing is kept centred');
  // the same for paragraphs raised one by one
  const raised = await readingCopy(pagesDocx([['Heading', 'The Clerk'], ...Array.from({ length: 30 }, (_, i) => ['Body', prose(i, i % 2 ? 7 : 1), { level: 1 }])]), 'docx');
  assert.deepEqual(heads(raised), ['The Clerk']);
  // a real heading style beside a long “heading” in it: the long one is prose
  const long = await readingCopy(pagesDocx([['Heading', 'w '.repeat(40).trim()], ['Heading', 'w '.repeat(41).trim()], ['Body', prose(1)]]), 'docx');
  assert.deepEqual(kinds(long).map((x) => x.split(':')[0]), ['h', 'p', 'p']);
  // just under a tenth stays: 100 of 1,000 words
  const edge = await readingCopy(pagesDocx([...Array.from({ length: 5 }, () => ['Heading', 'w '.repeat(20).trim()]), ...Array.from({ length: 9 }, () => ['Body', 'w '.repeat(100).trim()])]), 'docx');
  assert.equal(edge.words, 1_000);
  assert.equal(heads(edge).length, 5);
});

test('FTO-6: a book centred throughout keeps its paragraphs and centres nothing', async () => {
  const c = await readingCopy(pagesDocx(pagesNovel((s) => (s === 'Body' ? { jc: 'center' } : {}))), 'docx');
  assert.deepEqual(centredLines(c), []);
  assert.deepEqual(heads(c), ['The Second Ferry', 'The Clerk', 'The Lamp', 'The Tin']);
  assert.equal(c.paragraphs.filter((x) => x.k === 'p').length, 25);
});

test('FTO-6: a PDF’s large lines, and its centred ones', async () => {
  const wide = 'The dust came in the night, as it always did, and by morning the road was gone, and';   // about the text's width
  const lines = (y, n, size = 12, x = 72) => Array.from({ length: n }, (_, i) => L(y - i * 14, wide, x, 'R', size));
  // most of the book in one size, a long passage in a larger one: over a tenth, so none of it is a heading
  const much = await readingCopy(linesPdf([[...lines(740, 45)], [...lines(740, 30), L(300, 'Large, and short', 72, 'R', 16)], Array.from({ length: 12 }, (_, i) => L(740 - i * 20, 'and the ferry came in with nobody aboard it that night', 72, 'R', 16))]), 'pdf');
  assert.ok(much.words >= 1_000);
  assert.deepEqual(heads(much), []);
  // a block of large lines over 40 words isn't one either, and reads as a paragraph; a short one is
  const block = await readingCopy(linesPdf([[L(740, 'The Second Ferry', 72, 'R', 18), ...lines(700, 20), ...Array.from({ length: 5 }, (_, i) => L(380 - i * 19, 'and the ferry came in with nobody aboard it that night', 72, 'R', 16)), ...lines(260, 5)]]), 'pdf');
  assert.deepEqual(heads(block), ['The Second Ferry']);
  assert.equal(block.paragraphs.filter((x) => countWords(paragraphText(x)) === 55).length, 1);
  // centred: in from both margins, evenly; not a line only set in on the left
  const c = await readingCopy(linesPdf([[...lines(740, 6), L(640, 'before the boats came back', 208), L(626, 'NO FERRY AFTER DARK', 205), L(600, 'and set in on the left alone', 140), ...lines(570, 6)]]), 'pdf');
  assert.deepEqual(centredLines(c), ['before the boats came back', 'NO FERRY AFTER DARK'], 'each its own paragraph');
});

test('FTO-6: the judges’ copy keeps a centred line centred, a passage taken out included', () => {
  const c = copyOf({ k: 'h', runs: [{ t: 'ONE' }] }, { k: 'p', c: true, runs: [{ t: 'for Ada Nwosu' }] }, { k: 'p', c: true, runs: [{ t: 'with love' }] }, 'Prose.');
  const hits = findNames(c, '', { fullName: 'Ada Nwosu' });
  const j = judgesCopy(c, '', hits, { [hits[0].key]: 'out' }, { 2: true });
  assert.deepEqual(j.paragraphs.map((x) => [x.k, x.c ?? null, paragraphText(x)]), [['h', null, 'ONE'], ['p', true, `for ${NAME_REMOVED}`], ['p', true, PASSAGE_REMOVED], ['p', null, 'Prose.']]);
});

// ── PDF edge cases ──────────────────────────────────────────────────────────────────────────
const L = (y, text, x = 72, font = 'R', size = 12) => ({ x, y, text, font, size });
const page = (n, body) => [L(760, 'THE SALT ROAD', 250, 'R', 9), ...body, L(30, String(n), 300, 'R', 9)];

test('PDF: running headers and page numbers removed, hyphens rejoined, italics by font, paragraphs by indent', async () => {
  const pdf = linesPdf([
    page(1, [L(700, 'Chapter One', 260, 'B', 16), L(660, 'The dust came in the night, as it always did, so that by morn-', 90), L(646, 'ing the city had been sanded down to its outlines. He stood'), L(632, 'at the window.'),
      L(590, 'He had not expected anyone, and when the knock came he took', 90), L(576, 'it for the wind.'), L(548, 'It was', 90), L(548, 'her', 130, 'I'), L(548, 'again.', 152)]),
    page(2, [L(700, 'Then a new page, a new paragraph, that ran on and on and on', 90), L(686, 'for a while.')]),
    page(3, [L(700, '* * *', 290), L(680, 'A last paragraph.', 90)]),
  ]);
  const c = await readingCopy(pdf, 'pdf');
  assert.deepEqual(texts(c), [
    'h:Chapter One',
    'p:The dust came in the night, as it always did, so that by morning the city had been sanded down to its outlines. He stood at the window.',
    'p:He had not expected anyone, and when the knock came he took it for the wind.',
    'p:It was her again.',
    'p:Then a new page, a new paragraph, that ran on and on and on for a while.',
    '* * *',
    'p:A last paragraph.',
  ]);
  assert.ok(!texts(c).join(' ').includes('SALT ROAD'), 'the running header');
  assert.deepEqual(c.paragraphs[3].runs.filter((x) => x.i).map((x) => x.t.trim()), ['her']);
  assert.equal(c.paragraphs[0].runs[0].b, true);
});

test('PDF: a scan (no text at all) is “no_text”', async () => {
  await assert.rejects(readingCopy(linesPdf([[], [], []]), 'pdf'), (e) => e instanceof CopyError && e.code === 'no_text');
});

test('headings and scene breaks, as writers type them', () => {
  for (const h of ['Chapter 3', 'CHAPTER TWELVE: The Return', 'Prologue', 'ONE', 'Twenty-One', 'XII', '7', 'Part Two']) assert.ok(looksLikeHeading(h), h);
  for (const h of ['He said one thing.', 'Chapter and verse were quoted to him at length by the vicar on Sunday morning']) assert.ok(!looksLikeHeading(h), h);
  for (const b of ['* * *', '***', '#', '~', '• • •', '◆']) assert.ok(looksLikeBreak(b), b);
  for (const b of ['-', 'One.', '...', '—']) assert.ok(!looksLikeBreak(b), b);
});

// ── the names check ─────────────────────────────────────────────────────────────────────────
const copyOf = (...ps) => { const paragraphs = ps.map((x) => (x === '***' ? { k: 'break' } : typeof x === 'string' ? { k: 'p', runs: [{ t: x }] } : x)); return { v: 1, words: countWords(paragraphs.map(paragraphText).join(' ')), paragraphs }; };

test('the search: full name, pen name and their parts; any case; whole words; possessives; title page and pages', () => {
  const v = nameVariants({ fullName: 'Ada Q. Nwosu', penName: 'A. J. Quill' });
  assert.deepEqual([...v].sort(), ['A. J. Quill', 'A. Quill', 'Ada', 'Ada Nwosu', 'Ada Q. Nwosu', 'Nwosu', 'Quill'], 'initials alone are never searched');
  assert.ok(v.every((x, i) => i === 0 || v[i - 1].length >= x.length), 'longest first');
  const c = copyOf(
    { k: 'h', runs: [{ t: 'The Salt Road' }] },
    'a novel by A. J. QUILL',
    { k: 'h', runs: [{ t: 'Chapter One' }] },
    'Ada met adamant Adams, and canada; ada’s cousin, the Nwosus’ dog, Quill’s pen.',
    'Nothing here at all.',
  );
  const hits = findNames(c, 'In the synopsis, NWOSU appears.', { fullName: 'Ada Q. Nwosu', penName: 'A. J. Quill' });
  assert.deepEqual(hits.map((h) => [h.where, h.match, h.suffix]), [
    ['synopsis', 'NWOSU', ''],
    ['title', 'A. J. QUILL', ''],
    ['page', 'Ada', ''], ['page', 'ada’s', '’s'], ['page', 'Nwosus’', 's’'], ['page', 'Quill’s', '’s'],
  ]);
  for (const h of hits) assert.match(h.key, HIT_KEY);
  assert.equal(hits[2].page, 1);
  assert.equal(hits[2].before, '');
  assert.equal(hits[2].after, 'met adamant Adams, and canada; ada’s');
  // a page counted at about 300 words
  const long = copyOf({ k: 'h', runs: [{ t: 'Chapter One' }] }, `${'word '.repeat(610)}Nwosu said.`);
  assert.equal(findNames(long, '', { fullName: 'Ada Nwosu' })[0].page, 3);
  // no first chapter heading: nothing counts as the title page
  assert.equal(findNames(copyOf('Ada Nwosu wrote it.'), '', { fullName: 'Ada Nwosu' })[0].where, 'page');
});

test('the judges’ copy: names taken out read “[name removed]”, passages “[passage removed]”, a kept name stays; no name taken out survives', () => {
  const c = copyOf(
    { k: 'h', runs: [{ t: 'The Salt Road' }] },
    { k: 'p', runs: [{ t: 'a novel by ' }, { t: 'Ada Nwosu', i: true }] },
    { k: 'h', runs: [{ t: 'Chapter One' }] },
    'Ada, a character, waved. The letter was signed Nwosu’s way.',
    'For my mother, who taught me everything.',
    '***',
    'The end.',
  );
  const hits = findNames(c, 'A synopsis by Ada Nwosu.', { fullName: 'Ada Nwosu' });
  const decisions = {};
  for (const h of hits) decisions[h.key] = h.match === 'Ada' && h.where === 'page' ? 'keep' : 'out';
  assert.equal(allSettled(hits.map((h) => h.key), decisions), true);
  assert.equal(allSettled(hits.map((h) => h.key), {}), false);
  const j = judgesCopy(c, 'A synopsis by Ada Nwosu.', hits, decisions, { 4: true });
  assert.equal(j.synopsis, `A synopsis by ${NAME_REMOVED}.`);
  assert.deepEqual(j.paragraphs.map((x) => (x.k === 'break' ? '***' : paragraphText(x))), [
    'The Salt Road', `a novel by ${NAME_REMOVED}`, 'Chapter One', `Ada, a character, waved. The letter was signed ${NAME_REMOVED}’s way.`, PASSAGE_REMOVED, '***', 'The end.',
  ]);
  assert.equal(j.paragraphs[1].runs[1].i, true, 'the removal keeps the run’s italic');
  // nothing taken out is left anywhere in the file
  const flat = JSON.stringify(j);
  assert.ok(!flat.includes('Nwosu') && !flat.includes('my mother'));
});

// ── FTO-3.6: grouped by word; emails, links and handles on their own (ruling 48) ─────────────
test('FTO-3.6: the groups, in order: full name, pen name, first-and-last, each part; then contacts; reading order inside', () => {
  const N = { fullName: 'Ada Q. Nwosu', penName: 'Ezi Okafor' };
  assert.deepEqual(nameWords(N), ['Ada Q. Nwosu', 'Ezi Okafor', 'Ada Nwosu', 'Ada', 'Nwosu', 'Ezi', 'Okafor'], 'an initial is never a word');
  assert.deepEqual(nameWords({ fullName: 'Ada Nwosu', penName: 'ADA NWOSU' }), ['Ada Nwosu', 'Ada', 'Nwosu'], 'each word once, case aside');
  const c = copyOf(
    { k: 'h', runs: [{ t: 'The Salt Road' }] },
    'a novel by Ezi Okafor, nwosu@example.test',
    { k: 'h', runs: [{ t: 'Chapter One' }] },
    'Nwosu waved at Ada. Nwosu’s cart, then Ada Nwosu and Ada Q. Nwosu.',
    `${'word '.repeat(400)}Nwosu again, see www.salt-road.ink.`,
  );
  const hits = findNames(c, 'Nwosu, in the synopsis, and @salt_road.', N);
  const groups = groupHits(hits, N);
  assert.deepEqual(groups.map(groupHead), ['Ada Q. Nwosu · 1', 'Ezi Okafor · 1', 'Ada Nwosu · 1', 'Ada · 1', 'Nwosu · 4', `${CONTACT_HEAD} · 3`]);
  const nwosu = groups.find((g) => g.word === 'Nwosu');
  assert.deepEqual(nwosu.hits.map((h) => [h.where, h.page ?? null, h.match]), [
    ['page', 1, 'Nwosu'], ['page', 1, 'Nwosu’s'], ['page', 2, 'Nwosu'], ['synopsis', null, 'Nwosu'],
  ], 'the possessive under its word; the one inside the email is the email’s');
  // reading order: the title page, then PAGE n, then the synopsis
  const RANK = { title: 0, page: 1, synopsis: 2 };
  for (const g of groups) for (let i = 1; i < g.hits.length; i++) {
    const a = g.hits[i - 1], b = g.hits[i];
    assert.ok(RANK[a.where] < RANK[b.where] || (RANK[a.where] === RANK[b.where] && (a.para < b.para || (a.para === b.para && a.start < b.start))), `${g.word}: in reading order`);
  }
  assert.equal(nwosu.hits.at(-1).where, 'synopsis');
  assert.equal(nwosu.count, nwosu.hits.length);
  const contacts = groups.at(-1);
  assert.deepEqual(contacts.hits.map((h) => [h.where, h.kind, h.match]), [['title', 'email', 'nwosu@example.test'], ['page', 'link', 'www.salt-road.ink'], ['synopsis', 'handle', '@salt_road']]);
  // every hit is in exactly one group: the progress line counts them all
  assert.equal(groups.reduce((n, g) => n + g.count, 0), hits.length);
  assert.deepEqual(new Set(groups.flatMap((g) => g.hits.map((h) => h.key))).size, hits.length);
  // a hits file from before FTO-3.6 (no contacts, no kind) groups the same way
  assert.deepEqual(groupHits(hits.filter((h) => !h.kind), N).map((g) => g.word), ['Ada Q. Nwosu', 'Ezi Okafor', 'Ada Nwosu', 'Ada', 'Nwosu']);
  assert.deepEqual(groupHits([], N), []);
});

test('FTO-3.6: each contact pattern found, and missed where it should be', () => {
  const kinds = (t) => findContacts(t).map((c) => [c.kind, c.match]);
  // emails, and an email is not a handle
  assert.deepEqual(kinds('Write to a.writer+fto@mail.example.co.uk today.'), [['email', 'a.writer+fto@mail.example.co.uk']]);
  assert.deepEqual(kinds('Mail ink@example.test or @inkwell.'), [['email', 'ink@example.test'], ['handle', '@inkwell']]);
  // links: http and https, www. and bare domains; a full stop, comma or closing quote after one isn't part of it
  assert.deepEqual(kinds('See https://example.com/a?b=1, then http://example.org.'), [['link', 'https://example.com/a?b=1'], ['link', 'http://example.org']]);
  assert.deepEqual(kinds('Find it at www.salt-road.ink. Or “saltroad.co.uk”, or saltroad.com/about.'), [['link', 'www.salt-road.ink'], ['link', 'saltroad.co.uk'], ['link', 'saltroad.com/about']]);
  assert.deepEqual(kinds('(See https://example.org/a_(b)) and (www.example.com).'), [['link', 'https://example.org/a_(b)'], ['link', 'www.example.com']]);
  // @handles: 2 to 30 after the @, a full stop after one isn't part of it
  assert.deepEqual(kinds('Follow @ink.well_1. Not @a, and not @' + 'x'.repeat(31) + '.'), [['handle', '@ink.well_1']]);
  assert.deepEqual(kinds(`Just @${'y'.repeat(30)} here.`), [['handle', `@${'y'.repeat(30)}`]]);
  // missed: ordinary prose
  assert.deepEqual(kinds('The end.Then e.g. Mr. Q walked 3.5 miles at 10.30, i.e. far. She said: “No.” A @ sign alone, and user@host with no ending.'), []);
});

test('GIFT-6: the new endings, each found and missed; be, me, so and to only in lower case', () => {
  const links = (t) => findContacts(t).filter((c) => c.kind === 'link').map((c) => c.match);
  // found: each new ending, bare, with a path, and (all but be) in any case
  for (const [t, want] of [
    ['Find me at linktr.ee/ada.', 'linktr.ee/ada'], ['Watch youtu.be/x1y2, then.', 'youtu.be/x1y2'], ['I post on ada.bsky.social now.', 'ada.bsky.social'],
    ['Short: goo.gl/abc.', 'goo.gl/abc'], ['From salt.edu, today.', 'salt.edu'], ['See data.gov.', 'data.gov'], ['At europa.eu.', 'europa.eu'],
    ['LINKTR.EE/ADA, shouted.', 'LINKTR.EE/ADA'], ['Goo.GL/x is short.', 'Goo.GL/x'], ['Bsky.Social is new.', 'Bsky.Social'], ['Salt.EDU, Data.Gov and Europa.EU.', 'Salt.EDU'],
    ['ada.me and saltroad.so', 'ada.me'], ['go to ink.to/x.', 'ink.to/x'], ['plain came.be here', 'came.be'],
  ]) assert.ok(links(t).includes(want), `${t} → ${want} (got ${JSON.stringify(links(t))})`);
  assert.deepEqual(links('Salt.EDU, Data.Gov and Europa.EU.'), ['Salt.EDU', 'Data.Gov', 'Europa.EU']);
  assert.deepEqual(links('ada.me and saltroad.so'), ['ada.me', 'saltroad.so']);
  // missed: a capital after a missed space stays prose for the English-word endings
  for (const t of ['She came.Be quiet, he said.', 'Ada.Me, she thought.', 'And so.So it went.', 'He went home.To bed.', 'Youtu.Be', 'A.BE', 'came.TO']) assert.deepEqual(links(t), [], t);
  // missed: in and it are not endings; the old prose cases still aren't links
  for (const t of ['He was done.In the morning.', 'She had it.It was hers.', 'The end.Then e.g. Mr. Q walked 3.5 miles.']) assert.deepEqual(links(t), [], t);
  assert.deepEqual(links('the end.Then'), [], '‘end.Then’ is still not a link');
  // a handle or email under the new endings is still a handle or an email
  assert.deepEqual(findContacts('Mail ada@salt.ee or @ada.bsky.social.').map((c) => [c.kind, c.match]), [['email', 'ada@salt.ee'], ['handle', '@ada.bsky.social']]);
});

test('FTO-3.6: the writer’s name inside an email, a link or a handle is found once, in the contact group', () => {
  const N = { fullName: 'Ada Nwosu' };
  const c = copyOf({ k: 'h', runs: [{ t: 'Chapter One' }] }, 'Mail ada.nwosu@example.test, visit https://example.test/ada-nwosu, www.adanwosu.ink or ada-nwosu.co.uk, and follow @ada_nwosu. Ada waved.');
  const hits = findNames(c, '', N);
  assert.deepEqual(hits.map((h) => [h.kind || 'name', h.match]), [
    ['email', 'ada.nwosu@example.test'], ['link', 'https://example.test/ada-nwosu'], ['link', 'www.adanwosu.ink'], ['link', 'ada-nwosu.co.uk'], ['handle', '@ada_nwosu'], ['name', 'Ada'],
  ]);
  assert.deepEqual(groupHits(hits, N).map(groupHead), ['Ada · 1', `${CONTACT_HEAD} · 5`]);
});

test('FTO-3.6: the judges’ copy reads [email removed], [link removed], [handle removed] (ruling 48); a kept one stays; clearing waits on them', () => {
  assert.deepEqual(CONTACT_REMOVED, { email: '[email removed]', link: '[link removed]', handle: '[handle removed]' });
  const N = { fullName: 'Ada Nwosu' };
  const c = copyOf({ k: 'h', runs: [{ t: 'Chapter One' }] }, { k: 'p', runs: [{ t: 'By ' }, { t: 'Ada Nwosu', i: true }, { t: ': ada@example.test, www.salt-road.ink, @salt_road and @kept_one.' }] });
  const syn = 'Ask ada@example.test.';
  const hits = findNames(c, syn, N);
  const keys = hits.map((h) => h.key);
  const decisions = Object.fromEntries(hits.filter((h) => !h.kind).map((h) => [h.key, 'out']));
  assert.equal(allSettled(keys, decisions), false, 'the names settled, the contacts not: nothing to clear');
  assert.deepEqual(settledCount(Object.fromEntries(keys.map((k) => [k, true])), decisions), { hits: 6, settled: 1 });
  for (const h of hits.filter((x) => x.kind)) decisions[h.key] = h.match === '@kept_one' ? 'keep' : 'out';
  assert.equal(allSettled(keys, decisions), true);
  const j = judgesCopy(c, syn, hits, decisions);
  assert.equal(paragraphText(j.paragraphs[1]), `By ${NAME_REMOVED}: [email removed], [link removed], [handle removed] and @kept_one.`);
  assert.equal(j.synopsis, 'Ask [email removed].');
  assert.equal(j.paragraphs[1].runs[1].i, true, 'the name’s italic run kept');
});

// ── FTO-6: a name is found however it's written ──────────────────────────────────────────────
const found = (name, text) => findNames(copyOf(text), '', { fullName: name }).filter((h) => !h.kind);

test('FTO-6: a name is found with or without its accents, marks, hooks and apostrophes, and in letters set apart', () => {
  const NFC = 'Adébáyọ̀ Ṣówándé'.normalize('NFC'), NFD = NFC.normalize('NFD');
  assert.notEqual(NFC, NFD);
  for (const [name, page] of [
    [NFC, 'Adebayo Sowande'], ['Adebayo Sowande', NFC], ['Adebayo Sowande', NFD], [NFC, NFD], [NFD, NFC], [NFC, 'ADÉBÁYỌ̀  ṢÓWÁNDÉ'],
    ["Sa'adatu", 'Sa’adatu'], ['Sa’adatu', "Sa'adatu"], ["Sa'adatu", 'Saʼadatu'], ["Sa'adatu", 'Saadatu'],
    ["O'Brien", 'O’Brien’s'], ["O'Brien", 'OBrien'], ['Ɗanladi', 'Danladi'], ['Danladi', 'Ɗanladi'], ['Zoë', 'Zoe'], ['Zoe', 'Zoë'],
    ['Ƙwari Ɓala', 'kwari bala'], ['Løvås Đurić', 'Lovas Duric'], ['Nwosu', 'Nwo\u00adsu'], ['Nwosu', 'N\u200bwosu'], ['Griffith', 'Griﬃth'], ['Okafor-Nwosu', 'Okafor‑Nwosu'],
    ['Ada Nwosu', 'A D A N W O S U'], ['Ada Nwosu', 'A D A   N W O S U'], ['Ada Nwosu', 'A. D. A. · N. W. O. S. U.'], [NFC, 'A D E B A Y O S O W A N D E'], ['Ada Nwosu', 'AD A N W O S U'],
  ]) {
    const text = `It was ${page}, said the clerk.`, hits = found(name, text);
    assert.equal(hits.length, 1, `${name} / ${page}: ${JSON.stringify(hits.map((h) => h.match))}`);
    const [h] = hits;
    assert.equal(h.name, name, 'the hit records the name it matched, as the form gives it');
    assert.equal(h.match, text.slice(h.start, h.end), 'its words are the copy’s own');
    assert.equal(h.key, `p0_${h.start}`);
    assert.match(h.key, HIT_KEY);
    assert.equal(h.start, 7);
    assert.ok(/^[,.]/.test(text.slice(h.end)), `it ends with the name, marks included: ${JSON.stringify(text.slice(h.end))}`);
    assert.equal(paragraphText(judgesCopy(copyOf(text), '', hits, { [h.key]: 'out' }).paragraphs[0]).replace(/^It was \[name removed\](’s)?[,.]+/, 'ok'), 'ok said the clerk.');
  }
  assert.equal(found("O'Brien", 'It was O’Brien’s, yes.')[0].suffix, '’s', 'a possessive as it was written');
});

test('FTO-6: a title page in letters set apart: the whole name once, then its parts in what’s left', () => {
  const t = 'T H E S A LT R O A D A D A N W O S U';
  const hits = found('Ada Nwosu', t);
  assert.deepEqual(hits.map((h) => [h.name, h.match]), [['Ada Nwosu', 'A D A N W O S U']]);
  assert.equal(hits[0].start, t.indexOf('A D A N'));
  assert.deepEqual(found('Ada Nwosu', 'B Y A D A Q N W O S U').map((h) => [h.name, h.match]), [['Ada', 'A D A'], ['Nwosu', 'N W O S U']]);
  const both = findNames(copyOf(t, 'Nwosu waved.'), '', { fullName: 'Ada Nwosu' });
  assert.deepEqual(groupHits(both, { fullName: 'Ada Nwosu' }).map(groupHead), ['Ada Nwosu · 1', 'Nwosu · 1'], 'under the name it matched');
});

test('FTO-6: and nothing else is: a name inside another word, or across ordinary short words', () => {
  for (const [name, page] of [['Ada', 'a da Vinci'], ['Ada', 'He had a da Vinci on the wall'], ['Ada', 'Adaeze'], ['Ada', 'Canada'], ['Ada', 'adà́eze'], ['Eze Obi', 'breeze'], ['Eze Obi', 'obituary'],
    ['Eze Obi', 'The breeze carried the obituary page'], ['Ada', 'I am a day late'], ['Ali', 'Is it a, or an? I do'], ['Ben', 'Benin'], ['Saadatu', 'Sa’ad and Datu']]) assert.deepEqual(found(name, page).map((h) => h.match), [], `${name} / ${page}`);
});

test('FTO-6: hits group by the name they record; a file made before it groups as it did', () => {
  const N = { fullName: 'Zoë Ɗanladi', penName: null };
  const hits = findNames(copyOf('Zoe waved. Danladi’s cart. Zoë Danladi. ZOË.'), '', N);
  assert.deepEqual(groupHits(hits, N).map(groupHead), ['Zoë Ɗanladi · 1', 'Zoë · 2', 'Ɗanladi · 1']);
  const old = findNames(copyOf('Ada waved. Nwosu’s cart.'), '', { fullName: 'Ada Nwosu' }).map(({ name, ...h }) => { assert.ok(name); return h; });
  assert.deepEqual(groupHits(old, { fullName: 'Ada Nwosu' }).map(groupHead), ['Ada · 1', 'Nwosu · 1']);
  // two of the form's names that fold to one are looked for once
  assert.deepEqual(nameVariants({ fullName: 'Zoë', penName: 'Zoe' }), ['Zoë']);
});

test('the cuts at 5,000 and 15,000 words fall at the nearest paragraph end', () => {
  const para = (n) => ({ k: 'p', runs: [{ t: 'w '.repeat(n).trim() }] });
  // ends at 3,000 / 4,900 / 5,300 / 9,000 …: 4,900 is nearer 5,000 than 5,300
  const ps = [para(3000), para(1900), para(400), para(3700), { k: 'break' }, para(5000), para(1200), para(900)];
  const cuts = cutsFor(ps);
  assert.equal(cuts[5000], 2);
  assert.equal(cuts[15000], 7, 'ends at 14,000 and 15,200: 15,200 is nearer (by 200, not 1,000)');
  // a tie goes to the later end; a short book is read whole
  assert.equal(cutsFor([para(4900), para(200)])[5000], 2);
  assert.deepEqual(cutsFor([para(100)]), { 5000: 1, 15000: 1 });
});

test('the states the founders see, the flags, the progress', () => {
  assert.equal(copyStateOf(null, null), 'none');
  assert.equal(copyStateOf({ state: 'failed', code: 'no_text' }), 'failed');
  assert.equal(copyStateOf({ state: 'made' }, {}), 'to_check');
  assert.equal(copyStateOf({ state: 'made' }, { cleared: { at: 1 } }), 'cleared');
  assert.deepEqual([outOfRange(39_999), outOfRange(40_000), outOfRange(100_000), outOfRange(100_001), outOfRange(null)], [true, false, false, true, null]);
  assert.deepEqual(settledCount({ a: true, b: true, c: true }, { a: 'out', b: 'keep', c: null }), { hits: 3, settled: 2 });
});
