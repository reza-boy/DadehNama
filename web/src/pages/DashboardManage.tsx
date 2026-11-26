import * as React from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowRight, Eye, Upload, Rocket, EyeOff, Trash2, CheckCircle2, AlertTriangle, CircleDashed, Play, History, RotateCcw, Globe2, Lock } from 'lucide-react';
import { GroupSelect } from '@/components/app/group-select';
import { useAuth } from '@/lib/auth';
import { get, post, put, patch, del } from '@/lib/api';
import { fa, faFileSize } from '@/lib/utils';
import { faDateTime, relTime } from '@/lib/format';
import { Button } from '@/components/ui/button';
import { Input, Field } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { Dialog } from '@/components/ui/dialog';
import { AlertDialog } from '@/components/ui/alert-dialog';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { useToast } from '@/components/ui/toast';
import { PageHeader, SectionCard, useAsync, LoadingBlock, ErrorBox, AccessEditor, ResultTable, type AccessEntry } from '@/components/app/common';
import { UploadDialog } from './Dashboards';

const BIND_STATUS = {
  ok: { label: 'متصل و سازگار', variant: 'success' as const, icon: CheckCircle2 },
  warning: { label: 'متصل؛ پارامتر ناهمخوان', variant: 'warning' as const, icon: AlertTriangle },
  mismatch: { label: 'ستون‌ها ناهمخوان', variant: 'destructive' as const, icon: AlertTriangle },
  unbound: { label: 'متصل نشده', variant: 'secondary' as const, icon: CircleDashed },
};

function BindingTab({ d, onSaved }: { d: any; onSaved: (b: any) => void }) {
  const { can } = useAuth();
  const { toast } = useToast();
  const datasets = useAsync((s) => (can('datasets.view') ? get('/datasets', s) : Promise.resolve({ datasets: [] })), []);
  const [draft, setDraft] = React.useState<Record<string, number | null>>(() => Object.fromEntries(d.bindings.map((b: any) => [b.key, b.datasetId])));
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<any>(null);
  const [preview, setPreview] = React.useState<{ title: string; result: any } | null>(null);
  React.useEffect(() => setDraft(Object.fromEntries(d.bindings.map((b: any) => [b.key, b.datasetId]))), [d.bindings]);

  if (!d.manifest.datasets.length) {
    return <SectionCard title="اسلات داده‌ای تعریف نشده"><p className="text-sm text-muted-foreground">Manifest این داشبورد هیچ دیتاستی تعریف نکرده است، پس داده‌ای از پلتفرم دریافت نمی‌کند. برای تعریف اسلات‌ها «راهنمای ساخت داشبورد» را ببینید.</p></SectionCard>;
  }
  const dirty = d.bindings.some((b: any) => (draft[b.key] ?? null) !== (b.datasetId ?? null));
  const options = [{ value: '', label: '— انتخاب دیتاست —' }, ...(datasets.data?.datasets || []).map((x: any) => ({ value: String(x.id), label: `${x.name} · ${x.connection?.name || ''}` }))];
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await put(`/dashboards/${d.id}/bindings`, { bindings: draft });
      onSaved(r.bindings);
      toast({ title: 'اتصال داده‌ها ذخیره شد', variant: 'success' });
    } catch (e) { setError(e); } finally { setBusy(false); }
  };
  return (
    <SectionCard title="اتصال اسلات‌های داده" description="هر اسلات در Manifest داشبورد، داده‌اش را از یک دیتاست پلتفرم می‌گیرد. ستون‌های لازم با ستون‌های دیتاست مقایسه می‌شوند."
      actions={can('dashboards.bind') && <Button onClick={save} disabled={!dirty || busy}>ذخیره اتصال‌ها</Button>}>
      <ErrorBox error={error} className="mb-4" />
      <ul className="divide-y divide-border">
        {d.manifest.datasets.map((slot: any) => {
          const b = d.bindings.find((x: any) => x.key === slot.key) || { status: 'unbound', missingColumns: [], missingParams: [] };
          const st = BIND_STATUS[b.status as keyof typeof BIND_STATUS];
          const chosen = draft[slot.key];
          return (
            <li key={slot.key} className="grid gap-3 py-4 lg:grid-cols-[1fr_minmax(0,380px)] lg:items-start">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="font-medium">{slot.label}</span>
                  <code dir="ltr" className="rounded bg-muted px-1.5 text-xs">{slot.key}</code>
                  <Badge variant={st.variant} className="gap-1"><st.icon className="size-3.5" />{st.label}</Badge>
                </div>
                {slot.description && <p className="text-sm text-muted-foreground">{slot.description}</p>}
                {!!slot.columns.length && (
                  <p className="text-xs text-muted-foreground">ستون‌های لازم:{' '}
                    {slot.columns.map((c: any) => (
                      <code key={c.name} dir="ltr" className={`me-1 rounded px-1 ${b.missingColumns.includes(c.name) ? 'bg-destructive/15 text-destructive' : 'bg-muted'}`}>{c.name}</code>
                    ))}
                  </p>
                )}
                {!!slot.params.length && <p className="text-xs text-muted-foreground">پارامترها: {slot.params.map((p: string) => <code key={p} dir="ltr" className={`me-1 rounded px-1 ${b.missingParams.includes(p) ? 'bg-warning/15 text-warning' : 'bg-muted'}`}>{p}</code>)}</p>}
                {b.missingColumns.length > 0 && <p className="text-xs text-destructive">دیتاست انتخاب‌شده این ستون‌ها را ندارد: {b.missingColumns.join('، ')}</p>}
              </div>
              <div className="flex gap-2">
                <div className="flex-1"><Select aria-label={`دیتاست برای ${slot.label}`} disabled={!can('dashboards.bind')} value={chosen ? String(chosen) : ''} onChange={(e) => setDraft({ ...draft, [slot.key]: e.target.value ? Number(e.target.value) : null })} options={options} /></div>
                <Button variant="outline" size="icon" aria-label="اجرای آزمایشی دیتاست" disabled={!chosen} onClick={async () => {
                  try { setPreview({ title: slot.label, result: await post(`/datasets/${chosen}/run`, { values: {} }) }); } catch (e: any) { toast({ title: 'اجرا ناموفق بود', description: e.message, variant: 'error' }); }
                }}><Play className="size-4" /></Button>
              </div>
            </li>
          );
        })}
      </ul>
      {!can('datasets.view') && <p className="mt-3 text-xs text-muted-foreground">برای انتخاب دیتاست به مجوز «مشاهده دیتاست» نیاز دارید.</p>}
      <Dialog open={!!preview} onOpenChange={() => setPreview(null)} title={`نمونه داده · ${preview?.title || ''}`} className="max-w-4xl">
        <ResultTable result={preview?.result} maxRows={50} />
      </Dialog>
    </SectionCard>
  );
}

