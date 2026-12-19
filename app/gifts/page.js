// GIFT-3 — /gifts: the reader's own page for gifts (ruling 18). Never indexed.
import GiftsPage from './GiftsPage';

export const metadata = { title: 'Your gifts', robots: { index: false, follow: false } };

export default function Page() {
  return <GiftsPage />;
}
