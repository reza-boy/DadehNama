import * as React from 'react';
import { fa } from '@/lib/utils';
import { JALALI_MONTHS, jalaliMonthLength, toGregorian, toJalali } from '@/lib/jalali';
import { Select } from '@/components/ui/select';
import { DatePicker } from '@/components/ui/date-picker';
import { DateRangePicker, type DateRange, type RangePreset } from '@/components/ui/date-range-picker';

/**
 * Jalali UI, Gregorian data: every picker shows the Persian calendar but reads/writes
 * plain ISO 'YYYY-MM-DD' strings, which is what datasets, the API and the warehouse use.
 */

const pad = (n: number) => String(n).padStart(2, '0');
export const toIsoDate = (d: Date | null | undefined) => (d ? `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` : null);
export const fromIsoDate = (s: string | null | undefined) => {
  const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
};

const today = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); };
const ago = (n: number) => { const d = today(); d.setDate(d.getDate() - n); return d; };
const monthRange = (jy: number, jm: number): DateRange => ({ from: toGregorian(jy, jm, 1), to: toGregorian(jy, jm, jalaliMonthLength(jy, jm)) });
const quarterRange = (jy: number, q: number): DateRange => ({ from: toGregorian(jy, (q - 1) * 3 + 1, 1), to: toGregorian(jy, q * 3, jalaliMonthLength(jy, q * 3)) });

/** Quick ranges on the Jalali calendar. */
export const jalaliRangePresets: RangePreset[] = [
  { label: 'امروز', range: () => ({ from: ago(0), to: ago(0) }) },
  { label: 'دیروز', range: () => ({ from: ago(1), to: ago(1) }) },
  { label: '۷ روز گذشته', range: () => ({ from: ago(6), to: ago(0) }) },
  { label: '۳۰ روز گذشته', range: () => ({ from: ago(29), to: ago(0) }) },
  { label: 'این ماه', range: () => { const { jy, jm } = toJalali(today()); return { from: toGregorian(jy, jm, 1), to: ago(0) }; } },
  { label: 'ماه گذشته', range: () => { const { jy, jm } = toJalali(today()); return jm === 1 ? monthRange(jy - 1, 12) : monthRange(jy, jm - 1); } },
  { label: 'این فصل', range: () => { const { jy, jm } = toJalali(today()); return { from: quarterRange(jy, Math.ceil(jm / 3)).from, to: ago(0) }; } },
  { label: 'فصل گذشته', range: () => { const { jy, jm } = toJalali(today()); const q = Math.ceil(jm / 3); return q === 1 ? quarterRange(jy - 1, 4) : quarterRange(jy, q - 1); } },
  { label: 'امسال', range: () => { const { jy } = toJalali(today()); return { from: toGregorian(jy, 1, 1), to: ago(0) }; } },
  { label: 'سال گذشته', range: () => { const { jy } = toJalali(today()); return { from: toGregorian(jy - 1, 1, 1), to: toGregorian(jy - 1, 12, jalaliMonthLength(jy - 1, 12)) }; } },
];

export function IsoDatePicker({ value, onChange, placeholder }: { value: string | null | undefined; onChange: (iso: string | null) => void; placeholder?: string }) {
  return <DatePicker value={fromIsoDate(value)} onChange={(d) => onChange(toIsoDate(d))} placeholder={placeholder} weekday={false} />;
}

export function IsoDateRangePicker({ from, to, onChange, placeholder = 'همه تاریخ‌ها', className }: { from: string | null | undefined; to: string | null | undefined; onChange: (r: { from: string | null; to: string | null }) => void; placeholder?: string; className?: string }) {
  return (
    <DateRangePicker className={className} placeholder={placeholder} presets={jalaliRangePresets}
      value={{ from: fromIsoDate(from), to: fromIsoDate(to) }}
      onChange={(r) => { if (!r.from || r.to) onChange({ from: toIsoDate(r.from), to: toIsoDate(r.to) }); }} />
  );
}

// ------------------------------------------------------------------ Jalali periods (dataset params / dashboard filters)
export type PeriodType = 'jalali_year' | 'jalali_quarter' | 'jalali_month';
export const PERIOD_TYPES: PeriodType[] = ['jalali_year', 'jalali_quarter', 'jalali_month'];
export const PERIOD_TYPE_LABELS: Record<PeriodType, string> = { jalali_year: 'سال شمسی', jalali_quarter: 'فصل شمسی', jalali_month: 'ماه شمسی' };
const QUARTERS = ['بهار', 'تابستان', 'پاییز', 'زمستان'];

