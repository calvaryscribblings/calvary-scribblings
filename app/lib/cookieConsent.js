// The reader's answer to the cookie notice, as CookieBanner stores it.
export const CONSENT_KEY = 'cs_cookie_consent';
/** Fired on window when Accept is pressed, so what waited for it can act without a reload. */
export const CONSENT_EVENT = 'cs-cookie-accepted';
export const hasConsent = () => { try { return localStorage.getItem(CONSENT_KEY) === 'accepted'; } catch { return false; } };
