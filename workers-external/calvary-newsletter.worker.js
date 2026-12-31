// ─────────────────────────────────────────────────────────────────────────────
// calvary-newsletter — Cloudflare Worker
// (subscribe / newsletter send + drafts / unsubscribe / scheduled-publish cron).
//
// DASHBOARD-MANAGED: the live source is edited in the Cloudflare dashboard, not in
// this repo's CI. THIS FILE is the deployable mirror — keep it byte-identical to
// what is pasted into the dashboard. Edit here, paste to the dashboard (or paste
// the dashboard source back here), and commit, so this Worker is never unversioned
// again.
//
// STORY-INDEX CONTRACT: buildIndexRecordMirror()/buildQuizSummaryMirror() below
// MIRROR app/lib/storyIndex.js (buildIndexRecord/buildQuizSummary) in the
// calvary-scribblings repo. The scheduled-publish flip writes cms_stories_index
// through them in the SAME atomic update that flips published, exactly as the
// admin's unhideStory() does. If that projection changes in the repo — a field
// added, removed, renamed, or a default tweaked — THIS Worker MUST change with it,
// or scheduled stories go live carrying a stale/partial index record and vanish
// from every index-fed surface (homepage, category pages, search, gateway-build,
// Voices). scripts/audit-stories-index.mjs has a scheduled-publish integrity
// section that flags exactly this drift; run it after any scheduled publish.
//
// CS-INLINE-V1 CONTRACT: renderInlineHtmlMirror()/renderInlineTextMirror() below
// MIRROR app/lib/newsletterRender.js under the same rule. Text blocks carrying
// format:"cs-inline-v1" are rendered through them; blocks WITHOUT a format field
// keep the original escape-everything path, byte for byte, so every issue and
// draft written before this change mails exactly as it always did. The repo copy
// drives the admin's live preview and the Worker copy drives the actual mail —
// if they drift, the preview lies, and mail cannot be recalled once sent.
// tests/newsletter/render.test.mjs is the contract for both.
// tests/newsletter/preview-parity.test.mjs is the other half of that contract:
// it asserts the admin preview's paragraphs — and its image blocks — are
// byte-identical to what buildEmail below actually emits, by slicing buildEmail
// out of THIS file and running it. Inline parity alone was not enough; the
// preview also has to segment paragraphs and gate formats the same way.
//
// LIVE-PATHS-1 CONTRACT: the ID RULES block below is a byte-for-byte copy of the one in
// app/lib/ids.js (tests/ci/live-paths-ids.test.mjs). Every newsletter_drafts path goes through
// draftUrl(), which refuses an id that isn't a draftId before any URL is built. Before this, a
// DELETE of /draft/. (normalised to /draft/) deleted EVERY draft, and a save with id
// "../subscribers" replaced the subscriber list.
// ─────────────────────────────────────────────────────────────────────────────

// ── ID RULES MIRROR (app/lib/ids.js ⇄ workers-external/calvary-newsletter.worker.js) ──
const ID_RULES = {
  slug: { re: /^[a-z0-9]+(?:-[a-z0-9]+)*$/, max: 128 },
  draftId: { re: /^[1-9][0-9]{12}$/, max: 13 },
  uid: { re: /^[A-Za-z0-9]+$/, max: 64 },
  sendId: { re: /^[A-Za-z0-9_-]{20}$/, max: 20 },
};

function isId(kind, value) {
  const rule = ID_RULES[kind];
  if (!rule) throw new Error(`isId: unknown id kind "${kind}"`);
  return typeof value === "string" && value.length > 0 && value.length <= rule.max && rule.re.test(value);
}
// ── END ID RULES MIRROR ──

// The one place a newsletter_drafts/<id> URL is built. Throws on a bad id: never cleaned up.
function draftUrl(env, id) {
  if (!isId("draftId", id)) throw new Error("Refused draft id: not a draftId. Nothing was sent to the database.");
  return `${env.FIREBASE_DATABASE_URL}/newsletter_drafts/${id}.json?auth=${env.FIREBASE_SECRET}`;
}

// MKT-1: which box on the site a reader joined from, kept on their row. A copy of NEWSLETTER_PLACES in
// app/lib/newsletter.js (tests/newsletter/subscribe.test.mjs). Anything else is ignored, never refused.
const PLACES = ["story-end", "library", "fifty-to-one", "sign-up", "completion", "library-card"];
// One person, one address, however it was typed.
const sameAddress = (v) => (typeof v === "string" ? v.trim().toLowerCase() : "");

// ── JOINING (SIGN-1): what a sign-up may hold, and how many are taken ────────────────────────
// { email, name?, place? } in 2 KB of JSON at most. tests/newsletter/joining.test.mjs.
const SIGNUP_BYTES = 2048;
const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;   // looksLikeEmail in app/lib/newsletter.js
const EMAIL_EXTRAS = /[<>()[\]\\,;:"]/;             // "One<a@b.cd>" is a name and an address, not an address
const CONTROL_CHARS = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/;

/** The sign-up, its address trimmed, or null when it isn't one. Stops reading at the limit. */
async function readSignup(request) {
  if (!request.body) return null;
  const reader = request.body.getReader(), parts = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > SIGNUP_BYTES) { await reader.cancel().catch(() => {}); return null; }
    parts.push(value);
  }
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const p of parts) { bytes.set(p, at); at += p.byteLength; }
  let body;
  try { body = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)); } catch { return null; }
  if (!body || typeof body !== "object") return null;
  const { name, place } = body;
  if (typeof body.email !== "string" || CONTROL_CHARS.test(body.email)) return null;
  const email = body.email.trim();
  if (email.length < 6 || email.length > 254 || !EMAIL_SHAPE.test(email) || EMAIL_EXTRAS.test(email)) return null;
  if (name != null && (typeof name !== "string" || name.length > 120 || CONTROL_CHARS.test(name))) return null;
  return { email, name, place };
}

// The counts are kept as functions/api/_ratelimit.js keeps its own: rate_limits/subscribe/day/d<day>/<mark>, one
// atomic increment each, counted first and then decided, and refused when they can't be kept. A mark is a keyed hash
// of an address or a network, never either one. The network's numbers are high because many readers share a phone network.
const SIGNUPS = { address: 3, networkHour: 20, networkDay: 60, site: 400 };
const COUNT_MS = 8000;

/** IPv4 as it is, IPv6 by its /64, IPv4 inside IPv6 as itself. null when it is neither. */
function networkOf(ip) {
  const v4 = /^(?:::ffff:)?(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(ip || "");
  if (v4) return v4[1];
  if (!/^[0-9a-f:.]{2,45}$/i.test(ip || "") || !ip.includes(":")) return null;
  const [head, tail] = ip.replace(/\d+(?:\.\d+){3}$/, "0:0").split("::").map((s) => (s ? s.split(":") : []));
  const groups = tail ? [...head, ...Array(Math.max(0, 8 - head.length - tail.length)).fill("0"), ...tail] : head;
  if (groups.length !== 8 || !groups.every((g) => /^[0-9a-f]{1,4}$/i.test(g))) return null;
  return groups.slice(0, 4).map((g) => parseInt(g, 16).toString(16)).join(":");
}

/** "ok" | "over" | "down". Never throws. */
async function countSignup(email, ip, env, ctx) {
  try {
    const network = networkOf(ip);
    if (!network || !env.FIREBASE_SECRET) return "down";
    const now = Date.now(), day = Math.floor(now / 86400000), hour = String(new Date(now).getUTCHours()).padStart(2, "0");
    const sign = async (key, words) => crypto.subtle.sign("HMAC", await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]), new TextEncoder().encode(words));
    const key = await sign(new TextEncoder().encode(env.FIREBASE_SECRET), "newsletter sign-up counts");
    const mark = async (words) => [...new Uint8Array(await sign(key, words)).slice(0, 16)].map((b) => b.toString(16).padStart(2, "0")).join("");
    const days = `${env.FIREBASE_DATABASE_URL}/rate_limits/subscribe/day`, auth = `auth=${env.FIREBASE_SECRET}`;
    const count = async (leaf) => {
      const res = await fetch(`${days}/d${day}/${leaf}.json?${auth}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ".sv": { increment: 1 } }), signal: AbortSignal.timeout(COUNT_MS) });
      const total = res.ok ? await res.json() : null;
      if (!Number.isInteger(total) || total < 1) throw new Error("not counted");
      return total;
    };
    const who = await mark(`a:${sameAddress(email)}`), from = await mark(`n:${network}`);
    const [address, inHour, inDay] = await Promise.all([count(`a-${who}`), count(`n-${from}-h${hour}`), count(`n-${from}`)]);
    if (address > SIGNUPS.address || inHour > SIGNUPS.networkHour || inDay > SIGNUPS.networkDay) return "over";
    // The site's own count last, so a network past its limit doesn't use up everyone else's.
    const all = await count("_all");
    if (all === 1) {
      // The first of the day clears the days before it, as the other counts do.
      const clear = (async () => {
        const kept = await (await fetch(`${days}.json?shallow=true&${auth}`, { signal: AbortSignal.timeout(COUNT_MS) })).json();
        const old = Object.keys(kept || {}).filter((d) => /^d\d+$/.test(d) && Number(d.slice(1)) < day);
        if (old.length) await fetch(`${days}.json?${auth}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(Object.fromEntries(old.map((d) => [d, null]))), signal: AbortSignal.timeout(COUNT_MS) });
      })().catch((err) => console.error(`[subscribe] old counts not cleared (${err?.name || "Error"})`));
      if (ctx?.waitUntil) ctx.waitUntil(clear); else await clear;
    }
    if (all <= SIGNUPS.site) return "ok";
    console.warn("[subscribe] the day's sign-ups are all taken");
    return "over";
  } catch (err) {
    console.error(`[subscribe] could not count (${err?.name || "Error"})`);
    return "down";
  }
}

