// FTO-2.7 — the Fifty to One privacy note (/fifty-to-one/privacy), part 2 of the mock Ikenna approved
// on 10 December 2026, word for word. THE ONE COPY: the page draws it, and
// tests/ci/fifty-to-one-rules.test.mjs holds it to tests/fifty-to-one/privacy-part2.txt.
//
// What it promises is what the build does (docs/FIFTY-TO-ONE.md): the names keeper alone sees names
// and downloads real entries (rule 8.2, FTO-2.6); the bucket is London (europe-west2) and the
// database Belgium (europe-west1); a failed upload goes at once or within 24 hours (the staging
// sweep); 8 May deletes the files and every entrant's details but the winner's (FTO-2.6); a withdrawal
// or an account deletion leaves only the number, marked withdrawn; manuscripts never enter a backup
// (the guard's manifest mode), while the writers' details sit in backups for up to 60 days (the daily
// database backups' 30, and the guard's own 30 after the 8 May run).
//
// SHARE-1 (28 Dec 2026) added a finalist's proof of age and identity, drafts and notes (rule 7.2). They go to an
// address only the names keeper reads, which is still OWED (docs/FIFTY-TO-ONE.md).
//
// "Last updated" is the London date it went live: change PRIVACY_VERSION whenever the text changes.

import { longDate, RULES_PATH } from './fiftyToOneRules.js';

export const PRIVACY_VERSION = '2026-12-28';
export const PRIVACY_UPDATED = longDate(PRIVACY_VERSION);
export const PRIVACY_TITLE = 'Fifty to One — Privacy note';
export const PRIVACY_SUBTITLE = 'What we keep when you enter, who sees it and when we delete it';

const MAIL = ['contact@calvaryscribblings.co.uk', 'mailto:contact@calvaryscribblings.co.uk'];

/** The lead paragraph, set larger, before the sections. `links`: [words, href]. */
export const PRIVACY_INTRO = Object.freeze({
  text: 'This note covers your entry to Fifty to One. Your Calvary account itself, which you need to enter, is covered by our main privacy policy.',
  links: [['privacy policy', '/privacy']],
});

/** Each section: a heading, then paragraphs (`text`) or a list (`items`), or a line and a list. */
export const PRIVACY_SECTIONS = Object.freeze([
  {
    title: 'Who we are',
    text: 'Fifty to One is run by Calvary Scribblings (Calvary Media UK Ltd, company number 17034179) in partnership with Linea House Publishing. Calvary Media UK Ltd is responsible for your information under UK data protection law. You can reach us at contact@calvaryscribblings.co.uk.',
    links: [MAIL],
  },
  {
    title: 'What we keep',
    text: 'When you enter, we keep:',
    items: [
      'your full name, and your pen name if you give one',
      'your email address, which is your account’s verified address',
      'your country of residence',
      'your novel’s title, its word count and your synopsis',
      'your manuscript, and the name of the file you sent',
      'the boxes you ticked, the date of the rules you agreed to and the time your entry arrived',
      'a link between your entry and your Calvary account, so that each account enters once',
      'a record of the emails we send you about your entry',
      'if you’re a finalist, any proof of age and identity, drafts or notes we ask you to send',
    ],
  },
  {
    title: 'Why we keep it',
    text: 'We use it only to run the competition you entered: to check each entry is eligible, to keep to one entry per writer, to write to you about your entry, to judge entries blind, to announce the results and, if you win, to arrange your prize and your publishing deal. Our basis for this is the agreement you make with us when you enter, by agreeing to the rules.',
  },
  {
    title: 'Who sees what',
    items: [
      'Your manuscript and synopsis are never made public. They’re kept in private storage, with no public link.',
      'Your name and contact details are kept apart from your entry. One person at Calvary Scribblings who isn’t a judge sees them, so they can check eligibility and take names out of entries before the judges read them. They’re also the only one on our team who downloads the files you sent, and each time they open the list of names, it’s recorded.',
      'If you’re a finalist and we ask for proof of age and identity, drafts or notes, only that same person sees them.',
      'The rest of our team sees your entry’s number, title, word count, country and the time it arrived, but not your name.',
      'The judges see your entry number, title, synopsis and manuscript, and never your contact details. They learn your name only if your novel is a finalist. They read entries on our website, except in round three, when each judge reads the ten shortlisted novels as copies marked with the judge’s own name.',
      'If your novel is a finalist, we publish your name, or your pen name if you gave one, with your novel’s title and your Spotlight interview.',
      'If you win, we share your manuscript and contact details with Linea House Publishing for your publishing deal.',
      'We never sell your information or share it with advertisers.',
    ],
  },
  {
    title: 'Who helps us',
    text: 'Google stores your entry for us: your manuscript and synopsis in London, and your details in Belgium. Resend sends our emails, and Cloudflare runs our website. They handle your information only on our instructions. Where any of them handles it outside the UK, it’s protected as UK law requires.',
  },
  {
    title: 'How long we keep it',
    items: [
      'If a file fails our checks, or an entry doesn’t finish, the upload is deleted straight away, or within 24 hours at most.',
      'Manuscripts and synopses are deleted on Saturday 8 May 2027, 30 days after the winner is announced — all except the winner’s, which we keep for the publishing deal.',
      'On the same day we delete every entrant’s name, email and the other details of their entry. We keep only the results we’ve published, and the winner’s details.',
      'If you withdraw, or delete your Calvary account, we delete your entry at once: your manuscript, your synopsis and your details. Only your entry number stays, marked as withdrawn.',
      'Anyone who downloads your entry to check it or judge it deletes their copy when judging ends.',
      'Our database backups keep copies of your details for up to 60 days before they expire. Your manuscript and synopsis are never copied into our backups.',
      'Resend keeps its own record of the emails it sends for us, under its own policy.',
      'Proof of age and identity, drafts and notes are deleted as soon as we’ve checked them.',
    ],
  },
  {
    title: 'Your rights',
    text: 'You can ask for a copy of what we hold about you, ask us to correct it or ask us to delete it: email contact@calvaryscribblings.co.uk with your entry number. You can withdraw your entry at any time before the winner is announced (rule 11.3). If you’re unhappy with how we’ve handled your information, you can complain to the Information Commissioner’s Office at ico.org.uk.',
    links: [MAIL, ['11.3', `${RULES_PATH}#c-11-3`], ['ico.org.uk', 'https://ico.org.uk']],
  },
  {
    title: 'Changes to this note',
    text: 'If we change this note, we’ll post the new version here with its date.',
  },
]);

/** The note as plain text (the test compares it with the fixture). */
export function privacyAsText() {
  const out = [PRIVACY_TITLE, PRIVACY_SUBTITLE, `Last updated: ${PRIVACY_UPDATED}`, '', PRIVACY_INTRO.text];
  for (const s of PRIVACY_SECTIONS) {
    out.push('', s.title);
    if (s.text) out.push(s.text);
    for (const i of s.items || []) out.push(`• ${i}`);
  }
  return `${out.join('\n')}\n`;
}
