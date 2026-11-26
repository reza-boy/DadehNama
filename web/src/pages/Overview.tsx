import * as React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { LayoutGrid, ArrowLeft, Eye, Workflow } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { get } from '@/lib/api';
import { fa } from '@/lib/utils';
import { relTime, faCount } from '@/lib/format';
import { RUN_STATUS } from '@/lib/labels';
import { DashboardStats } from '@/components/blocks/dashboard-stats';
import { BarChart } from '@/components/ui/chart';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader, SectionCard, useAsync, LoadingBlock, ErrorBox } from '@/components/app/common';
import { JALALI_MONTHS, toJalali } from '@/lib/jalali';

function dayLabel(iso: string) {
  const j = toJalali(new Date(`${iso}T12:00:00Z`));
  return `${fa(j.jd)} ${JALALI_MONTHS[j.jm - 1]}`;
}

/** Fill the last 14 days so the chart has a stable x-axis. */
function last14(rows: { day: string; [k: string]: any }[], key: (r: any) => number) {
  const map = new Map(rows.map((r) => [r.day, r]));
  return Array.from({ length: 14 }, (_, i) => {
    const d = new Date(Date.now() - (13 - i) * 86400000).toISOString().slice(0, 10);
    return { label: dayLabel(d), value: map.has(d) ? key(map.get(d)) : 0 };
  });
}

export default function OverviewPage() {
  const { me, can } = useAuth();
  const nav = useNavigate();
  const { data, loading, error } = useAsync((s) => get('/system/overview', s), []);
  const hour = new Date().getHours();
  const greet = hour < 12 ? 'صبح بخیر' : hour < 17 ? 'روز بخیر' : 'عصر بخیر';

  const stats = data ? [
    { label: 'داشبوردهای در دسترس', value: faCount(data.dashboards.total), unit: 'داشبورد' },
    { label: 'منتشرشده', value: faCount(data.dashboards.published), unit: 'داشبورد' },
    ...(data.datasets != null ? [{ label: 'دیتاست‌ها', value: faCount(data.datasets), unit: `از ${fa(data.connections)} اتصال` }] : []),
    ...(data.pipelines ? [{ label: 'پایپ‌لاین‌ها', value: faCount(data.pipelines.total), unit: data.pipelines.failed ? `${fa(data.pipelines.failed)} ناموفق` : 'همه سالم' }] : []),
    ...(data.users ? [{ label: 'کاربران فعال', value: faCount(data.users.active), unit: `از ${fa(data.users.total)}` }] : []),
  ].slice(0, 4) : [];

  return (
    <>
      <PageHeader title={`${greet}، ${me?.fullName}`} description="خلاصه‌ای از داشبوردها و وضعیت داده‌های سازمان"
        actions={can('dashboards.upload') && <Button onClick={() => nav('/dashboards?upload=1')}>آپلود داشبورد</Button>} />
      <ErrorBox error={error} className="mb-4" />
      {loading && !data ? <LoadingBlock rows={4} /> : data && (
        <div className="space-y-6">
          <DashboardStats items={stats} />
          <div className="grid gap-6 xl:grid-cols-3">
            <SectionCard className="xl:col-span-2" title="داشبوردهای اخیر"
              actions={<Link to="/dashboards" className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">همه داشبوردها<ArrowLeft className="size-4" /></Link>}>
              {data.recentDashboards.length === 0 ? (
                <EmptyState icon={LayoutGrid} title="هنوز داشبوردی با شما به اشتراک گذاشته نشده" description="وقتی داشبوردی منتشر شود و به شما دسترسی داده شود، اینجا نمایش داده می‌شود." />
              ) : (
                <ul className="divide-y divide-border">
                  {data.recentDashboards.map((d: any) => (
                    <li key={d.id}>
                      <Link to={d.status === 'published' ? `/d/${d.id}` : `/dashboards/${d.id}`} className="flex items-center gap-3 py-3 hover:text-brand">
                        <LayoutGrid className="size-4 text-muted-foreground" strokeWidth={1.5} />
                        <span className="flex-1 truncate text-sm font-medium">{d.title}</span>
                        <Badge variant={d.status === 'published' ? 'success' : 'warning'}>{d.status === 'published' ? 'منتشرشده' : 'پیش‌نویس'}</Badge>
                        <span className="hidden w-28 text-end text-xs text-muted-foreground sm:block">{relTime(d.updatedAt)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </SectionCard>
            <SectionCard title="پربازدیدترین‌ها">
              {data.popular.length === 0 ? <p className="text-sm text-muted-foreground">هنوز بازدیدی ثبت نشده است.</p> : (
                <ol className="space-y-3">
                  {data.popular.map((d: any, i: number) => (
                    <li key={d.id} className="flex items-center gap-3">
                      <span className="grid size-7 place-items-center rounded-full bg-secondary text-xs font-semibold">{fa(i + 1)}</span>
                      <Link to={`/d/${d.id}`} className="flex-1 truncate text-sm hover:text-brand">{d.title}</Link>
                      <span className="flex items-center gap-1 text-xs text-muted-foreground"><Eye className="size-3.5" />{fa(d.viewCount)}</span>
                    </li>
                  ))}
                </ol>
              )}
            </SectionCard>
          </div>
          {(data.runsByDay || data.activityByDay) && (
            <div className="grid gap-6 xl:grid-cols-3">
              {data.runsByDay && (
                <SectionCard className="xl:col-span-2" title="اجرای پایپ‌لاین‌ها در ۱۴ روز گذشته" description="تعداد اجراهای موفق در هر روز">
                  <BarChart data={last14(data.runsByDay, (r) => Number(r.success) || 0)} height={200} format={(n) => fa(n)} />
                </SectionCard>
              )}
              {data.recentRuns && (
                <SectionCard title="آخرین اجراها" actions={<Link to="/etl" className="text-sm text-muted-foreground hover:text-foreground">پایپ‌لاین‌ها</Link>}>
                  {data.recentRuns.length === 0 ? <p className="text-sm text-muted-foreground">هنوز اجرایی ثبت نشده است.</p> : (
                    <ul className="space-y-3">
                      {data.recentRuns.map((r: any) => (
                        <li key={r.id} className="flex items-center gap-3">
                          <Workflow className="size-4 text-muted-foreground" strokeWidth={1.5} />
                          <Link to={`/etl/${r.pipelineId}`} className="flex-1 truncate text-sm hover:text-brand">{r.name}</Link>
                          <Badge variant={RUN_STATUS[r.status]?.variant}>{RUN_STATUS[r.status]?.label}</Badge>
                          <span className="w-24 text-end text-xs text-muted-foreground">{relTime(r.startedAt)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </SectionCard>
              )}
              {!data.runsByDay && data.activityByDay && (
                <SectionCard className="xl:col-span-3" title="فعالیت کاربران در ۱۴ روز گذشته">
                  <BarChart data={last14(data.activityByDay, (r) => Number(r.n) || 0)} height={200} format={(n) => fa(n)} />
                </SectionCard>
              )}
            </div>
          )}
        </div>
      )}
    </>
  );
}
