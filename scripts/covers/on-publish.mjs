// COVERS ON PUBLISH — the standing reconciler.
//
//   node scripts/covers/on-publish.mjs              # PLAN. Renders, compares, writes nothing.
//   node scripts/covers/on-publish.mjs --check      # same, but exits 1 if anything is stale.
//   node scripts/covers/on-publish.mjs --apply      # generate, upload, flip.
//   node scripts/covers/on-publish.mjs --slug foo   # one story, any of the above modes.
//
// ════════════════════════════════════════════════════════════════════════════════════════
// WHY THIS IS NOT A HOOK IN THE PUBLISH PATH, AND CANNOT BE
// ════════════════════════════════════════════════════════════════════════════════════════
// The obvious design is: the CMS saves a story and generates its cover in the same breath.
// It is not available here, for a reason that is structural rather than a matter of effort.
//
// The renderer is @napi-rs/canvas, PINNED EXACTLY at 1.0.6, and the pin is load-bearing:
// the title auto-sizer picks a rung by asking measureText whether a line fits, so MEASUREMENT
// AND DRAWING MUST COME FROM THE SAME ENGINE BUILD. There are exactly two places CMS-publish
// code runs, and neither can host that engine:
//
//   • THE BROWSER. app/admin/page.js is a React client. A browser canvas measures with
//     Blink's Skia, not ours, so a cover rendered there would be a DIFFERENT IMAGE from the
//     one tests/covers/determinism.test.mjs proves and from the 158 already in Storage.
//     Worse, it would be silently different — and idempotence in this subsystem is decided by
//     comparing render hashes, so every cover would appear permanently stale to every other
//     tool. Rendering in the browser does not solve the problem; it poisons the invariant.
//
//   • CLOUDFLARE PAGES FUNCTIONS. Every live endpoint runs on workerd (next.config.mjs sets
//     output: 'export', so Route Handlers are not built). workerd runs no native N-API
//     addons at all. There is no Node server anywhere in this architecture.
//
// So generation has to happen in a Node worker, out of band, and the only question left is
// what the publish path does in the meantime. That is answered below, and in app/admin/page.js.
//
// ════════════════════════════════════════════════════════════════════════════════════════
// THE TWO PROMISES, AND HOW EACH IS KEPT
// ════════════════════════════════════════════════════════════════════════════════════════
// The ruling is that a story must never be published with NO cover and never with a STALE
// one. Out-of-band generation threatens both, and they are kept by different mechanisms
// because they are different risks.
//
// NEVER WITH NO COVER — `coverHold`.
//   A story saved from the CMS that has no typographic cover yet is written with
//   `published: false` and `coverHold: true`. It is a draft, and the CMS says so. This run
//   generates its cover and publishes it IN THE SAME ATOMIC PATCH — so there is no instant at
//   which the story is visible and coverless. If generation fails, the story simply stays a
//   draft and this process exits non-zero. NOTHING SHIPS WRONG; something is merely late,
//   loudly.
//
//   `coverHold` is what distinguishes "waiting for a cover" from "deliberately hidden". A
//   story an editor hid with the Hide button has published:false and NO hold, and this
//   reconciler will regenerate its cover but will never un-hide it.
//
// NEVER WITH A STALE ONE — `descriptorPending`, and content-addressed paths.
//   An EDIT to an already-published story is the hard case, and the honest answer is an
//   asymmetry rather than a rule:
//
//     • Un-publishing a live story to wait for a new cover would pull it off the site over a
//       cosmetic change. That is worse than the thing it prevents, so edits do not hold. The
//       story stays live, wearing its own last-good typographic cover, until this run gives
//       it the new one.
//
//     • EXCEPT the descriptor, which is the one field that can be stale ON THE COVER ITSELF.
//       A record claiming "duty. sacrifice. ruin." over a cover that shows no such words is a
//       story lying about itself. So the CMS never writes `descriptor` directly: an edit goes
//       to `descriptorPending`, and this run moves it into `descriptor` in THE SAME PATCH as
//       the cover that displays it. Until then the record still says what the cover says.
//
// ════════════════════════════════════════════════════════════════════════════════════════
// STALENESS IS DECIDED BY THE PATH, NOT BY A STATE FILE
// ════════════════════════════════════════════════════════════════════════════════════════
// migrate.mjs carries a resumable manifest because a one-off sweep of 158 stories has to
// survive a kill -9 halfway through. A reconciler that runs forever must not: a state file is
// a second source of truth that drifts, and it is not shared with the runner this executes on.
//
// Instead, staleness is read off the live record. Generation-2 objects live at
// covers-typographic/{slug}/{sha12}/… — the directory IS the render's own hash — so:
//
//     render the record  →  sha12  →  the three object paths that hash implies
//     the cover is CURRENT exactly when `cover`, `coverSizes.w360` and `coverSizes.w720`
//     already name those three paths, and nothing is pending.
//
// No bookkeeping, nothing to corrupt, and self-healing: a record half-flipped by any means at
// all reads as stale and is repaired on the next run. Identical bytes mean no upload and no
// flip, so a quiet library costs three RTDB reads and a minute of rendering.
//
// ════════════════════════════════════════════════════════════════════════════════════════
// THE SHARED-LINK PICTURE (SHARE-1)
// ════════════════════════════════════════════════════════════════════════════════════════
// Beside each cover the job keeps a 1200 × 630 picture for the story's link: share-cards/{slug}/{key}.jpg,
// its address at cms_stories/{slug}/shareCard (never on the index). The key is a hash of what it is drawn
// from, so a quiet run draws none. It changes in the cover's own patch when both change; the rest go in one
// patch at the end. Only a LIVE story gets one, or a story this patch makes live: a scheduled story's is
// drawn by the first run after it goes out. A picture that can't be drawn or stored never holds a story or
// a cover back: the run says so and ends red. Its design has its own lock (share-lock.mjs).
import { fireDeployHook } from '../deploy-hook.mjs';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderCover } from './render.mjs';
import { toRecord, parseArgs } from './generate.mjs';
import { checkLock, lockFailureMessage } from './design-lock.mjs';
import { CARD_VERSION, quoteOf, renderShareCard, shareRecord } from './share-card.mjs';
import { checkShareLock } from './share-lock.mjs';
import { liveryFor } from './liveries.mjs';
import {
  RETIRED_NODE, storiesInScope,
  BUCKET, DB_URL, SOURCE_NODE, WIDTHS,
  assertStoryScope, coverDir, coverFlipPaths, deriveFrom, rtdbPatch, accessToken, readBody,
  sha12, uploadCoverSet, urlPointsAt, logName, shareCardKey, shareCardPath, uploadShareCard,
} from './store.mjs';
import { openGuard, pushId } from '../safety/guard.mjs';
import { isId } from '../../app/lib/ids.js';
import { isReadableStory } from '../../app/lib/storyAccess.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const DELAY_MS = 120;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Every record this reconciler is allowed to touch.
 *
 * A PUBLISHED story, or one HELD for its cover. The second half is the whole point of the
 * hold: `isIndexed` is false for a held story, so reading only published records would leave
 * the held ones waiting forever for a cover nobody was going to generate.
 */
