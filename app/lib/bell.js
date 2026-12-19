// NOTIF-B2 — THE ONE LIST (rulings 305, 325, 326, 327), as data. Pure: no Firebase, no React.
//
// The bell, the panel, /notifications and the Square's bell all draw from what this file makes of
// four bounded reads (app/lib/useBell.js):
//
//   inbox/{uid}                    the new list, server-written (P1), newest N by `at`
//   announcements                  one shared item per new story or instalment (P3, ruling 308)
//   library_notifications/{uid}    the app's old Home bell, newest N by createdAt
//   notifications/{uid}            the app's old Square bell, newest N by createdAt
//
// EACH EVENT ONCE:
//   · an old note with `nid` is the server's mirror of an inbox record (for the app's old bells):
//     the inbox record is shown, the mirror never;
//   · an old `new_story` note is one follower's copy of an announcement: shown only when no
//     announcement for that story is in the list, and then once per story;
//   · an old `square_post` note is never shown (ruling 320);
//   · a note from a reader the viewer has blocked or muted is not shown, from any source.
//
// THE COUNT (ruling 326): what arrived after inbox_state/{uid}/seenAt. Opening the panel or the page
// sets seenAt to now. A reader with no seenAt yet: an old note counts while it is unread (its own
// `read` flag, which the old panels kept), anything new counts if it came after they joined.
//
// NAMES are never stored copies: an item names its sender by uid, and the row draws them live
// (identityOf). No sender at all is the house: "Calvary Scribblings". A sender with no profile is
// "Reader".

import { formFor } from '../../scripts/push/forms.mjs';

export const HOUSE_NAME = 'Calvary Scribblings';
export const NO_PROFILE_NAME = 'Reader';

/**
 * How many of each source the bell reads. Every read is bounded; nothing reads a whole node.
 * The inbox and the two old nodes read one more than the badge's ceiling (BADGE_CAP), so a count
 * past 99 always shows as "99+" and never stops short at the window's edge.
 */
export const READ_LIMITS = Object.freeze({ inbox: 100, announcements: 30, library: 100, square: 100, following: 1000 });
/** The panel's rows. */
export const PANEL_ROWS = 5;
/** The badge's ceiling: above it, "99+". */
export const BADGE_CAP = 99;

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const str = (v) => (typeof v === 'string' && v ? v : null);
const words = (v) => (typeof v === 'string' && v.trim() ? v.trim() : null);
/** A whole, positive number of Scribbles, or null. */
const amountOf = (v) => (Number.isInteger(v) && v > 0 ? v : null);

// ── the kinds, as the rows draw them ──────────────────────────────────────────────────────────
// badge: the 18px (16px in the panel) circle at the picture's corner. tile: a sender-less item drawn
// as a dark round tile instead of a face (components/bell/icons.js TILES). BELL-1: the canvas's
// colours; each kind's own glyph is chosen in icons.js (GLYPH_OF_KIND), `glyph` here is the fallback.
export const BADGES = Object.freeze({
  heart: { ground: '#A92339', glyph: 'heart', ink: '#F6EFE6' },                 // reactions (filled)
  violet: { ground: '#6E45C8', glyph: 'bubble', ink: '#F6EFE6', stroke: 2.6 },  // replies, mentions, responses, quotes
  slate: { ground: '#4A5578', glyph: 'message', ink: '#F6EFE6', stroke: 2.6 },  // messages and follows
  gold: { ground: '#C9A84C', glyph: 'book', ink: '#1A140A', stroke: 2.4 },      // new stories and instalments
});

const LEGACY_REACTIONS = new Set(['heart', 'fire', 'clap', 'quill', 'like']);

/**
 * The words of every row (rule 13, curly quotes throughout). Each entry is marked with where it
 * comes from:
 *   DESIGN   a line Ikenna's approved design shows (rulings 305–327; NOTIF-B2 ship, 4 Nov 2026)
 *   PUSH     the push wording ruled 25 Sep 2026 (docs/PUSH-GO-LIVE.md, scripts/push/forms.mjs)
 *   RULED n  ruled on 5 Nov 2026 (docs/COPY-RULINGS.md, rulings 338–343; built in STORY-W1)
 * A row's first line is `{name}` + the words, the name at weight 600; where the design sets other
 * words in bold, the entry says which. Its second line is a title (#D8D0C2) or quoted words
 * (#A39CB2, inside “ ”).
 */
