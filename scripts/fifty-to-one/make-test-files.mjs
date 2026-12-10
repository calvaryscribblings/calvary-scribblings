// FTO-3.1 — make real-producer manuscripts for the reading-copy tests and the CPU measurement.
//
//   node scripts/fifty-to-one/make-test-files.mjs <out-dir> [--words 101795] [--chapters 30] [--pad-mb 10]
//
// A local developer tool: it writes files to <out-dir> and nothing else (no database, no bucket).
// Needs pandoc, LibreOffice (soffice) and Playwright's Chromium, which the codespace has. The prose is
// invented and deterministic (a seeded generator), so the files are the same each time.
//
// What it makes, from one invented novel:
//   novel.pandoc.docx      pandoc's DOCX (styles: Heading 1, italics, bold, a scene break "* * *")
//   novel.libreoffice.docx the same, saved again by LibreOffice (its own XML)
//   novel.libreoffice.pdf  LibreOffice's PDF
//   novel.chromium.pdf     Chromium's PDF (Skia: the engine Google Docs' PDFs are drawn with)
//   novel.10mb.docx / novel.10mb.pdf   with --pad-mb: the same novel, padded with pictures to that size
//
// FTO-2.2's real-file corpus (1,378 public files) was fetched read-only and not kept; these are the
// same producers made again here. Pages and Google Docs files remain stand-ins (no real ones exist here).

import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync, existsSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { deflateSync, crc32 } from 'node:zlib';

const WORDS = ('the a of and to in was he she it that his her with as for on at by from had they were but not '
  + 'dust road night city morning window tea lamp airport bank light house afternoon wind girl mother door frame '
  + 'river market harmattan letter logbook story silence voice kitchen roof rain father radio photograph street '
  + 'walked watched waited remembered carried opened closed whispered laughed turned held kept answered '
  + 'slowly quietly again always never almost already still only perhaps').split(/\s+/);

/** A seeded generator (mulberry32), so the novel is the same every time. */
function rng(seed) {
  let a = seed >>> 0;
  return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** The invented novel as Markdown: chapters, paragraphs, a little italic and bold, scene breaks. */
export function novelMarkdown({ words = 101_795, chapters = 30, seed = 7, title = 'An Invented Novel', extra = '' } = {}) {
  const r = rng(seed);
  const pick = () => WORDS[Math.floor(r() * WORDS.length)];
  const per = Math.floor(words / chapters);
  const out = [`% ${title}`, ''];
  if (extra) out.push(extra, '');
  let total = 0;
  for (let c = 1; c <= chapters; c++) {
    out.push(`# Chapter ${c}`, '');
    let inChapter = 0;
    while (inChapter < per && total < words) {
      const n = Math.min(40 + Math.floor(r() * 120), per - inChapter, words - total);
      const ws = Array.from({ length: n }, pick);
      ws[0] = ws[0][0].toUpperCase() + ws[0].slice(1);
      if (n > 12 && r() < 0.3) { const k = 3 + Math.floor(r() * (n - 6)); ws[k] = `*${ws[k]}*`; }
      if (n > 12 && r() < 0.1) { const k = 3 + Math.floor(r() * (n - 6)); ws[k] = `**${ws[k]}**`; }
      out.push(`${ws.join(' ')}.`, '');
      inChapter += n; total += n;
      if (r() < 0.02) out.push('\\* \\* \\*', '');   // typed, as writers do: three asterisks
    }
  }
  return out.join('\n');
}

/** A PNG of noise (it can't compress), to pad a file to a size. */
export function noisePng(bytes, seed = 3) {
  const r = rng(seed);
  const side = Math.ceil(Math.sqrt(bytes / 3));
  const rows = [];
  for (let y = 0; y < side; y++) {
    const row = Buffer.alloc(1 + side * 3);
    for (let i = 1; i < row.length; i++) row[i] = Math.floor(r() * 256);
    rows.push(row);
  }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td) >>> 0);
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(side, 0); ihdr.writeUInt32BE(side, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(Buffer.concat(rows), { level: 0 })), chunk('IEND', Buffer.alloc(0))]);
}

