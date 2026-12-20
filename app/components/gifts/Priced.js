// GIFT-5d (ruling 45, 19 Dec 2026) — a gift price in lining figures. Cormorant's default old-style figures
// make "£1" read like "£ı" and "₦300" like "₦3oo", so the price, and only the price, is set lining:
// dates, counts and the note counter keep the house's old-style figures. `text` holds `price` once (or
// not at all, when it is drawn as it is).
export default function Priced({ text, price }) {
  const i = price ? text.indexOf(price) : -1;
  if (i < 0) return text;
  return <>{text.slice(0, i)}<span className="g-price" data-gift-price style={{ fontVariantNumeric: 'lining-nums' }}>{price}</span>{text.slice(i + price.length)}</>;
}