async function fetchStories() {
  const res = await fetch(`${DB_URL}/${SOURCE_NODE}.json`);
  if (!res.ok) throw new Error(`${SOURCE_NODE} read failed: HTTP ${res.status}`);
  const all = await res.json();
  // W35 — the retired list. FAIL CLOSED: a run that cannot read it does not run, because a
  // run without it is exactly the 30 Sep 2026 run that republished beta-princess-part-two.
  const rr = await fetch(`${DB_URL}/${RETIRED_NODE}.json`);
  if (!rr.ok) throw new Error(`${RETIRED_NODE} read failed: HTTP ${rr.status}`);
  const { stories, skippedRetired } = storiesInScope(all, await rr.json());
  // A count only. A retired story is never released again, so its slug is never printed:
  // Actions logs are public (W12, UNRELEASED-1).
  if (skippedRetired.length) console.log(`skipped (retired): ${skippedRetired.length}`);
  return stories;
}

/**
 * What this record's cover SHOULD be, and whether it already is.
 *
 * The descriptor question is settled here, before the render, because a pending descriptor is
 * an input to the image and not an afterthought to it: render with the words that are about
 * to be true, then write the words and the picture together.
 */
function assess({ slug, story, held }) {
  const record = toRecord(slug, story);
  const pending = typeof story.descriptorPending === 'string' ? story.descriptorPending : null;
  if (pending !== null) record.descriptor = pending || null;

  const { png, plan } = renderCover(record);
  const dir = coverDir(slug, png);
  const current =
    urlPointsAt(story.cover, `${dir}/cover.png`) &&
    WIDTHS.every((w) => urlPointsAt(story.coverSizes?.[`w${w}`], `${dir}/w${w}.webp`));

  // A held story is never "current", however good its cover is: the flip is also what
  // publishes it, and skipping the flip would leave it a draft forever.
  const reasons = [];
  if (!current) {
    reasons.push(
      !story.cover ? 'no cover'
        : /covers-typographic/.test(story.cover) ? 'typographic cover is stale'
          : 'cover is uploaded artwork, not the generated cover',
    );
  }
  if (pending !== null) reasons.push('descriptor pending');
  if (held) reasons.push('held for its cover');

  return { slug, story, record, png, plan, dir, pending, held, stale: reasons.length > 0, reasons };
}

