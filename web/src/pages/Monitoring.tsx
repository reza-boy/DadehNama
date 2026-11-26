import * as React from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Activity, Database, LayoutGrid, Workflow, ScrollText, Bug, Search, RefreshCw, HeartPulse, CheckCircle2, XCircle, Clock, Zap, AlertTriangle } from 'lucide-react';
import { get, post } from '@/lib/api';
import { cn, fa } from '@/lib/utils';
import { faDateTime, relTime, jalaliDayLabel } from '@/lib/format';
import { IsoDateRangePicker } from '@/components/app/jalali-inputs';
import { RUN_STATUS, TRIGGER_LABELS } from '@/lib/labels';
import { Button } from '@/components/ui/button';
import { Input, Field } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Dialog } from '@/components/ui/dialog';
import { Pagination } from '@/components/ui/pagination';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { BarChart } from '@/components/ui/chart';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useToast } from '@/components/ui/toast';
import { PageHeader, SectionCard, useAsync, ErrorBox, LoadingBlock } from '@/components/app/common';
import { STAGE_LABELS, fmtMs } from './MonitoringRun';

const SOURCE_LABELS: Record<string, string> = { dashboard: 'داشبورد', dataset: 'اجرای دیتاست', editor: 'ویرایشگر دیتاست', console: 'کنسول کوئری', etl: 'پایپ‌لاین', 'etl-preview': 'پیش‌نمایش پایپ‌لاین', other: 'سایر' };
const QSTATUS: Record<string, { label: string; variant: any }> = {
  ok: { label: 'موفق', variant: 'success' }, error: { label: 'خطا', variant: 'destructive' }, cached: { label: 'از کش', variant: 'secondary' }, coalesced: { label: 'ادغام‌شده', variant: 'brand' },
};
const WINDOWS = [{ value: '1', label: '۱ ساعت اخیر' }, { value: '24', label: '۲۴ ساعت اخیر' }, { value: '168', label: '۷ روز اخیر' }, { value: '720', label: '۳۰ روز اخیر' }];

