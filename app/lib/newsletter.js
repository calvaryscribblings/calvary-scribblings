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
};

const DEADLINE_MS = 15000;
export const looksLikeEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v ?? '').trim());

/** Ask the Worker. → 'joined' | 'already' | 'invalid' | 'failed'; it never throws. */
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
    return res.status === 400 ? 'invalid' : 'failed';
  } catch {
    return 'failed';
  }
}
