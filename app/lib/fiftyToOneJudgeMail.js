// FTO-3.5 — the judges' emails, from the mock Ikenna approved on Thursday 10 December 2026, wording
// and all: the welcome; round one is open; an entry added to a judge's pile (a third reading, a tie
// reading, or from another judge's pile); the reminder; round one is closed. These and no others
// (ruling 1). Pure: no network. The Functions send them (functions/api/fifty-to-one/_judgeMail.js);
// tests read this directly (tests/ci/fifty-to-one-judge-mail.test.mjs).
//
// The layout is the entrant emails' own (app/lib/fiftyToOneMail.js, the confirmation), plus the mock's
// OPEN THE JUDGING ROOM button. Safe for mail apps: tables, every style inline, Georgia wherever a web
// font is missing, and a plain-text version with the same words.
//
// ENTRIES BY NUMBER ONLY (ruling 4): nothing here accepts a title, a writer's name or any text from an
// entry. Every entry number is checked against its pattern before it is printed, and anything else
// throws. In a sentence or a heading, one to ten are words and 11 up are figures; the box is in
// figures; a list of numbers has no comma before "and"; and in the HTML a number never breaks across
// a line. Every due time is 23:59 London time, with the line for Nigeria (ruling 3).
//
// WHEN EACH GOES is decided by planJudgeMail below, from the round as it stands: see its comment.

import { SITE, EMAIL_LOGOS } from './fiftyToOneMail.js';
import { DUE, dueOf } from './fiftyToOneRounds.js';
import { utcToLondonWall } from './londonTime.js';

export const ROOM_URL = `${SITE}/fifty-to-one/judging`;
const SERIF = "'Cormorant Garamond', Georgia, 'Times New Roman', serif";
const CAPS = "'Cinzel', Georgia, 'Times New Roman', serif";

