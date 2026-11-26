import * as React from 'react';
import { Link } from 'react-router-dom';
import { LogOut, Moon, Sun, Folder, Globe2, ShieldCheck, CheckCircle2, XCircle } from 'lucide-react';
import { useAuth, formalName, SALUTATIONS } from '@/lib/auth';
import { Select } from '@/components/ui/select';
import { get, patch, post } from '@/lib/api';
import { cn, fa } from '@/lib/utils';
import { faDateTime, relTime } from '@/lib/format';
import { PERMISSION_LABELS } from '@/lib/labels';
import { Button } from '@/components/ui/button';
import { Input, Field } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/components/ui/toast';
import { PageHeader, SectionCard, ErrorBox, useAsync } from '@/components/app/common';
import { PasswordForm } from './ChangePassword';

type Node = { id: number; name: string; isPublic: boolean; count: number; children: Node[] };

export default function ProfilePage() {
  const { me, setMe, theme, setTheme } = useAuth();
  const { toast } = useToast();
  const [f, setF] = React.useState({ fullName: me?.fullName || '', salutation: me?.salutation || '', lastName: me?.lastName || '', department: me?.department || '' });
  const [error, setError] = React.useState<Error | null>(null);
  const info = useAsync((s) => get('/auth/profile', s), []);
  const sections = useAsync((s) => get<{ groups: Node[] }>('/groups/menu', s), []);
  if (!me) return null;
  const dirty = f.fullName !== me.fullName || f.department !== (me.department || '') || f.salutation !== (me.salutation || '') || f.lastName !== (me.lastName || '');
  const save = async () => {
    setError(null);
    try { const r = await patch('/auth/profile', f); setMe(r.user); toast({ title: 'اطلاعات ذخیره شد', variant: 'success' }); } catch (e) { setError(e as Error); }
  };
  const flat = (list: Node[], depth = 1): { n: Node; depth: number }[] => list.flatMap((n) => [{ n, depth }, ...flat(n.children, depth + 1)]);

  return (
    <>
      <PageHeader title="حساب کاربری من" description="اطلاعات شما، بخش‌هایی که می‌بینید، ظاهر سامانه و امنیت حساب" />
      <div className="grid gap-6 xl:grid-cols-2">
        <SectionCard title="اطلاعات شخصی" actions={<Button size="sm" disabled={!dirty || !f.fullName.trim()} onClick={save}>ذخیره</Button>}>
          <div className="space-y-4">
            <ErrorBox error={error} />
            <div className="flex items-center gap-4">
              <span className="grid size-14 shrink-0 place-items-center rounded-full bg-brand/15 text-xl font-semibold text-brand">{me.fullName[0]}</span>
              <div className="min-w-0">
                <p className="truncate font-medium">{me.fullName}</p>
                <p dir="ltr" className="truncate text-start text-sm text-muted-foreground">{me.username} · {me.email}</p>
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="نام و نام خانوادگی" htmlFor="fn"><Input id="fn" value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} /></Field>
              <Field label="عنوان" htmlFor="sal" hint="در خوشامدگویی سامانه استفاده می‌شود"><Select id="sal" value={f.salutation} onChange={(e) => setF({ ...f, salutation: e.target.value as any })} options={SALUTATIONS} /></Field>
              <Field label="نام خانوادگی" htmlFor="ln" hint={`نمایش: ${formalName({ ...f }) || '—'}`}><Input id="ln" value={f.lastName} placeholder="مثلاً احمدی" onChange={(e) => setF({ ...f, lastName: e.target.value })} /></Field>
              <Field label="سمت" htmlFor="jt"><Input id="jt" value={f.department} placeholder="مثلاً کارشناس ارشد حسابداری" onChange={(e) => setF({ ...f, department: e.target.value })} /></Field>
            </div>
            <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-3 text-sm">
              <dt className="text-muted-foreground">گروه سازمانی</dt>
              <dd>{me.group ? me.group.path.join(' › ') : <span className="text-warning">تعیین نشده — به مدیر سامانه اطلاع دهید</span>}</dd>
              <dt className="text-muted-foreground">نقش‌ها</dt>
              <dd className="flex flex-wrap gap-2">{me.roles.length ? me.roles.map((r) => <Badge key={r.id} variant="brand">{r.name}</Badge>) : '—'}</dd>
              <dt className="text-muted-foreground">عضویت از</dt><dd>{info.data ? faDateTime(info.data.createdAt) : '…'}</dd>
            </dl>
            <p className="text-xs leading-6 text-muted-foreground">نام کاربری، ایمیل، گروه و نقش‌ها را فقط مدیر سامانه تغییر می‌دهد.</p>
          </div>
        </SectionCard>

        <SectionCard title="بخش‌هایی که می‌بینید" description="داشبوردهای این بخش‌ها در منوی شما نمایش داده می‌شود.">
          {!sections.data?.groups.length ? <p className="text-sm text-muted-foreground">هنوز بخشی برای شما در دسترس نیست.</p> : (
            <ul className="space-y-1">
              {flat(sections.data.groups).map(({ n, depth }) => (
                <li key={n.id} style={{ paddingInlineStart: `${(depth - 1) * 18}px` }}>
                  <Link to={`/dashboards?group=${n.id}`} className="flex items-center gap-2 rounded-control px-2 py-1.5 text-sm hover:bg-accent">
                    {n.isPublic ? <Globe2 className="size-4 text-brand" /> : <Folder className="size-4 text-muted-foreground" />}
                    <span className="flex-1">{n.name}</span>
                    <span className="text-xs tabular-nums text-muted-foreground">{fa(n.count)} داشبورد</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <details className="mt-4 text-sm">
            <summary className="cursor-pointer text-muted-foreground hover:text-foreground"><ShieldCheck className="me-1 inline size-4" />مجوزهای من ({fa(me.permissions.length)})</summary>
            <ul className="mt-2 flex flex-wrap gap-2">{me.permissions.map((p) => <li key={p}><Badge variant="secondary">{PERMISSION_LABELS[p]?.label || p}</Badge></li>)}</ul>
          </details>
        </SectionCard>

        <SectionCard title="ظاهر">
          <div role="radiogroup" aria-label="حالت نمایش" className="grid grid-cols-2 gap-2">
            {([['dark', 'تیره', Moon], ['light', 'روشن', Sun]] as const).map(([v, label, Icon]) => (
              <button key={v} type="button" role="radio" aria-checked={theme === v} onClick={() => setTheme(v)}
                className={cn('flex items-center justify-center gap-2 rounded-control border p-3 text-sm', theme === v ? 'border-foreground/60 bg-accent font-medium' : 'border-border hover:bg-accent/60')}>
                <Icon className="size-4" />{label}
              </button>
            ))}
          </div>
          <p className="mt-3 text-xs text-muted-foreground">انتخاب شما روی همه دستگاه‌هایتان اعمال می‌شود.</p>
        </SectionCard>

        <SectionCard title="رمز عبور" description="بعد از تغییر رمز، نشست‌های باز شما در دستگاه‌های دیگر بسته می‌شوند.">
          <PasswordForm onDone={() => toast({ title: 'رمز عبور تغییر کرد', variant: 'success' })} />
        </SectionCard>

        <SectionCard title="ورودهای اخیر" className="xl:col-span-2"
          actions={<Button size="sm" variant="outline" onClick={async () => { await post('/auth/logout-others'); toast({ title: 'از همه دستگاه‌های دیگر خارج شدید', variant: 'success' }); }}><LogOut className="size-4" />خروج از دستگاه‌های دیگر</Button>}>
          {!info.data?.logins.length ? <p className="text-sm text-muted-foreground">—</p> : (
            <ul className="divide-y divide-border text-sm">
              {info.data.logins.map((l: any, i: number) => (
                <li key={i} className="flex items-center gap-3 py-2">
                  {l.action === 'auth.login' ? <CheckCircle2 className="size-4 text-success" /> : <XCircle className="size-4 text-destructive" />}
                  <span className="flex-1">{l.action === 'auth.login' ? 'ورود موفق' : 'تلاش ناموفق'}</span>
                  <span dir="ltr" className="text-xs text-muted-foreground">{l.ip}</span>
                  <span className="w-32 text-end text-xs text-muted-foreground">{relTime(l.at)}</span>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>
      </div>
    </>
  );
}
