// FTO-2.1 — Fifty to One entries: the shared rules, used by the entry form (FTO-2.3) and the entry
// Function alike, so the browser and the server can never disagree about what an entry is.
// Pure: no Firebase import, no network. Node tests load it directly (tests/ci/fifty-to-one-entry.test.mjs).
//
// THE PLAN AND THE RULINGS are in docs/FIFTY-TO-ONE.md (F1–F12, ruled 8 Dec 2026). In short:
//   · one entry per Calvary account, with a verified email (F4); writers anywhere (F12);
//   · the window is heroState (app/lib/fiftyToOne.js), read on the SERVER with its own clock;
//   · the manuscript is a .docx or a .pdf of up to 10 MB, judged by its CONTENT, never its name;
//   · the word count is the writer's declaration, checked by the team at eligibility (F7);
//   · the synopsis is up to 500 words, counted here, the same way in the form and on the server.

import { isKnownCountry } from './bookstore/countries.js';

// ── WHERE THINGS LIVE ─────────────────────────────────────────────────────────────────────────
// The database (every node is closed to every client, founders included: database.rules.json).
// Only the Functions write or read them, with the service account.
export const FTO_ROOT = 'fifty_to_one';
export const FTO_IDENTITIES_ROOT = 'fifty_to_one_identities';   // the ONLY join of a person to an entry
export const FTO_PATHS = Object.freeze({
  control: `${FTO_ROOT}/control`,             // { mode: 'auto'|'open'|'closed', latched, changedAt, changedBy }
  tally: `${FTO_ROOT}/tally`,                 // { issued, standing }
  claim: (uid) => `${FTO_ROOT}/claims/${uid}`,          // { state: 'pending'|'entered', at, entryNo? }
  entry: (entryNo) => `${FTO_ROOT}/entries/${entryNo}`, // the anonymous record: no uid, no name
  mail: (entryNo) => `${FTO_ROOT}/mail/${entryNo}`,     // the confirmation's exactly-once ledger
  identity: (entryNo) => `${FTO_IDENTITIES_ROOT}/${entryNo}`,
  testEntry: (testNo) => `${FTO_ROOT}/test/entries/${testNo}`,
  testClaim: (uid) => `${FTO_ROOT}/test/claims/${uid}`,
  testIdentity: (testNo) => `${FTO_ROOT}/test/identities/${testNo}`,
  testTally: `${FTO_ROOT}/test/tally`,                  // { issued }: T- numbers, never the real tally
  testFounder: (uid) => `${FTO_ROOT}/test/founders/${uid}`, // true while a founder's test mode is on
  mailRoot: `${FTO_ROOT}/mail`,                        // FTO-2.4a: the confirmations' ledger
  testMailRoot: `${FTO_ROOT}/test/mail`,
});

// The manuscripts' own bucket (ruling F6): London, uniform access, public access prevention, NO
// soft delete and NO versioning, not linked to Firebase, so no client and no Storage rule reaches
// it, and the vault's puller is neither pointed at it nor granted on it. Only the service account
// holds a role there. The synopsis is kept here too, beside its manuscript, so that deleting an
// entry's writing leaves no copy in the database's daily backups or the vault's database archive.
export const ENTRIES_BUCKET = 'calvary-scribblings-fifty-to-one-entries';
export const OBJECTS = Object.freeze({
  manuscript: (entryNo, ext) => `entries/${entryNo}/manuscript.${ext}`,
  synopsis: (entryNo) => `entries/${entryNo}/synopsis.txt`,
  staging: (uid, nonce) => `staging/${uid}/${nonce}`,
  testManuscript: (testNo, ext) => `test/${testNo}/manuscript.${ext}`,
  testSynopsis: (testNo) => `test/${testNo}/synopsis.txt`,
});

// ── THE RULES VERSION ─────────────────────────────────────────────────────────────────────────
// FTO-2.7: the full rules are published at /fifty-to-one/rules (app/lib/fiftyToOneRules.js). This is
// the London date the text went live (YYYY-MM-DD), every entry stores it with its ticks, and the
// rules page's "Last updated" is drawn from it, so the two always move together: change the text,
// change this to the day the change goes live. Were it ever null again, the entry Function would
// refuse every real entry: nobody can agree to rules that do not exist.
export const RULES_VERSION = '2026-12-28';

// ── LIMITS ────────────────────────────────────────────────────────────────────────────────────
export const LIMITS = Object.freeze({
  manuscriptBytes: 10 * 1024 * 1024,
  wordsMin: 40_000,
  wordsMax: 100_000,
  synopsisWords: 500,
  synopsisChars: 5_000,      // a backstop under the word limit
  nameChars: 120,
  titleChars: 200,
  zipEntries: 2_000,         // a .docx with more parts than this is refused (a zip bomb guard)
  zipUncompressed: 200 * 1024 * 1024,
  pdfInflated: 64 * 1024 * 1024, // how much of a PDF's compressed streams the check will unpack
});

// The tick boxes, in the form's order. Every one must be true.
// ── FTO-3.4: the entry's body ───────────────────────────────────────────────────────────────
// One request carries the entry: a line of JSON ({ entry: the fields, file: { name, type } }), a
// newline, then the manuscript's bytes exactly as they are. The Function reads the whole body into
// ONE buffer of the length it declares, and the manuscript is a view of that buffer: no form to
// parse and no second copy. The page sends a Blob of the line and the File, so the browser sends the
// file from disk. (Until FTO-3.4 it was multipart/form-data, which the Function held several times.)
export const ENTRY_BODY_TYPE = 'application/vnd.calvary.fifty-to-one-entry';
export const ENTRY_HEAD_MAX = 256 * 1024;      // the line of JSON: the fields and the file's name, never near this

/** The body the page sends: a Blob of the line and the file (a File, a Blob or bytes). */
export function encodeEntryBody({ fields, file }, bytes) {
  const head = { entry: fields ?? null, file: file ? { name: String(file.name ?? ''), type: String(file.type ?? '') } : null };
  return new Blob([`${JSON.stringify(head)}\n`, ...(file && bytes ? [bytes] : [])], { type: ENTRY_BODY_TYPE });
}

/** The body, read: { entry, file: { name, type, bytes } | null }, the bytes a view of `body`; or null. */
export function decodeEntryBody(body) {
  const nl = body.subarray(0, ENTRY_HEAD_MAX).indexOf(0x0a);
  if (nl < 0) return null;
  let head;
  try { head = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(body.subarray(0, nl))); } catch { return null; }
  if (!head || typeof head !== 'object' || Array.isArray(head)) return null;
  const f = head.file;
  const file = f && typeof f === 'object' && !Array.isArray(f)
    ? { name: typeof f.name === 'string' ? f.name : null, type: typeof f.type === 'string' ? f.type : '', bytes: body.subarray(nl + 1) }
    : null;
  return { entry: head.entry ?? null, file };
}

export const CONSENTS = Object.freeze([
  ['adult', 'I am 18 or over'],
  ['firstNovel', 'This is my first novel'],
  ['completeUnpublishedUnagented', 'It is complete, unpublished and unagented'],
  ['adultFictionEnglish', 'It is adult fiction, written in English'],
  ['ownWork', 'It is my own work'],
  ['nameKeptOut', 'My name is not in the manuscript or the synopsis'],
  ['agreeRules', 'I agree to the rules'],
]);

