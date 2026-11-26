import * as React from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Upload, Star, LayoutGrid, Eye, Settings2, Search, FileArchive, AlertTriangle, Link2, Folder, ChevronLeft } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { get, post, upload } from '@/lib/api';
import { cn, fa, faFileSize } from '@/lib/utils';
import { relTime } from '@/lib/format';
import { Button } from '@/components/ui/button';
import { Input, Field } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Dialog } from '@/components/ui/dialog';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { EmptyState } from '@/components/ui/empty-state';
import { useToast } from '@/components/ui/toast';
import { Skeleton } from '@/components/ui/skeleton';
import { PageHeader, useAsync, ErrorBox } from '@/components/app/common';
import { GroupSelect, useGroupOptions } from '@/components/app/group-select';

export type Dash = {
  id: number; title: string; description: string | null; category: string | null; tags: string[]; status: 'draft' | 'published'; group?: { id: number; name: string; path: string[] } | null;
  visibility: 'private' | 'organization'; currentVersion: number; viewCount: number; updatedAt: string; owner: { fullName: string } | null;
  access: 'view' | 'edit'; favorite: boolean; datasetCount: number; boundCount: number; hasThumbnail: boolean;
};

function Thumb({ d }: { d: Dash }) {
  if (d.hasThumbnail) return <img src={`/api/dashboards/${d.id}/thumbnail`} alt="" className="aspect-[16/9] w-full rounded-t-surface border-b border-border object-cover" loading="lazy" />;
  // Deterministic abstract preview so cards don't look identical.
  const bars = Array.from({ length: 7 }, (_, i) => 25 + ((d.id * 37 + i * 53) % 70));
  return (
    <div className="flex aspect-[16/9] w-full items-end gap-1.5 rounded-t-surface border-b border-border bg-muted/60 px-6 pb-5 pt-8" aria-hidden="true">
      {bars.map((h, i) => <div key={i} className={cn('flex-1 rounded-t-sm', i === bars.length - 1 ? 'bg-brand/70' : 'bg-foreground/10')} style={{ height: `${h}%` }} />)}
    </div>
  );
}

export function UploadDialog({ open, onOpenChange, dashboardId, onDone }: { open: boolean; onOpenChange: (o: boolean) => void; dashboardId?: number; onDone: (r: any) => void }) {
  const [file, setFile] = React.useState<File | null>(null);
  const { me } = useAuth();
  const [meta, setMeta] = React.useState({ title: '', category: '', notes: '' });
  const [groupId, setGroupId] = React.useState<number | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<any>(null);
  const [drag, setDrag] = React.useState(false);
  React.useEffect(() => { if (open) { setFile(null); setError(null); setMeta({ title: '', category: '', notes: '' }); setGroupId(me?.group?.id ?? null); } }, [open, me]);
  const submit = async () => {
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    if (meta.title) fd.append('title', meta.title);
    if (meta.category) fd.append('category', meta.category);
    if (meta.notes) fd.append('notes', meta.notes);
    if (!dashboardId && groupId) fd.append('groupId', String(groupId));
    setBusy(true);
    setError(null);
    try {
      onDone(await upload(dashboardId ? `/dashboards/${dashboardId}/versions` : '/dashboards', fd));
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={dashboardId ? 'آپلود نسخه جدید' : 'آپلود داشبورد'}
      description="یک فایل HTML تکی یا یک بسته ZIP شامل index.html و فایل‌های همراه. اندازه حداکثر ۲۵ مگابایت."
      footer={<><Button onClick={submit} disabled={!file || busy}>{busy ? 'در حال بررسی…' : 'آپلود و بررسی'}</Button><Button variant="ghost" onClick={() => onOpenChange(false)}>انصراف</Button></>}>
      <div className="space-y-4">
        <ErrorBox error={error} />
        <label
          onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); setFile(e.dataTransfer.files[0] || null); }}
          className={cn('flex cursor-pointer flex-col items-center gap-2 rounded-control border border-dashed p-8 text-center transition-colors', drag ? 'border-brand bg-brand/5' : 'border-border hover:bg-accent/40')}>
          <FileArchive className="size-8 text-muted-foreground" strokeWidth={1.5} />
          {file ? (
            <span className="text-sm"><span dir="ltr">{file.name}</span> · {faFileSize(file.size)}</span>
          ) : (
            <span className="text-sm text-muted-foreground">فایل را اینجا رها کنید یا برای انتخاب کلیک کنید</span>
          )}
          <input type="file" accept=".html,.htm,.zip" className="sr-only" onChange={(e) => setFile(e.target.files?.[0] || null)} />
        </label>
        {!dashboardId && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="عنوان" htmlFor="u-title" hint="خالی بماند، از Manifest خوانده می‌شود"><Input id="u-title" value={meta.title} onChange={(e) => setMeta({ ...meta, title: e.target.value })} /></Field>
            {!dashboardId && <Field label="گروه (بخش)" hint="داشبورد در این بخش منو نمایش داده می‌شود"><GroupSelect value={groupId} onChange={setGroupId} ariaLabel="گروه داشبورد" /></Field>}
            <Field label="دسته" htmlFor="u-cat"><Input id="u-cat" value={meta.category} placeholder="مثلاً فروش" onChange={(e) => setMeta({ ...meta, category: e.target.value })} /></Field>
          </div>
        )}
        <Field label="یادداشت نسخه" htmlFor="u-notes"><Input id="u-notes" value={meta.notes} placeholder="چه چیزی تغییر کرده؟" onChange={(e) => setMeta({ ...meta, notes: e.target.value })} /></Field>
      </div>
    </Dialog>
  );
}

