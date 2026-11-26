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
