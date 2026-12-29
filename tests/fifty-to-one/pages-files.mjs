// FTO-6 — Word files built the way Pages exports them: every paragraph style carries an outline level (9,
// body text, on nearly all), and toggles are written out in full ("w:pageBreakBefore w:val="0"" and the
// like). Invented text only. tests/fifty-to-one/files/pages-novel.libreoffice.pdf is pagesNovel() made a PDF:
//   node tests/fifty-to-one/pages-files.mjs <out.docx>
//   soffice --headless --convert-to pdf <out.docx>
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { zip } from './fixtures.mjs';

const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const MAIN = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml';
const xmlText = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const setting = ({ jc, level, before = 0, after = 0 }) => `<w:keepNext w:val="0"/><w:keepLines w:val="0"/><w:pageBreakBefore w:val="0"/><w:widowControl w:val="1"/><w:suppressAutoHyphens w:val="0"/><w:bidi w:val="0"/><w:spacing w:before="${before}" w:after="${after}" w:line="288" w:lineRule="auto"/>${jc ? `<w:jc w:val="${jc}"/>` : ''}${level === undefined ? '' : `<w:outlineLvl w:val="${level}"/>`}`;

/** styles: { id: { name?, level?, jc?, basedOn?, size? } }; paras: [[styleId, text, { jc?, level? }?]] */
export function pagesDocx(paras, styles = PAGES_STYLES) {
  const style = ([id, s]) => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${s.name ?? id}"/>${s.basedOn ? `<w:basedOn w:val="${s.basedOn}"/>` : ''}<w:next w:val="${id}"/><w:pPr>${setting(s)}</w:pPr><w:rPr><w:rFonts w:ascii="Liberation Serif" w:hAnsi="Liberation Serif"/><w:b w:val="0"/><w:i w:val="0"/><w:vanish w:val="0"/><w:sz w:val="${s.size ?? 24}"/></w:rPr></w:style>`;
  const para = ([id, text, own = {}]) => `<w:p><w:pPr><w:pStyle w:val="${id}"/>${own.jc ? `<w:jc w:val="${own.jc}"/>` : ''}${own.level === undefined ? '' : `<w:outlineLvl w:val="${own.level}"/>`}${own.was ? `<w:pPrChange w:id="1" w:author="x"><w:pPr>${own.was}</w:pPr></w:pPrChange>` : ''}</w:pPr>${text ? `<w:r><w:rPr><w:rtl w:val="0"/></w:rPr><w:t xml:space="preserve">${xmlText(text)}</w:t></w:r>` : ''}</w:p>`;
  return zip([
    ['[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="${MAIN}"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`],
    ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'],
    ['word/_rels/document.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'],
    ['word/document.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${NS}><w:body>${paras.map(para).join('')}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`],
    ['word/styles.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles ${NS}>${Object.entries(styles).map(style).join('')}</w:styles>`],
  ]);
}

export const PAGES_STYLES = {
  Title: { level: 9, jc: 'center', size: 56 },
  Heading: { level: 9, jc: 'left', size: 36, before: 360 },
  Body: { level: 9, jc: 'left', after: 160 },
};

const SENTENCES = ['The dust came in the night, as it always did, and by morning the road was gone.', 'She carried the lamp to the window and waited for the ferry to answer.',
  'Nobody in the market would say whose boat it had been.', 'He counted the coins twice, then once more, and put them back in the tin.', 'The radio had been talking to itself since noon.',
  'Her mother’s letters were kept in the flour jar, where no thief would look.', 'It rained on the harbour and on nothing else.', 'The clerk stamped the page without reading it.'];
/** Invented prose, the same every time: `n` sentences from the `at`th on. */
export const prose = (at, n = 7) => Array.from({ length: n }, (_, i) => SENTENCES[(at * 3 + i * (1 + (at % 3))) % SENTENCES.length]).join(' ');

export const OPENING = ['The Harbour Office', 'Harmattan, the second week', 'before the boats came back'];
export const SIGN = 'NO FERRY AFTER DARK';
/** An invented novel of about 2,000 words: three chapters, one opening on three centred lines, a centred sign mid-scene. */
export function pagesNovel(kind = () => ({})) {
  const out = [['Title', 'The Second Ferry']];
  for (let c = 1; c <= 3; c++) {
    out.push(['Heading', `The ${['Clerk', 'Lamp', 'Tin'][c - 1]}`]);
    if (c === 2) out.push(...OPENING.map((t) => ['Body', t, { jc: 'center' }]));
    for (let i = 0; i < 7; i++) {
      out.push(['Body', prose(c * 7 + i)]);
      if (c === 3 && i === 2) out.push(['Body', SIGN, { jc: 'center' }]);
    }
  }
  return out.map(([s, t, own]) => [s, t, { ...own, ...kind(s, t) }]);
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) writeFileSync(process.argv[2], pagesDocx(pagesNovel()));