// ── LEAVING THE NEWSLETTER (SHARE-1, 28 Dec 2026) ───────────────────────────────────────────
// Each row in subscribers carries a private code, `leave`: 32 random hex characters, made when they join
// or at the next send. A link to leave is /unsubscribe?t=<code>, so it names nobody. Opening it changes
// nothing: it goes to the site's page (app/newsletter/leave), with the code in the fragment, and the button
// there POSTs back here. A mail app's own one-click button (RFC 8058) POSTs to the same address.
// Links in issues sent before carry the reader's address in disguise (?token=…). They open the same page and
// need the same press, until the end of 31 March 2027 in London (BST by then).
const WORKER_URL = "https://calvary-newsletter.calvarymediauk.workers.dev";
const LEAVE_PAGE = "https://calvaryscribblings.co.uk/newsletter/leave";
const OLD_LINKS_END = Date.UTC(2027, 2, 31, 23, 0, 0);
const isLeaveCode = (v) => typeof v === "string" && /^[0-9a-f]{32}$/.test(v);
const newLeaveCode = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
const leaveUrl = (code) => `${WORKER_URL}/unsubscribe?t=${code}`;
const leaveHeaders = (code) => ({ "List-Unsubscribe": `<${leaveUrl(code)}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" });
// buildEmail and buildEmailText write this where the reader's own code goes.
const LEAVE_SLOT = "LEAVE-CODE-GOES-HERE";
// An old link's address, or "" when it isn't one. A "+" in the base64 arrives as a space.
function oldLinkAddress(token) {
  try { const email = atob(String(token).replace(/ /g, "+")); return email.includes("@") ? sameAddress(email) : ""; } catch { return ""; }
}

/** GET /unsubscribe: on to the page. It reads nothing and changes nothing. */
function openLeavePage(url) {
  const t = url.searchParams.get("t"), token = url.searchParams.get("token");
  const quiet = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };
  if (t === null && token !== null && Date.now() >= OLD_LINKS_END) {
    return new Response(goneLinkPage(), { status: 410, headers: { ...quiet, "Content-Type": "text/html; charset=utf-8" } });
  }
  const fragment = isLeaveCode(t) ? `#t=${t}` : t === null && token && oldLinkAddress(token) ? `#token=${encodeURIComponent(token.replace(/ /g, "+"))}` : "";
  return new Response(null, { status: 302, headers: { ...quiet, Location: `${LEAVE_PAGE}${fragment}` } });
}

/** POST /unsubscribe: every row with that reader's address. 200 done or already off, 410 no such link, 502 not done. */
async function takeOffTheList(url, env, cors) {
  const answer = (status) => new Response(null, { status, headers: { ...cors, "Cache-Control": "no-store" } });
  const t = url.searchParams.get("t"), token = url.searchParams.get("token");
  if (t !== null ? !isLeaveCode(t) : !token || Date.now() >= OLD_LINKS_END || !oldLinkAddress(token)) return answer(410);
  try {
    const dbUrl = `${env.FIREBASE_DATABASE_URL}/subscribers.json?auth=${env.FIREBASE_SECRET}`;
    const res = await fetch(dbUrl);
    if (!res.ok) throw new Error(`read HTTP ${res.status}`);
    const all = Object.entries((await res.json()) || {});
    const address = t !== null ? sameAddress(all.find(([, s]) => s?.leave === t)?.[1]?.email) : oldLinkAddress(token);
    const rows = address ? all.filter(([, s]) => sameAddress(s?.email) === address) : [];
    if (!rows.length) return answer(410);
    const on = rows.filter(([, s]) => s.status !== "unsubscribed");
    if (on.length) {
      const left = await fetch(dbUrl, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(on.map(([key]) => [`${key}/status`, "unsubscribed"]))),
      });
      if (!left.ok) throw new Error(`write HTTP ${left.status}`);
    }
    return answer(200);
  } catch (err) {
    // the kind of failure only: never the link, and never an address
    console.error(`[unsubscribe] not done (${/^(read|write) HTTP \d+$/.test(err?.message) ? err.message : err?.name || "Error"})`);
    return answer(502);
  }
}