/** Readable label of a canonical period value: «مهر ۱۴۰۴»، «پاییز ۱۴۰۴»، «۱۴۰۴». */
export function periodText(type: PeriodType, value: string | null | undefined) {
  if (!value) return '';
  if (value === 'current') return { jalali_year: 'سال جاری', jalali_quarter: 'فصل جاری', jalali_month: 'ماه جاری' }[type];
  if (value === 'previous') return { jalali_year: 'سال گذشته', jalali_quarter: 'فصل گذشته', jalali_month: 'ماه گذشته' }[type];
  const [y, n] = value.split('-');
  if (type === 'jalali_year') return fa(y);
  if (type === 'jalali_quarter') return `${QUARTERS[Number(n) - 1] ?? n} ${fa(y)}`;
  return `${JALALI_MONTHS[Number(n) - 1] ?? n} ${fa(y)}`;
}

/** Year (+ quarter or month) selector producing '1404', '1404-3' or '1404-07'. */
export function JalaliPeriodInput({ type, value, onChange, allowEmpty = true, ariaLabel }: { type: PeriodType; value: string | null | undefined; onChange: (v: string | null) => void; allowEmpty?: boolean; ariaLabel: string }) {
  const cur = toJalali(new Date());
  const resolved = value === 'current' || value === 'previous' ? null : value;
  const [y, n] = (resolved || '').split('-');
  const years = Array.from({ length: 8 }, (_, i) => cur.jy + 1 - i);
  const year = y || '';
  const yearOpts = [...(allowEmpty ? [{ value: '', label: 'همه' }] : []), { value: 'current', label: periodText(type, 'current') }, { value: 'previous', label: periodText(type, 'previous') }, ...years.map((yy) => ({ value: String(yy), label: fa(yy) }))];
  const emit = (yy: string, nn?: string) => {
    if (!yy) return onChange(null);
    if (yy === 'current' || yy === 'previous') return onChange(yy);
    if (type === 'jalali_year') return onChange(yy);
    const part = nn || (type === 'jalali_quarter' ? String(Math.ceil(cur.jm / 3)) : pad(cur.jm));
    onChange(`${yy}-${type === 'jalali_month' ? pad(Number(part)) : part}`);
  };
  return (
    <div className="flex min-w-0 gap-2" role="group" aria-label={ariaLabel}>
      <div className="w-28 shrink-0"><Select aria-label={`${ariaLabel} — سال`} value={value === 'current' || value === 'previous' ? value : year} onChange={(e) => emit(e.target.value, n)} options={yearOpts} /></div>
      {type !== 'jalali_year' && year && (
        <div className="w-32 shrink-0">
          <Select aria-label={`${ariaLabel} — ${type === 'jalali_quarter' ? 'فصل' : 'ماه'}`} value={type === 'jalali_month' ? pad(Number(n || cur.jm)) : n || ''}
            onChange={(e) => emit(year, e.target.value)}
            options={type === 'jalali_quarter'
              ? QUARTERS.map((q, i) => ({ value: String(i + 1), label: q }))
              : JALALI_MONTHS.map((mName, i) => ({ value: pad(i + 1), label: mName }))} />
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ Jalali pipeline schedules
export const JALALI_RULES = [
  { value: 'month_start', label: 'اول هر ماه شمسی' },
  { value: 'month_end', label: 'آخر هر ماه شمسی' },
  { value: 'day', label: 'روز مشخصی از هر ماه شمسی' },
  { value: 'quarter_start', label: 'اول هر فصل (۱ فروردین، تیر، مهر، دی)' },
  { value: 'year_start', label: 'اول سال (۱ فروردین)' },
  { value: 'year_end', label: 'آخر سال (آخرین روز اسفند)' },
];
const SCHED_RE = /^jalali:(month_start|month_end|quarter_start|year_start|year_end|day=(\d{1,2}))@(\d{2}):(\d{2})$/;

export function parseJalaliSchedule(s: string | null | undefined) {
  const m = String(s || '').match(SCHED_RE);
  if (!m) return null;
  return { rule: m[2] ? 'day' : m[1], day: m[2] ? Number(m[2]) : 1, time: `${m[3]}:${m[4]}` };
}
export const buildJalaliSchedule = (rule: string, day: number, time: string) => `jalali:${rule === 'day' ? `day=${day}` : rule}@${time}`;

export function describeJalaliSchedule(s: string) {
  const p = parseJalaliSchedule(s);
  if (!p) return s;
  const label = p.rule === 'day' ? `روز ${fa(p.day)} هر ماه شمسی` : JALALI_RULES.find((r) => r.value === p.rule)?.label;
  return `${label}، ساعت ${fa(p.time)}`;
}