function Kpi({ label, value, hint, tone }: { label: string; value: React.ReactNode; hint?: React.ReactNode; tone?: 'bad' | 'warn' | 'good' }) {
  return (
    <div className="rounded-surface border-line border-border bg-card p-4 shadow-surface">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={cn('mt-1 text-2xl font-bold', tone === 'bad' && 'text-destructive', tone === 'warn' && 'text-warning', tone === 'good' && 'text-success')}>{value}</p>
      {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

const pct = (v?: number | null) => (v == null ? '—' : `${fa(v)}٪`);

/** Tiny health strip: one bar per health check (green ok / red down), latest at the end. */
function HealthStrip({ history }: { history: { ok: number; latencyMs: number; ts: string; error?: string }[] }) {
  if (!history.length) return <span className="text-xs text-muted-foreground">هنوز بررسی نشده</span>;
  return (
    <div className="flex h-6 min-w-0 items-end gap-0.5 overflow-hidden" aria-label="تاریخچه سلامت">
      {history.map((h, i) => (
        <span key={i} title={`${faDateTime(h.ts)} — ${h.ok ? `سالم · ${fa(h.latencyMs)}ms` : `قطع: ${h.error || ''}`}`}
          className={cn('min-w-0 max-w-1.5 flex-1 rounded-sm', h.ok ? 'bg-success/70' : 'bg-destructive')} style={{ height: h.ok ? `${Math.max(30, Math.min(100, 30 + (h.latencyMs || 0) / 10))}%` : '100%' }} />
      ))}
    </div>
  );
}

function SqlBlock({ sql, params }: { sql?: string | null; params?: any }) {
  if (!sql && !params) return null;
  return (
    <div className="space-y-1">
      {sql && <pre dir="ltr" className="max-h-56 overflow-auto whitespace-pre-wrap rounded bg-muted p-2 text-start font-mono text-[11px]">{sql}</pre>}
      {params && <p dir="ltr" className="text-start font-mono text-[11px] text-muted-foreground">params: {JSON.stringify(params)}</p>}
    </div>
  );
}

// ------------------------------------------------------------------ overview
function OverviewTab({ hours, go }: { hours: string; go: (tab: string, params?: Record<string, string>) => void }) {
  const { data, loading, error, reload } = useAsync((s) => get(`/monitoring/overview?hours=${hours}`, s), [hours]);
  React.useEffect(() => { const t = setInterval(reload, 30000); return () => clearInterval(t); }, [reload]);
  if (error) return <ErrorBox error={error} />;
  if (loading && !data) return <LoadingBlock rows={5} />;
  const d = data;
  const successRate = d.runs.total ? Math.round((d.runs.success / Math.max(1, d.runs.success + d.runs.failed)) * 100) : null;
  const down = d.connections.filter((c: any) => c.health && !c.health.ok);
  const days = Array.from({ length: 14 }, (_, i) => new Date(Date.now() - (13 - i) * 86400000).toISOString().slice(0, 10));
  const byDay = Object.fromEntries(d.runsByDay.map((r: any) => [r.day, r]));
  return (
    <div className="space-y-6">
      {(down.length > 0 || d.pipelines.failing.length > 0) && (
        <div className="space-y-2">
          {down.map((c: any) => (
            <div key={c.id} className="flex items-center gap-3 rounded-control border border-destructive/40 bg-destructive/8 p-3 text-sm">
              <XCircle className="size-4 text-destructive" />اتصال «{c.name}» در آخرین بررسی سلامت در دسترس نبود: <span dir="auto" className="text-muted-foreground">{c.health.error}</span>
              <Button size="sm" variant="ghost" className="ms-auto" onClick={() => go('databases')}>جزئیات</Button>
            </div>
          ))}
          {d.pipelines.failing.map((p: any) => (
            <div key={p.id} className="flex items-center gap-3 rounded-control border border-destructive/40 bg-destructive/8 p-3 text-sm">
              <XCircle className="size-4 text-destructive" />آخرین اجرای پایپ‌لاین «{p.name}» ناموفق بود ({relTime(p.lastRunAt)})
              <Button size="sm" variant="ghost" className="ms-auto" onClick={() => go('runs', { pipelineId: String(p.id), status: 'failed' })}>بررسی لاگ</Button>
            </div>
          ))}
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi label="اجرای پایپ‌لاین" value={fa(d.runs.total)} hint={`${fa(d.runs.success)} موفق · ${fa(d.runs.failed)} ناموفق${d.runs.running ? ` · ${fa(d.runs.running)} در حال اجرا` : ''}`} tone={d.runs.failed ? 'bad' : undefined} />
        <Kpi label="نرخ موفقیت پایپ‌لاین‌ها" value={pct(successRate)} hint={d.runs.avgMs != null ? `میانگین مدت ${fmtMs(d.runs.avgMs)}` : undefined} tone={successRate != null && successRate < 90 ? 'warn' : 'good'} />
        <Kpi label="درخواست داده" value={fa(d.queries.requests)} hint={`${fa(d.queries.dbQueries)} کوئری به پایگاه داده · ${pct(d.queries.offloadRate)} از کش/ادغام`} />
        <Kpi label="زمان پاسخ پایگاه داده" value={d.queries.p95Ms != null ? fmtMs(d.queries.p95Ms) : '—'} hint={`صدک ۹۵ · ${fa(d.queries.errors)} خطا`} tone={d.queries.errors ? 'warn' : undefined} />
      </div>
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3 [&>*]:min-w-0">
        <SectionCard className="xl:col-span-2" title="اجرای پایپ‌لاین‌ها در ۱۴ روز اخیر" description="ستون‌ها: اجراهای ناموفق هر روز (خط پایه صفر = بدون خطا)">
          <BarChart data={days.map((day) => ({ label: jalaliDayLabel(day), value: Number(byDay[day]?.failed || 0) }))} height={180} format={(n) => fa(n)} />
          <p className="mt-2 text-xs text-muted-foreground">موفق در این بازه: {fa(d.runsByDay.reduce((s: number, r: any) => s + Number(r.success || 0), 0))} اجرا</p>
        </SectionCard>
        <SectionCard title="اجراهای زمان‌بندی‌شده بعدی" description={`${fa(d.pipelines.enabled)} پایپ‌لاین فعال از ${fa(d.pipelines.total)}`}>
          {d.pipelines.upcoming.length === 0 ? <p className="text-sm text-muted-foreground">پایپ‌لاین زمان‌بندی‌شده‌ای وجود ندارد.</p> : (
            <ul className="space-y-2 text-sm">{d.pipelines.upcoming.map((p: any) => (
              <li key={p.id} className="flex items-center gap-2"><Clock className="size-4 text-muted-foreground" /><Link to={`/etl/${p.id}`} className="flex-1 truncate hover:text-brand">{p.name}</Link><span className="text-xs text-muted-foreground">{faDateTime(p.nextRunAt)}</span></li>
            ))}</ul>
          )}
        </SectionCard>
      </div>
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2 [&>*]:min-w-0">
        <SectionCard title="سلامت اتصال‌ها" actions={<Button size="sm" variant="ghost" onClick={() => go('databases')}>همه</Button>}>
          <ul className="divide-y divide-border">{d.connections.map((c: any) => (
            <li key={c.id} className="flex items-center gap-3 py-2 text-sm">
              {c.health ? (c.health.ok ? <CheckCircle2 className="size-4 text-success" /> : <XCircle className="size-4 text-destructive" />) : <HeartPulse className="size-4 text-muted-foreground" />}
              <span className="flex-1 truncate">{c.name} <span className="text-xs text-muted-foreground" dir="ltr">{c.label}</span></span>
              {c.errors > 0 && <Badge variant="warning">{fa(c.errors)} خطای کوئری</Badge>}
              <span className="w-28 text-end text-xs text-muted-foreground">{c.health ? `${fa(c.health.latency_ms)}ms · ${relTime(c.health.ts.replace('T', ' ').slice(0, 19))}` : '—'}</span>
            </li>
          ))}</ul>
        </SectionCard>
        <SectionCard title={`کوئری‌های کند (بیش از ${fmtMs(d.settings.slowQueryMs)})`} actions={<Button size="sm" variant="ghost" onClick={() => go('queries', { minMs: String(d.settings.slowQueryMs) })}>همه</Button>}>
          {d.slowQueries.length === 0 ? <p className="text-sm text-muted-foreground">در این بازه کوئری کندی ثبت نشده است.</p> : (
            <ul className="space-y-2">{d.slowQueries.map((q: any) => (
              <li key={q.id} className="text-sm"><p className="flex flex-wrap gap-x-3"><span className="font-semibold text-warning">{fmtMs(q.duration_ms)}</span><span>{q.connection}</span><span className="text-muted-foreground">{q.dashboard ? `داشبورد «${q.dashboard}» · ${q.dataset_key}` : SOURCE_LABELS[q.source]}</span></p>
                <p dir="ltr" className="truncate text-start font-mono text-[11px] text-muted-foreground">{q.sql}</p></li>
            ))}</ul>
          )}
        </SectionCard>
      </div>
      <SectionCard title="آخرین خطاها" description={`${fa(d.errors.server)} خطای سرور و ${fa(d.errors.dashboard)} خطای جاوااسکریپت داشبورد در این بازه · ${fa(d.failedLogins)} ورود ناموفق`} actions={<Button size="sm" variant="ghost" onClick={() => go('errors')}>همه</Button>}>
        {d.errors.recent.length === 0 ? <p className="text-sm text-muted-foreground">خطایی ثبت نشده است.</p> : (
          <ul className="divide-y divide-border">{d.errors.recent.map((e: any) => (
            <li key={e.id} className="flex flex-wrap items-center gap-3 py-2 text-sm">
              <Badge variant={e.kind === 'server' ? 'destructive' : 'warning'}>{e.kind === 'server' ? 'سرور' : 'داشبورد'}</Badge>
              <span className="min-w-0 flex-1 truncate" dir="auto">{e.message}</span>
              {e.dashboard && <span className="text-xs text-muted-foreground">{e.dashboard}</span>}
              {e.request_id && <code dir="ltr" className="text-xs">{e.request_id}</code>}
              <span className="text-xs text-muted-foreground">{relTime(e.ts.replace('T', ' ').slice(0, 19))}</span>
            </li>
          ))}</ul>
        )}
      </SectionCard>
    </div>
  );
}

// ------------------------------------------------------------------ pipeline runs
type SetParam = (k: string | Record<string, string>, v?: string) => void;

function RangeFilter({ sp, setParam }: { sp: URLSearchParams; setParam: SetParam }) {
  return <IsoDateRangePicker from={sp.get('from')} to={sp.get('to')} onChange={(r) => setParam({ from: r.from || '', to: r.to || '' })} />;
}

function RunsTab({ sp, setParam }: { sp: URLSearchParams; setParam: SetParam }) {
  const nav = useNavigate();
  const pg = Number(sp.get('page') || 1);
  const qs = new URLSearchParams({ status: sp.get('status') || '', pipelineId: sp.get('pipelineId') || '', trigger: sp.get('trigger') || '', q: sp.get('q') || '', from: sp.get('from') || '', to: sp.get('to') || '', page: String(pg), size: '30' });
  const { data, loading, error, reload } = useAsync((s) => get(`/monitoring/runs?${qs}`, s), [qs.toString()]);
  React.useEffect(() => { if (!data?.runs.some((r: any) => r.status === 'running')) return; const t = setTimeout(reload, 2500); return () => clearTimeout(t); }, [data, reload]);
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Select aria-label="پایپ‌لاین" value={sp.get('pipelineId') || ''} onChange={(e) => setParam('pipelineId', e.target.value)} options={[{ value: '', label: 'همه پایپ‌لاین‌ها' }, ...(data?.pipelines || []).map((p: any) => ({ value: String(p.id), label: p.name }))]} />
        <Select aria-label="وضعیت" value={sp.get('status') || ''} onChange={(e) => setParam('status', e.target.value)} options={[{ value: '', label: 'همه وضعیت‌ها' }, ...Object.entries(RUN_STATUS).map(([value, v]) => ({ value, label: v.label }))]} />
        <Select aria-label="نوع اجرا" value={sp.get('trigger') || ''} onChange={(e) => setParam('trigger', e.target.value)} options={[{ value: '', label: 'همه انواع اجرا' }, ...Object.entries(TRIGGER_LABELS).map(([value, label]) => ({ value, label }))]} />
        <Input aria-label="جست‌وجو در خطا" placeholder="جست‌وجو در متن خطا" defaultValue={sp.get('q') || ''} startAddon={<Search className="size-4" />} onKeyDown={(e) => e.key === 'Enter' && setParam('q', (e.target as HTMLInputElement).value)} />
        <RangeFilter sp={sp} setParam={setParam} />
      </div>
      <ErrorBox error={error} />
      {loading && !data ? <LoadingBlock rows={6} /> : data && (
        <>
          <p className="text-sm text-muted-foreground">{fa(data.total)} اجرا</p>
          <div className="overflow-x-auto rounded-surface border border-border bg-card">
            <Table>
              <TableHeader><TableRow><TableHead>اجرا</TableHead><TableHead>پایپ‌لاین</TableHead><TableHead>وضعیت</TableHead><TableHead>نوع</TableHead><TableHead>سطرها</TableHead><TableHead>مدت</TableHead><TableHead>شروع</TableHead><TableHead>خطا</TableHead></TableRow></TableHeader>
              <TableBody>
                {data.runs.map((r: any) => (
                  <TableRow key={r.id} className="cursor-pointer" onClick={() => nav(`/admin/monitoring/runs/${r.id}`)}>
                    <TableCell className="font-mono text-xs">#{fa(r.id)}</TableCell>
                    <TableCell className="font-medium">{r.pipeline}</TableCell>
                    <TableCell><Badge variant={RUN_STATUS[r.status]?.variant}>{RUN_STATUS[r.status]?.label}</Badge>{r.warnings > 0 && <Badge variant="warning" className="ms-2 gap-1"><AlertTriangle className="size-3" />{fa(r.warnings)}</Badge>}</TableCell>
                    <TableCell className="text-xs">{TRIGGER_LABELS[r.trigger] || r.trigger}{r.attempt > 1 && ` (تلاش ${fa(r.attempt)})`}</TableCell>
                    <TableCell numeric className="text-xs">{r.rowsExtracted != null ? `${fa(r.rowsExtracted)} ← ${r.rowsLoaded != null ? fa(r.rowsLoaded) : '—'}` : '—'}</TableCell>
                    <TableCell className="text-xs">{fmtMs(r.durationMs)}</TableCell>
                    <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{faDateTime(r.startedAt)}</TableCell>
                    <TableCell className="max-w-80 truncate text-xs text-destructive" dir="auto">{r.error ? `${STAGE_LABELS[r.errorStage] || ''}${r.errorStep != null ? ` · گام ${fa(r.errorStep + 1)}` : ''}: ${r.error}` : ''}</TableCell>
                  </TableRow>
                ))}
                {!data.runs.length && <TableRow><TableCell colSpan={8} className="py-10 text-center text-muted-foreground">اجرایی با این فیلتر پیدا نشد</TableCell></TableRow>}
              </TableBody>
            </Table>
          </div>
          {data.total > 30 && <Pagination page={pg} total={Math.ceil(data.total / 30)} onChange={(p) => setParam('page', String(p))} />}
        </>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ databases
function ConnectionDetail({ id, hours, onClose }: { id: number | null; hours: string; onClose: () => void }) {
  const { data, loading } = useAsync((s) => (id ? get(`/monitoring/connections/${id}?hours=${hours}`, s) : Promise.resolve(null)), [id, hours]);
  return (
    <Dialog open={!!id} onOpenChange={onClose} className="max-w-4xl" title={data ? `پایش «${data.connection.name}»` : 'پایش اتصال'} description={data?.connection.label}>
      {loading || !data ? <LoadingBlock rows={4} /> : (
        <div className="max-h-[70vh] space-y-5 overflow-y-auto pe-1">
          <div className="grid gap-3 sm:grid-cols-4">
            <Kpi label="کوئری به پایگاه داده" value={fa(data.window.dbQueries)} hint={`${fa(data.window.requests)} درخواست`} />
            <Kpi label="میانگین / صدک ۹۵" value={fmtMs(data.window.avgMs)} hint={`p95: ${fmtMs(data.window.p95Ms)}`} />
            <Kpi label="خطا" value={fa(data.window.errors)} tone={data.window.errors ? 'bad' : undefined} />
            <Kpi label="از کش / ادغام" value={pct(data.window.offloadRate)} />
          </div>
          <div>
            <p className="mb-2 text-sm font-medium">تعداد کوئری در هر ساعت</p>
            <BarChart data={data.byHour.map((h: any) => ({ label: fa(h.hour.slice(11, 13)), value: h.n }))} height={140} format={(n) => fa(n)} />
          </div>
          <div className="grid gap-5 md:grid-cols-2">
            <div><p className="mb-2 text-sm font-medium">پرمصرف‌ترین دیتاست‌ها</p>
              <ul className="space-y-1 text-sm">{data.topDatasets.map((d: any) => <li key={d.id} className="flex justify-between gap-2"><Link to={`/datasets/${d.id}`} className="truncate hover:text-brand">{d.name || `#${d.id}`}</Link><span className="text-xs text-muted-foreground">{fa(d.db)} کوئری · {fmtMs(Math.round(d.avg_ms || 0))}{d.errors ? ` · ${fa(d.errors)} خطا` : ''}</span></li>)}</ul>
            </div>
            <div><p className="mb-2 text-sm font-medium">بار بر اساس منبع</p>
              <ul className="space-y-1 text-sm">{data.bySource.map((s: any) => <li key={s.source} className="flex justify-between"><span>{SOURCE_LABELS[s.source] || s.source}</span><span className="text-xs text-muted-foreground">{fa(s.n)} · {fmtMs(Math.round(s.avg_ms || 0))}</span></li>)}</ul>
            </div>
          </div>
          {data.slow.length > 0 && <div><p className="mb-2 text-sm font-medium">کندترین کوئری‌ها</p><ul className="space-y-2">{data.slow.map((q: any) => <li key={q.id}><p className="text-xs"><span className="font-semibold text-warning">{fmtMs(q.duration_ms)}</span> · {SOURCE_LABELS[q.source] || q.source} · {faDateTime(q.ts)}</p><SqlBlock sql={q.sql} /></li>)}</ul></div>}
          {data.errors.length > 0 && <div><p className="mb-2 text-sm font-medium">آخرین خطاها</p><ul className="space-y-2">{data.errors.map((q: any) => <li key={q.id}><p className="text-xs text-destructive" dir="auto">{q.error}</p><p className="text-[11px] text-muted-foreground">{faDateTime(q.ts)} · {SOURCE_LABELS[q.source] || q.source}{q.request_id && <> · کد <code dir="ltr">{q.request_id}</code></>}</p><SqlBlock sql={q.sql} /></li>)}</ul></div>}
          <div><p className="mb-2 text-sm font-medium">تاریخچه بررسی سلامت</p>
            <ul className="max-h-52 space-y-1 overflow-y-auto text-xs">{data.health.map((h: any, i: number) => <li key={i} className="flex gap-3">{h.ok ? <CheckCircle2 className="size-3.5 text-success" /> : <XCircle className="size-3.5 text-destructive" />}<span className="w-36 text-muted-foreground">{faDateTime(h.ts)}</span><span>{h.ok ? `${fa(h.latencyMs)}ms` : <span dir="auto" className="text-destructive">{h.error}</span>}</span><span className="text-muted-foreground">{h.trigger === 'manual' ? 'دستی' : 'خودکار'}</span></li>)}</ul>
          </div>
        </div>
      )}
    </Dialog>
  );
}

function DatabasesTab({ hours }: { hours: string }) {
  const { toast } = useToast();
  const { data, loading, error, reload } = useAsync((s) => get(`/monitoring/connections?hours=${hours}`, s), [hours]);
  const [detail, setDetail] = React.useState<number | null>(null);
  React.useEffect(() => { const t = setInterval(reload, 30000); return () => clearInterval(t); }, [reload]);
  if (error) return <ErrorBox error={error} />;
  if (loading && !data) return <LoadingBlock rows={4} />;
  return (
    <>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2 [&>*]:min-w-0">
        {data.connections.map((c: any) => (
          <article key={c.id} className="space-y-3 rounded-surface border-line border-border bg-card p-5 shadow-surface">
            <div className="flex flex-wrap items-center gap-3">
              {c.health ? (c.health.ok ? <CheckCircle2 className="size-5 text-success" /> : <XCircle className="size-5 text-destructive" />) : <HeartPulse className="size-5 text-muted-foreground" />}
              <div className="min-w-0 flex-1"><p className="truncate font-semibold">{c.name}</p><p className="text-xs text-muted-foreground" dir="ltr">{c.label}</p></div>
              <Badge variant={c.health?.ok ? 'success' : c.health ? 'destructive' : 'secondary'}>{c.health ? (c.health.ok ? 'در دسترس' : 'قطع') : 'نامشخص'}</Badge>
              <Button size="sm" variant="ghost" onClick={async () => { const r = await post(`/monitoring/connections/${c.id}/check`); toast({ title: r.ok ? 'اتصال سالم است' : 'اتصال برقرار نشد', description: r.ok ? `${fa(r.durationMs)}ms` : r.error, variant: r.ok ? 'success' : 'error' }); reload(); }}><RefreshCw className="size-4" />بررسی</Button>
            </div>
            <HealthStrip history={c.history} />
            <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-3">
              <div><dt className="text-xs text-muted-foreground">دسترس‌پذیری</dt><dd>{c.uptime == null ? '—' : `${fa(c.uptime)}٪`}</dd></div>
              <div><dt className="text-xs text-muted-foreground">کوئری به پایگاه داده</dt><dd>{fa(c.window.dbQueries)}</dd></div>
              <div><dt className="text-xs text-muted-foreground">صدک ۹۵ زمان پاسخ</dt><dd>{fmtMs(c.window.p95Ms)}</dd></div>
              <div><dt className="text-xs text-muted-foreground">خطا</dt><dd className={cn(c.window.errors && 'text-destructive')}>{fa(c.window.errors)}</dd></div>
              <div><dt className="text-xs text-muted-foreground">از کش / ادغام</dt><dd>{pct(c.window.offloadRate)}</dd></div>
              <div><dt className="text-xs text-muted-foreground">کوئری‌های در حال اجرا</dt><dd>{fa(c.live.active)}</dd></div>
            </dl>
            {c.lastError && <p className="truncate text-xs text-destructive" dir="auto" title={c.lastError.error}>آخرین خطا ({relTime(c.lastError.ts.replace('T', ' ').slice(0, 19))}): {c.lastError.error}</p>}
            <div className="flex gap-2"><Button size="sm" variant="secondary" onClick={() => setDetail(c.id)}><Activity className="size-4" />جزئیات و لاگ</Button>
              <Button size="sm" variant="ghost" onClick={() => (location.href = `/admin/monitoring?tab=queries&connectionId=${c.id}`)}><ScrollText className="size-4" />کوئری‌ها</Button></div>
          </article>
        ))}
      </div>
      <ConnectionDetail id={detail} hours={hours} onClose={() => setDetail(null)} />
    </>
  );
}

// ------------------------------------------------------------------ dashboards
function DashboardDetail({ id, hours, onClose }: { id: number | null; hours: string; onClose: () => void }) {
  const { data, loading } = useAsync((s) => (id ? get(`/monitoring/dashboards/${id}?hours=${hours}`, s) : Promise.resolve(null)), [id, hours]);
  return (
    <Dialog open={!!id} onOpenChange={onClose} className="max-w-4xl" title={data ? `پایش داشبورد «${data.dashboard.title}»` : 'پایش داشبورد'}>
      {loading || !data ? <LoadingBlock rows={4} /> : (
        <div className="max-h-[70vh] space-y-5 overflow-y-auto pe-1">
          <div>
            <p className="mb-2 text-sm font-medium">اسلات‌های داده</p>
            <div className="overflow-x-auto rounded-control border border-border">
              <Table>
                <TableHeader><TableRow><TableHead>اسلات</TableHead><TableHead>دیتاست / اتصال</TableHead><TableHead>درخواست</TableHead><TableHead>کوئری</TableHead><TableHead>میانگین</TableHead><TableHead>بیشینه</TableHead><TableHead>خطا</TableHead></TableRow></TableHeader>
                <TableBody>{data.slots.map((s: any) => (
                  <TableRow key={s.key}><TableCell dir="ltr" className="font-mono text-xs">{s.key}</TableCell><TableCell className="text-xs">{s.dataset}<span className="block text-muted-foreground">{s.connection}</span></TableCell>
                    <TableCell numeric>{fa(s.requests)}</TableCell><TableCell numeric>{fa(s.dbQueries)}</TableCell><TableCell className="text-xs">{fmtMs(Math.round(s.avg_ms || 0))}</TableCell><TableCell className="text-xs">{fmtMs(s.max_ms)}</TableCell>
                    <TableCell className={cn('text-xs', s.errors && 'text-destructive')}>{fa(s.errors)}</TableCell></TableRow>
                ))}{!data.slots.length && <TableRow><TableCell colSpan={7} className="py-6 text-center text-muted-foreground">در این بازه درخواست داده‌ای ثبت نشده</TableCell></TableRow>}</TableBody>
              </Table>
            </div>
          </div>
          <div className="grid gap-5 md:grid-cols-2">
            <div><p className="mb-2 text-sm font-medium">بازدید ۱۴ روز اخیر</p><BarChart data={data.viewsByDay.map((v: any) => ({ label: jalaliDayLabel(v.day), value: v.n }))} height={120} format={(n) => fa(n)} /></div>
            <div><p className="mb-2 text-sm font-medium">بینندگان</p><ul className="space-y-1 text-sm">{data.viewers.map((v: any) => <li key={v.username} className="flex justify-between"><span dir="ltr">{v.username}</span><span className="text-xs text-muted-foreground">{fa(v.n)} بازدید · {relTime(v.last)}</span></li>)}</ul></div>
          </div>
          {data.clientErrors.length > 0 && <div><p className="mb-2 text-sm font-medium">خطاهای جاوااسکریپت داخل داشبورد</p>
            <ul className="space-y-2">{data.clientErrors.map((e: any) => <li key={e.id} className="rounded-control border border-warning/40 p-2"><p className="text-sm" dir="auto">{e.message}</p><p className="text-[11px] text-muted-foreground">{faDateTime(e.ts)} · {e.username} · نسخه {fa(e.details?.version ?? '-')}{e.details?.line ? ` · خط ${fa(e.details.line)}` : ''}</p>{e.stack && <pre dir="ltr" className="mt-1 max-h-32 overflow-auto rounded bg-muted p-2 text-start font-mono text-[11px]">{e.stack}</pre>}</li>)}</ul></div>}
          {data.queryErrors.length > 0 && <div><p className="mb-2 text-sm font-medium">خطاهای دریافت داده</p>
            <ul className="space-y-1">{data.queryErrors.map((q: any) => <li key={q.id} className="text-xs"><span className="text-destructive" dir="auto">{q.error}</span><span className="block text-muted-foreground">{faDateTime(q.ts)} · اسلات <code dir="ltr">{q.dataset_key}</code> · {q.username}{q.request_id && <> · کد <code dir="ltr">{q.request_id}</code></>}</span></li>)}</ul></div>}
        </div>
      )}
    </Dialog>
  );
}

function DashboardsTab({ hours }: { hours: string }) {
  const { data, loading, error } = useAsync((s) => get(`/monitoring/dashboards?hours=${hours}`, s), [hours]);
  const [detail, setDetail] = React.useState<number | null>(null);
  if (error) return <ErrorBox error={error} />;
  if (loading && !data) return <LoadingBlock rows={4} />;
  return (
    <>
      <div className="overflow-x-auto rounded-surface border border-border bg-card">
        <Table>
          <TableHeader><TableRow><TableHead>داشبورد</TableHead><TableHead>بازدید</TableHead><TableHead>بیننده</TableHead><TableHead>درخواست داده</TableHead><TableHead>کوئری</TableHead><TableHead>صدک ۹۵</TableHead><TableHead>از کش</TableHead><TableHead>خطای داده</TableHead><TableHead>خطای JS</TableHead><TableHead>آخرین بازدید</TableHead></TableRow></TableHeader>
          <TableBody>{data.dashboards.map((d: any) => (
            <TableRow key={d.id} className="cursor-pointer" onClick={() => setDetail(d.id)}>
              <TableCell className="font-medium">{d.title}{d.status !== 'published' && <Badge variant="warning" className="ms-2">پیش‌نویس</Badge>}</TableCell>
              <TableCell numeric>{fa(d.views)}</TableCell><TableCell numeric>{fa(d.viewers)}</TableCell><TableCell numeric>{fa(d.dataRequests)}</TableCell><TableCell numeric>{fa(d.dbQueries)}</TableCell>
              <TableCell className="text-xs">{fmtMs(d.p95Ms)}</TableCell><TableCell className="text-xs">{pct(d.offloadRate)}</TableCell>
              <TableCell className={cn('text-xs', d.queryErrors && 'font-semibold text-destructive')}>{fa(d.queryErrors)}</TableCell>
              <TableCell className={cn('text-xs', d.clientErrors && 'font-semibold text-warning')}>{fa(d.clientErrors)}</TableCell>
              <TableCell className="text-xs text-muted-foreground">{d.lastViewedAt ? relTime(d.lastViewedAt) : '—'}</TableCell>
            </TableRow>
          ))}</TableBody>
        </Table>
      </div>
      <DashboardDetail id={detail} hours={hours} onClose={() => setDetail(null)} />
    </>
  );
}

// ------------------------------------------------------------------ query log
function QueriesTab({ sp, setParam }: { sp: URLSearchParams; setParam: SetParam }) {
  const pg = Number(sp.get('page') || 1);
  const keys = ['status', 'source', 'connectionId', 'dashboardId', 'minMs', 'q', 'requestId', 'runId', 'from', 'to'];
  const qs = new URLSearchParams({ ...Object.fromEntries(keys.map((k) => [k, sp.get(k) || ''])), page: String(pg), size: '40' });
  const { data, loading, error } = useAsync((s) => get(`/monitoring/queries?${qs}`, s), [qs.toString()]);
  const [open, setOpen] = React.useState<number | null>(null);
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
        <Select aria-label="اتصال" value={sp.get('connectionId') || ''} onChange={(e) => setParam('connectionId', e.target.value)} options={[{ value: '', label: 'همه اتصال‌ها' }, ...(data?.connections || []).map((c: any) => ({ value: String(c.id), label: c.name }))]} />
        <Select aria-label="داشبورد" value={sp.get('dashboardId') || ''} onChange={(e) => setParam('dashboardId', e.target.value)} options={[{ value: '', label: 'همه داشبوردها' }, ...(data?.dashboards || []).map((d: any) => ({ value: String(d.id), label: d.title }))]} />
        <Select aria-label="وضعیت" value={sp.get('status') || ''} onChange={(e) => setParam('status', e.target.value)} options={[{ value: '', label: 'همه وضعیت‌ها' }, ...Object.entries(QSTATUS).map(([value, v]) => ({ value, label: v.label }))]} />
        <Select aria-label="منبع" value={sp.get('source') || ''} onChange={(e) => setParam('source', e.target.value)} options={[{ value: '', label: 'همه منابع' }, ...Object.entries(SOURCE_LABELS).map(([value, label]) => ({ value, label }))]} />
        <Select aria-label="حداقل زمان" value={sp.get('minMs') || ''} onChange={(e) => setParam('minMs', e.target.value)} options={[{ value: '', label: 'هر مدت' }, { value: '500', label: 'بیش از ۰٫۵ ثانیه' }, { value: '1000', label: 'بیش از ۱ ثانیه' }, { value: '3000', label: 'بیش از ۳ ثانیه' }, { value: '10000', label: 'بیش از ۱۰ ثانیه' }]} />
        <Input aria-label="جست‌وجو" placeholder="SQL، خطا یا کاربر" defaultValue={sp.get('q') || ''} startAddon={<Search className="size-4" />} onKeyDown={(e) => e.key === 'Enter' && setParam('q', (e.target as HTMLInputElement).value)} />
        <div className="sm:col-span-2"><RangeFilter sp={sp} setParam={setParam} /></div>
      </div>
      <ErrorBox error={error} />
      {loading && !data ? <LoadingBlock rows={6} /> : data && (
        <>
          <p className="text-sm text-muted-foreground">{fa(data.total)} ردیف</p>
          <div className="overflow-x-auto rounded-surface border border-border bg-card">
            <Table>
              <TableHeader><TableRow><TableHead>زمان</TableHead><TableHead>وضعیت</TableHead><TableHead>منبع</TableHead><TableHead>اتصال</TableHead><TableHead>داشبورد / دیتاست</TableHead><TableHead>کاربر</TableHead><TableHead>مدت</TableHead><TableHead>سطر</TableHead></TableRow></TableHeader>
              <TableBody>{data.queries.map((q: any) => (
                <React.Fragment key={q.id}>
                  <TableRow className="cursor-pointer" onClick={() => setOpen(open === q.id ? null : q.id)}>
                    <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{faDateTime(q.ts)}</TableCell>
                    <TableCell><Badge variant={QSTATUS[q.status]?.variant}>{QSTATUS[q.status]?.label || q.status}</Badge></TableCell>
                    <TableCell className="text-xs">{SOURCE_LABELS[q.source] || q.source}</TableCell>
                    <TableCell className="text-xs">{q.connection}</TableCell>
                    <TableCell className="max-w-56 truncate text-xs">{q.dashboard ? <>{q.dashboard} · <code dir="ltr">{q.dataset_key}</code></> : q.pipeline ? `پایپ‌لاین ${q.pipeline}` : q.dataset || '—'}</TableCell>
                    <TableCell dir="ltr" className="text-start text-xs">{q.username || '—'}</TableCell>
                    <TableCell className={cn('text-xs', q.duration_ms >= 3000 && 'font-semibold text-warning')}>{q.status === 'cached' ? '—' : fmtMs(q.duration_ms)}</TableCell>
                    <TableCell numeric className="text-xs">{q.rows != null ? fa(q.rows) : '—'}{q.truncated ? ' (کوتاه‌شده)' : ''}</TableCell>
                  </TableRow>
                  {open === q.id && (
                    <TableRow><TableCell colSpan={8} className="bg-muted/40">
                      <div className="space-y-2">
                        {q.error && <p className="text-sm text-destructive" dir="auto">{q.error}</p>}
                        <SqlBlock sql={q.sql_text} params={q.params} />
                        <p className="text-[11px] text-muted-foreground">کد پیگیری درخواست: <code dir="ltr">{q.request_id || '—'}</code>{q.run_id && <> · <Link className="text-brand" to={`/admin/monitoring/runs/${q.run_id}`}>اجرای #{fa(q.run_id)}</Link></>}</p>
                      </div>
                    </TableCell></TableRow>
                  )}
                </React.Fragment>
              ))}
              {!data.queries.length && <TableRow><TableCell colSpan={8} className="py-10 text-center text-muted-foreground">ردیفی با این فیلتر پیدا نشد</TableCell></TableRow>}
              </TableBody>
            </Table>
          </div>
          {data.total > 40 && <Pagination page={pg} total={Math.ceil(data.total / 40)} onChange={(p) => setParam('page', String(p))} />}
        </>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ errors + trace
function ErrorsTab({ sp, setParam }: { sp: URLSearchParams; setParam: SetParam }) {
  const pg = Number(sp.get('page') || 1);
  const qs = new URLSearchParams({ kind: sp.get('kind') || '', q: sp.get('q') || '', page: String(pg), size: '30' });
  const { data, loading, error } = useAsync((s) => get(`/monitoring/errors?${qs}`, s), [qs.toString()]);
  const [code, setCode] = React.useState('');
  const [trace, setTrace] = React.useState<any>(null);
  const [traceErr, setTraceErr] = React.useState<any>(null);
  const [open, setOpen] = React.useState<number | null>(null);
  const runTrace = async () => { setTraceErr(null); setTrace(null); try { setTrace(await get(`/monitoring/trace/${encodeURIComponent(code.trim())}`)); } catch (e) { setTraceErr(e); } };
  return (
    <div className="space-y-6">
      <SectionCard title="ردیابی با کد پیگیری" description="کدی را که کاربر کنار پیام خطا دیده وارد کنید تا همه کوئری‌ها و خطاهای همان درخواست نمایش داده شوند.">
        <div className="flex gap-2"><div className="flex-1"><Input dir="ltr" placeholder="مثلاً d3d3109e2420" value={code} onChange={(e) => setCode(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && runTrace()} aria-label="کد پیگیری" /></div><Button onClick={runTrace} disabled={!code.trim()}><Search className="size-4" />ردیابی</Button></div>
        <ErrorBox error={traceErr} className="mt-3" />
        {trace && (
          <div className="mt-4 space-y-3">
            {!trace.found && <p className="text-sm text-muted-foreground">برای این کد کوئری یا خطایی ثبت نشده است (ممکن است درخواست موفق بوده و به پایگاه داده نرسیده باشد).</p>}
            {trace.errors.map((e: any) => <div key={e.id} className="rounded-control border border-destructive/40 p-3"><p className="text-sm text-destructive" dir="auto">{e.message}</p><p className="text-xs text-muted-foreground" dir="ltr">{e.method} {e.path} → {e.status} · {e.username}</p>{e.stack && <pre dir="ltr" className="mt-2 max-h-40 overflow-auto rounded bg-muted p-2 text-start font-mono text-[11px]">{e.stack}</pre>}</div>)}
            {trace.queries.map((q: any) => <div key={q.id} className="rounded-control border border-border p-3"><p className="flex flex-wrap gap-x-3 text-xs"><Badge variant={QSTATUS[q.status]?.variant}>{QSTATUS[q.status]?.label}</Badge>{q.connection} · {SOURCE_LABELS[q.source] || q.source} · {fmtMs(q.duration_ms)} · {q.username}{q.dashboard && ` · داشبورد ${q.dashboard} (${q.dataset_key})`}</p>{q.error && <p className="mt-1 text-sm text-destructive" dir="auto">{q.error}</p>}<div className="mt-2"><SqlBlock sql={q.sql_text} params={q.params} /></div></div>)}
          </div>
        )}
      </SectionCard>
      <div className="flex flex-wrap gap-3">
        <div className="w-48"><Select aria-label="نوع خطا" value={sp.get('kind') || ''} onChange={(e) => setParam('kind', e.target.value)} options={[{ value: '', label: 'همه خطاها' }, { value: 'server', label: 'خطای سرور' }, { value: 'dashboard', label: 'خطای جاوااسکریپت داشبورد' }]} /></div>
        <div className="min-w-56 flex-1"><Input aria-label="جست‌وجو" placeholder="متن خطا، مسیر یا کاربر" defaultValue={sp.get('q') || ''} startAddon={<Search className="size-4" />} onKeyDown={(e) => e.key === 'Enter' && setParam('q', (e.target as HTMLInputElement).value)} /></div>
      </div>
      <ErrorBox error={error} />
      {loading && !data ? <LoadingBlock rows={5} /> : data && (
        <>
          <ul className="divide-y divide-border rounded-surface border border-border bg-card">
            {data.errors.map((e: any) => (
              <li key={e.id} className="p-3">
                <button type="button" className="flex w-full flex-wrap items-center gap-3 text-start" onClick={() => setOpen(open === e.id ? null : e.id)}>
                  <Badge variant={e.kind === 'server' ? 'destructive' : 'warning'}>{e.kind === 'server' ? 'سرور' : 'داشبورد'}</Badge>
                  <span className="min-w-0 flex-1 truncate text-sm" dir="auto">{e.message}</span>
                  {e.dashboard && <span className="text-xs text-muted-foreground">{e.dashboard}</span>}
                  <span dir="ltr" className="text-xs text-muted-foreground">{e.username || '—'}</span>
                  <span className="text-xs text-muted-foreground">{faDateTime(e.ts)}</span>
                </button>
                {open === e.id && (
                  <div className="mt-2 space-y-2 ps-2 text-xs">
                    <p className="text-muted-foreground" dir="ltr">{e.method} {e.path} {e.status ? `→ ${e.status}` : ''} · request {e.request_id || '-'} · ip {e.ip || '-'}</p>
                    {e.details && <pre dir="ltr" className="overflow-auto rounded bg-muted p-2 text-start font-mono text-[11px]">{JSON.stringify(e.details, null, 2)}</pre>}
                    {e.stack && <pre dir="ltr" className="max-h-60 overflow-auto rounded bg-muted p-2 text-start font-mono text-[11px]">{e.stack}</pre>}
                  </div>
                )}
              </li>
            ))}
            {!data.errors.length && <li className="p-8 text-center text-sm text-muted-foreground">خطایی ثبت نشده است</li>}
          </ul>
          {data.total > 30 && <Pagination page={pg} total={Math.ceil(data.total / 30)} onChange={(p) => setParam('page', String(p))} />}
        </>
      )}
    </div>
  );
}

export default function MonitoringPage() {
  const [sp, setSp] = useSearchParams();
  const tab = sp.get('tab') || 'overview';
  const hours = sp.get('hours') || '24';
  const setParam: SetParam = (k, v = '') => { const n = new URLSearchParams(sp); const entries = typeof k === 'string' ? { [k]: v } : k; for (const [kk, vv] of Object.entries(entries)) { if (vv) n.set(kk, vv); else n.delete(kk); } if (typeof k !== 'string' || k !== 'page') n.delete('page'); setSp(n); };
  const go = (t: string, params: Record<string, string> = {}) => setSp({ tab: t, hours, ...params });
  return (
    <>
      <PageHeader title="مانیتورینگ و عیب‌یابی" description="وضعیت پایپ‌لاین‌ها، سلامت و بار پایگاه‌های داده، عملکرد داشبوردها و لاگ کامل کوئری‌ها و خطاها."
        actions={['overview', 'databases', 'dashboards'].includes(tab) && <div className="w-44"><Select aria-label="بازه زمانی" value={hours} onChange={(e) => setParam('hours', e.target.value)} options={WINDOWS} /></div>} />
      <Tabs defaultValue="overview" value={tab} onValueChange={(t) => setSp({ tab: t, hours })} variant="underline">
        <div className="mb-6 -mx-4 overflow-x-auto px-4 lg:mx-0 lg:px-0">
        <TabsList className="w-max">
          <TabsTrigger value="overview"><Activity className="me-1.5 inline size-4" />نمای کلی</TabsTrigger>
          <TabsTrigger value="runs"><Workflow className="me-1.5 inline size-4" />پایپ‌لاین‌ها</TabsTrigger>
          <TabsTrigger value="databases"><Database className="me-1.5 inline size-4" />پایگاه‌های داده</TabsTrigger>
          <TabsTrigger value="dashboards"><LayoutGrid className="me-1.5 inline size-4" />داشبوردها</TabsTrigger>
          <TabsTrigger value="queries"><Zap className="me-1.5 inline size-4" />لاگ کوئری‌ها</TabsTrigger>
          <TabsTrigger value="errors"><Bug className="me-1.5 inline size-4" />خطاها و ردیابی</TabsTrigger>
        </TabsList>
        </div>
        <TabsContent value="overview">{tab === 'overview' && <OverviewTab hours={hours} go={go} />}</TabsContent>
        <TabsContent value="runs">{tab === 'runs' && <RunsTab sp={sp} setParam={setParam} />}</TabsContent>
        <TabsContent value="databases">{tab === 'databases' && <DatabasesTab hours={hours} />}</TabsContent>
        <TabsContent value="dashboards">{tab === 'dashboards' && <DashboardsTab hours={hours} />}</TabsContent>
        <TabsContent value="queries">{tab === 'queries' && <QueriesTab sp={sp} setParam={setParam} />}</TabsContent>
        <TabsContent value="errors">{tab === 'errors' && <ErrorsTab sp={sp} setParam={setParam} />}</TabsContent>
      </Tabs>
    </>
  );
}
