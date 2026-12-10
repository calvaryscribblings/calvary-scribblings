// FTO-3.2 — POST /api/fifty-to-one/judging: the judges' half of round one (parts 1 and 2 of the
// judging-room mock, approved 10 Dec 2026). FOR JUDGES ONLY, each seeing their own pile and nothing else.
// `test: true` is the test round, for test judges.
//
//   { action: 'pile', test }                  the round, the deadline, their own pile by number and title
//   { action: 'read', entryNo, test }         the JUDGES' COPY only, and only while it is cleared: the
//                                             synopsis and the first 5,000 words (round one), never more
//   { action: 'save', entryNo, score?, note?, test }   a whole number 1–10 and the private note, as they go
//   { action: 'submit', entryNo, score, test }        then the score is locked
//   { action: 'stepAside', entryNo, test }    "I recognise this entry" (rule 8.7): before they submit; the
//                                             entry goes to the least busy judge not already on it
//
// An entry outside the judge's own pile is refused (403). Rule 8.3: when an entry's two scores are in
// and five or more apart, the least busy judge who hasn't read it gets it as a third read, at the top
// of their pile; a lock (rounds/one/thirds/{no}, create-only) makes sure only one is ever given.
// FTO-4.1: once round two is open the room is round two's (the first 15,000 words, due Thursday 18
// February). Its step-aside brings no replacement: the entry leaves the judge's pile and its mark comes
// from the other judges (rule 8.7). No third readings. Nothing can be saved or submitted once a round
// has closed.
// The room never shows a writer's name (the judges' copy has none), and nothing is logged with an
// entry's text or title: entry numbers and uids only.

import { lookupUser } from '../bookstore/_lib.js';
import { isId } from '../../../app/lib/ids.js';
import { ENTRIES_BUCKET } from '../../../app/lib/fiftyToOneEntry.js';
import {
  ROUND_PATHS, ROUND_ONE, ROUND_TWO, NOTE_MAX, isScore, pileFor, needsThird, leastBusy, holdersOf, dueOf,
} from '../../../app/lib/fiftyToOneRounds.js';
import { json, patchRoot, putIfAbsent, serviceTokenWithStorage } from './_fto.js';
import { logAccess } from './_team.js';
import { roundContext, judgesCopyReady } from './_rounds.js';
import { sendSoon } from './_judgeMail.js';

const GCS = 'https://storage.googleapis.com';
const A = (test, action) => `${test ? 'test_' : ''}${action}`;

