import { fa, faNumber } from './utils';
import { JALALI_MONTHS, toJalali } from './jalali';

/** 'YYYY-MM-DD' → «۵ آذر» (chart axis labels). */
export function jalaliDayLabel(iso: string) {
  const j = toJalali(new Date(`${iso.slice(0, 10)}T12:00:00Z`));
  return `${fa(j.jd)} ${JALALI_MONTHS[j.jm - 1]}`;
}

/** Server timestamps are UTC 'YYYY-MM-DD HH:MM:SS'. */
export function parseServerDate(s?: string | null): Date | null {
  if (!s) return null;
  const d = new Date(s.includes('T') ? s : `${s.replace(' ', 'T')}Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

const dateFmt = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'Asia/Tehran' });
const dateTimeFmt = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tehran' });

export function faDate(s?: string | null) {
  const d = parseServerDate(s);
  return d ? dateFmt.format(d) : '—';
}

export function faDateTime(s?: string | null) {
  const d = parseServerDate(s);
  return d ? dateTimeFmt.format(d) : '—';
}

/** «۲ ساعت پیش» */
export function relTime(s?: string | null) {
  const d = parseServerDate(s);
  if (!d) return '—';
  const sec = Math.round((Date.now() - d.getTime()) / 1000);
  if (sec < 45) return 'همین الان';
  const min = Math.round(sec / 60);
  if (min < 60) return `${fa(min)} دقیقه پیش`;
  const h = Math.round(min / 60);
  if (h < 24) return `${fa(h)} ساعت پیش`;
  const day = Math.round(h / 24);
  if (day < 30) return `${fa(day)} روز پیش`;
  return faDate(s);
}

export function faCount(n?: number | null) {
  return n == null ? '—' : faNumber(n);
}

export function faBytes(n: number) {
  if (n < 1024) return `${fa(n)} بایت`;
  if (n < 1024 * 1024) return `${fa((n / 1024).toFixed(1)).replace('.', '٫')} کیلوبایت`;
  return `${fa((n / 1024 / 1024).toFixed(1)).replace('.', '٫')} مگابایت`;
}

/** Render a cell value from a query result. Numbers get Persian digits; everything else stays as-is. */
export function cellText(v: unknown): string {
  if (v === null || v === undefined) return '—';
  if (typeof v === 'number') return Number.isInteger(v) ? faNumber(v) : fa(v.toLocaleString('en-US', { maximumFractionDigits: 4 })).replace(/,/g, '٬').replace('.', '٫');
  if (typeof v === 'boolean') return v ? 'بله' : 'خیر';
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}
