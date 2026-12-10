// FTO-3.2 — /fifty-to-one/judging: the judging room (parts 1 and 2 of the judging-room mock, approved
// 10 Dec 2026), for the judges only. Never indexed. Everything in it comes from
// /api/fifty-to-one/judging, which decides on the server who may see what: a judge sees their own pile,
// and reads only the judges' copy of an entry in it, while it is cleared.

import Navbar from '../../components/Navbar';
import JudgingRoom from './JudgingRoom';

export const metadata = {
  title: 'Fifty to One — Judging room',
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
};

export default function JudgingPage() {
  return (
    <>
      <Navbar />
      <div aria-hidden="true" style={{ height: 68, background: '#0a0a0a' }} />
      <JudgingRoom />
    </>
  );
}
