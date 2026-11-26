import * as React from 'react';
import { AlertCircle, Plus, Trash2, Users, Shield, Globe, FolderTree } from 'lucide-react';
import { cn, fa } from '@/lib/utils';
import { get } from '@/lib/api';
import { cellText } from '@/lib/format';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

export function PageHeader({ title, description, actions, back }: { title: React.ReactNode; description?: React.ReactNode; actions?: React.ReactNode; back?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0 space-y-1">
        {back}
        <h1 className="font-display text-2xl">{title}</h1>
        {description && <p className="max-w-3xl text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/** Load data with loading / error state; `reload()` refetches. */
export function useAsync<T>(fn: (signal: AbortSignal) => Promise<T>, deps: React.DependencyList = []) {
  const [state, setState] = React.useState<{ data: T | null; error: Error | null; loading: boolean }>({ data: null, error: null, loading: true });
  const [tick, setTick] = React.useState(0);
  React.useEffect(() => {
    const ctrl = new AbortController();
    setState((s) => ({ ...s, loading: true, error: null }));
    fn(ctrl.signal)
      .then((data) => !ctrl.signal.aborted && setState({ data, error: null, loading: false }))
      .catch((error) => !ctrl.signal.aborted && error?.name !== 'AbortError' && setState((s) => ({ ...s, error, loading: false })));
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);
  const reload = React.useCallback(() => setTick((t) => t + 1), []);
  return { ...state, reload, setData: (d: T) => setState((s) => ({ ...s, data: d })) };
}

export function ErrorBox({ error, className }: { error: { message: string; details?: string[]; requestId?: string } | null | undefined; className?: string }) {
  if (!error) return null;
  return (
    <div role="alert" className={cn('flex gap-3 rounded-control border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive', className)}>
      <AlertCircle className="mt-1 size-4 shrink-0" strokeWidth={2} />
      <div className="space-y-1">
        <p>{error.message}</p>
        {error.details?.length ? <ul className="list-disc ps-5 text-xs">{error.details.map((d) => <li key={d}>{d}</li>)}</ul> : null}
        {error.requestId && <p className="text-xs opacity-80">کد پیگیری: <code dir="ltr" className="select-all">{error.requestId}</code> — این کد را به پشتیبانی بدهید تا جزئیات خطا در بخش مانیتورینگ پیدا شود.</p>}
      </div>
    </div>
  );
}

export function LoadingBlock({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="در حال بارگذاری">
      {Array.from({ length: rows }).map((_, i) => <Skeleton key={i} className="h-12 w-full" />)}
    </div>
  );
}

/** Generic table for query results (columns come from the database). */
export function ResultTable({ result, maxRows = 200 }: { result: { columns: { name: string; type?: string }[]; rows: Record<string, unknown>[]; rowCount?: number; truncated?: boolean; durationMs?: number; cached?: boolean } | null; maxRows?: number }) {
  if (!result) return null;
  const rows = result.rows.slice(0, maxRows);
  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">
        {fa(result.rowCount ?? result.rows.length)} سطر
        {result.durationMs != null && ` · ${fa(result.durationMs)} میلی‌ثانیه`}
        {result.cached && ' · از کش'}
        {result.truncated && ' · نتیجه کوتاه شده است'}
        {result.rows.length > maxRows && ` · نمایش ${fa(maxRows)} سطر اول`}
      </p>
      <div className="max-h-[420px] overflow-auto rounded-control border border-border">
        <Table>
          <TableHeader className="sticky top-0 bg-card">
            <TableRow>
              {result.columns.map((c) => (
                <TableHead key={c.name} className="whitespace-nowrap">
                  <span dir="auto" className="block">{c.name}</span>
                  {c.type && <span className="block text-[11px] font-normal leading-4 text-muted-foreground/70" dir="ltr">{c.type}</span>}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r, i) => (
              <TableRow key={i}>
                {result.columns.map((c) => (
                  <TableCell key={c.name} numeric={typeof r[c.name] === 'number'} className="max-w-72 truncate whitespace-nowrap" dir="auto">
                    {cellText(r[c.name])}
                  </TableCell>
                ))}
              </TableRow>
            ))}
            {!rows.length && (
              <TableRow><TableCell colSpan={result.columns.length || 1} className="py-8 text-center text-muted-foreground">نتیجه‌ای برنگشت</TableCell></TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

export type AccessEntry = { principal_type: 'user' | 'role' | 'group'; principal_id: number; level: 'view' | 'edit' };
type Principals = { users: { id: number; fullName: string; username: string }[]; roles: { id: number; name: string }[]; groups: { id: number; name: string; path: string[] }[] };

let principalsCache: Promise<Principals> | null = null;
export const loadPrincipals = () => (principalsCache ??= get<Principals>('/system/principals').catch((e) => { principalsCache = null; throw e; }));

/** Editor for resource access entries (users / roles with view or edit level). */
export function AccessEditor({ value, onChange, levels = true, levelLabels = { view: 'مشاهده', edit: 'ویرایش' }, emptyHint }: { value: AccessEntry[]; onChange: (v: AccessEntry[]) => void; levels?: boolean; levelLabels?: { view: string; edit: string }; emptyHint: React.ReactNode }) {
  const [p, setP] = React.useState<Principals | null>(null);
  const [pick, setPick] = React.useState('');
  React.useEffect(() => { loadPrincipals().then(setP).catch(() => setP({ users: [], roles: [], groups: [] })); }, []);
  const name = (e: AccessEntry) => e.principal_type === 'role'
    ? p?.roles.find((r) => r.id === e.principal_id)?.name
    : e.principal_type === 'group'
      ? (() => { const g = p?.groups?.find((x) => x.id === e.principal_id); return g ? `${g.path.join(' › ')} (و زیرگروه‌ها)` : undefined; })()
      : p?.users.find((u) => u.id === e.principal_id)?.fullName;
  const options = [
    ...(p?.groups || []).filter((g) => !value.some((v) => v.principal_type === 'group' && v.principal_id === g.id)).map((g) => ({ value: `group:${g.id}`, label: `گروه: ${g.path.join(' › ')}` })),
    ...(p?.roles || []).filter((r) => !value.some((v) => v.principal_type === 'role' && v.principal_id === r.id)).map((r) => ({ value: `role:${r.id}`, label: `نقش: ${r.name}` })),
    ...(p?.users || []).filter((u) => !value.some((v) => v.principal_type === 'user' && v.principal_id === u.id)).map((u) => ({ value: `user:${u.id}`, label: `کاربر: ${u.fullName} (${u.username})` })),
  ];
  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <div className="flex-1"><Select value={pick} onChange={(e) => setPick(e.target.value)} options={options} placeholder="افزودن گروه، نقش یا کاربر…" aria-label="افزودن گروه، نقش یا کاربر" /></div>
        <Button variant="secondary" disabled={!pick} onClick={() => {
          const [t, id] = pick.split(':');
          onChange([...value, { principal_type: t as AccessEntry['principal_type'], principal_id: Number(id), level: 'view' }]);
          setPick('');
        }}><Plus className="size-4" />افزودن</Button>
      </div>
      {value.length === 0 ? (
        <div className="flex items-center gap-2 rounded-control border border-dashed border-border p-3 text-sm text-muted-foreground"><Globe className="size-4" />{emptyHint}</div>
      ) : (
        <ul className="divide-y divide-border rounded-control border border-border">
          {value.map((e, i) => (
            <li key={`${e.principal_type}${e.principal_id}`} className="flex items-center gap-3 px-3 py-2">
              {e.principal_type === 'role' ? <Shield className="size-4 text-muted-foreground" /> : e.principal_type === 'group' ? <FolderTree className="size-4 text-muted-foreground" /> : <Users className="size-4 text-muted-foreground" />}
              <span className="flex-1 truncate text-sm">{name(e) || '…'}</span>
              {levels && (
                <div className="w-36">
                  <Select aria-label="سطح دسترسی" value={e.level} onChange={(ev) => onChange(value.map((x, j) => (j === i ? { ...x, level: ev.target.value as 'view' | 'edit' } : x)))}
                    options={[{ value: 'view', label: levelLabels.view }, { value: 'edit', label: levelLabels.edit }]} />
                </div>
              )}
              <Button variant="ghost" size="icon" aria-label="حذف دسترسی" onClick={() => onChange(value.filter((_, j) => j !== i))}><Trash2 className="size-4" /></Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Key/value editor (user attributes for row-level security). */
export function KeyValueEditor({ value, onChange }: { value: Record<string, string | null>; onChange: (v: Record<string, string>) => void }) {
  const entries = Object.entries(value || {});
  const set = (list: [string, string | null][]) => onChange(Object.fromEntries(list.map(([k, v]) => [k, v ?? ''])));
  return (
    <div className="space-y-2">
      {entries.map(([k, v], i) => (
        <div key={i} className="flex gap-2">
          <Input dir="ltr" placeholder="کلید (مثلاً region)" value={k} onChange={(e) => set(entries.map((x, j) => (j === i ? [e.target.value, x[1]] : x)))} aria-label="کلید ویژگی" />
          <Input placeholder="مقدار" value={v ?? ''} onChange={(e) => set(entries.map((x, j) => (j === i ? [x[0], e.target.value] : x)))} aria-label="مقدار ویژگی" />
          <Button variant="ghost" size="icon" aria-label="حذف ویژگی" onClick={() => set(entries.filter((_, j) => j !== i))}><Trash2 className="size-4" /></Button>
        </div>
      ))}
      <Button variant="outline" size="sm" onClick={() => set([...entries, ['', '']])}><Plus className="size-4" />افزودن ویژگی</Button>
    </div>
  );
}

export function SectionCard({ title, description, actions, children, className }: { title: React.ReactNode; description?: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn('rounded-surface border-line border-border bg-card shadow-surface', className)}>
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-border px-5 py-4">
        <div className="space-y-0.5">
          <h2 className="text-base font-semibold">{title}</h2>
          {description && <p className="text-sm text-muted-foreground">{description}</p>}
        </div>
        {actions}
      </header>
      <div className="p-5">{children}</div>
    </section>
  );
}

/** Monospace LTR editor for SQL / JSON. */
export function CodeArea({ value, onChange, rows = 10, placeholder, ariaLabel }: { value: string; onChange: (v: string) => void; rows?: number; placeholder?: string; ariaLabel: string }) {
  return (
    <textarea
      dir="ltr"
      spellCheck={false}
      aria-label={ariaLabel}
      rows={rows}
      value={value}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Tab') {
          e.preventDefault();
          const t = e.currentTarget;
          const s = t.selectionStart;
          onChange(`${value.slice(0, s)}  ${value.slice(t.selectionEnd)}`);
          requestAnimationFrame(() => t.setSelectionRange(s + 2, s + 2));
        }
      }}
      className="w-full resize-y rounded-field border-line-field border-input bg-field p-3 font-mono text-[13px] leading-6 text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
    />
  );
}
