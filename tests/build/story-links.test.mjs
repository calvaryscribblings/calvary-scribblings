// MKT-1 — in the BUILT site, every story page names its clean address as canonical, and its search
// description and pasted-link words are app/lib/storyMeta.js's. Reads out/ (or STORY_OUT) and nothing
// else, so it holds for whatever catalogue the build was made from.
//
//   node --test tests/build/story-links.test.mjs      after `npm run build`
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const DIR = join(process.env.STORY_OUT || 'out', 'stories');
const text = (s) => s.replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const at = (html, re) => { const m = [...html.matchAll(re)].map((x) => text(x[1])); return m.length === 1 ? m[0] : `${m.length} of them`; };

test('canonical, description and card on every story page', { skip: existsSync(DIR) ? false : 'no build in out/' }, (t) => {
  const pages = readdirSync(DIR).filter((f) => f.endsWith('.html'));
  assert.ok(pages.length > 0, 'story pages in the build');
  let quoted = 0;
  for (const f of pages) {
    const html = readFileSync(join(DIR, f), 'utf8'), slug = f.slice(0, -5);
    assert.equal(at(html, /<link rel="canonical" href="([^"]*)"/g), `https://calvaryscribblings.co.uk/stories/${slug}`, 'canonical');
    const d = at(html, /<meta name="description" content="([^"]*)"/g), og = at(html, /<meta property="og:description" content="([^"]*)"/g), tw = at(html, /<meta name="twitter:description" content="([^"]*)"/g);
    assert.equal(og, tw);
    if (/^[‘“"'«]|[”"»] By /.test(og)) { quoted++; assert.ok(/ on Calvary Scribblings\.$/.test(d) && d.startsWith(og.slice(0, og.lastIndexOf(' By '))), 'the quote leads both'); }
    else assert.ok(/^By .+ · .+ · Calvary Scribblings$/.test(d) && d.startsWith(og), 'no trailer quote keeps today’s words');
  }
  t.diagnostic(`${pages.length} story pages: ${quoted} with a trailer quote, ${pages.length - quoted} without`);
});
