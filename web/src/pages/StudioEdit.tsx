import * as React from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { ArrowRight, Sparkles, Send, Loader2, Save, Code2, Database, History, ExternalLink, RotateCcw, Eye, CheckCircle2, XCircle, Undo2, AlertTriangle, Info } from 'lucide-react';
import { get, post, put } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { cn, fa } from '@/lib/utils';
import { faDateTime, relTime } from '@/lib/format';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Dialog } from '@/components/ui/dialog';
import { MultiSelect } from '@/components/ui/multi-select';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { useToast } from '@/components/ui/toast';
import { useAsync, ErrorBox, LoadingBlock, CodeArea } from '@/components/app/common';
import { studioState, AiBadge } from './Studio';
import { GroupSelect } from '@/components/app/group-select';

const KIND: Record<string, { label: string; icon: React.ComponentType<{ className?: string }> }> = {
  generate: { label: 'ساخت با هوش مصنوعی', icon: Sparkles },
  edit: { label: 'ویرایش کد', icon: Code2 },
  datasets: { label: 'تغییر داده‌ها', icon: Database },
  restore: { label: 'بازگشت به نسخه قبلی', icon: RotateCcw },
  submit: { label: 'ارسال برای انتشار', icon: Send },
  withdraw: { label: 'لغو درخواست انتشار', icon: Undo2 },
  approve: { label: 'تایید و انتشار', icon: CheckCircle2 },
  reject: { label: 'رد و درخواست اصلاح', icon: XCircle },
};

function Banner({ tone, icon: Icon, children }: { tone: 'warning' | 'destructive' | 'info'; icon: React.ComponentType<{ className?: string }>; children: React.ReactNode }) {
  return (
    <div className={cn('mb-4 flex gap-3 rounded-control border p-3 text-sm leading-7',
      tone === 'warning' && 'border-warning/40 bg-warning/10', tone === 'destructive' && 'border-destructive/40 bg-destructive/10', tone === 'info' && 'border-border bg-muted/50')}>
      <Icon className="mt-1 size-4 shrink-0" /><div className="min-w-0">{children}</div>
    </div>
  );
}

