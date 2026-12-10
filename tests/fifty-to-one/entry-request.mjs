// FTO-3.4 — one entry request, in the format the entry Function under test accepts: the FTO-3.4 body
// (encodeEntryBody, one copy of the file) when app/lib/fiftyToOneEntry.js has it, else the multipart
// form FTO-2.3 to FTO-3.3 used. The measuring tools use this, so "before" (a clean copy of an older
// commit) and "after" measure each its own format.
import * as entryLib from '../../app/lib/fiftyToOneEntry.js';

export function entryRequest({ idToken, fields, bytes, name, type, url = 'https://x.test/api/fifty-to-one/enter' }) {
  const headers = { authorization: `Bearer ${idToken}` };
  if (typeof entryLib.encodeEntryBody === 'function') {
    const body = entryLib.encodeEntryBody({ fields, file: { name, type } }, bytes);
    return new Request(url, { method: 'POST', headers: { ...headers, 'content-type': entryLib.ENTRY_BODY_TYPE, 'content-length': String(body.size) }, body, duplex: 'half' });
  }
  const form = new FormData();
  form.set('entry', JSON.stringify(fields));
  form.set('manuscript', new File([bytes], name, { type }));
  return new Request(url, { method: 'POST', headers, body: form });
}

/** FTO-3.4: an entry's body as the page sends it (no file part when `bytes` is null). Its type is the Request's Content-Type. */
export const entryBlob = (fields, bytes, name = 'novel.docx', type = '') => entryLib.encodeEntryBody({ fields, file: bytes ? { name, type } : null }, bytes);

/**
 * The same request with its body as a network delivers it: a byte stream, read straight into the
 * reader's buffer when it asks for one (as Cloudflare's runtime reads a request body), else in
 * 64 KB pieces.
 */
export function entryRequestStreamed({ idToken, fields, bytes, name, type, url = 'https://x.test/api/fifty-to-one/enter' }) {
  const head = new TextEncoder().encode(`${JSON.stringify({ entry: fields, file: { name, type } })}\n`);
  const total = head.length + bytes.length;
  const at = (i) => (i < head.length ? head[i] : bytes[i - head.length]);
  let pos = 0;
  const body = new ReadableStream({
    type: 'bytes',
    autoAllocateChunkSize: 65536,
    pull(c) {
      const req = c.byobRequest;
      const view = req.view;
      const n = Math.min(view.byteLength, total - pos, 65536);
      if (pos < head.length) { for (let i = 0; i < n; i++) view[i] = at(pos + i); }
      else view.set(bytes.subarray(pos - head.length, pos - head.length + n));
      pos += n;
      req.respond(n);
      if (pos >= total) c.close();
    },
  });
  return new Request(url, { method: 'POST', headers: { authorization: `Bearer ${idToken}`, 'content-type': entryLib.ENTRY_BODY_TYPE, 'content-length': String(total) }, body, duplex: 'half' });
}
