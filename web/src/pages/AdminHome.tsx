import * as React from 'react';
import { Link } from 'react-router-dom';
import { MessagesSquare, ClipboardCheck, Users, FolderTree, ShieldCheck, Database, Table2, Workflow, Activity, LayoutGrid, AlertTriangle, ArrowLeft } from 'lucide-react';
import { get } from '@/lib/api';
import { useAuth, formalName } from '@/lib/auth';
import { cn, fa } from '@/lib/utils';
import { relTime } from '@/lib/format';
import { PageHeader, SectionCard, useAsync, ErrorBox, LoadingBlock } from '@/components/app/common';
import { ProjectCard } from './Studio';

type Tile = { to: string; icon: React.ComponentType<{ className?: string }>; label: string; value: number; note?: string; alert?: boolean };

/** Admin landing page: what needs attention first, then one tile per area the viewer manages. */
export default function AdminHomePage() {
  const { me, can } = useAuth();
  const { data, loading, error } = useAsync((s) => get('/system/admin-summary', s), []);
  const reviews = useAsync((s) => (can('dashboards.approve') ? get('/studio/reviews', s) : Promise.resolve({ reviews: [] })), []);
  if (loading && !data) return <LoadingBlock rows={6} />;
  const d = data || {};
  const tiles: Tile[] = [
    d.pendingReviews !== undefined && { to: '/admin/reviews', icon: ClipboardCheck, label: 'در انتظار تایید', value: d.pendingReviews, alert: d.pendingReviews > 0 },
    d.feedback && { to: '/feedback', icon: MessagesSquare, label: 'نظرات و درخواست‌ها', value: d.feedback.pendingComments + d.feedback.openFeedback, note: `${fa(d.feedback.pendingComments)} نظر در انتظار تایید · ${fa(d.feedback.openFeedback)} درخواست باز`, alert: d.feedback.pendingComments + d.feedback.openFeedback > 0 },
    d.users && { to: '/admin/users', icon: Users, label: 'کاربران فعال', value: d.users.active, note: d.users.withoutGroup ? `${fa(d.users.withoutGroup)} بدون گروه` : `از ${fa(d.users.total)}`, alert: d.users.withoutGroup > 0 },
    d.groups && { to: '/admin/groups', icon: FolderTree, label: 'گروه‌ها و بخش‌ها', value: d.groups.total, note: d.groups.unfiledDashboards ? `${fa(d.groups.unfiledDashboards)} داشبورد بدون گروه` : undefined },
    d.roles !== undefined && { to: '/admin/roles', icon: ShieldCheck, label: 'نقش‌ها', value: d.roles },
    d.connections && { to: '/connections', icon: Database, label: 'اتصال‌ها', value: d.connections.total, note: d.connections.failing ? `${fa(d.connections.failing)} اتصال قطع` : 'همه سالم', alert: d.connections.failing > 0 },
    d.datasets !== undefined && { to: '/datasets', icon: Table2, label: 'دیتاست‌ها', value: d.datasets },
    d.pipelines && { to: '/etl', icon: Workflow, label: 'پایپ‌لاین‌ها', value: d.pipelines.total, note: d.pipelines.failed24h ? `${fa(d.pipelines.failed24h)} اجرای ناموفق در ۲۴ ساعت` : 'بدون خطا در ۲۴ ساعت', alert: d.pipelines.failed24h > 0 },
    d.errors24h !== undefined && { to: '/admin/monitoring?tab=errors', icon: Activity, label: 'خطاها در ۲۴ ساعت', value: d.errors24h, alert: d.errors24h > 0 },
    d.dashboards && { to: '/dashboards', icon: LayoutGrid, label: 'داشبوردهای منتشرشده', value: d.dashboards.published, note: `${fa(d.dashboards.drafts)} پیش‌نویس` },
  ].filter(Boolean) as Tile[];

  return (
    <>
      <PageHeader title="پیشخوان مدیریت" description={`${formalName(me)}، بخش‌های زیر در حوزه مدیریت شما قرار دارد. موارد نیازمند اقدام با رنگ هشدار مشخص شده‌اند.`} />
      <ErrorBox error={error} />
      <div className="mb-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {tiles.map((t) => (
          <Link key={t.to} to={t.to} className={cn('group flex items-start gap-4 rounded-surface border bg-card p-5 transition-colors hover:border-foreground/25', t.alert ? 'border-warning/50' : 'border-border')}>
            <span className={cn('grid size-10 shrink-0 place-items-center rounded-control', t.alert ? 'bg-warning/15 text-warning' : 'bg-muted text-muted-foreground')}><t.icon className="size-5" /></span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm text-muted-foreground">{t.label}</span>
              <span className="block font-display text-2xl tabular-nums">{fa(t.value)}</span>
              {t.note && <span className={cn('mt-1 flex items-center gap-1 text-xs', t.alert ? 'text-warning' : 'text-muted-foreground')}>{t.alert && <AlertTriangle className="size-3.5" />}{t.note}</span>}
            </span>
            <ArrowLeft className="mt-1 size-4 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
          </Link>
        ))}
      </div>
      {!!reviews.data?.reviews.length && (
        <SectionCard title="آخرین درخواست‌های انتشار" actions={<Link to="/admin/reviews" className="text-sm text-brand">همه</Link>}>
          <div className="grid gap-4 md:grid-cols-2">
            {reviews.data.reviews.slice(0, 4).map((r: any) => <ProjectCard key={r.id} d={r} to={`/studio/${r.id}`} extra={<p className="text-xs text-muted-foreground">ارسال: {r.submittedBy?.fullName} · {relTime(r.submittedAt)}</p>} />)}
          </div>
        </SectionCard>
      )}
    </>
  );
}

export function AdminReviewsPage() {
  const { data, loading, error } = useAsync((s) => get('/studio/reviews', s), []);
  return (
    <>
      <PageHeader title="صف تایید انتشار" description="داشبوردهایی که سازندگان برای انتشار فرستاده‌اند. هر کدام را روی داده واقعی بررسی کنید و تایید یا برای اصلاح برگردانید." />
      <ErrorBox error={error} />
      {loading && !data ? <LoadingBlock rows={3} /> : !data?.reviews.length ? (
        <p className="rounded-surface border border-dashed border-border p-10 text-center text-sm text-muted-foreground">درخواست انتشاری در صف نیست.</p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {data.reviews.map((r: any) => <ProjectCard key={r.id} d={r} to={`/studio/${r.id}`} extra={<p className="text-xs text-muted-foreground">ارسال: {r.submittedBy?.fullName} · {relTime(r.submittedAt)}{r.group ? ` · بخش: ${r.group.name}` : ''}</p>} />)}
        </div>
      )}
    </>
  );
}
