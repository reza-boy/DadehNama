import * as jalaali from 'jalaali-js';

const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const pad = (n) => String(n).padStart(2, '0');

export function normalizeDigits(s) {
  return String(s).replace(/[۰-۹]/g, (d) => PERSIAN_DIGITS.indexOf(d)).replace(/[٠-٩]/g, (d) => ARABIC_DIGITS.indexOf(d));
}

/** Gregorian date (Date / ISO string) -> 'YYYY/MM/DD' Jalali. */
export function toJalali(value) {
  if (value == null || value === '') return null;
  const d = value instanceof Date ? value : new Date(normalizeDigits(value).replace(' ', 'T'));
  if (Number.isNaN(d.getTime())) return null;
  const j = jalaali.toJalaali(d.getFullYear(), d.getMonth() + 1, d.getDate());
  return `${j.jy}/${pad(j.jm)}/${pad(j.jd)}`;
}

/** Jalali 'YYYY/MM/DD' or 'YYYY-MM-DD' -> ISO 'YYYY-MM-DD' Gregorian. */
export function toGregorian(value) {
  if (value == null || value === '') return null;
  const m = normalizeDigits(value).match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})/);
  if (!m) return null;
  const [jy, jm, jd] = m.slice(1).map(Number);
  if (!jalaali.isValidJalaaliDate(jy, jm, jd)) return null;
  const g = jalaali.toGregorian(jy, jm, jd);
  return `${g.gy}-${pad(g.gm)}-${pad(g.gd)}`;
}

// ---------------------------------------------------------------------------------------------
// Jalali periods (dataset parameters) and Jalali schedules (pipelines).
// Iran has used a fixed UTC+03:30 since daylight saving was abolished (2022).
// ---------------------------------------------------------------------------------------------
const TEHRAN_OFFSET = '+03:30';
const tehranFmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit', day: '2-digit' });
const iso = (gy, gm, gd) => `${gy}-${pad(gm)}-${pad(gd)}`;
const jToIso = (jy, jm, jd) => { const g = jalaali.toGregorian(jy, jm, jd); return iso(g.gy, g.gm, g.gd); };
const isoToJ = (s) => { const [y, m, d] = s.split('-').map(Number); return jalaali.toJalaali(y, m, d); };
export const addDaysIso = (s, n) => { const d = new Date(`${s}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const jalaliMonthLength = (jy, jm) => jalaali.jalaaliMonthLength(jy, jm);

/** Today's Gregorian date in Tehran as 'YYYY-MM-DD'. */
export const tehranTodayIso = (now = new Date()) => tehranFmt.format(now);
export const tehranTodayJalali = (now = new Date()) => isoToJ(tehranTodayIso(now));

export const PERIOD_TYPES = ['jalali_year', 'jalali_quarter', 'jalali_month'];
const PERIOD_LABEL = { jalali_year: 'سال شمسی (مثلاً 1404)', jalali_quarter: 'فصل شمسی (مثلاً 1404-3)', jalali_month: 'ماه شمسی (مثلاً 1404-07)' };

/**
 * Canonical period value: 'current' / 'previous' are resolved against today in Tehran.
 *   jalali_year '1404'   jalali_quarter '1404-3'   jalali_month '1404-07'
 * Returns null when the value is not a valid period of that type.
 */
export function normalizePeriod(type, raw, now = new Date()) {
  const v = normalizeDigits(String(raw ?? '')).trim().toLowerCase();
  const t = tehranTodayJalali(now);
  const q = Math.ceil(t.jm / 3);
  if (v === 'current' || v === 'previous') {
    const prev = v === 'previous';
    if (type === 'jalali_year') return String(prev ? t.jy - 1 : t.jy);
    if (type === 'jalali_quarter') return prev ? (q === 1 ? `${t.jy - 1}-4` : `${t.jy}-${q - 1}`) : `${t.jy}-${q}`;
    if (type === 'jalali_month') return prev ? (t.jm === 1 ? `${t.jy - 1}-12` : `${t.jy}-${pad(t.jm - 1)}`) : `${t.jy}-${pad(t.jm)}`;
  }
  const yOk = (y) => y >= 1300 && y <= 1500;
  if (type === 'jalali_year') { const m = v.match(/^(\d{4})$/); return m && yOk(+m[1]) ? m[1] : null; }
  if (type === 'jalali_quarter') { const m = v.match(/^(\d{4})[-/]q?([1-4])$/); return m && yOk(+m[1]) ? `${m[1]}-${m[2]}` : null; }
  if (type === 'jalali_month') {
    const m = v.match(/^(\d{4})[-/](\d{1,2})$/);
    return m && yOk(+m[1]) && +m[2] >= 1 && +m[2] <= 12 ? `${m[1]}-${pad(+m[2])}` : null;
  }
  return null;
}

/** Gregorian bounds of a canonical Jalali period: from (first day), to (last day, inclusive), end (day after). */
export function periodRange(type, value) {
  let jy; let m1; let m2;
  if (type === 'jalali_year') { jy = +value; m1 = 1; m2 = 12; }
  else if (type === 'jalali_quarter') { const [y, qq] = value.split('-').map(Number); jy = y; m1 = (qq - 1) * 3 + 1; m2 = m1 + 2; }
  else if (type === 'jalali_month') { const [y, mm] = value.split('-').map(Number); jy = y; m1 = mm; m2 = mm; }
  else return null;
  const from = jToIso(jy, m1, 1);
  const to = jToIso(jy, m2, jalaliMonthLength(jy, m2));
  return { from, to, end: addDaysIso(to, 1) };
}
export const periodLabel = (type) => PERIOD_LABEL[type];

// ------------------------------------------------------------------ schedules: jalali:<rule>@HH:MM (Tehran time)
const SCHEDULE_RE = /^jalali:(month_start|month_end|quarter_start|year_start|year_end|day=(\d{1,2}))@([01]\d|2[0-3]):([0-5]\d)$/;

export const isJalaliSchedule = (s) => typeof s === 'string' && s.startsWith('jalali:');

export function parseJalaliSchedule(s) {
  const m = String(s || '').match(SCHEDULE_RE);
  if (!m) return null;
  const day = m[2] ? Number(m[2]) : null;
  if (day !== null && (day < 1 || day > 31)) return null;
  return { rule: day !== null ? 'day' : m[1], day, hour: Number(m[3]), minute: Number(m[4]) };
}

/** Does a Jalali date ({jy,jm,jd}) match the rule? 'day=31' in a 30-day month runs on its last day. */
export function matchesJalaliRule(p, { jy, jm, jd }) {
  const len = jalaliMonthLength(jy, jm);
  switch (p.rule) {
    case 'month_start': return jd === 1;
    case 'month_end': return jd === len;
    case 'day': return jd === Math.min(p.day, len);
    case 'quarter_start': return jd === 1 && [1, 4, 7, 10].includes(jm);
    case 'year_start': return jm === 1 && jd === 1;
    case 'year_end': return jm === 12 && jd === len;
    default: return false;
  }
}

/** Next run time (Date) of a Jalali schedule strictly after `from`. */
export function nextJalaliRun(schedule, from = new Date()) {
  const p = parseJalaliSchedule(schedule);
  if (!p) return null;
  let day = tehranTodayIso(from);
  for (let i = 0; i < 400; i++, day = addDaysIso(day, 1)) {
    if (!matchesJalaliRule(p, isoToJ(day))) continue;
    const at = new Date(`${day}T${pad(p.hour)}:${pad(p.minute)}:00${TEHRAN_OFFSET}`);
    if (at > from) return at;
  }
  return null;
}
