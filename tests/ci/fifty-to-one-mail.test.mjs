// FTO-2.4a — the Fifty to One confirmation email (app/lib/fiftyToOneMail.js): part 4 of the
// approved mock, wording and all, with the entry's own details; safe for mail apps; a plain-text
// version alongside. Pure: no network.
//
//   node --test tests/ci/fifty-to-one-mail.test.mjs      (npm run test:ci)

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { composeConfirmation, subjectFor, MAIL_LINES, SITE, EMAIL_LOGOS } from '../../app/lib/fiftyToOneMail.js';
import IMAGES from '../../app/lib/fiftyToOneImages.json' with { type: 'json' };

const entry = {
  entryNo: 'F2O-004', title: 'The Long Road <i>&</i> "Home"', receivedAt: Date.UTC(2027, 0, 5, 9, 41),
  fileName: 'the-long-road.docx', size: Math.round(1.4 * 1024 * 1024), test: false,
};
const m = composeConfirmation(entry);

test('the subject, and "[Test]" first for a founder’s test entry', () => {
  assert.equal(m.subject, 'Your Fifty to One entry: F2O-004');
  assert.equal(subjectFor('T-001', true), '[Test] Your Fifty to One entry: T-001');
  assert.equal(composeConfirmation({ ...entry, entryNo: 'T-001', test: true }).subject, '[Test] Your Fifty to One entry: T-001');
});

test('the entry’s own details, in both versions, the writer’s words escaped in the HTML', () => {
  for (const s of ['F2O-004', 'Tuesday 5 January 2027, 09:41 London time', 'the-long-road.docx, 1.4 MB']) {
    assert.ok(m.html.includes(s), s);
    assert.ok(m.text.includes(s), s);
  }
  assert.ok(m.html.includes('The Long Road &lt;i&gt;&amp;&lt;/i&gt; &quot;Home&quot;'));
  assert.ok(!m.html.includes('<i>&</i>'));
  assert.ok(m.text.includes('TITLE: The Long Road <i>&</i> "Home"'));
});

test('none of the mock’s samples', () => {
  assert.ok(!/Adaeze|Nwosu|adaeze@example\.com|Harmattan|F2O-017/i.test(m.html + m.text));
});

test('the mock’s words, word for word', () => {
  for (const line of [MAIL_LINES.title, MAIL_LINES.thanks, MAIL_LINES.keep, MAIL_LINES.blind, MAIL_LINES.stored, MAIL_LINES.wishes, MAIL_LINES.team, MAIL_LINES.partners]) {
    assert.ok(m.html.includes(line), line);
    assert.ok(m.text.includes(line), line);
  }
  // FTO-2.7: "the rules" is a link to the rules page in the HTML; the words are unchanged
  assert.ok(m.text.includes(MAIL_LINES.next), 'the next line, in the text part');
  assert.ok(m.html.includes('check every entry against <a href="https://calvaryscribblings.co.uk/fifty-to-one/rules" style="color:#4A1A85">the rules</a>. If anything about yours needs attention'), 'the rules, linked');
  assert.equal(MAIL_LINES.next, 'Over the next few days we’ll check every entry against the rules. If anything about yours needs attention, we’ll write to you at this address.');
  // FTO-2.7 (Ikenna, 10 Dec 2026): the judges learn a finalist's name
  assert.equal(MAIL_LINES.blind, 'Entries are judged blind, so the judges don’t see your name unless your novel is a finalist. The longlist and shortlist are announced by title only, and writers are named with the five finalists.');
  assert.ok(!m.html.includes('never see your name') && !m.text.includes('never see your name'));
  assert.equal(MAIL_LINES.thanks, 'Thank you for entering Fifty to One. Your novel has arrived safely, and these are its details.');
  assert.equal(MAIL_LINES.stored, 'Your manuscript is stored privately. We delete every manuscript 30 days after the winner is announced, except the winner’s.');
  for (const d of ['Thursday 28 January', 'The longlist of 25', 'Thursday 25 February', 'The shortlist of ten', 'Thursday 25 March', 'Five finalists', 'Thursday 8 April', 'The winner']) assert.ok(m.html.includes(d) && m.text.includes(d), d);
  assert.ok(m.html.includes('You’re receiving this because you entered Fifty to One at'));
  assert.ok(m.html.includes('Questions? Reply to this email.'));
  for (const s of Object.values(MAIL_LINES).flat()) assert.ok(!s.includes("'"), s);
});

test('safe for mail apps: tables, inline styles, no style sheet, Georgia everywhere a web font is named', () => {
  assert.ok(!/<style[\s>]/i.test(m.html), 'no <style> block');
  assert.ok((m.html.match(/<table role="presentation"/g) || []).length >= 4);
  assert.ok(!/class=/.test(m.html), 'no classes to lose');
  for (const ff of m.html.matchAll(/font-family:([^;"]+)/g)) assert.match(ff[1], /Georgia/, ff[1]);
  assert.match(m.html, /<meta charset="utf-8">/);
});

test('the logos are PNGs from the live site, sized, with their names as alt text', () => {
  const imgs = [...m.html.matchAll(/<img [^>]+>/g)].map((x) => x[0]);
  assert.equal(imgs.length, 2);
  for (const [name, alt] of [['calvary-scribblings-logo', 'Calvary Scribblings'], ['linea-house-publishing-logo', 'Linea House Publishing']]) {
    const l = IMAGES.emailLogos[name];
    const tag = imgs.find((t) => t.includes(`${name}-email.png`));
    assert.ok(tag, name);
    assert.ok(tag.includes(`src="${SITE}/fifty-to-one-assets/${name}-email.png"`));
    assert.ok(tag.includes(`width="${l.shownWidth}"`) && tag.includes(`height="${l.shownHeight}"`));
    assert.ok(tag.includes(`alt="${alt}"`));
    assert.equal(l.height, l.shownHeight * 2, 'drawn at twice the size, for sharp screens');
    assert.deepEqual(EMAIL_LOGOS[name], { file: l.file, shownWidth: l.shownWidth, shownHeight: l.shownHeight }, 'the module agrees with the manifest');
  }
  assert.ok(!/\.webp/.test(m.html), 'never WebP in an email');
});

test('the plain text carries everything and no markup', () => {
  assert.ok(!/<[a-z]/i.test(m.text.replace(TITLE_IN_TEXT, '')));
  assert.ok(m.text.includes(`${SITE}/fifty-to-one`));
});
const TITLE_IN_TEXT = 'The Long Road <i>&</i> "Home"';
