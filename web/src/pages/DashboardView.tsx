import * as React from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ArrowRight, RefreshCw, Maximize2, Minimize2, Settings2, Sun, Moon, FilterX, Timer, MessageSquare } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { accentTone } from '@/lib/branding';
import { DiscussionPanel, InsightBanner, useDiscussion } from '@/components/app/discussion';
import { get, post } from '@/lib/api';
import { cn, fa } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { MultiSelect } from '@/components/ui/multi-select';
import { useToast } from '@/components/ui/toast';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorBox } from '@/components/app/common';
import { IsoDatePicker, IsoDateRangePicker, JalaliPeriodInput } from '@/components/app/jalali-inputs';

type FilterDef = {
  key: string; type: 'select' | 'multiselect' | 'text' | 'number' | 'date' | 'daterange' | 'jalali_year' | 'jalali_quarter' | 'jalali_month'; label: string; default: any;
  options: { value: any; label: string }[] | null; optionsFrom: { dataset: string; value: string; label: string } | null;
};
type View = { url: string; dashboard: { id: number; title: string; version: number; status: string; refreshInterval: number; access: string }; manifest: { filters: FilterDef[]; datasets: any[] } };

const initialFilters = (defs: FilterDef[]) => Object.fromEntries(defs.map((f) => [f.key, f.default ?? null]));

/** Expand daterange filters into <key>_from / <key>_to parameters for datasets. */
function toParams(values: Record<string, any>, defs: FilterDef[]) {
  const out: Record<string, any> = {};
  for (const f of defs) {
    const v = values[f.key];
    if (f.type === 'daterange') { out[`${f.key}_from`] = v?.from || null; out[`${f.key}_to`] = v?.to || null; }
    out[f.key] = v === '' ? null : v;
  }
  return out;
}

function FilterControl({ def, value, onChange, options }: { def: FilterDef; value: any; onChange: (v: any) => void; options: { value: string; label: string }[] }) {
  const [text, setText] = React.useState(value ?? '');
  React.useEffect(() => setText(value ?? ''), [value]);
  React.useEffect(() => {
    if (def.type !== 'text' && def.type !== 'number') return;
    const t = setTimeout(() => { if ((text || null) !== (value ?? null)) onChange(text === '' ? null : def.type === 'number' ? Number(text) : text); }, 500);
    return () => clearTimeout(t);
  }, [text]); // eslint-disable-line react-hooks/exhaustive-deps
  const label = <span className="text-xs text-muted-foreground">{def.label}</span>;
  switch (def.type) {
    case 'select':
      return <label className="flex min-w-40 flex-col gap-1">{label}<Select value={value ?? ''} onChange={(e) => onChange(e.target.value || null)} options={[{ value: '', label: 'همه' }, ...options]} /></label>;
    case 'multiselect':
      return <div className="flex min-w-56 flex-col gap-1">{label}<MultiSelect options={options} value={value || []} onChange={(v) => onChange(v.length ? v : null)} placeholder="همه" /></div>;
    case 'date':
      return <div className="flex w-56 flex-col gap-1">{label}<IsoDatePicker value={value} onChange={onChange} placeholder="همه تاریخ‌ها" /></div>;
    case 'daterange':
      return <div className="flex w-72 flex-col gap-1">{label}<IsoDateRangePicker from={value?.from} to={value?.to} onChange={(r) => onChange(r.from ? r : null)} /></div>;
    case 'jalali_year':
    case 'jalali_quarter':
    case 'jalali_month':
      return <div className="flex flex-col gap-1">{label}<JalaliPeriodInput type={def.type} value={value} onChange={onChange} ariaLabel={def.label} /></div>;
    default:
      return <label className="flex min-w-40 flex-col gap-1">{label}<Input type={def.type === 'number' ? 'number' : 'text'} dir={def.type === 'number' ? 'ltr' : undefined} value={text} onChange={(e) => setText(e.target.value)} /></label>;
  }
}