const run = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, stdio: ['ignore', 'ignore', 'ignore'], timeout: 600_000 });

export async function makeFiles(dir, { words = 101_795, chapters = 30, padMb = 0, extra = '', title, transform = (md) => md, header = '' } = {}) {
  mkdirSync(dir, { recursive: true });
  const md = join(dir, 'novel.md');
  writeFileSync(md, transform(novelMarkdown({ words, chapters, extra, title })));
  run('pandoc', ['novel.md', '-o', 'novel.pandoc.docx'], dir);
  run('soffice', ['--headless', '--convert-to', 'docx:MS Word 2007 XML', '--outdir', 'lo', 'novel.pandoc.docx'], dir);
  execFileSync('cp', [join(dir, 'lo', 'novel.pandoc.docx'), join(dir, 'novel.libreoffice.docx')]);
  run('soffice', ['--headless', '--convert-to', 'pdf', 'novel.libreoffice.docx'], dir);
  run('pandoc', ['novel.md', '-s', '-o', 'novel.html'], dir);
  const { chromium } = await import('@playwright/test');
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.goto(pathToFileURL(join(dir, 'novel.html')).href);
  await page.pdf({ path: join(dir, 'novel.chromium.pdf'), format: 'A4', displayHeaderFooter: true, headerTemplate: header ? `<div style="font-size:9px;width:100%;text-align:center">${header}</div>` : '<span></span>', footerTemplate: '<div style="font-size:9px;width:100%;text-align:center"><span class="pageNumber"></span></div>', margin: { top: '20mm', bottom: '20mm', left: '20mm', right: '20mm' } });
  await browser.close();
  if (padMb) {
    const base = statSync(join(dir, 'novel.pandoc.docx')).size;
    writeFileSync(join(dir, 'pad.png'), noisePng(Math.max(1, padMb * 1024 * 1024 - base - 200_000)));
    writeFileSync(join(dir, 'padded.md'), `${novelMarkdown({ words, chapters, extra, title })}\n\n![](pad.png)\n`);
    run('pandoc', ['padded.md', '-o', 'novel.10mb.docx'], dir);
    run('soffice', ['--headless', '--convert-to', 'pdf', '--outdir', 'padpdf', 'novel.10mb.docx'], dir);
    execFileSync('cp', [join(dir, 'padpdf', 'novel.10mb.pdf'), join(dir, 'novel.10mb.pdf')]);
  }
  return ['novel.pandoc.docx', 'novel.libreoffice.docx', 'novel.libreoffice.pdf', 'novel.chromium.pdf', ...(padMb ? ['novel.10mb.docx', 'novel.10mb.pdf'] : [])]
    .filter((f) => existsSync(join(dir, f))).map((f) => ({ file: f, bytes: statSync(join(dir, f)).size }));
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const dir = resolve(process.argv[2] || '');
  if (!process.argv[2]) { console.log('usage: node scripts/fifty-to-one/make-test-files.mjs <out-dir> [--words N] [--chapters N] [--pad-mb N]'); process.exit(1); }
  const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? Number(process.argv[i + 1]) : d; };
  // --small: the committed fixtures (tests/fifty-to-one/files/): three short chapters, an invented
  // writer's name on the title page and in the text, a running header and page numbers in the PDF
  const small = process.argv.includes('--small');
  const made = await makeFiles(dir, small ? {
    words: 2_400, chapters: 3, title: 'The Salt Road', header: 'The Salt Road',
    extra: 'a novel by Ada Q. Nwosu',
    transform: (md) => md.replace('# Chapter 2\n\n', '# Chapter 2\n\nThe letter was signed simply, Ada, and Nwosu’s brother folded it *twice* before he read it again.\n\n'),
  } : { words: arg('--words', 101_795), chapters: arg('--chapters', 30), padMb: arg('--pad-mb', 0) });
  for (const m of made) console.log(`${m.file} ${m.bytes} bytes`);
  void readFileSync;
}
