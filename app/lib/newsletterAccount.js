// MKT-1 — THE NEWSLETTER ON AN ACCOUNT: the tick box when someone joins, and what follows from it.
//
//   users_private/{uid}/newsletter = { answer, at, place, words, joined? }
//
//   answer  true for a yes, false for the library card's "No thanks". A box left empty writes nothing.
//   at      when they answered · place: which form asked · words: what the form said
//   joined  when their address reached the list. Until then every visit tries again.
//
// ⭑ THE ORDER. The account is complete before any of this runs, and nothing here can undo it or hold
// it up: the answer is its own write, after the account's, and the join its own request after that.
//
// ⭑ ONLY A CONFIRMED ADDRESS JOINS. Google and Apple hand over a confirmed one, so they join at once.
// An email account joins the first time the site sees it confirmed (AuthModal's poll, or the next
// visit), so nobody can put someone else's address on the list by making an account with it.
//
// It joins ONCE. After `joined` is written this never asks the Worker again, so a reader who leaves
// by the link in an issue stays left.
//
// No Firebase import at the top: `node --test` drives it with stand-ins.

import { joinNewsletter } from './newsletter.js';

export const NEWSLETTER_ASK = {
  tick: 'Send me the Friday newsletter: new stories, new books and what’s coming up.',
  under: 'One email a week. You can leave at any time.',
};
export const NEWSLETTER_CARD_COPY = {
  title: 'Want the Friday newsletter?',
  body: 'New stories, new books and what’s coming up, once a week.',
  yes: 'Yes please',
  no: 'No thanks',
};
// The words a reader agreed to, as kept with their yes.
export const WORDS_SHOWN = {
  'sign-up': `${NEWSLETTER_ASK.tick} ${NEWSLETTER_ASK.under}`,
  completion: `${NEWSLETTER_ASK.tick} ${NEWSLETTER_ASK.under}`,
  'library-card': `${NEWSLETTER_CARD_COPY.title} ${NEWSLETTER_CARD_COPY.body}`,
};

/** The library card waits this long after an account is made (Ikenna, 28 Dec 2026): someone who has just
 *  left the tick box empty isn't asked again. An account with no readable date isn't asked. */
export const CARD_AFTER_MS = 30 * 86400000;
export const oldEnoughForCard = (user, now) => now - Date.parse(user?.metadata?.creationTime) >= CARD_AFTER_MS;

/** A yes, or a no: they have been asked, and nothing asks them again. */
export const hasAnswered = (rec) => typeof rec?.answer === 'boolean';

const pathOf = (uid) => `users_private/${uid}/newsletter`;

/** The database, through the page's own client. Loaded when first needed. */
const live = {
  read: async (path) => {
    const [{ getApp }, { getDatabase, ref, get }, { readWithDeadline }] = await Promise.all([import('firebase/app'), import('firebase/database'), import('./reliableRead.js')]);
    return (await readWithDeadline(() => get(ref(getDatabase(getApp()), path)))).val();
  },
  write: async (path, value) => {
    const [{ getApp }, { getDatabase, ref, set }] = await Promise.all([import('firebase/app'), import('firebase/database')]);
    await set(ref(getDatabase(getApp()), path), value);
  },
  join: joinNewsletter,
  now: () => Date.now(),
  wait: (ms) => new Promise((r) => setTimeout(r, ms)),
};

/** The reader's answer, or null if they have never been asked. Throws if it can't be read. */
export const readAnswer = (uid, deps = live) => deps.read(pathOf(uid));

/** Keep the answer. Tried twice; → whether it was kept. It never throws. */
export async function keepAnswer(uid, { answer, place }, deps = live) {
  const rec = { answer: answer === true, at: deps.now(), place, words: WORDS_SHOWN[place] };
  for (const last of [false, true]) {
    try { await deps.write(pathOf(uid), rec); return true; } catch (err) {
      if (last) { console.warn('[newsletter] the answer was not kept:', err?.code || err?.name); return false; }
      await deps.wait(2000);
    }
  }
}

const running = new Map();   // one join per account at a time in this tab

/**
 * Put a confirmed reader who said yes on the list, if they aren't yet.
 * → 'nothing' | 'waiting' (address not confirmed) | 'joined' | 'already' | 'later' | 'failed'. It never throws.
 */
export function joinIfDue(user, deps = live) {
  if (!user || user.isAnonymous) return Promise.resolve('nothing');
  if (!user.emailVerified || !user.email) return Promise.resolve('waiting');
  if (running.has(user.uid)) return running.get(user.uid);
  const go = async () => {
    const rec = await deps.read(pathOf(user.uid));
    if (rec?.answer !== true || rec.joined) return 'nothing';
    const r = await deps.join({ email: user.email, name: user.displayName, place: rec.place });
    if (r !== 'joined' && r !== 'already') return r === 'later' ? 'later' : 'failed';
    await deps.write(`${pathOf(user.uid)}/joined`, deps.now());
    return r;
  };
  // and one at a time across this browser's tabs, where it can say so
  const locks = deps === live && typeof navigator !== 'undefined' ? navigator.locks : null;
  const p = Promise.resolve().then(() => (locks ? locks.request(`cs-newsletter-${user.uid}`, go) : go()))
    .catch((err) => { console.warn('[newsletter] not joined yet:', err?.kind || err?.code || err?.name); return 'failed'; })
    .finally(() => running.delete(user.uid));
  running.set(user.uid, p);
  return p;
}

/** After an account is complete: keep a yes, then join if the address is already confirmed. */
export async function answerYes(user, place, deps = live) {
  if (!(await keepAnswer(user.uid, { answer: true, place }, deps))) return 'failed';
  return joinIfDue(user, deps);
}
