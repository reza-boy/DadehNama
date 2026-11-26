import * as React from 'react';
import { UserPlus, MoreHorizontal, Pencil, KeyRound, LockOpen, UserX, UserCheck, Trash2, Copy, Lock } from 'lucide-react';
import { GroupSelect } from '@/components/app/group-select';
import { useAuth, SALUTATIONS } from '@/lib/auth';
import { get, post, patch, del } from '@/lib/api';
import { relTime } from '@/lib/format';
import { Button } from '@/components/ui/button';
import { Input, Field } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { Dialog } from '@/components/ui/dialog';
import { AlertDialog } from '@/components/ui/alert-dialog';
import { DropdownMenu } from '@/components/ui/dropdown-menu';
import { MultiSelect } from '@/components/ui/multi-select';
import { DataTable, type Column } from '@/components/ui/data-table';
import { useToast } from '@/components/ui/toast';
import { PageHeader, useAsync, ErrorBox, KeyValueEditor } from '@/components/app/common';

type User = { id: number; username: string; email: string; fullName: string; salutation?: string; lastName?: string; department: string | null; attributes: Record<string, string>; status: 'active' | 'disabled'; locked: boolean; mustChangePassword: boolean; lastLoginAt: string | null; roles: { id: number; name: string }[]; group: { id: number; name: string; path: string[] } | null };

function UserDialog({ open, onOpenChange, editing, roles, onSaved }: { open: boolean; onOpenChange: (o: boolean) => void; editing: User | null; roles: { id: number; name: string }[]; onSaved: (r: any) => void }) {
  const blank = { username: '', email: '', fullName: '', salutation: '', lastName: '', department: '', groupId: null as number | null, password: '', roleIds: [] as string[], attributes: {} as Record<string, string>, generate: true };
  const [f, setF] = React.useState(blank);
  const [error, setError] = React.useState<any>(null);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    if (!open) return;
    setError(null);
    setF(editing ? { ...blank, username: editing.username, email: editing.email, fullName: editing.fullName, salutation: editing.salutation || '', lastName: editing.lastName || '', department: editing.department || '', groupId: editing.group?.id ?? null, roleIds: editing.roles.map((r) => String(r.id)), attributes: editing.attributes, generate: false } : blank);
  }, [open, editing]); // eslint-disable-line react-hooks/exhaustive-deps
  const submit = async () => {
    setBusy(true); setError(null);
    try {
      const body = { email: f.email, fullName: f.fullName, salutation: f.salutation, lastName: f.lastName, department: f.department, groupId: f.groupId, roleIds: f.roleIds.map(Number), attributes: Object.fromEntries(Object.entries(f.attributes).filter(([k]) => k.trim())) };
      onSaved(editing ? await patch(`/users/${editing.id}`, body) : await post('/users', { ...body, username: f.username, password: f.generate ? undefined : f.password }));
    } catch (e) { setError(e); } finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange} className="max-w-2xl" title={editing ? `ویرایش ${editing.fullName}` : 'کاربر جدید'}
      description={editing ? undefined : 'کاربر در اولین ورود باید رمز عبور خود را تغییر دهد.'}
      footer={<><Button onClick={submit} disabled={busy || !f.fullName || !f.email || (!editing && !f.username)}>{busy ? 'در حال ذخیره…' : 'ذخیره'}</Button><Button variant="ghost" onClick={() => onOpenChange(false)}>انصراف</Button></>}>
      <div className="space-y-4">
        <ErrorBox error={error} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="نام و نام خانوادگی" htmlFor="u-fn"><Input id="u-fn" value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} /></Field>
          <Field label="عنوان و نام خانوادگی" hint="برای خطاب رسمی، مانند «خانم احمدی»"><div className="flex gap-2"><div className="w-32 shrink-0"><Select aria-label="عنوان" value={f.salutation} onChange={(e) => setF({ ...f, salutation: e.target.value })} options={SALUTATIONS} /></div><Input aria-label="نام خانوادگی" value={f.lastName} placeholder="نام خانوادگی" onChange={(e) => setF({ ...f, lastName: e.target.value })} /></div></Field>
          <Field label="گروه سازمانی" hint="واحدی که کاربر در آن کار می‌کند؛ داشبوردهای منو بر همین اساس نمایش داده می‌شوند."><GroupSelect value={f.groupId} onChange={(groupId) => setF({ ...f, groupId })} ariaLabel="گروه سازمانی" /></Field>
          <Field label="سمت (اختیاری)" htmlFor="u-dep"><Input id="u-dep" value={f.department} placeholder="مثلاً کارشناس ارشد حسابداری" onChange={(e) => setF({ ...f, department: e.target.value })} /></Field>
          <Field label="نام کاربری" htmlFor="u-un" hint="حروف لاتین، عدد، نقطه، خط تیره"><Input id="u-un" dir="ltr" autoComplete="off" disabled={!!editing} value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} /></Field>
          <Field label="ایمیل" htmlFor="u-em"><Input id="u-em" dir="ltr" type="email" autoComplete="off" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        </div>
        <Field label="نقش‌ها"><MultiSelect options={roles.map((r) => ({ value: String(r.id), label: r.name }))} value={f.roleIds} onChange={(roleIds) => setF({ ...f, roleIds })} placeholder="بدون نقش (بدون دسترسی)" /></Field>
        {!editing && (
          <div className="space-y-3 rounded-control border border-border p-3">
            <label className="flex items-center justify-between gap-3 text-sm">ساخت رمز موقت خودکار<Switch checked={f.generate} onCheckedChange={(generate) => setF({ ...f, generate })} aria-label="ساخت رمز موقت خودکار" /></label>
            {!f.generate && <Field label="رمز عبور موقت" htmlFor="u-pw"><Input id="u-pw" dir="ltr" type="password" autoComplete="new-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></Field>}
          </div>
        )}
        <div className="space-y-2">
          <p className="text-sm font-medium">ویژگی‌های کاربر</p>
          <p className="text-xs text-muted-foreground">برای امنیت سطح سطر استفاده می‌شود؛ مثلاً region = تهران تا فقط داده منطقه خودش را ببیند.</p>
          <KeyValueEditor value={f.attributes} onChange={(attributes) => setF({ ...f, attributes })} />
        </div>
      </div>
    </Dialog>
  );
}

