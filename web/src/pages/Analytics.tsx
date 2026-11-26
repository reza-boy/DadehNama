import * as React from 'react';
import { Link } from 'react-router-dom';
import { Eye, Users, UserCheck, LogIn, LayoutGrid, Gauge, AlertTriangle, Clock, TrendingUp } from 'lucide-react';
import { get } from '@/lib/api';
import { cn, fa } from '@/lib/utils';
import { relTime, jalaliDayLabel, todayIsoInZone } from '@/lib/format';
import { Stat } from '@/components/ui/stat';
import { BarChart, LineChart } from '@/components/ui/chart';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { PageHeader, SectionCard, useAsync, ErrorBox, LoadingBlock } from '@/components/app/common';

const pct = (cur: number, prev: number) => (prev ? ((cur - prev) / prev) * 100 : undefined);
const WEEKDAYS = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه'];

/** Every day (platform timezone) in the period, so gaps show as zero instead of disappearing. */
function fillDays(rows: { day: string; [k: string]: any }[], days: number) {
  const map = new Map(rows.map((r) => [r.day, r]));
  const today = new Date(`${todayIsoInZone()}T12:00:00Z`);
  return Array.from({ length: days }, (_, i) => {
    const d = new Date(today.getTime() - (days - 1 - i) * 864e5).toISOString().slice(0, 10);
    const r = map.get(d) || {};
    return { day: d, views: r.views || 0, viewers: r.viewers || 0, active: r.active || 0 };
  });
}

/** A horizontal share bar, for lists ranked by one number. */
function ShareBar({ value, max }: { value: number; max: number }) {
  return <span className="block h-1.5 w-full overflow-hidden rounded-full bg-muted"><span className="block h-full rounded-full bg-brand" style={{ width: `${max ? Math.max(3, (value / max) * 100) : 0}%` }} /></span>;
}

