import * as React from 'react';
import { X, Lightbulb, MessageSquare, Send, Pin, PinOff, Trash2, Check, Ban, Clock, CornerDownLeft, Pencil } from 'lucide-react';
import { get, post, patch, del } from '@/lib/api';
import { cn, fa } from '@/lib/utils';
import { relTime } from '@/lib/format';
import { Button } from '@/components/ui/button';
import { Input, Field } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { useToast } from '@/components/ui/toast';
import { ErrorBox } from '@/components/app/common';

export type Item = {
  id: number; kind: string; category: string | null; categoryLabel: string | null; title: string | null; body: string; status: string; pinned: boolean;
  reviewNote: string | null; createdAt: string; author: { id: number; name: string } | null; mine?: boolean; replies: Item[];
  dashboard?: { id: number; title: string; group: string | null };
};
type Data = { canModerate: boolean; insights: Item[]; comments: Item[]; feedback: Item[]; categories: Record<string, string>; pending: number };

export const FEEDBACK_STATUS: Record<string, { label: string; variant: any }> = {
  open: { label: 'دریافت شد', variant: 'secondary' },
  discussion: { label: 'نیاز به گفت‌وگو', variant: 'brand' },
  in_progress: { label: 'تایید شد، در حال انجام', variant: 'warning' },
  done: { label: 'انجام شد', variant: 'success' },
  declined: { label: 'رد شد', variant: 'destructive' },
};

export function useDiscussion(dashboardId: number | string | undefined) {
  const [data, setData] = React.useState<Data | null>(null);
  const load = React.useCallback(() => { if (dashboardId) get<Data>(`/discussion/dashboard/${dashboardId}`).then(setData).catch(() => setData(null)); }, [dashboardId]);
  React.useEffect(load, [load]);
  return { data, reload: load };
}

function Meta({ x }: { x: Item }) {
  return <p className="text-xs text-muted-foreground">{x.author?.name || '—'} · {relTime(x.createdAt)}</p>;
}

function Replies({ x }: { x: Item }) {
  if (!x.replies.length) return null;
  return (
    <ul className="mt-2 space-y-2 border-s-2 border-brand/40 ps-3">
      {x.replies.map((r) => <li key={r.id} className="text-sm leading-7"><p className="whitespace-pre-wrap">{r.body}</p><Meta x={r} /></li>)}
    </ul>
  );
}

/** Reply box + moderation actions shared by the drawer and the inbox page. */
export function ItemActions({ x, canModerate, onDone }: { x: Item; canModerate: boolean; onDone: () => void }) {
  const { toast } = useToast();
  const [reply, setReply] = React.useState('');
  const [open, setOpen] = React.useState(false);
  const [error, setError] = React.useState<any>(null);
  const act = async (fn: () => Promise<any>, msg?: string) => { setError(null); try { await fn(); if (msg) toast({ title: msg, variant: 'success' }); onDone(); } catch (e) { setError(e); } };
  const canReply = canModerate || (x.kind === 'feedback' && x.mine);
  return (
    <div className="mt-2 space-y-2">
      <ErrorBox error={error} />
      <div className="flex flex-wrap items-center gap-2">
        {canModerate && x.kind === 'comment' && x.status === 'pending' && <>
          <Button size="sm" onClick={() => act(() => post(`/discussion/${x.id}/review`, { action: 'approve' }), 'نظر منتشر شد')}><Check className="size-4" />تایید و انتشار</Button>
          <Button size="sm" variant="ghost" onClick={() => act(() => post(`/discussion/${x.id}/review`, { action: 'reject' }), 'نظر رد شد')}><Ban className="size-4" />رد</Button>
        </>}
        {canModerate && x.kind === 'feedback' && (
          <div className="w-56"><Select aria-label="وضعیت درخواست" value={x.status} onChange={(e) => act(() => post(`/discussion/${x.id}/status`, { status: e.target.value }), 'وضعیت به‌روز شد')}
            options={Object.entries(FEEDBACK_STATUS).map(([value, v]) => ({ value, label: v.label }))} /></div>
        )}
        {canReply && !open && <Button size="sm" variant="ghost" onClick={() => setOpen(true)}><CornerDownLeft className="size-4" />{canModerate ? 'پاسخ / توضیح' : 'پیگیری'}</Button>}
        {(canModerate || (x.mine && (x.kind !== 'comment' || x.status === 'pending'))) && (
          <Button size="sm" variant="ghost" aria-label="حذف" onClick={() => act(() => del(`/discussion/${x.id}`), 'حذف شد')}><Trash2 className="size-4" /></Button>
        )}
      </div>
      {open && (
        <div className="space-y-2">
          <Textarea rows={3} value={reply} onChange={(e) => setReply(e.target.value)} placeholder={canModerate ? 'پاسخ یا توضیح تیم حکمرانی داده…' : 'توضیح بیشتر…'} aria-label="متن پاسخ" />
          <div className="flex gap-2">
            <Button size="sm" disabled={!reply.trim()} onClick={() => act(() => post(`/discussion/${x.id}/reply`, { body: reply }), 'پاسخ ثبت شد').then(() => { setReply(''); setOpen(false); })}><Send className="size-4" />ارسال</Button>
            <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>انصراف</Button>
          </div>
        </div>
      )}
    </div>
  );
}