/** Every row here without a code gets one, in one write. Throws if the database refuses it. */
async function withLeaveCodes(rows, env) {
  const missing = rows.filter(([, s]) => !isLeaveCode(s.leave));
  if (!missing.length) return;
  for (const [, s] of missing) s.leave = newLeaveCode();
  const res = await fetch(`${env.FIREBASE_DATABASE_URL}/subscribers.json?auth=${env.FIREBASE_SECRET}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(Object.fromEntries(missing.map(([key, s]) => [`${key}/leave`, s.leave]))),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
}

// Sources counts arrivals by ?via=, and "newsletter" is one of the site's own labels (app/lib/sources.js).
// Every LINK to the site in an issue gets it, unless it has one. Never an image's address.
const OUR_LINK = String.raw`https?:\/\/(?:www\.)?calvaryscribblings\.co\.uk(?![\w:-]|\.\w)`;
function labelled(href, amp) {
  const [, page, query = "", hash = ""] = href.match(/^([^?#]*)(\?[^#]*)?(#.*)?$/);
  if (/[?&;]via=/i.test(query) || /\.(?:png|jpe?g|webp|gif|svg|avif)$/i.test(page)) return href;
  const path = /^https?:\/\/[^/]+$/.test(page) ? `${page}/` : page;
  return `${path}${query.length > 1 ? `${query}${amp}` : "?"}via=newsletter${hash}`;
}
const labelLinksHtml = (html) => html.replace(new RegExp(`(<a\\s[^>]*?href=")(${OUR_LINK}[^"]*)"`, "gi"), (_m, before, href) => `${before}${labelled(href, "&amp;")}"`);
const labelLinksText = (text) => text.replace(new RegExp(`${OUR_LINK}(?:[/?#][^\\s<>()]*)?`, "gi"), (link) => {
  const end = link.match(/[.,;:!?'"’”]*$/)[0];          // a sentence's own punctuation
  return labelled(link.slice(0, link.length - end.length), "&") + end;
});

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    const cors = {
      "Access-Control-Allow-Origin": "https://calvaryscribblings.co.uk",
      "Access-Control-Allow-Methods": "POST, GET, DELETE, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
    };

    if (request.method === "OPTIONS") {
      return new Response(null, { headers: cors });
    }

    if (request.method === "POST" && url.pathname === "/subscribe") {
      try {
        const signup = await readSignup(request);
        if (!signup) return Response.json({ error: "Valid email required" }, { status: 400, headers: cors });
        const { email, name, place } = signup;
        const counted = await countSignup(email, request.headers.get("CF-Connecting-IP"), env, ctx);
        if (counted === "over") return Response.json({ error: "Too many sign-ups just now. Try again later." }, { status: 429, headers: cors });
        if (counted !== "ok") return Response.json({ error: "Could not record subscription." }, { status: 503, headers: cors });
        const subsRes = await fetch(`${env.FIREBASE_DATABASE_URL}/subscribers.json?auth=${env.FIREBASE_SECRET}`);
        // MKT-1: an unread list can't say whether they have a row, so nothing is written.
        if (!subsRes.ok) return Response.json({ error: "Could not record subscription." }, { status: 502, headers: cors });
        const mine = Object.entries((await subsRes.json()) || {}).filter(([, s]) => sameAddress(s?.email) === sameAddress(email));
        // SHARE-1: on the list already is answered exactly as joining is, with no second welcome, so the box
        // can't be used to find out who's on it. Both answers wait for one write (here, their code), and the
        // welcome goes after the answer, so the time they take says nothing either.
        const on = mine.find(([, s]) => s.status !== "unsubscribed");
        const leave = mine.map(([, s]) => s.leave).find(isLeaveCode) || newLeaveCode();
        const joinedFrom = PLACES.includes(place) ? { place } : {};
        const subscribedAt = new Date().toISOString();
        // The write response was previously discarded. A rejected write — a
        // rules change, a bad secret, a validate failure on an over-long name —
        // was therefore invisible: the subscriber got a welcome email for a
        // subscription that had not been stored. Fail loudly instead.
        // MKT-1: a reader who left and comes back gets their own row again, not a second one.
        const back = mine.length > 0, row = on || mine[0];
        const writeRes = await fetch(`${env.FIREBASE_DATABASE_URL}/subscribers${back ? `/${encodeURIComponent(row[0])}` : ""}.json?auth=${env.FIREBASE_SECRET}`, {
          method: back ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(on ? { leave: isLeaveCode(on[1].leave) ? on[1].leave : leave }
            : back ? { status: "active", subscribedAt, place: null, leave, ...joinedFrom, ...(name ? { name } : {}) }
            : { email, name: name || "", status: "active", subscribedAt, leave, ...joinedFrom }),
        });
        if (!writeRes.ok) {
          const detail = await writeRes.text();
          console.error("[subscribe] subscriber write failed:", writeRes.status, detail.slice(0, 300));
          return Response.json({ error: "Could not record subscription." }, { status: 502, headers: cors });
        }
        if (on) return Response.json({ success: true }, { headers: cors });
        const welcome = fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${env.RESEND_API_KEY}` },
          body: JSON.stringify({
            // One identity, one source. This was the only hardcoded FROM in the
            // file; issues have always used env.FROM_EMAIL.
            from: `Calvary Scribblings <${env.FROM_EMAIL}>`,
            to: [email],
            subject: "You're on The Story Island — welcome to the newsletter",
            html: buildNewsletterWelcome(leave),
            headers: leaveHeaders(leave),
          }),
        }).then((r) => { if (!r.ok) console.error(`[subscribe] the welcome email was refused: HTTP ${r.status}`); },
          (err) => console.error(`[subscribe] the welcome email did not go (${err?.name || "Error"})`));
        if (ctx?.waitUntil) ctx.waitUntil(welcome); else await welcome;
        return Response.json({ success: true }, { headers: cors });
      } catch (err) {
        console.error(`[subscribe] not done (${err?.name || "Error"})`);
        return Response.json({ error: "Could not record subscription." }, { status: 500, headers: cors });
      }
    }

    if (request.method === "POST" && url.pathname === "/send") {
      try {
        const authHeader = request.headers.get("authorization");
        if (!authHeader || authHeader !== `Bearer ${env.NEWSLETTER_SEND_SECRET}`) {
          return Response.json({ error: "Unauthorised" }, { status: 401, headers: cors });
        }
        const body = await request.json();
        const { subject, blocks, issueNumber } = body;
        // testTo is the spec name; testEmail is what the admin UI has always
        // sent. Both accepted so the existing test button keeps working.
        const testEmail = body.testTo ?? body.testEmail;
        // A valid image counts as content; an invalid one does not, so an
        // image-only issue whose image is malformed cannot pass as "has body".
        const hasContent = Array.isArray(blocks) && blocks.some((b) => b && (b.type === "text" || b.type === "story" || (b.type === "image" && !imageBlockErrorMirror(b))));
        if (!subject || !hasContent) {
          return Response.json({ error: "subject and at least one text, image, or story block are required" }, { status: 400, headers: cors });
        }
        // Reject a bad image OUT LOUD rather than relying on the renderer's
        // fail-closed path. The renderer drops an invalid block silently, which
        // is right for the cron (there is nobody to tell, and holding the whole
        // issue over one picture is worse), but wrong here: an author who
        // forgot the alt text would watch the send succeed and never learn the
        // image was not in it. Mail cannot be recalled — say no first.
        const badImage = (blocks || []).filter((b) => b && b.type === "image").map((b) => imageBlockErrorMirror(b)).find(Boolean);
        if (badImage) {
          return Response.json({ error: badImage }, { status: 400, headers: cors });
        }
        // W6: a Send pressed on a saved or scheduled draft LOCKS that draft first, so the cron
        // cannot mail the same issue again at its scheduled time (before W6 it did: the draft
        // stayed 'scheduled' and was sent twice).
        // LIVE-PATHS-1: a draftId that is present must be valid; a malformed one used to be ignored
        // and the issue mailed unlocked. Refused before anyone is mailed.
        if (body.draftId !== undefined && body.draftId !== null && !isId("draftId", body.draftId)) {
          return Response.json({ error: "Invalid draft id. Nothing was sent." }, { status: 400, headers: cors });
        }
        const draftId = !testEmail && body.draftId ? body.draftId : null;
        if (draftId) {
          const lock = await patchDraft(env, draftId, { status: "sending", sendingSince: new Date().toISOString() });
          if (!lock.ok) return Response.json({ error: `Could not lock the draft (HTTP ${lock.status}). Nothing was sent.` }, { status: 502, headers: cors });
        }
        const result = await sendNewsletter({ subject, blocks, issueNumber, testEmail }, env);
        if (draftId) await settleDraftAfterSend(env, draftId, result);
        // The addresses stay in the archive record (for the retry); the admin gets the counts.
        const { failedRecipients: _addresses, ...answer } = result;
        return Response.json(answer, { status: result.error ? (result.status || 400) : 200, headers: cors });
      } catch (err) {
        return Response.json({ error: err.message }, { status: 500, headers: cors });
      }
    }

    // W6: "Retry the ones that failed" — mails the failedRecipients of one newsletter_sends record,
    // and nobody else, then writes the outcome back onto that record.
    if (request.method === "POST" && url.pathname === "/retry") {
      try {
        const authHeader = request.headers.get("authorization");
        if (!authHeader || authHeader !== `Bearer ${env.NEWSLETTER_SEND_SECRET}`) {
          return Response.json({ error: "Unauthorised" }, { status: 401, headers: cors });
        }
        const { sendId } = await request.json();
        if (!isId("sendId", sendId)) {
          return Response.json({ error: "sendId required" }, { status: 400, headers: cors });
        }
        const recUrl = `${env.FIREBASE_DATABASE_URL}/newsletter_sends/${sendId}.json?auth=${env.FIREBASE_SECRET}`;
        const recRes = await fetch(recUrl);
        if (!recRes.ok) return Response.json({ error: `Could not read that send (HTTP ${recRes.status}). Nothing was sent.` }, { status: 502, headers: cors });
        const rec = await recRes.json();
        const pending = Array.isArray(rec?.failedRecipients) ? rec.failedRecipients : [];
        if (!pending.length) return Response.json({ error: "Nobody is waiting on that send. Nothing was sent." }, { status: 409, headers: cors });
        // Lock: clear the list before sending, so two taps cannot mail it twice.
        const lock = await fetch(recUrl, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ failedRecipients: null, retrying: true }) });
        if (!lock.ok) return Response.json({ error: `Could not lock that send (HTTP ${lock.status}). Nothing was sent.` }, { status: 502, headers: cors });
        const result = await sendNewsletter({ subject: rec.subject, blocks: rec.blocks, issueNumber: rec.issueNumber, onlyTo: pending, archive: false }, env)
          .catch((err) => ({ error: `The retry could not run (${err?.name || "Error"}). Nothing was sent.`, status: 502 }));
        const sentNow = result.sent || 0;
        // Anything not confirmed sent is still owed: on a refusal before any batch, that is all of them.
        // SHARE-1: anyone who has left the newsletter since is skipped, and owed nothing.
        const still = Array.isArray(result.failedRecipients) && (result.success || result.sent || result.failed) ? result.failedRecipients : pending;
        const stillFailed = still.length;
        await fetch(recUrl, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            recipientCount: (rec.recipientCount || 0) + sentNow,
            failedCount: stillFailed,
            failedRecipients: stillFailed > 0 ? still : null,
            retrying: null,
            retriedAt: new Date().toISOString(),
          }),
        });
        const { failedRecipients: _addresses, ...answer } = result;
        return Response.json({ ...answer, retriedFor: pending.length, stillFailed }, { status: result.error ? (result.status || 400) : 200, headers: cors });
      } catch (err) {
        return Response.json({ error: err.message }, { status: 500, headers: cors });
      }
    }

    if (request.method === "POST" && url.pathname === "/draft") {
      try {
        const authHeader = request.headers.get("authorization");
        if (!authHeader || authHeader !== `Bearer ${env.NEWSLETTER_SEND_SECRET}`) {
          return Response.json({ error: "Unauthorised" }, { status: 401, headers: cors });
        }
        const body = await request.json();
        if (!body || typeof body !== "object" || Array.isArray(body)) {
          return Response.json({ error: "Invalid request body." }, { status: 400, headers: cors });
        }
        const { id, subject, issueNumber, scheduledAt } = body;
        // LIVE-PATHS-1: a new draft has no id; a saved one must carry a valid one. Never cleaned up.
        if (id !== undefined && id !== null && !isId("draftId", id)) {
          return Response.json({ error: "Invalid draft id. Nothing was saved." }, { status: 400, headers: cors });
        }
        const blocks = Array.isArray(body.blocks)
          ? body.blocks
          : [
              ...(body.intro && body.intro.trim() ? [{ type: "text", id: Date.now().toString(), content: body.intro }] : []),
              ...((body.stories || []).map((s, i) => ({ type: "story", id: (Date.now() + i + 1).toString(), ...s }))),
            ];
        const draftId = id ?? Date.now().toString();
        const draft = {
          id: draftId,
          subject: subject || "",
          blocks,
          issueNumber: issueNumber || null,
          scheduledAt: scheduledAt || null,
          savedAt: new Date().toISOString(),
          // W6: scheduledAt arrives as UTC ISO from the admin; see scheduledMs() for older drafts.
          status: scheduledAt ? "scheduled" : "draft",
        };
        const put = await fetch(draftUrl(env, draftId), {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(draft),
        });
        // W6: the write's own answer. A refused PUT used to come back as "Draft saved!".
        if (!put.ok) return Response.json({ error: `The draft was not saved (database refused it: HTTP ${put.status}).` }, { status: 502, headers: cors });
        return Response.json({ success: true, id: draftId, status: draft.status, scheduledAt: draft.scheduledAt }, { headers: cors });
      } catch (err) {
        return Response.json({ error: err.message }, { status: 500, headers: cors });
      }
    }

    if (request.method === "DELETE" && url.pathname.startsWith("/draft/")) {
      try {
        const authHeader = request.headers.get("authorization");
        if (!authHeader || authHeader !== `Bearer ${env.NEWSLETTER_SEND_SECRET}`) {
          return Response.json({ error: "Unauthorised" }, { status: 401, headers: cors });
        }
        // LIVE-PATHS-1: the URL parser has already normalised the path (/draft/. arrives as /draft/,
        // an empty id), so the id is checked AFTER parsing and refused, never repaired.
        const draftId = url.pathname.slice("/draft/".length);
        if (!isId("draftId", draftId)) {
          return Response.json({ error: "Invalid draft id. Nothing was deleted." }, { status: 400, headers: cors });
        }
        const del = await fetch(draftUrl(env, draftId), { method: "DELETE" });
        if (!del.ok) return Response.json({ error: `The draft was not deleted (database refused it: HTTP ${del.status}).` }, { status: 502, headers: cors });
        return Response.json({ success: true }, { headers: cors });
      } catch (err) {
        return Response.json({ error: err.message }, { status: 500, headers: cors });
      }
    }

    if (request.method === "GET" && url.pathname === "/drafts") {
      try {
        const authHeader = request.headers.get("authorization");
        if (!authHeader || authHeader !== `Bearer ${env.NEWSLETTER_SEND_SECRET}`) {
          return Response.json({ error: "Unauthorised" }, { status: 401, headers: cors });
        }
        const res = await fetch(`${env.FIREBASE_DATABASE_URL}/newsletter_drafts.json?auth=${env.FIREBASE_SECRET}`);
        const data = await res.json();
        return Response.json(data || {}, { headers: cors });
      } catch (err) {
        return Response.json({ error: err.message }, { status: 500, headers: cors });
      }
    }

    if (url.pathname === "/unsubscribe") {
      if (request.method === "GET" || request.method === "HEAD") return openLeavePage(url);
      if (request.method === "POST") return takeOffTheList(url, env, cors);
    }

    return Response.json({ error: "Not found" }, { status: 404 });
  },

  async scheduled(event, env, ctx) {
    ctx.waitUntil(processScheduled(env));
  },
};

// buildIndexRecordMirror / buildQuizSummaryMirror — see the STORY-INDEX CONTRACT
// header. These are a hand-copy of app/lib/storyIndex.js:buildIndexRecord and
// buildQuizSummary; the Worker cannot import that module, so the projection is
// duplicated here and MUST be kept in lockstep with it.
function buildQuizSummaryMirror(quizMeta) {
  const q = quizMeta || {};
  return q.hasQuiz ? { hasQuiz: true, scribblesReward: q.scribblesReward ?? 50 } : null;
}

// indexReadTimeMirror — mirrors app/lib/storyIndex.js:indexReadTime, itself a
// byte-for-byte reimplementation of the app's lib/storyDerived.ts:37. 220 wpm,
// empty/missing content → 0.
//
//   ⚠ PRESERVE THE QUIRK: this counts RAW HTML TOKENS — there is no stripHtml, so
//   markup counts as words (`<p>` is one token, `<a href="…">` is two). That is NOT
//   a bug to fix here. The app renders this exact number on the story page today,
//   and the index exists so its search/profile/author-list surfaces can show THE
//   SAME number without fetching content. A scheduled publish that "corrected" the
//   count would ship a story whose index readTime disagrees with its own story
//   page — cross-platform parity outranks correctness. If it is ever fixed, it is
//   fixed in lib/storyDerived.ts, app/lib/storyIndex.js AND here, in one change.
function indexReadTimeMirror(content) {
  if (!content || typeof content !== "string") return 0;
  return Math.ceil(content.split(/\s+/).filter(Boolean).length / 220);
}

// publishedAtMsMirror — mirrors app/lib/storyAccess.js:publishedAtMsFor.
//
//   ⚠ THIS ONE IS NOT COSMETIC. Every other field in the projection below decides
//   how a card LOOKS. This one decides whether a reader can READ the story: the
//   story-serving endpoint resolves the most-recent-5 free floor with an ordered
//   query on cms_stories_index.publishedAtMs, so a scheduled publish that omits it
//   writes a record the floor cannot see. See STORY-SERVING-CONTRACT.md §3.2, §8.
//
//   Epoch MILLISECONDS, UTC, a NUMBER — never an ISO string, which would compare
//   against a clock as a string and never expire. publishAt wins over the display
//   date because it is the real publication moment written by code rather than typed
//   by a person; a dayless "Jan 2026" takes the 1st, the earliest day it can mean;
//   anything unreadable is null and is NOT guessed at.
//
//   Date.UTC, never new Date(str) — the latter parses in the runtime's LOCAL zone,
//   and this Worker's zone is whatever Cloudflare picked.
function publishedAtMsMirror(story) {
  const s = story || {};
  if (typeof s.publishAt === "string" && s.publishAt) {
    const t = Date.parse(s.publishAt);
    if (Number.isFinite(t)) return t;
  }
  const str = String(s.date || "").trim();
  if (!str) return null;
  const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
  const mi = (w) => MONTHS.indexOf(String(w || "").toLowerCase().slice(0, 3));
  let m = /^([A-Za-z]{3,9})\s+(\d{1,2})\s*,?\s+(\d{4})$/.exec(str);
  if (m) {
    const i = mi(m[1]); const d = Number(m[2]);
    return i >= 0 && d >= 1 && d <= 31 ? Date.UTC(Number(m[3]), i, d) : null;
  }
  m = /^([A-Za-z]{3,9})\s+(\d{4})$/.exec(str);
  if (m) { const i = mi(m[1]); return i >= 0 ? Date.UTC(Number(m[2]), i, 1) : null; }
  m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str);
  if (m) return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return null;
}

function buildIndexRecordMirror(slug, story) {
  const s = story || {};
  const rec = {
    title: s.title || "",
    author: s.author || "",
    authorUid: s.authorUid || "",
    // authorHandle + readTime feed the app's search / profile myStories / user
    // author-list surfaces, which read the index alone. Nothing in the Worker or
    // the main repo reads them back — they are still load-bearing.
    authorHandle: s.authorHandle || "",
    category: s.category || "",
    categoryName: s.categoryName || "",
    subcategory: s.subcategory || "",
    cover: s.cover || "",
    coverHash: s.coverHash || "",
    trailerQuote: s.trailerQuote || "",
    date: s.date || "",
    published: s.published !== false,
    featuredPin: s.featuredPin === true,
    readerMode: s.readerMode === true,
    bookReader: s.bookReader === true,
    readTime: indexReadTimeMirror(s.content),
    publishedAtMs: publishedAtMsMirror(s),
    url: s.url || `/stories/${slug}`,
  };
  if (s.publishAt) rec.publishAt = s.publishAt;
  if (s.coverSizes) rec.coverSizes = s.coverSizes;
  const quiz = buildQuizSummaryMirror(s.quizMeta);
  if (quiz) rec.quiz = quiz;
  return rec;
}

// LIMITS-1 — THE COMPLETE RECORD AT GO-LIVE. buildIndexRecordMirror() above has no `opening`:
// carrying it would mean transcribing parseBlocks + walkToProse, the predicate the drop cap uses,
// and two copies of one predicate is how they stop agreeing (R49). So a scheduled story went live
// without its opening line, and search showed it bare until the quarter-hourly reconciler filled it
// in. Now the flip asks the site's own builder first: POST /api/story-index/build runs the REAL
// app/lib/storyIndex.js buildIndexRecord on the record we send and returns the result, which goes
// into the same atomic PATCH as before. The endpoint is pure (it reads and writes nothing).
//
// Any failure (an error, a timeout, an answer that is not a plausible record) falls back to the
// mirror's record, exactly as before LIMITS-1, and the reconciler completes it within the quarter
// hour. The builder is asked for at most INDEX_BUILDER_PER_TICK stories a tick, so a backlog of due
// stories adds at most that many subrequests to this invocation; the rest fall back.
const INDEX_BUILDER_URL = "https://calvaryscribblings.co.uk/api/story-index/build";
const INDEX_BUILDER_PER_TICK = 8;
const INDEX_BUILDER_TIMEOUT_MS = 8000;
function plausibleIndexRecord(rec) {
  return !!rec && typeof rec === "object" && !Array.isArray(rec)
    && typeof rec.title === "string" && typeof rec.opening === "string"
    && rec.published === true && typeof rec.url === "string" && rec.url.startsWith("/");
}
async function indexRecordFor(env, slug, projected, allowance) {
  const mirror = buildIndexRecordMirror(slug, projected);
  if (allowance.left <= 0) return mirror;
  allowance.left -= 1;
  try {
    const res = await fetch(env.INDEX_BUILDER_URL || INDEX_BUILDER_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ slug, story: projected }),
      signal: AbortSignal.timeout(INDEX_BUILDER_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const { record } = await res.json();
    if (!plausibleIndexRecord(record)) throw new Error("implausible record");
    return record;
  } catch (err) {
    console.error(`Index builder did not answer (${err?.name === "TimeoutError" ? "timeout" : err?.message || "error"}); the mirror's record is written and the reconciler completes it.`);
    return mirror;
  }
}

// One cron tick, TWO independent jobs. They used to share a single try and a
// single early `return`: an empty cms_stories read — or a throwing one, since a
// Firebase 5xx answers with HTML and res.json() throws — skipped every due
// newsletter for that tick and said so only as "Cron error". The drafts were not
// deleted, so the next tick retried and the issue went out late; a persistent
// fault on the stories read held the mail indefinitely, silently. Neither half
// may take the other down. tests/newsletter/cron-path.test.mjs is the acceptance.
async function processScheduled(env) {
  const now = new Date();
  let published = false;
  try {
    published = await publishDueStories(env, now);
  } catch (err) {
    console.error("Cron error (story publish):", err);
  }
  try {
    await sendDueNewsletters(env, now);
  } catch (err) {
    console.error("Cron error (scheduled newsletters):", err);
  }
  // W4 (Ikenna's rulings, 24–25 Sep 2026) — THE REBUILD AFTER EVERY LONDON MIDNIGHT.
  // The site is a static export and the free week ends at Monday 00:00 London, when the whole
  // week goes to the archive; the archive gate itself switches on at 30 Sept 00:00 London (a
  // Wednesday). A story page built before either instant carries a body that has just become
  // an archive story's, so a build must run right after. This tick is the first after every
  // London midnight — which covers every Monday and the switch without this Worker holding a
  // copy of any date. London's hour comes from Intl, so it stays right across BST/GMT. Until
  // the new build is live the story page refuses the body itself (app/lib/storyLock.js).
  const midnight = isFirstTickAfterLondonMidnight(now);
  if (midnight) console.log("London midnight: firing the rebuild for the free week / archive gate.");
  let hook = null;
  if (published || midnight) hook = await fireDeployHook(env);
  // W7: the heartbeat scripts/launch-check.mjs reads — the tick ran to its end. A tick that never
  // runs (a disabled cron, a broken deploy) leaves it stale, and stale is red.
  try {
    const hb = await fetch(`${env.FIREBASE_DATABASE_URL}/ops/publish_heartbeat.json?auth=${env.FIREBASE_SECRET}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lastTickAt: now.getTime(), published, midnight, hook }),
    });
    if (!hb.ok) console.error(`Heartbeat not written: HTTP ${hb.status}`);
  } catch (err) {
    console.error(`Heartbeat not written (${err?.name || "Error"})`);
  }
}

// True in the first 15 minutes after 00:00 Europe/London — exactly one */15 tick per day.
function isFirstTickAfterLondonMidnight(now) {
  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/London", hourCycle: "h23", hour: "2-digit", minute: "2-digit",
    }).formatToParts(now);
    const hour = Number(parts.find((p) => p.type === "hour").value);
    const minute = Number(parts.find((p) => p.type === "minute").value);
    return hour === 0 && minute < 15;
  } catch {
    return false;
  }
}

// W1 (24 Sep 2026) — THE HOOK IS A WORKER SECRET, NEVER A LITERAL. This line used to hold
// the URL itself, and this file is mirrored into a PUBLIC repo. That URL was one of the two
// rotated on 26 Aug (tests/ci/deploy-hook-secrecy.test.mjs), so from then until W1 every
// scheduled flip POSTed a hook that no longer existed — Cloudflare answered 404 "The deploy
// hook you have specified does not exist", and fetch() does not throw on a 404, so nothing
// was logged. The flipped stories still had pages (the build pre-renders anything with a
// publishAt), but every baked list waited for an unrelated deploy.
//
// Set it in the dashboard: calvary-newsletter → Settings → Variables and Secrets → Secret
// CMS_DEPLOY_HOOK_URL — the same hook the Pages project uses for stories. Absent, or refused,
// is now said out loud rather than swallowed. The URL is never printed.
async function fireDeployHook(env) {
  const hook = env.CMS_DEPLOY_HOOK_URL;
  if (!hook) {
    console.error("Deploy hook NOT fired: CMS_DEPLOY_HOOK_URL is not set on this Worker. Stories went live; the site was NOT rebuilt.");
    return "unconfigured";
  }
  try {
    const res = await fetch(hook, { method: "POST" });
    if (!res.ok) {
      console.error(`Deploy hook refused: HTTP ${res.status}. Stories went live; the site was NOT rebuilt.`);
      return "refused";
    }
    return "fired";
  } catch (err) {
    console.error(`Deploy hook unreachable (${err?.name || "Error"}). Stories went live; the site was NOT rebuilt.`);
    return "unreachable";
  }
}

// W6 (ADM-04, ADM-05) — WHICH STORIES THIS TICK MAY PUBLISH. Pure; tests/ci/w6-worker.test.mjs
// slices it out of this file and runs it.
//
//   'publish'      published:false, a publishAt that has arrived, a generated cover, no hold
//   'hidden'       an editor took it down (hiddenAt). Before W6, Hide wrote only published:false,
//                  and this loop republished any published:false story with a past publishAt —
//                  48 live stories carried one — so a Hide lasted until the next */15 tick.
//   'no_cover'     still held for its cover (coverHold), or carrying no generated cover at all.
//                  Before W6 this loop ignored coverHold, so a story whose cover worker was late
//                  or red went live coverless. It is skipped, and an alert is written.
//   null           not due (already live, never scheduled, or scheduled for later)
function publishDecision(story, now) {
  if (!story || typeof story !== "object") return null;
  if (story.published || !story.publishAt) return null;
  const at = new Date(story.publishAt).getTime();
  if (!Number.isFinite(at) || at > now.getTime()) return null;
  if (story.hiddenAt) return "hidden";
  if (story.coverHold === true || !/covers-typographic/.test(String(story.cover || ""))) return "no_cover";
  return "publish";
}

// PROOFS-R1 (ruling 255) — bodyOfMirror / goLiveBodyPathsMirror are a hand copy of
// app/lib/storyText.js (bodyOf, and placementPaths with live = true); this Worker cannot import
// it. The text to carry is story_bodies' copy where it has one, else the record's own (a record
// from before the backfill). tests/rules/proofs-r1.test.mjs runs this Worker against the emulator
// and compares its flip with placementPaths.
const BODY_FIELDS_MIRROR = ["content", "extractedText"];
function bodyOfMirror(bodyRec, story) {
  const out = {};
  for (const f of BODY_FIELDS_MIRROR) {
    out[f] = typeof bodyRec?.[f] === "string" ? bodyRec[f] : typeof story?.[f] === "string" ? story[f] : "";
  }
  return out;
}
function goLiveBodyPathsMirror(slug, body) {
  const out = {};
  for (const f of BODY_FIELDS_MIRROR) {
    out[`story_bodies/${slug}/${f}`] = body[f];
    out[`cms_stories/${slug}/${f}`] = body[f];
  }
  return out;
}

// Returns true if anything went live, which is what earns the rebuild.
async function publishDueStories(env, now) {
  const res = await fetch(`${env.FIREBASE_DATABASE_URL}/cms_stories.json?auth=${env.FIREBASE_SECRET}`);
  if (!res.ok) throw new Error(`cms_stories read failed: HTTP ${res.status}`);
  const stories = await res.json();
  let published = false;
  const builder = { left: INDEX_BUILDER_PER_TICK };
  if (stories && typeof stories === "object") {
    for (const [slug, story] of Object.entries(stories)) {
      const decision = publishDecision(story, now);
      if (!decision || decision === "hidden") continue;
      if (decision === "no_cover") {
        await alertSkippedPublish(env, slug, story, now);
        continue;
      }
      try {
        // PROOFS-R1 (ruling 255): a scheduled story's text is in story_bodies only, never on the
        // public record. It is read here and copied onto the record IN THE FLIP'S OWN PATCH. A
        // read that fails skips the story; the next tick tries again. No text, no publish.
        const bodyRes = await fetch(`${env.FIREBASE_DATABASE_URL}/story_bodies/${slug}.json?auth=${env.FIREBASE_SECRET}`);
        if (!bodyRes.ok) { console.error(`Publish of ${slug} skipped: its text could not be read (HTTP ${bodyRes.status})`); continue; }
        const body = bodyOfMirror(await bodyRes.json(), story);
        // Flip published AND write the slim index record in ONE atomic multi-path
        // PATCH (root .json). A bare `cms_stories/<slug>/published: true` write would
        // leave the now-live story with NO cms_stories_index entry — invisible on
        // every index-fed surface (homepage, category pages, search, gateway-build,
        // Voices) since the Phase A cut-over. This mirrors the admin's unhideStory():
        // the story object read here is still pre-flip, so project { ...story, ...body,
        // published: true } to get published:true, the opening and the read time into the
        // index record.
        // LIMITS-1: the real builder's record (opening included), or the mirror's if it can't answer.
        const indexRecord = await indexRecordFor(env, slug, { ...story, ...body, published: true }, builder);
        const flip = await fetch(`${env.FIREBASE_DATABASE_URL}/.json?auth=${env.FIREBASE_SECRET}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            [`cms_stories/${slug}/published`]: true,
            ...goLiveBodyPathsMirror(slug, body),
            [`cms_stories_index/${slug}`]: indexRecord,
            // A skip alert for this story, if one was raised, is answered by this publish.
            [`ops/publish_skips/${slug}`]: null,
          }),
        });
        // W6: the write's own answer. fetch() does not throw on a refusal, so a PATCH the
        // database turned down used to count as a publish and earn a rebuild.
        if (!flip.ok) { console.error(`Publish of ${slug} refused: HTTP ${flip.status}`); continue; }
        published = true;
      } catch (err) {
        console.error(`Failed to publish story ${slug}:`, err);
      }
    }
  }
  return published;
}