// ── the words (the mock's, word for word) ───────────────────────────────────────────────────
export const JUDGE_LINES = Object.freeze({
  kickerJudging: 'FIFTY TO ONE · JUDGING',
  kickerRound: 'FIFTY TO ONE · ROUND ONE',
  button: 'OPEN THE JUDGING ROOM',
  thanks: 'With thanks,',
  team: 'The Fifty to One team',
  partners: 'Calvary Scribblings and Linea House Publishing',
  footer: 'You’re receiving this because you’re a Fifty to One judge. Questions? Reply to this email.',
  nigeria: 'If you’re in Nigeria, that’s 00:59 the next morning.',
  dueTime: '23:59 London time',
  // 1. the welcome
  welcomeSubject: 'You’re a Fifty to One judge',
  welcomeTitle: 'Your judging room is ready.',
  welcomeLine: 'Thank you for judging Fifty to One. Your Calvary account can now open the judging room, where you’ll read and score your entries.',
  roomLabel: 'THE JUDGING ROOM',
  roomText: 'calvaryscribblings.co.uk/fifty-to-one/judging',
  signInLabel: 'SIGN IN WITH',
  signIn: 'The Calvary account for this email address',
  opensLabel: 'ROUND ONE OPENS',
  opens: 'Friday 15 January 2027',
  empty: 'The room stays empty until then. We’ll email you as soon as your entries are ready to read.',
  confidential: 'Everything in the room is confidential, as rule 8.8 says, and the judges’ guide we sent you walks through every step.',
  // 2. round one is open
  openSubject: 'Fifty to One: your round-one entries are ready',
  openTitle: 'Your entries are ready to read.',
  openLine: 'Round one of Fifty to One is open. For each entry in your pile, read the synopsis and the first 5,000 words, then score it out of ten against one question: how much do I want to read the rest of this book?',
  pileLabel: 'YOUR PILE',
  scoresDueLabel: 'SCORES DUE',
  recognise: 'Every entry reaches you without its writer’s name. If you recognise one — a writer you know, or a book you’ve edited or seen before — press ‘I recognise this entry’ before you score it, and another judge will read it in your place.',
  // 3. an entry added
  thirdTitle: 'A third reading for you.',
  thirdLine: (no) => `The first two scores for ${no} were five or more points apart, so it needs a third reading (rule 8.3). You’ll find it at the top of your pile, marked in gold.`,
  tieLine: (no) => `${no} needs a third reading (rule 8.3). You’ll find it at the top of your pile.`,
  sealed: 'The first two scores stay sealed, so read it just as you would any other.',
  // FTO-3.5b (Ikenna, 10 Dec 2026, ruling d): several third readings reaching a judge together, tie
  // readings or not
  thirdsSubject: (n) => `Fifty to One: ${n} third readings for you`,
  thirdsTitle: (n) => `${n} third readings for you.`,
  thirdsLine: (list) => `${list} need a third reading (rule 8.3). You’ll find them at the top of your pile.`,
  sealedMany: 'Their first two scores stay sealed, so read them just as you would any others.',
  movedTitle: 'One more entry for you.',
  movedLine: (no) => `${no} has come to you from another judge’s pile, so it’s yours to read and score.`,
  movedManyTitle: (n) => `${n} more entries for you.`,
  movedManyLine: (list) => `${list} have come to you from another judge’s pile.`,
  entryLabel: 'ENTRY',
  dueLabel: 'DUE',
  // 4. the reminder
  remindTitle: (n) => `${n} entries still to score.`,
  remindLine: (scored, of, left) => `A reminder that round one’s scores are due soon. You’ve scored ${scored} of your ${of} entries — thank you — and ${left} are still to go.`,
  oneLeftTitle: 'One entry still to score.',
  // FTO-3.5b (rulings a and b): every reminder about round-one entries opens with the same sentence
  oneLeftLine: (scored, of) => `A reminder that round one’s scores are due soon. You’ve scored ${scored} of your ${of} entries — thank you — and one is still to go.`,
  noneScoredLine: (of) => `A reminder that round one’s scores are due soon. All ${of} of your entries are still to go.`,
  thirdDueTitle: 'Your third reading is due.',
  thirdDueLine: (no) => `A reminder that your third reading of ${no} is still to score.`,
  stillLabel: 'STILL TO SCORE',
  cantFinish: 'If you can’t finish in time, reply to this email and let us know.',
  // 5. round one is closed
  closedSubject: 'Fifty to One: round one is closed — thank you',
  closedTitle: 'Round one is closed.',
  closedLine: 'Every score is in, and round one is closed. Thank you.',
  closedNext: Object.freeze([
    ['Thursday 28 January', 'The longlist of 25 is announced'],
    ['Friday 29 January', 'Round two opens'],
    ['Thursday 18 February', 'Round-two scores are due'],
  ]),
  roundTwo: 'In round two, all five judges read the synopsis and the first 15,000 words of every longlisted novel. We’ll email you when your round-two pile is ready.',
});

// What the mock does not draw, made from its nearest case and listed in FTO-3.5's report: the box's
// plural label. (FTO-3.5's derived lines for several third readings are Ikenna's own since FTO-3.5b.)
export const DERIVED_LINES = Object.freeze({
  entriesLabel: 'ENTRIES',
});

export const JUDGE_SUBJECTS = Object.freeze({
  welcome: JUDGE_LINES.welcomeSubject,
  open: JUDGE_LINES.openSubject,
  third: (no) => `Fifty to One: a third reading for you (${no})`,
  moved: (no) => `Fifty to One: an entry for your pile (${no})`,
  movedMany: (n) => `Fifty to One: ${n} entries for your pile`,
  remind: (n) => `Fifty to One: ${n} entries still to score`,
  oneLeft: 'Fifty to One: one entry still to score',
  thirdDue: 'Fifty to One: your third reading is due',
  closed: JUDGE_LINES.closedSubject,
});

