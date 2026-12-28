// FTO-2.3 — manuscripts built in memory for the entry suites: a .docx-shaped ZIP and plain PDFs,
// and one of each kind the check must refuse. Invented text only.
import { deflateRawSync, crc32 } from 'node:zlib';
import { randomBytes } from 'node:crypto';

export function zip(files) {
  const locals = []; const centrals = []; let offset = 0;
  for (const [name, text] of files) {
    const raw = typeof text === 'string' ? Buffer.from(text) : Buffer.from(text);
    const data = deflateRawSync(raw);
    const nameB = Buffer.from(name);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(8, 8);
    local.writeUInt32LE(crc32(raw), 14); local.writeUInt32LE(data.length, 18); local.writeUInt32LE(raw.length, 22); local.writeUInt16LE(nameB.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(8, 10);
    central.writeUInt32LE(crc32(raw), 16); central.writeUInt32LE(data.length, 20); central.writeUInt32LE(raw.length, 24); central.writeUInt16LE(nameB.length, 28);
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
export const docx = (extra = [], main = MAIN) => zip([
  ['[Content_Types].xml', types(main)],
  ['word/document.xml', '<w:document><w:body><w:p><w:r><w:t>Chapter One. The road was long, and the dust came in the night, as it always did, so that by morning the city had been sanded down to its outlines.</w:t></w:r></w:p></w:body></w:document>'],
  ['word/_rels/settings.xml.rels', '<Relationships><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/attachedTemplate" Target="file:///C:\\Users\\writer\\Normal.dotm" TargetMode="External"/></Relationships>'],
  ...extra,
], main);
// FTO-3.1: a font, so the door check (ruling 5) sees a PDF that can carry text
export const pdf = (body = '') => new Uint8Array(Buffer.from(`%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n9 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman >>\nendobj\n${body}\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n`, 'latin1'));

export const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
export const PDF = 'application/pdf';

export const REFUSED = {
  macros: [docx([['word/vbaProject.bin', 'macro']]), 'novel.docx', DOCX],
  embedded_object: [docx([['word/embeddings/oleObject1.bin', 'ole']]), 'novel.docx', DOCX],
  remote_link: [zip([['[Content_Types].xml', types()], ['word/document.xml', '<w:document/>'], ['word/_rels/settings.xml.rels', '<Relationships><Relationship Id="r" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/attachedTemplate" Target="https://example.test/t.dotm" TargetMode="External"/></Relationships>']]), 'novel.docx', DOCX],
  old_word_format: [new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0, 0, 0]), 'novel.doc', 'application/msword'],
  pdf_active_content: [pdf('2 0 obj << /S /JavaScript /JS (x) >> endobj'), 'novel.pdf', PDF],
  wrong_type: [new Uint8Array(Buffer.from('Chapter One. Plain text.')), 'novel.txt', 'text/plain'],
  empty: [new Uint8Array(0), 'novel.pdf', PDF],
  word_template: [docx([], 'application/vnd.openxmlformats-officedocument.wordprocessingml.template.main+xml'), 'novel.dotx', ''],
};

export const goodFields = (over = {}) => ({
  fullName: 'A. Test Writer', penName: '', title: 'The Long Road', country: 'GB', wordCount: 72000,
  synopsis: 'A woman walks home and finds the house gone.',
  consents: { adult: true, firstNovel: true, completeUnpublishedUnagented: true, adultFictionEnglish: true, ownWork: true, nameKeptOut: true, agreeRules: true },
  ...over,
});

// FTO-3.1 — a hand-made PDF for the reading-copy tests: pages of positioned lines in the standard
// fonts (no embedding), so a test can place a running header, a page number, an indent or a hyphen
// exactly. pages: [[{ x, y, text, size = 12, font = 'R'|'I'|'B' }]]; a page of [] has no text at all.
export function linesPdf(pages, { width = 612, height = 792 } = {}) {
  const objs = [];
  const add = (s) => { objs.push(s); return objs.length; };
  const catalog = add(null), pagesObj = add(null);
  // a PDF with no text at all (a scan) carries no font either, as a real scan doesn't
  const fonts = pages.some((l) => l.length)
    ? { R: add('<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman /Encoding /WinAnsiEncoding >>'), I: add('<< /Type /Font /Subtype /Type1 /BaseFont /Times-Italic /Encoding /WinAnsiEncoding >>'), B: add('<< /Type /Font /Subtype /Type1 /BaseFont /Times-Bold /Encoding /WinAnsiEncoding >>') }
    : {};
  const kids = [];
  for (const lines of pages) {
    const body = lines.map((l) => `BT /F${l.font || 'R'} ${l.size || 12} Tf ${l.x} ${l.y} Td (${String(l.text).replace(/[\\()]/g, (c) => `\\${c}`)}) Tj ET`).join('\n');
    const content = add(`<< /Length ${Buffer.byteLength(body, 'latin1')} >>\nstream\n${body}\nendstream`);
    const res = lines.length ? `/Resources << /Font << /FR ${fonts.R} 0 R /FI ${fonts.I} 0 R /FB ${fonts.B} 0 R >> >>` : '/Resources << >>';
    kids.push(add(`<< /Type /Page /Parent ${pagesObj} 0 R /MediaBox [0 0 ${width} ${height}] ${res} /Contents ${content} 0 R >>`));
  }
  objs[catalog - 1] = `<< /Type /Catalog /Pages ${pagesObj} 0 R >>`;
  objs[pagesObj - 1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`;
  let out = '%PDF-1.4\n';
  const offsets = [];
  objs.forEach((o, i) => { offsets.push(Buffer.byteLength(out, 'latin1')); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = Buffer.byteLength(out, 'latin1');
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new Uint8Array(Buffer.from(out, 'latin1'));
}

// FTO-5 — files over the 10 MB limit, `mb` megabytes long: a scan (pages of pictures, no font), a PDF
// with text, a Word file with text, and a file that isn't a document at all.
export function oversize(kind, mb) {
  const size = mb * 1024 * 1024;
  const picture = Buffer.alloc(size, 0x5a);                       // what a picture's bytes are doesn't matter: they are never read
  if (kind === 'junk') return picture;
  if (kind === 'docx') {
    const noise = randomBytes(size);                              // a photograph: it doesn't compress
    return Buffer.from(docx([['word/media/image1.jpeg', noise]]));
  }
  const font = kind === 'pdf' ? '9 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman >>\nendobj\n' : '';
  return Buffer.concat([
    Buffer.from(`%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n${font}4 0 obj\n<< /Type /XObject /Subtype /Image /Filter /DCTDecode /Length ${size} >>\nstream\n`, 'latin1'),
    picture,
    Buffer.from('\nendstream\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n', 'latin1'),
  ]);
}
