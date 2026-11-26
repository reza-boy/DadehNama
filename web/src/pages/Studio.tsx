import * as React from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Sparkles, Plus, Loader2, Bot, LayoutTemplate, ClipboardCheck, ArrowLeft } from 'lucide-react';
import { get, post } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fa } from '@/lib/utils';
import { relTime } from '@/lib/format';
import { Button } from '@/components/ui/button';
import { Input, Field } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Dialog } from '@/components/ui/dialog';
import { MultiSelect } from '@/components/ui/multi-select';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { PageHeader, useAsync, ErrorBox, LoadingBlock } from '@/components/app/common';

/** Where a studio dashboard is in its life cycle, in one badge. */
export function studioState(d: any): { label: string; variant: any } {
  if (d.reviewState === 'pending') return { label: 'در انتظار تایید', variant: 'warning' };
  if (d.reviewState === 'rejected') return { label: 'نیاز به اصلاح', variant: 'destructive' };
  if (d.status === 'published' && d.publishedVersion && d.currentVersion !== d.publishedVersion) return { label: 'منتشرشده · تغییرات تازه', variant: 'brand' };
  if (d.status === 'published') return { label: 'منتشرشده', variant: 'success' };
  return { label: 'پیش‌نویس', variant: 'secondary' };
}

export function AiBadge({ ai }: { ai: any }) {
  if (!ai) return null;
  return ai.provider === 'template'
    ? <Badge variant="secondary" className="gap-1"><LayoutTemplate className="size-3.5" />سازنده داخلی (هوش مصنوعی وصل نیست)</Badge>
    : <Badge variant={ai.ready ? 'success' : 'warning'} className="gap-1"><Bot className="size-3.5" />{ai.ready ? `هوش مصنوعی: ${ai.model}` : 'هوش مصنوعی کامل تنظیم نشده'}</Badge>;
}

const PROMPT_IDEAS = [
  'یک نمای مدیریتی با سه شاخص اصلی در بالا و روند ماهانه زیر آن',
  'مقایسه مناطق با نمودار میله‌ای افقی و جدول جزئیات',
  'داشبورد ساده و خلوت برای نمایش روی تلویزیون سالن جلسات',
];

function NewDashboard({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const nav = useNavigate();
  const { data } = useAsync((s) => (open ? get('/studio/datasets', s) : Promise.resolve(null)), [open]);
  const [f, setF] = React.useState({ title: '', datasetIds: [] as string[], prompt: '' });
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<any>(null);
  const create = async () => {
    setBusy(true); setError(null);
    try {
      const r = await post('/studio/projects', { title: f.title, datasetIds: f.datasetIds.map(Number), prompt: f.prompt });
      nav(`/studio/${r.dashboard.id}`, { state: { note: r.note } });
    } catch (e) { setError(e); } finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="داشبورد جدید" description="داده‌ها را انتخاب کنید و بنویسید چه می‌خواهید ببینید؛ داشبورد اولیه ساخته می‌شود و بعد می‌توانید آن را تغییر دهید." className="max-w-xl"
      footer={<><Button variant="ghost" onClick={() => onOpenChange(false)}>انصراف</Button><Button onClick={create} disabled={busy || !f.title.trim() || !f.datasetIds.length}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}{busy ? 'در حال ساخت…' : 'ساخت داشبورد'}</Button></>}>
      <div className="space-y-4">
        <ErrorBox error={error} />
        <Field label="عنوان داشبورد" htmlFor="st-title"><Input id="st-title" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="مثلاً فروش منطقه‌ای" /></Field>
        <Field label="داده‌ها" hint="فقط دیتاست‌هایی که اجازه استفاده از آن‌ها را دارید نمایش داده می‌شوند.">
          <MultiSelect aria-label="دیتاست‌ها" placeholder="انتخاب دیتاست…" value={f.datasetIds} onChange={(v) => setF({ ...f, datasetIds: v })}
            options={(data?.datasets || []).map((d: any) => ({ value: String(d.id), label: `${d.name}${d.connection ? ` · ${d.connection}` : ''}` }))} />
        </Field>
        <Field label="چه داشبوردی می‌خواهید؟ (اختیاری)" htmlFor="st-prompt">
          <Textarea id="st-prompt" rows={3} maxLength={4000} value={f.prompt} onChange={(e) => setF({ ...f, prompt: e.target.value })} placeholder="مثلاً: سه شاخص اصلی بالا، روند ماهانه فروش و مقایسه مناطق" />
        </Field>
        <div className="flex flex-wrap gap-2">
          {PROMPT_IDEAS.map((p) => <button key={p} type="button" onClick={() => setF({ ...f, prompt: p })} className="rounded-full border border-border px-3 py-1 text-xs text-muted-foreground hover:bg-accent hover:text-foreground">{p}</button>)}
        </div>
      </div>
    </Dialog>
  );
}