export default function AnalyticsPage() {
  const [days, setDays] = React.useState('30');
  const { data, loading, error } = useAsync((s) => get(`/monitoring/usage?days=${days}`, s), [days]);
  const k = data?.kpis;
  const series = data ? fillDays(data.daily, data.days) : [];
  const step = Number(days) > 30 ? 7 : Number(days) > 7 ? 3 : 1;
  const label = (d: string, i: number) => (i % step === 0 || i === series.length - 1 ? jalaliDayLabel(d) : '');
  const maxGroup = Math.max(1, ...(data?.byGroup || []).map((g: any) => g.views));
  const maxTop = Math.max(1, ...(data?.topDashboards || []).map((d: any) => d.views));
  const peakHour = data ? data.hours.indexOf(Math.max(...data.hours)) : 0;

  return (
    <>
      <PageHeader title="آمار استفاده" description="چه کسانی، کِی و چه داشبوردهایی را می‌بینند؛ برای تصمیم درباره توسعه، اصلاح یا بازنشستگی داشبوردها."
        actions={<Tabs value={days} onValueChange={setDays}><TabsList>
          <TabsTrigger value="7">۷ روز</TabsTrigger><TabsTrigger value="30">۳۰ روز</TabsTrigger><TabsTrigger value="90">۹۰ روز</TabsTrigger>
        </TabsList></Tabs>} />
      <ErrorBox error={error} />
      {loading && !data ? <LoadingBlock rows={8} /> : data && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6 [&>*]:min-w-0">
            <Stat label={<span className="flex items-center gap-1.5"><Eye className="size-3.5" />بازدید داشبوردها</span>} value={fa(k.views.cur)} delta={pct(k.views.cur, k.views.prev)} />
            <Stat label={<span className="flex items-center gap-1.5"><Users className="size-3.5" />بازدیدکننده یکتا</span>} value={fa(k.viewers.cur)} delta={pct(k.viewers.cur, k.viewers.prev)} />
            <Stat label={<span className="flex items-center gap-1.5"><UserCheck className="size-3.5" />کاربران فعال</span>} value={fa(k.activeUsers.cur)} unit={`از ${fa(k.totalUsers)}`} delta={pct(k.activeUsers.cur, k.activeUsers.prev)} />
            <Stat label={<span className="flex items-center gap-1.5"><TrendingUp className="size-3.5" />نرخ استفاده</span>} value={`${fa(k.adoption)}٪`} unit="کاربران فعال" />
            <Stat label={<span className="flex items-center gap-1.5"><LogIn className="size-3.5" />ورود به سامانه</span>} value={fa(k.logins.cur)} delta={pct(k.logins.cur, k.logins.prev)} />
            <Stat label={<span className="flex items-center gap-1.5"><LayoutGrid className="size-3.5" />داشبوردهای دیده‌شده</span>} value={fa(k.viewedDashboards)} unit={`از ${fa(k.published)} منتشرشده`} />
          </div>

          <div className="grid gap-6 xl:grid-cols-2 [&>*]:min-w-0">
            <SectionCard title="بازدید روزانه" description={`میانگین ${fa(k.avgViewsPerViewer)} بازدید برای هر بازدیدکننده`}>
              <BarChart data={series.map((s, i) => ({ label: label(s.day, i), value: s.views }))} height={200} highlight={series.length - 1} />
            </SectionCard>
            <SectionCard title="کاربران فعال روزانه" description="کاربرانی که وارد شده یا داشبوردی دیده‌اند">
              <LineChart data={series.map((s, i) => ({ label: label(s.day, i), value: s.active }))} height={200} />
            </SectionCard>
          </div>

          <SectionCard title="پربازدیدترین داشبوردها" description="مقایسه با دوره قبل، سرعت بارگذاری داده و خطاها در همین دوره">
            {!data.topDashboards.length ? <p className="text-sm text-muted-foreground">در این دوره بازدیدی ثبت نشده است.</p> : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader><TableRow><TableHead className="w-8">#</TableHead><TableHead>داشبورد</TableHead><TableHead className="min-w-40">بازدید</TableHead><TableHead>بازدیدکننده</TableHead><TableHead>تغییر</TableHead><TableHead>زمان پاسخ داده</TableHead><TableHead>خطا</TableHead><TableHead>آخرین بازدید</TableHead></TableRow></TableHeader>
                  <TableBody>
                    {data.topDashboards.map((d: any, i: number) => {
                      const ch = pct(d.views, d.prevViews);
                      return (
                        <TableRow key={d.id}>
                          <TableCell className="tabular-nums text-muted-foreground">{fa(i + 1)}</TableCell>
                          <TableCell><Link to={`/dashboards/${d.id}`} className="font-medium hover:text-brand">{d.title}</Link>{d.group && <span className="block text-xs text-muted-foreground">{d.group}</span>}</TableCell>
                          <TableCell><div className="flex items-center gap-2"><span className="w-10 tabular-nums">{fa(d.views)}</span><ShareBar value={d.views} max={maxTop} /></div></TableCell>
                          <TableCell className="tabular-nums">{fa(d.viewers)}</TableCell>
                          <TableCell>{ch === undefined ? <Badge variant="secondary">تازه</Badge> : <span className={cn('tabular-nums text-xs font-semibold', ch >= 0 ? 'text-success' : 'text-destructive')}>{ch >= 0 ? '+' : '−'}{fa(Math.abs(Math.round(ch)))}٪</span>}</TableCell>
                          <TableCell className="tabular-nums text-xs">{d.avgMs == null ? '—' : <span className={cn(d.avgMs > 3000 && 'text-warning')}>{fa(d.avgMs)} ms</span>}</TableCell>
                          <TableCell>{d.errors ? <Badge variant="destructive">{fa(d.errors)}</Badge> : <span className="text-xs text-muted-foreground">—</span>}</TableCell>
                          <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{relTime(d.lastView)}</TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
          </SectionCard>

          <div className="grid gap-6 lg:grid-cols-2 xl:grid-cols-3 [&>*]:min-w-0">
            <SectionCard title="بازدید به تفکیک بخش" description="بخش‌های سطح اول">
              <ul className="space-y-3">
                {data.byGroup.map((g: any) => (
                  <li key={g.name} className="space-y-1.5 text-sm">
                    <div className="flex justify-between gap-3"><span className="truncate">{g.name}</span><span className="shrink-0 tabular-nums text-muted-foreground">{fa(g.views)} بازدید · {fa(g.dashboards)} داشبورد</span></div>
                    <ShareBar value={g.views} max={maxGroup} />
                  </li>
                ))}
              </ul>
            </SectionCard>
            <SectionCard title="ساعت‌های پربازدید" description={`اوج استفاده: ساعت ${fa(peakHour)} (به وقت سامانه)`}>
              <BarChart data={data.hours.map((v: number, h: number) => ({ label: h % 3 === 0 ? fa(h) : '', value: v }))} height={170} highlight={peakHour} />
            </SectionCard>
            <SectionCard title="روزهای هفته">
              <BarChart data={data.weekdays.map((v: number, i: number) => ({ label: WEEKDAYS[i].slice(0, 2), value: v }))} height={170} />
            </SectionCard>
          </div>

          <div className="grid gap-6 lg:grid-cols-2 xl:grid-cols-3 [&>*]:min-w-0">
            <SectionCard title="فعال‌ترین کاربران">
              {!data.topUsers.length ? <p className="text-sm text-muted-foreground">—</p> : (
                <ul className="divide-y divide-border text-sm">
                  {data.topUsers.map((u: any) => (
                    <li key={u.id} className="flex items-center gap-3 py-2">
                      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-secondary text-xs font-semibold">{u.name?.[0]}</span>
                      <span className="min-w-0 flex-1"><span className="block truncate">{u.name}</span><span className="block truncate text-xs text-muted-foreground">{u.group || '—'}</span></span>
                      <span className="shrink-0 text-end text-xs tabular-nums text-muted-foreground">{fa(u.views)} بازدید<br />{fa(u.dashboards)} داشبورد</span>
                    </li>
                  ))}
                </ul>
              )}
            </SectionCard>
            <SectionCard title="کاربران به تفکیک گروه" description={k.neverLoggedIn ? `${fa(k.neverLoggedIn)} کاربر هنوز هیچ‌وقت وارد نشده‌اند` : undefined}>
              <ul className="space-y-2 text-sm">
                {data.usersByGroup.sort((a: any, b: any) => b.users - a.users).map((g: any) => (
                  <li key={g.name} className="flex justify-between gap-3"><span className="truncate">{g.name}</span><span className="tabular-nums text-muted-foreground">{fa(g.users)} نفر</span></li>
                ))}
              </ul>
            </SectionCard>
            <SectionCard title={<span className="flex items-center gap-2"><AlertTriangle className="size-4 text-warning" />داشبوردهای بی‌بازدید</span>} description="منتشرشده ولی در این دوره دیده نشده‌اند؛ برای بازنگری یا حذف">
              {!data.unused.length ? <p className="text-sm text-muted-foreground">همه داشبوردهای منتشرشده دیده شده‌اند.</p> : (
                <ul className="space-y-2 text-sm">
                  {data.unused.map((d: any) => <li key={d.id}><Link to={`/dashboards/${d.id}`} className="hover:text-brand">{d.title}</Link>{d.group && <span className="block text-xs text-muted-foreground">{d.group}</span>}</li>)}
                </ul>
              )}
              {!!data.slowest.length && (
                <div className="mt-5 border-t border-border pt-4">
                  <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-muted-foreground"><Clock className="size-3.5" />کندترین داشبوردها (میانگین زمان پاسخ داده)</p>
                  <ul className="space-y-1.5 text-sm">{data.slowest.map((d: any) => <li key={d.id} className="flex justify-between gap-3"><span className="truncate">{d.title}</span><span className={cn('shrink-0 tabular-nums', d.avgMs > 3000 ? 'text-warning' : 'text-muted-foreground')}>{fa(d.avgMs)} ms</span></li>)}</ul>
                </div>
              )}
            </SectionCard>
          </div>
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><Gauge className="size-3.5" />وضعیت فنی (لاگ‌ها، پایگاه‌های داده و پایپ‌لاین‌ها) در <Link to="/admin/monitoring" className="text-brand">مانیتورینگ فنی</Link>.</p>
        </div>
      )}
    </>
  );
}