// W6 (ADM-05): a scheduled story reached its time without a cover. It is NOT published; the
// alert lands at ops/publish_skips/{slug}, which /admin shows at the top of the story list
// until the story publishes (the flip above clears it) or a founder dismisses it. Written
// once per story, not on every tick.
async function alertSkippedPublish(env, slug, story, now) {
  const url = `${env.FIREBASE_DATABASE_URL}/ops/publish_skips/${slug}.json?auth=${env.FIREBASE_SECRET}`;
  try {
    const existing = await (await fetch(url)).json();
    if (existing) return;
    const res = await fetch(url, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        slug,
        title: String(story.title || slug).slice(0, 200),
        publishAt: story.publishAt,
        reason: story.coverHold === true ? "held_for_cover" : "no_generated_cover",
        at: now.getTime(),
      }),
    });
    console.error(`NOT PUBLISHED: ${slug} was due at ${story.publishAt} but has no cover. Alert ${res.ok ? "raised" : `FAILED (HTTP ${res.status})`}.`);
  } catch (err) {
    console.error(`NOT PUBLISHED: ${slug} has no cover, and the alert could not be written (${err?.name || "Error"}).`);
  }
}

// W6 (ADM-22) — WHEN A DRAFT IS DUE. The admin now sends `scheduledAt` as UTC ISO ("…Z"). Drafts
// saved before W6 carry a zoneless datetime-local string ("2026-10-01T09:00"), which workerd reads
// as UTC — so every one scheduled during BST sent an hour late. A zoneless value is Europe/London
// wall time, which is what the person typing it meant. Pure; mirrored by app/lib/londonTime.js and
// held to the same cases by tests/ci/w6-worker.test.mjs.
function londonWallToUtcMs(wall) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(String(wall || "").trim());
  if (!m) return NaN;
  const asUtc = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0));
  const offsetAt = (ms) => {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/London", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit",
    }).formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
    return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - ms;
  };
  const first = asUtc - offsetAt(asUtc);
  return asUtc - offsetAt(first);
}
function scheduledMs(value) {
  const v = String(value || "").trim();
  if (!v) return NaN;
  if (/(?:Z|[+-]\d{2}:?\d{2})$/i.test(v)) return Date.parse(v);
  return londonWallToUtcMs(v);
}

