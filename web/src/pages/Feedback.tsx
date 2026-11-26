import * as React from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { MessageSquare, Inbox, ExternalLink } from 'lucide-react';
import { get } from '@/lib/api';
import { fa } from '@/lib/utils';
import { relTime } from '@/lib/format';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { PageHeader, useAsync, ErrorBox, LoadingBlock } from '@/components/app/common';
import { ItemActions, FEEDBACK_STATUS, type Item } from '@/components/app/discussion';
import { ProjectCard } from './Studio';

/** Inbox of the data team and section stewards: comments to approve and feedback to answer. */
export default function FeedbackPage() {
  const [sp, setSp] = useSearchParams();
  const tab = sp.get('tab') || 'todo';
  const dashboard = sp.get('dashboard');
  const { data, loading, error, reload } = useAsync((s) => get(`/discussion/inbox${dashboard ? `?dashboard=${dashboard}` : ''}`, s), [dashboard]);
  const reviews = useAsync((s) => get('/studio/reviews', s), []);
  const items: Item[] = data?.items || [];
  const list = items.filter((x) =>
    tab === 'todo' ? (x.kind === 'comment' && x.status === 'pending') || (x.kind === 'feedback' && ['open', 'discussion', 'in_progress'].includes(x.status))
      : tab === 'feedback' ? x.kind === 'feedback'
        : x.kind === 'comment');
  const set = (k: string, v: string | null) => { const n = new URLSearchParams(sp); if (v) n.set(k, v); else n.delete(k); setSp(n); };

  return (
    <>
      <PageHeader title="نظرات و درخواست‌ها" description={data?.scope === 'all'
        ? 'همه نظرهای در انتظار تایید و درخواست‌های کاربران درباره داشبوردها. پاسخ شما برای فرستنده نمایش داده و به او اعلام می‌شود.'
        : 'نظرها و درخواست‌های داشبوردهای بخش‌هایی که ناظر داده آن‌ها هستید.'} />
      <ErrorBox error={error} />
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <Tabs value={tab} onValueChange={(v) => set('tab', v === 'todo' ? null : v)}>
          <TabsList>
            <TabsTrigger value="todo">نیازمند اقدام{!!data && ` (${fa(data.counts.pendingComments + data.counts.openFeedback)})`}</TabsTrigger>
            <TabsTrigger value="publish">درخواست‌های انتشار{!!reviews.data?.reviews.length && ` (${fa(reviews.data.reviews.length)})`}</TabsTrigger>
            <TabsTrigger value="feedback">همه درخواست‌ها</TabsTrigger>
            <TabsTrigger value="comments">همه نظرها</TabsTrigger>
          </TabsList>
        </Tabs>
        {dashboard && <button type="button" className="text-sm text-brand" onClick={() => set('dashboard', null)}>نمایش همه داشبوردها</button>}
      </div>
      {tab === 'publish' ? (
        !reviews.data?.reviews.length ? <p className="rounded-surface border border-dashed border-border p-10 text-center text-sm text-muted-foreground">درخواست انتشاری برای بخش‌های شما در صف نیست.</p> : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {reviews.data.reviews.map((r: any) => <ProjectCard key={r.id} d={r} to={`/studio/${r.id}`} extra={<p className="text-xs text-muted-foreground">ارسال: {r.submittedBy?.fullName} · {relTime(r.submittedAt)}{r.group ? ` · ${r.group.name}` : ''}</p>} />)}
          </div>
        )
      ) : loading && !data ? <LoadingBlock rows={5} /> : !list.length ? (
        <div className="flex flex-col items-center gap-2 rounded-surface border border-dashed border-border p-12 text-center text-sm text-muted-foreground">
          <Inbox className="size-8" />{tab === 'todo' ? 'موردی در انتظار اقدام نیست.' : 'موردی ثبت نشده است.'}
        </div>
      ) : (
        <div className="space-y-3">
          {list.map((x) => (
            <article key={x.id} className="rounded-surface border border-border bg-card p-4">
              <div className="flex flex-wrap items-center gap-2">
                {x.kind === 'comment'
                  ? <Badge variant={x.status === 'pending' ? 'warning' : x.status === 'approved' ? 'success' : 'destructive'} className="gap-1"><MessageSquare className="size-3" />{x.status === 'pending' ? 'نظر در انتظار تایید' : x.status === 'approved' ? 'نظر منتشرشده' : 'نظر ردشده'}</Badge>
                  : <><Badge variant="secondary">{x.categoryLabel}</Badge><Badge variant={FEEDBACK_STATUS[x.status]?.variant}>{FEEDBACK_STATUS[x.status]?.label}</Badge></>}
                <Link to={`/d/${x.dashboard!.id}?discuss=1`} className="flex items-center gap-1 text-sm font-medium hover:text-brand">{x.dashboard!.title}<ExternalLink className="size-3.5" /></Link>
                {x.dashboard!.group && <span className="text-xs text-muted-foreground">{x.dashboard!.group}</span>}
                <span className="ms-auto text-xs text-muted-foreground">{x.author?.name} · {relTime(x.createdAt)}</span>
              </div>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-7">{x.body}</p>
              {!!x.replies.length && (
                <ul className="mt-2 space-y-2 border-s-2 border-brand/40 ps-3">
                  {x.replies.map((r) => <li key={r.id} className="text-sm leading-7"><p className="whitespace-pre-wrap">{r.body}</p><p className="text-xs text-muted-foreground">{r.author?.name} · {relTime(r.createdAt)}</p></li>)}
                </ul>
              )}
              <ItemActions x={x} canModerate onDone={reload} />
            </article>
          ))}
        </div>
      )}
    </>
  );
}
