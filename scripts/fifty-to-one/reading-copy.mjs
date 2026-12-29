// FTO-3.1 — the reading copy: a manuscript turned into the one form every judge reads it in.
// Ruling 1 (Ikenna, 10 Dec 2026): it KEEPS paragraphs, chapter headings, italics, bold and scene
// breaks, and DROPS fonts, images, headers, footers and page numbers, so every entry reads the same.
//
// Runs in the scheduled job under Node, never in a Function: a copy takes as long as it needs there, and
// pdf.js is Node code. (FTO-3.1 said "10 ms of CPU"; the account is on Workers Paid, 30 s, FTO-3.2.)
// Pure apart from the PDF library: bytes in, a copy out. It never prints: the job's logs are public,
// so pdf.js is silenced (verbosity 0) and every failure is a CODE, never a parser's own message.
//
// THE COPY (JSON, kept in the entries bucket, docs/FIFTY-TO-ONE.md "Judging"):
//   { v: 1, from: 'docx'|'pdf', words, footnotes, paragraphs: [ { k: 'p'|'h'|'break', c?, runs: [{ t, i?, b? }] } ] }
//   k 'h' is a chapter heading, 'break' a scene break (no runs). c: true is a centred line (ruling 79, FTO-6),
//   only ever on a 'p' of 40 words or fewer. `words` is countWords over the copy's
//   text, as the synopsis is counted. `footnotes` is how many footnote and endnote references Word had:
//   their text is not in the copy (reported, not kept).
//
// FROM WORD: the main document part, as Word shows it. Field RESULTS are kept (a name in a field still
// reaches the names check), the field codes dropped; tracked insertions kept, deletions and moves-from
// dropped; hidden text (w:vanish) dropped; comments, headers and footers are other parts and never read;
// pictures dropped; text in text boxes kept, once (the legacy VML copy and mc:Fallback skipped).
// Headings: a paragraph styled as a heading or title, or with an outline level from 0 to 8, its own or its
// style's (inherited), or a short line that reads as one ("Chapter 3", "PROLOGUE", "ONE", "XII"). LEVEL 9 IS
// BODY TEXT (ISO/IEC 29500-1, 17.3.1.20): Pages writes it on every body style. Centred lines: w:jc "center",
// the paragraph's own or its style's.
//
// THE SAFETY NET (FTO-6), whatever a file says: a heading by style or size is at most 40 words; and in a copy
// of 1,000 words or more, a style holding more than a tenth of the words isn't a heading style, nor are a
// PDF's large lines headings if together they hold that much, nor is anything kept centred if the centred
// paragraphs do. A line that reads as a heading still is one.
//
// FROM PDF (pdf.js, the legacy build for Node): each page's text rebuilt into lines by position and
// lines into paragraphs (a first-line indent, a gap wider than a line, or a short last line). Running
// headers and footers (the same words, numbers aside, at the same height on many pages) and page
// numbers in the top or bottom band are removed; a line set in evenly from both margins is centred; a hyphen at a line's end before a lower-case letter is
// rejoined; italic and bold come from the font's own name (or a slanted text matrix, as a faked italic).

import { inflateRawSync } from 'node:zlib';
import { countWords } from '../../app/lib/fiftyToOneEntry.js';

export const COPY_VERSION = 1;
export class CopyError extends Error { constructor(code) { super(code); this.code = code; } }