async function patchDraft(env, id, fields) {
  return fetch(draftUrl(env, id), {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(fields),
  });
}

async function sendDueNewsletters(env, now) {
  const draftsRes = await fetch(`${env.FIREBASE_DATABASE_URL}/newsletter_drafts.json?auth=${env.FIREBASE_SECRET}`);
  if (!draftsRes.ok) throw new Error(`newsletter_drafts read failed: HTTP ${draftsRes.status}`);
  const drafts = await draftsRes.json();
  if (!drafts || typeof drafts !== "object") return;
  for (const [id, draft] of Object.entries(drafts)) {
    // LIVE-PATHS-1: a key that isn't a draftId is left alone and reported, never mailed or written.
    if (!isId("draftId", id)) { console.error(`Draft key skipped: not a draftId (${String(id).length} chars).`); continue; }
    if (!draft || draft.status !== "scheduled" || !draft.scheduledAt) continue;
    const at = scheduledMs(draft.scheduledAt);
    if (!Number.isFinite(at) || at > now.getTime()) continue;
    try {
      // W6: LOCK FIRST. Only a 'scheduled' draft is picked up, so a draft marked 'sending' can
      // never be mailed twice — not by the next tick, not by a Send pressed on it in the admin.
      const lock = await patchDraft(env, id, { status: "sending", sendingSince: now.toISOString() });
      if (!lock.ok) { console.error(`Scheduled newsletter ${id} not sent: the lock was refused (HTTP ${lock.status}).`); continue; }
      const result = await sendNewsletter({ subject: draft.subject, blocks: draft.blocks, intro: draft.intro, stories: draft.stories, issueNumber: draft.issueNumber }, env);
      await settleDraftAfterSend(env, id, result);
    } catch (err) {
      console.error(`Failed to send scheduled newsletter ${id}:`, err);
      try { await patchDraft(env, id, { status: "failed", failure: String(err?.message || err).slice(0, 300) }); } catch { /* logged above */ }
    }
  }
}