function InsightCard({ x, canModerate, onDone }: { x: Item; canModerate: boolean; onDone: () => void }) {
  const [edit, setEdit] = React.useState(false);
  const [f, setF] = React.useState({ title: x.title || '', body: x.body });
  return (
    <article className={cn('rounded-control border p-3', x.pinned ? 'border-brand/50 bg-brand/5' : 'border-border')}>
      {edit ? (
        <div className="space-y-2">
          <Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} aria-label="عنوان یادداشت" />
          <Textarea rows={4} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} aria-label="متن یادداشت" />
          <div className="flex gap-2"><Button size="sm" onClick={async () => { await patch(`/discussion/${x.id}`, f); setEdit(false); onDone(); }}>ذخیره</Button><Button size="sm" variant="ghost" onClick={() => setEdit(false)}>انصراف</Button></div>
        </div>
      ) : (
        <>
          <div className="flex items-start gap-2">
            <Lightbulb className="mt-1 size-4 shrink-0 text-brand" />
            <div className="min-w-0 flex-1">
              {x.title && <p className="font-medium">{x.title}</p>}
              <p className="whitespace-pre-wrap text-sm leading-7">{x.body}</p>
              <Meta x={x} />
            </div>
            {x.pinned && <Badge variant="brand">روی داشبورد</Badge>}
          </div>
          {canModerate && (
            <div className="mt-2 flex gap-1">
              <Button size="sm" variant="ghost" onClick={async () => { await patch(`/discussion/${x.id}`, { pinned: !x.pinned }); onDone(); }}>{x.pinned ? <><PinOff className="size-4" />برداشتن از روی داشبورد</> : <><Pin className="size-4" />نمایش روی داشبورد</>}</Button>
              <Button size="sm" variant="ghost" aria-label="ویرایش" onClick={() => setEdit(true)}><Pencil className="size-4" /></Button>
              <Button size="sm" variant="ghost" aria-label="حذف" onClick={async () => { await del(`/discussion/${x.id}`); onDone(); }}><Trash2 className="size-4" /></Button>
            </div>
          )}
        </>
      )}
    </article>
  );
}

