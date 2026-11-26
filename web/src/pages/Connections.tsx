import * as React from 'react';
import { Plus, PlugZap, Pencil, Trash2, Network, MoreHorizontal, CheckCircle2, XCircle, Lock, Database, ChevronDown, Table2 } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { get, post, patch, del, put } from '@/lib/api';
import { cn, fa } from '@/lib/utils';
import { relTime } from '@/lib/format';
import { Button } from '@/components/ui/button';
import { Input, Field } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { Dialog } from '@/components/ui/dialog';
import { AlertDialog } from '@/components/ui/alert-dialog';
import { DropdownMenu } from '@/components/ui/dropdown-menu';
import { DataTable, type Column } from '@/components/ui/data-table';
import { useToast } from '@/components/ui/toast';
import { PageHeader, useAsync, ErrorBox, AccessEditor, LoadingBlock, type AccessEntry } from '@/components/app/common';

type ConnType = { type: string; label: string; family: string; language: string; writable: boolean; fields: { name: string; type: string; required?: boolean; default?: any; secret: boolean; options?: string[]; group?: string }[] };
type Stats = { queries: number; errors: number; avgMs: number | null; active: number; cacheHits: number; coalesced: number; lastError: string | null };
type Conn = { id: number; name: string; type: string; label: string; description: string | null; readOnly: boolean; isSystem: boolean; systemKind: string | null; lastTestStatus: string | null; lastTestAt: string | null; datasetCount: number; config?: Record<string, any>; stats?: Stats };

const FIELD_LABELS: Record<string, string> = {
  host: 'میزبان (Host)', port: 'درگاه (Port)', database: 'نام پایگاه داده', user: 'نام کاربری', password: 'رمز عبور', ssl: 'اتصال رمزنگاری‌شده (SSL)',
  domain: 'دامنه (Domain)', encrypt: 'رمزنگاری (Encrypt)', trustServerCertificate: 'اعتماد به گواهی سرور', service: 'نام سرویس (Service)',
  connectString: 'رشته اتصال (اختیاری)', path: 'مسیر فایل SQLite', uri: 'رشته اتصال (URI)', url: 'نشانی HTTP', baseUrl: 'نشانی پایه API',
  authType: 'نوع احراز هویت', token: 'توکن / کلید API', headerName: 'نام هدر کلید', username: 'نام کاربری', headers: 'هدرهای اضافه (JSON)',
  sshEnabled: 'اتصال از طریق تونل SSH', sshHost: 'میزبان SSH (سرور واسط)', sshPort: 'درگاه SSH', sshUser: 'نام کاربری SSH',
  sshPassword: 'رمز عبور SSH', sshPrivateKey: 'کلید خصوصی SSH (PEM)', sshPassphrase: 'رمز کلید خصوصی',
  queryTimeout: 'حداکثر زمان اجرای کوئری (ثانیه)', maxRows: 'حداکثر سطر هر نتیجه',
};
const FAMILY_LABELS: Record<string, string> = { sql: 'پایگاه داده رابطه‌ای', document: 'پایگاه داده سندی', api: 'سرویس وب' };