export function ProjectCard({ d, to, extra }: { d: any; to: string; extra?: React.ReactNode }) {
  const st = studioState(d);
  return (
    <Link to={to} className="group flex flex-col gap-3 rounded-surface border border-border bg-card p-5 transition-colors hover:border-foreground/25">
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-base font-semibold leading-7">{d.title}</h2>
        <Badge variant={st.variant}>{st.label}</Badge>
      </div>
      <p className="text-xs text-muted-foreground">نسخه {fa(d.currentVersion || 0)}{d.publishedVersion ? ` · نسخه منتشرشده ${fa(d.publishedVersion)}` : ''} · {fa(d.datasetCount)} دیتاست · {relTime(d.updatedAt)}</p>
      {d.reviewState === 'rejected' && d.reviewNote && <p className="line-clamp-2 rounded-control bg-destructive/10 px-3 py-2 text-xs leading-6 text-destructive">{d.reviewNote}</p>}
      {extra}
      <span className="mt-auto flex items-center gap-1 text-xs text-muted-foreground group-hover:text-foreground">باز کردن در استودیو<ArrowLeft className="size-3.5" /></span>
    </Link>
  );
}

export default function StudioPage() {
  const { can } = useAuth();
  const [sp, setSp] = useSearchParams();
  const tab = sp.get('tab') || 'mine';
  const [creating, setCreating] = React.useState(false);
  const status = useAsync((s) => get('/studio/status', s), []);
  const mine = useAsync((s) => get('/studio/projects', s), []);
  const reviews = useAsync((s) => (can('dashboards.approve') ? get('/studio/reviews', s) : Promise.resolve({ reviews: [] })), []);

  return (
    <>
      <PageHeader title="استودیوی هوشمند داشبورد" description="داده‌هایتان را انتخاب کنید، داشبورد را با کمک هوش مصنوعی بسازید، روی داده واقعی امتحان و ویرایش کنید و برای انتشار بفرستید."
        actions={<Button onClick={() => setCreating(true)}><Plus className="size-4" />داشبورد جدید</Button>} />
      <div className="mb-6 flex flex-wrap items-center gap-2"><AiBadge ai={status.data?.ai} /></div>
      <ErrorBox error={mine.error || status.error} />
      <Tabs value={tab} onValueChange={(v) => setSp(v === 'mine' ? {} : { tab: v })} variant="underline">
        <TabsList className="mb-6">
          <TabsTrigger value="mine">داشبوردهای من</TabsTrigger>
          {can('dashboards.approve') && <TabsTrigger value="reviews"><span className="inline-flex items-center gap-1.5"><ClipboardCheck className="size-4" />در انتظار تایید{!!status.data?.pending && <Badge variant="warning">{fa(status.data.pending)}</Badge>}</span></TabsTrigger>}
        </TabsList>
        <TabsContent value="mine">
          {mine.loading && !mine.data ? <LoadingBlock rows={3} /> : !mine.data?.projects.length ? (
            <div className="flex flex-col items-center gap-3 rounded-surface border border-dashed border-border p-12 text-center">
              <span className="grid size-12 place-items-center rounded-full bg-brand/15 text-brand"><Sparkles className="size-6" /></span>
              <p className="font-medium">هنوز داشبوردی در استودیو نساخته‌اید</p>
              <p className="max-w-md text-sm leading-7 text-muted-foreground">با چند کلیک داده‌ها را انتخاب کنید؛ داشبورد اولیه ساخته می‌شود و روی داده واقعی قابل امتحان است.</p>
              <Button onClick={() => setCreating(true)}><Plus className="size-4" />اولین داشبورد را بسازید</Button>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{mine.data.projects.map((d: any) => <ProjectCard key={d.id} d={d} to={`/studio/${d.id}`} />)}</div>
          )}
        </TabsContent>
        <TabsContent value="reviews">
          {reviews.loading && !reviews.data ? <LoadingBlock rows={3} /> : !reviews.data?.reviews.length ? (
            <p className="rounded-surface border border-dashed border-border p-10 text-center text-sm text-muted-foreground">درخواست انتشاری در صف نیست.</p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {reviews.data.reviews.map((d: any) => <ProjectCard key={d.id} d={d} to={`/studio/${d.id}`} extra={<p className="text-xs text-muted-foreground">ارسال: {d.submittedBy?.fullName} · {relTime(d.submittedAt)}</p>} />)}
            </div>
          )}
        </TabsContent>
      </Tabs>
      <NewDashboard open={creating} onOpenChange={setCreating} />
    </>
  );
}