// ── shared ──────────────────────────────────────────────────────────────────────────────────
const LINE_MAX = 40;                                  // a heading by style or size, or a centred line, in words
const NET_WORDS = 1_000;                              // from here, a tenth of the copy is too much to be headings
const tooMuch = (part, all) => all >= NET_WORDS && part > all / 10;
const NUMBER_WORDS = 'one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty';
const HEADING_LINE = new RegExp(`^(?:(?:chapter|part|book|prologue|epilogue|interlude|afterword|foreword)\\b.{0,60}|(?:${NUMBER_WORDS})(?:[- ](?:${NUMBER_WORDS}))?|[ivxlc]{1,7}|\\d{1,3})[.:]?$`, 'i');
/** A short line that reads as a chapter heading. */
export const looksLikeHeading = (text) => { const t = text.trim(); return !!t && countWords(t) <= 8 && HEADING_LINE.test(t); };
/** A scene break as writers type them: a line of only *, #, ~, •, ·, ◆ and the like. */
export const looksLikeBreak = (text) => { const t = text.trim(); return t.length > 0 && t.length <= 24 && /^[\s*#~•·◆◇❦✦✧—–\-_=+.°o0]+$/u.test(t) && /[*#~•·◆◇❦✦✧]/u.test(t); };

/** Merge neighbouring runs with the same marks; drop empty runs. */
function tidy(runs) {
  const out = [];
  for (const r of runs) {
    if (!r.t) continue;
    const last = out[out.length - 1];
    if (last && !!last.i === !!r.i && !!last.b === !!r.b) last.t += r.t;
    else out.push({ t: r.t, ...(r.i ? { i: true } : {}), ...(r.b ? { b: true } : {}) });
  }
  return out;
}
export const paragraphText = (p) => (p.runs || []).map((r) => r.t).join('');

/**
 * Finish a copy: classify, trim, count. Each paragraph: { runs, heading?, style?, styled?, levelled?, center?, hr? }
 * — `heading` is decided already (a PDF's large line), `styled` says its style is a heading's, `levelled` that
 * the paragraph's own outline level is.
 */
function finish(from, paragraphs, footnotes = 0) {
  const read = paragraphs.map((p) => {
    const runs = tidy(p.runs.map((r) => ({ ...r, t: r.t.replace(/[\t ]+/g, ' ').replace(/­/g, '') })));
    if (runs.length) { runs[0].t = runs[0].t.replace(/^\s+/, ''); runs[runs.length - 1].t = runs[runs.length - 1].t.replace(/\s+$/, ''); }
    const clean = tidy(runs), text = paragraphText({ runs: clean });
    return { p, runs: clean, text, n: countWords(text) };
  });
  // the safety net: what each style, the paragraphs with a level of their own, and the centred ones hold
  const all = read.reduce((n, x) => n + x.n, 0);
  const holds = (test) => read.reduce((n, x) => n + (test(x) ? x.n : 0), 0);
  const styles = new Map();
  for (const x of read) if (x.p.style != null) styles.set(x.p.style, (styles.get(x.p.style) || 0) + x.n);
  const levelled = !tooMuch(holds((x) => x.p.levelled), all);
  const isHeading = (x) => looksLikeHeading(x.text) || (x.n <= LINE_MAX
    && (!!x.p.heading || (!!x.p.styled && !tooMuch(styles.get(x.p.style) || 0, all)) || (!!x.p.levelled && levelled)));
  const centred = !tooMuch(holds((x) => x.p.center && !isHeading(x)), all);
  const out = [];
  for (const x of read) {
    const { p, runs, text } = x;
    if (!text.trim()) {
      // a ruled line Word draws in place of a scene break (Insert › Horizontal Line, and pandoc's "* * *")
      if (p.hr && out.length && out[out.length - 1].k !== 'break') out.push({ k: 'break' });
      continue;
    }
    if (looksLikeBreak(text)) { if (out.length && out[out.length - 1].k !== 'break') out.push({ k: 'break' }); continue; }
    if (isHeading(x)) out.push({ k: 'h', runs });
    else out.push({ k: 'p', ...(p.center && centred && x.n <= LINE_MAX ? { c: true } : {}), runs });
  }
  while (out.length && out[out.length - 1].k === 'break') out.pop();
  const words = countWords(out.map(paragraphText).join('\n'));
  if (words === 0) throw new CopyError('no_text');
  return { v: COPY_VERSION, from, words, footnotes, paragraphs: out };
}

// ── Word ────────────────────────────────────────────────────────────────────────────────────
function unzip(buf) {
  const b = buf;
  let eocd = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 22 - 0xffff); i--) if (b.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new CopyError('docx_unreadable');
  const count = b.readUInt16LE(eocd + 10);
  let p = b.readUInt32LE(eocd + 16);
  const files = new Map();
  for (let i = 0; i < count; i++) {
    if (b.readUInt32LE(p) !== 0x02014b50) throw new CopyError('docx_unreadable');
    const method = b.readUInt16LE(p + 10), csize = b.readUInt32LE(p + 20), nlen = b.readUInt16LE(p + 28), xlen = b.readUInt16LE(p + 30), clen = b.readUInt16LE(p + 32), local = b.readUInt32LE(p + 42);
    const name = b.subarray(p + 46, p + 46 + nlen).toString('utf8');
    files.set(name, () => {
      const start = local + 30 + b.readUInt16LE(local + 26) + b.readUInt16LE(local + 28);
      const data = b.subarray(start, start + csize);
      if (method === 0) return data;
      if (method === 8) return inflateRawSync(data, { maxOutputLength: 400 * 1024 * 1024 });
      throw new CopyError('docx_unreadable');
    });
    p += 46 + nlen + xlen + clen;
  }
  return files;
}

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const unxml = (v) => v.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, e) => (e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENT[e.toLowerCase()]));
const attr = (attrs, name) => { const m = new RegExp(`(?:^|\\s)(?:\\w+:)?${name}\\s*=\\s*"([^"]*)"`).exec(attrs); return m ? unxml(m[1]) : null; };
/** A toggle property (<w:i/>, <w:b w:val="0"/>): on unless its value says off. */
const on = (attrs) => { const v = attr(attrs, 'val'); return v === null || !/^(0|false|off|none)$/i.test(v); };