export default function DashboardViewPage() {
  const { id } = useParams();
  const [sp] = useSearchParams();
  const kiosk = sp.get('kiosk') === '1';
  const embed = sp.get('embed') === '1'; // inside the studio preview: no navigation chrome
  const [discussOpen, setDiscussOpen] = React.useState(sp.get('discuss') === '1');
  const discussion = useDiscussion(embed ? undefined : id);
  const previewVersion = sp.get('version');
  const { theme, setTheme, appName, branding } = useAuth();
  const accent = accentTone(branding.accent, theme).brand;
  const { me } = useAuth();
  const { toast } = useToast();
  const frame = React.useRef<HTMLIFrameElement>(null);
  const shell = React.useRef<HTMLDivElement>(null);
  const [view, setView] = React.useState<View | null>(null);
  const [error, setError] = React.useState<Error | null>(null);
  const [filters, setFilters] = React.useState<Record<string, any>>({});
  const [options, setOptions] = React.useState<Record<string, { value: string; label: string }[]>>({});
  const [fullscreen, setFullscreen] = React.useState(false);
  const [loaded, setLoaded] = React.useState(false);
  const [lastRefresh, setLastRefresh] = React.useState(Date.now());
  const filtersRef = React.useRef(filters);
  filtersRef.current = filters;

  React.useEffect(() => {
    setView(null);
    setLoaded(false);
    get<View>(`/dashboards/${id}/view${previewVersion ? `?version=${previewVersion}` : ''}`)
      .then((v) => { setView(v); setFilters(initialFilters(v.manifest.filters)); document.title = `${v.dashboard.title} | ${appName}`; })
      .catch(setError);
  }, [id, previewVersion]);

  // Options for select filters: static list or a bound dataset.
  React.useEffect(() => {
    if (!view) return;
    for (const f of view.manifest.filters) {
      if (f.options) setOptions((o) => ({ ...o, [f.key]: f.options!.map((x) => ({ value: String(x.value), label: x.label })) }));
      else if (f.optionsFrom) {
        post(`/dashboards/${id}/data`, { key: f.optionsFrom.dataset, params: {} })
          .then((r) => setOptions((o) => ({ ...o, [f.key]: r.rows.map((row: any) => ({ value: String(row[f.optionsFrom!.value]), label: String(row[f.optionsFrom!.label] ?? row[f.optionsFrom!.value]) })) })))
          .catch(() => {});
      }
    }
  }, [view, id]);

  const send = React.useCallback((msg: object) => frame.current?.contentWindow?.postMessage({ prism: 1, ...msg }, '*'), []);

  // The bridge: the sandboxed dashboard can only reach data through these messages.
  React.useEffect(() => {
    if (!view) return;
    const onMessage = async (ev: MessageEvent) => {
      if (ev.source !== frame.current?.contentWindow) return; // only our iframe (its origin is opaque)
      const m = ev.data;
      if (!m || m.prism !== 1) return;
      if (m.type === 'ready') {
        setLoaded(true);
        send({ type: 'init', payload: {
          user: { fullName: me?.fullName, username: me?.username, department: me?.department },
          theme, accent, locale: 'fa', filters: toParams(filtersRef.current, view.manifest.filters), manifest: view.manifest, dashboard: view.dashboard,
        } });
      } else if (m.type === 'request' && m.method === 'data') {
        try {
          const params = m.args?.params && typeof m.args.params === 'object' ? m.args.params : {};
          const result = await post(`/dashboards/${id}/data`, { key: String(m.args?.key || ''), params });
          send({ type: 'response', id: m.id, ok: true, result });
        } catch (e: any) {
          send({ type: 'response', id: m.id, ok: false, error: e.message });
        }
      } else if (m.type === 'setFilter' && m.payload?.key && view.manifest.filters.some((f) => f.key === m.payload.key)) {
        setFilters((f) => ({ ...f, [m.payload.key]: m.payload.value ?? null }));
      } else if (m.type === 'clientError' && m.payload) {
        // JavaScript error inside the dashboard: record it for monitoring (never blocks the viewer).
        const p = m.payload;
        post('/monitoring/client-errors', { dashboardId: Number(id), version: view.dashboard.version, type: String(p.type || 'error'), message: String(p.message || '').slice(0, 1000),
          source: p.source ? String(p.source).slice(0, 300) : null, line: Number(p.line) || null, column: Number(p.column) || null, stack: p.stack ? String(p.stack).slice(0, 6000) : null }).catch(() => {});
      } else if (m.type === 'notify' && typeof m.payload?.message === 'string') {
        toast({ title: m.payload.message.slice(0, 200), variant: m.payload.level === 'error' ? 'error' : m.payload.level === 'success' ? 'success' : 'default' });
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [view, id, me, theme, send, toast]);

  // Push filter / theme changes into the dashboard.
  const firstFilters = React.useRef(true);
  React.useEffect(() => {
    if (firstFilters.current) { firstFilters.current = false; return; }
    if (view && loaded) send({ type: 'filters', payload: toParams(filters, view.manifest.filters) });
  }, [filters]); // eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(() => { if (loaded) { send({ type: 'theme', payload: theme }); send({ type: 'accent', payload: accent }); } }, [theme, accent, loaded, send]);

  const refresh = React.useCallback(() => { send({ type: 'refresh' }); setLastRefresh(Date.now()); }, [send]);
  React.useEffect(() => {
    const sec = view?.dashboard.refreshInterval || 0;
    if (!sec || !loaded) return;
    const t = setInterval(refresh, Math.max(30, sec) * 1000);
    return () => clearInterval(t);
  }, [view, loaded, refresh]);

  React.useEffect(() => {
    const on = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', on);
    return () => document.removeEventListener('fullscreenchange', on);
  }, []);

  if (error) return <div className="mx-auto max-w-xl p-10"><ErrorBox error={error} /><Link to="/dashboards" className="mt-4 inline-block text-sm text-brand">بازگشت به داشبوردها</Link></div>;

  const defs = view?.manifest.filters || [];
  const hasActive = defs.some((f) => JSON.stringify(filters[f.key] ?? null) !== JSON.stringify(f.default ?? null));

  return (
    <div ref={shell} className="flex h-dvh flex-col bg-background">
      {!kiosk && (
        <header className="border-b border-border bg-card/60 px-4 py-3">
          <div className="flex flex-wrap items-center gap-3">
            {!embed && <Button variant="ghost" size="icon" aria-label="بازگشت به داشبوردها" onClick={() => history.length > 1 ? history.back() : (location.href = '/dashboards')}><ArrowRight className="size-5" /></Button>}
            <div className="min-w-0 flex-1">
              {view ? (
                <div className="flex flex-wrap items-center gap-x-3">
                  <h1 className="truncate text-lg font-semibold">{view.dashboard.title}</h1>
                  {view.dashboard.status !== 'published' && !embed && <Badge variant="warning">پیش‌نویس</Badge>}
                  {previewVersion && !embed && <Badge variant="brand">پیش‌نمایش نسخه {fa(previewVersion)}</Badge>}
                </div>
              ) : <Skeleton className="h-7 w-64" />}
            </div>
            {!!view?.dashboard.refreshInterval && (
              <span className="hidden items-center gap-1 text-xs text-muted-foreground md:flex" title="به‌روزرسانی خودکار">
                <Timer className="size-3.5" />هر {fa(Math.round(Math.max(30, view.dashboard.refreshInterval) / 60) || 1)} دقیقه
              </span>
            )}
            <Button variant="ghost" size="icon" aria-label="به‌روزرسانی داده‌ها" title={`آخرین به‌روزرسانی ${new Date(lastRefresh).toLocaleTimeString('fa-IR')}`} onClick={refresh}><RefreshCw className="size-5" strokeWidth={1.5} /></Button>
            <Button variant="ghost" size="icon" aria-label={theme === 'dark' ? 'حالت روشن' : 'حالت تیره'} onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>{theme === 'dark' ? <Sun className="size-5" strokeWidth={1.5} /> : <Moon className="size-5" strokeWidth={1.5} />}</Button>
            <Button variant="ghost" size="icon" aria-label={fullscreen ? 'خروج از تمام‌صفحه' : 'تمام‌صفحه'} onClick={() => (document.fullscreenElement ? document.exitFullscreen() : shell.current?.requestFullscreen())}>
              {fullscreen ? <Minimize2 className="size-5" strokeWidth={1.5} /> : <Maximize2 className="size-5" strokeWidth={1.5} />}
            </Button>
            {!embed && view && (
              <Button variant={discussOpen ? 'secondary' : 'ghost'} size="sm" aria-pressed={discussOpen} onClick={() => setDiscussOpen((o) => !o)}>
                <MessageSquare className="size-4" />گفت‌وگو
                {!!discussion.data && (discussion.data.insights.length + discussion.data.comments.length) > 0 && <span className="tabular-nums text-xs text-muted-foreground">{fa(discussion.data.insights.length + discussion.data.comments.length)}</span>}
                {!!discussion.data?.pending && <span className="size-2 rounded-full bg-warning" aria-label="نظر در انتظار تایید" />}
              </Button>
            )}
            {view?.dashboard.access === 'edit' && !embed && <Button variant="secondary" size="sm" onClick={() => (location.href = `/dashboards/${id}`)}><Settings2 className="size-4" />مدیریت</Button>}
          </div>
          {defs.length > 0 && (
            <div className="mt-3 flex flex-wrap items-end gap-3" role="group" aria-label="فیلترها">
              {defs.map((f) => (
                <FilterControl key={f.key} def={f} value={filters[f.key]} options={options[f.key] || []} onChange={(v) => setFilters((s) => ({ ...s, [f.key]: v }))} />
              ))}
              {hasActive && <Button variant="ghost" size="sm" className="h-10" onClick={() => setFilters(initialFilters(defs))}><FilterX className="size-4" />حذف فیلترها</Button>}
            </div>
          )}
        </header>
      )}
      {!embed && <InsightBanner data={discussion.data} onOpen={() => setDiscussOpen(true)} />}
      <div className="relative flex min-h-0 flex-1">
      <div className="relative flex-1">
        {!loaded && <div className="absolute inset-0 grid grid-cols-4 gap-4 p-5" aria-busy="true" aria-label="در حال بارگذاری داشبورد">
          {[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-28" />)}<Skeleton className="col-span-3 h-72" /><Skeleton className="h-72" />
        </div>}
        {view && (
          <iframe
            ref={frame}
            title={view.dashboard.title}
            src={view.url}
            sandbox="allow-scripts allow-modals allow-downloads"
            referrerPolicy="no-referrer"
            onLoad={() => setTimeout(() => setLoaded(true), 1500) /* dashboards without the SDK never send 'ready' */}
            className={cn('absolute inset-0 size-full border-0 bg-background transition-opacity duration-(--motion)', loaded ? 'opacity-100' : 'opacity-0')}
          />
        )}
      </div>
      {discussOpen && !embed && <div className="absolute inset-0 z-20 sm:static sm:inset-auto"><DiscussionPanel dashboardId={id!} data={discussion.data} reload={discussion.reload} onClose={() => setDiscussOpen(false)} /></div>}
      </div>
    </div>
  );
}