/**
 * THE FOLLOWER NOTIFICATION FOR A STORY THAT WAS HELD.
 *
 * app/admin/page.js notifies an author's followers on publish. A held story is not published
 * when it is saved, so that notification would point every follower at a story that does not
 * exist yet — and the admin now skips it, deliberately. It travels with the publication
 * instead, which happens here.
 *
 * BEST-EFFORT, AND DELIBERATELY AFTER THE FLIP. The cover and the publication are the atomic
 * part; an announcement is not. A story that is live with an unsent notification is a story
 * with a quiet launch. A notification sent before a failed flip would be a lie. So this runs
 * last, and a failure warns rather than failing the run — the cover is already correct.
 */
async function notifyFollowers(guard, token, slug, story) {
  const uid = story.authorUid;
  if (!uid) return 0;
  // LIVE-PATHS-1: authorUid is a FIELD, spliced unencoded into a REST URL; `../users` would have
  // read every user's key as a "follower". Only a real uid builds the URL.
  if (!isId('uid', uid)) throw new Error('followers read refused: the story\'s authorUid is not a uid');
  const res = await fetch(`${DB_URL}/followers/${uid}.json?shallow=true&access_token=${token}`);
  if (!res.ok) throw new Error(`followers read failed: HTTP ${res.status}`);
  const followers = Object.keys((await res.json()) ?? {});
  // SAFETY-1: one guarded create per follower, all in one update (a push id each, made locally;
  // the same shape the old per-follower POST produced). W12: counts only, never a follower's uid.
  const updates = {};
  for (const fid of followers) {
    updates[`library_notifications/${fid}/${pushId()}`] = {
      type: 'new_story', fromUid: uid, fromName: story.author || '',
      storySlug: slug, storyTitle: story.title || '',
      read: false, createdAt: Date.now(),
    };
  }
  await guard.update(updates, { label: 'follower notifications' });
  return followers.length;
}

/**
 * The extra fields that must not be allowed to travel separately from the cover.
 *
 * THE HOLD IS ABOUT THE COVER, NOT THE CLOCK. A story scheduled for next Tuesday is held the
 * same way a story published now is — it has no cover, and it must not acquire one late. But
 * releasing its hold must NOT publish it: that is the scheduled-publish Worker's job, and
 * doing it here would put a story on the site five days early.
 *
 * So a future publishAt clears the hold and leaves `published` exactly alone. By the time the
 * Worker flips it, the cover is already there.
 */
function extraFields({ pending, held, story }) {
  const extra = {};
  if (pending !== null) {
    extra.descriptor = pending;
    extra.descriptorPending = null;
  }
  if (held) {
    extra.coverHold = null;
    const scheduledAhead = story.publishAt && new Date(story.publishAt).getTime() > Date.now();
    if (!scheduledAhead) extra.published = true;
  }
  return extra;
}

/** The picture this story's link should have, and whether it has it. No drawing. */
export function assessShare({ slug, story, png }) {
  const r = shareRecord(story);
  const key = shareCardKey({ version: CARD_VERSION, title: r.title, author: r.author, quote: quoteOf(r), livery: liveryFor(r.category).key, coverHash: sha12(png) });
  const path = shareCardPath(slug, key);
  return { path, current: urlPointsAt(story.shareCard, path) };
}

/**
 * The run itself, over `stories`. `io` is everything it touches outside (Storage, the database, the hook), so
 * tests/covers/share-job.test.mjs runs this very code against made-up records.
 *   io: { putCover(dir, png, sizes) → urls, putShare(path, jpeg) → url, patch(updates, label), body(slug),
 *         notify(slug, story) → n, rebuild(what) → verdict, draw?(story, png) → { jpeg } }
 * → { current, flipped, failed, wentLive, stale, pictures, pictureStale, pictureFailed }
 */
