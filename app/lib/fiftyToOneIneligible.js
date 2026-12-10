// FTO-2.7 — the Fifty to One ineligibility email: parts 4 and 5 of the mock Ikenna approved on
// 10 December 2026, wording and all. Pure: no network. Sent by functions/api/fifty-to-one/
// _ineligibleMail.js; the admin page's confirm step draws REASON lines from here too, so the team
// sees the reason exactly as the writer will read it.
//
// THE REASON. One of the twelve (INELIGIBLE_REASONS in fiftyToOneEntry.js), as the writer reads it
// (part 5), each rule number a link to its clause on the rules page. "Other" is the team's note,
// word for word, then the rule they chose: "<note> (rule 4.1)."
//
// Safe for mail apps, as the confirmation is (fiftyToOneMail.js): tables, inline styles, the logos as
// PNGs from the live site, Georgia wherever web fonts don't load, a plain-text part. Everything typed
// by a writer or the team (the title, the note) is escaped.

import { EMAIL_LOGOS, SITE } from './fiftyToOneMail.js';
import { clauseUrl, isClause } from './fiftyToOneRules.js';

/** Part 5: what the writer reads under "The reason", and the rules it cites. */
export const INELIGIBLE_LINES = Object.freeze({
  not_first_novel: ['You’ve had a novel published before', ['3.2']],
  already_published: ['Your novel has already been published, whether in print, as an ebook or online', ['4.1']],
  has_agent: ['You have a literary agent', ['3.3']],
  not_complete: ['Your manuscript isn’t the complete novel', ['4.1', '6.4']],
  not_adult_fiction: ['Your novel isn’t adult fiction', ['4.1']],
  not_english: ['Your novel isn’t written in English', ['4.1']],
  word_count: ['Your novel isn’t between 40,000 and 100,000 words long', ['4.1']],
  name_in_manuscript: ['Your name appears in your manuscript or your synopsis, and entries are judged blind', ['6.5']],
  under_18: ['You’re under 18', ['3.1']],
  not_own_work: ['Your novel isn’t your own work as the rules define it', ['4.1', '4.3']],
  second_entry: ['You’ve already entered a novel, and each writer may enter only one', ['3.5', '6.2']],
});

export const INELIGIBLE_MAIL = Object.freeze({
  kicker: 'FIFTY TO ONE',
  title: 'Your entry can’t go forward.',
  thanks: 'Thank you for entering Fifty to One. We’ve checked your entry against the rules, and we’re sorry to tell you it isn’t eligible, so it won’t go to the judges.',
  mistake: 'If you think we’ve made a mistake, reply to this email and tell us why, and we’ll look at your entry again.',
  stored: 'Your manuscript and synopsis stay in private storage until we delete every manuscript on Saturday 8 May 2027. If you’d like yours deleted sooner, reply to this email and we’ll delete it straight away.',
  again: 'Thank you again for entering, and we hope you’ll keep writing.',
  wishes: 'With best wishes,',
  team: 'The Fifty to One team',
  partners: 'Calvary Scribblings and Linea House Publishing',
  footer: ['You’re receiving this because you entered Fifty to One at ', 'calvaryscribblings.co.uk/fifty-to-one', '. Questions? Reply to this email.'],
});

/** "About your Fifty to One entry: F2O-017", and "[Test] …" for a founder's test entry. */
export const ineligibleSubject = (entryNo, test = false) => `${test ? '[Test] ' : ''}About your Fifty to One entry: ${entryNo}`;

/**
 * The reason, as the writer reads it: { ok: true, words, rules } or { ok: false, error }.
 * `words` is the sentence before the citation; `rules` the clause numbers it cites.
 */
export function reasonFor({ reason, note = null, rule = null }) {
  if (reason === 'other') {
    const n = typeof note === 'string' ? note.trim() : '';
    if (!n) return { ok: false, error: 'note' };
    if (!isClause(rule)) return { ok: false, error: 'rule' };
    return { ok: true, words: n, rules: [rule] };
  }
  const line = INELIGIBLE_LINES[reason];
  return line ? { ok: true, words: line[0], rules: line[1] } : { ok: false, error: 'reason' };
}

const cite = (rules, link) => `(${rules.length > 1 ? 'rules' : 'rule'} ${rules.map(link).join(' and ')})`;
/** The reason as plain text: "Your novel isn’t adult fiction (rule 4.1)." */
export const reasonText = (r) => `${r.words} ${cite(r.rules, (n) => n)}.`;

const SERIF = "'Cormorant Garamond', Georgia, 'Times New Roman', serif";
const CAPS = "'Cinzel', Georgia, 'Times New Roman', serif";
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/**
 * The email. { entryNo, title, reason, note, rule, test } → { subject, html, text }, or throws when
 * the reason can't be written (an unknown reason, or "Other" without its note or rule).
 */
