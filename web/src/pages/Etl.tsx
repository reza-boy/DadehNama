import * as React from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Play, Upload, Trash2, FileSpreadsheet, Warehouse, Clock, Workflow } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { get, post, del, upload } from '@/lib/api';
import { fa, faFileSize } from '@/lib/utils';
import { relTime } from '@/lib/format';
import { RUN_STATUS, SCHEDULE_PRESETS } from '@/lib/labels';
import { describeJalaliSchedule } from '@/components/app/jalali-inputs';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Dialog } from '@/components/ui/dialog';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { DataTable, type Column } from '@/components/ui/data-table';
import { AlertDialog } from '@/components/ui/alert-dialog';
import { useToast } from '@/components/ui/toast';
import { PageHeader, useAsync, ErrorBox, ResultTable, SectionCard } from '@/components/app/common';

export function scheduleLabel(cron: string | null) {
  if (!cron) return 'دستی';
  return SCHEDULE_PRESETS.find((p) => p.value === cron)?.label || (cron.startsWith('jalali:') ? describeJalaliSchedule(cron) : cron);
}

export function FileUploadButton({ onUploaded, variant = 'secondary' as const }: { onUploaded: (r: any) => void; variant?: 'secondary' | 'outline' }) {
  const { toast } = useToast();
  const input = React.useRef<HTMLInputElement>(null);
  const [busy, setBusy] = React.useState(false);
  const [preview, setPreview] = React.useState<any>(null);
  return (
    <>
      <Button variant={variant} disabled={busy} onClick={() => input.current?.click()}><Upload className="size-4" />{busy ? 'در حال خواندن…' : 'آپلود فایل CSV / Excel'}</Button>
      <input ref={input} type="file" accept=".csv,.tsv,.txt,.xlsx,.json" className="sr-only" onChange={async (e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        const fd = new FormData();
        fd.append('file', file);
        setBusy(true);
        try {
          const r = await upload('/etl/files', fd);
          setPreview(r);
          onUploaded(r);
        } catch (err: any) {
          toast({ title: 'فایل خوانده نشد', description: err.message, variant: 'error' });
        } finally { setBusy(false); }
      }} />
      <Dialog open={!!preview} onOpenChange={() => setPreview(null)} className="max-w-4xl" title={`فایل «${preview?.file.name}» خوانده شد`} description={preview && `${fa(preview.rows)} سطر و ${fa(preview.columns.length)} ستون`}>
        {preview && <ResultTable result={{ columns: preview.columns, rows: preview.sample, rowCount: preview.rows }} maxRows={20} />}
      </Dialog>
    </>
  );
}