/** Pinned analysis note shown as a banner over the dashboard. */
export function InsightBanner({ data, onOpen }: { data: Data | null; onOpen: () => void }) {
  const pinned = data?.insights.find((x) => x.pinned);
  const [hidden, setHidden] = React.useState<number | null>(null);
  if (!pinned || hidden === pinned.id) return null;
  return (
    <div className="flex items-start gap-3 border-b border-brand/30 bg-brand/10 px-4 py-2.5 text-sm">
      <Lightbulb className="mt-0.5 size-4 shrink-0 text-brand" />
      <p className="min-w-0 flex-1 leading-7"><strong>{pinned.title || 'یادداشت تحلیلی'}:</strong> <span className="line-clamp-2 inline">{pinned.body}</span>
        <button type="button" onClick={onOpen} className="ms-2 text-xs text-brand underline-offset-4 hover:underline">بیشتر</button></p>
      <button type="button" aria-label="بستن یادداشت" onClick={() => setHidden(pinned.id)} className="text-muted-foreground hover:text-foreground"><X className="size-4" /></button>
    </div>
  );
}

/** Side panel beside the dashboard: analysis notes, comments, feedback to the data team. */
export function DiscussionPanel({ dashboardId, data, reload, onClose }: { dashboardId: string | number; data: Data | null; reload: () => void; onClose: () => void }) {
  const { toast } = useToast();
  const [tab, setTab] = React.useState('insights');
  const [comment, setComment] = React.useState('');
  const [fb, setFb] = React.useState({ category: 'suggestion', body: '' });
  const [ins, setIns] = React.useState({ title: '', body: '', pinned: false });
  const [error, setError] = React.useState<any>(null);
  const send = async (body: any, msg: string, reset: () => void) => {
    setError(null);
    try { await post(`/discussion/dashboard/${dashboardId}`, body); toast({ title: msg, variant: 'success' }); reset(); reload(); } catch (e) { setError(e); }
  };
  const mod = !!data?.canModerate;
  return (
    <aside className="flex h-full w-full flex-col border-s border-border bg-card sm:w-[380px]" aria-label="گفت‌وگو درباره داشبورد">
      <div className="flex items-center justify-between border-b border-border px-4 py-3">
        <p className="flex items-center gap-2 font-medium"><MessageSquare className="size-4" />گفت‌وگو و یادداشت‌ها</p>
        <Button variant="ghost" size="icon" aria-label="بستن" onClick={onClose}><X className="size-5" /></Button>
      </div>
      <Tabs value={tab} onValueChange={setTab} variant="underline">
        <div className="overflow-x-auto border-b border-border px-2">
          <TabsList>
            <TabsTrigger value="insights">تحلیل‌ها{!!data?.insights.length && ` (${fa(data.insights.length)})`}</TabsTrigger>
            <TabsTrigger value="comments">نظرها{!!data?.comments.length && ` (${fa(data.comments.length)})`}{mod && !!data?.pending && <Badge variant="warning" className="ms-1">{fa(data.pending)}</Badge>}</TabsTrigger>
            <TabsTrigger value="feedback">تیم حکمرانی داده</TabsTrigger>
          </TabsList>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <ErrorBox error={error} className="m-4" />
          <TabsContent value="insights" className="space-y-3 p-4">
            {mod && (
              <div className="space-y-2 rounded-control border border-dashed border-border p-3">
                <p className="text-xs text-muted-foreground">یادداشت تحلیلی برای خوانندگان این داشبورد</p>
                <Input placeholder="عنوان (اختیاری)" value={ins.title} onChange={(e) => setIns({ ...ins, title: e.target.value })} aria-label="عنوان یادداشت" />
                <Textarea rows={3} placeholder="مثلاً: افت فروش آبان به دلیل تعطیلات است و در آذر جبران شده." value={ins.body} onChange={(e) => setIns({ ...ins, body: e.target.value })} aria-label="متن یادداشت" />
                <label className="flex items-center justify-between gap-2 text-xs">نمایش روی داشبورد<Switch checked={ins.pinned} onCheckedChange={(pinned) => setIns({ ...ins, pinned })} aria-label="نمایش روی داشبورد" /></label>
                <Button size="sm" disabled={!ins.body.trim()} onClick={() => send({ kind: 'insight', ...ins }, 'یادداشت منتشر شد', () => setIns({ title: '', body: '', pinned: false }))}><Lightbulb className="size-4" />انتشار یادداشت</Button>
              </div>
            )}
            {!data?.insights.length ? <p className="text-sm text-muted-foreground">هنوز یادداشت تحلیلی برای این داشبورد نوشته نشده است.</p>
              : data.insights.map((x) => <InsightCard key={x.id} x={x} canModerate={mod} onDone={reload} />)}
          </TabsContent>

          <TabsContent value="comments" className="space-y-3 p-4">
            <div className="space-y-2">
              <Textarea rows={3} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="نظر یا پرسش خود را درباره این داشبورد بنویسید…" aria-label="متن نظر" />
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-muted-foreground">{mod ? 'نظر شما بی‌درنگ منتشر می‌شود.' : 'پس از تایید ناظر داده بخش برای همه نمایش داده می‌شود.'}</p>
                <Button size="sm" disabled={!comment.trim()} onClick={() => send({ kind: 'comment', body: comment }, mod ? 'نظر منتشر شد' : 'نظر برای تایید ارسال شد', () => setComment(''))}><Send className="size-4" />ارسال</Button>
              </div>
            </div>
            {!data?.comments.length ? <p className="text-sm text-muted-foreground">هنوز نظری ثبت نشده است.</p> : data.comments.map((x) => (
              <article key={x.id} className={cn('rounded-control border p-3', x.status === 'pending' ? 'border-warning/40' : 'border-border')}>
                <div className="flex items-start justify-between gap-2"><Meta x={x} />
                  {x.status === 'pending' && <Badge variant="warning" className="gap-1"><Clock className="size-3" />در انتظار تایید</Badge>}
                  {x.status === 'rejected' && <Badge variant="destructive">منتشر نشد</Badge>}
                </div>
                <p className="mt-1 whitespace-pre-wrap text-sm leading-7">{x.body}</p>
                <Replies x={x} />
                <ItemActions x={x} canModerate={mod} onDone={reload} />
              </article>
            ))}
          </TabsContent>

          <TabsContent value="feedback" className="space-y-3 p-4">
            <div className="space-y-2 rounded-control border border-border p-3">
              <p className="text-xs leading-6 text-muted-foreground">پیشنهاد، مشکل داده یا درخواست تغییر را مستقیم برای تیم حکمرانی داده بفرستید. این بخش خصوصی است و فقط شما و تیم حکمرانی داده آن را می‌بینید.</p>
              <Field label="نوع"><Select aria-label="نوع درخواست" value={fb.category} onChange={(e) => setFb({ ...fb, category: e.target.value })} options={Object.entries(data?.categories || {}).map(([value, label]) => ({ value, label }))} /></Field>
              <Textarea rows={3} value={fb.body} onChange={(e) => setFb({ ...fb, body: e.target.value })} placeholder="مثلاً: ستون «فروش خالص» با گزارش مالی هم‌خوان نیست؛ لطفاً بررسی شود." aria-label="متن درخواست" />
              <Button size="sm" disabled={!fb.body.trim()} onClick={() => send({ kind: 'feedback', ...fb }, 'برای تیم حکمرانی داده ارسال شد', () => setFb({ ...fb, body: '' }))}><Send className="size-4" />ارسال به تیم حکمرانی داده</Button>
            </div>
            {!!data?.feedback.length && <p className="text-xs font-medium text-muted-foreground">{mod ? 'درخواست‌های این داشبورد' : 'درخواست‌های من'}</p>}
            {data?.feedback.map((x) => (
              <article key={x.id} className="rounded-control border border-border p-3">
                <div className="flex flex-wrap items-center gap-2"><Badge variant="secondary">{x.categoryLabel}</Badge><Badge variant={FEEDBACK_STATUS[x.status]?.variant}>{FEEDBACK_STATUS[x.status]?.label}</Badge></div>
                <p className="mt-2 whitespace-pre-wrap text-sm leading-7">{x.body}</p>
                <Meta x={x} />
                <Replies x={x} />
                <ItemActions x={x} canModerate={mod} onDone={reload} />
              </article>
            ))}
          </TabsContent>
        </div>
      </Tabs>
    </aside>
  );
}