export async function reconcile(stories, io, { apply = false, drawPictures = true, say = console.log, delay = DELAY_MS } = {}) {
  const draw = io?.draw || renderShareCard;
  const n = { current: 0, flipped: 0, failed: 0, wentLive: 0, stale: 0, pictures: 0, pictureStale: 0, pictureFailed: 0 };
  const alone = {}; let owed = 0;       // pictures that change without their cover, written together at the end
  let changedLive = 0;

  /** The picture's address if it needs a new one, or null. It never throws: a story never waits for it. */
  const picture = async (slug, story, png) => {
    if (!drawPictures || !isReadableStory(story)) return null;
    try {
      const share = assessShare({ slug, story, png });
      if (share.current) return null;
      n.pictureStale++;
      if (!apply) return null;
      const { jpeg } = await draw(shareRecord(story), png);
      return await io.putShare(share.path, jpeg);
    } catch (e) {
      n.pictureFailed++;
      say(`✗ ${logName(slug, story)} — its shared-link picture failed: ${e.message}`);
      return null;
    }
  };

  for (const entry of stories) {
    let a;
    try {
      a = assess(entry);
    } catch (e) {
      n.failed++;
      say(`✗ ${logName(entry.slug, entry.story)} — render failed: ${e.message}`);
      continue;
    }
    if (!a.stale) {
      n.current++;
      const url = await picture(a.slug, a.story, a.png);
      if (url) { alone[`${SOURCE_NODE}/${a.slug}/shareCard`] = url; owed++; }
      continue;
    }
    n.stale++;
    if (!apply) {
      say(`· ${logName(a.slug, a.story).padEnd(46)} ${a.reasons.join(', ')}`);
      await picture(a.slug, { ...a.story, ...extraFields(a) }, a.png);
      continue;
    }
    try {
      const { sizes, hash } = await deriveFrom(a.png);
      const urls = await io.putCover(a.dir, a.png, sizes);
      // ── THE FLIP: ONE ATOMIC PATCH, TWO NODES ──────────────────────────────────────────
      // Six fields — cover, coverSizes.w360, coverSizes.w720, coverHash, and the whole
      // re-projected cms_stories_index record — plus whatever must not travel without them.
      const extras = extraFields(a);
      // PROOFS-R1: a release that publishes carries the story's text from story_bodies in the
      // same patch (coverFlipPaths). A failed read fails this story, which stays held.
      const bodyRec = extras.published === true ? await io.body(a.slug) : undefined;
      const after = { ...a.story, ...extras };
      const shareCard = await picture(a.slug, after, a.png);
      const paths = coverFlipPaths(a.slug, a.story, { ...urls, coverHash: hash }, extras, bodyRec);
      if (shareCard) paths[`${SOURCE_NODE}/${a.slug}/shareCard`] = shareCard;
      await io.patch(paths);
      n.flipped++;
      if (shareCard) { n.pictures++; changedLive++; }
      say(
        `✓ ${logName(a.slug, after).padEnd(46)} ${a.plan.livery.key.padEnd(10)} ${a.plan.title.size}px×${a.plan.title.lines.length}` +
        `  ${sha12(a.png)}${a.pending !== null ? '  +descriptor' : ''}` +
        `${extras.published === true ? '  PUBLISHED' : a.held ? '  cover only (scheduled)' : ''}`,
      );
      // Only when this patch actually PUBLISHED the story. A scheduled story just got its
      // cover; announcing it now would point followers at something not yet on the site,
      // which is the same mistake the admin stopped making.
      if (extras.published === true) {
        n.wentLive++;
        try {
          const told = await io.notify(a.slug, after);
          if (told) say(`  ↳ notified ${told} follower(s)`);
        } catch (e) {
          say(`  ⚠ ${a.slug} is live and correct, but follower notifications failed: ${e.message}`);
        }
      }
      await sleep(delay);
    } catch (e) {
      n.failed++;
      say(`✗ ${logName(a.slug, a.story)} — ${e.message}`);
    }
  }

  if (owed) {
    try {
      await io.patch(alone, 'shared-link pictures');
      n.pictures += owed; changedLive += owed;
    } catch (e) {
      n.pictureFailed += owed;
      say(`✗ ${owed} shared-link picture address(es) not written: ${e.message}`);
    }
  }

  // ── THE REBUILD (W1). A held story that goes live HERE had no static page in the last
  // build: hasStaticPage() (app/lib/storyAccess.js) emits a route for a LIVE story only
  // (UNRELEASED-1) — never a scheduled or held one. The admin fired its rebuild
  // at SAVE time, while the story was still a draft, so without this /stories/{slug} 404s until
  // some unrelated deploy happens to run. SHARE-1: a live story's new picture needs one too, because
  // its address is in the page. One POST per run, however many; the hook is
  // the stories hook (the Pages project's CMS_DEPLOY_HOOK_URL), from an Actions secret of the
  // same name. A scheduled story's cover-only patch is not a publish and summons nothing.
  if (apply && (n.wentLive || changedLive)) {
    const parts = [n.wentLive && `${n.wentLive} stor${n.wentLive === 1 ? 'y' : 'ies'}`, changedLive && `${changedLive} shared-link picture${changedLive === 1 ? '' : 's'}`];
    say(`  rebuild           ${await io.rebuild(parts.filter(Boolean).join(' and '))}`);
  }
  return n;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const APPLY = !!args.apply;
  const CHECK = !!args.check;
  const only = args.slug ? String(args.slug) : null;

  // ── THE DESIGN GATE ────────────────────────────────────────────────────────────────────
  // Checked BEFORE anything is read or rendered for real, and only when writing. A plan or a
  // --check is allowed to run against a changed renderer — that is exactly how you find out
  // what a design change would do. Writing is not. See design-lock.mjs.
  if (APPLY) {
    const lock = checkLock();
    if (!lock.ok) { console.error(lockFailureMessage(lock)); process.exit(3); }
    console.log(`design lock OK — ${Object.keys(lock.now).length} probes unchanged\n`);
  }

  let stories = await fetchStories();
  if (only) {
    stories = stories.filter((s) => s.slug === only);
    if (!stories.length) { console.error('no published or held story with that slug (the slug is not printed: Actions logs are public)'); process.exit(2); }
  }

  // Series is out of scope BY RULING — see store.mjs and CLAUDE.md. Asserted every run.
  assertStoryScope(SOURCE_NODE, stories);
  const nameless = stories.filter((s) => !s.slug || !String(s.story.title ?? '').trim());
  if (nameless.length) {
    console.error(`REFUSED — ${nameless.length} record(s) without a slug or a title: ${nameless.map((s) => logName(s.slug, s.story)).join(', ')}`);
    process.exit(4);
  }

  console.log(
    `${APPLY ? 'APPLYING' : CHECK ? 'CHECK' : 'PLAN'} — ${stories.length} record(s) in scope ` +
    `(${stories.filter((s) => s.held).length} held for a cover)\n`,
  );

  let bucket, token, guard;
  if (APPLY) {
    const { initializeApp, cert } = await import('firebase-admin/app');
    const { getStorage } = await import('firebase-admin/storage');
    const svc = JSON.parse(readFileSync(process.env.COVERS_SERVICE_ACCOUNT || join(ROOT, 'serviceAccountKey.json'), 'utf8'));
    initializeApp({ credential: cert(svc), storageBucket: BUCKET });
    // SAFETY-1: every write below goes through the guard: backup, verify, then write.
    guard = await openGuard('covers-on-publish', { apply: APPLY });
    bucket = guard.adminBucket(getStorage().bucket());
    token = await accessToken(svc);
  }

  // SHARE-1: a picture's design that moved stops the pictures, never the covers or a release.
  const shareLock = checkShareLock();
  if (!shareLock.ok) console.log('⚠ the shared-link picture no longer matches SHARE-LOCK.json: none drawn. See scripts/covers/share-lock.mjs.\n');

  const io = APPLY ? {
    putCover: (dir, png, sizes) => uploadCoverSet(bucket, dir, png, sizes),
    putShare: (path, jpeg) => uploadShareCard(bucket, path, jpeg),
    patch: (updates, label) => rtdbPatch(guard, updates, label),
    body: (slug) => readBody(token, slug),
    notify: (slug, story) => notifyFollowers(guard, token, slug, story),
    rebuild: (what) => fireDeployHook(process.env.CMS_DEPLOY_HOOK_URL, { envName: 'CMS_DEPLOY_HOOK_URL', what }),
  } : null;
  const n = await reconcile(stories, io, { apply: APPLY, drawPictures: shareLock.ok });

  console.log('\n── SUMMARY ────────────────────────────────────────────');
  console.log(`  already current   ${n.current}`);
  console.log(`  ${APPLY ? 'flipped          ' : 'stale            '} ${APPLY ? n.flipped : n.stale}`);
  console.log(`  failed            ${n.failed}`);
  console.log(`  pictures          ${APPLY ? `${n.pictures} changed` : `${n.pictureStale} to draw`}, ${n.pictureFailed} failed`);
  if (!APPLY) console.log('\n  NOTHING WAS WRITTEN.');

  // A failure is always an exit code, in every mode: this runs unattended, and a red run is
  // the only way anyone finds out. --check additionally fails on staleness, which is what
  // makes it usable as a gate on a pull request.
  if (n.failed || n.pictureFailed || !shareLock.ok) process.exit(1);
  if (CHECK && (n.stale || n.pictureStale)) {
    console.log(`\n  ${n.stale} record(s) and ${n.pictureStale} picture(s) are stale. Run with --apply.`);
    process.exit(1);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => { console.error(e); process.exit(1); });
}
