// FTO-2.3 — every word the Fifty to One entry form shows, from the mock Ikenna approved on
// 8 December 2026 (parts 1–3: the form, its other states, and every message, word for word).
// One place, so a reason the server or the check can give is never shown without words:
// tests/ci/fifty-to-one-copy.test.mjs holds every code to a message here.

export const ENTRY_COPY = Object.freeze({
  kicker: 'ENTER',
  formTitle: 'Enter your novel.',
  formWhen: 'Entries close at 23:59 London time on Monday 11 January, or as soon as 50 entries are in.',
  signedInAs: (email) => `Signed in as ${email} · Not you? `,
  signOut: 'Sign out',

  aboutYou: 'ABOUT YOU',
  fullName: 'Full name',
  fullNameHint: 'Kept apart from your entry. Judges never see it.',
  penName: 'Pen name',
  optional: '(optional)',
  penNameHint: 'If you write under another name.',
  email: 'Email',
  verified: 'Verified',
  emailHint: 'Your confirmation goes here.',
  country: 'Country you live in',
  countryChoose: 'Choose your country',

  yourNovel: 'YOUR NOVEL',
  title: 'Title',
  wordCount: 'Word count',
  wordCountHint: 'Between 40,000 and 100,000 words.',
  synopsis: 'Synopsis',
  synopsisHint: 'Up to 500 words. Leave your name out of it.',
  synopsisCount: (n) => `${n} of 500 words`,

  yourManuscript: 'YOUR MANUSCRIPT',
  manuscript: 'Manuscript',
  change: 'Change',
  choose: 'Choose',
  noFile: 'No file chosen yet',
  manuscriptHint: 'A .docx or .pdf of the complete novel, up to 10 MB.',
  fileKind: (kind, size) => `${kind === 'pdf' ? 'PDF' : 'Word document'} · ${size}`,

  beforeYouSend: 'BEFORE YOU SEND',
  // The ticks, in order; keys match CONSENTS in app/lib/fiftyToOneEntry.js. The last carries the
  // word "rules", which links to the rules once they are published.
  consents: Object.freeze({
    adult: 'I’m 18 or over.',
    firstNovel: 'This is my first novel.',
    completeUnpublishedUnagented: 'It’s complete, unpublished and unagented.',
    adultFictionEnglish: 'It’s adult fiction, written in English.',
    ownWork: 'It’s my own work.',
    nameKeptOut: 'My name isn’t in the manuscript or the synopsis.',
    agreeRules: ['I agree to ', 'the rules', '.'],   // FTO-2.7: 'the rules' is the link (to /fifty-to-one/rules, in a new tab)
  }),
  send: 'Send my entry',
  sendHint: 'You can enter only once, so check everything before you send.',

  // ── the other states (mock part 2) ──
  signedOutBody: 'Sign in with your Calvary account to enter. It’s one entry per account.',
  signIn: 'Sign in to enter',
  signedOutHint: 'No account yet? You can make one as you sign in.',

  unverifiedTitle: 'Confirm your email first.',
  unverifiedBody: (email) => `We sent a link to ${email} when you joined. Open it, then come back here to enter.`,
  sendLinkAgain: 'Send the link again',
  linkSent: 'Link sent',
  wrongAddress: ['Wrong address? You can change it in ', 'your account', '.'],

  enteredTitle: 'You’ve entered Fifty to One.',
  enteredBody: (no) => [`Your entry number is ${no}, for `, ' It’s one entry per account.'],
  longlist: 'The longlist of 25 is announced on Thursday 28 January.',

  sending: 'Sending your entry…',
  sendingHint: 'Keep this page open until it’s done.',
  sendingButton: 'Sending…',

  sentTitle: 'Your entry is in.',
  yourNumber: 'YOUR ENTRY NUMBER',
  keepNumber: 'Keep this number. It’s how we’ll refer to your novel from now on.',
  emailed: (email) => ` We’ve emailed a confirmation to ${email}.`,
  titleLabel: 'TITLE',
  receivedLabel: 'RECEIVED',

  closedTitle: 'Entries are closed.',
  closedBody: 'Fifty to One closed at 23:59 on Monday 11 January. The longlist of 25 is announced on Thursday 28 January.',
  fullTitle: 'All 50 places are taken.',
  fullBody: 'Entries closed when the 50th arrived. If places free up, we may reopen entries here.',

  // Not in the mock: a founder's test mode (F10), seen only by Ikenna and the other founder.
  testMode: 'Test mode: this entry is numbered T- and never counts towards the 50.',
});

