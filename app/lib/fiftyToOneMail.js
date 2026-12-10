// FTO-2.4a — the Fifty to One confirmation email, from part 4 of the mock Ikenna approved on
// 8 December 2026, wording and all, with the entry's own details in place of the samples.
// Pure: no network. The entry Function sends it (functions/api/fifty-to-one/_mail.js); tests read it
// directly (tests/ci/fifty-to-one-mail.test.mjs).
//
// SAFE FOR MAIL APPS. Tables for layout and every style inline (no <style> rules a mail app would
// drop); the logos as PNG images from the live site, with their sizes set; Cormorant Garamond and
// Cinzel where a mail app loads web fonts, Georgia wherever it doesn't; a hidden preheader; and a
// plain-text version alongside. Everything a writer typed is escaped.

import { londonReceived, fileSize } from './fiftyToOneCopy.js';


// The email's logos: PNGs made by scripts/fifty-to-one/make-images.mjs (twice the drawn size).
// Written out here, not imported from fiftyToOneImages.json, so plain Node can load this module;
// tests/ci/fifty-to-one-mail.test.mjs holds them equal to the manifest.
export const EMAIL_LOGOS = Object.freeze({
  'calvary-scribblings-logo': { file: 'calvary-scribblings-logo-email.png', shownWidth: 48, shownHeight: 52 },
  'linea-house-publishing-logo': { file: 'linea-house-publishing-logo-email.png', shownWidth: 92, shownHeight: 40 },
});

export const SITE = 'https://calvaryscribblings.co.uk';
export const MAIL_SENDER_NAME = 'Calvary Scribblings';
export const MAIL_REPLY_TO = 'contact@calvaryscribblings.co.uk';   // FTO-2.6, rule 12.4

const SERIF = "'Cormorant Garamond', Georgia, 'Times New Roman', serif";
const CAPS = "'Cinzel', Georgia, 'Times New Roman', serif";
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const NEXT = [
  ['Thursday 28 January', 'The longlist of 25'],
  ['Thursday 25 February', 'The shortlist of ten'],
  ['Thursday 25 March', 'Five finalists'],
  ['Thursday 8 April', 'The winner'],
];

export const MAIL_LINES = Object.freeze({
  kicker: 'FIFTY TO ONE',
  title: 'Your entry is in.',
  thanks: 'Thank you for entering Fifty to One. Your novel has arrived safely, and these are its details.',
  keep: 'Keep this email. Your entry number is how we’ll refer to your novel from now on.',
  nextHeading: 'WHAT HAPPENS NEXT',
  next: 'Over the next few days we’ll check every entry against the rules. If anything about yours needs attention, we’ll write to you at this address.',
  // FTO-2.7 (Ikenna, 10 Dec 2026): the judges learn a finalist's name (rules 8.2, 11.2)
  blind: 'Entries are judged blind, so the judges don’t see your name unless your novel is a finalist. The longlist and shortlist are announced by title only, and writers are named with the five finalists.',
  stored: 'Your manuscript is stored privately. We delete every manuscript 30 days after the winner is announced, except the winner’s.',
  wishes: 'With best wishes,',
  team: 'The Fifty to One team',
  partners: 'Calvary Scribblings and Linea House Publishing',
  footer: ['You’re receiving this because you entered Fifty to One at ', 'calvaryscribblings.co.uk/fifty-to-one', '. Questions? Reply to this email.'],
});

/** The subject: "Your Fifty to One entry: F2O-017", and "[Test] …" for a founder's test entry. */
export const subjectFor = (entryNo, test = false) => `${test ? '[Test] ' : ''}Your Fifty to One entry: ${entryNo}`;

/**
 * The confirmation. `entry`: { entryNo, title, receivedAt, fileName, size, test }.
 * Returns { subject, html, text }.
 */
export function composeConfirmation({ entryNo, title, receivedAt, fileName, size, test = false }) {
  const L = MAIL_LINES;
  const received = londonReceived(receivedAt, { year: true });
  const manuscript = `${fileName || 'Your manuscript'}, ${fileSize(size)}`;
  const subject = subjectFor(entryNo, test);
  const cs = EMAIL_LOGOS['calvary-scribblings-logo'];
  const lh = EMAIL_LOGOS['linea-house-publishing-logo'];
  const img = (m, alt) => `<img src="${SITE}/fifty-to-one-assets/${m.file}" width="${m.shownWidth}" height="${m.shownHeight}" alt="${alt}" style="display:block;border:0;outline:none;text-decoration:none;width:${m.shownWidth}px;height:${m.shownHeight}px">`;
  const label = (t) => `<p style="margin:0;font-family:${CAPS};font-size:12px;font-weight:700;letter-spacing:2px;line-height:1.3;color:#4A1A85">${t}</p>`;
  const body = (t, extra = '') => `<p style="margin:${extra || '14px 0 0'};font-family:${SERIF};font-size:19px;font-weight:500;line-height:1.45;color:#1F1430">${t}</p>`;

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
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:#EDE8F2">Your entry number is ${esc(entryNo)}. Keep this email.</div>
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
${label('RECEIVED')}<p style="margin:2px 0 0;font-family:${SERIF};font-size:20px;font-weight:600;line-height:1.35;color:#1F1430">${esc(received)}</p>
<div style="height:12px;line-height:12px;font-size:12px">&nbsp;</div>
${label('MANUSCRIPT')}<p style="margin:2px 0 0;font-family:${SERIF};font-size:20px;font-weight:600;line-height:1.35;color:#1F1430;word-break:break-word">${esc(manuscript)}</p>
</td></tr>
</table>
${body(L.keep, '18px 0 0')}
<p style="margin:24px 0 0;font-family:${CAPS};font-size:14px;font-weight:700;letter-spacing:2px;line-height:1.3;color:#2A0B4F">${L.nextHeading}</p>
${body(esc(L.next).replace('against the rules', `against <a href="${SITE}/fifty-to-one/rules" style="color:#4A1A85">the rules</a>`), '10px 0 0')}
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-top:14px">
${NEXT.map(([d, w]) => `<tr><td style="padding:3px 0;font-family:${SERIF};font-size:19px;font-weight:500;line-height:1.4;color:#1F1430"><b style="font-weight:700">${d}</b> &middot; ${w}</td></tr>`).join('\n')}
</table>
${body(L.blind, '18px 0 0')}
${body(L.stored)}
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
    `${L.kicker}`,
    '',
    L.title,
    '',
    L.thanks,
    '',
    `ENTRY NUMBER: ${entryNo}`,
    `TITLE: ${title}`,
    `RECEIVED: ${received}`,
    `MANUSCRIPT: ${manuscript}`,
    '',
    L.keep,
    '',
    L.nextHeading,
    '',
    L.next,
    '',
    ...NEXT.map(([d, w]) => `${d} · ${w}`),
    '',
    L.blind,
    '',
    L.stored,
    '',
    L.wishes,
    L.team,
    L.partners,
    '',
    '—',
    `${L.footer[0]}${SITE}/fifty-to-one${L.footer[2]}`,
  ].join('\n');

  return { subject, html, text };
}
