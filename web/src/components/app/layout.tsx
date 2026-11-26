import * as React from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, LayoutGrid, Database, Table2, Workflow, Users, ShieldCheck, ScrollText, Settings, BookOpen,
  Menu, Bell, Sun, Moon, LogOut, UserRound, X, ChevronDown, Activity, Sparkles, FolderTree, Gauge, ClipboardCheck, Shield, BarChart3, MessagesSquare, Megaphone,
} from 'lucide-react';
import { Sidebar, SidebarGroup, SidebarItem } from '@/components/ui/sidebar';
import { Button } from '@/components/ui/button';
import { DropdownMenu } from '@/components/ui/dropdown-menu';
import { useToast } from '@/components/ui/toast';
import { BrandMark } from './brand';
import { GroupMenu } from './group-menu';
import { QuickSearch } from './quick-search';
import { cn, fa } from '@/lib/utils';
import { useAuth } from '@/lib/auth';
import { get, post } from '@/lib/api';
import { relTime } from '@/lib/format';

type NavItem = { to: string; label: string; icon: React.ComponentType<{ className?: string }>; perms?: string[]; any?: boolean; end?: boolean; steward?: boolean };
type NavSection = { title?: string; items: NavItem[] };

/** User view: what people come to see and build. */
const USER_NAV: NavSection[] = [
  { items: [
    { to: '/', label: 'میز کار', icon: LayoutDashboard },
    { to: '/dashboards', label: 'همه داشبوردها', icon: LayoutGrid, perms: ['dashboards.view'] },
  ] },
  { title: 'داده و تحلیل', items: [
    { to: '/feedback', label: 'نظرات و درخواست‌ها', icon: MessagesSquare, perms: ['feedback.manage', 'dashboards.admin'], any: true, steward: true },
  ] },
  { title: 'ساخت داشبورد', items: [
    { to: '/studio', label: 'استودیو داشبورد', icon: Sparkles, perms: ['studio.use'] },
    { to: '/kit', label: 'راهنمای ساخت داشبورد', icon: BookOpen, perms: ['dashboards.upload', 'dashboards.bind', 'datasets.manage', 'studio.use'], any: true },
  ] },
];

/** Admin view: operating the platform. Each item appears only with its permission. */
const ADMIN_NAV: NavSection[] = [
  { items: [
    { to: '/admin', label: 'پیشخوان مدیریت', icon: Gauge, end: true },
    { to: '/admin/reviews', label: 'صف تایید انتشار', icon: ClipboardCheck, perms: ['dashboards.approve'] },
    { to: '/feedback', label: 'نظرات و درخواست‌ها', icon: MessagesSquare, perms: ['feedback.manage'] },
  ] },
  { title: 'داده', items: [
    { to: '/connections', label: 'اتصال‌ها', icon: Database, perms: ['connections.view'] },
    { to: '/datasets', label: 'دیتاست‌ها', icon: Table2, perms: ['datasets.view'] },
    { to: '/etl', label: 'پایپ‌لاین‌های ETL', icon: Workflow, perms: ['etl.view'] },
  ] },
  { title: 'کاربران و دسترسی', items: [
    { to: '/admin/users', label: 'کاربران', icon: Users, perms: ['users.view'] },
    { to: '/admin/groups', label: 'گروه‌ها و بخش‌ها', icon: FolderTree, perms: ['groups.manage'] },
    { to: '/admin/roles', label: 'نقش‌ها و مجوزها', icon: ShieldCheck, perms: ['roles.view'] },
  ] },
  { title: 'پایش', items: [
    { to: '/admin/analytics', label: 'آمار استفاده', icon: BarChart3, perms: ['monitoring.view'] },
    { to: '/admin/monitoring', label: 'مانیتورینگ فنی', icon: Activity, perms: ['monitoring.view'] },
    { to: '/admin/audit', label: 'گزارش رویدادها', icon: ScrollText, perms: ['audit.view'] },
  ] },
  { title: 'سامانه', items: [
    { to: '/admin/news', label: 'اخبار و اطلاعیه‌ها', icon: Megaphone, perms: ['news.manage'] },
    { to: '/admin/settings', label: 'تنظیمات سامانه', icon: Settings, perms: ['settings.manage'] },
  ] },
];

