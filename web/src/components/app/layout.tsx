import * as React from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, LayoutGrid, Database, Table2, Workflow, Users, ShieldCheck, ScrollText, Settings, BookOpen,
  Menu, Bell, Sun, Moon, LogOut, UserRound, X, ChevronDown, Activity, Sparkles, FolderTree,
} from 'lucide-react';
import { Sidebar, SidebarGroup, SidebarItem } from '@/components/ui/sidebar';
import { Button } from '@/components/ui/button';
import { DropdownMenu } from '@/components/ui/dropdown-menu';
import { BrandMark } from './brand';
import { GroupMenu } from './group-menu';
import { cn, fa } from '@/lib/utils';
import { useAuth } from '@/lib/auth';
import { get, post } from '@/lib/api';
import { relTime } from '@/lib/format';

type NavItem = { to: string; label: string; icon: React.ComponentType<{ className?: string }>; perms?: string[]; any?: boolean };
const NAV: { title?: string; items: NavItem[] }[] = [
  { items: [
    { to: '/', label: 'میز کار', icon: LayoutDashboard },
    { to: '/dashboards', label: 'داشبوردها', icon: LayoutGrid, perms: ['dashboards.view'] },
    { to: '/studio', label: 'استودیو داشبورد', icon: Sparkles, perms: ['studio.use'] },
  ] },
  { title: 'داده', items: [
    { to: '/connections', label: 'اتصال‌ها', icon: Database, perms: ['connections.view'] },
    { to: '/datasets', label: 'دیتاست‌ها', icon: Table2, perms: ['datasets.view'] },
    { to: '/etl', label: 'پایپ‌لاین‌های ETL', icon: Workflow, perms: ['etl.view'] },
  ] },
  { title: 'مدیریت', items: [
    { to: '/admin/monitoring', label: 'مانیتورینگ و عیب‌یابی', icon: Activity, perms: ['monitoring.view'] },
    { to: '/admin/users', label: 'کاربران', icon: Users, perms: ['users.view'] },
    { to: '/admin/groups', label: 'گروه‌ها و بخش‌ها', icon: FolderTree, perms: ['groups.manage'] },
    { to: '/admin/roles', label: 'نقش‌ها و مجوزها', icon: ShieldCheck, perms: ['roles.view'] },
    { to: '/admin/audit', label: 'گزارش رویدادها', icon: ScrollText, perms: ['audit.view'] },
    { to: '/admin/settings', label: 'تنظیمات سامانه', icon: Settings, perms: ['settings.manage'] },
  ] },
  { title: 'سازندگان', items: [
    { to: '/kit', label: 'راهنمای ساخت داشبورد', icon: BookOpen, perms: ['dashboards.upload', 'dashboards.bind', 'datasets.manage'], any: true },
  ] },
];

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

function Nav({ onNavigate }: { onNavigate?: () => void }) {
  const { can, canAny } = useAuth();
  const loc = useLocation();
  const nav = useNavigate();
  const isActive = (to: string) => (to === '/' ? loc.pathname === '/' : loc.pathname.startsWith(to));
  return (
    <>
      {NAV.map((g, gi) => {
        const items = g.items.filter((i) => !i.perms || (i.any ? canAny(...i.perms) : can(...i.perms)));
        if (!items.length) return null;
        return (
          <React.Fragment key={gi}>
            <SidebarGroup title={g.title}>
              {items.map((i) => (
                <SidebarItem key={i.to} href={i.to} icon={i.icon} label={i.label} active={isActive(i.to) && !(i.to === '/dashboards' && loc.search.includes('group='))}
                  onClick={(e) => { e.preventDefault(); nav(i.to); onNavigate?.(); }} />
              ))}
            </SidebarGroup>
            {gi === 0 && can('dashboards.view') && <GroupMenu onNavigate={onNavigate} />}
          </React.Fragment>
        );
      })}
    </>
  );
}

function Notifications() {
  const [data, setData] = React.useState<{ notifications: any[]; unread: number }>({ notifications: [], unread: 0 });
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);
  const load = React.useCallback(() => get('/system/notifications').then(setData).catch(() => {}), []);
  React.useEffect(() => { load(); const t = setInterval(load, 60000); return () => clearInterval(t); }, [load]);
  React.useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); };
  }, [open]);
  return (
    <div className="relative" ref={ref}>
      <Button variant="ghost" size="icon" aria-label={`اعلان‌ها${data.unread ? ` (${fa(data.unread)} خوانده‌نشده)` : ''}`} aria-expanded={open}
        onClick={() => { setOpen((o) => !o); if (!open && data.unread) post('/system/notifications/read').then(load); }}>
        <Bell className="size-5" strokeWidth={1.5} />
        {data.unread > 0 && <span className="absolute end-2 top-2 size-2 rounded-full bg-brand" />}
      </Button>
      {open && (
        <div className="absolute end-0 top-12 z-50 w-80 rounded-overlay border border-border bg-popover p-2 text-popover-foreground shadow-overlay">
          <p className="px-2 pb-2 text-xs font-medium text-muted-foreground">اعلان‌ها</p>
          {data.notifications.length === 0 && <p className="px-2 py-6 text-center text-sm text-muted-foreground">اعلان تازه‌ای ندارید</p>}
          <ul className="max-h-80 space-y-1 overflow-auto">
            {data.notifications.map((n) => (
              <li key={n.id} className="rounded-control px-2 py-2 hover:bg-accent">
                <a href={n.link || '#'} className="block">
                  <p className={cn('text-sm font-medium', n.level === 'error' && 'text-destructive')}>{n.title}</p>
                  {n.body && <p className="line-clamp-2 text-xs text-muted-foreground">{n.body}</p>}
                  <p className="text-[11px] text-muted-foreground">{relTime(n.created_at)}</p>
                </a>
              </li>
            ))}
          </ul>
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
  React.useEffect(() => setDrawer(false), [loc.pathname]);

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[256px_1fr]">
      {/* Desktop sidebar — inline-start (right) */}
      <div className="sticky top-0 hidden h-dvh p-3 lg:block">
        <Sidebar className="h-full w-full overflow-y-auto" header={<Brand orgName={orgName} appName={appName} logoUrl={branding.logoUrl} />}
          footer={<p className="pb-1 text-[11px] text-muted-foreground">نسخه ۱٫۰</p>}>
          <Nav />
        </Sidebar>
      </div>

      {/* Mobile drawer */}
      {drawer && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="منوی اصلی">
          <div className="absolute inset-0 bg-black/60" onClick={() => setDrawer(false)} />
          <div className="absolute inset-y-0 start-0 w-72 p-3">
            <Sidebar className="h-full w-full overflow-y-auto shadow-overlay" header={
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
          <div className="lg:hidden"><Brand orgName={orgName} appName={appName} logoUrl={branding.logoUrl} /></div>
          <div className="flex-1" />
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
