// SHARE-1 — /newsletter/leave: where an issue's Unsubscribe link opens. The reader's code is the fragment, so it
// never reaches a request line or a Referer, and this one static page serves everyone. Never indexed.
import LeaveNewsletter from './LeaveNewsletter';
import { LEAVE_COPY } from '../../lib/newsletter';

export const metadata = {
  title: { absolute: `${LEAVE_COPY.label} · Calvary Scribblings` },
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export default function LeavePage() {
  return <LeaveNewsletter />;
}
