import * as React from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowRight, ArrowUp, ArrowDown, Trash2, Plus, Play, Save, Eye, EyeOff, FlaskConical, ScrollText, CircleDot } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { get, post, patch, del } from '@/lib/api';
import { cn, fa } from '@/lib/utils';
import { faDateTime, relTime } from '@/lib/format';
import { STEP_LABELS, RUN_STATUS, TRIGGER_LABELS, SCHEDULE_PRESETS } from '@/lib/labels';
import { Button } from '@/components/ui/button';
import { Input, Field } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { Dialog } from '@/components/ui/dialog';
import { AlertDialog } from '@/components/ui/alert-dialog';
import { CheckboxGroup } from '@/components/ui/checkbox';
import { MultiSelect } from '@/components/ui/multi-select';
import { useToast } from '@/components/ui/toast';
import { PageHeader, SectionCard, useAsync, ErrorBox, LoadingBlock, ResultTable, CodeArea } from '@/components/app/common';
import { FileUploadButton } from './Etl';
import { JALALI_RULES, parseJalaliSchedule, buildJalaliSchedule } from '@/components/app/jalali-inputs';

type Source = { kind: 'connection' | 'file' | 'table' | 'dataset'; connectionId?: number; query?: string; fileId?: number; sheet?: string; autoType?: boolean; table?: string; datasetId?: number; incremental?: { column: string } | null };
type Step = { type: string; disabled?: boolean; [k: string]: any };
type Def = { source: Source; steps: Step[]; target: { connectionId?: number | null; table: string; mode: 'replace' | 'append' | 'upsert'; keys: string[]; datasetName?: string; createDataset?: boolean } };

const NEW_DEF: Def = { source: { kind: 'connection', query: '' }, steps: [], target: { table: '', mode: 'replace', keys: [], createDataset: true } };
const list = (s: string) => s.split(/[،,]/).map((x) => x.trim()).filter(Boolean);
const joinList = (a?: string[]) => (a || []).join(', ');
const OPS = [
  ['=', 'برابر'], ['!=', 'نابرابر'], ['>', 'بزرگ‌تر'], ['>=', 'بزرگ‌تر یا برابر'], ['<', 'کوچک‌تر'], ['<=', 'کوچک‌تر یا برابر'],
  ['contains', 'شامل'], ['not_contains', 'شامل نباشد'], ['starts_with', 'شروع با'], ['ends_with', 'پایان با'], ['in', 'یکی از (با ویرگول)'], ['not_in', 'هیچ‌کدام از'], ['is_null', 'خالی باشد'], ['not_null', 'خالی نباشد'],
].map(([value, label]) => ({ value, label }));
const AGG_FNS = [['sum', 'جمع'], ['avg', 'میانگین'], ['count', 'تعداد سطر'], ['count_distinct', 'تعداد یکتا'], ['count_non_null', 'تعداد غیرخالی'], ['min', 'کمینه'], ['max', 'بیشینه'], ['first', 'اولین'], ['last', 'آخرین']].map(([value, label]) => ({ value, label }));
const CAST_TYPES = [['number', 'عدد اعشاری'], ['integer', 'عدد صحیح'], ['text', 'متن'], ['date', 'تاریخ'], ['datetime', 'تاریخ و زمان'], ['boolean', 'بله/خیر']].map(([value, label]) => ({ value, label }));

function ColInput(props: React.ComponentProps<typeof Input>) {
  return <Input dir="ltr" list="pipeline-columns" autoComplete="off" {...props} />;
}

/** Rows editor for list-of-objects step configs. */
function Rows<T extends Record<string, any>>({ value, onChange, blank, render, addLabel }: { value: T[]; onChange: (v: T[]) => void; blank: T; render: (row: T, set: (p: Partial<T>) => void) => React.ReactNode; addLabel: string }) {
  return (
    <div className="space-y-2">
      {(value || []).map((row, i) => (
        <div key={i} className="flex items-center gap-2">
          <div className="grid flex-1 gap-2 sm:grid-cols-3">{render(row, (p) => onChange(value.map((r, j) => (j === i ? { ...r, ...p } : r))))}</div>
          <Button variant="ghost" size="icon" aria-label="حذف ردیف" onClick={() => onChange(value.filter((_, j) => j !== i))}><Trash2 className="size-4" /></Button>
        </div>
      ))}
      <Button size="sm" variant="outline" onClick={() => onChange([...(value || []), { ...blank }])}><Plus className="size-4" />{addLabel}</Button>
    </div>
  );
}