export default function UsersPage() {
  const { can, me } = useAuth();
  const { toast } = useToast();
  const [status, setStatus] = React.useState('');
  const [roleId, setRoleId] = React.useState('');
  const users = useAsync((s) => get<{ users: User[] }>(`/users?status=${status}&roleId=${roleId}`, s), [status, roleId]);
  const roles = useAsync((s) => (can('roles.view') ? get('/roles', s) : get('/system/principals', s)), []);
  const roleList: { id: number; name: string }[] = roles.data?.roles || [];
  const [dialog, setDialog] = React.useState<{ open: boolean; editing: User | null }>({ open: false, editing: null });
  const [secret, setSecret] = React.useState<{ user: string; password: string } | null>(null);
  const [deleting, setDeleting] = React.useState<User | null>(null);
  const manage = can('users.manage');

  const act = async (fn: () => Promise<any>, msg: string) => {
    try { await fn(); toast({ title: msg, variant: 'success' }); users.reload(); } catch (e: any) { toast({ title: 'انجام نشد', description: e.message, variant: 'error' }); }
  };
  const rows = (users.data?.users || []).map((u) => ({ ...u, roleNames: u.roles.map((r) => r.name).join('، '), groupName: u.group?.path.join(' › ') || '' }));
  const columns: Column<any>[] = [
    { key: 'fullName', header: 'کاربر', sortable: true, cell: (u) => (
      <div className="flex items-center gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-secondary text-sm font-semibold">{u.fullName[0]}</span>
        <div className="min-w-0 leading-6">
          <div className="font-medium">{u.fullName}{u.id === me?.id && <span className="ms-2 text-xs text-muted-foreground">(شما)</span>}</div>
          <div className="truncate text-xs text-muted-foreground" dir="ltr">{u.username} · {u.email}</div>
        </div>
      </div>
    ) },
    { key: 'groupName', header: 'گروه سازمانی', sortable: true, cell: (u) => u.group ? <span title={u.group.path.join(' › ')}>{u.group.path.join(' › ')}</span> : <span className="text-warning">بدون گروه</span> },
    { key: 'roleNames', header: 'نقش‌ها', cell: (u) => (u.roles.length ? <div className="flex flex-wrap gap-x-3">{u.roles.map((r: any) => <Badge key={r.id} variant="brand">{r.name}</Badge>)}</div> : <span className="text-xs text-muted-foreground">بدون نقش</span>) },
    { key: 'status', header: 'وضعیت', sortable: true, cell: (u) => (
      <div className="flex flex-wrap gap-x-3">
        {u.status === 'active' ? <Badge variant="success">فعال</Badge> : <Badge variant="destructive">غیرفعال</Badge>}
        {u.locked && <Badge variant="warning" className="gap-1"><Lock className="size-3" />قفل</Badge>}
        {u.mustChangePassword && <Badge variant="secondary">رمز موقت</Badge>}
      </div>
    ) },
    { key: 'lastLoginAt', header: 'آخرین ورود', sortable: true, cell: (u) => <span className="text-xs text-muted-foreground">{u.lastLoginAt ? relTime(u.lastLoginAt) : 'هرگز'}</span> },
    { key: 'id', header: <span className="sr-only">عملیات</span>, cell: (u) => manage && (
      <DropdownMenu align="end" trigger={<span className="grid size-10 place-items-center rounded-control hover:bg-accent" aria-label={`عملیات ${u.fullName}`}><MoreHorizontal className="size-4" /></span>}
        items={[
          { label: 'ویرایش', icon: Pencil, onSelect: () => setDialog({ open: true, editing: u }) },
          { label: 'بازنشانی رمز عبور', icon: KeyRound, onSelect: async () => { const r = await post(`/users/${u.id}/reset-password`); setSecret({ user: u.fullName, password: r.temporaryPassword }); users.reload(); } },
          ...(u.locked ? [{ label: 'باز کردن قفل', icon: LockOpen, onSelect: () => act(() => post(`/users/${u.id}/unlock`), 'قفل حساب باز شد') }] : []),
          ...(u.id !== me?.id ? [
            u.status === 'active'
              ? { label: 'غیرفعال کردن', icon: UserX, onSelect: () => act(() => patch(`/users/${u.id}`, { status: 'disabled' }), 'کاربر غیرفعال شد و نشست‌هایش بسته شد') }
              : { label: 'فعال کردن', icon: UserCheck, onSelect: () => act(() => patch(`/users/${u.id}`, { status: 'active' }), 'کاربر فعال شد') },
            { type: 'separator' as const },
            { label: 'حذف', icon: Trash2, danger: true, onSelect: () => setDeleting(u) },
          ] : []),
        ]} />
    ) },
  ];

  return (
    <>
      <PageHeader title="مدیریت کاربران" description="کاربران سامانه، نقش‌ها و وضعیت حساب‌ها. غیرفعال کردن یا بازنشانی رمز، همه نشست‌های باز کاربر را می‌بندد."
        actions={manage && <Button onClick={() => setDialog({ open: true, editing: null })}><UserPlus className="size-4" />کاربر جدید</Button>} />
      <ErrorBox error={users.error} className="mb-4" />
      <DataTable rows={rows} columns={columns} rowKey={(r) => String(r.id)} loading={users.loading && !users.data} pageSize={12}
        searchKeys={['fullName', 'username', 'email', 'department', 'roleNames', 'groupName']} searchPlaceholder="جست‌وجوی نام، ایمیل یا گروه"
        toolbar={<div className="flex gap-2">
          <div className="w-40"><Select aria-label="وضعیت" value={status} onChange={(e) => setStatus(e.target.value)} options={[{ value: '', label: 'همه وضعیت‌ها' }, { value: 'active', label: 'فعال' }, { value: 'disabled', label: 'غیرفعال' }]} /></div>
          <div className="w-44"><Select aria-label="نقش" value={roleId} onChange={(e) => setRoleId(e.target.value)} options={[{ value: '', label: 'همه نقش‌ها' }, ...roleList.map((r) => ({ value: String(r.id), label: r.name }))]} /></div>
        </div>} />
      <UserDialog open={dialog.open} onOpenChange={(o) => setDialog({ ...dialog, open: o })} editing={dialog.editing} roles={roleList}
        onSaved={(r) => {
          setDialog({ open: false, editing: null });
          users.reload();
          if (r.temporaryPassword) setSecret({ user: r.user.fullName, password: r.temporaryPassword });
          else toast({ title: 'کاربر ذخیره شد', variant: 'success' });
        }} />
      <Dialog open={!!secret} onOpenChange={() => setSecret(null)} title="رمز عبور موقت" description={`این رمز را از یک مسیر امن به ${secret?.user} بدهید. فقط همین یک بار نمایش داده می‌شود و کاربر در اولین ورود باید آن را عوض کند.`}
        footer={<Button onClick={() => setSecret(null)}>متوجه شدم</Button>}>
        <div className="flex items-center gap-2">
          <code dir="ltr" className="flex-1 rounded-control bg-muted px-3 py-2 font-mono text-base">{secret?.password}</code>
          <Button variant="outline" size="icon" aria-label="کپی رمز" onClick={() => { navigator.clipboard?.writeText(secret!.password); toast({ title: 'رمز کپی شد' }); }}><Copy className="size-4" /></Button>
        </div>
      </Dialog>
      <AlertDialog open={!!deleting} onOpenChange={() => setDeleting(null)} destructive title={`حساب «${deleting?.fullName}» حذف شود؟`} description="به جای حذف می‌توانید حساب را غیرفعال کنید تا سوابق او در گزارش رویدادها خواناتر بماند."
        confirmText="حذف حساب" onConfirm={() => act(() => del(`/users/${deleting!.id}`), 'کاربر حذف شد')} />
    </>
  );
}
