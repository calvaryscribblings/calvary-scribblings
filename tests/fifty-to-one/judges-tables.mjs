// The Judging panel's answers in every state, with invented judges and titles (form.spec.mjs, ask.spec.mjs).
export const J5 = [['judgeaaaaaaaaaa1', 'Adaeze Fixture-Montgomery', true], ['judgeaaaaaaaaaa2', 'Tomas Placeholder'], ['judgeaaaaaaaaaa3', 'Marguerite Invented'], ['judgeaaaaaaaaaa4', 'Kofi Sample'], ['judgeaaaaaaaaaa5', 'Ines Madeup']];
export function tables(which, now) {
  const uids = J5.map(([u]) => u);
  const no = (i) => `F2O-${String(i).padStart(3, '0')}`;
  const TITLES = ['The Salt Road', 'A House of Seven Unfinished Letters to the Sea', 'Harbour', 'What the Rain Kept', 'The Cartographer’s Daughter'];
  const progress = uids.map((uid, i) => ({ uid, scored: [20, 7, 0, 12, 20][i], of: 20, thirdsWaiting: i === 1 ? 2 : 0, thirdsDone: i === 0 ? 1 : 0, lastIn: i === 2 ? null : now - [1, 30, 0, 100, 200][i] * 3_600_000 }));
  const reminders = uids.map((uid, i) => ({ uid, left: i > 0, wouldReach: i === 2, nextFrom: now + 3_600_000, lastAt: i === 1 || i === 3 ? now - 7_200_000 : null }));
  const result = (id) => {
    const cut = id === 'one' ? 25 : 10, n = id === 'one' ? 30 : 25;
    const rows = Array.from({ length: n }, (_, k) => {
      const i = k + 1, tie = i >= cut - 1 && i <= cut + 1;
      const js = id === 'one' ? [uids[i % 5], uids[(i + 2) % 5], ...(i % 6 === 0 ? [uids[(i + 1) % 5]] : [])] : uids;
      const scores = Object.fromEntries(js.map((u, x) => [u, x === 0 ? 10 : 6]));
      return { no: no(i), title: TITLES[k % 5], place: tie ? cut - 1 : i, scores, kinds: js.length === 3 ? { [js[2]]: 'third' } : {}, sum: Object.values(scores).reduce((a, b) => a + b, 0), count: js.length, result: tie ? 'panel' : i < cut ? (id === 'one' ? 'longlist' : 'shortlist') : 'out' };
    });
    const list = id === 'one' ? 'longlist' : 'shortlist', panel = [no(cut - 1), no(cut), no(cut + 1)];
    return { rows, size: cut, list, [list]: rows.filter((x) => x.result === list).map((x) => x.no), panel, pending: panel, panelChoice: null, final: false, names: Object.fromEntries(J5) };
  };
  const base = { me: uids[0], now, openBlockers: [], openTwoBlockers: [], round: null, roundTwo: null };
  const judges = (welcome) => J5.map(([uid, name, you]) => ({ uid, name, you: !!you, welcome, canSendWelcome: welcome.state === 'none' }));
  const open = { state: 'open', progress, reminders, canHandOver: true, canClose: false, unassigned: [], tieReading: [] };
  const sent = { state: 'sent', at: now - 86_400_000 };
  if (which === 'panel') return { ...base, judges: judges({ state: 'none', at: null }) };
  if (which === 'one-open') return { ...base, judges: judges(sent), round: open };
  if (which === 'one-closed') return { ...base, judges: judges(sent), round: { state: 'closed', result: result('one') } };
  if (which === 'two-open') return { ...base, judges: judges(sent), round: { state: 'closed', result: { ...result('one'), final: true } }, roundTwo: { ...open, allIn: false } };
  return { ...base, judges: judges(sent), round: { state: 'closed', result: { ...result('one'), final: true } }, roundTwo: { state: 'closed', result: result('two') } };
}