// ── WORDS ─────────────────────────────────────────────────────────────────────────────────────
/** A word is a run of non-space characters holding at least one letter or digit. */
export function countWords(text) {
  if (typeof text !== 'string') return 0;
  let n = 0;
  for (const token of text.split(/\s+/u)) if (/[\p{L}\p{N}]/u.test(token)) n++;
  return n;
}

// ── FIELDS ────────────────────────────────────────────────────────────────────────────────────
// Control characters are refused (a synopsis may keep its line breaks and tabs). Ends are trimmed:
// these are writing, not ids, and a stray space is not an error.
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u2028\u2029]/u;
const CONTROL_LINE = /[\u0000-\u001F\u007F\u2028\u2029]/u;

function line(v, max, { optional = false } = {}) {
  if (v == null || v === '') return optional ? { ok: true, value: null } : { ok: false, code: 'required' };
  if (typeof v !== 'string') return { ok: false, code: 'invalid' };
  const t = v.trim();
  if (!t) return optional ? { ok: true, value: null } : { ok: false, code: 'required' };
  if (CONTROL_LINE.test(t)) return { ok: false, code: 'invalid' };
  if (t.length > max) return { ok: false, code: 'too_long' };
  return { ok: true, value: t };
}

/**
 * The form's fields, checked. Returns { ok: true, value } with the cleaned values, or
 * { ok: false, errors: { field: code } }. The email is not a field: it is the account's verified
 * address (F4), taken from the Auth record on the server.
 */
export function validateEntryFields(input, { rulesVersion = RULES_VERSION } = {}) {
  const f = input && typeof input === 'object' ? input : {};
  const errors = {};
  const value = {};

  const fullName = line(f.fullName, LIMITS.nameChars);
  fullName.ok ? (value.fullName = fullName.value) : (errors.fullName = fullName.code);
  const penName = line(f.penName, LIMITS.nameChars, { optional: true });
  penName.ok ? (value.penName = penName.value) : (errors.penName = penName.code);
  const title = line(f.title, LIMITS.titleChars);
  title.ok ? (value.title = title.value) : (errors.title = title.code);

  if (typeof f.country === 'string' && isKnownCountry(f.country)) value.country = f.country;
  else errors.country = f.country ? 'invalid' : 'required';

  const wc = typeof f.wordCount === 'string' && /^\d{1,7}$/.test(f.wordCount) ? Number(f.wordCount) : f.wordCount;
  if (!Number.isInteger(wc)) errors.wordCount = wc == null || wc === '' ? 'required' : 'invalid';
  else if (wc < LIMITS.wordsMin) errors.wordCount = 'too_short';
  else if (wc > LIMITS.wordsMax) errors.wordCount = 'too_long';
  else value.wordCount = wc;

  if (typeof f.synopsis !== 'string' || !f.synopsis.trim()) errors.synopsis = 'required';
  else {
    const s = f.synopsis.trim();
    if (CONTROL.test(s)) errors.synopsis = 'invalid';
    else if (s.length > LIMITS.synopsisChars || countWords(s) > LIMITS.synopsisWords) errors.synopsis = 'too_long';
    else { value.synopsis = s; value.synopsisWords = countWords(s); }
  }

  const ticks = f.consents && typeof f.consents === 'object' ? f.consents : {};
  const missing = CONSENTS.map(([k]) => k).filter((k) => ticks[k] !== true);
  if (missing.length) errors.consents = missing;
  else value.consents = Object.fromEntries(CONSENTS.map(([k]) => [k, true]));

  if (!rulesVersion) errors.rules = 'not_published';
  else value.rulesVersion = rulesVersion;

  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, value };
}

// ── THE MANUSCRIPT, BY ITS CONTENT ────────────────────────────────────────────────────────────
export const DOCX_TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
export const PDF_TYPE = 'application/pdf';

const startsWith = (b, sig) => sig.every((x, i) => b[i] === x);
const ascii = (b, from, to) => { let s = ''; for (let i = from; i < to; i++) s += String.fromCharCode(b[i]); return s; };
const u16 = (b, o) => b[o] | (b[o + 1] << 8);
const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;

/**
 * Inflate with a ceiling: { out } with the bytes, or { error: 'too_large' | 'bad' }. Bytes after
 * the end of the compressed data (common in PDFs, and ignored by every reader) end the stream
 * rather than spoil it: what was decoded before them is returned, as a reader would see it.
 */
async function inflate(bytes, format, max) {
  const parts = [];
  let total = 0;
  const joined = () => {
    const out = new Uint8Array(total);
    let o = 0;
    for (const p of parts) { out.set(p, o); o += p.length; }
    return out;
  };
  try {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream(format));
    const reader = stream.getReader();
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > max) { await reader.cancel(); return { error: 'too_large' }; }
      parts.push(value);
    }
    return { out: joined() };
  } catch {
    return total > 0 ? { out: joined() } : { error: 'bad' };
  }
}

/** The central directory of a ZIP, or { error }. Never trusts a local header's sizes. */
function zipDirectory(b) {
  const min = Math.max(0, b.length - 22 - 0xffff);
  let eocd = -1;
  for (let i = b.length - 22; i >= min; i--) {
    if (b[i] === 0x50 && b[i + 1] === 0x4b && b[i + 2] === 0x05 && b[i + 3] === 0x06) { eocd = i; break; }
  }
  if (eocd < 0) return { error: 'not_a_zip' };
  const count = u16(b, eocd + 10);
  const size = u32(b, eocd + 12);
  const offset = u32(b, eocd + 16);
  if (count === 0xffff || offset === 0xffffffff) return { error: 'zip64' };
  if (count > LIMITS.zipEntries) return { error: 'too_many_parts' };
  if (offset + size > b.length) return { error: 'not_a_zip' };
  const entries = [];
  let p = offset;
  let uncompressed = 0;
  for (let i = 0; i < count; i++) {
    if (p + 46 > b.length || u32(b, p) !== 0x02014b50) return { error: 'not_a_zip' };
    const flags = u16(b, p + 8);
    const method = u16(b, p + 10);
    const csize = u32(b, p + 20);
    const usize = u32(b, p + 24);
    const nlen = u16(b, p + 28);
    const xlen = u16(b, p + 30);
    const clen = u16(b, p + 32);
    const local = u32(b, p + 42);
    const name = ascii(b, p + 46, p + 46 + nlen);
    if (flags & 0x1) return { error: 'encrypted' };
    uncompressed += usize;
    if (uncompressed > LIMITS.zipUncompressed) return { error: 'too_large_unpacked' };
    entries.push({ name, method, csize, usize, local });
    p += 46 + nlen + xlen + clen;
  }
  return { entries };
}

async function zipRead(b, entry, max) {
  const h = entry.local;
  if (h + 30 > b.length || u32(b, h) !== 0x04034b50) return null;
  const start = h + 30 + u16(b, h + 26) + u16(b, h + 28);
  const data = b.subarray(start, start + entry.csize);
  if (data.length !== entry.csize) return null;
  if (entry.method === 0) return entry.csize <= max ? data : null;
  if (entry.method === 8) return (await inflate(data, 'deflate-raw', max)).out ?? null;
  return null;
}

