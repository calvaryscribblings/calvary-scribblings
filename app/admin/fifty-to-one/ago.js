// When a judge's last score came in, as the founders read it, in London calendar days: "Today, 14:05",
// "Yesterday", then "2 days ago" and up. Counted in days, never hours (FTO-5.1): Wednesday at 23:00 is two
// days before Friday at 02:00.
const londonDay = (ms) => Date.parse(new Date(ms).toLocaleDateString('en-CA', { timeZone: 'Europe/London' })) / 86_400_000;

export function ago(ms, now) {
  if (!ms) return '—';
  const days = londonDay(now) - londonDay(ms);
  if (days < 1) return `Today, ${new Date(ms).toLocaleTimeString('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit' })}`;
  return days === 1 ? 'Yesterday' : `${days} days ago`;
}