export const WORDS = Object.freeze({
  reply_story: 'replied to your response',                           // DESIGN, then “quoted words”
  reply_square: 'replied to your post',                              // RULED 338
  reply_square_you: 'replied to you',                                // RULED 338 (in a Square thread)
  reply_open_pages: 'replied to you on Open Pages',                  // RULED 338
  mention_story: 'mentioned you in a response',                      // RULED 338
  mention_square: 'mentioned you in the Square',                     // DESIGN, then “quoted words”
  quote: 'quoted your post',                                         // RULED 338
  message_one: 'sent you a message',                                 // RULED 338
  message_many: (count) => `sent you ${count} messages`,             // DESIGN
  follow: 'started following you',                                   // DESIGN
  reaction_response: 'liked your response',                         // DESIGN, then “on {title}” (every reaction: RULED 339)
  reaction_on: (title) => `on ${title}`,                             // DESIGN (the second line)
  reaction_post: 'liked your post',                                  // RULED 339
  story_reaction: 'liked your story',                                // RULED 339
  responses: (n) => (n === 1 ? '1 new response' : `${n} new responses`), // DESIGN, bold (“1 new response”: RULED 338)
  responses_tail: 'on your story',                                   // DESIGN, then {title}
  new_story: (form) => `New ${form} by`,                             // DESIGN + PUSH ({form}), then {writer} bold, {title}
  new_story_unknown: 'New story by',                                 // PUSH (FALLBACK_FORM: the story’s form not yet read)
  new_instalment: 'New instalment by',                               // RULED 341, then {writer} bold, “{series}, {part}”
  from_followed: 'FROM A WRITER YOU FOLLOW',                         // DESIGN, the third line
  badge: 'You earned a new badge',                                   // RULED 343 (the note names no badge)
  badge_named: (badge) => `You earned the ${badge} badge`,           // RULED 343
  tier_up: 'You’re now a',                                           // DESIGN, then {tier} bold
  tier_up_unnamed: 'You reached a new tier',                         // RULED 338 (no tier named)
  open_pages_live: 'Your piece is live in',                          // DESIGN, then “Open Pages” bold, {title}
  open_pages_name: 'Open Pages',                                     // DESIGN (bold)
  open_pages_declined: 'Your piece couldn’t go live in Open Pages',  // RULED 342, then {title}
  square_opens: 'The Square is open.',                               // DESIGN (bold)
  square_opens_tail: 'Tonight’s question is waiting.',               // DESIGN
  gift_opened_lead: 'Your gift of ',                                   // RULED GIFT-26 (19 Dec 2026): ‘Your gift of <i>Title</i> was opened.’
  gift_opened_tail: ' was opened.',                                    // RULED GIFT-26
  gift_opened_untitled: 'Your gift was opened.',                       // RULED GIFT-26, without the title (a record with none; none is written so)
  reward: 'You earned Scribbles',                                    // RULED 343 (the note carries no amount and no words)
  reward_amount: (n) => `You earned ${n} Scribbles`,                 // RULED 343
  others: (n) => (n === 1 ? '1 other' : `${n} others`),              // DESIGN (“and {n} others”); two are both named (RULED 340), “1 other” only when the second is unknown
});

// ── normalising the four sources into rows ────────────────────────────────────────────────────

/**
 * One row: { key, source, kind, at, actor, actors, actorCount, count, badge, tile, verb, quote,
 * title, slug, href, cover, legacyRead, raw }.
 */
function row(over) {
  return { actor: null, actors: [], actorCount: 0, count: 1, badge: null, tile: null, verb: '', quote: null, title: null, slug: null, href: null, legacyRead: null, ...over };
}

