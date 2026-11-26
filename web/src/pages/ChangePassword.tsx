import * as React from 'react';
import { landingFor } from './Login';
import { useNavigate } from 'react-router-dom';
import { KeyRound } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { post } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input, Field } from '@/components/ui/input';
import { Card } from '@/components/ui/card';
import { ErrorBox } from '@/components/app/common';

export function PasswordForm({ onDone, submitLabel = 'تغییر رمز عبور' }: { onDone?: () => void; submitLabel?: string }) {
  const { setMe } = useAuth();
  const [f, setF] = React.useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [error, setError] = React.useState<Error | null>(null);
  const [busy, setBusy] = React.useState(false);
  const mismatch = f.confirm && f.confirm !== f.newPassword;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mismatch) return;
    setBusy(true);
    setError(null);
    try {
      const r = await post('/auth/change-password', { currentPassword: f.currentPassword, newPassword: f.newPassword });
      setMe(r.user);
      setF({ currentPassword: '', newPassword: '', confirm: '' });
      onDone?.();
    } catch (err) {
      setError(err as Error);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} className="space-y-4">
      <ErrorBox error={error} />
      <Field label="رمز عبور فعلی" htmlFor="cur"><Input id="cur" dir="ltr" type="password" autoComplete="current-password" value={f.currentPassword} onChange={(e) => setF({ ...f, currentPassword: e.target.value })} /></Field>
      <Field label="رمز عبور جدید" htmlFor="new" hint="حداقل ۸ کاراکتر، شامل حرف لاتین و عدد"><Input id="new" dir="ltr" type="password" autoComplete="new-password" value={f.newPassword} onChange={(e) => setF({ ...f, newPassword: e.target.value })} /></Field>
      <Field label="تکرار رمز عبور جدید" htmlFor="confirm">
        <Input id="confirm" dir="ltr" type="password" autoComplete="new-password" value={f.confirm} error={mismatch ? 'تکرار رمز با رمز جدید یکی نیست' : undefined} onChange={(e) => setF({ ...f, confirm: e.target.value })} />
      </Field>
      <Button type="submit" disabled={busy || !f.currentPassword || !f.newPassword || !!mismatch}>{submitLabel}</Button>
    </form>
  );
}

export default function ChangePasswordPage() {
  const { me } = useAuth();
  const nav = useNavigate();
  return (
    <div className="flex min-h-dvh items-center justify-center p-6">
      <Card className="w-full max-w-md p-6">
        <div className="mb-6 space-y-2">
          <KeyRound className="size-6 text-brand" strokeWidth={1.5} />
          <h1 className="font-display text-xl">تعیین رمز عبور جدید</h1>
          <p className="text-sm text-muted-foreground">
            {me?.mustChangePassword ? 'برای امنیت حساب، پیش از ادامه باید رمز عبور موقت خود را عوض کنید.' : 'رمز عبور خود را تغییر دهید.'}
          </p>
        </div>
        <PasswordForm submitLabel="ذخیره و ادامه" onDone={() => nav(landingFor(me?.permissions || [], me?.steward), { replace: true })} />
      </Card>
    </div>
  );
}
