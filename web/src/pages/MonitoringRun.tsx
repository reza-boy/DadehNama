import * as React from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowRight, Download, RotateCw, AlertTriangle, XCircle, Info, Bug, CheckCircle2, Loader2, FileJson, Copy } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { get, post } from '@/lib/api';
import { cn, fa } from '@/lib/utils';
import { faDateTime } from '@/lib/format';
import { RUN_STATUS, STEP_LABELS, TRIGGER_LABELS } from '@/lib/labels';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/components/ui/toast';
import { PageHeader, SectionCard, ErrorBox, LoadingBlock } from '@/components/app/common';

export const STAGE_LABELS: Record<string, string> = { run: 'اجرا', extract: 'استخراج', transform: 'تبدیل', load: 'بارگذاری', finalize: 'نهایی‌سازی' };
const LEVEL = {
  error: { icon: XCircle, cls: 'text-destructive', row: 'bg-destructive/8 border-s-2 border-destructive' },
  warn: { icon: AlertTriangle, cls: 'text-warning', row: 'bg-warning/8 border-s-2 border-warning' },
  info: { icon: Info, cls: 'text-muted-foreground', row: '' },
  debug: { icon: Bug, cls: 'text-muted-foreground/60', row: '' },
} as const;

export const fmtMs = (ms?: number | null) => (ms == null ? '—' : ms < 1000 ? `${fa(ms)} میلی‌ثانیه` : `${fa((ms / 1000).toFixed(1)).replace('.', '٫')} ثانیه`);

/** One event's structured data, readable but complete. */
function EventData({ data }: { data: any }) {
  if (!data) return null;
  const { stack, query, sql, config, ...rest } = data;
  const q = query || sql;
  return (
    <div className="mt-1.5 min-w-0 space-y-1.5">
      {Object.keys(rest).length > 0 && (
        <dl className="flex min-w-0 flex-wrap gap-x-4 gap-y-0.5 text-xs" dir="auto">
          {Object.entries(rest).filter(([, v]) => v !== undefined && v !== null && !(Array.isArray(v) && !v.length)).map(([k, v]) => (
            <div key={k} className="flex min-w-0 max-w-full gap-1"><dt className="shrink-0 text-muted-foreground" dir="ltr">{k}:</dt><dd dir="auto" className="min-w-0 break-all font-mono">{typeof v === 'object' ? JSON.stringify(v) : String(v)}</dd></div>
          ))}
        </dl>
      )}
      {config && <pre dir="ltr" className="max-w-full overflow-x-auto whitespace-pre-wrap break-all rounded bg-muted px-2 py-1 text-start font-mono text-[11px]">{JSON.stringify(config)}</pre>}
      {q && <pre dir="ltr" className="max-w-full overflow-x-auto whitespace-pre-wrap break-all rounded bg-muted px-2 py-1 text-start font-mono text-[11px]">{q}</pre>}
      {stack && <details><summary className="cursor-pointer text-xs text-muted-foreground">Stack trace</summary><pre dir="ltr" className="mt-1 overflow-x-auto rounded bg-muted px-2 py-1 text-start font-mono text-[11px]">{stack}</pre></details>}
    </div>
  );
}