// After a send that came from a draft: a clean send removes the draft (the issue is archived in
// newsletter_sends); anything else keeps it, marked 'failed' with the counts, so it is neither
// lost nor re-sent by a later tick. Before W6 the draft was deleted whatever happened.
async function settleDraftAfterSend(env, id, result) {
  if (result && result.success && result.failed === 0) {
    const del = await fetch(draftUrl(env, id), { method: "DELETE" });
    if (!del.ok) console.error(`Newsletter ${id} was sent, but its draft could not be removed (HTTP ${del.status}).`);
    return;
  }
  await patchDraft(env, id, {
    status: "failed",
    failure: result?.error ? String(result.error).slice(0, 300) : null,
    sent: result?.sent ?? 0,
    failedCount: result?.failed ?? 0,
    sendId: result?.sendId ?? null,
  });
}

function normaliseBlocks({ blocks, intro, stories }) {
  if (Array.isArray(blocks)) return blocks;
  const out = [];
  if (typeof intro === "string" && intro.trim()) {
    out.push({ type: "text", id: Date.now().toString(), content: intro });
  }
  (stories || []).forEach((s, i) => {
    out.push({ type: "story", id: (Date.now() + i + 1).toString(), ...s });
  });
  return out;
}

// Resolves { success, mode, sent, failed, allowlistOpen, sendId } — or { error, status } when
// nothing was sent. W6: `status` is the HTTP status the /send route answers with, so a refusal is a
// refusal on the wire too (before W6 every one of these came back as HTTP 200, and the admin, which
// checked only res.ok, said "Test sent" for a test the allowlist had refused).
//
// `onlyTo` (W6) sends to exactly those addresses — the retry of a partial send, which must mail the
// ones that failed and nobody who already has the issue.
async function sendNewsletter({ subject, blocks, intro, stories, issueNumber, testEmail, onlyTo, archive = true }, env) {
  const normalisedBlocks = normaliseBlocks({ blocks, intro, stories });
  const subsRes = await fetch(`${env.FIREBASE_DATABASE_URL}/subscribers.json?auth=${env.FIREBASE_SECRET}`);
  if (!subsRes.ok) return { error: `Could not read the subscriber list (HTTP ${subsRes.status}). Nothing was sent.`, status: 502 };
  const listed = Object.entries((await subsRes.json()) || {}).filter(([, s]) => s?.email);
  const active = listed.filter(([, s]) => s.status !== "unsubscribed");
  // who gets it: [key, row] pairs, each row carrying its own code to leave by
  let to = active;
  if (Array.isArray(onlyTo)) {
    // SHARE-1: a retry mails only the ones still on the list. Anyone who has left since is skipped.
    const owed = onlyTo.filter((e) => typeof e === "string" && e.includes("@"));
    to = owed.map((e) => active.find(([, s]) => sameAddress(s.email) === sameAddress(e))).filter(Boolean);
    if (owed.length && !to.length) return { success: true, mode: "live", sent: 0, failed: 0, skipped: owed.length, allowlistOpen: false, sendId: null, failedRecipients: [] };
  }
  let allowlistOpen = false;
  if (testEmail) {
    // A single-address test send already existed; what it lacked was any limit
    // on WHICH address. TEST_SEND_ALLOWLIST (comma-separated, case-insensitive)
    // closes that. It fails OPEN when unset rather than closed, deliberately:
    // the acceptance test for a freshly pasted Worker IS a test send, and a
    // Worker that could not send one until an env var existed would be
    // unverifiable at exactly the moment verification matters. The response
    // reports allowlistOpen so an unconfigured Worker says so out loud.
    const raw = String(env.TEST_SEND_ALLOWLIST || "").trim();
    if (!raw) {
      allowlistOpen = true;
    } else {
      const allowed = raw.split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
      if (!allowed.includes(String(testEmail).trim().toLowerCase())) {
        return { error: `Test sends are restricted. ${testEmail} is not on TEST_SEND_ALLOWLIST. Nothing was sent.`, status: 403 };
      }
    }
    // An address that isn't on the list gets a code nobody has, so its link ends on the dead-link page.
    const row = [...active, ...listed].find(([, s]) => sameAddress(s.email) === sameAddress(testEmail));
    to = [row ? [row[0], { ...row[1], email: testEmail }] : [null, { email: testEmail, leave: newLeaveCode() }]];
  }
  if (to.length === 0) return { error: "No active subscribers. Nothing was sent.", status: 409 };
  // The codes come first: an issue whose link to leave wouldn't work is not sent.
  try { await withLeaveCodes(to, env); } catch (err) {
    return { error: `Could not prepare the unsubscribe links (${err?.message || "error"}). Nothing was sent.`, status: 502 };
  }
  const html = labelLinksHtml(buildEmail({ subject, blocks: normalisedBlocks, issueNumber }));
  const text = labelLinksText(buildEmailText({ subject, blocks: normalisedBlocks, issueNumber }));
  const BATCH_SIZE = 50;
  let sent = 0;
  let failed = 0;
  const failedRecipients = [];
  for (let i = 0; i < to.length; i += BATCH_SIZE) {
    const batch = to.slice(i, i + BATCH_SIZE).map(([, s]) => s);
    const batchPayload = batch.map(({ email, leave }) => ({
      from: `Calvary Scribblings <${env.FROM_EMAIL}>`,
      to: [email],
      subject: testEmail ? `[TEST] ${subject}` : subject,
      html: html.replaceAll(LEAVE_SLOT, leave),
      text: text.replaceAll(LEAVE_SLOT, leave),
      headers: leaveHeaders(leave),
    }));
    let ok = false;
    try {
      const resendRes = await fetch("https://api.resend.com/emails/batch", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${env.RESEND_API_KEY}` },
        body: JSON.stringify(batchPayload),
      });
      ok = resendRes.ok;
      if (!ok) console.error(`[send] Resend refused a batch of ${batch.length}: HTTP ${resendRes.status}`);
    } catch (err) {
      console.error(`[send] a batch of ${batch.length} could not reach Resend (${err?.name || "Error"})`);
    }
    if (ok) { sent += batch.length; } else { failed += batch.length; failedRecipients.push(...batch.map((s) => s.email)); }
  }
  let sendId = null;
  if (!testEmail && archive) {
    const logRes = await fetch(`${env.FIREBASE_DATABASE_URL}/newsletter_sends.json?auth=${env.FIREBASE_SECRET}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        subject,
        issueNumber: issueNumber || null,
        sentAt: new Date().toISOString(),
        recipientCount: sent,
        failedCount: failed,
        // W6: who did NOT get it, so "Retry the ones that failed" can reach exactly them.
        failedRecipients: failedRecipients.length ? failedRecipients : null,
        retryOf: Array.isArray(onlyTo) ? "retry" : null,
        storySlugs: normalisedBlocks.filter((b) => b.type === "story").map((b) => b.slug),
        // The archive. Until now this record held metadata only, so the body of
        // every issue ever sent was unrecoverable the moment the draft was
        // deleted — seven issues are already gone that way. Storing the blocks
        // makes a sent issue reproducible: the same array through the same
        // renderer yields the same mail. `formats` is a cheap census so a future
        // grammar version can find which archived issues predate it.
        blocks: normalisedBlocks,
        formats: [...new Set(normalisedBlocks.filter((b) => b.type === "text").map((b) => b.format || "legacy-escaped"))],
      }),
    });
    if (logRes.ok) { try { sendId = (await logRes.json())?.name || null; } catch { /* the mail went; only the id is missing */ } }
    else console.error(`[send] the issue was mailed but its archive record was refused (HTTP ${logRes.status})`);
  }
  if (sent === 0) return { error: `The mail service refused every batch. None of the ${failed} emails went.`, status: 502, sent, failed, sendId, failedRecipients };
  return { success: true, mode: testEmail ? "test" : "live", sent, failed, allowlistOpen, sendId, failedRecipients };
}