// The story page has no per-response anchor yet, so a response row opens the story itself.
const storyHref = (slug) => (slug ? `/stories/${encodeURIComponent(slug)}` : null);
const threadHref = (rootId, replyId = null) => {
  if (!rootId) return null;
  const base = `/square/p?id=${encodeURIComponent(rootId)}`;
  return replyId && replyId !== rootId ? `${base}&reply=${encodeURIComponent(replyId)}` : base;
};

/** An inbox record (P1) as a row. Unknown kinds are dropped, never drawn as something else. */
export function fromInbox(id, r) {
  if (!isObj(r) || !str(r.kind)) return null;
  const s = isObj(r.subject) ? r.subject : {};
  const grouped = Array.isArray(r.recent);
  const actors = grouped ? r.recent.filter((u) => typeof u === 'string') : (str(r.actor) ? [r.actor] : []);
  const base = {
    key: `inbox:${id}`, source: 'inbox', kind: r.kind, at: num(r.at), actor: actors[0] || null, actors,
    actorCount: grouped ? Math.max(num(r.actorCount), actors.length) : (actors.length ? 1 : 0),
    count: grouped ? Math.max(1, num(r.count)) : 1, subject: s, raw: r,
  };
  const square = !!s.postId;
  switch (r.kind) {
    case 'reply':
      if (s.pieceId) return row({ ...base, badge: 'violet', verb: WORDS.reply_open_pages, href: `/open-pages/${encodeURIComponent(s.pieceId)}` });
      if (square) return row({ ...base, badge: 'violet', verb: s.to === 'you' ? WORDS.reply_square_you : WORDS.reply_square, needsPost: s.postId, href: threadHref(s.threadId, s.postId) });
      return row({ ...base, badge: 'violet', verb: WORDS.reply_story, slug: s.slug, href: storyHref(s.slug, s.commentId), needsQuote: s.slug && s.commentId ? { slug: s.slug, commentId: s.commentId } : null });
    case 'mention':
      if (square) return row({ ...base, badge: 'violet', verb: WORDS.mention_square, needsPost: s.postId, href: threadHref(s.threadId, s.postId) });
      return row({ ...base, badge: 'violet', verb: WORDS.mention_story, slug: s.slug, href: storyHref(s.slug, s.commentId), needsQuote: s.slug && s.commentId ? { slug: s.slug, commentId: s.commentId } : null });
    case 'quote':
      return row({ ...base, badge: 'violet', verb: WORDS.quote, href: threadHref(s.threadId, s.postId) });
    case 'message':
      return row({ ...base, badge: 'slate', verb: base.count > 1 ? WORDS.message_many(base.count) : WORDS.message_one, actorCount: Math.min(base.actorCount, 1), href: base.actor ? `/square?dm=${encodeURIComponent(base.actor)}` : '/square' });
    case 'follow':
      return row({ ...base, badge: 'slate', verb: WORDS.follow, href: base.actor ? `/user?id=${encodeURIComponent(base.actor)}` : null });
    case 'reaction':
      return row({ ...base, badge: 'heart', verb: square ? WORDS.reaction_post : WORDS.reaction_response, slug: s.slug || null, needsTitle: square ? null : (s.slug || null), href: square ? threadHref(s.threadId, s.postId) : storyHref(s.slug, s.commentId) });
    case 'story_reaction':
      return row({ ...base, badge: 'heart', verb: WORDS.story_reaction, slug: s.slug, href: storyHref(s.slug), needsTitle: s.slug || null });
    case 'response':
      return row({ ...base, badge: 'violet', verb: WORDS.responses_tail, slug: s.slug, href: storyHref(s.slug), needsTitle: s.slug || null });
    // Ruling 343: say what was earned when the record carries it (subject.badge, subject.amount),
    // today's words when it doesn't. No writer sets these yet (P7); see notificationKinds.js.
    case 'badge':
      return row({ ...base, actor: null, actors: [], tile: 'star', verb: words(s.badge) ? WORDS.badge_named(words(s.badge)) : WORDS.badge, href: '/profile' });
    case 'reward':
      return row({ ...base, actor: null, actors: [], tile: 'star', verb: amountOf(s.amount) ? WORDS.reward_amount(amountOf(s.amount)) : WORDS.reward, href: '/profile' });
    case 'tier_up':
      return row({ ...base, actor: null, actors: [], tile: 'star', verb: WORDS.tier_up, tier: str(s.tier), href: '/profile' });
    case 'open_pages_live':
      return row({ ...base, actor: null, actors: [], tile: 'feather', verb: WORDS.open_pages_live, needsPiece: str(s.pieceId), href: s.pieceId ? `/open-pages/${encodeURIComponent(s.pieceId)}` : '/open-pages' });
    case 'open_pages_declined':
      // Ruling 342: over its title. A declined piece is stored nowhere public (moderate.js), so its
      // title can only come from the record itself (subject.title); without it, no second line.
      return row({ ...base, actor: null, actors: [], tile: 'feather', verb: WORDS.open_pages_declined, title: words(s.title), href: '/open-pages' });
    case 'square_opens':
      return row({ ...base, actor: null, actors: [], tile: 'diamond', verb: WORDS.square_opens, href: '/square' });
    // GIFT-3 (ruling 26): ‘Your gift of <i>Title</i> was opened.’ — never who opened it. The row goes to
    // /gifts; its push opens the notifications list, which the app already handles.
    case 'gift_opened':
      return row({ ...base, actor: null, actors: [], tile: 'gift', title: words(s.title), href: '/gifts', pushHref: '/notifications' });
    default:
      return null;
  }
}

