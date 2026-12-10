// FTO-3.5 — the judges' emails (app/lib/fiftyToOneJudgeMail.js): every subject, heading and line pinned
// to the mock Ikenna approved on 10 Dec 2026, word for word; the numbers rule; entries by number only;
// and when each goes (planJudgeMail), clock and all. Pure: no network.
//
//   node --test tests/ci/fifty-to-one-judge-mail.test.mjs      (npm run test:ci)

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  composeJudgeMail, planJudgeMail, reminderFor, lastRemindedAt, inWords, headCount, listOf, entryNo,
  JUDGE_LINES, JUDGE_SUBJECTS, DERIVED_LINES, ROOM_URL, WINDOW_MS,
} from '../../app/lib/fiftyToOneJudgeMail.js';
import { DUE, dueOf, ROUND_ONE_DEADLINE_MS } from '../../app/lib/fiftyToOneRounds.js';
import { londonWallToUtcMs } from '../../app/lib/londonTime.js';

const NIGERIA = 'If you’re in Nigeria, that’s 00:59 the next morning.';
const FOOTER = 'You’re receiving this because you’re a Fifty to One judge. Questions? Reply to this email.';
const unescape = (s) => s.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
/** The HTML's words, tags gone, entities read, spaces collapsed: what a reader sees. */
const seen = (html) => unescape(html.replace(/<head>[\s\S]*?<\/head>/, '').replace(/<\/?span[^>]*>/g, '').replace(/<[^>]+>/g, ' ')).replace(/&times;/g, '×').replace(/&middot;/g, '·').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');
/** Both versions say it. */
function says(m, line) {
  assert.ok(seen(m.html).includes(line), `HTML: ${line}`);
  assert.ok(m.text.includes(line), `text: ${line}`);
}
const items = (n, due = DUE.round, kind = 'first', from = 1) => Array.from({ length: n }, (_, i) => ({ no: `F2O-${String(from + i).padStart(3, '0')}`, kind, due }));

test('the welcome: the mock’s part 1, word for word; given access after round one opened, no OPENS row and no "until then" line', () => {
  const m = composeJudgeMail('welcome', { opened: false });
  assert.equal(m.subject, 'You’re a Fifty to One judge');
  for (const l of ['FIFTY TO ONE · JUDGING', 'Your judging room is ready.',
    'Thank you for judging Fifty to One. Your Calvary account can now open the judging room, where you’ll read and score your entries.',
    'THE JUDGING ROOM', 'calvaryscribblings.co.uk/fifty-to-one/judging', 'SIGN IN WITH', 'The Calvary account for this email address',
    'ROUND ONE OPENS', 'Friday 15 January 2027',
    'The room stays empty until then. We’ll email you as soon as your entries are ready to read.',
    'Everything in the room is confidential, as rule 8.8 says, and the judges’ guide we sent you walks through every step.',
    'OPEN THE JUDGING ROOM', 'With thanks,', 'The Fifty to One team', 'Calvary Scribblings and Linea House Publishing', FOOTER]) says(m, l);
  assert.ok(m.html.includes(`href="${ROOM_URL}"`));
  const late = composeJudgeMail('welcome', { opened: true });
  for (const gone of ['ROUND ONE OPENS', 'Friday 15 January 2027', 'The room stays empty until then.']) {
    assert.ok(!late.html.includes(gone) && !late.text.includes(gone), gone);
  }
  says(late, 'Everything in the room is confidential, as rule 8.8 says, and the judges’ guide we sent you walks through every step.');
});

test('round one is open: part 2, with the judge’s own count in figures; due Sunday 24 January with the Nigeria line', () => {
  const m = composeJudgeMail('open', { count: 20 });
  assert.equal(m.subject, 'Fifty to One: your round-one entries are ready');
  for (const l of ['FIFTY TO ONE · ROUND ONE', 'Your entries are ready to read.',
    'Round one of Fifty to One is open. For each entry in your pile, read the synopsis and the first 5,000 words, then score it out of ten against one question: how much do I want to read the rest of this book?',
    'YOUR PILE', '20 entries', 'SCORES DUE', 'Sunday 24 January, 23:59 London time', NIGERIA,
    'Every entry reaches you without its writer’s name. If you recognise one — a writer you know, or a book you’ve edited or seen before — press ‘I recognise this entry’ before you score it, and another judge will read it in your place.',
    'OPEN THE JUDGING ROOM', FOOTER]) says(m, l);
  says(composeJudgeMail('open', { count: 1 }), '1 entry');
  assert.equal(composeJudgeMail('open', { count: 17 }).text.includes('17 entries'), true);
});