const QUOTE: Record<string, (id: string) => string> = {
  mssql: (id) => `[${id.replace(/]/g, ']]')}]`,
  mysql: (id) => '`' + id.replace(/`/g, '``') + '`',
  mariadb: (id) => '`' + id.replace(/`/g, '``') + '`',
};
const quoteId = (type: string, id: string) => (QUOTE[type] || ((x: string) => `"${x.replace(/"/g, '""')}"`))(id);

/** Pick a table or view from the source database instead of writing the query by hand. */
function TablePicker({ conn, onPick }: { conn: any; onPick: (query: string) => void }) {
  const [items, setItems] = React.useState<any[] | null>(null);
  const [error, setError] = React.useState('');
  React.useEffect(() => {
    setItems(null); setError('');
    if (!conn) return;
    get(`/connections/${conn.id}/schema`).then((r) => setItems(r.schema.filter((t: any) => t.kind !== 'collection'))).catch((e) => setError(e.message));
  }, [conn?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!conn) return null;
  if (error) return <p className="text-xs text-destructive">ساختار پایگاه داده خوانده نشد: {error}</p>;
  const views = (items || []).filter((t) => t.kind === 'view');
  const tables = (items || []).filter((t) => t.kind !== 'view');
  const opt = (t: any) => ({ value: JSON.stringify([t.schema, t.name]), label: `${t.kind === 'view' ? 'نما' : 'جدول'}: ${t.schema ? `${t.schema}.` : ''}${t.name} (${fa(t.columns.length)} ستون)` });
  return (
    <Field label="انتخاب جدول یا نما (View)" hint="کل جدول/نما استخراج می‌شود؛ می‌توانید کوئری را بعداً ویرایش کنید.">
      <Select aria-label="انتخاب جدول یا نما" value="" placeholder={items ? `${fa(views.length)} نما و ${fa(tables.length)} جدول — انتخاب کنید…` : 'در حال خواندن ساختار…'}
        options={[...views.map(opt), ...tables.map(opt)]}
        onChange={(e) => {
          const [schema, name] = JSON.parse(e.target.value);
          onPick(`SELECT * FROM ${schema ? `${quoteId(conn.type, schema)}.` : ''}${quoteId(conn.type, name)}`);
        }} />
    </Field>
  );
}

function SourceEditor({ value, onChange, lookups, allowIncremental, onFileUploaded }: { value: Source; onChange: (s: Source) => void; lookups: any; allowIncremental?: boolean; onFileUploaded?: () => void }) {
  const kinds = [{ value: 'connection', label: 'کوئری روی یک اتصال' }, { value: 'file', label: 'فایل CSV / Excel / JSON' }, { value: 'table', label: 'جدول انبار داده سامانه' }, { value: 'dataset', label: 'یک دیتاست موجود' }];
  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="نوع منبع"><Select aria-label="نوع منبع" value={value.kind} onChange={(e) => onChange({ kind: e.target.value as Source['kind'] })} options={kinds} /></Field>
        {value.kind === 'connection' && <Field label="اتصال"><Select aria-label="اتصال منبع" value={String(value.connectionId || '')} placeholder="انتخاب اتصال" onChange={(e) => onChange({ ...value, connectionId: Number(e.target.value) })} options={lookups.connections.map((c: any) => ({ value: String(c.id), label: `${c.name} · ${c.label}` }))} /></Field>}
        {value.kind === 'file' && (
          <Field label="فایل">
            <div className="flex gap-2">
              <div className="flex-1"><Select aria-label="فایل منبع" value={String(value.fileId || '')} placeholder="انتخاب فایل" onChange={(e) => onChange({ ...value, fileId: Number(e.target.value) })} options={lookups.files.map((f: any) => ({ value: String(f.id), label: f.name }))} /></div>
              {onFileUploaded && <FileUploadButton variant="outline" onUploaded={(r) => { onFileUploaded(); onChange({ ...value, fileId: r.file.id }); }} />}
            </div>
          </Field>
        )}
        {value.kind === 'table' && <Field label="جدول"><Select aria-label="جدول انبار داده سامانه" value={value.table || ''} placeholder="انتخاب جدول" onChange={(e) => onChange({ ...value, table: e.target.value })} options={lookups.tables.map((t: any) => ({ value: t.name, label: `${t.name} (${fa(t.rows)} سطر)` }))} /></Field>}
        {value.kind === 'dataset' && <Field label="دیتاست"><Select aria-label="دیتاست منبع" value={String(value.datasetId || '')} placeholder="انتخاب دیتاست" onChange={(e) => onChange({ ...value, datasetId: Number(e.target.value) })} options={lookups.datasets.map((d: any) => ({ value: String(d.id), label: d.name }))} /></Field>}
      </div>
      {value.kind === 'connection' && value.connectionId && <TablePicker conn={lookups.connections.find((c: any) => c.id === value.connectionId)} onPick={(q) => onChange({ ...value, query: q })} />}
      {value.kind === 'connection' && (
        <>
          <Field label="کوئری استخراج" hint={allowIncremental ? <>برای بارگذاری افزایشی از <code dir="ltr">{'{{watermark}}'}</code> استفاده کنید؛ مقدار آن بیشترین مقدار ستون نشانگر در اجرای قبلی است.</> : undefined}>
            <CodeArea ariaLabel="کوئری استخراج" rows={6} value={value.query || ''} onChange={(q) => onChange({ ...value, query: q })} placeholder="SELECT * FROM orders WHERE updated_at > {{watermark}}" />
          </Field>
          {allowIncremental && (
            <Field label="ستون نشانگر افزایشی (اختیاری)" hint="مثلاً updated_at یا id. خالی یعنی استخراج کامل در هر اجرا.">
              <ColInput aria-label="ستون نشانگر" value={value.incremental?.column || ''} onChange={(e) => onChange({ ...value, incremental: e.target.value ? { column: e.target.value } : null })} />
            </Field>
          )}
        </>
      )}
      {value.kind === 'file' && (
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="نام شیت اکسل (اختیاری)"><Input value={value.sheet || ''} onChange={(e) => onChange({ ...value, sheet: e.target.value || undefined })} /></Field>
          <label className="flex items-center gap-3 self-end pb-2 text-sm"><Switch checked={value.autoType !== false} onCheckedChange={(v) => onChange({ ...value, autoType: v ? undefined : false })} aria-label="تشخیص خودکار اعداد" />تشخیص خودکار اعداد (خاموش = همه مقادیر متنی بمانند)</label>
        </div>
      )}
    </div>
  );
}

function StepForm({ step, set, lookups }: { step: Step; set: (p: Partial<Step>) => void; lookups: any }) {
  switch (step.type) {
    case 'select':
      return <Field label="ستون‌ها (برای تغییر نام: ستون:نام‌جدید)"><ColInput value={(step.columns || []).map((c: any) => (c.as ? `${c.name}:${c.as}` : c.name)).join(', ')} onChange={(e) => set({ columns: list(e.target.value).map((x) => { const [name, as] = x.split(':'); return as ? { name, as } : { name }; }) })} /></Field>;
    case 'rename':
      return <Rows value={Object.entries(step.map || {}).map(([from, to]) => ({ from, to: to as string }))} blank={{ from: '', to: '' }} addLabel="افزودن"
        onChange={(rows) => set({ map: Object.fromEntries(rows.map((r) => [r.from, r.to])) })}
        render={(r, s) => <><ColInput aria-label="نام فعلی" placeholder="نام فعلی" value={r.from} onChange={(e) => s({ from: e.target.value })} /><Input aria-label="نام جدید" placeholder="نام جدید" dir="ltr" value={r.to} onChange={(e) => s({ to: e.target.value })} /></>} />;
    case 'drop': case 'dedupe':
      return <Field label={step.type === 'drop' ? 'ستون‌های حذفی' : 'ستون‌های کلید تکرار (خالی = کل سطر)'}><ColInput value={joinList(step.columns)} onChange={(e) => set({ columns: list(e.target.value) })} /></Field>;
    case 'filter':
      return (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-4 text-sm">
            <label className="flex items-center gap-2"><Switch checked={!!step.expression || step.expression === ''} onCheckedChange={(v) => set(v ? { expression: '', conditions: undefined } : { expression: undefined, conditions: [] })} aria-label="فیلتر با فرمول" />فیلتر با فرمول</label>
            {step.expression === undefined && <Select aria-label="ترکیب شرط‌ها" value={step.logic || 'and'} onChange={(e) => set({ logic: e.target.value })} options={[{ value: 'and', label: 'همه شرط‌ها (و)' }, { value: 'or', label: 'حداقل یک شرط (یا)' }]} />}
          </div>
          {step.expression !== undefined ? (
            <Field label="فرمول شرط"><Input dir="ltr" value={step.expression} placeholder="amount > 1000 and region != 'تهران'" onChange={(e) => set({ expression: e.target.value })} /></Field>
          ) : (
            <Rows value={step.conditions || []} blank={{ column: '', op: '=', value: '' }} addLabel="افزودن شرط" onChange={(conditions) => set({ conditions })}
              render={(r, s) => <><ColInput aria-label="ستون" placeholder="ستون" value={r.column} onChange={(e) => s({ column: e.target.value })} /><Select aria-label="عملگر" value={r.op} onChange={(e) => s({ op: e.target.value })} options={OPS} /><Input aria-label="مقدار" placeholder="مقدار" value={r.value ?? ''} disabled={['is_null', 'not_null'].includes(r.op)} onChange={(e) => s({ value: e.target.value })} /></>} />
          )}
        </div>
      );
    case 'cast':
      return <Rows value={step.columns || []} blank={{ name: '', type: 'number' }} addLabel="افزودن ستون" onChange={(columns) => set({ columns })}
        render={(r, s) => <><ColInput aria-label="ستون" placeholder="ستون" value={r.name} onChange={(e) => s({ name: e.target.value })} /><Select aria-label="نوع" value={r.type} onChange={(e) => s({ type: e.target.value })} options={CAST_TYPES} /></>} />;
    case 'formula':
      return (
        <div className="grid gap-3 md:grid-cols-[200px_1fr]">
          <Field label="نام ستون جدید"><Input dir="ltr" value={step.name || ''} onChange={(e) => set({ name: e.target.value })} /></Field>
          <Field label="فرمول" hint="مثال: round(price * qty * (1 - discount), 0) · concat(first, ' ', last) · if(amount > 1000, 'بزرگ', 'کوچک') · to_jalali(order_date)">
            <Input dir="ltr" value={step.expression || ''} onChange={(e) => set({ expression: e.target.value })} />
          </Field>
        </div>
      );
    case 'aggregate':
      return (
        <div className="space-y-3">
          <Field label="گروه‌بندی بر اساس"><ColInput value={joinList(step.groupBy)} onChange={(e) => set({ groupBy: list(e.target.value) })} placeholder="region, month" /></Field>
          <Rows value={step.metrics || []} blank={{ column: '', fn: 'sum', as: '' }} addLabel="افزودن معیار" onChange={(metrics) => set({ metrics })}
            render={(r, s) => <><Select aria-label="تابع" value={r.fn} onChange={(e) => s({ fn: e.target.value })} options={AGG_FNS} /><ColInput aria-label="ستون" placeholder="ستون" value={r.column} onChange={(e) => s({ column: e.target.value })} /><Input dir="ltr" aria-label="نام خروجی" placeholder="نام خروجی" value={r.as} onChange={(e) => s({ as: e.target.value })} /></>} />
        </div>
      );
    case 'join': case 'union':
      return (
        <div className="space-y-4">
          <SourceEditor value={step.source || { kind: 'table' }} onChange={(source) => set({ source })} lookups={lookups} />
          {step.type === 'join' && (
            <>
              <Field label="نوع اتصال"><Select aria-label="نوع اتصال" value={step.how || 'left'} onChange={(e) => set({ how: e.target.value })} options={[{ value: 'left', label: 'نگه داشتن همه سطرهای اصلی (Left)' }, { value: 'inner', label: 'فقط سطرهای مشترک (Inner)' }]} /></Field>
              <Rows value={step.on || []} blank={{ left: '', right: '' }} addLabel="افزودن شرط اتصال" onChange={(on) => set({ on })}
                render={(r, s) => <><ColInput aria-label="ستون جدول اصلی" placeholder="ستون اصلی" value={r.left} onChange={(e) => s({ left: e.target.value })} /><Input dir="ltr" aria-label="ستون جدول دوم" placeholder="ستون منبع دوم" value={r.right} onChange={(e) => s({ right: e.target.value })} /></>} />
              <Field label="پیشوند ستون‌های منبع دوم (اختیاری)"><Input dir="ltr" value={step.prefix || ''} onChange={(e) => set({ prefix: e.target.value })} placeholder="customer_" /></Field>
            </>
          )}
        </div>
      );
    case 'sort':
      return <Rows value={step.by || []} blank={{ column: '', dir: 'asc' }} addLabel="افزودن ستون" onChange={(by) => set({ by })}
        render={(r, s) => <><ColInput aria-label="ستون" placeholder="ستون" value={r.column} onChange={(e) => s({ column: e.target.value })} /><Select aria-label="جهت" value={r.dir} onChange={(e) => s({ dir: e.target.value })} options={[{ value: 'asc', label: 'صعودی' }, { value: 'desc', label: 'نزولی' }]} /></>} />;
    case 'limit':
      return <div className="grid gap-3 sm:grid-cols-2"><Field label="تعداد"><Input dir="ltr" type="number" value={step.count ?? ''} onChange={(e) => set({ count: Number(e.target.value) })} /></Field><Field label="شروع از سطر"><Input dir="ltr" type="number" value={step.offset ?? 0} onChange={(e) => set({ offset: Number(e.target.value) })} /></Field></div>;
    case 'fill_null':
      return (
        <div className="grid gap-3 md:grid-cols-3">
          <Field label="ستون‌ها"><ColInput value={joinList(step.columns)} onChange={(e) => set({ columns: list(e.target.value) })} /></Field>
          <Field label="روش"><Select aria-label="روش" value={step.mode || 'value'} onChange={(e) => set({ mode: e.target.value })} options={[{ value: 'value', label: 'مقدار ثابت' }, { value: 'previous', label: 'مقدار سطر قبل' }]} /></Field>
          {step.mode !== 'previous' && <Field label="مقدار"><Input value={step.value ?? ''} onChange={(e) => set({ value: e.target.value })} /></Field>}
        </div>
      );
    case 'clean':
      return (
        <div className="space-y-3">
          <Field label="ستون‌ها"><ColInput value={joinList(step.columns)} onChange={(e) => set({ columns: list(e.target.value) })} /></Field>
          <CheckboxGroup value={step.ops || []} onChange={(ops) => set({ ops })} options={[
            { value: 'trim', label: 'حذف فاصله‌های اضافه' }, { value: 'persian_chars', label: 'یکسان‌سازی ی و ک عربی' }, { value: 'digits_latin', label: 'تبدیل اعداد فارسی به لاتین' },
            { value: 'remove_commas', label: 'حذف جداکننده هزارگان' }, { value: 'lower', label: 'حروف کوچک لاتین' }, { value: 'upper', label: 'حروف بزرگ لاتین' },
          ]} />
        </div>
      );
    case 'jalali':
      return (
        <div className="grid gap-3 md:grid-cols-3">
          <Field label="ستون تاریخ"><ColInput value={step.column || ''} onChange={(e) => set({ column: e.target.value })} /></Field>
          <Field label="جهت تبدیل"><Select aria-label="جهت تبدیل" value={step.direction || 'to_jalali'} onChange={(e) => set({ direction: e.target.value })} options={[{ value: 'to_jalali', label: 'میلادی ← شمسی' }, { value: 'to_gregorian', label: 'شمسی ← میلادی' }]} /></Field>
          <Field label="ستون خروجی (خالی = همان ستون)"><Input dir="ltr" value={step.target || ''} onChange={(e) => set({ target: e.target.value })} /></Field>
        </div>
      );
    case 'pivot':
      return (
        <div className="grid gap-3 md:grid-cols-4">
          <Field label="ستون‌های ثابت"><ColInput value={joinList(step.index)} onChange={(e) => set({ index: list(e.target.value) })} /></Field>
          <Field label="ستون محور"><ColInput value={step.column || ''} onChange={(e) => set({ column: e.target.value })} /></Field>
          <Field label="ستون مقدار"><ColInput value={step.value || ''} onChange={(e) => set({ value: e.target.value })} /></Field>
          <Field label="تجمیع"><Select aria-label="تجمیع" value={step.fn || 'sum'} onChange={(e) => set({ fn: e.target.value })} options={AGG_FNS} /></Field>
        </div>
      );
    case 'sql':
      return <Field label="کوئری روی جدول input" hint="فقط SELECT. داده جاری در جدول موقت input قرار دارد."><CodeArea ariaLabel="کوئری SQL گام" rows={5} value={step.query || ''} onChange={(query) => set({ query })} placeholder="SELECT region, SUM(amount) AS total FROM input GROUP BY region" /></Field>;
    default:
      return null;
  }
}

function RunsPanel({ pipelineId, refreshKey }: { pipelineId: number; refreshKey: number }) {
  const { can } = useAuth();
  const nav = useNavigate();
  const runs = useAsync((s) => get(`/etl/pipelines/${pipelineId}/runs`, s), [pipelineId, refreshKey]);
  const [log, setLog] = React.useState<any>(null);
  React.useEffect(() => {
    if (!runs.data?.runs.some((r: any) => r.status === 'running')) return;
    const t = setTimeout(runs.reload, 2000);
    return () => clearTimeout(t);
  }, [runs.data]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <SectionCard title="تاریخچه اجرا">
      {!runs.data?.runs.length ? <p className="text-sm text-muted-foreground">هنوز اجرایی ثبت نشده است.</p> : (
        <ul className="divide-y divide-border">
          {runs.data.runs.slice(0, 15).map((r: any) => (
            <li key={r.id} className="flex flex-wrap items-center gap-3 py-2.5 text-sm">
              <Badge variant={RUN_STATUS[r.status]?.variant}>{RUN_STATUS[r.status]?.label}</Badge>
              <span className="text-xs text-muted-foreground">{TRIGGER_LABELS[r.trigger] || r.trigger}{r.attempt > 1 && ` · تلاش ${fa(r.attempt)}`}</span>
              <span className="text-xs text-muted-foreground">{faDateTime(r.startedAt)}</span>
              <span className="ms-auto text-xs">{r.rowsLoaded != null ? `${fa(r.rowsExtracted ?? 0)} ← ${fa(r.rowsLoaded)} سطر` : r.error ? <span className="text-destructive">{r.error.slice(0, 60)}</span> : ''}</span>
              {can('monitoring.view')
                ? <Button size="sm" variant="ghost" onClick={() => nav(`/admin/monitoring/runs/${r.id}`)}><ScrollText className="size-4" />لاگ کامل</Button>
                : <Button size="sm" variant="ghost" onClick={async () => setLog((await get(`/etl/runs/${r.id}`)).run)}><ScrollText className="size-4" />گزارش</Button>}
            </li>
          ))}
        </ul>
      )}
      <Dialog open={!!log} onOpenChange={() => setLog(null)} className="max-w-3xl" title={`گزارش اجرای #${fa(log?.id || 0)}`}>
        {log && (
          <div className="space-y-3">
            {log.error && <ErrorBox error={{ message: log.error }} />}
            {log.step_stats?.length > 0 && (
              <ul className="space-y-1 text-sm">{log.step_stats.map((s: any) => <li key={s.index} className="flex justify-between gap-2"><span>{fa(s.index + 1)}. {STEP_LABELS[s.type]?.label || s.type}</span><span className="text-muted-foreground">{fa(s.rowsIn)} ← {fa(s.rowsOut)} سطر · {fa(s.ms)}ms</span></li>)}</ul>
            )}
            <pre dir="ltr" className="max-h-80 overflow-auto rounded-control bg-muted p-3 text-start font-mono text-xs leading-6 whitespace-pre-wrap">{log.log || '—'}</pre>
          </div>
        )}
      </Dialog>
    </SectionCard>
  );
}

export default function PipelineEditPage() {
  const { id } = useParams();
  const isNew = id === 'new';
  const nav = useNavigate();
  const { can } = useAuth();
  const { toast } = useToast();
  const manage = can('etl.manage');
  const existing = useAsync((s) => (isNew ? Promise.resolve(null) : get(`/etl/pipelines/${id}`, s)), [id]);
  const lookupsReq = useAsync(async (s) => {
    const [c, f, t, d, p] = await Promise.all([
      get('/connections', s).catch(() => ({ connections: [] })), get('/etl/files', s).catch(() => ({ files: [] })),
      get('/etl/warehouse/tables', s).catch(() => ({ tables: [] })), get('/datasets', s).catch(() => ({ datasets: [] })), get('/etl/pipelines', s).catch(() => ({ pipelines: [] })),
    ]);
    return { connections: c.connections, files: f.files, tables: t.tables, datasets: d.datasets, pipelines: p.pipelines };
  }, []);
  const lookups = lookupsReq.data || { connections: [], files: [], tables: [], datasets: [], pipelines: [] };
  const [meta, setMeta] = React.useState({ name: '', description: '', schedule: '', enabled: true, retries: 0, dependsOn: [] as number[] });
  React.useEffect(() => {
    const id = Number(new URLSearchParams(location.search).get('fromDataset'));
    const ds = id && lookups.datasets.find((d: any) => d.id === id);
    if (ds && isNew && !meta.name) setMeta((m) => ({ ...m, name: `انتقال «${ds.name}» به جدول` }));
  }, [lookups.datasets]); // eslint-disable-line react-hooks/exhaustive-deps
  const [sp] = useSearchParams();
  // "Move to table" shortcut from a dataset: start with that dataset as the source.
  const [def, setDef] = React.useState<Def>(() => {
    const fromDataset = Number(sp.get('fromDataset'));
    return fromDataset ? { ...NEW_DEF, source: { kind: 'dataset', datasetId: fromDataset } } : NEW_DEF;
  });
  const [preview, setPreview] = React.useState<any>(null);
  const [stage, setStage] = React.useState(0);
  const [busy, setBusy] = React.useState<'' | 'preview' | 'save' | 'run'>('');
  const [error, setError] = React.useState<any>(null);
  const [newStep, setNewStep] = React.useState('');
  const [runKey, setRunKey] = React.useState(0);
  const [confirmDel, setConfirmDel] = React.useState(false);

  React.useEffect(() => {
    const p = existing.data?.pipeline;
    if (!p) return;
    setMeta({ name: p.name, description: p.description || '', schedule: p.schedule || '', enabled: p.enabled, retries: p.retries, dependsOn: p.dependsOn });
    setDef({ ...NEW_DEF, ...p.definition, target: { ...NEW_DEF.target, ...p.definition.target } });
  }, [existing.data]);

  const columns = preview ? [...new Set(preview.stages.flatMap((s: any) => s.columns.map((c: any) => c.name)))] as string[] : [];
  const writable = lookups.connections.filter((c: any) => c.systemKind === 'warehouse' || (!c.readOnly && ['postgres', 'mysql', 'mariadb', 'sqlite', 'redshift', 'cockroachdb', 'timescaledb', 'mssql'].includes(c.type)));
  const setStep = (i: number, p: Partial<Step>) => setDef({ ...def, steps: def.steps.map((s, j) => (j === i ? { ...s, ...p } : s)) });
  const move = (i: number, d: number) => { const s = [...def.steps]; [s[i], s[i + d]] = [s[i + d], s[i]]; setDef({ ...def, steps: s }); };

  const runPreview = async () => {
    setBusy('preview'); setError(null);
    try { const r = await post('/etl/preview', { definition: def }); setPreview(r); setStage(r.stages.length - 1); } catch (e) { setError(e); } finally { setBusy(''); }
  };
  const save = async () => {
    setBusy('save'); setError(null);
    try {
      const body = { ...meta, schedule: meta.schedule || null, definition: def };
      const r = isNew ? await post('/etl/pipelines', body) : await patch(`/etl/pipelines/${id}`, body);
      toast({ title: 'پایپ‌لاین ذخیره شد', variant: 'success' });
      if (isNew) nav(`/etl/${r.pipeline.id}`, { replace: true }); else existing.reload();
    } catch (e) { setError(e); } finally { setBusy(''); }
  };
  const runNow = async () => {
    setBusy('run');
    try { await post(`/etl/pipelines/${id}/run`); toast({ title: 'اجرا شروع شد' }); setRunKey((k) => k + 1); } catch (e: any) { toast({ title: 'اجرا ممکن نشد', description: e.message, variant: 'error' }); } finally { setBusy(''); }
  };

  if (!isNew && existing.loading && !existing.data) return <LoadingBlock rows={6} />;
  if (existing.error) return <ErrorBox error={existing.error} />;
  const p = existing.data?.pipeline;
  const isPreset = SCHEDULE_PRESETS.some((x) => x.value === meta.schedule);
  const jal = parseJalaliSchedule(meta.schedule);

  return (
    <>
      <datalist id="pipeline-columns">{columns.map((c) => <option key={c} value={c} />)}</datalist>
      <PageHeader
        back={<Link to="/etl" className="mb-2 flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowRight className="size-4" />پایپ‌لاین‌ها</Link>}
        title={isNew ? 'پایپ‌لاین جدید' : meta.name}
        description={p?.datasetId ? <>خروجی این پایپ‌لاین در <Link className="text-brand underline" to={`/datasets/${p.datasetId}`}>دیتاست مرتبط</Link> در دسترس داشبوردهاست.</> : 'منبع ← گام‌های تبدیل ← مقصد'}
        actions={<>
          <Button variant="secondary" onClick={runPreview} disabled={!!busy}><FlaskConical className="size-4" />{busy === 'preview' ? 'در حال اجرای آزمایشی…' : 'پیش‌نمایش'}</Button>
          {manage && <Button onClick={save} disabled={!!busy || !meta.name || !def.target.table}><Save className="size-4" />ذخیره</Button>}
          {!isNew && can('etl.run') && <Button variant="brand" onClick={runNow} disabled={!!busy}><Play className="size-4" />اجرای کامل</Button>}
          {!isNew && manage && <Button variant="ghost" size="icon" aria-label="حذف پایپ‌لاین" onClick={() => setConfirmDel(true)}><Trash2 className="size-4" /></Button>}
        </>}
      />
      <ErrorBox error={error} className="mb-4" />
      <div className="grid gap-6 2xl:grid-cols-[minmax(0,1fr)_440px]">
        <div className="min-w-0 space-y-6">
          <SectionCard title={<span className="flex items-center gap-2"><CircleDot className="size-4 text-brand" />۱. منبع (Extract)</span>}>
            <SourceEditor value={def.source} onChange={(source) => setDef({ ...def, source })} lookups={lookups} allowIncremental onFileUploaded={lookupsReq.reload} />
          </SectionCard>

          <SectionCard title={<span className="flex items-center gap-2"><CircleDot className="size-4 text-brand" />۲. گام‌های تبدیل (Transform)</span>} description="گام‌ها به ترتیب روی داده اجرا می‌شوند. بعد از «پیش‌نمایش»، نام ستون‌ها در فیلدها پیشنهاد داده می‌شود.">
            <ol className="space-y-3">
              {def.steps.map((s, i) => (
                <li key={i} className={cn('rounded-control border border-border', s.disabled && 'opacity-55')}>
                  <div className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-2">
                    <span className="grid size-7 place-items-center rounded-full bg-secondary text-xs font-semibold">{fa(i + 1)}</span>
                    <span className="font-medium">{STEP_LABELS[s.type]?.label || s.type}</span>
                    <span className="hidden text-xs text-muted-foreground md:inline">{STEP_LABELS[s.type]?.hint}</span>
                    {preview?.stages[i + 1] && <Badge variant="secondary">{fa(preview.stages[i + 1].rowsIn)} ← {fa(preview.stages[i + 1].rowsOut)} سطر</Badge>}
                    <div className="ms-auto flex">
                      <Button variant="ghost" size="icon" aria-label="انتقال به بالا" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp className="size-4" /></Button>
                      <Button variant="ghost" size="icon" aria-label="انتقال به پایین" disabled={i === def.steps.length - 1} onClick={() => move(i, 1)}><ArrowDown className="size-4" /></Button>
                      <Button variant="ghost" size="icon" aria-label={s.disabled ? 'فعال کردن گام' : 'غیرفعال کردن گام'} onClick={() => setStep(i, { disabled: !s.disabled })}>{s.disabled ? <EyeOff className="size-4" /> : <Eye className="size-4" />}</Button>
                      <Button variant="ghost" size="icon" aria-label="حذف گام" onClick={() => setDef({ ...def, steps: def.steps.filter((_, j) => j !== i) })}><Trash2 className="size-4" /></Button>
                    </div>
                  </div>
                  <div className="p-3"><StepForm step={s} set={(patchS) => setStep(i, patchS)} lookups={lookups} /></div>
                </li>
              ))}
            </ol>
            <div className="mt-4 flex gap-2">
              <div className="w-72"><Select aria-label="نوع گام جدید" value={newStep} onChange={(e) => setNewStep(e.target.value)} placeholder="افزودن گام…" options={Object.entries(STEP_LABELS).map(([value, v]) => ({ value, label: v.label }))} /></div>
              <Button variant="outline" disabled={!newStep} onClick={() => { setDef({ ...def, steps: [...def.steps, { type: newStep }] }); setNewStep(''); }}><Plus className="size-4" />افزودن</Button>
            </div>
          </SectionCard>

          <SectionCard title={<span className="flex items-center gap-2"><CircleDot className="size-4 text-brand" />۳. مقصد (Load)</span>}>
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="پایگاه داده مقصد"><Select aria-label="پایگاه داده مقصد" value={String(def.target.connectionId || '')} onChange={(e) => setDef({ ...def, target: { ...def.target, connectionId: e.target.value ? Number(e.target.value) : null } })}
                options={[{ value: '', label: 'انبار داده سامانه (پیش‌فرض)' }, ...writable.filter((c: any) => c.systemKind !== 'warehouse').map((c: any) => ({ value: String(c.id), label: `${c.name} · ${c.label}` }))]} /></Field>
              <Field label="نام جدول مقصد" hint="فقط حروف لاتین، عدد و _"><Input dir="ltr" value={def.target.table} onChange={(e) => setDef({ ...def, target: { ...def.target, table: e.target.value } })} placeholder="sales_summary" /></Field>
              <Field label="حالت بارگذاری"><Select aria-label="حالت بارگذاری" value={def.target.mode} onChange={(e) => setDef({ ...def, target: { ...def.target, mode: e.target.value as any } })}
                options={[{ value: 'replace', label: 'جایگزینی کامل جدول' }, { value: 'append', label: 'افزودن به انتها' }, { value: 'upsert', label: 'درج یا به‌روزرسانی بر اساس کلید (Upsert)' }]} /></Field>
              {def.target.mode === 'upsert' && <Field label="ستون(های) کلید"><ColInput value={joinList(def.target.keys)} onChange={(e) => setDef({ ...def, target: { ...def.target, keys: list(e.target.value) } })} /></Field>}
              <Field label="نام دیتاست خروجی"><Input value={def.target.datasetName || ''} placeholder={meta.name || 'هم‌نام پایپ‌لاین'} onChange={(e) => setDef({ ...def, target: { ...def.target, datasetName: e.target.value } })} /></Field>
              <label className="flex items-center gap-3 self-end pb-2 text-sm"><Switch checked={def.target.createDataset !== false} onCheckedChange={(v) => setDef({ ...def, target: { ...def.target, createDataset: v } })} aria-label="ساخت دیتاست خودکار" />ساخت خودکار دیتاست از جدول مقصد</label>
            </div>
          </SectionCard>

          {preview && (
            <SectionCard title="نتیجه پیش‌نمایش" description={`روی ${preview.sampled ? 'نمونه‌ای از' : 'همه'} داده‌ها · ${fa(preview.durationMs)} میلی‌ثانیه`}>
              <div className="mb-3 flex flex-wrap gap-2">
                {preview.stages.map((s: any, i: number) => (
                  <button key={i} type="button" onClick={() => setStage(i)} className={cn('min-h-11 rounded-control border px-3 text-sm', i === stage ? 'border-brand bg-brand/10' : 'border-border hover:bg-accent')}>
                    {i === 0 ? 'منبع' : `${fa(i)}. ${STEP_LABELS[s.label]?.label || s.label}`} <span className="text-xs text-muted-foreground">({fa(s.rowsOut)})</span>
                  </button>
                ))}
              </div>
              <ResultTable result={{ columns: preview.stages[stage].columns, rows: preview.stages[stage].sample, rowCount: preview.stages[stage].rowsOut }} maxRows={50} />
            </SectionCard>
          )}
        </div>

        <div className="space-y-6">
          <SectionCard title="مشخصات و زمان‌بندی">
            <div className="space-y-4">
              <Field label="نام پایپ‌لاین" htmlFor="pl-name"><Input id="pl-name" value={meta.name} onChange={(e) => setMeta({ ...meta, name: e.target.value })} /></Field>
              <Field label="توضیح" htmlFor="pl-desc"><Input id="pl-desc" value={meta.description} onChange={(e) => setMeta({ ...meta, description: e.target.value })} /></Field>
              <Field label="زمان‌بندی اجرا" hint="به وقت سامانه (منطقه زمانی در تنظیمات سامانه)">
                <Select aria-label="زمان‌بندی" value={isPreset ? meta.schedule : jal ? '__jalali' : '__custom'} onChange={(e) => setMeta({ ...meta, schedule: e.target.value === '__custom' ? '*/30 * * * *' : e.target.value === '__jalali' ? 'jalali:day=15@02:00' : e.target.value })}
                  options={[...SCHEDULE_PRESETS, { value: '__jalali', label: 'زمان‌بندی شمسی دلخواه…' }, { value: '__custom', label: 'عبارت cron دلخواه…' }]} />
              </Field>
              {!isPreset && jal && (
                <div className="grid gap-3 sm:grid-cols-3">
                  <Field label="قاعده شمسی" className="sm:col-span-3"><Select aria-label="قاعده شمسی" value={jal.rule} onChange={(e) => setMeta({ ...meta, schedule: buildJalaliSchedule(e.target.value, jal.day, jal.time) })} options={JALALI_RULES} /></Field>
                  {jal.rule === 'day' && <Field label="روز ماه"><Select aria-label="روز ماه" value={String(jal.day)} onChange={(e) => setMeta({ ...meta, schedule: buildJalaliSchedule('day', Number(e.target.value), jal.time) })} options={Array.from({ length: 31 }, (_, i) => ({ value: String(i + 1), label: fa(i + 1) }))} /></Field>}
                  <Field label="ساعت"><Input type="time" dir="ltr" aria-label="ساعت" value={jal.time} onChange={(e) => e.target.value && setMeta({ ...meta, schedule: buildJalaliSchedule(jal.rule, jal.day, e.target.value) })} /></Field>
                  {jal.rule === 'day' && jal.day > 29 && <p className="text-xs text-muted-foreground sm:col-span-3">در ماه‌های کوتاه‌تر، آخرین روز ماه اجرا می‌شود.</p>}
                </div>
              )}
              {!isPreset && !jal && <Field label="عبارت cron" hint="دقیقه ساعت روز ماه روزهفته — مثلاً 30 6 * * 6"><Input dir="ltr" value={meta.schedule} onChange={(e) => setMeta({ ...meta, schedule: e.target.value })} /></Field>}
              {p?.nextRunAt && meta.schedule === (p.schedule || '') && <p className="text-xs text-muted-foreground">اجرای بعدی: {faDateTime(p.nextRunAt)}</p>}
              <Field label="تلاش مجدد در صورت خطا"><Select aria-label="تلاش مجدد" value={String(meta.retries)} onChange={(e) => setMeta({ ...meta, retries: Number(e.target.value) })} options={[0, 1, 2, 3].map((n) => ({ value: String(n), label: n ? `${fa(n)} بار` : 'بدون تلاش مجدد' }))} /></Field>
              <Field label="اجرا پس از موفقیت این پایپ‌لاین‌ها">
                <MultiSelect options={lookups.pipelines.filter((x: any) => String(x.id) !== id).map((x: any) => ({ value: String(x.id), label: x.name }))} value={meta.dependsOn.map(String)} onChange={(v) => setMeta({ ...meta, dependsOn: v.map(Number) })} placeholder="بدون وابستگی" />
              </Field>
              <label className="flex items-center justify-between gap-3 text-sm">
                وضعیت پایپ‌لاین
                <span className="flex items-center gap-2">
                  <span className={cn('text-xs font-medium', meta.enabled ? 'text-success' : 'text-muted-foreground')} aria-hidden>{meta.enabled ? 'فعال' : 'غیرفعال'}</span>
                  <Switch checked={meta.enabled} onCheckedChange={(v) => setMeta({ ...meta, enabled: v })} aria-label="فعال" />
                </span>
              </label>
              {p?.state?.watermark != null && <p className="text-xs text-muted-foreground">نشانگر افزایشی فعلی: <code dir="ltr">{String(p.state.watermark)}</code></p>}
            </div>
          </SectionCard>
          {!isNew && <RunsPanel pipelineId={Number(id)} refreshKey={runKey} />}
          {!isNew && p?.lastRunAt && <p className="text-xs text-muted-foreground">آخرین اجرا {relTime(p.lastRunAt)}</p>}
        </div>
      </div>
      <AlertDialog open={confirmDel} onOpenChange={setConfirmDel} destructive title="پایپ‌لاین حذف شود؟" description="جدول مقصد و دیتاست خروجی حذف نمی‌شوند." confirmText="حذف"
        onConfirm={async () => { await del(`/etl/pipelines/${id}`); toast({ title: 'پایپ‌لاین حذف شد' }); nav('/etl'); }} />
    </>
  );
}