function escHtml(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// ── cs-inline-v1 ─────────────────────────────────────────────────────────────
// Hand-copy of app/lib/newsletterRender.js — see the CS-INLINE-V1 CONTRACT note
// in the header. Keep character-identical to that module.
//
//   **bold**  *italic*  __underline__  [text](https://…)  \* \_ \[ \] \\
//
// Escape first, then substitute only recognised markers. Unrecognised input —
// a stray <, an unclosed **, a javascript: URL — stays escaped as literal text.
const CS_L0 = "\u0000";
const CS_E0 = "\u0001";
const CS_SENTINELS = /[\u0000\u0001]/g;
const CS_LINK_SLOT = /\u0000(\d+)\u0000/g;
const CS_ESC_SLOT = /\u0001(\d+)\u0001/g;
const CS_SAFE_URL = /^https?:\/\//i;
const CS_LINK = /\[([^\]\n]*)\]\(([^\s)]+)\)/g;
const CS_BACKSLASH = /\\([*_[\]\\])/g;

function csEmphasisHtml(s) {
  return s
    .replace(/\*\*([^\n]+?)\*\*/g, "<strong>$1</strong>")
    .replace(/__([^\n]+?)__/g, '<u style="text-decoration:underline;">$1</u>')
    .replace(/\*([^\n*]+?)\*/g, "<em>$1</em>");
}

function csEmphasisStrip(s) {
  return s
    .replace(/\*\*([^\n]+?)\*\*/g, "$1")
    .replace(/__([^\n]+?)__/g, "$1")
    .replace(/\*([^\n*]+?)\*/g, "$1");
}

function csExtract(src) {
  let s = String(src ?? "").replace(CS_SENTINELS, "");
  const escaped = [];
  s = s.replace(CS_BACKSLASH, (_m, ch) => `${CS_E0}${escaped.push(ch) - 1}${CS_E0}`);
  const links = [];
  s = s.replace(CS_LINK, (m, text, url) => {
    if (!CS_SAFE_URL.test(url)) return m;
    return `${CS_L0}${links.push({ text, url }) - 1}${CS_L0}`;
  });
  return { s, escaped, links };
}

function renderInlineHtmlMirror(src) {
  const { s: raw, escaped, links } = csExtract(src);
  let s = csEmphasisHtml(escHtml(raw));
  s = s.replace(CS_LINK_SLOT, (_m, i) => {
    const { text, url } = links[Number(i)];
    return `<a href="${escHtml(url)}" style="color:#6b2fad;">${csEmphasisHtml(escHtml(text))}</a>`;
  });
  return s.replace(CS_ESC_SLOT, (_m, i) => escHtml(escaped[Number(i)]));
}

function renderInlineTextMirror(src) {
  const { s: raw, escaped, links } = csExtract(src);
  let s = csEmphasisStrip(raw);
  s = s.replace(CS_LINK_SLOT, (_m, i) => {
    const { text, url } = links[Number(i)];
    return `${csEmphasisStrip(text)} (${url})`;
  });
  return s.replace(CS_ESC_SLOT, (_m, i) => escaped[Number(i)]);
}

// ── Image blocks ─────────────────────────────────────────────────────────────
// Hand-copy of app/lib/newsletterRender.js:imageBlockError / renderImageHtml /
// renderImageText, under the same lockstep rule as the inline renderers above.
//
// 540 = the 620px shell minus the 40px cell padding on each side. Hard-coded in
// the width attribute because Outlook's Word engine ignores CSS width on images
// and will otherwise render the intrinsic pixel size; max-width:100% and
// height:auto then let every other client scale it down on narrow screens.
//
// FAIL CLOSED. A block with a non-https src, or with no alt text, renders
// NOTHING — no img, no empty cell, no placeholder. The composer refuses to save
// such a block and this refuses to render one, so a malformed block cannot
// reach an inbox by any route. https only: mail clients increasingly refuse
// mixed content, and an http image in an https mail view is a broken picture.
const IMAGE_WIDTH_MIRROR = 540;
const IMAGE_SRC_MIRROR = /^https:\/\//i;

function imageBlockErrorMirror(block) {
  const b = block || {};
  const src = String(b.src ?? "").trim();
  const alt = String(b.alt ?? "").trim();
  if (!src) return "Image needs a source — upload a file first.";
  if (!IMAGE_SRC_MIRROR.test(src)) return "Image source must be an absolute https:// URL.";
  if (!alt) return "Alt text is required — most mail clients block images, and alt text is all those readers get.";
  return null;
}

function renderImageHtmlMirror(block) {
  if (imageBlockErrorMirror(block)) return "";
  const src = String(block.src).trim();
  const alt = String(block.alt).trim();
  return `<img src="${escHtml(src)}" alt="${escHtml(alt)}" width="${IMAGE_WIDTH_MIRROR}" style="display:block;max-width:100%;height:auto;border-radius:6px;" />`;
}

function renderImageTextMirror(block) {
  if (imageBlockErrorMirror(block)) return "";
  return `[image: ${String(block.alt).trim()}]`;
}

// The mail's text/plain part, derived from the SAME block array the HTML came
// from so the two parts cannot drift. Resend previously received only `html`,
// which meant no author-controlled plain-text alternative existed at all.
function buildEmailText({ subject, blocks, issueNumber }) {
  const lines = [`Calvary Scribblings — Issue #${issueNumber || "—"}`, subject || "", ""];
  for (const b of blocks || []) {
    if (!b || !b.type) continue;
    if (b.type === "text") {
      const body = b.format === "cs-inline-v1"
        ? renderInlineTextMirror(b.content)
        : String(b.content || "");
      const paras = body.split(/\n\n+/).map((p) => p.trim()).filter(Boolean);
      if (paras.length) lines.push(paras.join("\n\n"), "");
    } else if (b.type === "divider") {
      lines.push("—".repeat(24), "");
    } else if (b.type === "image") {
      // `[image: alt]`, not the URL — the src is a signed storage link that is
      // unreadable noise in a text mail, while the alt text is the actual
      // information the picture was carrying.
      const line = renderImageTextMirror(b);
      if (line) lines.push(line, "");
    } else if (b.type === "story") {
      lines.push(
        `${b.category || "Fiction"} — ${b.title || ""}`,
        `by ${b.author || ""}`,
        ...(b.excerpt ? [String(b.excerpt).slice(0, 120)] : []),
        `https://calvaryscribblings.co.uk/stories/${b.slug}`,
        ""
      );
    }
  }
  lines.push(
    "More stories are waiting for you: https://calvaryscribblings.co.uk",
    "",
    "You're receiving this because you subscribed to Calvary Scribblings.",
    "Calvary Media UK Ltd. · calvaryscribblings.co.uk",
    "Unsubscribe: https://calvary-newsletter.calvarymediauk.workers.dev/unsubscribe?t=LEAVE-CODE-GOES-HERE"
  );
  return lines.join("\n");
}

