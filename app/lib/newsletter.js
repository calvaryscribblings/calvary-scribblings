// MKT-1 — JOINING THE FRIDAY NEWSLETTER, for every box that asks. One request, one set of answers.
//
// The Worker's POST /subscribe takes { email, name?, place? }. `place` says which box asked, from
// the fixed list below; the Worker keeps its own copy and a test holds the two equal. A Worker that
// doesn't know the field ignores it, so a page may send it before the Worker is updated.
//
// No Firebase and no React here, so `node --test` reaches all of it.

export const SUBSCRIBE_URL = 'https://calvary-newsletter.calvarymediauk.workers.dev/subscribe';

export const NEWSLETTER_PLACES = ['story-end', 'library', 'fifty-to-one', 'sign-up', 'completion', 'library-card'];

// docs/COPY-RULINGS.md, once Ikenna has ruled on them with the pictures.
export const NEWSLETTER_COPY = {
  joined: 'You’re on the list. See you on Friday.',
  already: 'You’re already on the list.',
  invalid: 'That doesn’t look like an email address.',
  failed: 'That didn’t go through. Try again in a moment.',
  later: 'We couldn’t add you just now. Try again later.',   // a 429 (ruling 110)
};

const DEADLINE_MS = 15000;
export const looksLikeEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v ?? '').trim());

/** Ask the Worker. → 'joined' | 'already' | 'invalid' | 'later' | 'failed'; it never throws. */
export async function joinNewsletter({ email, name, place }, { fetchImpl = fetch } = {}) {
  const value = String(email ?? '').trim();
  if (!looksLikeEmail(value)) return 'invalid';
  try {
    const res = await fetchImpl(SUBSCRIBE_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: value, name: String(name ?? '').trim() || undefined, place }),
      signal: AbortSignal.timeout(DEADLINE_MS),
    });
    if (res.ok) return 'joined';
    if (res.status === 409) return 'already';
    if (res.status === 429) return 'later';
    return res.status === 400 ? 'invalid' : 'failed';
  } catch {
    return 'failed';
  }
}

// SHARE-1 — LEAVING IT. An issue's link opens /newsletter/leave with the reader's code in the fragment,
// and nothing changes until they press. Ikenna's words, in docs/COPY-RULINGS.md.
export const LEAVE_URL = 'https://calvary-newsletter.calvarymediauk.workers.dev/unsubscribe';

export const LEAVE_COPY = {
  label: 'The Friday newsletter',
  ask: 'Leave the newsletter?',
  askBody: 'We’ll stop sending it to you. Your Calvary account isn’t affected.',
  leave: 'Unsubscribe',
  keep: 'Keep getting it',
  done: 'You’ve left the newsletter.',
  doneBody: 'You won’t get it any more. You’re welcome back any time.',
  dead: 'This link doesn’t work any more.',
  deadBody: 'Use the Unsubscribe link in our latest newsletter, or write to contact@calvaryscribblings.co.uk and we’ll take you off the list.',
  home: 'Back to Calvary Scribblings',
  failed: 'That didn’t go through. Try again in a moment.',
};

/** The Worker's own query for a page fragment: a code, an older issue's token, or null for neither. */
export function leaveQuery(fragment) {
  const f = new URLSearchParams(String(fragment ?? '').replace(/^#/, '')), t = f.get('t'), token = f.get('token');
  if (t !== null) return /^[0-9a-f]{32}$/.test(t) ? `t=${t}` : null;
  return token ? `token=${encodeURIComponent(token)}` : null;
}

/** Take the reader off. → 'done' | 'dead' | 'failed'; it never throws. */
export async function leaveNewsletter(query, { fetchImpl = fetch } = {}) {
  try {
    const res = await fetchImpl(`${LEAVE_URL}?${query}`, { method: 'POST', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(DEADLINE_MS) });
    return res.ok ? 'done' : res.status === 410 ? 'dead' : 'failed';
  } catch {
    return 'failed';
  }
}
