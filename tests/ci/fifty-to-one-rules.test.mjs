// FTO-2.7 — the Fifty to One rules, the privacy note and the ineligibility email, against the mock
// Ikenna approved on 10 December 2026. Pure: no network.
//
//   · the rules' text is part 6's CHARACTER FOR CHARACTER (tests/fifty-to-one/rules-part6.txt), the one
//     change being 11.5's link; "Last updated" is RULES_VERSION's date
//   · every clause has its own anchor, unique; every mark lies on words already in its clause
//   · 6.4's 10 MB is the build's limit, and 11.5 links to the privacy note (the editorial chat's two checks)
//   · the privacy note is part 2's word for word (tests/fifty-to-one/privacy-part2.txt)
//   · the ineligibility email: part 4's words, and all twelve reasons as part 5 has them
// The built pages are held to the same text in tests/fifty-to-one/page.spec.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  RULES_SECTIONS, RULES_UPDATED, RULES_CHANGED, RULES_CHANGED_CLAUSES, CLAUSES, MARKS, PRIVACY_PATH, RULES_PATH, clauseId, clauseUrl, isClause, longDate, rulesAsText,
} from '../../app/lib/fiftyToOneRules.js';
import { PRIVACY_VERSION, PRIVACY_UPDATED, PRIVACY_SECTIONS, PRIVACY_INTRO, privacyAsText } from '../../app/lib/fiftyToOnePrivacy.js';
import { RULES_VERSION, LIMITS, INELIGIBLE_REASONS } from '../../app/lib/fiftyToOneEntry.js';
import { composeIneligible, reasonFor, reasonText, ineligibleSubject, INELIGIBLE_LINES, INELIGIBLE_MAIL } from '../../app/lib/fiftyToOneIneligible.js';

const PART6 = readFileSync(new URL('../fifty-to-one/rules-part6.txt', import.meta.url), 'utf8');
const PART2 = readFileSync(new URL('../fifty-to-one/privacy-part2.txt', import.meta.url), 'utf8');

test('the rules are part 6, character for character, with 11.5 linked and the date of going live', () => {
  const expected = PART6
    .replace('Last updated: 9 December 2026', `Last updated: ${RULES_UPDATED}`)
    .replace('[link to the privacy note]', 'calvaryscribblings.co.uk/fifty-to-one/privacy');
  assert.equal(rulesAsText(), expected);
  // and nothing else changed: only those two lines differ from the fixture
  const a = rulesAsText().split('\n'), b = PART6.split('\n');
  assert.equal(a.length, b.length);
  assert.deepEqual(a.map((l, i) => (l === b[i] ? null : i)).filter((i) => i !== null).map((i) => b[i].slice(0, 13)), ['Last updated:', '11.5 Our priv']);
});

