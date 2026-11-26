import * as React from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, ArrowLeft, Loader2, Megaphone, ShieldCheck, Sun, Moon, User, Lock, LifeBuoy, Activity, LayoutGrid, Wrench, Sparkles } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { get } from '@/lib/api';
import { cn } from '@/lib/utils';
import { relTime } from '@/lib/format';

/** Administrators start in the admin panel; everyone else in the user panel (their sections). */
const ADMIN_LANDING = ['users.view', 'roles.view', 'groups.manage', 'settings.manage', 'monitoring.view', 'audit.view', 'connections.manage', 'datasets.manage', 'etl.manage', 'dashboards.approve'];
const FULL_ADMIN = ['users.view', 'roles.view', 'groups.manage', 'settings.manage'];
/** Full admins → admin panel; data team / section supervisors → their inbox; other admins → admin panel; everyone else → user panel. */
export const landingFor = (perms: string[], steward = false) =>
  perms.some((p) => FULL_ADMIN.includes(p)) ? '/admin'
    : perms.includes('feedback.manage') || steward ? '/feedback'
      : perms.some((p) => ADMIN_LANDING.includes(p)) ? '/admin' : '/';
import { Button } from '@/components/ui/button';
import { Input, Field } from '@/components/ui/input';
import { ErrorBox } from '@/components/app/common';
import { BrandMark } from '@/components/app/brand';

import { Checkbox } from '@/components/ui/checkbox';

const KIND: Record<string, { label: string; icon: React.ComponentType<{ className?: string }> }> = {
  update: { label: 'به‌روزرسانی', icon: Sparkles },
  news: { label: 'خبر', icon: Megaphone },
  maintenance: { label: 'نگهداری', icon: Wrench },
  dashboard: { label: 'داشبورد تازه', icon: LayoutGrid },
};
/** Decorative rhythm for the «نبض» card: a rising series, the latest bars in sand. */
const PULSE = [10, 14, 12, 18, 16, 15, 20, 24, 22, 27, 25, 31, 30, 36, 33, 39, 37, 42, 40, 46, 44, 50, 54, 52, 58, 55];