// ── messages (mock part 3) ─────────────────────────────────────────────────────────────────
// The manuscript: one message per group in MANUSCRIPT_REASONS (app/lib/fiftyToOneEntry.js).
export const MANUSCRIPT_MESSAGES = Object.freeze({
  wrong_type: 'This file isn’t a .docx or a PDF. Save your novel as one of those and choose it again.',
  old_word_format: 'This is an older Word file (.doc). Save it as a .docx or a PDF and choose it again.',
  word_template: 'This is a Word template, not a document. Save it as a .docx or a PDF and choose it again.',
  too_large: 'This file is over 10 MB. Save a smaller copy and choose it again.',
  empty: 'This file is empty. Choose your manuscript again.',
  unreadable: 'We couldn’t open this file. It may be damaged. Save a fresh copy and choose that.',
  encrypted: 'This file is password-protected. Save a copy without the password and choose that.',
  type_mismatch: 'This file’s name doesn’t match what’s inside it. Save it again as a .docx or a PDF.',
  macros: 'This Word file contains macros, which we can’t accept. Save it as a plain Word document (.docx) or a PDF.',
  embedded_object: 'This Word file contains an embedded object we can’t accept. Save it as a PDF and send that instead.',
  remote_link: 'This Word file links to a template on another computer or website. Save it as a PDF and send that instead.',
  pdf_active_content: 'This PDF contains scripts, attached files or a form, which we can’t accept. Export a plain PDF from your writing app and choose that.',
  // FTO-3.1, ruling 5 (Ikenna's words, 10 Dec 2026)
  no_text: 'We can’t read any text in this file. Send it as a .docx, or as a PDF saved from your writing software rather than scanned.',
});

// The form's own fields: by field, then by the code validateEntryFields gives.
export const FIELD_MESSAGES = Object.freeze({
  fullName: 'Enter your full name.',
  country: 'Choose the country you live in.',
  title: 'Enter your novel’s title.',
  wordCountNotNumber: 'Enter your word count as a number, such as 72,000.',
  wordCountRange: 'Your novel must be between 40,000 and 100,000 words.',
  synopsisMissing: 'Add a synopsis of up to 500 words.',
  synopsisLong: (n) => `Your synopsis is ${n} words. Bring it down to 500 or fewer.`,
  manuscript: 'Choose your manuscript.',
  // FTO-5.1 (Ikenna, 28 Dec 2026): on Send, when the browser can no longer read the file
  manuscriptChanged: 'This file has changed or moved since you chose it, so nothing was sent. Choose it again.',
  consents: 'Tick every box. Each one is a condition of entry.',
});

// When the writer sends. FTO-3.4 (Ikenna's rulings, 10 Dec 2026, word for word): `dropped` when the
// connection drops before the page hears back; `busy` when an entry from the same account is still
// being saved (409); `already_entered` reworded. A failure the Function reports, the 503 'busy' from a
// failed reservation included, keeps `failed`.
export const SEND_MESSAGES = Object.freeze({
  closed: 'Entries closed before your entry arrived. We’re sorry — it hasn’t been entered, and your file won’t be kept.',
  full: 'The last place was taken while your entry was on its way. We’re sorry — it hasn’t been entered, and your file won’t be kept.',
  already_entered: 'This account has already entered Fifty to One — your entry number is in the email we sent you. It’s one entry per account.',
  email_unverified: 'Confirm your email first. We’ve sent you a link.',
  busy: 'Your entry from a moment ago is still being saved. If no email with your entry number arrives within 15 minutes, send it again.',
  dropped: 'The connection dropped before we could confirm your entry. It may still have arrived — if it did, an email with your entry number is on its way, so check your inbox before you send it again.',
  failed: 'Your entry didn’t arrive. Check your connection and send it again.',
});

/** The message for the Function's answer: a 409 'busy' is an entry still being saved; a 503 'busy' failed. */
export function sendMessage(status, code) {
  if (code === 'busy') return status === 409 ? SEND_MESSAGES.busy : SEND_MESSAGES.failed;
  return Object.hasOwn(SEND_MESSAGES, code ?? '') && code !== 'dropped' ? SEND_MESSAGES[code] : SEND_MESSAGES.failed;
}

/** The message for one field error code from validateEntryFields. */
export function fieldMessage(field, code, { synopsisWords } = {}) {
  if (field === 'wordCount') return code === 'too_short' || code === 'too_long' ? FIELD_MESSAGES.wordCountRange : FIELD_MESSAGES.wordCountNotNumber;
  if (field === 'synopsis') return code === 'too_long' ? FIELD_MESSAGES.synopsisLong(synopsisWords ?? 500) : FIELD_MESSAGES.synopsisMissing;
  if (field === 'consents') return FIELD_MESSAGES.consents;
  return FIELD_MESSAGES[field] || null;
}

/** "Tuesday 5 January, 09:41 London time" (and the year, for the email). */
export function londonReceived(ms, { year = false } = {}) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return `${p.weekday} ${p.day} ${p.month}${year ? ` ${p.year}` : ''}, ${p.hour}:${p.minute} London time`;
}

/** "1.4 MB", "820 KB". */
export function fileSize(bytes) {
  return bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