/** An announcement (P3) as a row. `followed` is the reader's following list. */
export function fromAnnouncement(id, a, followed) {
  if (!isObj(a) || !str(a.id) || (a.kind !== 'story' && a.kind !== 'instalment')) return null;
  const story = a.kind === 'story';
  return row({
    key: `ann:${id}`, source: 'announcement', kind: 'new_story', at: num(a.at),
    writer: str(a.authorUid), fromFollowed: !!(a.authorUid && followed?.[a.authorUid]),
    badge: 'gold', verb: story ? WORDS.new_story : WORDS.new_instalment,
    slug: story ? a.id : null, instalmentId: story ? null : a.id, seriesId: str(a.seriesId),
    href: story ? storyHref(a.id) : `/series/instalment/${encodeURIComponent(a.id)}`,
    needsStory: story ? a.id : null, needsInstalment: story ? null : { id: a.id, seriesId: str(a.seriesId) },
    raw: a,
  });
}

/** An old note (either old node) as a row, or null when the list must not show it. */
export function fromLegacy(node, id, n) {
  if (!isObj(n) || !str(n.type)) return null;
  if (str(n.nid)) return null;                 // the server's mirror: its inbox record is the row
  if (n.type === 'square_post') return null;   // ruling 320
  const from = str(n.fromUid);
  const base = {
    key: `${node === 'library_notifications' ? 'lib' : 'sq'}:${id}`, source: node, kind: n.type, at: num(n.createdAt),
    actor: from, actors: from ? [from] : [], actorCount: from ? 1 : 0, legacyRead: n.read === true, legacyId: id, raw: n,
    quote: str(n.commentText),
  };
  const square = node === 'notifications';
  const sqHref = n.postId ? (n.threadId ? threadHref(n.threadId, n.postId) : threadHref(n.postId)) : null;
  switch (n.type) {
    case 'reply':
      if (square && n.slug) return row({ ...base, badge: 'violet', verb: WORDS.reply_story, slug: n.slug, href: storyHref(n.slug) });
      if (square) return row({ ...base, badge: 'violet', verb: WORDS.reply_square, href: sqHref });
      return row({ ...base, badge: 'violet', verb: WORDS.reply_story, slug: str(n.slug), href: storyHref(n.slug, n.commentId) });
    case 'square_reply':
      return row({ ...base, badge: 'violet', verb: WORDS.reply_square, needsPost: str(n.postId), href: sqHref });
    case 'square_reply_to_you':
      return row({ ...base, badge: 'violet', verb: WORDS.reply_square_you, needsPost: str(n.postId), href: sqHref });
    case 'square_quote':
      return row({ ...base, badge: 'violet', verb: WORDS.quote, href: sqHref });
    case 'mention':
      return square
        ? row({ ...base, badge: 'violet', verb: WORDS.mention_square, needsPost: str(n.postId), href: sqHref })
        : row({ ...base, badge: 'violet', verb: WORDS.mention_story, slug: str(n.slug), href: storyHref(n.slug) });
    case 'open_pages_reply':
      return row({ ...base, badge: 'violet', verb: WORDS.reply_open_pages, href: n.postId ? `/open-pages/${encodeURIComponent(n.postId)}` : '/open-pages' });
    case 'follow':
      return row({ ...base, badge: 'slate', verb: WORDS.follow, href: from ? `/user?id=${encodeURIComponent(from)}` : null });
    case 'new_story': {
      const slug = str(n.storySlug) || str(n.slug);
      return row({ ...base, kind: 'new_story', badge: 'gold', verb: WORDS.new_story, writer: from, actor: null, actors: [], actorCount: 0, slug, title: str(n.storyTitle), href: storyHref(slug), needsStory: slug });
    }
    case 'reward':
      // The house's own note: never a stored name. The words are the reader's own milestone. Ruling
      // 343: every writer (readCredit.js, the story page, the app) puts what was earned in
      // `message` (“You earned 5 Scribbles — 10 stories read milestone!”) and no amount field, so
      // the message stands; a note with no message keeps today's words.
      return row({ ...base, actor: null, actors: [], actorCount: 0, house: true, verb: str(n.message) || WORDS.reward, quote: null, href: '/profile' });
    default:
      if (LEGACY_REACTIONS.has(n.type)) {
        return square
          ? row({ ...base, kind: 'reaction', badge: 'heart', verb: n.slug ? WORDS.reaction_response : WORDS.reaction_post, href: n.slug ? storyHref(n.slug) : sqHref })
          : row({ ...base, kind: 'reaction', badge: 'heart', verb: WORDS.reaction_response, slug: str(n.slug), needsTitle: str(n.slug), href: storyHref(n.slug, n.commentId) });
      }
      return null;
  }
}