const inner = (xml, tag) => new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`).exec(xml)?.[1] || '';
const valueOf = (xml, tag) => { const m = new RegExp(`<${tag}\\b([^>]*)>`).exec(xml); return m ? attr(m[1], 'val') : null; };
const isLevel = (v) => /^[0-8]$/.test(v ?? '');     // 9 is body text
/**
 * The paragraph styles: { get(id) → { heading, center }, base: the id a paragraph with no style takes }.
 * A heading by its name, or by its outline level; a level and an alignment are inherited (w:basedOn).
 */
function paragraphStyles(xml) {
  const own = new Map();
  let base = null;
  for (const m of (xml || '').matchAll(/<w:style\b([^>]*)>([\s\S]*?)<\/w:style>/g)) {
    const id = attr(m[1], 'styleId');
    if (!id || !/^(paragraph)?$/.test(attr(m[1], 'type') ?? '')) continue;
    const ppr = inner(m[2], 'w:pPr'), n = valueOf(m[2], 'w:name') || '';
    // "Heading", exactly, is Pages' own name for a heading
    const named = /^(heading\s*\d|title|chapter|subtitle)/i.test(n) || /^heading$/i.test(n) || /^(heading\d|title|chapter)/i.test(id);
    own.set(id, { named, level: valueOf(ppr, 'w:outlineLvl'), jc: valueOf(ppr, 'w:jc'), basedOn: valueOf(m[2], 'w:basedOn') });
    if (base === null && /^(1|true|on)$/i.test(attr(m[1], 'default') ?? '')) base = id;
  }
  const inherited = (id, key) => {
    for (const seen = new Set(); own.has(id) && !seen.has(id); id = own.get(id).basedOn) { seen.add(id); if (own.get(id)[key] !== null) return own.get(id)[key]; }
    return null;
  };
  const done = new Map();
  return {
    base,
    get(id) {
      if (!done.has(id)) done.set(id, own.has(id) ? { named: own.get(id).named, level: isLevel(inherited(id, 'level')), center: inherited(id, 'jc') === 'center' } : { named: false, level: false, center: false });
      return done.get(id);
    },
  };
}

/** The main document part's path, from the package's own relationships. */
function mainPart(files) {
  const rels = files.get('_rels/.rels');
  if (rels) {
    const xml = rels().toString('utf8');
    const rel = /<(?:\w+:)?Relationship\b[^>]*Type="[^"]*\/officeDocument"[^>]*>/.exec(xml);
    const t = rel && /\bTarget="([^"]+)"/.exec(rel[0]);
    if (t) return unxml(t[1]).replace(/^\//, '');
  }
  return 'word/document.xml';
}

export function copyFromDocx(bytes) {
  const files = unzip(Buffer.from(bytes));
  const main = mainPart(files);
  if (!files.has(main)) throw new CopyError('docx_unreadable');
  const xml = files.get(main)().toString('utf8');
  const stylesPath = main.replace(/[^/]+$/, 'styles.xml');
  const styles = paragraphStyles(files.has(stylesPath) ? files.get(stylesPath)().toString('utf8') : '');
  // a paragraph's own level and alignment win over its style's; a level of 9 undoes a style's level, not its name
  const settle = (p) => {
    const id = p.style ?? styles.base, st = styles.get(id);
    return { runs: p.runs, hr: p.hr, style: id, styled: st.named || (st.level && p.level === null), levelled: isLevel(p.level), center: p.jc === null ? st.center : p.jc === 'center' };
  };

  const paragraphs = [];
  const stack = [];                // open paragraphs (a text box's paragraphs sit inside one)
  let para = null;
  let skip = 0;                    // inside something dropped (deletions, pictures' legacy copies, field codes…)
  const skipStack = [];
  let run = null;                  // { i, b, hidden }
  let inRPr = false, inPPr = false;
  const fields = [];               // complex fields: 'code' until separate, then 'result'
  let footnotes = 0;
  const SKIP = new Set(['w:del', 'w:moveFrom', 'w:pict', 'mc:Fallback', 'w:instrText', 'w:delInstrText', 'w:object', 'w:footnotePr', 'w:endnotePr', 'w:pPrChange']);
  const re = /<(\/?)([\w:.-]+)((?:\s+[^>]*?)?)\s*(\/?)>|([^<]+)/g;
  const add = (t) => { if (para && run && !skip && !run.hidden && !fields.includes('code')) para.runs.push({ t, i: run.i, b: run.b }); };
  for (const m of xml.matchAll(re)) {
    const [, close, tag, attrs = '', selfClose, text] = m;
    if (text !== undefined) { if (run && !inRPr && run.inText) add(unxml(text)); continue; }
    if (para && /\bo:hr="t"/.test(attrs)) para.hr = true;
    if (SKIP.has(tag)) {
      if (close) { if (skipStack[skipStack.length - 1] === tag) { skipStack.pop(); skip--; } }
      else if (!selfClose) { skipStack.push(tag); skip++; }
      continue;
    }
    if (tag === 'w:p') {
      if (close || selfClose) { if (para) { paragraphs.push(para); para = stack.pop() || null; } }
      else { if (para) stack.push(para); para = { runs: [], style: null, level: null, jc: null }; }
      continue;
    }
    if (skipStack[skipStack.length - 1] === 'w:pPrChange') continue;   // how the paragraph used to be set
    if (tag === 'w:pPr') { inPPr = !close && !selfClose; continue; }
    if (inPPr && para) {
      if (tag === 'w:pStyle') para.style = attr(attrs, 'val');
      else if (tag === 'w:outlineLvl') para.level = attr(attrs, 'val');
      else if (tag === 'w:jc') para.jc = attr(attrs, 'val');
      continue;
    }
    if (tag === 'w:r') { run = close ? null : (selfClose ? null : { i: false, b: false, hidden: false }); continue; }
    if (tag === 'w:rPr') { inRPr = !close && !selfClose; continue; }
    if (inRPr && run) {
      if (tag === 'w:i' || tag === 'w:iCs') run.i = run.i || (tag === 'w:i' && on(attrs));
      else if (tag === 'w:b') run.b = on(attrs);
      else if (tag === 'w:vanish' || tag === 'w:specVanish') run.hidden = on(attrs);
      continue;
    }
    if (tag === 'w:t') { if (run) run.inText = !close && !selfClose; continue; }
    if (tag === 'w:fldChar') {
      const kind = attr(attrs, 'fldCharType');
      if (kind === 'begin') fields.push('code');
      else if (kind === 'separate') { if (fields.length) fields[fields.length - 1] = 'result'; }
      else if (kind === 'end') fields.pop();
      continue;
    }
    if (!run || close) continue;
    if (tag === 'w:tab' || tag === 'w:ptab') add(' ');
    else if (tag === 'w:br' || tag === 'w:cr') { if (attr(attrs, 'type') !== 'page' && attr(attrs, 'type') !== 'column') add(' '); }
    else if (tag === 'w:noBreakHyphen') add('-');
    else if (tag === 'w:footnoteReference' || tag === 'w:endnoteReference') { if (!skip) footnotes++; }
  }
  if (para) paragraphs.push(para);
  return finish('docx', paragraphs.map(settle), footnotes);
}

// ── PDF ─────────────────────────────────────────────────────────────────────────────────────
const ITALIC = /italic|oblique|slanted|-it\b|,it\b|Ital/i;
const BOLD = /bold|black|heavy|semibold|demibold|-bd\b/i;
const PAGE_NUMBER = /^\s*(?:page\s+)?(?:\d{1,4}|[ivxlc]{1,7})(?:\s*(?:of|\/)\s*\d{1,4})?\s*$/i;

async function pdfLines(bytes) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  let doc;
  try {
    doc = await pdfjs.getDocument({ data: new Uint8Array(bytes), verbosity: 0, isEvalSupported: false, disableFontFace: true, useSystemFonts: false, stopAtErrors: false }).promise;
  } catch { throw new CopyError('pdf_unreadable'); }
  const pages = [];
  for (let n = 1; n <= doc.numPages; n++) {
    let page, tc;
    try { page = await doc.getPage(n); tc = await page.getTextContent(); await page.getOperatorList(); } catch { throw new CopyError('pdf_unreadable'); }
    const [, , width, height] = page.view;
    const fonts = {};
    for (const it of tc.items) {
      if (!it.fontName || fonts[it.fontName]) continue;
      let name = tc.styles?.[it.fontName]?.fontFamily || '';
      try { const f = page.commonObjs.get(it.fontName); name = `${f?.name || ''} ${name}`; } catch { /* no name: plain */ }
      fonts[it.fontName] = { i: ITALIC.test(name), b: BOLD.test(name) };
    }
    // items → lines (same baseline, within a third of the size)
    const items = tc.items.filter((it) => it.str !== undefined).map((it) => {
      const [a, b, c, d, x, y] = it.transform;
      const size = Math.hypot(c, d) || Math.hypot(a, b) || 1;
      const f = fonts[it.fontName] || {};
      return { s: it.str, x, y, w: it.width, size, i: f.i || Math.abs(c) > 0.05 * size, b: f.b };
    });
    const lines = [];
    for (const it of items) {
      if (!it.s) continue;
      let line = lines.find((l) => Math.abs(l.y - it.y) <= l.size * 0.35);
      if (!line) { line = { y: it.y, size: it.size, items: [] }; lines.push(line); }
      line.items.push(it); line.size = Math.max(line.size, it.size);
    }
    for (const l of lines) {
      l.items.sort((p, q) => p.x - q.x);
      l.x0 = l.items[0].x;
      const last = l.items[l.items.length - 1];
      l.x1 = last.x + last.w;
      l.runs = [];
      let prevEnd = null;
      for (const it of l.items) {
        if (prevEnd !== null && it.x - prevEnd > it.size * 0.15) {
          const lastRun = l.runs[l.runs.length - 1];
          if (lastRun && !/\s$/.test(lastRun.t) && !/^\s/.test(it.s)) l.runs.push({ t: ' ', i: lastRun.i, b: lastRun.b });
        }
        l.runs.push({ t: it.s, i: it.i, b: it.b });
        prevEnd = it.x + it.w;
      }
      l.text = l.runs.map((r) => r.t).join('').trim();
    }
    lines.sort((p, q) => q.y - p.y);
    pages.push({ width, height, lines: lines.filter((l) => l.text) });
  }
  return pages;
}

export async function copyFromPdf(bytes) {
  const pages = await pdfLines(bytes);
  if (!pages.some((p) => p.lines.length)) throw new CopyError('no_text');
  // running heads and feet: the same words (numbers aside) at about the same height on many pages
  const norm = (t) => t.toLowerCase().replace(/\d+/g, '#').replace(/\s+/g, ' ').trim();
  const band = (p, l) => l.y > p.height * 0.88 || l.y < p.height * 0.12;
  const seen = new Map();
  for (const p of pages) for (const l of p.lines) if (band(p, l)) { const k = `${norm(l.text)}@${Math.round(l.y / 10)}`; seen.set(k, (seen.get(k) || 0) + 1); }
  const repeated = (p, l) => pages.length >= 3 && (seen.get(`${norm(l.text)}@${Math.round(l.y / 10)}`) || 0) >= Math.max(3, Math.ceil(pages.length * 0.3));
  const body = [];
  for (const p of pages) {
    const kept = p.lines.filter((l) => !(band(p, l) && (PAGE_NUMBER.test(l.text) || repeated(p, l))));
    body.push({ page: p, lines: kept });
  }
  // the body text's size and left edge, from the most common
  const all = body.flatMap((b) => b.lines);
  if (!all.length) throw new CopyError('no_text');
  const mode = (xs) => { const c = new Map(); for (const x of xs) c.set(x, (c.get(x) || 0) + 1); return [...c.entries()].sort((a, b) => b[1] - a[1])[0][0]; };
  const bodySize = mode(all.map((l) => Math.round(l.size)));
  const left = mode(all.map((l) => Math.round(l.x0)));
  const right = Math.max(...all.map((l) => l.x1));
  // the usual distance from one line to the next: a wider gap starts a paragraph
  const gaps = [];
  for (const { lines } of body) for (let k = 1; k < lines.length; k++) { const g = lines[k - 1].y - lines[k].y; if (g > bodySize * 0.8 && g < bodySize * 2.5) gaps.push(Math.round(g)); }
  const lineGap = gaps.length ? mode(gaps) : bodySize * 1.2;
  // the large lines, taken as headings: a block of them over 40 words isn't one, nor are any of them if
  // together they hold more than a tenth of a long copy
  const count = (ls) => ls.reduce((n, l) => n + countWords(l.text), 0);
  const large = (l) => l.size >= bodySize * 1.2;
  const total = count(all), byLarge = !tooMuch(count(all.filter(large)), total);
  const sized = new Set();
  if (byLarge) for (let i = 0; i < all.length;) {
    if (!large(all[i])) { i++; continue; }
    let j = i; while (j < all.length && large(all[j])) j++;
    const block = all.slice(i, j); i = j;
    if (count(block) <= LINE_MAX) block.forEach((l) => sized.add(l));
  }
  // ruling 79: a line set in from both margins by a tenth of the text's width or more, evenly
  const evenly = (l) => { const a = l.x0 - left, b = right - l.x1, tenth = (right - left) / 10; return a >= tenth && b >= tenth && Math.abs(a - b) <= bodySize / 2; };
  const byCentre = !tooMuch(count(all.filter((l) => evenly(l) && !sized.has(l))), total);
  const paragraphs = [];
  let para = null, prev = null;
  const close = () => { if (para) paragraphs.push(para); para = null; };
  for (const { lines } of body) {
    let prevY = null;
    for (const l of lines) {
      const heading = sized.has(l) || (looksLikeHeading(l.text) && Math.abs((l.x0 + l.x1) / 2 - (left + right) / 2) < bodySize * 3);
      const gap = prevY === null ? 0 : prevY - l.y;
      const center = byCentre && !heading && evenly(l);
      // in a book centred throughout, a short line is a paragraph's last, not a new one's first
      const indent = l.x0 - left > bodySize * 0.6 && (byCentre || !evenly(l));
      const pitch = large(l) ? lineGap * (l.size / bodySize) : lineGap;   // large lines stand further apart
      // a short last line ends a paragraph, unless the next line carries on in lower case (ragged right)
      const prevShort = prev && prev.x1 < right - (right - left) * 0.2 && !/^\p{Ll}/u.test(l.text);
      const newPara = !para || heading || para.heading || center || para.center || indent || gap > pitch * 1.3 || prevShort || looksLikeBreak(l.text) || looksLikeBreak(prev?.text || '');
      if (newPara) { close(); para = { runs: [], heading, center }; }
      else {
        // rejoin a hyphen at a line's end before a lower-case letter; otherwise a space
        const lastRun = para.runs[para.runs.length - 1];
        if (lastRun && /[\p{L}]-$/u.test(lastRun.t) && /^\p{Ll}/u.test(l.text)) lastRun.t = lastRun.t.slice(0, -1);
        else if (lastRun && !/[\s­]$/.test(lastRun.t)) para.runs.push({ t: ' ' });
      }
      para.runs.push(...l.runs.map((r) => ({ ...r })));
      prev = l; prevY = l.y;
    }
  }
  close();
  return finish('pdf', paragraphs, 0);
}

/**
 * A manuscript's reading copy, by its kind. Throws CopyError with a code. The console is silenced
 * while the parsers run: a library's warning could quote the file, and the job's logs are public.
 */
export async function readingCopy(bytes, kind) {
  const saved = {};
  for (const k of ['log', 'warn', 'error', 'info', 'debug']) { saved[k] = console[k]; console[k] = () => {}; }
  try {
    return await convert(bytes, kind);
  } finally {
    Object.assign(console, saved);
  }
}

async function convert(bytes, kind) {
  try {
    if (kind === 'docx') return copyFromDocx(bytes);
    if (kind === 'pdf') return await copyFromPdf(bytes);
  } catch (e) {
    if (e instanceof CopyError) throw e;
    throw new CopyError(kind === 'pdf' ? 'pdf_unreadable' : 'docx_unreadable');
  }
  throw new CopyError('unknown_kind');
}
