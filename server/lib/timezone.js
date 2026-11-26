/**
 * The platform's timezone: the server's own (TZ / OS setting) unless an admin picks another
 * IANA zone in Settings. Used for schedules, «today» in Jalali periods, analytics day
 * boundaries and how the panel prints dates and times.
 */
export const serverTimezone = () => process.env.TZ || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

let zone = serverTimezone();
const listeners = new Set();

export const currentTimezone = () => zone;
export function setTimezone(tz) {
  const next = tz || serverTimezone();
  if (next === zone) return;
  zone = next;
  for (const fn of listeners) fn(zone);
}
export const onTimezoneChange = (fn) => listeners.add(fn);

export function isValidTimezone(tz) {
  try { new Intl.DateTimeFormat('en', { timeZone: tz }); return true; } catch { return false; }
}

const fmtCache = new Map();
function parts(date, tz) {
  if (!fmtCache.has(tz)) fmtCache.set(tz, new Intl.DateTimeFormat('en-CA', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }));
  const o = Object.fromEntries(fmtCache.get(tz).formatToParts(date).map((p) => [p.type, p.value]));
  return o;
}

/** 'YYYY-MM-DD' of `now` in the zone. */
export function todayIso(now = new Date(), tz = zone) {
  const p = parts(now, tz);
  return `${p.year}-${p.month}-${p.day}`;
}

/** Minutes east of UTC at `date` (e.g. 210 for Tehran). */
export function offsetMinutes(date = new Date(), tz = zone) {
  const p = parts(date, tz);
  const asUtc = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour), Number(p.minute), Number(p.second));
  return Math.round((asUtc - Math.floor(date.getTime() / 1000) * 1000) / 60000);
}

/** The instant of local wall-clock `dayIso hh:mm` in the zone (DST-safe). */
export function zonedTime(dayIso, hour, minute, tz = zone) {
  const [y, m, d] = dayIso.split('-').map(Number);
  const guess = Date.UTC(y, m - 1, d, hour, minute);
  let t = guess - offsetMinutes(new Date(guess), tz) * 60000;
  t = guess - offsetMinutes(new Date(t), tz) * 60000;
  return new Date(t);
}

/** SQLite modifier that moves a UTC datetime into the zone, e.g. '+210 minutes'. */
export const sqlOffset = (tz = zone) => { const m = offsetMinutes(new Date(), tz); return `${m >= 0 ? '+' : ''}${m} minutes`; };