function VersionsTab({ d, onChanged }: { d: any; onChanged: (dash: any) => void }) {
  const { can } = useAuth();
  const { toast } = useToast();
  const [uploadOpen, setUploadOpen] = React.useState(false);
  return (
    <SectionCard title="نسخه‌ها" description="هر آپلود یک نسخه جدید می‌سازد. می‌توانید هر نسخه را پیش‌نمایش کنید یا به آن برگردید."
      actions={can('dashboards.upload') && <Button onClick={() => setUploadOpen(true)}><Upload className="size-4" />نسخه جدید</Button>}>
      <ul className="space-y-3">
        {d.versions.map((v: any) => (
          <li key={v.version} className="rounded-control border border-border p-4">
            <div className="flex flex-wrap items-center gap-3">
              <History className="size-4 text-muted-foreground" />
              <span className="font-medium">نسخه {fa(v.version)}</span>
              {v.version === d.currentVersion && <Badge variant="brand">نسخه فعال</Badge>}
              <span className="text-xs text-muted-foreground">{faDateTime(v.createdAt)} · {v.uploadedBy || '—'} · {faFileSize(v.size)}</span>
              <div className="ms-auto flex gap-2">
                <Button size="sm" variant="ghost" onClick={() => window.open(`/d/${d.id}?version=${v.version}`, '_blank', 'noopener')}><Eye className="size-4" />پیش‌نمایش</Button>
                {v.version !== d.currentVersion && can('dashboards.upload') && (
                  <Button size="sm" variant="outline" onClick={async () => {
                    const r = await post(`/dashboards/${d.id}/rollback`, { version: v.version });
                    onChanged(r.dashboard);
                    toast({ title: `نسخه ${fa(v.version)} فعال شد`, description: r.unpublished ? 'به دلیل اسلات‌های متصل‌نشده، داشبورد به پیش‌نویس برگشت.' : undefined, variant: 'success' });
                  }}><RotateCcw className="size-4" />فعال کردن</Button>
                )}
              </div>
            </div>
            {v.notes && <p className="mt-2 text-sm text-muted-foreground">{v.notes}</p>}
            {v.warnings.length > 0 && (
              <ul className="mt-3 space-y-1">
                {v.warnings.map((w: any) => <li key={w.code} className="flex gap-2 text-xs text-warning"><AlertTriangle className="mt-1 size-3.5 shrink-0" />{w.message}</li>)}
              </ul>
            )}
          </li>
        ))}
      </ul>
      <UploadDialog open={uploadOpen} onOpenChange={setUploadOpen} dashboardId={d.id} onDone={(r) => {
        setUploadOpen(false);
        onChanged(r.dashboard);
        toast({ title: 'نسخه جدید آپلود و فعال شد', description: r.unpublished ? 'اسلات‌های جدید باید متصل شوند؛ داشبورد به پیش‌نویس برگشت.' : r.warnings?.length ? `${fa(r.warnings.length)} هشدار بررسی` : undefined, variant: 'success' });
      }} />
    </SectionCard>
  );
}