async function readJson(token, object) {
  const res = await fetch(`${GCS}/storage/v1/b/${encodeURIComponent(ENTRIES_BUCKET)}/o/${encodeURIComponent(object)}?alt=media`, {
    headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`object_${res.status}`);
  return res.json();
}

export async function handleJudging(context, { now = Date.now() } = {}) {
  const { request, env } = context;
  const auth = request.headers.get('authorization') ?? '';
  const idToken = auth.startsWith('Bearer ') ? auth.slice(7) : null;
  if (!idToken) return json({ error: 'Sign in again.' }, 401);
  const me = await lookupUser(idToken, env.NEXT_PUBLIC_FIREBASE_API_KEY).catch(() => null);
  const uid = me?.localId;
  if (!uid || !isId('uid', uid)) return json({ error: 'Sign in again.' }, 401);
  let body;
  try { body = await request.json(); } catch { return json({ error: 'Invalid request.' }, 400); }
  const action = body?.action;
  const test = body?.test === true;
  if (!['pile', 'read', 'save', 'submit', 'stepAside'].includes(action)) return json({ error: 'Invalid action.' }, 400);

  let token, ctx;
  try {
    token = await serviceTokenWithStorage(env);
    ctx = await roundContext(env, token, test);
  } catch {
    return json({ error: 'Couldn’t read the round just now.' }, 502);
  }
  if (!ctx.judges[uid]) return json({ error: 'This page is for the judges.', code: 'not_a_judge' }, 403);
  const name = ctx.judges[uid].name;
  // FTO-4.1: the room shows round two once it is open, round one until then
  const id = ctx.roundTwo ? 'two' : 'one';
  const round = id === 'two' ? ctx.roundTwo : ctx.round;
  const activeNos = id === 'two' ? ctx.activeTwo : ctx.activeNos;
  const R = id === 'two' ? ROUND_TWO : ROUND_ONE;
  const roundInfo = round ? { id, name: R.name, state: round.state, due: R.due, dueLong: R.dueLong, thirdDue: ROUND_ONE.thirdDue, cut: R.cut } : null;

  try {
    if (action === 'pile') {
      if (!round) return json({ judge: { name }, round: null, test });
      const pile = pileFor(round, uid, activeNos, id);
      const title = (no) => ctx.entries[no]?.title ?? null;
      const dress = (list) => list.map((i) => ({ ...i, title: title(i.no) }));
      return json({ judge: { name }, round: roundInfo, test, pile: { ...pile, thirds: dress(pile.thirds), toScore: dress(pile.toScore), scored: dress(pile.scored) } });
    }

    const no = body.entryNo;
    if (!(test ? isId('testEntryNo', no) : isId('entryNo', no))) return json({ error: 'Invalid entry number.' }, 400);
    if (!round) return json({ error: 'Round one isn’t open.', code: 'not_open' }, 409);
    const mine = round.piles?.[uid]?.[no];
    const live = mine && !mine.steppedAside && !mine.handedTo && activeNos.has(no);
    if (!live) return json({ error: 'That entry isn’t in your pile.', code: 'not_yours' }, 403);
    const scorePath = ROUND_PATHS.scoreIn(id, no, uid, test);
    const mineScore = round.scores?.[no]?.[uid] || {};
    const locked = !!mineScore.submittedAt;

    if (action === 'read') {
      const copy = ctx.copies[no], check = ctx.checks[no];
      if (!judgesCopyReady(copy, check)) return json({ error: 'This entry’s copy isn’t ready for the judges.', code: 'not_cleared' }, 409);
      const j = await readJson(token, copy.judges.object);
      const upTo = Number(j.cuts?.[R.cut]) || 0;
      if (!mineScore.openedAt) await patchRoot(env, token, { [`${scorePath}/openedAt`]: now });
      await logAccess(env, token, { by: uid, action: A(test, 'judge:read'), target: no, at: now });
      return json({
        entryNo: no, title: ctx.entries[no]?.title ?? null, judge: { name }, round: roundInfo, kind: mine.kind, due: dueOf(mine, id).label,
        words: Number(j.words) || null, synopsis: j.synopsis || '', paragraphs: (j.paragraphs || []).slice(0, upTo),
        endsAt: upTo < (j.paragraphs || []).length ? R.cut : null,
        score: isScore(mineScore.score) ? mineScore.score : null, note: mineScore.note || '', savedAt: mineScore.savedAt || null,
        submittedAt: mineScore.submittedAt || null,
      });
    }

    // FTO-4.1: a closed round takes nothing more (round two can close with scores still out)
    if (round.state === 'closed' && action !== 'read') return json({ error: 'This round is closed.', code: 'closed' }, 409);

    if (action === 'save') {
      if (locked) return json({ error: 'Your score is submitted and locked.', code: 'locked' }, 409);
      const updates = {};
      if (body.score !== undefined) {
        if (body.score !== null && !isScore(body.score)) return json({ error: 'A score is a whole number from 1 to 10.', code: 'score' }, 400);
        updates[`${scorePath}/score`] = body.score;
      }
      if (body.note !== undefined) {
        if (typeof body.note !== 'string' || body.note.length > NOTE_MAX || /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(body.note)) return json({ error: 'The note is too long.', code: 'note' }, 400);
        updates[`${scorePath}/note`] = body.note || null;
      }
      updates[`${scorePath}/savedAt`] = now;
      await patchRoot(env, token, updates);
      return json({ entryNo: no, savedAt: now });
    }

    if (action === 'submit') {
      if (locked) return json({ error: 'Your score is submitted and locked.', code: 'locked' }, 409);
      if (!isScore(body.score)) return json({ error: 'Choose a score from 1 to 10.', code: 'score' }, 400);
      await patchRoot(env, token, { [`${scorePath}/score`]: body.score, [`${scorePath}/submittedAt`]: now, [`${scorePath}/savedAt`]: now });
      await logAccess(env, token, { by: uid, action: A(test, 'judge:submit'), target: no, at: now });
      // rule 8.3: a gap of five or more between the two first scores → a third read, given once
      round.scores = { ...(round.scores || {}), [no]: { ...(round.scores?.[no] || {}), [uid]: { ...mineScore, score: body.score, submittedAt: now } } };
      let third = null;
      if (id === 'one' && needsThird(round, no, activeNos)) {
        const to = leastBusy(round, ctx.panel.order, activeNos, holdersOf(round, no));
        if (to && await putIfAbsent(env, token, ROUND_PATHS.third(no, test), { uid: to, at: now })) {
          await patchRoot(env, token, { [ROUND_PATHS.assignment(to, no, test)]: { kind: 'third', at: now } });
          await logAccess(env, token, { by: 'system', action: A(test, 'round:third'), target: no, at: now });
          sendSoon(context, token, { test, now });   // FTO-3.5: the third reader's email
          third = true;
        } else if (!to) {
          await patchRoot(env, token, { [`${ROUND_PATHS.round(test)}/unassigned/${no}`]: true });
        }
      }
      return json({ entryNo: no, submittedAt: now, score: body.score, ...(third ? { thirdGiven: true } : {}) });
    }

    // stepAside (rule 8.7)
    if (locked) return json({ error: 'Your score is submitted, so you can’t step aside on it now.', code: 'locked' }, 409);
    if (id === 'two') {
      // FTO-4.1: no replacement in round two; the mark comes from the other judges alone
      await patchRoot(env, token, { [`${ROUND_PATHS.assignmentIn('two', uid, no, test)}/steppedAside`]: now });
      await logAccess(env, token, { by: uid, action: A(test, 'judge:step_aside'), target: no, at: now });
      return json({ entryNo: no, steppedAside: true });
    }
    const to = leastBusy(round, ctx.panel.order, activeNos, new Set([...holdersOf(round, no), uid]));
    const updates = { [`${ROUND_PATHS.assignment(uid, no, test)}/steppedAside`]: now };
    if (to) updates[ROUND_PATHS.assignment(to, no, test)] = { kind: mine.kind === 'first' ? 'stepped' : mine.kind, at: now };
    else updates[`${ROUND_PATHS.round(test)}/unassigned/${no}`] = true;
    // a third read handed on stays the third read
    if (mine.kind === 'third' && to) updates[ROUND_PATHS.third(no, test)] = { uid: to, at: now };
    if (mine.kind === 'tie' && to) updates[`${ROUND_PATHS.round(test)}/ties/${no}`] = { uid: to, at: now };
    await patchRoot(env, token, updates);
    await logAccess(env, token, { by: uid, action: A(test, 'judge:step_aside'), target: no, at: now });
    if (to) sendSoon(context, token, { test, now });   // FTO-3.5: the email to the judge it went to
    return json({ entryNo: no, steppedAside: true });
  } catch (e) {
    console.error('[fifty-to-one/judging] failed:', String(e?.message || e).slice(0, 40));
    return json({ error: 'Couldn’t do that just now.' }, 502);
  }
}

export const onRequestPost = (context) => handleJudging(context);