export default function EtlPage() {
  const { can } = useAuth();
  const nav = useNavigate();
  const { toast } = useToast();
  const pipelines = useAsync((s) => get('/etl/pipelines', s), []);
  const files = useAsync((s) => get('/etl/files', s), []);
  const wh = useAsync((s) => get('/etl/warehouse/tables', s), []);
  const [delFile, setDelFile] = React.useState<any>(null);

  React.useEffect(() => {
    if (!pipelines.data?.pipelines.some((p: any) => p.lastStatus === 'running')) return;
    const t = setTimeout(pipelines.reload, 2500);
    return () => clearTimeout(t);
  }, [pipelines.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const runNow = async (p: any) => {
    try {
      await post(`/etl/pipelines/${p.id}/run`);
      toast({ title: `اجرای «${p.name}» شروع شد` });
      pipelines.reload();
    } catch (e: any) { toast({ title: 'اجرا ممکن نشد', description: e.message, variant: 'error' }); }
  };

  const cols: Column<any>[] = [
    { key: 'name', header: 'پایپ‌لاین', sortable: true, cell: (p) => (
      <div className="min-w-0"><div className="font-medium">{p.name}</div>{p.description && <p className="max-w-lg truncate text-xs text-muted-foreground">{p.description}</p>}</div>
    ) },
    { key: 'schedule', header: 'زمان‌بندی', cell: (p) => <span className="flex items-center gap-1 text-xs"><Clock className="size-3.5 text-muted-foreground" />{p.enabled ? scheduleLabel(p.schedule) : 'غیرفعال'}</span> },
    { key: 'lastStatus', header: 'آخرین اجرا', cell: (p) => (p.lastStatus ? (
      <span className="flex items-center gap-3"><Badge variant={RUN_STATUS[p.lastStatus]?.variant}>{RUN_STATUS[p.lastStatus]?.label}</Badge><span className="text-xs text-muted-foreground">{relTime(p.lastRunAt)}</span></span>
    ) : <span className="text-xs text-muted-foreground">هنوز اجرا نشده</span>) },
    { key: 'lastRun', header: 'سطر بارگذاری‌شده', numeric: true, cell: (p) => (p.lastRun?.rows_loaded != null ? fa(p.lastRun.rows_loaded) : '—') },
    { key: 'id', header: <span className="sr-only">اجرا</span>, cell: (p) => can('etl.run') && (
      <Button size="sm" variant="ghost" aria-label={`اجرای ${p.name}`} disabled={p.lastStatus === 'running'} onClick={(e) => { e.stopPropagation(); runNow(p); }}><Play className="size-4" />اجرا</Button>
    ) },
  ];

  return (
    <>
      <PageHeader title="پایپ‌لاین‌های ETL" description="داده را از هر منبعی استخراج کنید، با گام‌های بصری پاکسازی و تبدیل کنید و در انبار داده سامانه یا یک پایگاه داده مقصد بارگذاری کنید. خروجی هر پایپ‌لاین خودکار به دیتاست تبدیل می‌شود."
        actions={can('etl.manage') && <Button onClick={() => nav('/etl/new')}><Plus className="size-4" />پایپ‌لاین جدید</Button>} />
      <Tabs defaultValue="pipelines" variant="underline">
        <TabsList className="mb-5">
          <TabsTrigger value="pipelines">پایپ‌لاین‌ها</TabsTrigger>
          <TabsTrigger value="files">فایل‌های منبع</TabsTrigger>
          <TabsTrigger value="warehouse">انبار داده سامانه</TabsTrigger>
        </TabsList>
        <TabsContent value="pipelines">
          <ErrorBox error={pipelines.error} className="mb-4" />
          <DataTable rows={pipelines.data?.pipelines || []} columns={cols} rowKey={(r) => String(r.id)} loading={pipelines.loading && !pipelines.data} pageSize={12}
            onRowClick={(r) => nav(`/etl/${r.id}`)} searchKeys={['name', 'description']} searchPlaceholder="جست‌وجوی پایپ‌لاین"
            emptyTitle="هنوز پایپ‌لاینی ساخته نشده" emptyDescription="با «پایپ‌لاین جدید» اولین جریان داده را بسازید." />
        </TabsContent>
        <TabsContent value="files">
          <SectionCard title="فایل‌های منبع" description="فایل‌های CSV، Excel و JSON را آپلود کنید تا در پایپ‌لاین به‌عنوان منبع استفاده شوند."
            actions={can('etl.manage') && <FileUploadButton onUploaded={() => files.reload()} />}>
            {(files.data?.files || []).length === 0 ? <p className="text-sm text-muted-foreground">فایلی آپلود نشده است.</p> : (
              <ul className="divide-y divide-border">
                {files.data.files.map((f: any) => (
                  <li key={f.id} className="flex items-center gap-3 py-3">
                    <FileSpreadsheet className="size-5 text-muted-foreground" strokeWidth={1.5} />
                    <span dir="ltr" className="flex-1 truncate text-start text-sm">{f.name}</span>
                    <Badge variant="secondary">{f.kind.toUpperCase()}</Badge>
                    <span className="w-24 text-xs text-muted-foreground">{faFileSize(f.size)}</span>
                    <span className="hidden w-32 text-xs text-muted-foreground md:block">{f.uploadedBy} · {relTime(f.createdAt)}</span>
                    {can('etl.manage') && <Button variant="ghost" size="icon" aria-label={`حذف ${f.name}`} onClick={() => setDelFile(f)}><Trash2 className="size-4" /></Button>}
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>
        </TabsContent>
        <TabsContent value="warehouse">
          <SectionCard title={<span className="flex items-center gap-2"><Warehouse className="size-4 text-brand" />انبار داده سامانه</span>} description="جدول‌هایی که پایپ‌لاین‌ها در انبار داده سامانه بارگذاری کرده‌اند. هر جدول از طریق یک دیتاست در اختیار داشبوردها قرار می‌گیرد.">
            {(wh.data?.tables || []).length === 0 ? <p className="text-sm text-muted-foreground">انبار داده سامانه هنوز خالی است. یک پایپ‌لاین را اجرا کنید.</p> : (
              <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {wh.data.tables.map((t: any) => (
                  <li key={t.name} className="flex items-center gap-3 rounded-control border border-border p-3">
                    <Workflow className="size-4 text-muted-foreground" />
                    <span dir="ltr" className="flex-1 truncate text-start font-mono text-sm">{t.name}</span>
                    <span className="text-xs text-muted-foreground">{fa(t.rows)} سطر</span>
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>
        </TabsContent>
      </Tabs>
      <AlertDialog open={!!delFile} onOpenChange={() => setDelFile(null)} destructive title={`فایل «${delFile?.name}» حذف شود؟`} description="پایپ‌لاین‌هایی که از این فایل استفاده می‌کنند در اجرای بعدی خطا می‌دهند." confirmText="حذف"
        onConfirm={async () => { await del(`/etl/files/${delFile.id}`); files.reload(); }} />
    </>
  );
}