export default function StudioEditPage() {
  const { id } = useParams();
  const loc = useLocation() as { state?: { note?: string } };
  const { can } = useAuth();
  const { toast } = useToast();
  const { data, loading, error, setData } = useAsync((s) => get(`/studio/projects/${id}`, s), [id]);
  const datasets = useAsync((s) => get('/studio/datasets', s), []);
  const [tab, setTab] = React.useState('ai');
  const [prompt, setPrompt] = React.useState('');
  const [source, setSource] = React.useState('');
  const [selected, setSelected] = React.useState<string[]>([]);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [actionError, setActionError] = React.useState<any>(null);
  const [note, setNote] = React.useState<string | null>(loc.state?.note || null);
  const [previewVersion, setPreviewVersion] = React.useState<number | null>(null);
  const [frameKey, setFrameKey] = React.useState(0);
  const [dialog, setDialog] = React.useState<null | 'submit' | 'approve' | 'reject'>(null);
  const [form, setForm] = React.useState({ message: '', visibility: 'organization', groupId: null as number | null });

  React.useEffect(() => {
    if (!data) return;
    setSource(data.source);
    setSelected(data.datasetIds.map(String));
  }, [data]);

  if (error) return <div className="space-y-4"><ErrorBox error={error} /><Link to="/studio" className="text-sm text-brand">بازگشت به استودیو</Link></div>;
  if (loading && !data) return <LoadingBlock rows={6} />;
  const d = data.dashboard;
  const isEditor = d.access === 'edit';
  const isReviewer = d.reviewState === 'pending' && can('dashboards.approve');
  const st = studioState(d);
  const shownVersion = previewVersion ?? d.currentVersion;
  const sourceDirty = source !== data.source;

  const act = async (name: string, fn: () => Promise<any>, ok?: string) => {
    setBusy(name); setActionError(null);
    try {
      const r = await fn();
      setData(r);
      setPreviewVersion(null);
      setFrameKey((k) => k + 1);
      if (r.note) setNote(r.note);
      if (ok) toast({ title: ok, variant: 'success' });
      return r;
    } catch (e) { setActionError(e); } finally { setBusy(null); }
  };

  const generate = () => act('generate', () => post(`/studio/projects/${id}/generate`, { prompt }), 'نسخه تازه ساخته شد').then((r) => r && setPrompt(''));
  const saveSource = () => act('source', () => put(`/studio/projects/${id}/source`, { html: source, notes: 'ویرایش دستی کد' }), 'کد ذخیره شد');
  const saveDatasets = () => act('datasets', () => put(`/studio/projects/${id}/datasets`, { datasetIds: selected.map(Number) }), 'داده‌ها به‌روز شد');
  const restore = (v: number) => act('restore', () => post(`/studio/projects/${id}/restore`, { version: v }), `نسخه ${fa(v)} بازگردانده شد`);
  const submit = () => act('submit', () => post(`/studio/projects/${id}/submit`, form), 'برای تایید ارسال شد').then(() => setDialog(null));
  const withdraw = () => act('withdraw', () => post(`/studio/projects/${id}/withdraw`), 'درخواست لغو شد');
  const approve = () => act('approve', () => post(`/studio/projects/${id}/approve`, { note: form.message, groupId: form.groupId }), 'داشبورد منتشر شد').then(() => setDialog(null));
  const reject = () => act('reject', () => post(`/studio/projects/${id}/reject`, { note: form.message }), 'برای اصلاح برگردانده شد').then(() => setDialog(null));

  const unchangedSincePublish = d.status === 'published' && d.publishedVersion === d.currentVersion;

  return (
    <div className="flex min-h-[calc(100dvh-7rem)] flex-col">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Link to={isReviewer && !isEditor ? '/studio?tab=reviews' : '/studio'} className="text-muted-foreground hover:text-foreground" aria-label="بازگشت به استودیو"><ArrowRight className="size-5" /></Link>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="truncate font-display text-xl">{d.title}</h1>
            <Badge variant={st.variant}>{st.label}</Badge>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">نسخه {fa(d.currentVersion)}{d.publishedVersion ? ` · نسخه منتشرشده ${fa(d.publishedVersion)}` : ''} · {relTime(d.updatedAt)}</p>
        </div>
        <AiBadge ai={data.ai} />
        <Button variant="outline" size="sm" asChild><a href={`/d/${id}?version=${shownVersion}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5"><ExternalLink className="size-4" />تمام‌صفحه</a></Button>
        {isEditor && d.reviewState !== 'pending' && <Button size="sm" onClick={() => { setForm({ message: '', visibility: d.visibility, groupId: d.group?.id ?? null }); setDialog('submit'); }} disabled={unchangedSincePublish}><Send className="size-4" />ارسال برای انتشار</Button>}
        {isEditor && d.reviewState === 'pending' && !isReviewer && <Button size="sm" variant="outline" onClick={withdraw} disabled={!!busy}><Undo2 className="size-4" />لغو درخواست</Button>}
        {isReviewer && <>
          <Button size="sm" variant="outline" onClick={() => { setForm({ ...form, message: '' }); setDialog('reject'); }}><XCircle className="size-4" />نیاز به اصلاح</Button>
          <Button size="sm" onClick={() => { setForm({ ...form, message: '', groupId: d.group?.id ?? null }); setDialog('approve'); }}><CheckCircle2 className="size-4" />تایید و انتشار</Button>
        </>}
      </div>

      {d.reviewState === 'pending' && <Banner tone="warning" icon={Info}>{isReviewer ? 'این داشبورد برای انتشار فرستاده شده است. آن را روی داده واقعی بررسی کنید و تایید یا برای اصلاح برگردانید.' : 'درخواست انتشار ارسال شده و منتظر تایید مدیر است. اگر تغییر تازه‌ای بدهید، درخواست لغو می‌شود و باید دوباره بفرستید.'}</Banner>}
      {d.reviewState === 'rejected' && <Banner tone="destructive" icon={AlertTriangle}><strong>نیاز به اصلاح:</strong> {d.reviewNote}</Banner>}
      {d.status === 'published' && d.publishedVersion !== d.currentVersion && d.reviewState !== 'pending' && <Banner tone="info" icon={Info}>کاربران نسخه {fa(d.publishedVersion)} را می‌بینند. تغییرات تازه پس از تایید منتشر می‌شود.</Banner>}
      {note && <Banner tone="info" icon={Sparkles}><span className="flex items-start justify-between gap-3">{note}<button type="button" className="text-xs text-muted-foreground hover:text-foreground" onClick={() => setNote(null)}>بستن</button></span></Banner>}
      <ErrorBox error={actionError} className="mb-4" />

      <div className="grid flex-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,400px)]">
        <section className="flex min-h-[520px] flex-col overflow-hidden rounded-surface border border-border bg-card" aria-label="پیش‌نمایش زنده">
          <div className="flex items-center gap-2 border-b border-border px-4 py-2 text-xs text-muted-foreground">
            <Eye className="size-4" />پیش‌نمایش روی داده واقعی · نسخه {fa(shownVersion)}
            {previewVersion && <button type="button" className="text-brand" onClick={() => setPreviewVersion(null)}>بازگشت به آخرین نسخه</button>}
            <button type="button" className="ms-auto hover:text-foreground" onClick={() => setFrameKey((k) => k + 1)}>بارگذاری دوباره</button>
          </div>
          <iframe key={`${frameKey}-${shownVersion}`} title="پیش‌نمایش داشبورد" src={`/d/${id}?embed=1&version=${shownVersion}`} className="w-full flex-1 border-0 bg-background" />
        </section>

        <aside className="min-w-0 rounded-surface border border-border bg-card">
          <Tabs value={tab} onValueChange={setTab} variant="underline">
            <div className="overflow-x-auto border-b border-border px-3">
              <TabsList>
                <TabsTrigger value="ai"><span className="inline-flex items-center gap-1.5"><Sparkles className="size-4" />هوش مصنوعی</span></TabsTrigger>
                <TabsTrigger value="code"><span className="inline-flex items-center gap-1.5"><Code2 className="size-4" />کد</span></TabsTrigger>
                <TabsTrigger value="data"><span className="inline-flex items-center gap-1.5"><Database className="size-4" />داده‌ها</span></TabsTrigger>
                <TabsTrigger value="history"><span className="inline-flex items-center gap-1.5"><History className="size-4" />تاریخچه</span></TabsTrigger>
              </TabsList>
            </div>

            <TabsContent value="ai" className="space-y-4 p-4">
              {isEditor ? (
                <>
                  <Field label="چه تغییری می‌خواهید؟" htmlFor="st-p" hint="هر درخواست یک نسخه تازه می‌سازد؛ نسخه‌های قبلی در «تاریخچه» می‌مانند.">
                    <Textarea id="st-p" rows={5} maxLength={4000} value={prompt} onChange={(e) => setPrompt(e.target.value)}
                      placeholder="مثلاً: نمودار مناطق را افقی کن، شاخص میانگین سفارش را اضافه کن و رنگ‌ها را آرام‌تر کن" />
                  </Field>
                  <Button className="w-full" onClick={generate} disabled={!!busy || !prompt.trim()}>{busy === 'generate' ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}{busy === 'generate' ? 'در حال ساخت…' : 'اعمال درخواست'}</Button>
                  {data.ai.provider === 'template' && <p className="text-xs leading-6 text-muted-foreground">هوش مصنوعی هنوز به سامانه وصل نشده است؛ فعلاً سازنده داخلی از روی داده‌ها قالب پایه را می‌سازد. پس از اتصال (تنظیمات سامانه ← هوش مصنوعی) همین بخش درخواست شما را اجرا می‌کند. تا آن موقع می‌توانید از برگه «کد» داشبورد را ویرایش کنید.</p>}
                </>
              ) : <p className="text-sm text-muted-foreground">فقط سازنده داشبورد می‌تواند تغییر بدهد.</p>}
              <div className="space-y-3 border-t border-border pt-4">
                <p className="text-xs font-medium text-muted-foreground">درخواست‌های اخیر</p>
                {data.history.filter((h: any) => h.kind === 'generate').slice(0, 6).map((h: any) => (
                  <div key={h.id} className="rounded-control bg-muted/50 p-3 text-sm leading-7">
                    <p>{h.prompt || 'ساخت اولیه'}</p>
                    <p className="text-xs text-muted-foreground">نسخه {fa(h.version)} · {relTime(h.createdAt)}</p>
                  </div>
                ))}
              </div>
            </TabsContent>

            <TabsContent value="code" className="space-y-3 p-4">
              <CodeArea value={source} onChange={setSource} rows={22} ariaLabel="کد HTML داشبورد" />
              {isEditor && <div className="flex items-center gap-2">
                <Button size="sm" onClick={saveSource} disabled={!!busy || !sourceDirty}>{busy === 'source' ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}ذخیره به‌عنوان نسخه تازه</Button>
                {sourceDirty && <Button size="sm" variant="ghost" onClick={() => setSource(data.source)}>دور ریختن تغییرات</Button>}
              </div>}
              {data.warnings.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-medium text-muted-foreground">بررسی استاندارد</p>
                  {data.warnings.map((w: any) => <p key={w.code} className="flex gap-2 rounded-control bg-warning/10 p-2 text-xs leading-6"><AlertTriangle className="mt-1 size-3.5 shrink-0" />{w.message}</p>)}
                </div>
              )}
            </TabsContent>

            <TabsContent value="data" className="space-y-4 p-4">
              <Field label="دیتاست‌های این داشبورد" hint="فقط دیتاست‌هایی که اجازه استفاده از آن‌ها را دارید.">
                <MultiSelect aria-label="دیتاست‌ها" value={selected} onChange={setSelected} disabled={!isEditor}
                  options={(datasets.data?.datasets || data.datasets).map((x: any) => ({ value: String(x.id), label: x.name }))} />
              </Field>
              {isEditor && <Button size="sm" onClick={saveDatasets} disabled={!!busy || selected.join() === data.datasetIds.map(String).join()}>ذخیره انتخاب</Button>}
              <div className="space-y-2">
                <p className="text-xs font-medium text-muted-foreground">کلید هر دیتاست در کد</p>
                {data.datasets.map((x: any) => {
                  const b = d.bindings.find((bb: any) => bb.key === x.key);
                  return (
                    <div key={x.id} className="flex items-center justify-between gap-3 rounded-control border border-border px-3 py-2 text-sm">
                      <span className="min-w-0 truncate">{x.name}</span>
                      <span className="flex items-center gap-2"><code dir="ltr" className="text-xs">{x.key}</code>
                        {b ? <Badge variant={b.status === 'ok' ? 'success' : 'warning'}>{b.status === 'ok' ? 'وصل' : 'ناقص'}</Badge> : <Badge variant="secondary">استفاده نشده</Badge>}</span>
                    </div>
                  );
                })}
              </div>
              <p className="text-xs leading-6 text-muted-foreground">پس از تغییر داده‌ها، از برگه «هوش مصنوعی» بخواهید داشبورد با داده‌های تازه بازسازی شود.</p>
            </TabsContent>

            <TabsContent value="history" className="p-4">
              <ol className="space-y-3">
                {data.history.map((h: any) => {
                  const k = h.kind === 'generate' && h.provider === 'template' ? { label: 'ساخت با سازنده داخلی', icon: Sparkles } : KIND[h.kind] || { label: h.kind, icon: Info };
                  return (
                    <li key={h.id} className="flex gap-3">
                      <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-muted"><k.icon className="size-3.5" /></span>
                      <div className="min-w-0 flex-1 text-sm">
                        <p className="font-medium">{k.label}{h.version ? ` · نسخه ${fa(h.version)}` : ''}</p>
                        {(h.prompt || h.note) && <p className="text-xs leading-6 text-muted-foreground">{h.prompt || h.note}</p>}
                        <p className="text-xs text-muted-foreground">{h.user} · {faDateTime(h.createdAt)}</p>
                        {h.version && ['generate', 'edit', 'restore'].includes(h.kind) && (
                          <div className="mt-1 flex gap-3 text-xs">
                            <button type="button" className="text-brand" onClick={() => setPreviewVersion(h.version)}>پیش‌نمایش</button>
                            {isEditor && h.version !== d.currentVersion && <button type="button" className="text-muted-foreground hover:text-foreground" onClick={() => restore(h.version)}>بازگشت به این نسخه</button>}
                          </div>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ol>
            </TabsContent>
          </Tabs>
        </aside>
      </div>

      <Dialog open={dialog === 'submit'} onOpenChange={(o) => !o && setDialog(null)} title="ارسال برای انتشار" description="مدیر سامانه داشبورد را بررسی می‌کند؛ پس از تایید برای کاربران منتشر می‌شود."
        footer={<><Button variant="ghost" onClick={() => setDialog(null)}>انصراف</Button><Button onClick={submit} disabled={!!busy}><Send className="size-4" />ارسال</Button></>}>
        <div className="space-y-4">
          <Field label="بخش منو" hint="داشبورد در این بخش نمایش داده می‌شود."><GroupSelect value={form.groupId} onChange={(groupId) => setForm({ ...form, groupId })} ariaLabel="بخش منو" /></Field>
          <Field label="چه کسانی ببینند؟"><Select aria-label="دامنه انتشار" value={form.visibility} onChange={(e) => setForm({ ...form, visibility: e.target.value })}
            options={[{ value: 'private', label: 'کاربرانی که به این بخش دسترسی دارند' }, { value: 'organization', label: 'همه کاربران سازمان' }]} /></Field>
          <Field label="توضیح برای بررسی‌کننده (اختیاری)" htmlFor="sub-m"><Textarea id="sub-m" rows={3} value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} /></Field>
        </div>
      </Dialog>
      <Dialog open={dialog === 'approve'} onOpenChange={(o) => !o && setDialog(null)} title="تایید و انتشار" description={`نسخه ${fa(d.currentVersion)} برای ${d.visibility === 'organization' ? 'همه کاربران سازمان' : 'افراد مشخص‌شده'} منتشر می‌شود.`}
        footer={<><Button variant="ghost" onClick={() => setDialog(null)}>انصراف</Button><Button onClick={approve} disabled={!!busy}><CheckCircle2 className="size-4" />تایید و انتشار</Button></>}>
        <div className="space-y-4">
          <Field label="بخش منو"><GroupSelect value={form.groupId} onChange={(groupId) => setForm({ ...form, groupId })} ariaLabel="بخش منو برای انتشار" /></Field>
          <Field label="پیام برای سازنده (اختیاری)" htmlFor="ap-m"><Textarea id="ap-m" rows={3} value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} /></Field>
        </div>
      </Dialog>
      <Dialog open={dialog === 'reject'} onOpenChange={(o) => !o && setDialog(null)} title="برگرداندن برای اصلاح" description="سازنده پیام شما را می‌بیند و پس از اصلاح دوباره می‌فرستد."
        footer={<><Button variant="ghost" onClick={() => setDialog(null)}>انصراف</Button><Button variant="destructive" onClick={reject} disabled={!!busy || !form.message.trim()}><XCircle className="size-4" />برگرداندن</Button></>}>
        <Field label="چه چیزی باید اصلاح شود؟" htmlFor="rj-m"><Textarea id="rj-m" rows={4} value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} /></Field>
      </Dialog>
    </div>
  );
}