test('an entry added: a third reading (part 3), a tie reading, from another pile, and several at once (part 6), each due on its ruled day', () => {
  const third = composeJudgeMail('added', { kind: 'third', nos: ['F2O-017'], due: DUE.later });
  assert.equal(third.subject, 'Fifty to One: a third reading for you (F2O-017)');
  for (const l of ['A third reading for you.',
    'The first two scores for F2O-017 were five or more points apart, so it needs a third reading (rule 8.3). You’ll find it at the top of your pile, marked in gold.',
    'ENTRY', 'F2O-017', 'DUE', 'Tuesday 26 January, 23:59 London time', NIGERIA,
    'The first two scores stay sealed, so read it just as you would any other.', 'OPEN THE JUDGING ROOM']) says(third, l);

  const tie = composeJudgeMail('added', { kind: 'tie', nos: ['F2O-038'], due: DUE.tie });
  assert.equal(tie.subject, 'Fifty to One: a third reading for you (F2O-038)');
  for (const l of ['A third reading for you.', 'F2O-038 needs a third reading (rule 8.3). You’ll find it at the top of your pile.', 'Wednesday 27 January, 23:59 London time', NIGERIA]) says(tie, l);

  const moved = composeJudgeMail('added', { kind: 'moved', nos: ['F2O-029'], due: DUE.round });
  assert.equal(moved.subject, 'Fifty to One: an entry for your pile (F2O-029)');
  for (const l of ['One more entry for you.', 'F2O-029 has come to you from another judge’s pile, so it’s yours to read and score.', 'Sunday 24 January, 23:59 London time', NIGERIA]) says(moved, l);
  assert.ok(!moved.text.includes('stay sealed'), 'no sealed scores to speak of on an entry from another pile');

  const many = composeJudgeMail('added', { kind: 'moved', nos: ['F2O-004', 'F2O-019', 'F2O-033'], due: DUE.later });
  assert.equal(many.subject, 'Fifty to One: three entries for your pile');
  for (const l of ['Three more entries for you.', 'F2O-004, F2O-019 and F2O-033 have come to you from another judge’s pile.', 'Tuesday 26 January, 23:59 London time']) says(many, l);
  assert.ok(!many.text.includes('F2O-019, and'), 'no comma before "and"');
});

test('FTO-3.5b ruling d: several third readings reaching a judge together, tie readings or not', () => {
  for (const kinds of [['tie', 'tie'], ['third', 'tie'], ['third', 'third']]) {
    const m = composeJudgeMail('added', { kind: 'reading', items: [{ no: 'F2O-038', kind: kinds[0], due: kinds[0] === 'tie' ? DUE.tie : DUE.later }, { no: 'F2O-040', kind: kinds[1], due: DUE.tie }] });
    assert.equal(m.subject, 'Fifty to One: two third readings for you');
    for (const l of ['Two third readings for you.',
      'F2O-038 and F2O-040 need a third reading (rule 8.3). You’ll find them at the top of your pile.',
      'Their first two scores stay sealed, so read them just as you would any others.', NIGERIA]) says(m, l);
    assert.ok(!m.text.includes('so read it just as you would any other.'));
  }
  const three = composeJudgeMail('added', { kind: 'reading', items: ['F2O-038', 'F2O-040', 'F2O-041'].map((no) => ({ no, kind: 'tie', due: DUE.tie })) });
  assert.equal(three.subject, 'Fifty to One: three third readings for you');
  says(three, 'Three third readings for you.');
  says(three, 'F2O-038, F2O-040 and F2O-041 need a third reading (rule 8.3). You’ll find them at the top of your pile.');
  // a single third reading that came by hand-over keeps the third reading's own email
  const single = composeJudgeMail('added', { kind: 'reading', items: [{ no: 'F2O-017', kind: 'third', due: DUE.later }] });
  assert.equal(single.subject, 'Fifty to One: a third reading for you (F2O-017)');
  says(single, 'The first two scores stay sealed, so read it just as you would any other.');
});

