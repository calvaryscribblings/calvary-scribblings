// FTO-2.7 — the Fifty to One rules, as Ikenna approved them on 10 December 2026 (the editorial
// chat's text of 9 December, part 6 of the mock). THE ONE COPY: the rules page draws it, emails cite
// its clause numbers, and tests/ci/fifty-to-one-rules.test.mjs holds it to that text CHARACTER FOR
// CHARACTER (tests/fifty-to-one/rules-part6.txt). House style is already applied: never normalise
// the punctuation. The one change from part 6: 11.5's "[link to the privacy note]" is the link.
// FTO-5 (28 Dec 2026): 4.1, 4.3, 7.2 and the "What changed" line, in Ikenna's words, here and there.
//
// CHANGING THE TEXT: change it here AND in the fixture, and move RULES_VERSION
// (app/lib/fiftyToOneEntry.js) to the London date the change goes live. "Last updated" is drawn
// from RULES_VERSION, so the two can't disagree. Rule 12.2: "Any change is posted here with the
// date it was made."
//
// Pure data: no imports beyond the version, so plain Node and the emails can load it.

import { RULES_VERSION } from './fiftyToOneEntry.js';

export const RULES_TITLE = 'Fifty to One — Rules';
export const RULES_SUBTITLE = 'A debut novel competition from Calvary Scribblings and Linea House Publishing';
export const RULES_PATH = '/fifty-to-one/rules';
export const PRIVACY_PATH = '/fifty-to-one/privacy';

/** "10 December 2026" from "2026-12-10" (a London calendar date; no clock involved). */
export function longDate(iso) {
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
  return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}` : '';
}
export const RULES_UPDATED = longDate(RULES_VERSION);
/** FTO-5: what the last change was, under "Last updated" (Ikenna, 28 Dec 2026). Each number links to its clause. */
export const RULES_CHANGED = 'What changed: 4.1 and 4.3 now cover a novel first written in another language, and 7.2 lets us ask a finalist for dated drafts or notes.';
export const RULES_CHANGED_CLAUSES = Object.freeze(['4.1', '4.3', '7.2']);

/** The anchor of a clause: "4.1" → "c-4-1" (as the mock, so emails can link straight to it). */
export const clauseId = (n) => `c-${String(n).replace('.', '-')}`;
/** The absolute address of a clause, for emails. */
export const clauseUrl = (n) => `https://calvaryscribblings.co.uk${RULES_PATH}#${clauseId(n)}`;

// How the page marks the text up. None of it changes a character: a link wraps words already in the
// clause, and a lead is the clause's own opening words, set bold.
//   links: [words, href]; lead: the opening words set bold (8.3–8.7); itemLead: in a list item,
//   the words before " — " set bold (9.1).
export const MARKS = Object.freeze({
  '6.1': { links: [['calvaryscribblings.co.uk/fifty-to-one', '/fifty-to-one']] },
  '6.5': { links: [['8.2', '#c-8-2']] },
  '8.3': { lead: 'Round one · 50 to 25.' },
  '8.4': { lead: 'Round two · 25 to ten.' },
  '8.5': { lead: 'Round three · ten to five.' },
  '8.6': { lead: 'The final · five to one.' },
  '8.7': { lead: 'Stepping aside.' },
  '9.1': { itemLead: ' — ' },
  '9.4': { links: [['calvaryscribblings.co.uk/fifty-to-one', '/fifty-to-one']] },
  '11.3': { links: [['contact@calvaryscribblings.co.uk', 'mailto:contact@calvaryscribblings.co.uk']] },
  '11.5': { links: [['calvaryscribblings.co.uk/fifty-to-one/privacy', PRIVACY_PATH]] },
  '12.4': { links: [['contact@calvaryscribblings.co.uk', 'mailto:contact@calvaryscribblings.co.uk']] },
});

