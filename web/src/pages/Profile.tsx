import * as React from 'react';
import { useAuth } from '@/lib/auth';
import { patch } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input, Field } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/components/ui/toast';
import { PageHeader, SectionCard, ErrorBox } from '@/components/app/common';
import { PasswordForm } from './ChangePassword';

export default function ProfilePage() {
  const { me, setMe, theme, setTheme } = useAuth();
  const { toast } = useToast();
  const [name, setName] = React.useState(me?.fullName || '');
  const [error, setError] = React.useState<Error | null>(null);
  if (!me) return null;
  return (
    <>
      <PageHeader title="حساب کاربری من" description="اطلاعات حساب، ظاهر سامانه و رمز عبور" />
      <div className="grid gap-6 xl:grid-cols-2">
        <SectionCard title="اطلاعات حساب">
          <div className="space-y-4">
            <ErrorBox error={error} />
            <Field label="نام و نام خانوادگی" htmlFor="fn"><Input id="fn" value={name} onChange={(e) => setName(e.target.value)} /></Field>
            <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
              <dt className="text-muted-foreground">نام کاربری</dt><dd dir="ltr" className="text-start">{me.username}</dd>
              <dt className="text-muted-foreground">ایمیل</dt><dd dir="ltr" className="text-start">{me.email}</dd>
              <dt className="text-muted-foreground">واحد سازمانی</dt><dd>{me.department || '—'}</dd>
              <dt className="text-muted-foreground">نقش‌ها</dt><dd className="flex flex-wrap gap-3">{me.roles.map((r) => <Badge key={r.id} variant="brand">{r.name}</Badge>)}</dd>
            </dl>
            <div className="flex flex-wrap gap-2">
              <Button disabled={!name.trim() || name === me.fullName} onClick={async () => {
                try { const r = await patch('/auth/profile', { fullName: name }); setMe(r.user); toast({ title: 'اطلاعات ذخیره شد', variant: 'success' }); } catch (e) { setError(e as Error); }
              }}>ذخیره</Button>
              <Button variant="outline" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>{theme === 'dark' ? 'رفتن به حالت روشن' : 'رفتن به حالت تیره'}</Button>
            </div>
          </div>
        </SectionCard>
        <SectionCard title="تغییر رمز عبور" description="بعد از تغییر رمز، نشست‌های باز شما در دستگاه‌های دیگر بسته می‌شوند.">
          <PasswordForm onDone={() => toast({ title: 'رمز عبور تغییر کرد', variant: 'success' })} />
        </SectionCard>
      </div>
    </>
  );
}