test('the reminder: part 4, "one left" and "a third reading not yet scored" from part 6; one to ten in words, 11 up in figures', () => {
  const m = composeJudgeMail('remind', { items: items(6), of: 20 });
  assert.equal(m.subject, 'Fifty to One: six entries still to score');
  for (const l of ['FIFTY TO ONE · ROUND ONE', 'Six entries still to score.',
    'A reminder that round one’s scores are due soon. You’ve scored 14 of your 20 entries — thank you — and six are still to go.',
    'STILL TO SCORE', '6 of 20', 'SCORES DUE', 'Sunday 24 January, 23:59 London time', NIGERIA,
    'If you can’t finish in time, reply to this email and let us know.', 'OPEN THE JUDGING ROOM']) says(m, l);

  const one = composeJudgeMail('remind', { items: items(1), of: 20 });
  assert.equal(one.subject, 'Fifty to One: one entry still to score');
  // FTO-3.5b ruling b: one left opens with the reminder's own sentence
  for (const l of ['One entry still to score.', 'A reminder that round one’s scores are due soon. You’ve scored 19 of your 20 entries — thank you — and one is still to go.', '1 of 20']) says(one, l);

  const t = composeJudgeMail('remind', { items: [{ no: 'F2O-017', kind: 'third', due: DUE.later }], of: 21 });
  assert.equal(t.subject, 'Fifty to One: your third reading is due');
  for (const l of ['Your third reading is due.', 'A reminder that your third reading of F2O-017 is still to score.', 'Tuesday 26 January, 23:59 London time', NIGERIA]) says(t, l);

  const big = composeJudgeMail('remind', { items: items(12), of: 20 });
  assert.equal(big.subject, 'Fifty to One: 12 entries still to score');
  // FTO-3.5b ruling c: a count at the start of a heading is spelled out; 11 up stays in figures mid-sentence and in the box
  says(big, 'Twelve entries still to score.');
  assert.ok(!big.text.includes('\n12 entries still to score.'));
  says(big, 'A reminder that round one’s scores are due soon. You’ve scored eight of your 20 entries — thank you — and 12 are still to go.');
  says(big, '12 of 20');
  const fourteen = composeJudgeMail('remind', { items: items(14), of: 20 });
  says(fourteen, 'Fourteen entries still to score.');
  assert.equal(fourteen.subject, 'Fifty to One: 14 entries still to score');
  // FTO-3.5b ruling a: none scored yet, their own count
  const none = composeJudgeMail('remind', { items: items(20), of: 20 });
  for (const l of ['Twenty entries still to score.', 'A reminder that round one’s scores are due soon. All 20 of your entries are still to go.', '20 of 20']) says(none, l);
  assert.ok(!/scored none|scored 0/.test(none.text + none.html));
  says(composeJudgeMail('remind', { items: items(6), of: 6 }), 'A reminder that round one’s scores are due soon. All six of your entries are still to go.');
  says(composeJudgeMail('remind', { items: items(10), of: 10 }), 'Ten entries still to score.');
  // ruling b: every reminder about round-one entries opens the same way; the third reading's keeps its own line
  for (const m of [one, big, fourteen, none, composeJudgeMail('remind', { items: items(3), of: 20 })]) {
    assert.ok(m.text.split('\n')[4].startsWith('A reminder that round one’s scores are due soon. '), m.subject);
  }

  // several due dates, each with its own entries
  const mixed = composeJudgeMail('remind', { items: [...items(2), { no: 'F2O-040', kind: 'third', due: DUE.later }], of: 21 });
  for (const l of ['3 of 21', 'F2O-001 and F2O-002', 'Sunday 24 January, 23:59 London time', 'F2O-040', 'Tuesday 26 January, 23:59 London time']) says(mixed, l);
  assert.equal(mixed.text.split(NIGERIA).length - 1, 2, 'the Nigeria line under every due time');
});

test('round one is closed: part 5, its dates, no button', () => {
  const m = composeJudgeMail('closed');
  assert.equal(m.subject, 'Fifty to One: round one is closed — thank you');
  for (const l of ['Round one is closed.', 'Every score is in, and round one is closed. Thank you.',
    'Thursday 28 January · The longlist of 25 is announced', 'Friday 29 January · Round two opens', 'Thursday 18 February · Round-two scores are due',
    'In round two, all five judges read the synopsis and the first 15,000 words of every longlisted novel. We’ll email you when your round-two pile is ready.', FOOTER]) says(m, l);
  assert.ok(!m.html.includes('OPEN THE JUDGING ROOM') && !m.text.includes('OPEN THE JUDGING ROOM'));
});

test('the test round: "[Test] " first in every subject, and the room’s link opens the test round', () => {
  const all = [['welcome', { opened: false }], ['open', { count: 3 }], ['added', { kind: 'tie', nos: ['T-002'], due: DUE.tie }], ['remind', { items: [{ no: 'T-001', kind: 'first', due: DUE.round }], of: 2 }], ['closed', {}]];
  for (const [k, d] of all) {
    const real = composeJudgeMail(k, d);
    const t = composeJudgeMail(k, d, { test: true });
    assert.equal(t.subject, `[Test] ${real.subject}`);
    if (k !== 'closed') assert.ok(t.html.includes(`href="${ROOM_URL}?test=1"`) && t.text.includes(`${ROOM_URL}?test=1`), k);
  }
});

test('entries by number only (ruling 4): anything but an entry number throws, and nothing else from the data reaches an email', () => {
  for (const bad of ['The Long Road', 'F2O-17', 'F2O-0170', '<b>F2O-017</b>', 'Ada Obi', '', null]) {
    assert.throws(() => composeJudgeMail('added', { kind: 'moved', nos: [bad], due: DUE.round }), String(bad));
    assert.throws(() => composeJudgeMail('remind', { items: [{ no: bad, kind: 'first', due: DUE.round }], of: 3 }), String(bad));
  }
  // extra fields (a title, a writer's name) are never read
  const m = composeJudgeMail('added', { kind: 'third', nos: ['F2O-017'], due: DUE.later, title: 'The Long Road', writer: 'Ada Obi', names: ['Ada Obi'] });
  assert.ok(!/Long Road|Ada|Obi/.test(m.html + m.text + m.subject));
  const r = composeJudgeMail('remind', { items: [{ no: 'F2O-001', kind: 'first', due: DUE.round, title: 'The Long Road' }], of: 2, title: 'X' });
  assert.ok(!/Long Road/.test(r.html + r.text));
  assert.throws(() => composeJudgeMail('nudge', {}));
  assert.throws(() => composeJudgeMail('added', { kind: 'third', nos: ['F2O-001'], due: { label: 'Someday' } }));
});