export default function LoginPage() {
  const { me, login, orgName, appName, branding, theme, setTheme } = useAuth();
  const nav = useNavigate();
  const [news, setNews] = React.useState<{ id: string | number; kind: string; title: string; body: string | null; at: string }[]>([]);
  React.useEffect(() => { if (branding.loginNews === false) return; get<{ items: any[] }>('/auth/news').then((r) => setNews(r.items)).catch(() => setNews([])); }, [branding.loginNews]);
  const loc = useLocation() as { state?: { from?: string } };
  const [form, setForm] = React.useState({ login: '', password: '', remember: true });
  const [show, setShow] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [help, setHelp] = React.useState(false);
  const [error, setError] = React.useState<Error | null>(null);

  const target = (perms: string[], steward?: boolean) => (loc.state?.from && loc.state.from !== '/' ? loc.state.from : landingFor(perms, steward));
  if (me) return <Navigate to={me.mustChangePassword ? '/change-password' : target(me.permissions, me.steward)} replace />;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const u = await login(form.login.trim(), form.password, form.remember);
      nav(u.mustChangePassword ? '/change-password' : target(u.permissions, u.steward), { replace: true });
    } catch (err) {
      setError(err as Error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      {/* ---------------- sign-in ---------------- */}
      <div className="flex flex-col px-6 py-6 sm:px-10">
        <div className="flex items-center justify-between gap-3">
          <span className="flex items-center gap-2 text-xs text-muted-foreground"><ShieldCheck className="size-4 text-brand" />{branding.loginPortalLabel}</span>
          <div role="radiogroup" aria-label="حالت نمایش" className="flex rounded-control border border-border bg-card p-0.5 text-xs">
            {([['light', 'روشن', Sun], ['dark', 'تیره', Moon]] as const).map(([v, label, Icon]) => (
              <button key={v} type="button" role="radio" aria-checked={theme === v} onClick={() => setTheme(v)}
                className={cn('flex items-center gap-1.5 rounded-[calc(var(--shape-control)-2px)] px-3 py-1.5 transition-colors', theme === v ? 'bg-accent font-medium text-brand' : 'text-muted-foreground hover:text-foreground')}>
                <Icon className="size-3.5" />{label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-1 items-center justify-center py-10">
          <form onSubmit={submit} className="w-full max-w-md space-y-5" noValidate>
            <div className="space-y-3 pb-2">
              <BrandMark logoUrl={branding.logoUrl} className="size-16" alt={`لوگوی ${appName}`} />
              <h1 className="font-display text-3xl">ورود به {appName}</h1>
              <p className="text-sm text-muted-foreground">{orgName}</p>
            </div>
            <ErrorBox error={error} />
            <Field label="نام کاربری یا ایمیل" htmlFor="login">
              <Input id="login" autoComplete="username" autoFocus required value={form.login} placeholder="نام کاربری خود را وارد کنید" className="h-12"
                startAddon={<User className="size-4" />} onChange={(e) => setForm({ ...form, login: e.target.value })} />
            </Field>
            <Field label="رمز عبور" htmlFor="password">
              <Input id="password" type={show ? 'text' : 'password'} autoComplete="current-password" required value={form.password} placeholder="رمز عبور خود را وارد کنید" className="h-12"
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                startAddon={
                  <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? 'پنهان کردن رمز' : 'نمایش رمز'} className="grid size-8 place-items-center text-muted-foreground hover:text-foreground">
                    {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                } />
            </Field>
            <Checkbox checked={form.remember} onCheckedChange={(v) => setForm({ ...form, remember: !!v })} label="مرا به خاطر بسپار" />
            <Button type="submit" size="lg" className="h-12 w-full text-base" disabled={busy || !form.login || !form.password}>
              {busy ? <Loader2 className="size-4 animate-spin" /> : null}
              ورود به سامانه
              {!busy && <ArrowLeft className="size-4" />}
            </Button>
            <p className="flex gap-2 border-t border-border pt-4 text-xs leading-6 text-muted-foreground"><Lock className="mt-1 size-3.5 shrink-0" />پس از چند تلاش ناموفق، حساب برای مدتی قفل می‌شود. اگر رمز خود را فراموش کرده‌اید، از مدیر سامانه بخواهید آن را بازنشانی کند.</p>
            {help && branding.supportText && <p className="rounded-control border border-border bg-card px-3 py-2 text-xs leading-6">{branding.supportText}</p>}
          </form>
        </div>

        <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
          <button type="button" className="flex items-center gap-1.5 hover:text-foreground disabled:opacity-50" disabled={!branding.supportText} onClick={() => setHelp((h) => !h)} aria-expanded={help}>
            <LifeBuoy className="size-3.5" />راهنما و پشتیبانی
          </button>
          <span>{appName} · {orgName}</span>
        </div>
      </div>

      {/* ---------------- data in motion ---------------- */}
      <aside className="relative hidden flex-col gap-6 overflow-hidden border-s border-border bg-muted/60 px-10 py-6 lg:flex">
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5 rounded-control bg-accent px-2.5 py-1 font-medium text-brand"><Activity className="size-3.5" />تازه‌های سامانه</span>
          <span>{appName}</span>
        </div>
        <div className="space-y-2 pt-4">
          {branding.loginHeadline && <h2 className="font-display text-3xl">{branding.loginHeadline}</h2>}
          {branding.loginSubheadline && <p className="text-sm text-muted-foreground">{branding.loginSubheadline}</p>}
        </div>

        {news.length > 0 && (
          <ul className="space-y-3" aria-label="تازه‌های سامانه">
            {news.slice(0, 3).map((n) => {
              const k = KIND[n.kind] || KIND.news;
              return (
                <li key={n.id} className="flex items-center gap-4 rounded-surface border border-border bg-card p-4 shadow-surface">
                  <span className="grid size-11 shrink-0 place-items-center rounded-control bg-accent text-brand"><k.icon className="size-5" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold">{n.title}</span>
                    <span className="block truncate text-xs text-muted-foreground">{k.label}{n.body ? ` · ${n.body}` : ''}</span>
                  </span>
                  <span className="shrink-0 text-end text-[11px] text-muted-foreground">{relTime(n.at)}<span className="block font-medium text-success">منتشر شد</span></span>
                </li>
              );
            })}
          </ul>
        )}

        <div className="rounded-surface border border-border bg-card p-5 shadow-surface" aria-hidden="true">
          <p className="mb-4 text-xs text-muted-foreground">{branding.loginPulseLabel}</p>
          <div className="flex h-28 items-end gap-1.5">
            {PULSE.map((h, i) => <span key={i} className="flex-1 rounded-t-sm" style={{ height: `${h + 30}%`, background: i >= PULSE.length - 4 ? 'var(--sand)' : `color-mix(in oklab, var(--brand) ${35 + i * 2.5}%, transparent)` }} />)}
          </div>
        </div>

        <div className="mt-auto space-y-3">
          <span className="block h-0.5 w-12 rounded-full bg-[var(--sand)]" />
          <p className="font-display text-2xl">{branding.loginTitle}</p>
          {branding.loginText && <p className="max-w-lg text-sm leading-7 text-muted-foreground">{branding.loginText}</p>}
          {branding.loginFooter && <p className="pt-4 text-xs text-muted-foreground">{appName} / {branding.loginFooter}</p>}
        </div>
      </aside>
    </div>
  );
}
