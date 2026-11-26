import * as React from 'react';
import { Plus, ShieldCheck, Save, Trash2, Users, Lock, Copy } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { get, post, patch, del } from '@/lib/api';
import { cn, fa } from '@/lib/utils';
import { PERMISSION_GROUP_LABELS, PERMISSION_LABELS } from '@/lib/labels';
import { Button } from '@/components/ui/button';
import { Input, Field } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog } from '@/components/ui/dialog';
import { AlertDialog } from '@/components/ui/alert-dialog';
import { useToast } from '@/components/ui/toast';
import { PageHeader, SectionCard, useAsync, ErrorBox, LoadingBlock } from '@/components/app/common';

type Role = { id: number; name: string; description: string | null; isSystem: boolean; isAdmin: boolean; permissions: string[]; userCount: number };

export default function RolesPage() {
  const { can } = useAuth();
  const { toast } = useToast();
  const manage = can('roles.manage');
  const roles = useAsync((s) => get<{ roles: Role[] }>('/roles', s), []);
  const groups = useAsync((s) => get<{ groups: { key: string; perms: string[] }[] }>('/roles/permissions', s), []);
  const [selected, setSelected] = React.useState<number | null>(null);
  const [draft, setDraft] = React.useState<{ name: string; description: string; permissions: string[] } | null>(null);
  const [members, setMembers] = React.useState<any[]>([]);
  const [error, setError] = React.useState<any>(null);
  const [creating, setCreating] = React.useState(false);
  const [newName, setNewName] = React.useState('');
  const [basePerms, setBasePerms] = React.useState<string[] | null>(null);
  const [deleting, setDeleting] = React.useState(false);

  const role = roles.data?.roles.find((r) => r.id === selected);
  React.useEffect(() => { if (!selected && roles.data?.roles.length) setSelected(roles.data.roles[0].id); }, [roles.data, selected]);
  React.useEffect(() => {
    if (!role) return;
    setDraft({ name: role.name, description: role.description || '', permissions: role.permissions });
    setError(null);
    get(`/roles/${role.id}`).then((r) => setMembers(r.members)).catch(() => setMembers([]));
  }, [role]);

  const locked = !!role?.isAdmin;
  const dirty = !!(role && draft && (draft.name !== role.name || draft.description !== (role.description || '') || [...draft.permissions].sort().join() !== [...role.permissions].sort().join()));
  const toggle = (p: string, on: boolean) => draft && setDraft({ ...draft, permissions: on ? [...draft.permissions, p] : draft.permissions.filter((x) => x !== p) });
  const save = async () => {
    try {
      await patch(`/roles/${role!.id}`, draft);
      toast({ title: 'نقش ذخیره شد', description: 'تغییر مجوزها فوراً برای همه اعضای نقش اعمال می‌شود.', variant: 'success' });
      roles.reload();
    } catch (e) { setError(e); }
  };

  return (
    <>
      <PageHeader title="نقش‌ها و مجوزها" description="هر کاربر می‌تواند چند نقش داشته باشد و مجوزهایش مجموع مجوزهای نقش‌هاست. دسترسی به هر داشبورد، دیتاست و اتصال هم جداگانه قابل محدودسازی است."
        actions={manage && <Button onClick={() => { setNewName(''); setBasePerms(null); setCreating(true); }}><Plus className="size-4" />نقش جدید</Button>} />
      <ErrorBox error={roles.error} />
      {!roles.data ? <LoadingBlock rows={5} /> : (
        <div className="grid gap-6 lg:grid-cols-[280px_minmax(0,1fr)]">
          <nav aria-label="نقش‌ها" className="space-y-1">
            {roles.data.roles.map((r) => (
              <button key={r.id} type="button" onClick={() => setSelected(r.id)} aria-current={r.id === selected}
                className={cn('flex min-h-14 w-full items-center gap-3 rounded-control border px-3 py-2 text-start', r.id === selected ? 'border-brand/60 bg-brand/10' : 'border-transparent hover:bg-accent')}>
                <ShieldCheck className={cn('size-5 shrink-0', r.id === selected ? 'text-brand' : 'text-muted-foreground')} strokeWidth={1.5} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{r.name}</span>
                  <span className="block text-xs text-muted-foreground">{fa(r.permissions.length)} مجوز · {fa(r.userCount)} کاربر</span>
                </span>
                {r.isSystem && <Lock className="size-3.5 text-muted-foreground" aria-label="نقش سیستمی" />}
              </button>
            ))}
          </nav>
          {role && draft && (
            <div className="min-w-0 space-y-6">
              <SectionCard title={role.name} description={role.isSystem ? 'نقش پیش‌فرض سیستم؛ قابل حذف نیست.' : undefined}
                actions={manage && <div className="flex gap-2">
                  <Button variant="outline" onClick={() => { setNewName(`${role.name} (کپی)`); setBasePerms(role.permissions); setCreating(true); }}><Copy className="size-4" />نقش جدید از روی این</Button>
                  <Button onClick={save} disabled={!dirty || locked}><Save className="size-4" />ذخیره تغییرات</Button>
                  {!role.isSystem && <Button variant="ghost" size="icon" aria-label="حذف نقش" onClick={() => setDeleting(true)}><Trash2 className="size-4" /></Button>}
                </div>}>
                <ErrorBox error={error} className="mb-4" />
                <div className="mb-6 grid gap-4 md:grid-cols-2">
                  <Field label="نام نقش" htmlFor="r-name"><Input id="r-name" disabled={!manage} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></Field>
                  <Field label="توضیح" htmlFor="r-desc"><Input id="r-desc" disabled={!manage} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} /></Field>
                </div>
                {locked && <p className="mb-4 rounded-control bg-muted p-3 text-sm text-muted-foreground">نقش مدیر اصلی سامانه همیشه همه مجوزها را دارد تا دسترسی مدیریتی از دست نرود.</p>}
                <div className="grid gap-4 xl:grid-cols-2">
                  {groups.data?.groups.map((g) => {
                    const all = g.perms.every((p) => draft.permissions.includes(p));
                    const some = g.perms.some((p) => draft.permissions.includes(p));
                    return (
                      <fieldset key={g.key} className="rounded-control border border-border p-4" disabled={!manage || locked}>
                        <legend className="sr-only">{PERMISSION_GROUP_LABELS[g.key]}</legend>
                        <div className="mb-3 flex items-center justify-between border-b border-border pb-2">
                          <span className="font-medium">{PERMISSION_GROUP_LABELS[g.key]}</span>
                          <Checkbox label="همه" checked={all ? true : some ? 'indeterminate' : false} disabled={!manage || locked}
                            onCheckedChange={(on) => setDraft({ ...draft, permissions: on ? [...new Set([...draft.permissions, ...g.perms])] : draft.permissions.filter((p) => !g.perms.includes(p)) })} />
                        </div>
                        <div className="space-y-3">
                          {g.perms.map((p) => (
                            <Checkbox key={p} checked={draft.permissions.includes(p)} disabled={!manage || locked} onCheckedChange={(on) => toggle(p, on)}
                              label={PERMISSION_LABELS[p]?.label || p} description={PERMISSION_LABELS[p]?.hint} />
                          ))}
                        </div>
                      </fieldset>
                    );
                  })}
                </div>
              </SectionCard>
              <SectionCard title={<span className="flex items-center gap-2"><Users className="size-4" />اعضای این نقش ({fa(members.length)})</span>} description="برای تغییر نقش کاربران به بخش «کاربران» بروید.">
                {members.length === 0 ? <p className="text-sm text-muted-foreground">کاربری این نقش را ندارد.</p> : (
                  <ul className="flex flex-wrap gap-2">
                    {members.map((m) => <li key={m.id}><Badge variant={m.status === 'active' ? 'default' : 'secondary'} className="rounded-full border border-border px-3">{m.fullName}</Badge></li>)}
                  </ul>
                )}
              </SectionCard>
            </div>
          )}
        </div>
      )}
      <Dialog open={creating} onOpenChange={setCreating} title="نقش جدید" description={basePerms ? 'نقش جدید با همان مجوزها ساخته می‌شود؛ سپس آن را در ماتریس تغییر دهید. فقط مجوزهایی را می‌توانید بدهید که خودتان دارید.' : 'بعد از ساخت، مجوزهای نقش را در ماتریس انتخاب کنید. فقط مجوزهایی را می‌توانید بدهید که خودتان دارید.'}
        footer={<Button disabled={!newName.trim()} onClick={async () => {
          try { const r = await post('/roles', { name: newName, permissions: basePerms || ['dashboards.view'] }); setCreating(false); roles.reload(); setSelected(r.role.id); } catch (e: any) { toast({ title: 'ساخت نقش ممکن نشد', description: e.message, variant: 'error' }); }
        }}>ساخت نقش</Button>}>
        <Field label="نام نقش" htmlFor="nr"><Input id="nr" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="مثلاً مدیران مالی" /></Field>
      </Dialog>
      <AlertDialog open={deleting} onOpenChange={setDeleting} destructive title={`نقش «${role?.name}» حذف شود؟`} description={role?.userCount ? `${fa(role.userCount)} کاربر این نقش را از دست می‌دهند.` : undefined}
        confirmText="حذف نقش" onConfirm={async () => { await del(`/roles/${role!.id}`); setSelected(null); roles.reload(); }} />
    </>
  );
}
