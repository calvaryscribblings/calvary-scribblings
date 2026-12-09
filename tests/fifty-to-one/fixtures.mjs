// FTO-2.3 — manuscripts built in memory for the entry suites: a .docx-shaped ZIP and plain PDFs,
// and one of each kind the check must refuse. Invented text only.
import { deflateRawSync, crc32 } from 'node:zlib';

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
  ['word/document.xml', '<w:document><w:body><w:p><w:r><w:t>Chapter One. The road was long.</w:t></w:r></w:p></w:body></w:document>'],
  ['word/_rels/settings.xml.rels', '<Relationships><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/attachedTemplate" Target="file:///C:\\Users\\writer\\Normal.dotm" TargetMode="External"/></Relationships>'],
  ...extra,
], main);
export const pdf = (body = '') => new Uint8Array(Buffer.from(`%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n${body}\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n`, 'latin1'));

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