test('“Last updated” and RULES_VERSION move together: a London date, YYYY-MM-DD', () => {
  assert.match(RULES_VERSION, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(RULES_UPDATED, longDate(RULES_VERSION));
  assert.equal(longDate('2026-12-10'), '10 December 2026');
  assert.equal(longDate('2027-01-05'), '5 January 2027');
});

test('the privacy note keeps its own date (SHARE-1: 28 December); the rules are never older', () => {
  assert.equal(PRIVACY_VERSION, '2026-12-28');
  assert.equal(PRIVACY_UPDATED, '28 December 2026');
  assert.ok(RULES_VERSION >= PRIVACY_VERSION);
});

test('FTO-5: 4.1, 4.3 and 7.2 as ruled, and “What changed” names each clause once', () => {
  const byN = Object.fromEntries(RULES_SECTIONS.flatMap((s) => s.clauses).map((c) => [c.n, c]));
  assert.equal(byN['4.1'].items[1], 'unpublished: not published in print, as an ebook or online, in any language — self-publishing included');
  assert.equal(byN['4.3'].text, 'Your own work means the writing is yours. If you wrote your novel in another language, your own translation of it into English counts as your own work. Using AI as an assistant — for research, say, or to check spelling and grammar — is fine. A novel written by AI is not eligible.');
  assert.ok(byN['7.2'].text.startsWith('We may check eligibility at any stage, and may ask a finalist for proof of age and identity, and for dated drafts or notes of the novel. An entry found to break these rules is removed'));
  assert.equal(RULES_CHANGED, 'What changed: 4.1 and 4.3 now cover a novel first written in another language, and 7.2 lets us ask a finalist for dated drafts or notes.');
  assert.deepEqual(RULES_CHANGED.match(/\d+\.\d+/g), [...RULES_CHANGED_CLAUSES]);
  for (const n of RULES_CHANGED_CLAUSES) assert.ok(isClause(n), n);
});

test('12 sections and 54 clauses, each with its own anchor, unique, as the mock’s (#c-4-1)', () => {
  assert.equal(RULES_SECTIONS.length, 12);
  assert.equal(CLAUSES.length, 54);
  const ids = CLAUSES.map(clauseId);
  assert.equal(new Set(ids).size, ids.length);
  for (const id of ids) assert.match(id, /^c-\d{1,2}-\d$/);
  assert.equal(clauseId('4.1'), 'c-4-1');
  assert.equal(clauseUrl('11.3'), 'https://calvaryscribblings.co.uk/fifty-to-one/rules#c-11-3');
  // the lists, as the editorial chat asked: 4.1, 6.3, 6.6 and 9.1
  const lists = RULES_SECTIONS.flatMap((s) => s.clauses).filter((c) => c.items).map((c) => `${c.n}:${c.items.length}`);
  assert.deepEqual(lists, ['4.1:5', '6.3:8', '6.6:7', '9.1:6']);
});

test('every mark lies on words already in its clause, so marking never changes the text', () => {
  const byN = Object.fromEntries(RULES_SECTIONS.flatMap((s) => s.clauses).map((c) => [c.n, c]));
  for (const [n, m] of Object.entries(MARKS)) {
    assert.ok(byN[n], n);
    for (const [words, href] of m.links || []) {
      assert.ok(byN[n].text.includes(words), `${n}: ${words}`);
      if (href.startsWith('#')) assert.ok(CLAUSES.map(clauseId).includes(href.slice(1)), href);
    }
    if (m.lead) assert.ok(byN[n].text.startsWith(m.lead), `${n} lead`);
    if (m.itemLead) for (const i of byN[n].items) assert.ok(i.includes(m.itemLead), `${n} item`);
  }
});

test('the editorial chat’s two checks: 6.4’s 10 MB is the build’s limit; 11.5 links to the privacy note', () => {
  const c64 = RULES_SECTIONS[5].clauses.find((c) => c.n === '6.4');
  assert.match(c64.text, /of up to 10 MB\./);
  assert.equal(LIMITS.manuscriptBytes, 10 * 1024 * 1024);
  assert.deepEqual(MARKS['11.5'].links, [['calvaryscribblings.co.uk/fifty-to-one/privacy', PRIVACY_PATH]]);
  assert.equal(PRIVACY_PATH, '/fifty-to-one/privacy');
  assert.equal(RULES_PATH, '/fifty-to-one/rules');
});

test('the privacy note is part 2, word for word', () => {
  assert.equal(privacyAsText(), PART2.replace('Last updated: [the day it goes live]', `Last updated: ${PRIVACY_UPDATED}`));
  assert.deepEqual(PRIVACY_SECTIONS.map((s) => s.title), ['Who we are', 'What we keep', 'Why we keep it', 'Who sees what', 'Who helps us', 'How long we keep it', 'Your rights', 'Changes to this note']);
  for (const s of [PRIVACY_INTRO, ...PRIVACY_SECTIONS]) for (const [w] of s.links || []) assert.ok(s.text.includes(w), w);
  const rights = PRIVACY_SECTIONS.find((s) => s.title === 'Your rights');
  assert.ok(rights.links.some(([w, h]) => w === '11.3' && h === '/fifty-to-one/rules#c-11-3'));
  assert.ok(isClause('11.3'));
});

test('house style holds: no straight quotes anywhere in the rules, the note or the email', () => {
  const all = [rulesAsText(), privacyAsText(), ...Object.values(INELIGIBLE_MAIL).flat(), ...Object.values(INELIGIBLE_LINES).map((l) => l[0])].join('\n');
  assert.ok(!/["']/.test(all));
});

// ── the ineligibility email (parts 4 and 5) ─────────────────────────────────────────────────
// Part 5, as the writer reads each reason: a second transcription, independent of the module.
const PART5 = {
  not_first_novel: 'You’ve had a novel published before (rule 3.2).',
  already_published: 'Your novel has already been published, whether in print, as an ebook or online (rule 4.1).',
  has_agent: 'You have a literary agent (rule 3.3).',
  not_complete: 'Your manuscript isn’t the complete novel (rules 4.1 and 6.4).',
  not_adult_fiction: 'Your novel isn’t adult fiction (rule 4.1).',
  not_english: 'Your novel isn’t written in English (rule 4.1).',
  word_count: 'Your novel isn’t between 40,000 and 100,000 words long (rule 4.1).',
  name_in_manuscript: 'Your name appears in your manuscript or your synopsis, and entries are judged blind (rule 6.5).',
  under_18: 'You’re under 18 (rule 3.1).',
  not_own_work: 'Your novel isn’t your own work as the rules define it (rules 4.1 and 4.3).',
  second_entry: 'You’ve already entered a novel, and each writer may enter only one (rules 3.5 and 6.2).',
};

test('all twelve reasons, as part 5 has them, each rule a link to its clause', () => {
  assert.deepEqual(INELIGIBLE_REASONS.map(([k]) => k).filter((k) => k !== 'other').sort(), Object.keys(PART5).sort());
  for (const [reason, words] of Object.entries(PART5)) {
    const r = reasonFor({ reason });
    assert.equal(reasonText(r), words, reason);
    const m = composeIneligible({ entryNo: 'F2O-001', title: 'An Invented Title', reason });
    assert.ok(m.text.includes(`THE REASON: ${words}`), reason);
    for (const n of r.rules) {
      assert.ok(isClause(n), n);
      assert.ok(m.html.includes(`<a href="${clauseUrl(n)}" style="color:#4A1A85">${n}</a>`), `${reason} ${n}`);
    }
  }
  // the twelfth: Other — the note word for word, then the rule chosen
  const other = reasonFor({ reason: 'other', note: 'Your synopsis runs to 900 words', rule: '6.3' });
  assert.equal(reasonText(other), 'Your synopsis runs to 900 words (rule 6.3).');
  const m = composeIneligible({ entryNo: 'F2O-002', title: 'T', reason: 'other', note: 'A <note> & “quotes”', rule: '4.2' });
  assert.ok(m.html.includes(`A &lt;note&gt; &amp; “quotes” (rule <a href="${clauseUrl('4.2')}"`));
  assert.equal(reasonFor({ reason: 'other', note: 'x', rule: '13.1' }).error, 'rule');
  assert.equal(reasonFor({ reason: 'other', note: '  ', rule: '4.1' }).error, 'note');
  assert.equal(reasonFor({ reason: 'nonsense' }).error, 'reason');
  assert.throws(() => composeIneligible({ entryNo: 'F2O-003', title: 'T', reason: 'other', note: 'n' }));
});

test('part 4’s words, the subject, and “[Test]” for a test entry', () => {
  assert.equal(ineligibleSubject('F2O-017'), 'About your Fifty to One entry: F2O-017');
  assert.equal(ineligibleSubject('T-003', true), '[Test] About your Fifty to One entry: T-003');
  const m = composeIneligible({ entryNo: 'T-003', title: 'A <b>Title</b>', reason: 'word_count', test: true });
  assert.equal(m.subject, '[Test] About your Fifty to One entry: T-003');
  assert.ok(m.html.includes('A &lt;b&gt;Title&lt;/b&gt;'), 'the title is escaped');
  const P4 = [
    'Your entry can’t go forward.',
    'Thank you for entering Fifty to One. We’ve checked your entry against the rules, and we’re sorry to tell you it isn’t eligible, so it won’t go to the judges.',
    'If you think we’ve made a mistake, reply to this email and tell us why, and we’ll look at your entry again.',
    'Your manuscript and synopsis stay in private storage until we delete every manuscript on Saturday 8 May 2027. If you’d like yours deleted sooner, reply to this email and we’ll delete it straight away.',
    'Thank you again for entering, and we hope you’ll keep writing.',
    'With best wishes,', 'The Fifty to One team', 'Calvary Scribblings and Linea House Publishing',
    'ENTRY NUMBER', 'TITLE', 'THE REASON',
  ];
  for (const line of P4) { assert.ok(m.html.includes(line), line); assert.ok(m.text.includes(line), line); }
  assert.ok(m.html.includes('You’re receiving this because you entered Fifty to One at'));
  assert.ok(!/<style[\s>]/i.test(m.html) && !/class=/.test(m.html));
  for (const ff of m.html.matchAll(/font-family:([^;"]+)/g)) assert.match(ff[1], /Georgia/);
  // the mock's samples never ship
  for (const s of [m.html, m.text]) assert.ok(!s.includes('Harmattan') && !s.includes('F2O-017'));
});