test('the numbers rule, lists without a comma before "and", and an entry number that never breaks in the HTML', () => {
  assert.deepEqual([1, 6, 10, 11, 20, 50].map(inWords), ['one', 'six', 'ten', '11', '20', '50']);
  assert.throws(() => inWords(0));
  assert.deepEqual([1, 6, 10, 11, 14, 19, 20, 21, 34, 50].map(headCount), ['One', 'Six', 'Ten', 'Eleven', 'Fourteen', 'Nineteen', 'Twenty', 'Twenty-one', 'Thirty-four', 'Fifty']);
  assert.equal(listOf(['A']), 'A');
  assert.equal(listOf(['A', 'B']), 'A and B');
  assert.equal(listOf(['A', 'B', 'C']), 'A, B and C');
  assert.equal(entryNo('T-001'), 'T-001');
  const m = composeJudgeMail('added', { kind: 'moved', nos: ['F2O-004', 'F2O-019', 'F2O-033'], due: DUE.later });
  for (const no of ['F2O-004', 'F2O-019', 'F2O-033']) {
    assert.equal((m.html.match(new RegExp(no, 'g')) || []).length, (m.html.match(new RegExp(`<span style="white-space:nowrap">${no}</span>`, 'g')) || []).length, no);
  }
});

test('safe for mail apps, the same words in both versions, and every line from the mock’s own list', () => {
  const m = composeJudgeMail('remind', { items: items(6), of: 20 });
  assert.ok(!/<style[\s>]/i.test(m.html));
  assert.ok(m.html.includes("'Cinzel', Georgia") && m.html.includes("'Cormorant Garamond', Georgia"));
  // every line of the text version is in the HTML too
  for (const line of m.text.split('\n').filter(Boolean)) {
    if (line === '—') continue;
    for (const part of line.split(/: (?=[A-Z0-9h])/)) assert.ok(seen(m.html).includes(part.replace(/^OPEN THE JUDGING ROOM$/, 'OPEN THE JUDGING ROOM')) || part.startsWith('http'), part);
  }
  // no straight apostrophes in any line
  for (const v of [...Object.values(JUDGE_LINES), ...Object.values(DERIVED_LINES)]) {
    const s = typeof v === 'function' ? v('X', 'Y', 'Z') : JSON.stringify(v);
    assert.ok(!s.includes("'"), s);
  }
  assert.equal(JUDGE_SUBJECTS.oneLeft, 'Fifty to One: one entry still to score');
  assert.equal(JUDGE_SUBJECTS.thirdDue, 'Fifty to One: your third reading is due');
  assert.equal(JUDGE_SUBJECTS.movedMany('three'), 'Fifty to One: three entries for your pile');
});

// ── when each goes ─────────────────────────────────────────────────────────────────────────
const OPENED = londonWallToUtcMs('2027-01-15T10:00');
const at = (wall) => londonWallToUtcMs(wall);
const NOS = new Set(['F2O-001', 'F2O-002', 'F2O-003', 'F2O-004']);
const JUDGES = { a: { name: 'A', grantedAt: 1 }, b: { name: 'B', grantedAt: 2 }, c: { name: 'C', grantedAt: 3 } };
function round(extra = {}) {
  return {
    state: 'open', openedAt: OPENED, mail: true,
    piles: {
      a: { 'F2O-001': { kind: 'first', at: OPENED }, 'F2O-002': { kind: 'first', at: OPENED } },
      b: { 'F2O-001': { kind: 'first', at: OPENED }, 'F2O-003': { kind: 'first', at: OPENED } },
      c: { 'F2O-002': { kind: 'first', at: OPENED }, 'F2O-003': { kind: 'first', at: OPENED } },
    },
    ...extra,
  };
}
const keys = (m) => [...m.keys()].sort();
const plan = (r, now, extra = {}) => planJudgeMail({ round: r, judges: JUDGES, activeNos: NOS, now, ...extra });

test('when each goes: nothing without the markers FTO-3.5 writes, so the deploy sends nothing', () => {
  const old = round(); delete old.mail;
  assert.equal(plan(old, OPENED + 60_000).size, 0, 'a round opened before FTO-3.5');
  assert.equal(plan(null, OPENED).size, 0, 'judges granted before FTO-3.5');
  assert.equal(plan(old, at('2027-01-21T09:30')).size, 0, 'not even the reminders');
});

test('when each goes: the welcome; round one is open, each with their own count; within 23 hours of the moment only', () => {
  const judges = { ...JUDGES, a: { ...JUDGES.a, welcomeAt: OPENED - 3_600_000 } };
  const p = planJudgeMail({ round: round(), judges, activeNos: NOS, now: OPENED + 60_000 });
  assert.deepEqual(keys(p), [`open_a_${OPENED}`, `open_b_${OPENED}`, `open_c_${OPENED}`, `welcome_a_${OPENED - 3_600_000}`].sort());
  assert.deepEqual(p.get(`open_a_${OPENED}`).data, { count: 2 });
  assert.equal(p.get(`welcome_a_${OPENED - 3_600_000}`).data.opened, true);
  assert.equal(plan(round(), OPENED + WINDOW_MS).size, 0);
});

