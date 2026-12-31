// POSTS-1, ruling 109 — the publish panel and the edit page say Claude is sent the piece, "never your name or
// account". This runs the real endpoint for a new piece and for an edit, and reads the whole of what would leave for
// Anthropic (the address, the headers, the body): nothing of who wrote it is in it. A picture placed in a piece is
// stored under its writer's uid, so its address inside the piece is the one place the uid could ride along.
import { test, describe, before, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { onRequestPost } from '../../functions/api/open-pages/moderate.js';

const FB = 'https://db.example';
const WHO = { uid: 'posts1WriterUid0000000000001', name: 'Marisol Quillfeather', username: 'quillfeather_m', email: 'marisol.q@writer.example' };
const TOKEN = 'posts1-sign-in-token';
const PICTURE = `https://firebasestorage.googleapis.com/v0/b/x.appspot.com/o/open_pages%2F${WHO.uid}%2Finline-1-lamp.png?alt=media&token=t`;
const PIECE = `An invented piece about a lamp.\n\n![a lamp](${PICTURE})\n\nIt ends by the window.`;
let KEY, sent, stored, realFetch;
before(() => { KEY = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } }).privateKey; });
const json = (v, headers = {}) => new Response(JSON.stringify(v), { status: 200, headers });
beforeEach(() => {
  sent = []; stored = []; realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url); const method = init.method || 'GET';
    if (u.includes('oauth2.googleapis.com/token')) return json({ access_token: 'svc-token' });
    if (u.includes('identitytoolkit.googleapis.com')) return json({ users: [{ localId: WHO.uid, email: WHO.email, displayName: WHO.name }] });
    if (u.includes('api.anthropic.com')) {
      sent.push([u, JSON.stringify([...new Headers(init.headers)]), init.body]);
      return json({ content: [{ type: 'tool_use', name: 'moderate_post', input: { decision: 'pass', categories: [], reason: 'clean' } }] });
    }
    if (u.startsWith(`${FB}/users/`)) return json({ displayName: WHO.name, username: WHO.username, email: WHO.email });
    if (method !== 'GET') { stored.push(init.body); return json({}); }
    if (u.startsWith(`${FB}/open_pages/`)) return json({ title: 'Old', body: 'Old words.', genre: 'General', authorUid: WHO.uid, authorName: WHO.name, status: 'live', createdAt: 1 }, { ETag: 'p1' });
    return json(null, { ETag: 'e1' });
  };
});
afterEach(() => { globalThis.fetch = realFetch; });

const post = (body) => onRequestPost({
  env: { NEXT_PUBLIC_FIREBASE_API_KEY: 'k', FIREBASE_CLIENT_EMAIL: 'svc@example.iam.gserviceaccount.com', FIREBASE_PRIVATE_KEY: KEY, FIREBASE_DATABASE_URL: FB, ANTHROPIC_API_KEY: 'k' },
  request: new Request('https://site/api/open-pages/moderate', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${TOKEN}` }, body: JSON.stringify(body) }),
});

describe('ruling 109 · what Claude is sent never says whose piece it is', () => {
  for (const [name, extra] of [['a new piece', {}], ['an edit', { postId: 'posts1-piece' }]]) {
    test(name, async () => {
      const res = await post({ title: 'The Lamp', body: PIECE, genre: 'General', coverImage: PICTURE, ...extra });
      assert.equal((await res.json()).status, 'published');
      assert.equal(sent.length, 1);
      const all = sent[0].join('\n').toLowerCase();
      for (const [what, value] of Object.entries(WHO)) for (const part of [value, ...value.split(/[ @]/)]) assert.ok(!all.includes(part.toLowerCase()), `the request carries the writer’s ${what}`);
      assert.ok(!all.includes(TOKEN), 'or their sign-in');
      assert.deepEqual(Object.keys(JSON.parse(sent[0][2])).sort(), ['max_tokens', 'messages', 'model', 'system', 'tool_choice', 'tools'], 'no field for who is asking');
      // And it does carry the piece, all of it but the uid in the picture's address.
      const prompt = JSON.parse(sent[0][2]).messages[0].content;
      assert.ok(prompt.includes('The Lamp') && prompt.includes(PIECE.replace(WHO.uid, 'writer')));
      const bodies = stored.flatMap((b) => { const v = JSON.parse(b); return v.body ? [v] : Object.values(v); }).map((r) => r?.body).filter((b) => typeof b === 'string');
      assert.ok(bodies.length > 0 && bodies.every((b) => b === PIECE), 'the piece is stored as it was written, its picture’s address and all');
    });
  }
});
