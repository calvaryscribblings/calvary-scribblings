// FTO-3.2 — what the judging Functions share: the round's context, read in one go. Rules and shapes:
// app/lib/fiftyToOneRounds.js. Logs carry codes only; nothing here ever logs an entry's text or title.

import { FTO_PATHS } from '../../../app/lib/fiftyToOneEntry.js';
import { COPY_PATHS } from '../../../app/lib/fiftyToOneJudging.js';
import { ROUND_PATHS } from '../../../app/lib/fiftyToOneRounds.js';
import { readPath } from './_fto.js';

/** Is an entry in the running? Standing, and not ruled ineligible. */
export const inRunning = (e) => !!e && typeof e === 'object' && e.state === 'standing' && e.eligibility?.status !== 'ineligible';

/** The panel in its own order (as granted), and its names. */
export function panelOf(judges) {
  const list = Object.entries(judges || {}).filter(([, j]) => j && typeof j === 'object' && j.name)
    .sort((a, b) => (Number(a[1].grantedAt) || 0) - (Number(b[1].grantedAt) || 0) || a[0].localeCompare(b[0]));
  return { order: list.map(([uid]) => uid), names: Object.fromEntries(list.map(([uid, j]) => [uid, j.name])) };
}

/**
 * Everything a judging decision needs: { round, judges, panel, entries, activeNos, copies, checks }.
 * `activeNos`: the entries still in the running (an entry ruled ineligible or withdrawn after the round
 * opens leaves every pile, and its scores don't count).
 */
export async function roundContext(env, token, test) {
  const read = async (p) => (await readPath(env, token, p)).value;
  const [round, judges, entries, copies, checks] = await Promise.all([
    read(ROUND_PATHS.round(test)), read(ROUND_PATHS.judges(test)),
    read(test ? 'fifty_to_one/test/entries' : 'fifty_to_one/entries'),
    read(COPY_PATHS.copiesRoot(test)), read(COPY_PATHS.checksRoot(test)),
  ]);
  const isNo = (no) => (test ? /^T-\d{3}$/ : /^F2O-\d{3}$/).test(no);
  const activeNos = new Set(Object.entries(entries || {}).filter(([no, e]) => isNo(no) && inRunning(e)).map(([no]) => no));
  return { round: round || null, judges: judges || {}, panel: panelOf(judges), entries: entries || {}, activeNos, copies: copies || {}, checks: checks || {} };
}

/** Is an entry's judges' copy ready: cleared, and written for the decisions it was cleared with? */
export function judgesCopyReady(copy, check) {
  return !!(copy?.state === 'made' && check?.cleared?.at && copy.judges?.object && Number(copy.judges.version) === (Number(check.version) || 0));
}

export const entryPath = (no, test) => (test ? FTO_PATHS.testEntry(no) : FTO_PATHS.entry(no));