test('when each goes: an entry added, grouped by the moment it came; nothing once scored, gone from the round or the judge removed', () => {
  const t = OPENED + 86_400_000;
  const r = round();
  r.piles.c['F2O-001'] = { kind: 'third', at: t };
  r.piles.a['F2O-003'] = { kind: 'handover', at: t + 5 };
  r.piles.a['F2O-004'] = { kind: 'handover', at: t + 5 };
  const p = plan(r, t + 60_000);
  assert.deepEqual(p.get(`added_c_${t}_reading`).data, { kind: 'reading', items: [{ no: 'F2O-001', kind: 'third', due: DUE.later }] });
  assert.deepEqual(p.get(`added_a_${t + 5}_moved`).data, { kind: 'moved', items: [{ no: 'F2O-003', kind: 'handover', due: DUE.later }, { no: 'F2O-004', kind: 'handover', due: DUE.later }] });
  // FTO-3.5b: a hand-over that carries a third reading with ordinary entries: two emails, the reading its own
  const h = round();
  h.piles.b['F2O-002'] = { kind: 'third', at: t + 9 };
  h.piles.b['F2O-004'] = { kind: 'handover', at: t + 9 };
  const hp = plan(h, t + 60_000);
  assert.deepEqual(hp.get(`added_b_${t + 9}_reading`).data.items.map((i) => i.no), ['F2O-002']);
  assert.deepEqual(hp.get(`added_b_${t + 9}_moved`).data.items.map((i) => i.no), ['F2O-004']);
  assert.equal(composeJudgeMail('added', hp.get(`added_b_${t + 9}_reading`).data).subject, 'Fifty to One: a third reading for you (F2O-002)');
  // the entry leaves the round, or the judge scores it, or the judge is removed: nothing
  assert.ok(!planJudgeMail({ round: r, judges: JUDGES, activeNos: new Set(['F2O-002', 'F2O-003', 'F2O-004']), now: t + 60_000 }).has(`added_c_${t}_reading`));
  assert.ok(!plan({ ...r, scores: { 'F2O-001': { c: { score: 4, submittedAt: t + 1 } } } }, t + 60_000).has(`added_c_${t}_reading`));
  const { c, ...noC } = JUDGES; void c;
  assert.ok(![...planJudgeMail({ round: r, judges: noC, activeNos: NOS, now: t + 60_000 }).values()].some((x) => x.uid === 'c'));
  // a handed-over entry stepped aside on is no longer that judge's
  r.piles.a['F2O-004'].steppedAside = t + 10;
  assert.deepEqual(plan(r, t + 60_000).get(`added_a_${t + 5}_moved`).data.items.map((i) => i.no), ['F2O-003']);
});

test('the due dates (rulings 2 and 3): the round’s pile Sunday 24, a third reading or a hand-over Tuesday 26, a tie Wednesday 27', () => {
  assert.equal(dueOf({ kind: 'first' }), DUE.round);
  assert.equal(dueOf({ kind: 'stepped', at: OPENED }), DUE.round);
  assert.equal(dueOf({ kind: 'stepped', at: ROUND_ONE_DEADLINE_MS + 1 }), DUE.later, 'stepped aside after the deadline: as a hand-over');
  assert.equal(dueOf({ kind: 'third' }), DUE.later);
  assert.equal(dueOf({ kind: 'handover' }), DUE.later);
  assert.equal(dueOf({ kind: 'tie' }), DUE.tie);
});