export const RULES_SECTIONS = Object.freeze([
  {
    n: '1',
    title: 'The competition',
    clauses: [
      {
        n: '1.1',
        text: 'Fifty to One is a competition for debut novels, run by Calvary Scribblings (Calvary Media UK Ltd, company number 17034179) in partnership with Linea House Publishing.'
      },
      {
        n: '1.2',
        text: 'It takes the first 50 eligible novels entered and reads them down to one winner, over three rounds and a final.'
      },
      {
        n: '1.3',
        text: 'It is free to enter. You need a free Calvary account, but not a membership.'
      }
    ]
  },
  {
    n: '2',
    title: 'The prize',
    clauses: [
      {
        n: '2.1',
        text: 'The winner receives a publishing deal with Linea House Publishing and a £150 cash prize from Calvary Scribblings.'
      },
      {
        n: '2.2',
        text: 'Details of the publishing deal to follow.'
      },
      {
        n: '2.3',
        text: 'Calvary Scribblings pays the £150 by bank transfer within 30 days of the winner’s announcement, in pounds sterling or the equivalent in the winner’s own currency.'
      },
      {
        n: '2.4',
        text: 'The prize is the winner’s alone: it can’t be transferred to anyone else or exchanged for anything else.'
      }
    ]
  },
  {
    n: '3',
    title: 'Who can enter',
    clauses: [
      {
        n: '3.1',
        text: 'Fifty to One is open to writers anywhere in the world aged 18 and over.'
      },
      {
        n: '3.2',
        text: 'You must not have had a novel published before, whether by a publisher or by yourself. Published short stories, poems and non-fiction don’t count against you.'
      },
      {
        n: '3.3',
        text: 'You must not have a literary agent.'
      },
      {
        n: '3.4',
        text: 'The judges, their close family and anyone involved in running the competition can’t enter, and nor can employees or advisors of Calvary Scribblings or Linea House Publishing. Calvary Scribblings’ contracted contributors are welcome to.'
      },
      {
        n: '3.5',
        text: 'Each writer may enter one novel.'
      }
    ]
  },
  {
    n: '4',
    title: 'The novel',
    clauses: [
      {
        n: '4.1',
        text: 'Your novel must be:',
        items: [
          'complete',
          'unpublished: not published in print, as an ebook or online, in any language — self-publishing included',
          'adult fiction (not children’s or young adult), written in English',
          'between 40,000 and 100,000 words long',
          'your own work'
        ]
      },
      {
        n: '4.2',
        text: 'Extracts of up to 5,000 words that have appeared in a magazine, an anthology or online don’t count as publication.'
      },
      {
        n: '4.3',
        text: 'Your own work means the writing is yours. If you wrote your novel in another language, your own translation of it into English counts as your own work. Using AI as an assistant — for research, say, or to check spelling and grammar — is fine. A novel written by AI is not eligible.'
      },
      {
        n: '4.4',
        text: 'You may send your novel to agents, publishers and other competitions while it is entered. But if you sign with a literary agent, or your novel is offered a publishing contract, before the winner is announced, tell us straight away: your entry will be withdrawn.'
      }
    ]
  },
  {
    n: '5',
    title: 'When to enter',
    clauses: [
      {
        n: '5.1',
        text: 'Entries open at 00:00 London time (GMT) on Tuesday 5 January 2027. They close at 23:59 London time on Monday 11 January 2027, or as soon as 50 entries have been received, if that comes first.'
      },
      {
        n: '5.2',
        text: 'We don’t publish how many entries have been received. The page shows only whether entries are open or closed.'
      },
      {
        n: '5.3',
        text: 'An entry ruled ineligible frees its place. If places are freed before 23:59 on Monday 11 January, we may reopen entries to fill them, and we’ll say so on the page; entries don’t reopen after that. There are never more than 50 entries.'
      },
      {
        n: '5.4',
        text: 'If fewer than 50 eligible entries have been received when entries close, the competition goes ahead with those.'
      }
    ]
  },
  {
    n: '6',
    title: 'How to enter',
    clauses: [
      {
        n: '6.1',
        text: 'Enter at calvaryscribblings.co.uk/fifty-to-one while entries are open, signed in to your Calvary account. Your account needs a verified email address: your confirmation and every email about your entry go there.'
      },
      {
        n: '6.2',
        text: 'One entry per account. Please don’t enter again under another account or another name.'
      },
      {
        n: '6.3',
        text: 'The form asks for:',
        items: [
          'your full name',
          'a pen name, if you write under one (optional)',
          'your email address (your account’s verified address)',
          'your country of residence',
          'your novel’s title',
          'its word count',
          'a synopsis of up to 500 words',
          'the manuscript'
        ]
      },
      {
        n: '6.4',
        text: 'The manuscript must be the complete novel, as a single .docx or .pdf file of up to 10 MB. Files with macros, scripts or other files hidden inside them are refused.'
      },
      {
        n: '6.5',
        text: 'Keep your name, and any pen name, out of the manuscript and the synopsis: no title page, header, footer or acknowledgements that name you. Judging is blind (see 8.2).'
      },
      {
        n: '6.6',
        text: 'Before you submit, you confirm that:',
        items: [
          'you are 18 or over',
          'this is your first novel',
          'it is complete, unpublished and unagented',
          'it is adult fiction in English',
          'it is your own work',
          'your name is not in the manuscript or synopsis',
          'you agree to these rules'
        ]
      },
      {
        n: '6.7',
        text: 'When you submit, you get an entry number (F2O-001, F2O-002 and so on) on screen and by email. Please quote it whenever you write to us.'
      },
      {
        n: '6.8',
        text: 'Once submitted, an entry can’t be changed or replaced: the file you send is the one that is judged.'
      }
    ]
  },
  {
    n: '7',
    title: 'Eligibility',
    clauses: [
      {
        n: '7.1',
        text: 'We check every entry against these rules, including its word count, after it arrives. If yours is ruled ineligible, we’ll email you with the reason.'
      },
      {
        n: '7.2',
        text: 'We may check eligibility at any stage, and may ask a finalist for proof of age and identity, and for dated drafts or notes of the novel. An entry found to break these rules is removed, even after an announcement, and any prize it has won is withdrawn.'
      }
    ]
  },
  {
    n: '8',
    title: 'How the judging works',
    clauses: [
      {
        n: '8.1',
        text: 'The judges are Ezioma Kalu, Ever Obi, Rosemary Okafor, Ikenna Okeh (Publisher, Linea House) and Ikenna Okpara (Founder, Calvary Scribblings). Judging runs from Friday 15 January to Thursday 8 April 2027.'
      },
      {
        n: '8.2',
        text: 'Judging is blind. Writers’ names are removed before entries reach the judges, by someone at Calvary Scribblings who is not on the panel. Judges see only an entry’s number, title, synopsis and manuscript, and no judge learns who wrote what until the five finalists are named.'
      },
      {
        n: '8.3',
        text: 'Round one · 50 to 25. Each entry goes to two judges, who read its synopsis and first 5,000 words and score it out of ten against one question: how much do I want to read the rest of this book? An entry’s mark is the average of its two scores. Where the two scores are five or more points apart, a third judge reads it and all three count. The 25 highest marks make the longlist; a tie at 25th place is settled by a third reading.'
      },
      {
        n: '8.4',
        text: 'Round two · 25 to ten. All five judges read the synopsis and first 15,000 words of every longlisted novel and score each out of ten against the same question. The ten highest marks make the shortlist.'
      },
      {
        n: '8.5',
        text: 'Round three · ten to five. All five judges read the ten shortlisted novels in full and rank them from one to ten. The five with the best average ranking are the finalists.'
      },
      {
        n: '8.6',
        text: 'The final · five to one. The panel meets to choose the winner. The meeting is chaired by one of the three invited judges — Ezioma Kalu, Ever Obi or Rosemary Okafor — who holds the casting vote.'
      },
      {
        n: '8.7',
        text: 'Stepping aside. A judge who recognises an entry — a writer they know, or a book they have edited or seen before — says so and steps aside on it. In round one another judge reads it in their place; in later rounds its marks and rankings are averaged across the judges who read it, so one judge fewer never counts against it.'
      },
      {
        n: '8.8',
        text: 'Judges keep everything they read confidential. They never share entries, and they delete them when judging ends.'
      },
      {
        n: '8.9',
        text: 'The judges’ decisions are final. We can’t give feedback on individual entries.'
      }
    ]
  },
  {
    n: '9',
    title: 'Key dates and announcements',
    clauses: [
      {
        n: '9.1',
        text: 'Key dates, London time:',
        items: [
          'Tuesday 5 January 2027, 00:00 — entries open',
          'Monday 11 January 2027, 23:59 — entries close (sooner if all 50 places are taken)',
          'Thursday 28 January — longlist of 25 announced',
          'Thursday 25 February — shortlist of ten announced',
          'Thursday 25 March — five finalists announced, each with a Spotlight interview',
          'Thursday 8 April — winner announced'
        ]
      },
      {
        n: '9.2',
        text: 'The longlist and shortlist are announced by title only. Writers are named with the five finalists, under their pen name if they gave one.'
      },
      {
        n: '9.3',
        text: 'We contact each finalist before the finalists are announced. By entering, you agree that if your novel is a finalist, we may name you, and you will give a Spotlight interview for Calvary Scribblings before the winner is announced.'
      },
      {
        n: '9.4',
        text: 'Announcements are made at calvaryscribblings.co.uk/fifty-to-one. If we ever have to move a date, the new date is posted there.'
      }
    ]
  },
  {
    n: '10',
    title: 'Your rights',
    clauses: [
      {
        n: '10.1',
        text: 'You keep the copyright in your novel. Entering gives Calvary Scribblings and Linea House Publishing permission only to copy your entry for checking and judging, and to publish its title — and, if it is a finalist, your name and your Spotlight interview.'
      },
      {
        n: '10.2',
        text: 'Your manuscript and synopsis are never made public.'
      }
    ]
  },
  {
    n: '11',
    title: 'Your privacy',
    clauses: [
      {
        n: '11.1',
        text: 'Your entry is kept in private storage, with no public link. Only the people running the competition see it, and the judges see it without your name.'
      },
      {
        n: '11.2',
        text: 'Your name and contact details are kept apart from your entry. Judges never see your contact details, and they learn your name only if your novel is a finalist.'
      },
      {
        n: '11.3',
        text: 'You can withdraw at any time before the winner is announced by emailing contact@calvaryscribblings.co.uk with your entry number. Deleting your Calvary account also withdraws your entry and deletes it.'
      },
      {
        n: '11.4',
        text: 'Manuscripts are deleted on Saturday 8 May 2027, 30 days after the winner is announced — all except the winner’s, which is kept for the publishing deal.'
      },
      {
        n: '11.5',
        text: 'Our privacy note for Fifty to One explains more: calvaryscribblings.co.uk/fifty-to-one/privacy'
      }
    ]
  },
  {
    n: '12',
    title: 'General',
    clauses: [
      {
        n: '12.1',
        text: 'By entering, you agree to these rules.'
      },
      {
        n: '12.2',
        text: 'We’ll change these rules only if something outside our control makes it necessary. Any change is posted here with the date it was made.'
      },
      {
        n: '12.3',
        text: 'These rules are governed by the law of England and Wales.'
      },
      {
        n: '12.4',
        text: 'Questions: contact@calvaryscribblings.co.uk'
      }
    ]
  }
]);

/** Every clause number, in order: "1.1" … "12.4". */
export const CLAUSES = Object.freeze(RULES_SECTIONS.flatMap((s) => s.clauses.map((c) => c.n)));
export const isClause = (n) => CLAUSES.includes(n);

/** The rules as plain text, laid out as part 6 is (the test compares this to the fixture). */
export function rulesAsText() {
  const out = [RULES_TITLE, RULES_SUBTITLE, `Last updated: ${RULES_UPDATED}`, RULES_CHANGED];
  for (const s of RULES_SECTIONS) {
    out.push('', `${s.n}. ${s.title}`);
    for (const c of s.clauses) {
      out.push(`${c.n} ${c.text}`);
      for (const i of c.items || []) out.push(`• ${i}`);
    }
  }
  return `${out.join('\n')}\n`;
}