const ADMIN_PREFIXES = ['/admin', '/connections', '/datasets', '/etl'];
export const isAdminPath = (path: string) => ADMIN_PREFIXES.some((p) => path === p || path.startsWith(`${p}/`));

/** Admin items this user may open (empty = no admin panel for them). */
export function useAdminItems() {
  const { can, canAny } = useAuth();
  return ADMIN_NAV.flatMap((g) => g.items).filter((i) => i.to !== '/admin' && (!i.perms || (i.any ? canAny(...i.perms) : can(...i.perms))));
}

function Brand({ orgName, appName, logoUrl }: { orgName: string; appName: string; logoUrl: string | null }) {
  return (
    <div className="flex items-center gap-2.5">
      <BrandMark logoUrl={logoUrl} className="size-8" alt={`لوگوی ${appName}`} />
      <div className="min-w-0 leading-5">
        <div className="truncate text-sm font-bold">{appName}</div>
        <div className="truncate text-[11px] text-muted-foreground">{orgName}</div>
      </div>
    </div>
  );
}

/** Switch between the user view and the admin panel. */
function ViewSwitch({ compact }: { compact?: boolean }) {
  const loc = useLocation();
  const nav = useNavigate();
  const items = useAdminItems();
  if (!items.length) return null;
  const admin = isAdminPath(loc.pathname);
  if (compact) return admin
    ? <Button variant="outline" size="icon" aria-label="نمای کاربر" title="نمای کاربر" onClick={() => nav('/')}><LayoutGrid className="size-4" /></Button>
    : <Button variant="outline" size="icon" aria-label="پنل مدیریت" title="پنل مدیریت" onClick={() => nav('/admin')}><Shield className="size-4" /></Button>;
  return admin
    ? <Button variant="outline" size="sm" onClick={() => nav('/')}><LayoutGrid className="size-4" />نمای کاربر</Button>
    : <Button variant="outline" size="sm" onClick={() => nav('/admin')}><Shield className="size-4" />پنل مدیریت</Button>;
}

function Nav({ onNavigate }: { onNavigate?: () => void }) {
  const { can, canAny, me } = useAuth();
  const loc = useLocation();
  const nav = useNavigate();
  const admin = isAdminPath(loc.pathname);
  const sections = admin ? ADMIN_NAV : USER_NAV;
  const isActive = (to: string, end?: boolean) => (to === '/' || end ? loc.pathname === to : loc.pathname.startsWith(to));
  return (
    <>
      {sections.map((g, gi) => {
        const items = g.items.filter((i) => (i.steward && me?.steward) || !i.perms || (i.any ? canAny(...i.perms) : can(...i.perms)));
        if (!items.length) return null;
        return (
          <React.Fragment key={gi}>
            <SidebarGroup title={g.title}>
              {items.map((i) => (
                <SidebarItem key={i.to} href={i.to} icon={i.icon} label={i.label} active={isActive(i.to, i.end) && !(i.to === '/dashboards' && loc.search.includes('group='))}
                  onClick={(e) => { e.preventDefault(); nav(i.to); onNavigate?.(); }} />
              ))}
            </SidebarGroup>
            {!admin && gi === 0 && can('dashboards.view') && <GroupMenu onNavigate={onNavigate} />}
          </React.Fragment>
        );
      })}
    </>
  );
}