function AccessTab({ d, onChanged }: { d: any; onChanged: (dash: any) => void }) {
  const { toast } = useToast();
  const [entries, setEntries] = React.useState<AccessEntry[]>(d.shares || []);
  const [org, setOrg] = React.useState(d.visibility === 'organization');
  const [busy, setBusy] = React.useState(false);
  const save = async () => {
    setBusy(true);
    try {
      await put(`/dashboards/${d.id}/shares`, { entries });
      const r = await patch(`/dashboards/${d.id}`, { visibility: org ? 'organization' : 'private' });
      onChanged(r.dashboard);
      toast({ title: 'دسترسی‌ها ذخیره شد', variant: 'success' });
    } finally { setBusy(false); }
  };
  return (
    <SectionCard title="اشتراک‌گذاری و دسترسی" description="داشبورد پیش‌نویس فقط برای مالک و کسانی که دسترسی «ویرایش» دارند قابل دیدن است."
      actions={<Button onClick={save} disabled={busy}>ذخیره دسترسی‌ها</Button>}>
      <div className="space-y-6">
        <div className="flex items-start gap-4 rounded-control border border-border p-4">
          {org ? <Globe2 className="mt-1 size-5 text-brand" /> : <Lock className="mt-1 size-5 text-muted-foreground" />}
          <div className="flex-1">
            <p className="font-medium">قابل مشاهده برای کل سازمان</p>
            <p className="text-sm text-muted-foreground">پس از انتشار، همه کاربرانی که مجوز «مشاهده داشبورد» دارند آن را می‌بینند.</p>
          </div>
          <Switch checked={org} onCheckedChange={setOrg} aria-label="قابل مشاهده برای کل سازمان" />
        </div>
        <div className="space-y-2">
          <p className="text-sm font-medium">کاربران و نقش‌های مشخص</p>
          <AccessEditor value={entries} onChange={setEntries} emptyHint="به هیچ کاربر یا نقش مشخصی دسترسی داده نشده است." />
        </div>
      </div>
    </SectionCard>
  );
}

function SettingsTab({ d, onChanged }: { d: any; onChanged: (dash: any) => void }) {
  const { can, me } = useAuth();
  const { toast } = useToast();
  const nav = useNavigate();
  const [f, setF] = React.useState({ title: d.title, description: d.description || '', category: d.category || '', tags: d.tags.join('، '), refreshInterval: String(d.refreshInterval || 0), groupId: d.group?.id ?? null as number | null });
  const [confirm, setConfirm] = React.useState(false);
  return (
    <div className="space-y-6">
      <SectionCard title="مشخصات داشبورد" actions={<Button onClick={async () => {
        const r = await patch(`/dashboards/${d.id}`, { ...f, tags: f.tags.split(/[،,]/), refreshInterval: Number(f.refreshInterval) });
        onChanged(r.dashboard);
        toast({ title: 'تغییرات ذخیره شد', variant: 'success' });
      }}>ذخیره</Button>}>
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="عنوان" htmlFor="s-title"><Input id="s-title" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
          <Field label="گروه (بخش منو)" hint="داشبورد در این بخش منو نمایش داده می‌شود و کاربرانی که به آن بخش دسترسی دارند آن را می‌بینند."><GroupSelect value={f.groupId} onChange={(v) => setF({ ...f, groupId: v })} allowEmpty emptyLabel="بدون گروه" ariaLabel="گروه داشبورد" /></Field>
          <Field label="دسته" htmlFor="s-cat"><Input id="s-cat" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} /></Field>
          <Field label="توضیح" htmlFor="s-desc" className="md:col-span-2"><Textarea id="s-desc" rows={3} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
          <Field label="برچسب‌ها" htmlFor="s-tags" hint="با ویرگول جدا کنید"><Input id="s-tags" value={f.tags} onChange={(e) => setF({ ...f, tags: e.target.value })} /></Field>
          <Field label="به‌روزرسانی خودکار" htmlFor="s-ref">
            <Select id="s-ref" value={f.refreshInterval} onChange={(e) => setF({ ...f, refreshInterval: e.target.value })}
              options={[{ value: '0', label: 'خاموش' }, { value: '60', label: 'هر دقیقه' }, { value: '300', label: 'هر ۵ دقیقه' }, { value: '900', label: 'هر ۱۵ دقیقه' }, { value: '3600', label: 'هر ساعت' }]} />
          </Field>
        </div>
      </SectionCard>
      {(can('dashboards.delete') && (d.owner?.id === me?.id || can('dashboards.admin'))) && (
        <SectionCard title="حذف داشبورد" description="داشبورد، همه نسخه‌ها و اتصال‌های داده‌اش برای همیشه حذف می‌شوند. دیتاست‌ها حذف نمی‌شوند.">
          <Button variant="destructive" onClick={() => setConfirm(true)}><Trash2 className="size-4" />حذف داشبورد</Button>
          <AlertDialog open={confirm} onOpenChange={setConfirm} destructive title={`«${d.title}» حذف شود؟`} description="این کار برگشت‌پذیر نیست." confirmText="حذف برای همیشه"
            onConfirm={async () => { await del(`/dashboards/${d.id}`); toast({ title: 'داشبورد حذف شد' }); nav('/dashboards'); }} />
        </SectionCard>
      )}
    </div>
  );
}