export function composeIneligible({ entryNo, title, reason, note = null, rule = null, test = false }) {
  const r = reasonFor({ reason, note, rule });
  if (!r.ok) throw new Error(`reason_${r.error}`);
  const L = INELIGIBLE_MAIL;
  const subject = ineligibleSubject(entryNo, test);
  const cs = EMAIL_LOGOS['calvary-scribblings-logo'];
  const lh = EMAIL_LOGOS['linea-house-publishing-logo'];
  const img = (m, alt) => `<img src="${SITE}/fifty-to-one-assets/${m.file}" width="${m.shownWidth}" height="${m.shownHeight}" alt="${alt}" style="display:block;border:0;outline:none;text-decoration:none;width:${m.shownWidth}px;height:${m.shownHeight}px">`;
  const label = (t) => `<p style="margin:0;font-family:${CAPS};font-size:12px;font-weight:700;letter-spacing:2px;line-height:1.3;color:#4A1A85">${t}</p>`;
  const body = (t, margin = '14px 0 0') => `<p style="margin:${margin};font-family:${SERIF};font-size:19px;font-weight:500;line-height:1.45;color:#1F1430">${t}</p>`;
  const reasonHtml = `${esc(r.words)} ${cite(r.rules, (n) => `<a href="${clauseUrl(n)}" style="color:#4A1A85">${n}</a>`)}.`;

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<title>${esc(subject)}</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Cinzel:wght@700&amp;family=Cormorant+Garamond:ital,wght@0,500;0,600;0,700;1,600&amp;display=swap">
</head>
<body style="margin:0;padding:0;background:#EDE8F2">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:#EDE8F2">About your entry ${esc(entryNo)}.</div>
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
<p style="margin:0;font-family:${CAPS};font-size:13px;font-weight:700;letter-spacing:3px;line-height:1.3;color:#4A1A85">${L.kicker}</p>
<h1 style="margin:8px 0 0;font-family:${SERIF};font-size:36px;font-weight:700;line-height:1.1;color:#2A0B4F">${L.title}</h1>
${body(L.thanks)}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:18px;background:#F5F0E8;border-radius:14px">
<tr><td style="padding:20px 22px">
${label('ENTRY NUMBER')}<p style="margin:2px 0 0;font-family:${CAPS};font-size:26px;font-weight:700;letter-spacing:1px;line-height:1.15;color:#5B23A0">${esc(entryNo)}</p>
<div style="height:12px;line-height:12px;font-size:12px">&nbsp;</div>
${label('TITLE')}<p style="margin:2px 0 0;font-family:${SERIF};font-size:20px;font-weight:600;font-style:italic;line-height:1.35;color:#1F1430">${esc(title)}</p>
<div style="height:12px;line-height:12px;font-size:12px">&nbsp;</div>
${label('THE REASON')}<p style="margin:2px 0 0;font-family:${SERIF};font-size:20px;font-weight:600;line-height:1.35;color:#1F1430;word-break:break-word">${reasonHtml}</p>
</td></tr>
</table>
${body(L.mistake, '18px 0 0')}
${body(L.stored)}
${body(L.again)}
<p style="margin:24px 0 0;font-family:${SERIF};font-size:19px;font-weight:500;line-height:1.4;color:#1F1430">${L.wishes}</p>
<p style="margin:4px 0 0;font-family:${SERIF};font-size:19px;font-weight:700;line-height:1.4;color:#1F1430">${L.team}</p>
<p style="margin:0;font-family:${SERIF};font-size:18px;font-weight:600;font-style:italic;line-height:1.4;color:#4A1A85">${L.partners}</p>
</td></tr>
<tr><td style="padding:20px 40px;background:#F5F0E8">
<p style="margin:0;font-family:${SERIF};font-size:15.5px;font-weight:600;font-style:italic;line-height:1.45;color:#5E5470">${L.footer[0]}<a href="${SITE}/fifty-to-one" style="color:#4A1A85">${L.footer[1]}</a>${L.footer[2]}</p>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;

  const text = [
    L.kicker, '', L.title, '', L.thanks, '',
    `ENTRY NUMBER: ${entryNo}`,
    `TITLE: ${title}`,
    `THE REASON: ${reasonText(r)}`,
    '',
    L.mistake, '', L.stored, '', L.again, '',
    L.wishes, L.team, L.partners, '',
    '—',
    `${L.footer[0]}${SITE}/fifty-to-one${L.footer[2]}`,
  ].join('\n');

  return { subject, html, text };
}