test('the reminders: the first tick from 09:00 London on Thu 21 and Sun 24 Jan to everyone still reading; 09:00 on the day any other reading is due to its judge; never in the test round', () => {
  const r = round({ scores: { 'F2O-002': { c: { score: 5, submittedAt: OPENED + 1 } }, 'F2O-003': { c: { score: 5, submittedAt: OPENED + 1 } } } });
  assert.equal([...plan(r, at('2027-01-21T08:59')).values()].filter((x) => x.kind === 'remind').length, 0, '08:59: not yet');
  const nine = plan(r, at('2027-01-21T09:00'));
  assert.deepEqual([...nine.values()].filter((x) => x.kind === 'remind').map((x) => x.key).sort(), ['remind_a_2027-01-21', 'remind_b_2027-01-21'], 'c has scored everything');
  assert.deepEqual(nine.get('remind_a_2027-01-21').data, reminderFor(r, 'a', NOS));
  assert.ok(plan(r, at('2027-01-21T23:30')).has('remind_a_2027-01-21'), 'a tick later that day still sends it');
  assert.ok(!plan(r, at('2027-01-22T09:30')).has('remind_a_2027-01-22'), 'Friday: no reminder');
  assert.ok(plan(r, at('2027-01-24T09:00')).has('remind_b_2027-01-24'));
  // the 26th: only a judge who still has a reading due that day
  const r26 = round({ state: 'open', scores: Object.fromEntries(['F2O-001', 'F2O-002', 'F2O-003'].map((n) => [n, { a: { score: 5, submittedAt: 1 }, b: { score: 5, submittedAt: 1 }, c: { score: 5, submittedAt: 1 } }])) });
  r26.piles.c['F2O-004'] = { kind: 'handover', at: ROUND_ONE_DEADLINE_MS + 3_600_000 };
  assert.deepEqual([...plan(r26, at('2027-01-26T09:05')).values()].filter((x) => x.kind === 'remind').map((x) => x.key), ['remind_c_2027-01-26']);
  assert.deepEqual([...plan(r26, at('2027-01-25T09:05')).values()].filter((x) => x.kind === 'remind'), [], 'Monday 25: nothing is due');
  r26.piles.b['F2O-004'] = { kind: 'tie', at: ROUND_ONE_DEADLINE_MS + 7_200_000 };
  assert.deepEqual([...plan(r26, at('2027-01-27T09:00')).values()].filter((x) => x.kind === 'remind').map((x) => x.key), ['remind_b_2027-01-27']);
  // the test round: no automatic reminders at all
  assert.equal([...plan(r, at('2027-01-21T09:00'), { test: true }).values()].filter((x) => x.kind === 'remind').length, 0);
  // closed: none
  assert.equal([...plan({ ...r, state: 'closed' }, at('2027-01-24T09:00')).values()].filter((x) => x.kind === 'remind').length, 0);
});

test('"Remind those still reading": a reminder for each judge it marked, in the test round too; the last reminder read from the ledger', () => {
  const t = OPENED + 3_600_000;
  const r = round({ reminders: { a: t, c: t } });
  const p = plan(r, t + 60_000, { test: true });
  assert.deepEqual([...p.values()].filter((x) => x.kind === 'remind').map((x) => x.key).sort(), [`remind_a_h${t}`, `remind_c_h${t}`]);
  const ledger = { [`remind_a_h${t}`]: { state: 'sent', sentAt: t + 5 }, 'remind_a_2027-01-21': { state: 'void', firstAt: t + 99 }, [`remind_b_h${t}`]: { state: 'sent', sentAt: t + 9 } };
  assert.equal(lastRemindedAt(ledger, 'a'), t + 5);
  assert.equal(lastRemindedAt(ledger, 'c', t), t);
  assert.equal(lastRemindedAt({}, 'c'), null);
});

test('round one is closed: every judge on the panel, once the result is final; nothing while tie readings are out', () => {
  const closedAt = at('2027-01-27T12:00');
  assert.deepEqual(keys(plan(round({ state: 'closed', closedAt }), closedAt + 60_000)), [`closed_a_${closedAt}`, `closed_b_${closedAt}`, `closed_c_${closedAt}`]);
  assert.equal([...plan(round({ state: 'settling' }), closedAt).values()].filter((x) => x.kind === 'closed').length, 0);
});

// ── FTO-4.1: round two's emails (approved by Ikenna, 10 Dec 2026) ─────────────────────────────
const two = (n, from = 1) => items(n, DUE.two, 'first', from);

test('FTO-4.1: round two is open — round one’s words with round two’s numbers and dates, its kicker, subject and step-aside sentence', () => {
  const m = composeJudgeMail('open', { count: 25, round: 'two' });
  assert.equal(m.subject, 'Fifty to One: your round-two entries are ready');
  for (const l of ['FIFTY TO ONE · ROUND TWO', 'Your entries are ready to read.',
    'Round two of Fifty to One is open. For each entry in your pile, read the synopsis and the first 15,000 words, then score it out of ten against one question: how much do I want to read the rest of this book?',
    'YOUR PILE', '25 entries', 'SCORES DUE', 'Thursday 18 February, 23:59 London time', NIGERIA,
    'Every entry reaches you without its writer’s name. If you recognise one — a writer you know, or a book you’ve edited or seen before — press ‘I recognise this entry’ before you score it, and its mark will come from the other judges alone.',
    'OPEN THE JUDGING ROOM', 'With thanks,', 'The Fifty to One team', 'Calvary Scribblings and Linea House Publishing', FOOTER]) says(m, l);
  for (const gone of ['ROUND ONE', 'round one', ' 5,000 words', 'Sunday 24 January', 'another judge will read it in your place']) {
    assert.ok(!seen(m.html).includes(gone) && !m.text.includes(gone), gone);
  }
  says(composeJudgeMail('open', { count: 24, round: 'two' }), '24 entries');
  assert.equal(composeJudgeMail('open', { count: 25, round: 'two' }, { test: true }).subject, '[Test] Fifty to One: your round-two entries are ready');
  // the lines themselves, as approved
  assert.equal(JUDGE_LINES.kickerRoundTwo, 'FIFTY TO ONE · ROUND TWO');
  assert.equal(JUDGE_SUBJECTS.openTwo, 'Fifty to One: your round-two entries are ready');
  assert.ok(JUDGE_LINES.recogniseTwo.endsWith('press ‘I recognise this entry’ before you score it, and its mark will come from the other judges alone.'));
});