function Notifications() {
  const nav = useNavigate();
  const { toast } = useToast();
  const [data, setData] = React.useState<{ notifications: any[]; unread: number }>({ notifications: [], unread: 0 });
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);
  const seen = React.useRef<number | null>(null);
  const load = React.useCallback(() => get('/system/notifications?limit=15').then((d) => {
    // pop a toast for anything that arrived since the last poll (not on first load)
    const newest = d.notifications[0]?.id ?? 0;
    if (seen.current !== null && newest > seen.current) {
      const fresh = d.notifications.filter((n: any) => n.id > seen.current! && !n.read);
      if (fresh.length) toast({ title: fresh[0].title, description: fresh.length > 1 ? `و ${fa(fresh.length - 1)} اعلان دیگر` : fresh[0].body || undefined });
    }
    seen.current = Math.max(seen.current ?? 0, newest);
    setData(d);
  }).catch(() => {}), [toast]);
  React.useEffect(() => {
    load();
    const t = setInterval(load, 45000);
    const on = () => load();
    window.addEventListener('prism:notifications', on);
    return () => { clearInterval(t); window.removeEventListener('prism:notifications', on); };
  }, [load]);
  React.useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); };
  }, [open]);
  const go = async (n: any) => {
    setOpen(false);
    if (!n.read) await post('/system/notifications/read', { ids: [n.id] }).catch(() => {});
    load();
    nav(n.link && n.link !== '#' ? n.link : '/notifications');
  };
  return (
    <div className="relative" ref={ref}>
      <Button variant="ghost" size="icon" aria-label={`اعلان‌ها${data.unread ? ` (${fa(data.unread)} خوانده‌نشده)` : ''}`} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <Bell className="size-5" strokeWidth={1.5} />
        {data.unread > 0 && <span className="absolute end-1 top-1 grid min-w-4 place-items-center rounded-full bg-brand px-1 text-[10px] font-bold leading-4 text-brand-foreground">{data.unread > 9 ? '۹+' : fa(data.unread)}</span>}
      </Button>
      {open && (
        <div className="absolute end-0 top-12 z-50 w-[min(22rem,calc(100vw-2rem))] rounded-overlay border border-border bg-popover p-2 text-popover-foreground shadow-overlay">
          <div className="flex items-center justify-between px-2 pb-2">
            <p className="text-xs font-medium text-muted-foreground">اعلان‌ها</p>
            {data.unread > 0 && <button type="button" className="text-xs text-brand" onClick={() => post('/system/notifications/read', {}).then(load)}>خواندن همه</button>}
          </div>
          {data.notifications.length === 0 && <p className="px-2 py-6 text-center text-sm text-muted-foreground">اعلان تازه‌ای ندارید</p>}
          <ul className="max-h-96 space-y-1 overflow-auto">
            {data.notifications.map((n) => (
              <li key={n.id}>
                <button type="button" onClick={() => go(n)} className={cn('flex w-full gap-2 rounded-control px-2 py-2 text-start hover:bg-accent', !n.read && 'bg-brand/5')}>
                  <span className={cn('mt-2 size-1.5 shrink-0 rounded-full', n.read ? 'bg-transparent' : 'bg-brand')} />
                  <span className="min-w-0 flex-1">
                    <span className={cn('block text-sm', !n.read && 'font-medium', n.level === 'error' && 'text-destructive')}>{n.title}</span>
                    {n.body && <span className="line-clamp-2 block text-xs text-muted-foreground">{n.body}</span>}
                    <span className="block text-[11px] text-muted-foreground">{n.user_id == null ? 'اطلاعیه · ' : ''}{relTime(n.created_at)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <button type="button" onClick={() => { setOpen(false); nav('/notifications'); }} className="mt-1 w-full rounded-control px-2 py-2 text-center text-sm text-brand hover:bg-accent">همه اعلان‌ها</button>
        </div>
      )}
    </div>
  );
}

export function AppLayout() {
  const { me, orgName, appName, branding, logout, theme, setTheme } = useAuth();
  const nav = useNavigate();
  const [drawer, setDrawer] = React.useState(false);
  const loc = useLocation();
  const admin = isAdminPath(loc.pathname);
  React.useEffect(() => setDrawer(false), [loc.pathname]);

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[256px_1fr]">
      {/* Desktop sidebar — inline-start (right) */}
      <div className="sticky top-0 hidden h-dvh lg:block">
        <Sidebar className="sidebar-surface h-full w-full overflow-y-auto rounded-none border-0 px-3 pt-4" header={<div className="space-y-2 pb-2"><Brand orgName={orgName} appName={appName} logoUrl={branding.logoUrl} />{admin && <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--sidebar-active)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--sidebar-indicator)]"><Shield className="size-3" />پنل مدیریت</span>}</div>}
          footer={<div className="sidebar-girih -mx-3 -mb-2 flex min-h-28 items-end px-3 pb-3"><p className="rounded-control bg-[var(--sidebar)]/80 px-2 text-[11px] text-muted-foreground">نسخه ۱٫۰</p></div>}>
          <Nav />
        </Sidebar>
      </div>

      {/* Mobile drawer */}
      {drawer && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="منوی اصلی">
          <div className="absolute inset-0 bg-black/60" onClick={() => setDrawer(false)} />
          <div className="absolute inset-y-0 start-0 w-72 p-3">
            <Sidebar className="sidebar-surface h-full w-full overflow-y-auto shadow-overlay" header={
              <div className="flex items-center justify-between"><Brand orgName={orgName} appName={appName} logoUrl={branding.logoUrl} /><Button variant="ghost" size="icon" aria-label="بستن منو" onClick={() => setDrawer(false)}><X className="size-5" /></Button></div>
            }>
              <Nav onNavigate={() => setDrawer(false)} />
            </Sidebar>
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-40 flex h-16 items-center gap-2 border-b border-border bg-background/85 px-4 backdrop-blur lg:px-8">
          <Button variant="ghost" size="icon" className="lg:hidden" aria-label="باز کردن منو" onClick={() => setDrawer(true)}><Menu className="size-5" /></Button>
          <div className="min-w-0 lg:hidden [&_.text-\[11px\]]:hidden sm:[&_.text-\[11px\]]:block"><Brand orgName={orgName} appName={appName} logoUrl={branding.logoUrl} /></div>
          {admin && <span className="hidden items-center gap-1.5 text-sm font-medium lg:flex"><Shield className="size-4 text-brand" />پنل مدیریت</span>}
          <div className="hidden flex-1 justify-center px-4 md:flex"><QuickSearch /></div>
          <div className="flex-1 md:hidden" />
          <div className="hidden sm:block"><ViewSwitch /></div>
          <div className="sm:hidden"><ViewSwitch compact /></div>
          <Button variant="ghost" size="icon" aria-label={theme === 'dark' ? 'حالت روشن' : 'حالت تیره'} onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>
            {theme === 'dark' ? <Sun className="size-5" strokeWidth={1.5} /> : <Moon className="size-5" strokeWidth={1.5} />}
          </Button>
          <Notifications />
          <DropdownMenu
            align="end"
            trigger={
              <span className="flex h-11 items-center gap-2 rounded-control px-2 hover:bg-accent">
                <span className="grid size-8 place-items-center rounded-full bg-secondary text-sm font-semibold">{me?.fullName?.[0]}</span>
                <span className="hidden text-start leading-5 sm:block">
                  <span className="block text-sm font-medium">{me?.fullName}</span>
                  <span className="block text-[11px] text-muted-foreground">{me?.roles.map((r) => r.name).join('، ')}</span>
                </span>
                <ChevronDown className="size-4 text-muted-foreground" />
              </span>
            }
            items={[
              { type: 'label', label: me?.email },
              { label: 'حساب کاربری من', icon: UserRound, onSelect: () => nav('/profile') },
              { type: 'separator' },
              { label: 'خروج', icon: LogOut, danger: true, onSelect: async () => { await logout(); nav('/login'); } },
            ]}
          />
        </header>
        <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 lg:px-8 lg:py-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
