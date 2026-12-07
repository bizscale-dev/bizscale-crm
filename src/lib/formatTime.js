// Timestamps from the database (CURRENT_TIMESTAMP) are UTC, stored as "YYYY-MM-DD HH:MM:SS" with no
// zone. `new Date(thatString).toLocaleString()` reads it as the viewer's LOCAL time and shows it in
// the viewer's zone (and differs between the server render and the browser), so submit times came
// out hours off. This reads it as UTC and always shows Pakistan time, e.g. "11/6/2026, 6:24:28 PM".
export function formatPkt(value) {
  if (!value) return '';
  const s = String(value);
  const d = new Date(/[zZ]|[+-]\d{2}:?\d{2}$/.test(s) ? s : `${s.replace(' ', 'T')}Z`);
  if (Number.isNaN(d.getTime())) return s;
  return d.toLocaleString('en-US', { timeZone: 'Asia/Karachi' });
}

// Pakistan calendar day ("YYYY-MM-DD") of a stored UTC timestamp, for grouping by day.
export function pktDay(value) {
  if (!value) return '';
  const s = String(value);
  const d = new Date(/[zZ]|[+-]\d{2}:?\d{2}$/.test(s) ? s : `${s.replace(' ', 'T')}Z`);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' });
}

// "Today" / "Yesterday" / "Wed, 4 Nov 2026" for a Pakistan day key from pktDay().
export function dayLabel(day) {
  const today = pktDay(new Date().toISOString());
  const yesterday = pktDay(new Date(Date.now() - 86400000).toISOString());
  if (day === today) return 'Today';
  if (day === yesterday) return 'Yesterday';
  return new Date(`${day}T12:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'Asia/Karachi', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}

// A task's due date + time ("YYYY-MM-DD", "HH:MM") are Pakistan time (UTC+5, no daylight saving),
// wherever the server or the viewer happens to be. Invalid values give an invalid Date.
export function dueInstant(date, time) {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(date || ''));
  const t = /^(\d{1,2}):(\d{2})/.exec(String(time || ''));
  if (!d || !t) return new Date(NaN);
  return new Date(Date.UTC(+d[1], +d[2] - 1, +d[3], +t[1] - 5, +t[2]));
}

// True once that moment has passed: a submission made now would be late. Invalid values are never late.
export function isPastDue(date, time, now = Date.now()) {
  return now > dueInstant(date, time).getTime();
}

// Today's date in Pakistan ("YYYY-MM-DD"), for the `min` of a due date picker.
export function todayPkt(now = Date.now()) {
  return new Date(now + 5 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

// Nobody can be given a deadline that is already over. Returns the message to show, or null if it is fine.
export function pastDeadlineError(date, time, now = Date.now()) {
  return dueInstant(date, time).getTime() > now ? null : 'That due date and time have already passed — pick a later one';
}