// Parts that carry code inside a .docx: macros and ActiveX controls. An EMBEDDED part passes only
// when it is itself an Office Open XML package without macros (a native Word chart keeps its data
// as an embedded .xlsx, and that is ordinary writing). Binary OLE objects (oleObject*.bin, an old
// .xls or .doc, an object from the retired Equation Editor) are refused: they are what macro and
// Equation Editor exploits travel in, and a manuscript has no need of them.
const DOCX_REFUSED = [/(^|\/)vbaProject\.bin$/i, /(^|\/)vbaData\.xml$/i, /^word\/activeX\//i];
const EMBEDDED = /^word\/embeddings\//i;
const EMBEDDED_OOXML = /\.(xlsx|docx|pptx)$/i;

/** An embedded Office Open XML part: a ZIP whose own parts carry no macros, ActiveX or OLE objects. */
async function embeddedPackageIsClean(b, entry) {
  const bytes = await zipRead(b, entry, LIMITS.manuscriptBytes * 2);
  if (!bytes) return false;
  const dir = zipDirectory(bytes);
  if (dir.error) return false;
  if (dir.entries.some((e) => /(^|\/)vbaProject\.bin$|(^|\/)vbaData\.xml$|(^|\/)activeX\/|(^|\/)embeddings\//i.test(e.name))) return false;
  const ct = dir.entries.find((e) => e.name === '[Content_Types].xml');
  const types = ct ? await zipRead(bytes, ct, 1024 * 1024) : null;
  return !!types && !/macroEnabled/i.test(new TextDecoder().decode(types));
}

// LINKS THAT FETCH A DOCUMENT WHEN THE FILE IS OPENED. Word records the template a document was
// made from as an external relationship (word/_rels/settings.xml.rels), almost always a LOCAL file
// such as Normal.dotm, and that must pass: nearly every file Word saves carries one. The same kind
// of link pointing to a web address or another machine makes Word fetch and run whatever is there
// when the manuscript is opened (remote template injection), and so does a remote sub-document,
// frame or OLE link. Those are refused. Hyperlinks and linked pictures are not code, and pass.
const FETCHED_ON_OPEN = /\/(attachedTemplate|subDocument|frame|oleObject|package)$/i;

const XML_ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const unxml = (v) => v.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, e) =>
  e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : XML_ENTITIES[e.toLowerCase()]);

/** True when a relationship target names something on another machine. */
export function isRemoteTarget(target) {
  const t = unxml(String(target || '')).trim().replace(/\\/g, '/');
  if (/^\/\//.test(t)) return true;                                   // \\server\share, //server/share
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(t);
  if (!scheme || /^[a-z]$/i.test(scheme[1])) return false;           // relative, /Users/…, C:\…
  if (scheme[1].toLowerCase() !== 'file') return true;               // http, https, ftp, smb, webdav…
  const host = /^file:\/\/([^/]*)/i.exec(t)?.[1] ?? '';
  return !(host === '' || host.toLowerCase() === 'localhost');      // file:///C:/… is local
}

const RELS_PART = /(^|\/)_rels\/[^/]*\.rels$/i;

async function remoteLink(b, entries) {
  for (const e of entries.filter((x) => RELS_PART.test(x.name)).slice(0, 200)) {
    const xml = await zipRead(b, e, 1024 * 1024);
    if (!xml) return 'not_a_docx';
    const text = new TextDecoder().decode(xml);
    for (const m of text.matchAll(/<(?:\w+:)?Relationship\b([^>]*)>/g)) {
      const attr = (k) => new RegExp(`\\b${k}\\s*=\\s*("([^"]*)"|'([^']*)')`).exec(m[1]);
      const pick = (k) => { const a = attr(k); return a ? (a[2] ?? a[3]) : ''; };
      if (pick('TargetMode').toLowerCase() !== 'external') continue;
      if (FETCHED_ON_OPEN.test(pick('Type')) && isRemoteTarget(pick('Target'))) return 'remote_link';
    }
  }
  return null;
}

// ── FTO-3.1, ruling 5: THE DOOR CHECK. A file with no readable text is turned away at the form, decided
// CHEAPLY from the file's structure, never by extracting its text (a request's CPU and its 128 MB matter;
// the account is on Workers Paid since 18 Nov 2026, 30 s of CPU a request, FTO-3.2):
//   · Word: the main document part is inflated a chunk at a time only until TEXT_ENOUGH letters have
//     been seen inside its <w:t> elements, and never past TEXT_HEAD bytes. A novel shows that many in its first
//     few kilobytes. A part that ENDS with fewer is "no text" (pictures pasted into Word). A part
//     still going at TEXT_HEAD bytes is given the benefit of the doubt.
//   · PDF: a page of text needs a font. A PDF whose structure and object streams (already read for
//     the checks above) name no /Type /Font is "no text": a scan with no text layer.
export const TEXT_ENOUGH = 100;
export const TEXT_HEAD = 256 * 1024;

/**
 * Letters inside <w:t> elements of a Word document part, read from the START of the part only: it
 * is inflated a chunk at a time and reading stops as soon as `enough` letters are seen, or at `max`
 * bytes. → { letters, complete } (complete: the part ended before either).
 */
async function letterHead(data, method, enough, max) {
  if (method === 0) {
    const out = data.subarray(0, max);
    return { letters: wordTextLetters(new TextDecoder().decode(out), enough), complete: data.length <= max };
  }
  let text = '', total = 0, letters = 0;
  try {
    const reader = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
    const dec = new TextDecoder();
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return { letters, complete: true };
      total += value.length;
      text += dec.decode(value, { stream: true });
      // count what has fully arrived; keep any element still open for the next chunk
      const cut = text.lastIndexOf('</w:t>');
      if (cut >= 0) { letters += wordTextLetters(text.slice(0, cut + 6), enough - letters); text = text.slice(cut + 6); }
      if (letters >= enough || total >= max) { await reader.cancel(); return { letters, complete: false }; }
    }
  } catch {
    return { letters, complete: true };
  }
}

/** Letters inside <w:t> elements, counting no further than `enough`. */
export function wordTextLetters(xml, enough = TEXT_ENOUGH) {
  let n = 0;
  for (const m of xml.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g)) {
    n += (m[1].match(/[\p{L}\p{N}]/gu) || []).length;
    if (n >= enough) break;
  }
  return n;
}

async function docxHasText(b, entry) {
  if (!entry) return false;
  if (entry.method !== 0 && entry.method !== 8) return true;   // a method we don't read: not ours to refuse
  const h = entry.local;
  const start = h + 30 + u16(b, h + 26) + u16(b, h + 28);
  const { letters, complete } = await letterHead(b.subarray(start, start + entry.csize), entry.method, TEXT_ENOUGH, TEXT_HEAD);
  return letters >= TEXT_ENOUGH || !complete;
}