// ── the list ──────────────────────────────────────────────────────────────────────────────────

/**
 * Every source, merged, each event once, newest first.
 * @param src { inbox, announcements, library, square }: { id: record } each (already bounded)
 * @param opts { hidden: Set<uid>, followed: { uid: true } }
 */
export function buildList(src, { hidden = new Set(), followed = {} } = {}) {
  const out = [];
  const isHidden = (r) => r.actors.some((u) => hidden.has(u)) || (r.actor && hidden.has(r.actor));
  for (const [id, r] of Object.entries(src.inbox || {})) { const x = fromInbox(id, r); if (x) out.push(x); }
  const announced = new Set();
  for (const [id, a] of Object.entries(src.announcements || {})) {
    const x = fromAnnouncement(id, a, followed);
    if (!x) continue;
    if (x.writer && hidden.has(x.writer)) continue;
    announced.add(x.slug || `i:${x.instalmentId}`);
    out.push(x);
  }
  const legacyStories = new Set();
  for (const [node, list] of [['library_notifications', src.library], ['notifications', src.square]]) {
    for (const [id, n] of Object.entries(list || {})) {
      const x = fromLegacy(node, id, n);
      if (!x) continue;
      if (x.kind === 'new_story') {
        // One per story: the announcement if there is one, else the first old copy.
        if (!x.slug || announced.has(x.slug) || legacyStories.has(x.slug)) continue;
        legacyStories.add(x.slug);
        x.fromFollowed = true;   // an old copy only ever went to the writer's followers
        if (x.writer && hidden.has(x.writer)) continue;
      }
      out.push(x);
    }
  }
  return out.filter((r) => !isHidden(r)).sort((a, b) => b.at - a.at || (a.key < b.key ? -1 : 1));
}

/**
 * Is this row new to the reader? `seenAt` is inbox_state/{uid}/seenAt (null: never opened);
 * `joinedAt` is when their account was made (the floor for anything new before the first open).
 */