export default function DashboardsPage() {
  const { can } = useAuth();
  const nav = useNavigate();
  const { toast } = useToast();
  const [params, setParams] = useSearchParams();
  const groupParam = params.get('group');
  const { data, loading, error, reload, setData } = useAsync((s) => get<{ dashboards: Dash[]; categories: string[] }>(`/dashboards${groupParam ? `?group=${groupParam}` : ''}`, s), [groupParam]);
  const groups = useGroupOptions();
  const section = groups.find((g) => String(g.id) === groupParam);
  const [tab, setTab] = React.useState('all');
  const [q, setQ] = React.useState('');
  const [cat, setCat] = React.useState('');
  const uploadOpen = params.get('upload') === '1';

  const list = (data?.dashboards || []).filter((d) =>
    (tab === 'all' || (tab === 'fav' && d.favorite) || (tab === 'draft' && d.status === 'draft')) &&
    (!cat || d.category === cat) &&
    (!q || `${d.title} ${d.description || ''} ${d.tags.join(' ')}`.toLowerCase().includes(q.toLowerCase())));

  const toggleFav = async (d: Dash) => {
    const r = await post(`/dashboards/${d.id}/favorite`);
    setData({ ...data!, dashboards: data!.dashboards.map((x) => (x.id === d.id ? { ...x, favorite: r.favorite } : x)) });
  };

  return (
    <>
      {section && <nav aria-label="مسیر بخش" className="mb-2 flex flex-wrap items-center gap-1 text-xs text-muted-foreground"><Link to="/dashboards" className="hover:text-foreground">همه داشبوردها</Link>{section.path.map((p, i) => <span key={i} className="flex items-center gap-1"><ChevronLeft className="size-3" />{p}</span>)}</nav>}
      <PageHeader title={section ? section.name : 'داشبوردها'} description={section ? `داشبوردهای این بخش${section.depth < 3 ? ' و زیربخش‌های آن' : ''} که به آن‌ها دسترسی دارید.` : 'داشبوردهایی که به آن‌ها دسترسی دارید. داشبوردهای ساخته‌شده با هوش مصنوعی را آپلود کنید و به داده‌های سازمان وصل کنید.'}
        actions={can('dashboards.upload') && <Button onClick={() => setParams({ upload: '1' })}><Upload className="size-4" />آپلود داشبورد</Button>} />
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <Tabs defaultValue="all" value={tab} onValueChange={setTab}>
          <TabsList>
            <TabsTrigger value="all">همه</TabsTrigger>
            <TabsTrigger value="fav">نشان‌شده‌ها</TabsTrigger>
            {can('dashboards.upload') && <TabsTrigger value="draft">پیش‌نویس‌ها</TabsTrigger>}
          </TabsList>
        </Tabs>
        <div className="min-w-56 flex-1"><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="جست‌وجوی عنوان، توضیح یا برچسب" aria-label="جست‌وجو" startAddon={<Search className="size-4" />} /></div>
        {!!data?.categories.length && <div className="w-48"><Select aria-label="دسته" value={cat} onChange={(e) => setCat(e.target.value)} options={[{ value: '', label: 'همه دسته‌ها' }, ...data.categories.map((c) => ({ value: c, label: c }))]} /></div>}
      </div>
      <ErrorBox error={error} />
      {loading && !data ? (
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-72 rounded-surface" />)}</div>
      ) : list.length === 0 ? (
        <EmptyState icon={LayoutGrid} title={data?.dashboards.length ? 'داشبوردی با این فیلتر پیدا نشد' : 'هنوز داشبوردی وجود ندارد'}
          description={can('dashboards.upload') ? 'اولین داشبورد را آپلود کنید. راهنمای ساخت را در بخش «راهنمای ساخت داشبورد» ببینید.' : 'وقتی داشبوردی با شما به اشتراک گذاشته شود، اینجا نمایش داده می‌شود.'}
          action={can('dashboards.upload') ? <Button onClick={() => setParams({ upload: '1' })}><Upload className="size-4" />آپلود داشبورد</Button> : undefined} />
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {list.map((d) => (
            <article key={d.id} className="group flex flex-col rounded-surface border-line border-border bg-card shadow-surface transition-colors hover:border-foreground/20">
              <Link to={d.status === 'published' ? `/d/${d.id}` : `/dashboards/${d.id}`} aria-label={`باز کردن ${d.title}`}><Thumb d={d} /></Link>
              <div className="flex flex-1 flex-col gap-2 p-4">
                <div className="flex items-start gap-2">
                  <h2 className="flex-1 text-base font-semibold leading-7"><Link to={d.status === 'published' ? `/d/${d.id}` : `/dashboards/${d.id}`} className="hover:text-brand">{d.title}</Link></h2>
                  <button type="button" onClick={() => toggleFav(d)} aria-label={d.favorite ? 'برداشتن نشان' : 'نشان کردن'} aria-pressed={d.favorite}
                    className="grid size-11 shrink-0 place-items-center rounded-control text-muted-foreground hover:bg-accent hover:text-foreground -m-2">
                    <Star className={cn('size-4', d.favorite && 'fill-brand text-brand')} />
                  </button>
                </div>
                {d.description && <p className="line-clamp-2 text-sm text-muted-foreground">{d.description}</p>}
                <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-1 pt-2 text-xs text-muted-foreground">
                  <Badge variant={d.status === 'published' ? 'success' : 'warning'}>{d.status === 'published' ? 'منتشرشده' : 'پیش‌نویس'}</Badge>
                  {d.group && !section && <span className="flex items-center gap-1"><Folder className="size-3.5" />{d.group.name}</span>}
                  {d.category && <span>{d.category}</span>}
                  <span>نسخه {fa(d.currentVersion || 0)}</span>
                  <span className="flex items-center gap-1"><Eye className="size-3.5" />{fa(d.viewCount)}</span>
                  {d.datasetCount > d.boundCount && <span className="flex items-center gap-1 text-warning"><AlertTriangle className="size-3.5" />{fa(d.datasetCount - d.boundCount)} اسلات بدون داده</span>}
                  <span className="ms-auto">{relTime(d.updatedAt)}</span>
                </div>
              </div>
              {d.access === 'edit' && (
                <div className="flex gap-2 border-t border-border p-3">
                  {d.status === 'published' && <Button size="sm" variant="secondary" onClick={() => nav(`/d/${d.id}`)}><Eye className="size-4" />مشاهده</Button>}
                  <Button size="sm" variant="ghost" onClick={() => nav(`/dashboards/${d.id}`)}><Settings2 className="size-4" />مدیریت</Button>
                  {d.datasetCount > d.boundCount && <Button size="sm" variant="ghost" onClick={() => nav(`/dashboards/${d.id}?tab=bind`)}><Link2 className="size-4" />اتصال داده</Button>}
                </div>
              )}
            </article>
          ))}
        </div>
      )}
      <UploadDialog open={uploadOpen} onOpenChange={(o) => !o && setParams({})} onDone={(r) => {
        setParams({});
        reload();
        toast({ title: 'داشبورد آپلود شد', description: r.warnings?.length ? `${fa(r.warnings.length)} هشدار بررسی؛ جزئیات در صفحه مدیریت` : 'حالا اسلات‌های داده را به دیتاست‌ها وصل کنید.', variant: 'success' });
        nav(`/dashboards/${r.dashboard.id}?tab=bind`);
      }} />
    </>
  );
}