async function checkDocx(b) {
  const dir = zipDirectory(b);
  if (dir.error) return { ok: false, reason: dir.error };
  const names = new Set(dir.entries.map((e) => e.name));
  if (dir.entries.some((e) => DOCX_REFUSED.some((re) => re.test(e.name)))) return { ok: false, reason: 'macros' };
  // The main document is wherever the package's own relationships say (word/document.xml in every
  // exporter seen, but the format allows any path).
  let main = 'word/document.xml';
  const rootRels = dir.entries.find((e) => e.name === '_rels/.rels');
  if (rootRels) {
    const xml = await zipRead(b, rootRels, 1024 * 1024);
    const rel = xml && /<(?:\w+:)?Relationship\b[^>]*Type="[^"]*\/officeDocument"[^>]*>/.exec(new TextDecoder().decode(xml));
    const target = rel && /\bTarget="([^"]+)"/.exec(rel[0]);
    if (target) main = unxml(target[1]).replace(/^\//, '');
  }
  if (!names.has('[Content_Types].xml') || !names.has(main)) return { ok: false, reason: 'not_a_docx' };
  for (const e of dir.entries.filter((x) => EMBEDDED.test(x.name) && !x.name.endsWith('/'))) {
    if (!EMBEDDED_OOXML.test(e.name) || !(await embeddedPackageIsClean(b, e))) return { ok: false, reason: 'embedded_object' };
  }
  const ct = await zipRead(b, dir.entries.find((e) => e.name === '[Content_Types].xml'), 1024 * 1024);
  if (!ct) return { ok: false, reason: 'not_a_docx' };
  const types = new TextDecoder().decode(ct);
  if (/macroEnabled/i.test(types)) return { ok: false, reason: 'macros' };
  if (!types.includes('application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml')) {
    // A Word template (.dotx) is refused as one, so the writer is told what to do; anything else
    // that is not a document is unreadable.
    return { ok: false, reason: /wordprocessingml\.template\.main\+xml/.test(types) ? 'word_template' : 'not_a_docx' };
  }
  const link = await remoteLink(b, dir.entries);
  if (link) return { ok: false, reason: link };
  if (!(await docxHasText(b, dir.entries.find((e) => e.name === main)))) return { ok: false, reason: 'no_text' };
  return { ok: true, kind: 'docx', ext: 'docx', contentType: DOCX_TYPE };
}

// F8: a PDF that can run JavaScript, launch something, or carry other files or a form engine is
// refused. WHERE THEY CAN BE: actions and the name tree that lists attached files live in a PDF's
// dictionaries, which are either written out in the file's own structure or packed into compressed
// OBJECT STREAMS (/Type /ObjStm), as every modern exporter does. So the check reads the structure
// with every stream's bytes cut out, and opens every object stream. It never searches inside fonts,
// pictures or page drawings: they cannot define an action, and their bytes would sooner or later
// spell "/JS" by chance and refuse a novel for its typeface. Names are compared whole, with #xx
// escapes decoded.
const PDF_REFUSED = new Set(['JavaScript', 'JS', 'Launch', 'EmbeddedFile', 'EmbeddedFiles', 'RichMedia', 'XFA']);
const NAME_TOKEN = /\/([^\s/<>[\]()%{}]+)/g;

// A NAME INSIDE A STRING IS TEXT. A link to a page about JavaScript, "(https://…/wiki/JavaScript)",
// is not JavaScript. But whether a "/JavaScript" sits inside a string depends on where parsing
// began, and a stray "(" planted in bytes a reader never parses (junk between objects) must not be
// able to hide a real action. So each match is judged the way a reader would see it: from the start
// of the object that holds it (after "N G obj" in the file, or at the offset an object stream's
// header gives), tracking strings, <hex> strings and comments up to the match. A match that is not
// inside any object, or not inside a string of its own object, refuses the file.