test('FTO-4.1: round two’s reminders — "A reminder that round two’s scores are due soon. …", headings spelled out, due Thursday 18 February', () => {
  const m = composeJudgeMail('remind', { items: two(6), of: 25, round: 'two' });
  assert.equal(m.subject, 'Fifty to One: six entries still to score');
  for (const l of ['FIFTY TO ONE · ROUND TWO', 'Six entries still to score.',
    'A reminder that round two’s scores are due soon. You’ve scored 19 of your 25 entries — thank you — and six are still to go.',
    'STILL TO SCORE', '6 of 25', 'SCORES DUE', 'Thursday 18 February, 23:59 London time', NIGERIA,
    'If you can’t finish in time, reply to this email and let us know.', 'OPEN THE JUDGING ROOM']) says(m, l);
  const none = composeJudgeMail('remind', { items: two(25), of: 25, round: 'two' });
  assert.equal(none.subject, 'Fifty to One: 25 entries still to score');
  for (const l of ['Twenty-five entries still to score.', 'A reminder that round two’s scores are due soon. All 25 of your entries are still to go.', '25 of 25']) says(none, l);
  const one = composeJudgeMail('remind', { items: two(1), of: 25, round: 'two' });
  assert.equal(one.subject, 'Fifty to One: one entry still to score');
  for (const l of ['One entry still to score.', 'A reminder that round two’s scores are due soon. You’ve scored 24 of your 25 entries — thank you — and one is still to go.', '1 of 25']) says(one, l);
  const eleven = composeJudgeMail('remind', { items: two(11), of: 24, round: 'two' });
  for (const l of ['Eleven entries still to score.', 'A reminder that round two’s scores are due soon. You’ve scored 13 of your 24 entries — thank you — and 11 are still to go.', '11 of 24']) says(eleven, l);
  for (const r of [m, none, one, eleven]) {
    assert.ok(!r.text.includes('round one') && !seen(r.html).includes('round one'), r.subject);
    assert.ok(r.text.split('\n')[4].startsWith('A reminder that round two’s scores are due soon. '), r.subject);
  }
  // round two's dates only, and no "added" email: round two has no third readings and no hand-overs
  assert.throws(() => composeJudgeMail('remind', { items: items(2), of: 25, round: 'two' }), /remind/);
  assert.throws(() => composeJudgeMail('added', { kind: 'reading', items: [{ no: 'F2O-001', kind: 'third', due: DUE.later }], round: 'two' }), /added/);
  assert.throws(() => composeJudgeMail('open', { count: 3, round: 'three' }), /round/);
  assert.equal(dueOf({ kind: 'first', at: 1 }, 'two'), DUE.two);
  assert.deepEqual([DUE.two.day, DUE.two.label], ['2027-02-18', 'Thursday 18 February']);
});

test('FTO-4.1 (Ikenna’s ruling on round one): a judge whose whole pile is one unscored entry — "Your one entry is still to go."', () => {
  const m = composeJudgeMail('remind', { items: items(1), of: 1 });
  assert.equal(m.subject, 'Fifty to One: one entry still to score');
  for (const l of ['One entry still to score.', 'A reminder that round one’s scores are due soon. Your one entry is still to go.', '1 of 1']) says(m, l);
  assert.ok(!/All one of your entries/.test(m.text + seen(m.html)));
  says(composeJudgeMail('remind', { items: two(1), of: 1, round: 'two' }), 'A reminder that round two’s scores are due soon. Your one entry is still to go.');
  // two in the pile, none scored: ruling a as before
  says(composeJudgeMail('remind', { items: items(2), of: 2 }), 'A reminder that round one’s scores are due soon. All two of your entries are still to go.');
});

test('FTO-4.1: round two is closed — its subject, heading, first line, the three dates and round three, no button', () => {
  const m = composeJudgeMail('closed', { round: 'two' });
  assert.equal(m.subject, 'Fifty to One: round two is closed — thank you');
  for (const l of ['FIFTY TO ONE · ROUND TWO', 'Round two is closed.', 'Thank you.',
    'Friday 19 February · Round three opens', 'Thursday 25 February · The shortlist of ten is announced', 'Thursday 18 March · Round-three rankings are due',
    'In round three, all five judges read the ten shortlisted novels in full and rank them from one to ten. We’ll email you when your round-three novels are ready.', FOOTER]) says(m, l);
  assert.ok(m.text.startsWith('FIFTY TO ONE · ROUND TWO\n\nRound two is closed.\n\nThank you.\n\n'));
  assert.ok(!/OPEN THE JUDGING ROOM|Every score is in|round one/.test(m.text + seen(m.html)));
  assert.equal(composeJudgeMail('closed', { round: 'two' }, { test: true }).subject, '[Test] Fifty to One: round two is closed — thank you');
});