function buildNewsletterWelcome(leave) {
  const purple = "#6b2fad";
  return `<!DOCTYPE html>
<html><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1.0"/></head>
<body style="margin:0;padding:0;background:#f8f7fc;font-family:Georgia,'Times New Roman',serif;">
  <table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 0;">
    <table width="620" cellpadding="0" cellspacing="0" style="background:#fff;max-width:620px;width:100%;">
      <tr><td style="background:${purple};padding:36px 40px 28px;text-align:center;">
        <h1 style="color:#fff;font-size:30px;font-weight:700;margin:0 0 6px;font-family:Georgia,serif;">Calvary Scribblings</h1>
        <p style="color:rgba(255,255,255,0.7);font-size:13px;margin:0;font-family:Arial,sans-serif;letter-spacing:1px;">The Story Island 🏝️</p>
      </td></tr>
      <tr><td style="padding:40px 40px 16px;">
        <h2 style="color:#1a1a2e;font-size:22px;font-weight:700;margin:0 0 20px;font-family:Georgia,serif;">You've arrived on The Story Island.</h2>
        <p style="color:#444460;font-size:16px;line-height:1.75;margin:0 0 16px;">Thank you for subscribing. From now on, we'll be landing in your inbox with the best of what's happening on Calvary Scribblings — new stories, fresh voices, and the occasional note from the editorial desk.</p>
        <p style="color:#444460;font-size:16px;line-height:1.75;margin:0 0 16px;">We publish original fiction, poetry, and creative non-fiction from writers who mean it. No filler, no noise — just the kind of writing that makes you forget where you are for a moment.</p>
        <p style="color:#444460;font-size:16px;line-height:1.75;margin:0 0 32px;">In the meantime, the island is open. Come have a read.</p>
        <table cellpadding="0" cellspacing="0"><tr><td style="border-radius:6px;background:${purple};">
          <a href="https://calvaryscribblings.co.uk" style="color:#fff;font-size:14px;font-weight:600;font-family:Arial,sans-serif;padding:13px 28px;display:inline-block;text-decoration:none;">Visit The Story Island</a>
        </td></tr></table>
      </td></tr>
      <tr><td style="padding:32px 40px 0;"><hr style="border:none;border-top:1px solid #ede8f5;"/></td></tr>
      <tr><td style="padding:16px 40px;">
        <p style="color:#999;font-size:13px;line-height:1.6;margin:0;">You can unsubscribe at any time via the link below.</p>
      </td></tr>
      <tr><td style="background:#1a1a2e;padding:28px 40px;text-align:center;">
        <p style="color:rgba(255,255,255,0.5);font-size:12px;margin:0 0 8px;font-family:Arial,sans-serif;line-height:1.6;">You're receiving this because you subscribed at calvaryscribblings.co.uk<br/>Calvary Media UK Ltd. · London, United Kingdom</p>
        <a href="${leaveUrl(leave)}" style="color:rgba(255,255,255,0.35);font-size:11px;font-family:Arial,sans-serif;">Unsubscribe</a>
      </td></tr>
    </table>
  </td></tr></table>
</body></html>`;
}

function buildEmail({ subject, blocks, issueNumber }) {
  const purple = "#6b2fad";
  const blocksHtml = (blocks || []).map((b) => {
    if (!b || !b.type) return "";
    if (b.type === "text") {
      // A block WITHOUT a format field takes the original escape-everything
      // path unchanged — every draft and issue predating cs-inline-v1 renders
      // byte for byte as it always did.
      const inline = b.format === "cs-inline-v1" ? renderInlineHtmlMirror : escHtml;
      const paras = String(b.content || "")
        .split(/\n\n+/)
        .map((p) => p.trim())
        .filter(Boolean)
        .map((p) => `<p style="color:#1a1a2e;font-size:16px;line-height:1.75;margin:0 0 16px;">${inline(p)}</p>`)
        .join("");
      if (!paras) return "";
      return `<tr><td style="padding:20px 40px;">${paras}</td></tr>`;
    }
    if (b.type === "divider") {
      return `<tr><td><hr style="border:none;border-top:2px solid ${purple};width:100%;margin:24px 0;"/></td></tr>`;
    }
    if (b.type === "image") {
      // The same padded cell a text block uses, which is what makes 540 the
      // right width. An invalid block renders nothing at all — not an empty
      // cell — so it leaves no trace in the mail.
      const img = renderImageHtmlMirror(b);
      if (!img) return "";
      return `<tr><td style="padding:20px 40px;">${img}</td></tr>`;
    }
    if (b.type === "story") {
      // Story fields were the ONE place in this function interpolating raw —
      // title, author, excerpt, cover and slug all went in unescaped while text
      // blocks beside them were fully escaped. Source is admin-controlled CMS
      // data, so it was never an open injection, but an apostrophe-carrying
      // title is enough to break the markup. Same escHtml as everything else.
      const slug = escHtml(b.slug);
      const cover = escHtml(b.cover);
      const excerpt = String(b.excerpt || "");
      return `<tr><td style="padding:12px 40px;">
        <table width="100%" cellpadding="0" cellspacing="0"><tr>
          ${b.cover ? `<td width="110" valign="top"><img src="${cover}" width="110" height="70" alt="" style="border-radius:6px;object-fit:cover;display:block;" /></td>` : ""}
          <td valign="top" style="padding-left:${b.cover ? "16px" : "0"};">
            <p style="color:${purple};font-size:10px;letter-spacing:2px;text-transform:uppercase;margin:0 0 4px;font-family:Arial,sans-serif;font-weight:600;">${escHtml(b.category || "Fiction")}</p>
            <a href="https://calvaryscribblings.co.uk/stories/${slug}" style="text-decoration:none;">
              <h2 style="color:#1a1a2e;font-size:17px;font-weight:700;margin:0 0 4px;font-family:Georgia,serif;">${escHtml(b.title)}</h2>
            </a>
            <p style="color:#666680;font-size:12px;margin:0 0 6px;font-family:Arial,sans-serif;">by ${escHtml(b.author)}</p>
            ${excerpt ? `<p style="color:#444460;font-size:13px;line-height:1.6;margin:0 0 8px;">${escHtml(excerpt.slice(0, 120))}${excerpt.length > 120 ? "…" : ""}</p>` : ""}
            <a href="https://calvaryscribblings.co.uk/stories/${slug}" style="color:${purple};font-size:12px;font-weight:600;font-family:Arial,sans-serif;">Read on Calvary Scribblings →</a>
          </td>
        </tr></table>
      </td></tr>`;
    }
    return "";
  }).join("");

  return `<!DOCTYPE html>
<html><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1.0"/></head>
<body style="margin:0;padding:0;background:#f8f7fc;font-family:Georgia,'Times New Roman',serif;">
  <table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 0;">
    <table width="620" cellpadding="0" cellspacing="0" style="background:#fff;max-width:620px;width:100%;">
      <tr><td style="background:${purple};padding:36px 40px 28px;text-align:center;">
        <p style="color:rgba(255,255,255,0.55);font-size:11px;letter-spacing:3px;text-transform:uppercase;margin:0 0 8px;font-family:Arial,sans-serif;">Issue #${issueNumber || "—"} · Weekly Digest</p>
        <h1 style="color:#fff;font-size:30px;font-weight:700;margin:0 0 6px;font-family:Georgia,serif;">Calvary Scribblings</h1>
        <p style="color:rgba(255,255,255,0.7);font-size:13px;margin:0;font-family:Arial,sans-serif;letter-spacing:1px;">The Story Island 🏝️</p>
      </td></tr>
      ${blocksHtml}
      <tr><td style="padding:24px 40px 36px;">
        <table width="100%" cellpadding="0" cellspacing="0"><tr><td style="background:#f3eefb;border-radius:10px;padding:24px 28px;text-align:center;">
          <p style="color:#1a1a2e;font-size:15px;margin:0 0 14px;">More stories are waiting for you on the platform.</p>
          <a href="https://calvaryscribblings.co.uk" style="background:${purple};color:#fff;padding:12px 28px;border-radius:6px;font-size:13px;font-family:Arial,sans-serif;font-weight:600;text-decoration:none;display:inline-block;">Visit Calvary Scribblings</a>
        </td></tr></table>
      </td></tr>
      <tr><td style="background:#1a1a2e;padding:28px 40px;text-align:center;">
        <p style="color:rgba(255,255,255,0.5);font-size:12px;margin:0 0 8px;font-family:Arial,sans-serif;line-height:1.6;">You're receiving this because you subscribed to Calvary Scribblings.<br/>Calvary Media UK Ltd. · calvaryscribblings.co.uk</p>
        <a href="https://calvary-newsletter.calvarymediauk.workers.dev/unsubscribe?t=LEAVE-CODE-GOES-HERE" style="color:rgba(255,255,255,0.35);font-size:11px;font-family:Arial,sans-serif;">Unsubscribe</a>
      </td></tr>
    </table>
  </td></tr></table>
</body></html>`;
}

// An old link after 31 March 2027: a 410, and on to the page's dead-link words.
function goneLinkPage() {
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><meta name="robots" content="noindex"/><meta http-equiv="refresh" content="0;url=${LEAVE_PAGE}"/><title>The Friday newsletter</title></head>
<body><p>This link doesn\u2019t work any more.</p><p><a href="${LEAVE_PAGE}">Calvary Scribblings</a></p></body></html>`;
}