/** Where each refused name starts, by character position. */
function refusedNameAt(text) {
  const at = [];
  for (const m of text.matchAll(NAME_TOKEN)) {
    const name = m[1].replace(/#([0-9A-Fa-f]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
    if (PDF_REFUSED.has(name)) at.push(m.index);
  }
  return at;
}

/** True if position `at` lies inside a string or comment, parsing `text` from `from`. */
function insideString(text, from, at) {
  let i = from;
  while (i < at) {
    const c = text[i];
    if (c === '(') {
      let depth = 1;
      for (i++; i < text.length && depth; i++) {
        if (i === at) return true;
        if (text[i] === '\\') { i++; if (i === at) return true; }
        else if (text[i] === '(') depth++;
        else if (text[i] === ')') depth--;
      }
      if (depth) return at >= from;                                  // never closed: everything after is in it
    } else if (c === '<' && text[i + 1] === '<') {
      i += 2;
    } else if (c === '<') {
      const close = text.indexOf('>', i);
      if (close < 0 || at < close) return true;
      i = close + 1;
    } else if (c === '%') {
      const eol = text.slice(i).search(/[\r\n]/);
      const end = eol < 0 ? text.length : i + eol;
      if (at < end) return true;
      i = end;
    } else i++;
  }
  return false;
}

/**
 * True when some refused name stands as a NAME: outside every object, or outside the strings of
 * the object that holds it. `starts` are the objects' starting positions; `ends(start)` gives the
 * position an object starting there cannot reach past (its "endobj", or the next object).
 */
function activeName(text, starts, ends) {
  const hits = refusedNameAt(text);
  if (!hits.length) return false;
  for (const h of hits) {
    let lo = 0, hi = starts.length - 1, s = -1;
    while (lo <= hi) { const mid = (lo + hi) >> 1; if (starts[mid] <= h) { s = starts[mid]; lo = mid + 1; } else hi = mid - 1; }
    if (s < 0 || h >= ends(s)) return true;                         // not inside any object
    if (!insideString(text, s, h)) return true;
  }
  return false;
}

/** The file's own structure: objects run from after "N G obj" to their "endobj". */
function activeInStructure(text) {
  const starts = [];
  for (const m of text.matchAll(/\b\d+\s+\d+\s+obj\b/g)) starts.push(m.index + m[0].length);
  return activeName(text, starts, (s) => { const e = text.indexOf('endobj', s); return e < 0 ? text.length : e; });
}

// ── FTO-3.3: THE PDF CHECK SCANS THE FILE'S BYTES IN PLACE ──────────────────────────────────
// Until FTO-3.3 it turned the whole file into one string a character at a time, and a 10 MB PDF
// peaked at 360–384 MB in the entry Function (Cloudflare allows 128 MB an isolate; FTO-3.2's report).
// Now it never builds a whole-file string and never copies the file:
//   · "/Encrypt" and the streams are found by searching the bytes where they lie;
//   · the only strings are the STRUCTURE (the file with every stream's bytes cut out, as before), the
//     2,048 characters before each stream (its dictionary, as before), and each object stream's
//     text, a piece at a time (FTO-3.4, below);
//   · strings are made with String.fromCharCode over chunks, flat and one byte a character.
// It decides exactly as before, byte for byte the same rules: tests/ci/fifty-to-one-pdf-check.test.mjs
// runs this and the frozen FTO-3.2 check (tests/fifty-to-one/legacy/) on the same files and requires
// identical answers. The inflation budget is unchanged (LIMITS.pdfInflated, 64 MB in all).

/** Bytes to a string, one character a byte (as the old ascii() made them), without a char-by-char rope. */
function latin1(u8, from = 0, to = u8.length) {
  const parts = [];
  for (let i = from; i < to; i += 0x2000) parts.push(String.fromCharCode.apply(null, u8.subarray(i, Math.min(i + 0x2000, to))));
  return parts.join('');
}

/** Where `pat` (bytes) next starts in `b` at or after `from`, or -1. */
function bytesAt(b, pat, from) {
  const first = pat[0];
  for (let i = b.indexOf(first, from); i >= 0 && i <= b.length - pat.length; i = b.indexOf(first, i + 1)) {
    let k = 1;
    while (k < pat.length && b[i + k] === pat[k]) k++;
    if (k === pat.length) return i;
  }
  return -1;
}
const BYTES = (t) => Uint8Array.from(t, (c) => c.charCodeAt(0));
const ENCRYPT = BYTES('/Encrypt'), STREAM = BYTES('stream'), ENDSTREAM = BYTES('endstream');
// What \s matches in a string made one character a byte: tab, LF, VT, FF, CR, space, and NBSP (0xA0).
const isSpace = (c) => (c >= 9 && c <= 13) || c === 32 || c === 160;
const isDigit = (c) => c >= 48 && c <= 57;

/** /\/Encrypt\s*(\d+\s+\d+\s+R|<<)/ anywhere in the file, tested on the bytes. */
function encrypted(b) {
  for (let i = bytesAt(b, ENCRYPT, 0); i >= 0; i = bytesAt(b, ENCRYPT, i + 1)) {
    let k = i + ENCRYPT.length;
    while (k < b.length && isSpace(b[k])) k++;
    if (b[k] === 0x3c && b[k + 1] === 0x3c) return true;               // <<
    const run = (test) => { const s = k; while (k < b.length && test(b[k])) k++; return k > s; };
    if (run(isDigit) && run(isSpace) && run(isDigit) && run(isSpace) && b[k] === 0x52) return true; // n g R
  }
  return false;
}

// ── FTO-3.4: AN OBJECT STREAM IS READ IN PIECES ─────────────────────────────────────────────
// Until FTO-3.4 each object stream was inflated whole, made into one string and then checked, so the
// check's memory grew with what a stream unpacks to. Now it is inflated a piece at a time, and each
// piece is checked and let go. Between pieces it keeps a few small states, the pieces still needed
// (a name can be split across two), and the table of where the stream's objects start (four bytes
// an object). The rules are FTO-3.3's, unchanged:
//   · the header's numbers (Number() of each, all integers, at least two for each object) and any
//     refused name in the header, cut at /First as text.slice(0, first) cut it;
//   · each refused name judged from the start of the object that holds it, as insideString judged it
//     (strings, <hex> strings and comments), refused outside every object or past an object's end;
//   · /Type /Font anywhere.
// An object said to start inside the header (an offset that points back before /First) is judged
// from there, so then the stream is read a second time with the objects known from its start. The
// inflation budget is unchanged. tests/ci/fifty-to-one-pdf-check.test.mjs runs this and the frozen
// FTO-3.2 check on the same files, names and objects split across pieces included, and requires
// identical answers.

const NAME_START = /\/([^\s/<>[\]()%{}]+)/g;
const NAME_END = /[\s/<>[\]()%{}]/g;
const LONGEST_NAME = 39;                        // the longest refused name, every letter #xx-escaped
const isRefused = (raw) => raw.length > 0 && raw.length <= LONGEST_NAME
  && PDF_REFUSED.has(raw.replace(/#([0-9A-Fa-f]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16))));

/** NAME_TOKEN's matches over a text that arrives in pieces: hit(position) for each refused name. */
class NameScan {
  constructor(hit) { this.hit = hit; this.open = null; }        // a match that may go on: { at, raw, long }
  feed(t, base) {
    let i = 0;
    if (this.open) {
      NAME_END.lastIndex = 0;
      const m = NAME_END.exec(t);
      const end = m ? m.index : t.length;
      if (!this.open.long) {
        this.open.raw += t.slice(0, Math.min(end, LONGEST_NAME + 1));
        if (this.open.raw.length > LONGEST_NAME) this.open.long = true;
      }
      if (!m) return;
      this.close();
      i = end;
    }
    NAME_START.lastIndex = i;
    for (let m; (m = NAME_START.exec(t));) {
      if (m.index + m[0].length === t.length) {                    // it may go on into the next piece
        this.open = { at: base + m.index, raw: m[1].slice(0, LONGEST_NAME + 1), long: m[1].length > LONGEST_NAME };
        return;
      }
      if (isRefused(m[1])) this.hit(base + m.index);
    }
    if (t.length && t.charCodeAt(t.length - 1) === 0x2f) this.open = { at: base + t.length - 1, raw: '', long: false };
  }
  close() {
    const o = this.open;
    this.open = null;
    if (o && !o.long && isRefused(o.raw)) this.hit(o.at);
  }
}

/** /\/Type\s*\/Font\b/.test() over a text that arrives in pieces. */
const FONT_IN = /\/Type\s*\/Font(?=[^A-Za-z0-9_])/g;
const FONT_OPEN = /\/(?:T(?:y(?:p(?:e(?:\s*(?:\/(?:F(?:o(?:n(?:t)?)?)?)?)?)?)?)?)?)?$/g;   // a match that may go on
class FontScan {
  constructor() { this.found = false; this.s = 0; }   // 0 idle · 1–4 in "/Type" · 5 after it · 6–9 in "/Font" · 10 "/Font"
  feed(t) {
    if (this.found) return;
    let i = this.s ? this.step(t, 0, true) : 0;          // finish (or drop) a match begun in an earlier piece
    if (this.found || i >= t.length) return;
    FONT_IN.lastIndex = i;
    if (FONT_IN.test(t)) { this.found = true; return; }
    FONT_OPEN.lastIndex = i;
    const m = FONT_OPEN.exec(t);
    this.s = 0;
    if (m) this.step(t, m.index, false);
  }
  /** The match machine from i: until it falls idle (when `untilIdle`) or to the end. → where it stopped */
  step(t, i, untilIdle) {
    while (!this.found && i < t.length) {
      const c = t.charCodeAt(i), s = this.s;
      if (s === 0) { if (untilIdle) return i; if (c === 0x2f) this.s = 1; i++; continue; }
      if (s <= 4) {
        if (c === '/Type'.charCodeAt(s)) { this.s++; i++; } else this.s = 0;          // the character is read again
      } else if (s === 5) {
        if ((c >= 9 && c <= 13) || c === 32 || c === 160) i++;
        else if (c === 0x2f) { this.s = 6; i++; } else this.s = 0;
      } else if (s <= 9) {
        if (c === '/Font'.charCodeAt(s - 5)) { this.s++; i++; }
        else if (s === 6 && c === 0x54) { this.s = 2; i++; }                          // that "/" began "/T…"
        else this.s = 0;
      } else if ((c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95) this.s = 0;
      else this.found = true;
    }
    return i;
  }
  end() { if (this.s === 10) this.found = true; return this.found; }
}

/**
 * Number(token) for one token of an object stream's header, fed in pieces. A short token is given to
 * Number() itself; a long one is read as Number() reads it, keeping only what decides its value: the
 * sign, the first 800 significant digits and whether any later one is not zero (all that rounding
 * needs), where the point falls, and the exponent.
 */
export class HeaderNumber {
  constructor() { this.raw = ''; this.L = null; }
  feed(t) {
    if (!this.L) {
      this.raw += t;
      if (this.raw.length <= 64) return;
      this.L = { s: 'start', neg: false, base: 10, intLen: 0, zeros: 0, sig: '', sticky: false, digits: 0, exp: 0, expNeg: false, word: '' };
      t = this.raw; this.raw = '';
    }
    for (let i = 0; i < t.length && this.L.s !== 'bad'; i++) this.step(t.charCodeAt(i));
  }
  digit(c) {
    const L = this.L;
    L.digits++;
    if (!L.sig && c === 48) { L.zeros++; return; }
    if (L.sig.length < 800) L.sig += String.fromCharCode(c); else if (c !== 48) L.sticky = true;
  }
  step(c) {
    const L = this.L;
    const isDigit = c >= 48 && c <= 57;
    switch (L.s) {
      case 'start':
        if (c === 0x2b || c === 0x2d) { L.neg = c === 0x2d; L.s = 'sign'; return; }
        if (c === 0x30) { L.s = 'zero'; this.digit(c); L.intLen++; return; }
        return this.afterSign(c, isDigit);
      case 'sign': return this.afterSign(c, isDigit);
      case 'zero': {
        const p = c | 0x20;
        if (p === 0x78 || p === 0x6f || p === 0x62) { L.s = 'radix'; L.base = p === 0x78 ? 16 : p === 0x6f ? 8 : 2; L.digits = 0; L.zeros = 0; return; }
        L.s = 'int';
        return this.step(c);
      }
      case 'int':
        if (isDigit) { this.digit(c); L.intLen++; return; }
        if (c === 0x2e) { L.s = 'frac'; return; }
        if ((c | 0x20) === 0x65) { L.s = 'e'; return; }
        L.s = 'bad'; return;
      case 'dot':
        if (isDigit) { L.s = 'frac'; this.digit(c); return; }
        L.s = 'bad'; return;
      case 'frac':
        if (isDigit) { this.digit(c); return; }
        if ((c | 0x20) === 0x65) { L.s = 'e'; return; }
        L.s = 'bad'; return;
      case 'e':
        if (c === 0x2b || c === 0x2d) { L.expNeg = c === 0x2d; L.s = 'esign'; return; }
        // falls through
      case 'esign': case 'exp':
        if (isDigit) { L.s = 'exp'; L.exp = Math.min(L.exp * 10 + (c - 48), 1e9); return; }
        L.s = 'bad'; return;
      case 'word':
        L.word += String.fromCharCode(c);
        if (!'Infinity'.startsWith(L.word)) L.s = 'bad';
        return;
      case 'radix': {
        const p = c | 0x20;
        const v = isDigit ? c - 48 : p >= 97 && p <= 102 ? p - 87 : 99;
        if (v >= L.base) { L.s = 'bad'; return; }
        L.digits++;
        if (!L.sig && v === 0) return;
        if (L.sig.length < 1100) L.sig += String.fromCharCode(c); else L.sticky = true;
        return;
      }
      default:
    }
  }
  afterSign(c, isDigit) {
    const L = this.L;
    if (isDigit) { L.s = 'int'; this.digit(c); L.intLen++; return; }
    if (c === 0x2e) { L.s = 'dot'; return; }
    if (c === 0x49) { L.s = 'word'; L.word = 'I'; return; }
    L.s = 'bad';
  }
  value() {
    const L = this.L;
    if (!L) return Number(this.raw);
    switch (L.s) {
      case 'zero': case 'int': case 'frac': case 'exp': {
        if (!L.sig) return L.neg ? -0 : 0;
        const e = Math.max(-100000, Math.min(100000, L.intLen - L.zeros + (L.expNeg ? -L.exp : L.exp)));
        return Number(`${L.neg ? '-' : ''}0.${L.sig}${L.sticky ? '1' : ''}e${e}`);
      }
      case 'word': return L.word === 'Infinity' ? (L.neg ? -Infinity : Infinity) : NaN;
      case 'radix':
        if (!L.digits) return NaN;
        if (L.sticky) return Infinity;
        return L.sig ? Number(`0${L.base === 16 ? 'x' : L.base === 8 ? 'o' : 'b'}${L.sig}`) : 0;
      default: return NaN;
    }
  }
}

/**
 * Whether a position is inside a string, a <hex> string or a comment, read from the start of the
 * object that holds it: insideString(), run forward over the pieces from object start to object start.
 */
class Lexer {
  constructor(starts) {
    this.starts = starts;
    this.bi = 0;
    while (this.bi < starts.length && starts[this.bi] < 0) this.bi++;
    this.pos = this.bi < starts.length ? starts[this.bi] : Infinity;   // nothing before the first object is read
    this.mode = 0; this.depth = 0; this.esc = false;                   // 0 · 1 (string) · 2 <hex> · 3 % · 4 after "<"
    this.pieces = [];
  }
  add(t, base) { if (this.pos < base + t.length) this.pieces.push({ t, base }); }
  /**
   * After each piece: no refused name can come before `limit`. What lies before the last object start
   * at or before it can no longer matter, so the reading jumps there unread, and reads on from there
   * to `limit`. A stream of many small objects is barely read; nothing is kept for later.
   */
  settle(limit) {
    const st = this.starts;
    let k = this.bi;
    while (k < st.length && st[k] <= limit) k++;
    if (k > this.bi) { this.pos = st[k - 1]; this.bi = k; this.mode = 0; this.depth = 0; this.esc = false; }
    this.to(limit);
    while (this.pieces.length && this.pieces[0].base + this.pieces[0].t.length <= this.pos) this.pieces.shift();
  }
  boundaries() {
    const st = this.starts;
    while (this.bi < st.length && st[this.bi] <= this.pos) {
      if (st[this.bi] === this.pos) { this.mode = 0; this.depth = 0; this.esc = false; }
      this.bi++;
    }
  }
  to(target) {
    while (this.pos < target) {
      this.boundaries();
      const end = this.bi < this.starts.length ? Math.min(target, this.starts[this.bi]) : target;
      for (const p of this.pieces) {
        const a = Math.max(this.pos, p.base), b = Math.min(end, p.base + p.t.length);
        if (a < b) this.run(p.t, a - p.base, b - p.base);
      }
      this.pos = end;
    }
    this.boundaries();
    while (this.pieces.length && this.pieces[0].base + this.pieces[0].t.length <= this.pos) this.pieces.shift();
  }
  inside() { return this.mode !== 0; }
  run(t, i, end) {
    while (i < end) {
      switch (this.mode) {
        case 0: {
          LEX_SPECIAL.lastIndex = i;
          const m = LEX_SPECIAL.exec(t);
          if (!m || m.index >= end) return;
          const c = t.charCodeAt(m.index);
          i = m.index + 1;
          if (c === 0x28) { this.mode = 1; this.depth = 1; } else if (c === 0x3c) this.mode = 4; else this.mode = 3;
          break;
        }
        case 4:
          if (t.charCodeAt(i) === 0x3c) { this.mode = 0; i++; } else this.mode = 2;   // "<<", or a <hex> string
          break;
        case 2: {
          const k = t.indexOf('>', i);
          if (k < 0 || k >= end) return;
          this.mode = 0; i = k + 1;
          break;
        }
        case 3: {
          LEX_EOL.lastIndex = i;
          const m = LEX_EOL.exec(t);
          if (!m || m.index >= end) return;
          this.mode = 0; i = m.index;
          break;
        }
        default: {
          if (this.esc) { this.esc = false; i++; break; }
          LEX_STRING.lastIndex = i;
          const m = LEX_STRING.exec(t);
          if (!m || m.index >= end) return;
          const c = t.charCodeAt(m.index);
          i = m.index + 1;
          if (c === 0x5c) this.esc = true;
          else if (c === 0x28) this.depth++;
          else if (--this.depth === 0) this.mode = 0;
        }
      }
    }
  }
}
const LEX_SPECIAL = /[(<%]/g, LEX_EOL = /[\r\n]/g, LEX_STRING = /[\\()]/g;

/** Each piece of an object stream's text, inflated a piece at a time or cut from the file. */
async function eachPiece(body, flate, budget, take) {
  if (!flate) {
    for (let i = 0; i < body.length; i += 0x10000) take(latin1(body, i, Math.min(i + 0x10000, body.length)));
    return { size: body.length };
  }
  let total = 0;
  try {
    const reader = new Blob([body]).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > budget) { await reader.cancel(); return { error: 'too_large' }; }
      take(latin1(value));
    }
  } catch {
    // bytes after the end of the compressed data end the stream rather than spoil it (as inflate())
    if (!total) return { error: 'bad' };
  }
  return { size: total };
}

/** One object stream: { size, active, fonts } or { error: 'too_large' | 'bad' }. */
async function objectStream(body, dict, flate, budget) {
  const n = Number(/\/N\s+(\d+)/.exec(dict)?.[1]);
  const first = Number(/\/First\s+(\d+)/.exec(dict)?.[1]);
  const fonts = new FontScan();
  let active = !Number.isInteger(n) || !Number.isInteger(first);

  // the header
  const headNames = new NameScan(() => { active = true; });
  let tokens = 0, num = null, kept = 0;
  let starts = new Int32Array(Math.min(Number.isInteger(n) ? n : 0, 1024));
  const endNumber = () => {
    const v = num.value();
    num = null;
    if (!Number.isInteger(v)) active = true;
    if (tokens % 2 === 1 && (tokens - 1) / 2 < n && !active) {
      if (kept === starts.length) { const g = new Int32Array(Math.min(n, kept * 2)); g.set(starts); starts = g; }
      const s = first + v;
      starts[kept++] = s < 0 ? -1 : Math.min(s, 2 ** 30);
    }
    tokens++;
  };
  const SPACES = /[\t-\r  ]+/g;
  const header = (t, base) => {
    headNames.feed(t, base);
    let i = 0;
    SPACES.lastIndex = 0;
    for (let m; (m = SPACES.exec(t));) {
      if (m.index > i) (num ??= new HeaderNumber()).feed(t.slice(i, m.index));
      if (num) endNumber();
      i = m.index + m[0].length;
    }
    if (i < t.length) (num ??= new HeaderNumber()).feed(t.slice(i));
  };
  let known = false, fromZero = false;
  const endHeader = () => {
    known = true;
    headNames.close();
    if (num) endNumber();
    if (tokens === 0) tokens = 1;                                    // ''.split(/\s+/) is [''], and Number('') is 0
    if (tokens < n * 2) active = true;
    if (active) return;
    starts = starts.subarray(0, n).sort();
    fromZero = starts.some((s) => s >= 0 && s < first);
  };

  // the refused names, each judged from the start of the object that holds it
  let lexer = null, waiting = false;
  const judge = (h) => {
    if (active) return;
    if (!known || (fromZero && !lexer)) { waiting = true; return; }  // judged once the objects are known (below)
    let lo = 0, hi = starts.length - 1, idx = -1;
    while (lo <= hi) { const mid = (lo + hi) >> 1; if (starts[mid] <= h) { idx = mid; lo = mid + 1; } else hi = mid - 1; }
    if (idx < 0 || starts[idx] < 0) { active = true; return; }      // inside no object
    if (idx > 0 && starts[idx - 1] === starts[idx]) { active = true; return; }   // a twin start: that object ends where it begins
    lexer.to(h);
    if (!lexer.inside()) active = true;
  };

  const read = async (second) => {
    const names = new NameScan(judge);
    let pos = 0;
    const r = await eachPiece(body, flate, budget, (t) => {
      const base = pos;
      pos += t.length;
      if (!second && !fonts.found) fonts.feed(t);
      if (active) return;
      if (!known) {
        if (first > base) header(first >= pos ? t : t.slice(0, first - base), base);
        if (first <= pos) {
          endHeader();
          if (active) return;
          if (!fromZero) lexer = new Lexer(starts);
        }
      }
      lexer?.add(t, base);
      names.feed(t, base);
      if (lexer && !active) lexer.settle(names.open && !names.open.long ? names.open.at : pos);
    });
    if (!r.error) names.close();
    return r;
  };

  const r = await read(false);
  if (r.error) return r;
  if (!active && !known) {
    if (first > r.size) active = true;                               // the header runs past the end
    else endHeader();
  }
  if (!active && waiting) {
    if (!fromZero) active = true;                                    // a name before every object
    else { waiting = false; lexer = new Lexer(starts); const again = await read(true); if (again.error) return again; }
  }
  return { size: r.size, active, fonts: fonts.end() };
}

async function checkPdf(b) {
  // An encrypted PDF's objects cannot be read, so they cannot be checked; and a manuscript the
  // team cannot open is no entry. (Exporters write no encryption unless asked for a password.)
  if (encrypted(b)) return { ok: false, reason: 'encrypted' };
  let budget = LIMITS.pdfInflated;
  const skeleton = [];                                     // the structure: the file less every stream's bytes
  let fonts = false;                                       // FTO-3.1: a font anywhere means text can be read
  let from = 0;
  // as /stream\r?\n/g: "stream", then LF or CR LF; a miss moves on one byte
  for (let pos = 0; ;) {
    const at = bytesAt(b, STREAM, pos);
    if (at < 0) break;
    const nl = b[at + 6] === 0x0a ? 1 : (b[at + 6] === 0x0d && b[at + 7] === 0x0a ? 2 : 0);
    if (!nl) { pos = at + 1; continue; }
    const matchEnd = at + 6 + nl;
    if (at >= 3 && b[at - 3] === 0x65 && b[at - 2] === 0x6e && b[at - 1] === 0x64) { pos = matchEnd; continue; } // "endstream"
    const start = matchEnd;
    const end = bytesAt(b, ENDSTREAM, start);
    if (end < 0) break;
    skeleton.push(latin1(b, from, start));
    from = end;
    const head = latin1(b, Math.max(0, at - 2048), at);
    const dict = head.slice(head.lastIndexOf('<<'));
    if (/\/Type\s*\/ObjStm\b/.test(dict)) {
      let body = b.subarray(start, end);
      const len = /\/Length\s+(\d+)\b(?!\s+\d+\s+R)/.exec(dict);
      if (len && Number(len[1]) <= body.length) body = body.subarray(0, Number(len[1]));
      else { let stop = body.length; while (stop > 0 && (body[stop - 1] === 0x0a || body[stop - 1] === 0x0d)) stop--; body = body.subarray(0, stop); }
      let seen;
      if (/\/FlateDecode/.test(dict)) {
        seen = await objectStream(body, dict, true, budget);
        // An object stream that will not open is refused, not skipped: what cannot be read
        // cannot be checked.
        if (seen.error) return { ok: false, reason: seen.error === 'too_large' ? 'too_large_unpacked' : 'pdf_unreadable' };
        budget -= seen.size;
      } else if (/\/Filter/.test(dict)) {
        return { ok: false, reason: 'pdf_unreadable' };                  // an object stream we cannot open
      } else {
        seen = await objectStream(body, dict, false, Infinity);
      }
      if (seen.active) return { ok: false, reason: 'pdf_active_content' };
      if (seen.fonts) fonts = true;
    }
    pos = end + 9;
  }
  skeleton.push(latin1(b, from, b.length));
  const structure = skeleton.join('');
  if (activeInStructure(structure)) return { ok: false, reason: 'pdf_active_content' };
  if (!fonts && !/\/Type\s*\/Font\b/.test(structure)) return { ok: false, reason: 'no_text' };
  return { ok: true, kind: 'pdf', ext: 'pdf', contentType: PDF_TYPE };
}

// A password-protected .docx is not a ZIP: Word wraps it in an OLE container (the same signature as
// an old .doc) holding an "EncryptedPackage" stream. Its name, in UTF-16, tells the two apart.
const ENCRYPTED_PACKAGE = Array.from('EncryptedPackage').flatMap((c) => [c.charCodeAt(0), 0]);
function isEncryptedOoxml(b) {
  const lim = Math.min(b.length, 1024 * 1024) - ENCRYPTED_PACKAGE.length;
  for (let i = 0; i <= lim; i++) {
    let k = 0;
    while (k < ENCRYPTED_PACKAGE.length && b[i + k] === ENCRYPTED_PACKAGE[k]) k++;
    if (k === ENCRYPTED_PACKAGE.length) return true;
  }
  return false;
}

// The PDF header may sit anywhere in the first 1,024 bytes (ISO 32000), and readers accept that.
function pdfHeaderAt(b) {
  const lim = Math.min(b.length - 5, 1024);
  for (let i = 0; i <= lim; i++) if (b[i] === 0x25 && b[i + 1] === 0x50 && b[i + 2] === 0x44 && b[i + 3] === 0x46 && b[i + 4] === 0x2d) return i;
  return -1;
}

/**
 * The manuscript, judged by its bytes. Returns { ok: true, kind, ext, contentType } or
 * { ok: false, reason }. `declaredType` is what the browser said; when it names a type, it must
 * agree with the content. The stored contentType always comes from the content.
 */
export async function checkManuscript(bytes, declaredType = '') {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
  if (!b.length) return { ok: false, reason: 'empty' };
  if (b.length > LIMITS.manuscriptBytes) return { ok: false, reason: 'too_large' };
  return judgeContent(b, declaredType);
}

/** What the bytes are, whatever their size: checkManuscript's answer once a file is within the limit. */
async function judgeContent(b, declaredType = '') {
  let result;
  if (pdfHeaderAt(b) >= 0) result = await checkPdf(b);                                              // %PDF- (within 1 KB)
  else if (startsWith(b, [0x50, 0x4b, 0x03, 0x04])) result = await checkDocx(b);                   // PK..
  else if (startsWith(b, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) result = { ok: false, reason: isEncryptedOoxml(b) ? 'encrypted' : 'old_word_format' }; // .doc, or a password-protected .docx
  else result = { ok: false, reason: 'wrong_type' };
  if (result.ok && declaredType && declaredType !== result.contentType) return { ok: false, reason: 'type_mismatch' };
  return result;
}

// ── FTO-5: A FILE OVER 10 MB, ON THE FORM ONLY ─────────────────────────────────────────────
// Every one is refused. But a scan told only that it's too big is made smaller, sent again and refused
// again, because it's a scan. So the form reads a file of up to 100 MB and says so the first time.
// The entry Function never uses this: it refuses by size, as it always has.
export const OVERSIZE_READ_MAX = 100 * 1024 * 1024;

/** Why a file over the limit is refused: 'no_text' for one with no readable text, otherwise 'too_large'. `file` is a File or Blob. */
export async function oversizeReason(file) {
  if (file.size > OVERSIZE_READ_MAX) return 'too_large';
  try {
    const r = await judgeContent(new Uint8Array(await file.arrayBuffer()));
    return r.reason === 'no_text' ? 'no_text' : 'too_large';
  } catch {
    return 'too_large';
  }
}

/**
 * Every reason checkManuscript can give, and the message group it belongs to on the form
 * (app/lib/fiftyToOneCopy.js holds the words). Kept here so a new reason cannot go unworded:
 * tests/ci/fifty-to-one-entry.test.mjs checks every reason has a group.
 */
export const MANUSCRIPT_REASONS = Object.freeze({
  wrong_type: 'wrong_type',
  old_word_format: 'old_word_format',
  word_template: 'word_template',
  too_large: 'too_large',
  empty: 'empty',
  not_a_zip: 'unreadable', zip64: 'unreadable', too_many_parts: 'unreadable', too_large_unpacked: 'unreadable',
  not_a_docx: 'unreadable', pdf_unreadable: 'unreadable',
  encrypted: 'encrypted',
  type_mismatch: 'type_mismatch',
  macros: 'macros',
  embedded_object: 'embedded_object',
  remote_link: 'remote_link',
  pdf_active_content: 'pdf_active_content',
  no_text: 'no_text',   // FTO-3.1, ruling 5: a scanned PDF, or a Word file with next to no text
});

// ── FTO-2.4b: eligibility, and who sees names ──────────────────────────────────────────────
// The reasons an entry can be ineligible, in the order Ikenna approved (the form mock's header,
// 8 Dec 2026). "Other" needs a note. Marking an entry ineligible frees its place (F2); reopening
// entries after the latch stays by hand.
export const INELIGIBLE_REASONS = Object.freeze([
  ['not_first_novel', 'Not a first novel'],
  ['already_published', 'Already published, including self-published'],
  ['has_agent', 'The writer has an agent'],
  ['not_complete', 'Not complete'],
  ['not_adult_fiction', 'Not adult fiction'],
  ['not_english', 'Not written in English'],
  ['word_count', 'Outside 40,000–100,000 words'],
  ['name_in_manuscript', 'The writer’s name is in the manuscript or synopsis'],
  ['under_18', 'Under 18'],
  ['not_own_work', 'Not the writer’s own work'],
  ['second_entry', 'A second entry from the same writer'],
  ['other', 'Other, with a note'],
]);
export const ELIGIBILITY_STATUSES = Object.freeze(['pending', 'eligible', 'ineligible']);
export const NOTE_MAX = 500;

/** A change of eligibility, checked: { ok, value } or { ok: false, error }. */
export function checkEligibility({ status, reason = null, note = null } = {}) {
  if (!ELIGIBILITY_STATUSES.includes(status)) return { ok: false, error: 'status' };
  if (status !== 'ineligible') return { ok: true, value: { status, reason: null, note: null } };
  if (!INELIGIBLE_REASONS.some(([k]) => k === reason)) return { ok: false, error: 'reason' };
  const n = typeof note === 'string' ? note.trim() : '';
  if (n.length > NOTE_MAX || /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(n)) return { ok: false, error: 'note' };
  if (reason === 'other' && !n) return { ok: false, error: 'note_required' };
  return { ok: true, value: { status, reason, note: n || null } };
}

// The names keeper (Ikenna, 9 Dec 2026): ONE non-judging person who sees writers' names, granted
// and removed by a founder only. Stored by uid; her name and email are never written anywhere.
// Every grant, removal and view of names is logged by uid and time (fifty_to_one/access_log).
export const KEEPER_PATHS = Object.freeze({
  root: `${FTO_ROOT}/keepers`,
  keeper: (uid) => `${FTO_ROOT}/keepers/${uid}`,
  log: `${FTO_ROOT}/access_log`,
});
