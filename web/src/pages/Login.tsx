import * as React from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, ArrowLeft, Loader2 } from 'lucide-react';
import { useAuth } from '@/lib/auth';

/** Administrators start in the admin panel; everyone else in the user panel (their sections). */
const ADMIN_LANDING = ['users.view', 'roles.view', 'groups.manage', 'settings.manage', 'monitoring.view', 'audit.view', 'connections.manage', 'datasets.manage', 'etl.manage', 'dashboards.approve'];
export const landingFor = (perms: string[]) => (perms.some((p) => ADMIN_LANDING.includes(p)) ? '/admin' : '/');
import { Button } from '@/components/ui/button';
import { Input, Field } from '@/components/ui/input';
import { ErrorBox } from '@/components/app/common';
import { BrandMark } from '@/components/app/brand';

export default function LoginPage() {
  const { me, login, orgName, appName, branding } = useAuth();
  const nav = useNavigate();
  const loc = useLocation() as { state?: { from?: string } };
  const [form, setForm] = React.useState({ login: '', password: '' });
  const [show, setShow] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<Error | null>(null);

  const target = (perms: string[]) => (loc.state?.from && loc.state.from !== '/' ? loc.state.from : landingFor(perms));
  if (me) return <Navigate to={me.mustChangePassword ? '/change-password' : target(me.permissions)} replace />;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const u = await login(form.login.trim(), form.password);
      nav(u.mustChangePassword ? '/change-password' : target(u.permissions), { replace: true });
    } catch (err) {
      setError(err as Error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid min-h-dvh lg:grid-cols-[1fr_minmax(0,560px)]">
      <div className="flex items-center justify-center p-6">
        <form onSubmit={submit} className="w-full max-w-sm space-y-6" noValidate>
          <div className="space-y-2">
            <BrandMark logoUrl={branding.logoUrl} className="size-11" alt={`لوگوی ${appName}`} />
            <h1 className="font-display text-2xl">ورود به {appName}</h1>
            <p className="text-sm text-muted-foreground">{orgName}</p>
          </div>
          <ErrorBox error={error} />
          <Field label="نام کاربری یا ایمیل" htmlFor="login">
            <Input id="login" dir="ltr" autoComplete="username" autoFocus required value={form.login}
              onChange={(e) => setForm({ ...form, login: e.target.value })} />
          </Field>
          <Field label="رمز عبور" htmlFor="password">
            <Input id="password" dir="ltr" type={show ? 'text' : 'password'} autoComplete="current-password" required value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              endAddon={
                <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? 'پنهان کردن رمز' : 'نمایش رمز'} className="grid size-10 place-items-center text-muted-foreground hover:text-foreground">
                  {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              } />
          </Field>
          <Button type="submit" size="lg" className="w-full" disabled={busy || !form.login || !form.password}>
            {busy ? <Loader2 className="size-4 animate-spin" /> : null}
            ورود
            {!busy && <ArrowLeft className="size-4" />}
          </Button>
          <p className="text-xs leading-6 text-muted-foreground">پس از چند تلاش ناموفق، حساب برای مدتی قفل می‌شود. اگر رمز خود را فراموش کرده‌اید، از مدیر سامانه بخواهید آن را بازنشانی کند.</p>
          {branding.supportText && <p className="rounded-control border border-border px-3 py-2 text-xs leading-6 text-muted-foreground">{branding.supportText}</p>}
        </form>
      </div>
      <aside className="relative hidden overflow-hidden border-s border-border bg-card lg:block">
        <div className="absolute inset-0 opacity-60 [background-image:linear-gradient(var(--border)_1px,transparent_1px),linear-gradient(90deg,var(--border)_1px,transparent_1px)] [background-size:40px_40px]" />
        <div className="relative flex h-full flex-col justify-end gap-6 p-12">
          <div className="grid grid-cols-3 items-end gap-3" aria-hidden="true">
            {[42, 68, 54, 88, 61, 96].map((h, i) => (
              <div key={i} className="rounded-t-md bg-foreground/10" style={{ height: `${h * 1.6}px` }}>
                {i === 5 && <div className="h-full rounded-t-md bg-brand/80" />}
              </div>
            ))}
          </div>
          <div className="space-y-2">
            <p className="font-display text-xl">{branding.loginTitle}</p>
            {branding.loginText && <p className="max-w-md text-sm leading-7 text-muted-foreground">{branding.loginText}</p>}
          </div>
        </div>
      </aside>
    </div>
  );
}