export default function DashboardManagePage() {
  const { id } = useParams();
  const [sp, setSp] = useSearchParams();
  const { can } = useAuth();
  const { toast } = useToast();
  const { data, loading, error, setData } = useAsync((s) => get(`/dashboards/${id}`, s), [id]);
  const d = data?.dashboard;
  const tab = sp.get('tab') || 'bind';
  const setD = (dash: any) => setData({ dashboard: dash });

  if (loading && !d) return <LoadingBlock rows={5} />;
  if (error) return <ErrorBox error={error} />;
  if (!d) return null;
  if (d.access !== 'edit') return <ErrorBox error={{ message: 'فقط امکان مشاهده این داشبورد را دارید.' }} />;

  const blocking = d.bindings.filter((b: any) => b.status === 'unbound' || b.status === 'mismatch');
  return (
    <>
      <PageHeader
        back={<Link to="/dashboards" className="mb-2 flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowRight className="size-4" />داشبوردها</Link>}
        title={<span className="flex flex-wrap items-center gap-3">{d.title}<Badge variant={d.status === 'published' ? 'success' : 'warning'}>{d.status === 'published' ? 'منتشرشده' : 'پیش‌نویس'}</Badge></span>}
        description={`نسخه ${fa(d.currentVersion)} · مالک: ${d.owner?.fullName || '—'} · آخرین تغییر ${relTime(d.updatedAt)}`}
        actions={<>
          <Button variant="secondary" onClick={() => window.open(`/d/${d.id}`, '_blank', 'noopener')}><Eye className="size-4" />{d.status === 'published' ? 'مشاهده' : 'پیش‌نمایش'}</Button>
          {can('dashboards.publish') && (d.status === 'published' ? (
            <Button variant="outline" onClick={async () => { const r = await post(`/dashboards/${d.id}/unpublish`); setD(r.dashboard); toast({ title: 'داشبورد از انتشار خارج شد' }); }}><EyeOff className="size-4" />لغو انتشار</Button>
          ) : (
            <Button variant="brand" disabled={blocking.length > 0} title={blocking.length ? 'ابتدا همه اسلات‌ها را متصل کنید' : undefined}
              onClick={async () => { try { const r = await post(`/dashboards/${d.id}/publish`); setD(r.dashboard); toast({ title: 'داشبورد منتشر شد', variant: 'success' }); } catch (e: any) { toast({ title: 'انتشار ممکن نشد', description: e.message, variant: 'error' }); } }}>
              <Rocket className="size-4" />انتشار
            </Button>
          ))}
        </>}
      />
      {d.status !== 'published' && blocking.length > 0 && (
        <div className="mb-5 flex items-center gap-3 rounded-control border border-warning/40 bg-warning/10 p-3 text-sm">
          <AlertTriangle className="size-4 text-warning" />
          برای انتشار، {fa(blocking.length)} اسلات داده باید به دیتاست سازگار متصل شود.
        </div>
      )}
      <Tabs defaultValue="bind" value={tab} onValueChange={(v) => setSp({ tab: v })} variant="underline">
        <TabsList className="mb-5">
          <TabsTrigger value="bind">اتصال داده ({fa(d.bindings.filter((b: any) => b.status !== 'unbound').length)}/{fa(d.manifest.datasets.length)})</TabsTrigger>
          <TabsTrigger value="versions">نسخه‌ها ({fa(d.versions.length)})</TabsTrigger>
          <TabsTrigger value="access">دسترسی</TabsTrigger>
          <TabsTrigger value="settings">تنظیمات</TabsTrigger>
        </TabsList>
        <TabsContent value="bind"><BindingTab d={d} onSaved={(b) => setD({ ...d, bindings: b })} /></TabsContent>
        <TabsContent value="versions"><VersionsTab d={d} onChanged={setD} /></TabsContent>
        <TabsContent value="access"><AccessTab d={d} onChanged={setD} /></TabsContent>
        <TabsContent value="settings"><SettingsTab d={d} onChanged={setD} /></TabsContent>
      </Tabs>
    </>
  );
}