test('FTO-4.1: when round two’s emails go — open to each judge with a pile; 09:00 London on Mon 15 and Thu 18 Feb; the button; closed; keyed apart from round one', () => {
  const OPEN2 = at('2027-01-29T10:00');
  const NOS2 = new Set(['F2O-001', 'F2O-002', 'F2O-003']);
  const r2 = {
    state: 'open', openedAt: OPEN2, mail: true, entries: { 'F2O-001': true, 'F2O-002': true, 'F2O-003': true },
    piles: {
      a: { 'F2O-001': { kind: 'first', at: OPEN2 }, 'F2O-002': { kind: 'first', at: OPEN2 }, 'F2O-003': { kind: 'first', at: OPEN2 } },
      b: { 'F2O-001': { kind: 'first', at: OPEN2 }, 'F2O-002': { kind: 'first', at: OPEN2, steppedAside: OPEN2 + 5 }, 'F2O-003': { kind: 'first', at: OPEN2 } },
      c: { 'F2O-002': { kind: 'first', at: OPEN2 }, 'F2O-003': { kind: 'first', at: OPEN2 } },
    },
    scores: { 'F2O-001': { a: { score: 6, submittedAt: OPEN2 + 1 }, b: { score: 6, submittedAt: OPEN2 + 1 } }, 'F2O-002': { a: { score: 6, submittedAt: OPEN2 + 1 } }, 'F2O-003': { a: { score: 6, submittedAt: OPEN2 + 1 } } },
  };
  const p2 = (r, now, extra = {}) => planJudgeMail({ round: { state: 'closed', closedAt: 1, mail: true }, roundTwo: r, judges: JUDGES, activeNos: NOS, activeTwo: NOS2, now, ...extra });
  const opened = p2({ ...r2, scores: {} }, OPEN2 + 60_000);
  assert.deepEqual(keys(opened), [`two_open_a_${OPEN2}`, `two_open_b_${OPEN2}`, `two_open_c_${OPEN2}`]);
  assert.deepEqual([opened.get(`two_open_a_${OPEN2}`).data, opened.get(`two_open_b_${OPEN2}`).data, opened.get(`two_open_c_${OPEN2}`).data], [{ count: 3, round: 'two' }, { count: 2, round: 'two' }, { count: 2, round: 'two' }]);
  const reminds = (now, extra) => [...p2(r2, now, extra).values()].filter((x) => x.kind === 'remind');
  assert.deepEqual(reminds(at('2027-02-15T08:59')), [], '08:59: not yet');
  assert.deepEqual(reminds(at('2027-02-15T09:00')).map((x) => x.key).sort(), ['two_remind_b_2027-02-15', 'two_remind_c_2027-02-15'], 'a has scored everything; b stepped aside on one');
  assert.deepEqual(reminds(at('2027-02-15T09:00')).find((x) => x.uid === 'b').data, { items: [{ no: 'F2O-003', kind: 'first', due: DUE.two }], of: 2, round: 'two' });
  assert.deepEqual(reminds(at('2027-02-18T09:30')).map((x) => x.key).sort(), ['two_remind_b_2027-02-18', 'two_remind_c_2027-02-18']);
  for (const day of ['2027-02-14', '2027-02-16', '2027-02-17', '2027-01-21', '2027-01-24']) assert.deepEqual(reminds(at(`${day}T09:30`)), [], day);
  assert.deepEqual(reminds(at('2027-02-15T09:00'), { test: true }), [], 'never in the test round');
  // the button, and the 12 hours read across both rounds
  const t = at('2027-02-10T12:00');
  assert.deepEqual(reminds(t + 60_000, { roundTwo: undefined }).length, 0);
  assert.deepEqual([...p2({ ...r2, reminders: { c: t } }, t + 60_000).values()].filter((x) => x.kind === 'remind').map((x) => x.key), [`two_remind_c_h${t}`]);
  assert.equal(lastRemindedAt({ [`two_remind_c_h${t}`]: { state: 'sent', sentAt: t + 3 } }, 'c'), t + 3);
  // an entry gone from the running: out of every reminder
  assert.deepEqual(reminds(at('2027-02-15T09:00'), { activeTwo: new Set(['F2O-001', 'F2O-002']) }).map((x) => x.uid), ['c']);
  // a judge no longer on the panel: nothing
  assert.deepEqual(reminds(at('2027-02-15T09:00'), { judges: { a: JUDGES.a, b: JUDGES.b } }).map((x) => x.uid), ['b']);
  // closed: every judge on the panel
  const closedAt = at('2027-02-19T10:00');
  const c = p2({ ...r2, state: 'closed', closedAt }, closedAt + 60_000);
  assert.deepEqual(keys(c), [`two_closed_a_${closedAt}`, `two_closed_b_${closedAt}`, `two_closed_c_${closedAt}`]);
  assert.deepEqual(c.get(`two_closed_a_${closedAt}`).data, { round: 'two' });
  // a round two not yet marked for mail sends nothing
  assert.equal(p2({ ...r2, mail: undefined }, OPEN2 + 60_000).size, 0);
});