// ── numbers ────────────────────────────────────────────────────────────────────────────────
const WORDS = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
/** Mid-sentence and in a subject: one to ten in words, 11 up in figures. */
export function inWords(n) {
  if (!Number.isInteger(n) || n < 1) throw new Error('count');
  return n <= 10 ? WORDS[n] : String(n);
}
const TEENS = ['eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
/**
 * FTO-3.5b (ruling c): a count at the START of a heading is spelled out, whatever its size: "Fourteen
 * entries still to score.", "Twenty entries still to score." 1 to 99 (no pile comes near 100).
 */
export function headCount(n) {
  if (!Number.isInteger(n) || n < 1 || n > 99) throw new Error('count');
  const w = n <= 10 ? WORDS[n] : n < 20 ? TEENS[n - 11] : `${TENS[Math.floor(n / 10)]}${n % 10 ? `-${WORDS[n % 10]}` : ''}`;
  return w.charAt(0).toUpperCase() + w.slice(1);
}

const ENTRY_NO = /^(F2O|T)-\d{3}$/;
/** An entry number, checked: ruling 4 allows nothing else into these emails. */
export function entryNo(no) {
  if (typeof no !== 'string' || !ENTRY_NO.test(no)) throw new Error('entry number only');
  return no;
}
/** "A", "A and B", "A, B and C": no comma before "and". */
export function listOf(items) {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

// ── the layout (the confirmation's frame, the mock's sizes) ─────────────────────────────────
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// In the HTML an entry number never breaks across a line.
const noHtml = (no) => `<span style="white-space:nowrap">${esc(entryNo(no))}</span>`;
/** A sentence with its entry numbers kept whole: `fill` takes the numbers' markup. */
const withNos = (fill, nos, html) => (html ? fill(...nos.map(noHtml)) : fill(...nos.map(entryNo)));

const P = (t, margin = '14px 0 0') => `<p style="margin:${margin};font-family:${SERIF};font-size:19px;font-weight:500;line-height:1.45;color:#1F1430">${t}</p>`;
const label = (t) => `<p style="margin:0;font-family:${CAPS};font-size:12px;font-weight:700;letter-spacing:2px;line-height:1.3;color:#4A1A85">${t}</p>`;
const value = (t) => `<p style="margin:2px 0 0;font-family:${SERIF};font-size:20px;font-weight:600;line-height:1.35;color:#1F1430">${t}</p>`;
const bigNo = (t) => `<p style="margin:2px 0 0;font-family:${CAPS};font-size:26px;font-weight:700;letter-spacing:1px;line-height:1.15;color:#5B23A0">${t}</p>`;
const quietLine = (t) => `<p style="margin:2px 0 0;font-family:${SERIF};font-size:17px;font-weight:600;font-style:italic;line-height:1.35;color:#5E5470">${t}</p>`;
const gap = '<div style="height:12px;line-height:12px;font-size:12px">&nbsp;</div>';

/**
 * A box row: { label, value, kind: 'plain'|'no'|'link', due?: true }. Both versions from one list,
 * so the HTML and the text can never say different things.
 */
function rowHtml(r) {
  let v;
  if (r.kind === 'no') v = bigNo(listOf(r.nos.map(noHtml)));
  else if (r.kind === 'link') v = value(`<a href="${esc(r.href)}" style="color:#4A1A85">${esc(r.value)}</a>`);
  else v = value(esc(r.value));
  return `${label(esc(r.label))}${v}${r.due ? quietLine(esc(JUDGE_LINES.nigeria)) : ''}`;
}
function rowText(r) {
  const v = r.kind === 'no' ? listOf(r.nos.map(entryNo)) : r.value;
  return `${r.label}: ${v}${r.due ? `\n${JUDGE_LINES.nigeria}` : ''}`;
}
const dueRow = (lbl, due) => ({ label: lbl, value: `${due.label}, ${JUDGE_LINES.dueTime}`, kind: 'plain', due: true });
const noRow = (nos) => ({ label: nos.length > 1 ? DERIVED_LINES.entriesLabel : JUDGE_LINES.entryLabel, nos, kind: 'no' });

/**
 * One email from its parts: { subject, kicker, title, lead (html, text), rows, list?, after: [{html, text}],
 * button, test }. → { subject, html, text }.
 */
function frame({ subject, kicker, title, lead, rows = [], list = null, after = [], button = true, test = false, roomHref }) {
  const subj = `${test ? '[Test] ' : ''}${subject}`;
  const cs = EMAIL_LOGOS['calvary-scribblings-logo'];
  const lh = EMAIL_LOGOS['linea-house-publishing-logo'];
  const img = (m, alt) => `<img src="${SITE}/fifty-to-one-assets/${m.file}" width="${m.shownWidth}" height="${m.shownHeight}" alt="${alt}" style="display:block;border:0;outline:none;text-decoration:none;width:${m.shownWidth}px;height:${m.shownHeight}px">`;
  const box = rows.length || list
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:18px;background:#F5F0E8;border-radius:14px">
<tr><td style="padding:20px 22px">
${list
    ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0">\n${list.map(([d, w], i) => `<tr><td style="padding:${i ? '6px' : '0'} 0 0;font-family:${SERIF};font-size:19px;font-weight:500;line-height:1.4;color:#1F1430"><b style="font-weight:700">${esc(d)}</b> &middot; ${esc(w)}</td></tr>`).join('\n')}\n</table>`
    : rows.map(rowHtml).join(`\n${gap}\n`)}
</td></tr>
</table>`
    : '';
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<title>${esc(subj)}</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Cinzel:wght@700&amp;family=Cormorant+Garamond:ital,wght@0,500;0,600;0,700;1,600&amp;display=swap">
</head>
<body style="margin:0;padding:0;background:#EDE8F2">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#EDE8F2">
<tr><td align="center" style="padding:32px 12px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background:#FFFFFF;border-radius:12px;overflow:hidden">
<tr><td align="center" style="padding:24px;background:#F5F0E8">
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td valign="middle">${img(cs, 'Calvary Scribblings')}</td>
<td valign="middle" style="padding:0 18px;font-family:${SERIF};font-size:24px;font-weight:600;line-height:1;color:#6B2FAD" aria-hidden="true">&times;</td>
<td valign="middle">${img(lh, 'Linea House Publishing')}</td>
</tr></table>
</td></tr>
<tr><td style="padding:36px 40px">
<p style="margin:0;font-family:${CAPS};font-size:13px;font-weight:700;letter-spacing:3px;line-height:1.3;color:#4A1A85">${esc(kicker)}</p>
<h1 style="margin:8px 0 0;font-family:${SERIF};font-size:36px;font-weight:700;line-height:1.1;color:#2A0B4F">${esc(title)}</h1>
${P(lead.html)}
${box}
${after.map((a, i) => P(a.html, i ? '14px 0 0' : '18px 0 0')).join('\n')}
${button ? `<p style="margin:24px 0 0"><a href="${esc(roomHref)}" style="display:inline-block;padding:15px 28px;background:#5B23A0;border-radius:10px;font-family:${CAPS};font-size:15px;font-weight:700;letter-spacing:2px;line-height:1;color:#FFFFFF;text-decoration:none">${JUDGE_LINES.button}</a></p>` : ''}
<p style="margin:28px 0 0;font-family:${SERIF};font-size:19px;font-weight:500;line-height:1.4;color:#1F1430">${JUDGE_LINES.thanks}</p>
<p style="margin:4px 0 0;font-family:${SERIF};font-size:19px;font-weight:700;line-height:1.4;color:#1F1430">${JUDGE_LINES.team}</p>
<p style="margin:0;font-family:${SERIF};font-size:18px;font-weight:600;font-style:italic;line-height:1.4;color:#4A1A85">${JUDGE_LINES.partners}</p>
</td></tr>
<tr><td style="padding:20px 40px;background:#F5F0E8">
<p style="margin:0;font-family:${SERIF};font-size:15.5px;font-weight:600;font-style:italic;line-height:1.45;color:#5E5470">${JUDGE_LINES.footer}</p>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
  const text = [
    kicker, '', title, '', lead.text, '',
    ...(list ? list.map(([d, w]) => `${d} · ${w}`) : rows.map(rowText)),
    ...(rows.length || list ? [''] : []),
    ...after.flatMap((a) => [a.text, '']),
    ...(button ? [`${JUDGE_LINES.button}: ${roomHref}`, ''] : []),
    JUDGE_LINES.thanks, JUDGE_LINES.team, JUDGE_LINES.partners, '', '—', JUDGE_LINES.footer,
  ].join('\n');
  return { subject: subj, html, text };
}
const plain = (t) => ({ html: esc(t), text: t });
const sentence = (fill, nos) => ({ html: withNos(fill, nos, true), text: withNos(fill, nos, false) });

// ── the five emails ────────────────────────────────────────────────────────────────────────
/**
 * Compose one judge's email. `kind` and `data`, as planJudgeMail gives them:
 *   welcome  { opened }                       open     { count }
 *   added    { kind: 'third'|'tie'|'moved', nos, due }
 *   remind   { items: [{ no, kind, due }], of }   closed   {}
 * `test`: the test round ("[Test] " before the subject; the room's link opens the test round).
 * Returns { subject, html, text }. Throws on anything that isn't one of these.
 */
export function composeJudgeMail(kind, data = {}, { test = false } = {}) {
  const L = JUDGE_LINES;
  const roomHref = test ? `${ROOM_URL}?test=1` : ROOM_URL;
  const base = { test, roomHref };
  if (kind === 'welcome') {
    const rows = [
      { label: L.roomLabel, value: L.roomText, href: roomHref, kind: 'link' },
      { label: L.signInLabel, value: L.signIn, kind: 'plain' },
      ...(data.opened ? [] : [{ label: L.opensLabel, value: L.opens, kind: 'plain' }]),
    ];
    return frame({
      ...base, subject: JUDGE_SUBJECTS.welcome, kicker: L.kickerJudging, title: L.welcomeTitle, lead: plain(L.welcomeLine), rows,
      after: [...(data.opened ? [] : [plain(L.empty)]), plain(L.confidential)],
    });
  }
  if (kind === 'open') {
    const n = data.count;
    if (!Number.isInteger(n) || n < 1) throw new Error('count');
    return frame({
      ...base, subject: JUDGE_SUBJECTS.open, kicker: L.kickerRound, title: L.openTitle, lead: plain(L.openLine),
      rows: [{ label: L.pileLabel, value: `${n} ${n === 1 ? 'entry' : 'entries'}`, kind: 'plain' }, dueRow(L.scoresDueLabel, DUE.round)],
      after: [plain(L.recognise)],
    });
  }
  if (kind === 'added') {
    // { kind: 'reading'|'moved', items: [{ no, kind, due }] } (FTO-3.5's { kind, nos, due } still read)
    const items = (data.items || (data.nos || []).map((no) => ({ no, kind: data.kind === 'moved' ? 'handover' : data.kind, due: data.due })))
      .map((i) => ({ no: entryNo(i.no), kind: i.kind, due: i.due }));
    if (!items.length || items.some((i) => !Object.values(DUE).includes(i.due))) throw new Error('added');
    const nos = items.map((i) => i.no);
    const reading = data.kind === 'reading' || data.kind === 'third' || data.kind === 'tie';
    if (!reading && data.kind !== 'moved') throw new Error('added');
    const byDue = Object.values(DUE).map((d) => ({ due: d, nos: items.filter((i) => i.due === d).map((i) => i.no) })).filter((g) => g.nos.length);
    const rows = byDue.length === 1 ? [noRow(nos), dueRow(L.dueLabel, byDue[0].due)] : byDue.flatMap((g) => [noRow(g.nos), dueRow(L.dueLabel, g.due)]);
    const one = nos.length === 1;
    if (reading) {
      if (one) {
        return frame({
          ...base, subject: JUDGE_SUBJECTS.third(nos[0]), kicker: L.kickerRound, title: L.thirdTitle,
          lead: sentence(items[0].kind === 'tie' ? L.tieLine : L.thirdLine, nos), rows, after: [plain(L.sealed)],
        });
      }
      return frame({
        ...base, subject: L.thirdsSubject(inWords(nos.length)), kicker: L.kickerRound, title: L.thirdsTitle(headCount(nos.length)),
        lead: { html: L.thirdsLine(listOf(nos.map(noHtml))), text: L.thirdsLine(listOf(nos)) }, rows, after: [plain(L.sealedMany)],
      });
    }
    if (one) {
      return frame({ ...base, subject: JUDGE_SUBJECTS.moved(nos[0]), kicker: L.kickerRound, title: L.movedTitle, lead: sentence(L.movedLine, nos), rows });
    }
    return frame({
      ...base, subject: JUDGE_SUBJECTS.movedMany(inWords(nos.length)), kicker: L.kickerRound, title: L.movedManyTitle(headCount(nos.length)),
      lead: { html: L.movedManyLine(listOf(nos.map(noHtml))), text: L.movedManyLine(listOf(nos)) }, rows,
    });
  }
  if (kind === 'remind') {
    const items = (data.items || []).map((i) => ({ no: entryNo(i.no), kind: i.kind, due: i.due }));
    const of = data.of;
    if (!items.length || !Number.isInteger(of) || of < items.length || items.some((i) => !Object.values(DUE).includes(i.due))) throw new Error('remind');
    const left = items.length, scored = of - left;
    const after = [plain(L.cantFinish)];
    if (left === 1 && (items[0].kind === 'third' || items[0].kind === 'tie')) {
      return frame({
        ...base, subject: JUDGE_SUBJECTS.thirdDue, kicker: L.kickerRound, title: L.thirdDueTitle, lead: sentence(L.thirdDueLine, [items[0].no]),
        rows: [noRow([items[0].no]), dueRow(L.dueLabel, items[0].due)], after,
      });
    }
    // each date its own: one date is the mock's SCORES DUE row; several, each date with its entries
    const byDue = Object.values(DUE).map((d) => ({ due: d, nos: items.filter((i) => i.due === d).map((i) => i.no).sort() })).filter((g) => g.nos.length);
    const rows = [{ label: L.stillLabel, value: `${left} of ${of}`, kind: 'plain' }];
    if (byDue.length === 1) rows.push(dueRow(L.scoresDueLabel, byDue[0].due));
    else for (const g of byDue) rows.push(noRow(g.nos), dueRow(L.dueLabel, g.due));
    // ruling a: none scored yet; b: one left (a pile of one, unscored, reads as none scored)
    const lead = scored === 0 ? L.noneScoredLine(inWords(of)) : left === 1 ? L.oneLeftLine(inWords(scored), inWords(of)) : L.remindLine(inWords(scored), inWords(of), inWords(left));
    if (left === 1) return frame({ ...base, subject: JUDGE_SUBJECTS.oneLeft, kicker: L.kickerRound, title: L.oneLeftTitle, lead: plain(lead), rows, after });
    return frame({ ...base, subject: JUDGE_SUBJECTS.remind(inWords(left)), kicker: L.kickerRound, title: L.remindTitle(headCount(left)), lead: plain(lead), rows, after });
  }
  if (kind === 'closed') {
    return frame({
      ...base, subject: JUDGE_SUBJECTS.closed, kicker: L.kickerRound, title: L.closedTitle, lead: plain(L.closedLine),
      list: L.closedNext, after: [plain(L.roundTwo)], button: false,
    });
  }
  throw new Error('kind');
}

// ── when each goes ─────────────────────────────────────────────────────────────────────────
// planJudgeMail decides, from the round as it stands NOW, every email that should have gone: each with
// a stable key, so the ledger (fifty_to_one/judge_mail/{key}) sends it once whoever gets there first.
// Only what a founder or a judge did after FTO-3.5 counts: a welcome needs the judge's `welcomeAt`
// (written by a grant, or by "Send the welcome"), and the round's other emails need `mail: true` on
// the round (written when it opens). So the deploy itself sends nothing to anyone.
//
//   welcome   welcome_{uid}_{welcomeAt}       a judge given access, or "Send the welcome"
//   open      open_{uid}_{openedAt}           each judge with a pile, with their own count
//   added     added_{uid}_{at}_{reading|moved}  entries that reached the judge together (one action, one
//                                             time): a third reading, a tie reading, from another pile
//   remind    remind_{uid}_{YYYY-MM-DD}       09:00 London on Thu 21 and Sun 24 Jan, to every judge with
//                                             entries still to score; and 09:00 on the day any other
//                                             reading is due, to the judge who still has it (real round)
//             remind_{uid}_h{at}             "Remind those still reading" (rounds/one/reminders/{uid})
//   closed    closed_{uid}_{closedAt}         once the result is final, to every judge on the panel
//
// Nothing goes to a judge who isn't on the panel now, or about an entry that has left the round, or
// that the judge has already scored; anything not sent within WINDOW_MS of its moment is dropped.
export const WINDOW_MS = 23 * 3_600_000;   // inside Resend's 24-hour idempotency
export const REMIND_HOUR = 9;
export const REMIND_EVERYONE = Object.freeze(['2027-01-21', '2027-01-24']);
export const HAND_REMIND_GAP_MS = 12 * 3_600_000;

const live = (a) => a && typeof a === 'object' && !a.steppedAside && !a.handedTo;
const submitted = (round, no, uid) => !!round?.scores?.[no]?.[uid]?.submittedAt;
const fresh = (at, now) => Number.isFinite(Number(at)) && now >= Number(at) && now - Number(at) < WINDOW_MS;

/** A judge's live assignments on entries still in the round: [{ no, kind, at, due, scored }]. */
export function pileItems(round, uid, activeNos) {
  return Object.entries(round?.piles?.[uid] || {})
    .filter(([no, a]) => live(a) && activeNos.has(no))
    .map(([no, a]) => ({ no, kind: a.kind, at: Number(a.at) || 0, due: dueOf(a), scored: submitted(round, no, uid) }))
    .sort((x, y) => x.no.localeCompare(y.no));
}

/** What a reminder to this judge would say now: { items, of }, or null when nothing is left to score. */
export function reminderFor(round, uid, activeNos) {
  const all = pileItems(round, uid, activeNos);
  const items = all.filter((i) => !i.scored).map(({ no, kind, due }) => ({ no, kind, due }));
  return items.length ? { items, of: all.length } : null;
}

// FTO-3.5b: a third or tie reading (however it came: a gap, a tie, a step-aside or a hand-over) gets the
// third-reading email; anything else, "from another pile". Each moment's two kinds go in two emails.
const category = (kind) => (kind === 'third' || kind === 'tie' ? 'reading' : 'moved');

/**
 * Every judge's email that is due now. → Map key → { key, kind, uid, data }.
 * `judges`: the panel's records ({ uid: { name, grantedAt, welcomeAt? } }); `round`: rounds/one or null.
 */
export function planJudgeMail({ round, judges, activeNos, now, test = false }) {
  const out = new Map();
  const add = (key, kind, uid, data) => out.set(key, { key, kind, uid, data });
  const panel = Object.keys(judges || {}).filter((uid) => judges[uid] && typeof judges[uid] === 'object');
  for (const uid of panel) {
    const at = Number(judges[uid].welcomeAt);
    if (fresh(at, now)) add(`welcome_${uid}_${at}`, 'welcome', uid, { opened: !!round });
  }
  if (!round || round.mail !== true) return out;
  const closed = round.state === 'closed';
  if (closed) {
    if (fresh(round.closedAt, now)) for (const uid of panel) add(`closed_${uid}_${Number(round.closedAt)}`, 'closed', uid, {});
    return out;
  }
  for (const uid of panel) {
    const items = pileItems(round, uid, activeNos);
    // round one is open: each judge with a pile, their own count
    if (fresh(round.openedAt, now) && items.some((i) => i.kind === 'first')) add(`open_${uid}_${Number(round.openedAt)}`, 'open', uid, { count: items.length });
    // an entry added: grouped by the moment it arrived, so entries that came together go in one email
    const groups = new Map();
    for (const i of items) {
      if (i.kind === 'first' || i.scored || !fresh(i.at, now)) continue;
      if (!groups.has(i.at)) groups.set(i.at, []);
      groups.get(i.at).push(i);
    }
    for (const [at, list] of groups) {
      for (const cat of ['reading', 'moved']) {
        const mine = list.filter((i) => category(i.kind) === cat);
        if (mine.length) add(`added_${uid}_${at}_${cat}`, 'added', uid, { kind: cat, items: mine.map(({ no, kind, due }) => ({ no, kind, due })) });
      }
    }
    // reminders
    const r = reminderFor(round, uid, activeNos);
    if (!r) continue;
    const hand = Number(round.reminders?.[uid]);
    if (fresh(hand, now)) add(`remind_${uid}_h${hand}`, 'remind', uid, r);
    if (!test) {
      const wall = utcToLondonWall(now);
      const today = wall.slice(0, 10);
      if (Number(wall.slice(11, 13)) >= REMIND_HOUR && (REMIND_EVERYONE.includes(today) || r.items.some((i) => i.due.day === today))) {
        add(`remind_${uid}_${today}`, 'remind', uid, r);
      }
    }
  }
  return out;
}

/** The last time a reminder reached (or was on its way to) this judge, from the ledger, or null. */
export function lastRemindedAt(ledger, uid, handAt = null) {
  let last = Number(handAt) || 0;
  for (const [key, rec] of Object.entries(ledger || {})) {
    if (!key.startsWith(`remind_${uid}_`) || !rec || typeof rec !== 'object') continue;
    if (rec.state === 'void' || rec.state === 'gave_up') continue;
    last = Math.max(last, Number(rec.sentAt) || Number(rec.firstAt) || 0);
  }
  return last || null;
}