function ConnectionDialog({ open, onOpenChange, types, editing, onSaved }: { open: boolean; onOpenChange: (o: boolean) => void; types: ConnType[]; editing: Conn | null; onSaved: () => void }) {
  const { toast } = useToast();
  const [type, setType] = React.useState('');
  const [f, setF] = React.useState<{ name: string; description: string; readOnly: boolean; config: Record<string, any> }>({ name: '', description: '', readOnly: true, config: {} });
  const [test, setTest] = React.useState<any>(null);
  const [busy, setBusy] = React.useState<'' | 'test' | 'save'>('');
  const [error, setError] = React.useState<any>(null);
  const t = types.find((x) => x.type === type);

  React.useEffect(() => {
    if (!open) return;
    setTest(null); setError(null);
    if (editing) {
      setType(editing.type);
      get(`/connections/${editing.id}`).then((r) => setF({ name: r.connection.name, description: r.connection.description || '', readOnly: r.connection.readOnly, config: r.connection.config || {} }));
    } else {
      setType('');
      setF({ name: '', description: '', readOnly: true, config: {} });
    }
  }, [open, editing]);

  const pickType = (ct: ConnType) => {
    setType(ct.type);
    setF((s) => ({ ...s, name: s.name || ct.label, config: Object.fromEntries(ct.fields.filter((x) => x.default !== undefined).map((x) => [x.name, x.default])) }));
  };
  const setCfg = (k: string, v: any) => setF((s) => ({ ...s, config: { ...s.config, [k]: v } }));

  const runTest = async () => {
    setBusy('test'); setTest(null);
    try { setTest(await post('/connections/test', { type, config: f.config, id: editing?.id })); } catch (e: any) { setTest({ ok: false, error: e.message }); } finally { setBusy(''); }
  };
  const save = async () => {
    setBusy('save'); setError(null);
    try {
      const body = { name: f.name, description: f.description, readOnly: f.readOnly, config: editing?.isSystem ? undefined : f.config };
      const r = editing ? await patch(`/connections/${editing.id}`, body) : await post('/connections', { ...body, type });
      toast({ title: editing ? 'اتصال به‌روز شد' : 'اتصال ساخته شد', description: r.test && !r.test.ok ? `هشدار: آزمون اتصال ناموفق بود — ${r.test.error}` : undefined, variant: r.test && !r.test.ok ? 'error' : 'success' });
      onSaved();
    } catch (e) { setError(e); } finally { setBusy(''); }
  };

  const renderField = (fd: ConnType['fields'][number]) => {
    const id = `cf-${fd.name}`;
    const label = FIELD_LABELS[fd.name] || fd.name;
    const val = f.config[fd.name];
    if (fd.type === 'boolean') {
      return <div key={fd.name} className="flex items-center justify-between gap-3 rounded-control border border-border px-3 py-2 sm:col-span-1"><span className="text-sm">{label}</span><Switch checked={!!val} onCheckedChange={(v) => setCfg(fd.name, v)} aria-label={label} /></div>;
    }
    if (fd.type === 'select') {
      return <Field key={fd.name} label={label} htmlFor={id}><Select id={id} value={val ?? ''} onChange={(e) => setCfg(fd.name, e.target.value)} options={(fd.options || []).map((o) => ({ value: o, label: o }))} /></Field>;
    }
    if (fd.type === 'textarea') {
      return <Field key={fd.name} label={label} htmlFor={id} className="sm:col-span-2"><Textarea id={id} dir="ltr" rows={3} className="font-mono text-xs" value={val === '••••••' ? '' : val ?? ''} placeholder={val === '••••••' ? 'ذخیره شده — برای حفظ، خالی بگذارید' : undefined} onChange={(e) => setCfg(fd.name, e.target.value)} /></Field>;
    }
    return (
      <Field key={fd.name} label={`${label}${fd.required ? '' : ' (اختیاری)'}`} htmlFor={id} hint={fd.secret && editing ? 'برای حفظ مقدار فعلی خالی بگذارید' : undefined}>
        <Input id={id} dir="ltr" type={fd.secret ? 'password' : fd.type === 'number' ? 'number' : 'text'} autoComplete="off" value={val === '••••••' ? '' : val ?? ''}
          placeholder={val === '••••••' ? '••••••' : undefined} onChange={(e) => setCfg(fd.name, e.target.value)} />
      </Field>
    );
  };
  const groups = ['sql', 'document', 'api'];
  return (
    <Dialog open={open} onOpenChange={onOpenChange} className="max-w-2xl" title={editing ? `ویرایش «${editing.name}»` : t ? `اتصال جدید · ${t.label}` : 'اتصال جدید'}
      description={!t ? 'نوع پایگاه داده یا سرویس را انتخاب کنید.' : 'رمزها رمزنگاری‌شده ذخیره می‌شوند و هرگز به مرورگر برگردانده نمی‌شوند.'}
      footer={t && <>
        <Button onClick={save} disabled={!!busy || !f.name}>{busy === 'save' ? 'در حال ذخیره…' : 'ذخیره'}</Button>
        {!editing?.isSystem && <Button variant="outline" onClick={runTest} disabled={!!busy}><PlugZap className="size-4" />{busy === 'test' ? 'در حال آزمون…' : 'آزمون اتصال'}</Button>}
        {!editing && <Button variant="ghost" onClick={() => setType('')}>تغییر نوع</Button>}
      </>}>
      {!t ? (
        <div className="space-y-5">
          {groups.map((g) => (
            <div key={g} className="space-y-2">
              <p className="text-xs font-medium text-muted-foreground">{FAMILY_LABELS[g]}</p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {types.filter((x) => x.family === g).map((ct) => (
                  <button key={ct.type} type="button" onClick={() => pickType(ct)} className="flex min-h-11 items-center gap-2 rounded-control border border-border px-3 py-2 text-start text-sm hover:border-foreground/30 hover:bg-accent">
                    <Database className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.5} /><span dir="ltr">{ct.label}</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-4">
          <ErrorBox error={error} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="نام اتصال" htmlFor="c-name"><Input id="c-name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
            <Field label="توضیح" htmlFor="c-desc"><Input id="c-desc" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
          </div>
          {editing?.isSystem ? (
            <p className="rounded-control bg-muted p-3 text-sm text-muted-foreground">تنظیمات فنی اتصال‌های سیستمی قابل تغییر نیست.</p>
          ) : (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                {t.fields.filter((x) => !x.group).map(renderField)}
              </div>
              {t.fields.some((x) => x.group === 'ssh') && (
                <div className="space-y-4 rounded-control border border-border p-3">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="text-sm font-medium">اتصال به سرور راه دور از طریق تونل SSH</p>
                      <p className="text-xs text-muted-foreground">وقتی پایگاه داده پشت فایروال است یا فقط روی شبکه داخلی سرور خودش در دسترس است. «میزبان» بالا، نشانی پایگاه داده از دید سرور SSH است (مثلاً 127.0.0.1).</p>
                    </div>
                    <Switch checked={!!f.config.sshEnabled} onCheckedChange={(v) => setCfg('sshEnabled', v)} aria-label="اتصال از طریق تونل SSH" />
                  </div>
                  {f.config.sshEnabled && <div className="grid gap-4 sm:grid-cols-2">{t.fields.filter((x) => x.group === 'ssh' && x.name !== 'sshEnabled').map(renderField)}</div>}
                </div>
              )}
            </>
          )}
          <div className="space-y-3 rounded-control border border-border p-3">
            <div>
              <p className="text-sm font-medium">محدودیت‌های اجرا</p>
              <p className="text-xs text-muted-foreground">برای دیتاورهاوس معمولاً زمان بیشتری لازم است؛ این محدودیت‌ها از پایگاه داده در برابر کوئری‌های سنگین داشبوردها محافظت می‌کنند.</p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">{t.fields.filter((x) => x.group === 'limits').map(renderField)}</div>
          </div>
          <div className="flex items-start justify-between gap-4 rounded-control border border-border p-3">
            <div>
              <p className="flex items-center gap-2 text-sm font-medium"><Lock className="size-4" />فقط‌خواندنی</p>
              <p className="text-xs text-muted-foreground">فقط دستورات SELECT اجرا می‌شوند. برای استفاده به‌عنوان مقصد ETL خاموشش کنید.</p>
            </div>
            <Switch checked={f.readOnly} disabled={editing?.systemKind === 'warehouse'} onCheckedChange={(v) => setF({ ...f, readOnly: v })} aria-label="فقط‌خواندنی" />
          </div>
          {test && (
            <div className={cn('flex items-start gap-2 rounded-control p-3 text-sm', test.ok ? 'bg-success/10 text-success' : 'bg-destructive/10 text-destructive')} role="status">
              {test.ok ? <CheckCircle2 className="mt-1 size-4 shrink-0" /> : <XCircle className="mt-1 size-4 shrink-0" />}
              <span>{test.ok ? <>اتصال برقرار شد · <span dir="ltr">{test.version}</span> · {fa(test.durationMs)} میلی‌ثانیه</> : test.error}</span>
            </div>
          )}
        </div>
      )}
    </Dialog>
  );
}

function SchemaDialog({ conn, onClose }: { conn: Conn | null; onClose: () => void }) {
  const { data, loading, error } = useAsync((s) => (conn ? get(`/connections/${conn.id}/schema`, s) : Promise.resolve(null)), [conn?.id]);
  const [open, setOpen] = React.useState<string | null>(null);
  const [q, setQ] = React.useState('');
  const tables = (data?.schema || []).filter((t: any) => !q || `${t.schema || ''}.${t.name}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <Dialog open={!!conn} onOpenChange={onClose} title={`ساختار داده · ${conn?.name || ''}`} className="max-w-2xl">
      <ErrorBox error={error} />
      {loading ? <LoadingBlock rows={4} /> : (
        <div className="space-y-3">
          <Input placeholder="جست‌وجوی جدول" value={q} onChange={(e) => setQ(e.target.value)} aria-label="جست‌وجوی جدول" />
          <p className="text-xs text-muted-foreground">{fa(tables.length)} جدول / نما</p>
          <ul className="max-h-[50vh] divide-y divide-border overflow-auto rounded-control border border-border">
            {tables.map((t: any) => {
              const id = `${t.schema || ''}.${t.name}`;
              return (
                <li key={id}>
                  <button type="button" onClick={() => setOpen(open === id ? null : id)} className="flex min-h-11 w-full items-center gap-2 px-3 text-start text-sm hover:bg-accent" aria-expanded={open === id}>
                    <Table2 className="size-4 text-muted-foreground" />
                    <span dir="ltr" className="flex-1 truncate text-start font-mono text-xs">{t.schema ? `${t.schema}.` : ''}{t.name}</span>
                    <Badge variant="secondary">{t.kind === 'view' ? 'نما' : t.kind === 'collection' ? 'کالکشن' : 'جدول'}</Badge>
                    <span className="text-xs text-muted-foreground">{fa(t.columns.length)} ستون</span>
                    <ChevronDown className={cn('size-4 transition-transform', open === id && 'rotate-180')} />
                  </button>
                  {open === id && (
                    <ul className="grid grid-cols-2 gap-x-6 gap-y-1 bg-muted/40 px-10 py-3 text-xs" dir="ltr">
                      {t.columns.map((c: any) => <li key={c.name} className="flex justify-between gap-2 font-mono"><span>{c.name}</span><span className="text-muted-foreground">{c.type}</span></li>)}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </Dialog>
  );
}

function AccessDialog({ conn, onClose }: { conn: Conn | null; onClose: () => void }) {
  const { toast } = useToast();
  const [entries, setEntries] = React.useState<AccessEntry[] | null>(null);
  React.useEffect(() => { setEntries(null); if (conn) get(`/connections/${conn.id}`).then((r) => setEntries(r.access)); }, [conn]);
  return (
    <Dialog open={!!conn} onOpenChange={onClose} title={`دسترسی به «${conn?.name || ''}»`} description="چه کسانی می‌توانند روی این اتصال دیتاست یا پایپ‌لاین بسازند. مدیران اتصال همیشه دسترسی دارند."
      footer={<Button onClick={async () => { await put(`/connections/${conn!.id}/access`, { entries }); toast({ title: 'دسترسی ذخیره شد', variant: 'success' }); onClose(); }}>ذخیره</Button>}>
      {entries ? <AccessEditor value={entries} onChange={setEntries} levels={false} emptyHint="همه کاربرانی که مجوز ساخت دیتاست دارند می‌توانند از این اتصال استفاده کنند." /> : <LoadingBlock rows={2} />}
    </Dialog>
  );
}

export default function ConnectionsPage() {
  const { can } = useAuth();
  const { toast } = useToast();
  const list = useAsync((s) => get<{ connections: Conn[] }>('/connections', s), []);
  const types = useAsync((s) => get<{ types: ConnType[] }>('/connections/types', s), []);
  const [dialog, setDialog] = React.useState<{ open: boolean; editing: Conn | null }>({ open: false, editing: null });
  const [schemaOf, setSchemaOf] = React.useState<Conn | null>(null);
  const [accessOf, setAccessOf] = React.useState<Conn | null>(null);
  const [deleting, setDeleting] = React.useState<Conn | null>(null);
  const manage = can('connections.manage');

  const testRow = async (c: Conn) => {
    const r = await post(`/connections/${c.id}/test`);
    toast({ title: r.ok ? `«${c.name}» در دسترس است` : `اتصال «${c.name}» برقرار نشد`, description: r.ok ? `${r.version} · ${fa(r.durationMs)} میلی‌ثانیه` : r.error, variant: r.ok ? 'success' : 'error' });
    list.reload();
  };

  const columns: Column<Conn>[] = [
    { key: 'name', header: 'نام', sortable: true, cell: (c) => (
      <div className="min-w-0">
        <div className="flex items-center gap-2 font-medium">{c.name}{c.isSystem && <Badge variant="brand">{c.systemKind === 'warehouse' ? 'انبار داده سامانه' : 'نمونه'}</Badge>}</div>
        {c.description && <p className="max-w-md truncate text-xs text-muted-foreground">{c.description}</p>}
      </div>
    ) },
    { key: 'label', header: 'نوع', sortable: true, cell: (c) => <span dir="ltr">{c.label}</span> },
    { key: 'readOnly', header: 'حالت', cell: (c) => (c.readOnly ? <Badge variant="secondary">فقط‌خواندنی</Badge> : <Badge variant="warning">خواندن و نوشتن</Badge>) },
    { key: 'datasetCount', header: 'دیتاست', numeric: true, sortable: true, cell: (c) => fa(c.datasetCount) },
    { key: 'stats', header: 'بار از زمان راه‌اندازی', cell: (c) => {
      const s = c.stats;
      if (!s || (!s.queries && !s.cacheHits && !s.coalesced)) return <span className="text-xs text-muted-foreground">بدون کوئری</span>;
      const served = s.queries + s.cacheHits + s.coalesced;
      return (
        <span className="text-xs leading-5" title={s.lastError ? `آخرین خطا: ${s.lastError}` : undefined}>
          {fa(s.queries)} کوئری · میانگین {fa(s.avgMs ?? 0)}ms
          <span className="block text-muted-foreground">{fa(Math.round(((s.cacheHits + s.coalesced) / served) * 100))}٪ بدون مراجعه به پایگاه داده{s.errors ? ` · ${fa(s.errors)} خطا` : ''}</span>
        </span>
      );
    } },
    { key: 'lastTestStatus', header: 'آخرین آزمون', cell: (c) => (c.lastTestStatus ? (
      <span className={cn('flex items-center gap-1 text-xs', c.lastTestStatus === 'ok' ? 'text-success' : 'text-destructive')}>
        {c.lastTestStatus === 'ok' ? <CheckCircle2 className="size-3.5" /> : <XCircle className="size-3.5" />}{c.lastTestAt ? relTime(c.lastTestAt) : c.lastTestStatus === 'ok' ? 'سالم' : 'خطا'}
      </span>) : <span className="text-xs text-muted-foreground">—</span>) },
    { key: 'id', header: <span className="sr-only">عملیات</span>, cell: (c) => (
      <DropdownMenu align="end" trigger={<span className="grid size-10 place-items-center rounded-control hover:bg-accent" aria-label={`عملیات ${c.name}`}><MoreHorizontal className="size-4" /></span>}
        items={[
          { label: 'آزمون اتصال', icon: PlugZap, onSelect: () => testRow(c) },
          { label: 'مشاهده ساختار', icon: Network, onSelect: () => setSchemaOf(c) },
          ...(manage ? [
            { label: 'ویرایش', icon: Pencil, onSelect: () => setDialog({ open: true, editing: c }) },
            { label: 'دسترسی', icon: Lock, onSelect: () => setAccessOf(c) },
            ...(!c.isSystem ? [{ type: 'separator' as const }, { label: 'حذف', icon: Trash2, danger: true, onSelect: () => setDeleting(c) }] : []),
          ] : []),
        ]} />
    ) },
  ];

  return (
    <>
      <PageHeader title="اتصال‌های پایگاه داده" description="موتور داده داده‌نما به PostgreSQL، MySQL، SQL Server، Oracle، MongoDB، ClickHouse، SQLite و هر API با خروجی JSON وصل می‌شود."
        actions={manage && <Button onClick={() => setDialog({ open: true, editing: null })}><Plus className="size-4" />اتصال جدید</Button>} />
      <ErrorBox error={list.error} className="mb-4" />
      <DataTable rows={(list.data?.connections || []) as any} columns={columns as any} rowKey={(r: any) => String(r.id)} loading={list.loading && !list.data} pageSize={12}
        searchKeys={['name', 'label', 'description'] as any} searchPlaceholder="جست‌وجوی اتصال" emptyTitle="اتصالی تعریف نشده" emptyDescription="با دکمه «اتصال جدید» اولین پایگاه داده را وصل کنید." />
      <ConnectionDialog open={dialog.open} onOpenChange={(o) => setDialog({ ...dialog, open: o })} editing={dialog.editing} types={types.data?.types || []}
        onSaved={() => { setDialog({ open: false, editing: null }); list.reload(); }} />
      <SchemaDialog conn={schemaOf} onClose={() => setSchemaOf(null)} />
      <AccessDialog conn={accessOf} onClose={() => setAccessOf(null)} />
      <AlertDialog open={!!deleting} onOpenChange={() => setDeleting(null)} destructive title={`اتصال «${deleting?.name}» حذف شود؟`}
        description={deleting?.datasetCount ? `${fa(deleting.datasetCount)} دیتاست به این اتصال وابسته است و حذف ممکن نیست تا آن‌ها حذف شوند.` : 'این کار برگشت‌پذیر نیست.'}
        confirmText="حذف" onConfirm={async () => { try { await del(`/connections/${deleting!.id}`); list.reload(); toast({ title: 'اتصال حذف شد' }); } catch (e: any) { toast({ title: 'حذف ممکن نشد', description: e.message, variant: 'error' }); } }} />
    </>
  );
}