export function isUnread(r, seenAt, joinedAt = 0) {
  if (typeof seenAt === 'number' && seenAt > 0) return r.at > seenAt;
  if (r.legacyRead !== null && r.legacyRead !== undefined) return r.legacyRead === false;
  return r.at > num(joinedAt);
}

export const unreadCount = (list, seenAt, joinedAt) => list.reduce((n, r) => n + (isUnread(r, seenAt, joinedAt) ? 1 : 0), 0);

/** "99+" above the cap; null at zero (no badge). */
export function badgeText(n) {
  if (!n || n < 0) return null;
  return n > BADGE_CAP ? `${BADGE_CAP}+` : String(n);
}

export const ariaLabel = (n) => `Notifications, ${Math.max(0, n || 0)} unread`;

// ── time ──────────────────────────────────────────────────────────────────────────────────────

const LONDON = 'Europe/London';
const dayKey = (t) => new Intl.DateTimeFormat('en-GB', { timeZone: LONDON, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(t));

/** "now", "12m", "1h", "Mon", "28 Oct". */
export function timeLabel(at, now = Date.now()) {
  const d = Math.max(0, now - at);
  if (d < 60000) return 'now';
  if (d < 3600000) return `${Math.floor(d / 60000)}m`;
  if (d < 86400000) return `${Math.floor(d / 3600000)}h`;
  if (d < 7 * 86400000) return new Intl.DateTimeFormat('en-GB', { timeZone: LONDON, weekday: 'short' }).format(new Date(at));
  return new Intl.DateTimeFormat('en-GB', { timeZone: LONDON, day: 'numeric', month: 'short' }).format(new Date(at));
}

/** TODAY (London's calendar day), THIS WEEK (the six days before), EARLIER. */
export function sectionOf(at, now = Date.now()) {
  if (dayKey(at) === dayKey(now)) return 'TODAY';
  if (now - at < 7 * 86400000) return 'THIS WEEK';
  return 'EARLIER';
}

export function sections(list, now = Date.now()) {
  const order = ['TODAY', 'THIS WEEK', 'EARLIER'];
  const by = { TODAY: [], 'THIS WEEK': [], EARLIER: [] };
  for (const r of list) by[sectionOf(r.at, now)].push(r);
  return order.filter((k) => by[k].length).map((k) => ({ label: k, rows: by[k] }));
}

// ── the words of a row ────────────────────────────────────────────────────────────────────────

/**
 * The display name for a uid, live: their name, else "Reader". `null` uid: the house. A profile
 * still being read (`undefined` in `users`) draws a quiet placeholder, never "Reader": a reader
 * whose record simply hasn't arrived must not be misnamed, even for a moment.
 */
export const LOADING_NAME = '\u2026';
export function nameOf(uid, users) {
  if (!uid) return HOUSE_NAME;
  const u = users?.[uid];
  if (u === undefined) return LOADING_NAME;
  const n = u && (u.displayName || u.handle || u.username);
  return (typeof n === 'string' && n.trim()) ? n : NO_PROFILE_NAME;
}

/** The story's {form}, as the push names it (ruled 25 Sep); null until its index record is read. */
function formOf(story) {
  if (!story || typeof story !== 'object') return null;
  return formFor(story.category || '', story.subcategory || '');
}

/** What a new story's row shows: title and cover, and for an instalment its part and series. */
export function storyBits(r, d = {}) {
  if (r.slug) {
    const s = d.story?.(r.slug);
    return { title: (s && s.title) || r.title || null, cover: (s && (s.coverSmall || s.cover)) || null, form: formOf(s) };
  }
  if (r.instalmentId) {
    const i = d.instalment?.(r.instalmentId);
    const se = r.seriesId ? d.series?.(r.seriesId) : null;
    return { title: (se && se.title) || null, part: (i && typeof i.title === 'string' && i.title.trim()) || null, cover: (i && i.coverUrl) || (se && se.coverUrl) || null };
  }
  return { title: null, cover: null };
}

/**
 * The first line as parts: [{ name } | { text }], `name` drawn at weight 600. Grouped:
 * "Ada Obi and 4 others liked your response". New stories: "New short story by {writer}".
 * `d` holds the rows' live details (story, instalment, series); without them a new story reads
 * as the push's fallback until its record arrives.
 */
export function headline(r, users, d = {}) {
  if (r.kind === 'new_story') {
    const b = storyBits(r, d);
    const lead = r.instalmentId ? WORDS.new_instalment : (b.form ? WORDS.new_story(b.form) : WORDS.new_story_unknown);
    return [{ text: `${lead} ` }, { name: nameOf(r.writer, users) }];
  }
  if (r.kind === 'response') return [{ name: WORDS.responses(Math.max(1, r.count || 1)) }, { text: ` ${WORDS.responses_tail}` }];
  if (r.kind === 'square_opens') return [{ name: WORDS.square_opens }, { text: ` ${WORDS.square_opens_tail}` }];
  if (r.kind === 'tier_up') return r.tier ? [{ text: `${WORDS.tier_up} ` }, { name: r.tier }] : [{ text: WORDS.tier_up_unnamed }];
  if (r.kind === 'open_pages_live') return [{ text: `${WORDS.open_pages_live} ` }, { name: WORDS.open_pages_name }];
  if (r.kind === 'gift_opened') return r.title ? [{ text: WORDS.gift_opened_lead }, { title: r.title }, { text: WORDS.gift_opened_tail }] : [{ text: WORDS.gift_opened_untitled }];
  if (r.house || (!r.actor && !r.tile)) return [{ name: HOUSE_NAME }, { text: ` ${r.verb}` }];
  if (r.tile) return [{ text: r.verb }];
  const first = nameOf(r.actor, users);
  const others = Math.max(0, (r.actorCount || 1) - 1);
  // Ruling 340: exactly two are both named. The second is the record's next most recent actor; a
  // record that somehow lacks one falls back to the count rather than drawing a name it can't know.
  const second = r.actors?.[1] && r.actors[1] !== r.actor ? r.actors[1] : null;
  if (others === 1 && second) return [{ name: first }, { text: ' and ' }, { name: nameOf(second, users) }, { text: ` ${r.verb}` }];
  return others > 0
    ? [{ name: first }, { text: ` and ${WORDS.others(others)} ${r.verb}` }]
    : [{ name: first }, { text: ` ${r.verb}` }];
}

/**
 * The second line: { text, quoted } or null. A title is drawn plain (#D8D0C2), quoted words
 * inside “ ” (#A39CB2). `d` getters return undefined while a read is in flight, null for none.
 */
export function secondLine(r, d = {}) {
  if (r.kind === 'new_story') {
    const b = storyBits(r, d);
    // Ruling 341: an instalment's second line is “{series}, {part}”, whichever of the two is known.
    const t = r.instalmentId ? [b.title, b.part].filter(Boolean).join(', ') : b.title;
    return t ? { text: t, quoted: false } : null;
  }
  if (r.kind === 'open_pages_declined') return r.title ? { text: r.title, quoted: false } : null;
  const storyTitle = r.needsTitle ? (d.story?.(r.needsTitle)?.title || null) : null;
  if (r.kind === 'reaction' && r.slug) return storyTitle ? { text: WORDS.reaction_on(storyTitle), quoted: false } : null;
  if (r.kind === 'response' || r.kind === 'story_reaction') return storyTitle ? { text: storyTitle, quoted: false } : null;
  if (r.needsPiece) { const p = d.piece?.(r.needsPiece); return p && p.title ? { text: p.title, quoted: false } : null; }
  let q = r.quote || null;
  if (!q && r.needsQuote) q = d.quote?.(r.needsQuote.slug, r.needsQuote.commentId) || null;
  if (!q && r.needsPost) {
    const p = d.post?.(r.needsPost);
    q = p && !p.withdrawn && !p.removedBy && typeof p.text === 'string' ? p.text : null;
  }
  return q ? { text: q, quoted: true } : null;
}