export default function MonitoringRunPage() {
  const { id } = useParams();
  const { can } = useAuth();
  const { toast } = useToast();
  const [data, setData] = React.useState<any>(null);
  const [error, setError] = React.useState<any>(null);
  const [level, setLevel] = React.useState<'all' | 'info' | 'warn' | 'error'>('all');
  const [showDebug, setShowDebug] = React.useState(false);
  const bottom = React.useRef<HTMLDivElement>(null);

  const load = React.useCallback(() => get(`/monitoring/runs/${id}`).then(setData).catch(setError), [id]);
  React.useEffect(() => { load(); }, [load]);

  // Live tail while the run is in progress.
  React.useEffect(() => {
    if (data?.run.status !== 'running') return;
    const t = setInterval(async () => {
      const after = data.events.length ? data.events[data.events.length - 1].id : 0;
      const r = await get(`/monitoring/runs/${id}/events?after=${after}`).catch(() => null);
      if (!r) return;
      if (r.events.length) setData((d: any) => ({ ...d, events: [...d.events, ...r.events] }));
      if (r.status !== 'running') load();
    }, 1500);
    return () => clearInterval(t);
  }, [data, id, load]);

  if (error) return <ErrorBox error={error} />;
  if (!data) return <LoadingBlock rows={6} />;
  const r = data.run;
  const st = RUN_STATUS[r.status] || { label: r.status, variant: 'secondary' };
  const start = data.events[0] ? new Date(data.events[0].ts).getTime() : 0;
  const events = data.events.filter((e: any) => (showDebug || e.level !== 'debug') && (level === 'all' || e.level === level || (level === 'info' && e.level !== 'debug')));
  const counts = { warn: data.events.filter((e: any) => e.level === 'warn').length, error: data.events.filter((e: any) => e.level === 'error').length };

  return (
    <>
      <PageHeader
        back={<Link to="/admin/monitoring?tab=runs" className="mb-2 flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowRight className="size-4" />اجراهای پایپ‌لاین</Link>}
        title={<span className="flex flex-wrap items-center gap-3">اجرای #{fa(r.id)} · {r.pipeline}<Badge variant={st.variant}>{r.status === 'running' && <Loader2 className="me-1 size-3 animate-spin" />}{st.label}</Badge></span>}
        description={`${TRIGGER_LABELS[r.trigger] || r.trigger}${r.triggeredBy ? ` توسط ${r.triggeredBy}` : ''} · تلاش ${fa(r.attempt)} · شروع ${faDateTime(r.startedAt)} · مدت ${fmtMs(r.durationMs)}`}
        actions={<>
          <Button variant="outline" onClick={() => (location.href = `/api/monitoring/runs/${r.id}/download`)}><Download className="size-4" />دانلود لاگ</Button>
          <Button variant="ghost" onClick={() => (location.href = `/api/monitoring/runs/${r.id}/download?format=json`)}><FileJson className="size-4" />JSON</Button>
          {can('etl.run') && r.status !== 'running' && <Button onClick={async () => {
            try { const x = await post(`/etl/pipelines/${r.pipelineId}/run`); toast({ title: 'اجرای جدید شروع شد' }); location.href = `/admin/monitoring/runs/${x.runId}`; } catch (e: any) { toast({ title: 'اجرا ممکن نشد', description: e.message, variant: 'error' }); }
          }}><RotateCw className="size-4" />اجرای دوباره</Button>}
          <Button variant="ghost" onClick={() => (location.href = `/etl/${r.pipelineId}`)}>ویرایش پایپ‌لاین</Button>
        </>}
      />

      {r.status === 'failed' && (
        <div className="mb-6 rounded-surface border border-destructive/40 bg-destructive/8 p-4">
          <p className="flex items-center gap-2 font-semibold text-destructive"><XCircle className="size-5" />
            خطا در مرحله «{STAGE_LABELS[r.errorStage] || r.errorStage}»{r.errorStep != null && ` — گام ${fa(r.errorStep + 1)} (${STEP_LABELS[r.definition?.steps?.[r.errorStep]?.type]?.label || r.definition?.steps?.[r.errorStep]?.type || ''})`}
          </p>
          <p className="mt-2 text-sm" dir="auto">{r.error}</p>
          {data.queries.some((q: any) => q.status === 'error') && <p className="mt-2 text-xs text-muted-foreground">کوئری دقیقی که خطا داد در بخش «کوئری‌های این اجرا» پایین صفحه آمده است.</p>}
        </div>
      )}

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {[
          ['سطر استخراج‌شده', r.rowsExtracted != null ? fa(r.rowsExtracted) : '—'],
          ['سطر بارگذاری‌شده', r.rowsLoaded != null ? fa(r.rowsLoaded) : '—'],
          ['مدت اجرا', fmtMs(r.durationMs)],
          ['هشدار', fa(counts.warn)],
          ['خطا', fa(counts.error)],
        ].map(([l, v]) => (
          <div key={l} className="rounded-surface border border-border bg-card p-4"><p className="text-xs text-muted-foreground">{l}</p><p className="mt-1 text-xl font-bold">{v}</p></div>
        ))}
      </div>

      <div className="grid min-w-0 grid-cols-1 gap-6 2xl:grid-cols-[minmax(0,1fr)_400px]">
        <SectionCard title="لاگ رویدادها" description={r.status === 'running' ? 'در حال اجرا — لاگ به‌صورت زنده به‌روز می‌شود' : `${fa(data.events.length)} رویداد`}
          actions={<div className="flex flex-wrap items-center gap-1">
            {(['all', 'info', 'warn', 'error'] as const).map((l) => (
              <button key={l} type="button" onClick={() => setLevel(l)} className={cn('min-h-9 rounded-control px-3 text-xs', level === l ? 'bg-accent font-medium' : 'text-muted-foreground hover:bg-accent/60')}>
                {{ all: 'همه', info: 'اطلاعات', warn: `هشدار (${fa(counts.warn)})`, error: `خطا (${fa(counts.error)})` }[l]}
              </button>
            ))}
            <label className="ms-2 flex items-center gap-1 text-xs text-muted-foreground"><input type="checkbox" checked={showDebug} onChange={(e) => setShowDebug(e.target.checked)} />جزئیات گام‌ها</label>
            <Button size="sm" variant="ghost" aria-label="کپی لاگ" onClick={() => { navigator.clipboard?.writeText(data.events.map((e: any) => `${e.ts} ${e.level} [${e.stage}${e.step != null ? ` #${e.step + 1}` : ''}] ${e.message}${e.data ? ' ' + JSON.stringify(e.data) : ''}`).join('\n')); toast({ title: 'لاگ کپی شد' }); }}><Copy className="size-4" /></Button>
          </div>}>
          <ol className="space-y-1">
            {events.map((e: any) => {
              const L = LEVEL[e.level as keyof typeof LEVEL] || LEVEL.info;
              return (
                <li key={e.id} className={cn('min-w-0 rounded-control px-3 py-2', L.row)}>
                  <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
                    <L.icon className={cn('mt-1 size-4 shrink-0', L.cls)} />
                    <span dir="ltr" className="w-20 shrink-0 pt-0.5 font-mono text-[11px] text-muted-foreground" title={e.ts}>+{fa(((new Date(e.ts).getTime() - start) / 1000).toFixed(3))}s</span>
                    <Badge variant="secondary" className="shrink-0">{STAGE_LABELS[e.stage] || e.stage}{e.step != null && ` · گام ${fa(e.step + 1)}`}</Badge>
                    <span className="min-w-0 flex-1 text-sm" dir="auto">{e.message}</span>
                  </div>
                  <div className="min-w-0 ps-7"><EventData data={e.data} /></div>
                </li>
              );
            })}
            {r.status === 'running' && <li className="flex items-center gap-2 px-3 py-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />در انتظار رویدادهای بعدی…</li>}
          </ol>
          <div ref={bottom} />
        </SectionCard>

        <div className="space-y-6">
          <SectionCard title="مراحل و گام‌ها">
            <ol className="space-y-2 text-sm">
              {['extract', ...((r.definition?.steps || []).map((_: any, i: number) => `step-${i}`)), 'load'].map((k) => {
                if (k === 'extract' || k === 'load') {
                  const failedHere = r.status === 'failed' && r.errorStage === k;
                  const doneHere = data.events.some((e: any) => e.stage === k && /کامل|استخراج شد/.test(e.message));
                  return <li key={k} className="flex items-center gap-2">{failedHere ? <XCircle className="size-4 text-destructive" /> : doneHere ? <CheckCircle2 className="size-4 text-success" /> : <span className="size-4 rounded-full border border-border" />}{STAGE_LABELS[k]}</li>;
                }
                const i = Number(k.split('-')[1]);
                const step = r.definition.steps[i];
                const stat = r.stepStats.find((s: any) => s.index === i) || data.events.filter((e: any) => e.step === i && e.data?.rowsOut != null).map((e: any) => e.data)[0];
                const failedHere = r.status === 'failed' && r.errorStep === i;
                return (
                  <li key={k} className={cn('flex items-center gap-2 ps-4', step.disabled && 'opacity-50')}>
                    {failedHere ? <XCircle className="size-4 text-destructive" /> : stat ? <CheckCircle2 className="size-4 text-success" /> : <span className="size-4 rounded-full border border-border" />}
                    <span className="flex-1">{fa(i + 1)}. {STEP_LABELS[step.type]?.label || step.type}{step.disabled && ' (غیرفعال)'}</span>
                    {stat && <span className="text-xs text-muted-foreground">{fa(stat.rowsIn)} ← {fa(stat.rowsOut)} · {fmtMs(stat.ms)}</span>}
                  </li>
                );
              })}
            </ol>
          </SectionCard>
          {data.queries.length > 0 && (
            <SectionCard title={`کوئری‌های این اجرا (${fa(data.queries.length)})`}>
              <ul className="space-y-3">
                {data.queries.map((q: any) => (
                  <li key={q.id} className={cn('rounded-control border p-2', q.status === 'error' ? 'border-destructive/50' : 'border-border')}>
                    <p className="flex flex-wrap gap-x-3 text-xs"><Badge variant={q.status === 'error' ? 'destructive' : 'success'}>{q.status === 'error' ? 'خطا' : 'موفق'}</Badge>{q.connection} · {fmtMs(q.durationMs)} · {q.rows != null ? `${fa(q.rows)} سطر` : ''}</p>
                    {q.error && <p className="mt-1 text-xs text-destructive" dir="auto">{q.error}</p>}
                    {q.sql && <pre dir="ltr" className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap rounded bg-muted p-2 text-start font-mono text-[11px]">{q.sql}</pre>}
                    {q.params && <p dir="ltr" className="mt-1 text-start font-mono text-[11px] text-muted-foreground">params: {JSON.stringify(q.params)}</p>}
                  </li>
                ))}
              </ul>
            </SectionCard>
          )}
          {data.previous.length > 0 && (
            <SectionCard title="اجراهای قبلی همین پایپ‌لاین">
              <ul className="space-y-2 text-sm">
                {data.previous.map((p: any) => (
                  <li key={p.id} className="flex items-center gap-2">
                    <Badge variant={RUN_STATUS[p.status]?.variant}>{RUN_STATUS[p.status]?.label}</Badge>
                    <Link to={`/admin/monitoring/runs/${p.id}`} className="flex-1 hover:text-brand">#{fa(p.id)} · {faDateTime(p.startedAt)}</Link>
                    <span className="text-xs text-muted-foreground">{fmtMs(p.durationMs)}</span>
                  </li>
                ))}
              </ul>
            </SectionCard>
          )}
          <SectionCard title="تعریف اجراشده" description="نسخه‌ای از تنظیمات پایپ‌لاین که در این اجرا استفاده شد">
            <pre dir="ltr" className="max-h-80 overflow-auto rounded bg-muted p-3 text-start font-mono text-[11px]">{JSON.stringify(r.definition, null, 2)}</pre>
          </SectionCard>
        </div>
      </div>
    </>
  );
}
