import * as React from 'react';
import { Link } from 'react-router-dom';
import { FolderTree, Plus, Folder, Globe2, ChevronLeft, Save, Trash2, Users, LayoutGrid, MoveRight, AlertTriangle } from 'lucide-react';
import { get, post, patch, put, del } from '@/lib/api';
import { cn, fa } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input, Field } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/toast';
import { PageHeader, SectionCard, useAsync, ErrorBox, LoadingBlock, AccessEditor, type AccessEntry } from '@/components/app/common';
import { GroupSelect, loadGroupOptions } from '@/components/app/group-select';

type G = { id: number; name: string; description: string | null; isPublic: boolean; parentId: number | null; depth: number; dashboards: number; users: number; access: AccessEntry[]; children: G[] };

const flatten = (list: G[]): G[] => list.flatMap((g) => [g, ...flatten(g.children)]);
const subtreeIds = (g: G): number[] => [g.id, ...g.children.flatMap(subtreeIds)];
const height = (g: G): number => 1 + Math.max(0, ...g.children.map(height));

function Tree({ nodes, selected, onSelect, open, toggle }: { nodes: G[]; selected: number | null; onSelect: (id: number) => void; open: Set<number>; toggle: (id: number) => void }) {
  return (
    <ul className="space-y-0.5">
      {nodes.map((g) => (
        <li key={g.id}>
          <div className={cn('flex items-center rounded-control text-sm', selected === g.id ? 'bg-accent font-medium' : 'hover:bg-accent/60')} style={{ paddingInlineStart: `${(g.depth - 1) * 16}px` }}>
            {g.children.length ? (
              <button type="button" className="grid size-8 shrink-0 place-items-center text-muted-foreground hover:text-foreground" onClick={() => toggle(g.id)} aria-expanded={open.has(g.id)} aria-label={`زیرگروه‌های ${g.name}`}>
                <ChevronLeft className={cn('size-4 transition-transform', open.has(g.id) && '-rotate-90')} />
              </button>
            ) : <span className="size-8 shrink-0" />}
            <button type="button" onClick={() => onSelect(g.id)} className="flex min-w-0 flex-1 items-center gap-2 py-2 pe-3 text-start">
              {g.isPublic ? <Globe2 className="size-4 shrink-0 text-brand" /> : <Folder className="size-4 shrink-0 text-muted-foreground" />}
              <span className="truncate">{g.name}</span>
              <span className="ms-auto flex shrink-0 gap-3 text-[11px] tabular-nums text-muted-foreground">
                <span title="داشبورد" className="flex items-center gap-1"><LayoutGrid className="size-3" />{fa(g.dashboards)}</span>
                <span title="کاربر" className="flex items-center gap-1"><Users className="size-3" />{fa(g.users)}</span>
              </span>
            </button>
          </div>
          {open.has(g.id) && g.children.length > 0 && <Tree nodes={g.children} selected={selected} onSelect={onSelect} open={open} toggle={toggle} />}
        </li>
      ))}
    </ul>
  );
}

function Detail({ g, all, maxDepth, onChanged, onDeleted, onAddChild }: { g: G; all: G[]; maxDepth: number; onChanged: () => void; onDeleted: () => void; onAddChild: (parent: G) => void }) {
  const { toast } = useToast();
  const [f, setF] = React.useState({ name: g.name, description: g.description || '', isPublic: g.isPublic, parentId: g.parentId });
  const [access, setAccess] = React.useState<AccessEntry[]>(g.access);
  const [error, setError] = React.useState<any>(null);
  const dashboards = useAsync((s) => get(`/groups/${g.id}/dashboards`, s), [g.id, g.dashboards]);
  const [picked, setPicked] = React.useState<number[]>([]);
  const [moveTarget, setMoveTarget] = React.useState<number | null>(null);
  const [deleting, setDeleting] = React.useState(false);
  const [deleteTarget, setDeleteTarget] = React.useState<number | null>(null);
  React.useEffect(() => { setF({ name: g.name, description: g.description || '', isPublic: g.isPublic, parentId: g.parentId }); setAccess(g.access); setPicked([]); setError(null); }, [g]);

  const mine = subtreeIds(g);
  const h = height(g);
  const run = async (fn: () => Promise<any>, msg: string) => {
    setError(null);
    try { await fn(); await loadGroupOptions(true); toast({ title: msg, variant: 'success' }); onChanged(); return true; } catch (e) { setError(e); return false; }
  };
  const save = () => run(async () => {
    await patch(`/groups/${g.id}`, { name: f.name, description: f.description, isPublic: f.isPublic, parentId: f.parentId });
    await put(`/groups/${g.id}/access`, { entries: access });
  }, 'گروه ذخیره شد');
  const moveDashboards = () => run(() => post('/groups/move-dashboards', { dashboardIds: picked, groupId: moveTarget }), `${fa(picked.length)} داشبورد منتقل شد`).then((ok) => ok && setPicked([]));
  const remove = async () => {
    const ok = await run(() => del(`/groups/${g.id}${deleteTarget ? `?moveTo=${deleteTarget}` : ''}`), 'گروه حذف شد');
    if (ok) { setDeleting(false); onDeleted(); }
  };
  const path: string[] = [];
  for (let p: G | undefined = g; p; p = all.find((x) => x.id === p!.parentId)) path.unshift(p.name);

  return (
    <div className="space-y-6">
      <ErrorBox error={error} />
      <SectionCard title={<span className="flex items-center gap-2">{g.isPublic ? <Globe2 className="size-4 text-brand" /> : <Folder className="size-4" />}{path.join(' › ')}</span>}
        description={`سطح ${fa(g.depth)} از ${fa(maxDepth)} · ${fa(g.users)} کاربر · ${fa(g.dashboards)} داشبورد`}
        actions={<div className="flex gap-2">
          <Button variant="outline" size="sm" disabled={g.depth >= maxDepth} title={g.depth >= maxDepth ? 'به حداکثر سطح رسیده است' : undefined} onClick={() => onAddChild(g)}><Plus className="size-4" />زیرگروه</Button>
          <Button size="sm" onClick={save}><Save className="size-4" />ذخیره</Button>
        </div>}>
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="نام" htmlFor="g-name"><Input id="g-name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field label="زیرمجموعه‌ی" hint="برای جابه‌جایی گروه (همراه زیرگروه‌هایش) والد را عوض کنید.">
            <GroupSelect value={f.parentId} onChange={(parentId) => setF({ ...f, parentId })} allowEmpty emptyLabel="— سطح اول (بدون والد) —" ariaLabel="گروه والد"
              exclude={(o) => mine.includes(o.id) || o.depth + h > maxDepth} />
          </Field>
          <Field label="توضیح" htmlFor="g-desc" className="md:col-span-2"><Textarea id="g-desc" rows={2} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
          <label className="flex items-center justify-between gap-3 text-sm md:col-span-2">
            <span>بخش عمومی<span className="block text-xs text-muted-foreground">داشبوردهای این بخش و زیربخش‌هایش برای همه کاربران سازمان نمایش داده می‌شود.</span></span>
            <Switch checked={f.isPublic} onCheckedChange={(isPublic) => setF({ ...f, isPublic })} aria-label="بخش عمومی" />
          </label>
        </div>
      </SectionCard>

      {(
        <SectionCard title="دسترسی بخش و مسئولان داده" description="هر دسترسی به زیربخش‌ها هم می‌رسد. انتخاب یک گروه یعنی اعضای آن گروه و همه زیرگروه‌هایش. تغییرات با دکمه «ذخیره» بالا اعمال می‌شود.">
          <AccessEditor value={access} onChange={setAccess} levelLabels={{ view: 'مشاهده', edit: 'مسئول داده' }} emptyHint="هیچ‌کس جز مدیران — حداقل گروه خود این بخش را اضافه کنید." />
          <p className="mt-3 text-xs leading-6 text-muted-foreground">«مسئول داده» نظرهای کاربران روی داشبوردهای این بخش را تایید می‌کند، به درخواست‌ها پاسخ می‌دهد و یادداشت تحلیلی می‌نویسد.</p>
        </SectionCard>
      )}

      <SectionCard title="داشبوردهای این گروه" description="برای جابه‌جایی، داشبوردها را انتخاب و گروه مقصد را تعیین کنید.">
        {dashboards.loading && !dashboards.data ? <LoadingBlock rows={2} /> : !dashboards.data?.dashboards.length ? (
          <p className="text-sm text-muted-foreground">داشبوردی مستقیماً در این گروه نیست.</p>
        ) : (
          <div className="space-y-3">
            <ul className="divide-y divide-border rounded-control border border-border">
              {dashboards.data.dashboards.map((d: any) => (
                <li key={d.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                  <Checkbox checked={picked.includes(d.id)} onCheckedChange={(v) => setPicked(v ? [...picked, d.id] : picked.filter((x) => x !== d.id))} aria-label={`انتخاب ${d.title}`} />
                  <Link to={`/dashboards/${d.id}`} className="min-w-0 flex-1 truncate hover:text-brand">{d.title}</Link>
                  <Badge variant={d.status === 'published' ? 'success' : 'secondary'}>{d.status === 'published' ? 'منتشرشده' : 'پیش‌نویس'}</Badge>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap items-end gap-2">
              <div className="min-w-56 flex-1"><GroupSelect value={moveTarget} onChange={setMoveTarget} allowEmpty emptyLabel="بدون گروه" ariaLabel="گروه مقصد" exclude={(o) => o.id === g.id} /></div>
              <Button variant="secondary" disabled={!picked.length} onClick={moveDashboards}><MoveRight className="size-4" />انتقال {picked.length ? fa(picked.length) : ''} داشبورد</Button>
            </div>
          </div>
        )}
      </SectionCard>

      <SectionCard title="حذف گروه" description={g.children.length ? 'ابتدا زیرگروه‌ها را حذف یا به جای دیگری منتقل کنید.' : 'کاربران و داشبوردهای این گروه به گروه دیگری منتقل می‌شوند.'}>
        <Button variant="destructive" disabled={!!g.children.length} onClick={() => { setDeleteTarget(g.parentId); setDeleting(true); }}><Trash2 className="size-4" />حذف «{g.name}»</Button>
      </SectionCard>

      <Dialog open={deleting} onOpenChange={setDeleting} role="alertdialog" title={`حذف «${g.name}»`}
        description={g.users || g.dashboards ? `${fa(g.users)} کاربر و ${fa(g.dashboards)} داشبورد به گروه مقصد منتقل می‌شوند.` : 'این گروه خالی است.'}
        footer={<><Button variant="ghost" onClick={() => setDeleting(false)}>انصراف</Button><Button variant="destructive" disabled={(g.users > 0 || g.dashboards > 0) && !deleteTarget} onClick={remove}>حذف</Button></>}>
        {(g.users > 0 || g.dashboards > 0) && <Field label="انتقال به"><GroupSelect value={deleteTarget} onChange={setDeleteTarget} ariaLabel="گروه مقصد حذف" exclude={(o) => o.id === g.id} /></Field>}
      </Dialog>
    </div>
  );
}

export default function GroupsPage() {
  const { toast } = useToast();
  const { data, loading, error, reload } = useAsync((s) => get('/groups', s), []);
  const [selected, setSelected] = React.useState<number | null>(null);
  const [open, setOpen] = React.useState<Set<number>>(new Set());
  const [adding, setAdding] = React.useState<{ parent: G | null } | null>(null);
  const [name, setName] = React.useState('');
  const [addError, setAddError] = React.useState<any>(null);
  const all = React.useMemo(() => flatten(data?.groups || []), [data]);
  React.useEffect(() => { if (data && !selected && all[0]) { setSelected(all[0].id); setOpen(new Set(all.filter((g) => g.depth === 1).map((g) => g.id))); } }, [data, all, selected]);
  const current = all.find((g) => g.id === selected);
  const toggle = (id: number) => setOpen((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const add = async () => {
    setAddError(null);
    try {
      const r = await post('/groups', { name, parentId: adding?.parent?.id ?? null });
      await loadGroupOptions(true);
      setAdding(null); setName('');
      if (adding?.parent) setOpen((s) => new Set(s).add(adding.parent!.id));
      setSelected(r.group.id);
      reload();
      toast({ title: 'گروه ساخته شد', variant: 'success' });
    } catch (e) { setAddError(e); }
  };

  return (
    <>
      <PageHeader title="گروه‌ها و بخش‌ها" description={`ساختار سازمانی تا ${fa(data?.maxDepth || 3)} سطح. هر کاربر عضو یک گروه است و داشبوردها در گروه‌ها دسته‌بندی و در منوی کاربران نمایش داده می‌شوند.`}
        actions={<Button onClick={() => { setName(''); setAddError(null); setAdding({ parent: null }); }}><Plus className="size-4" />گروه سطح اول</Button>} />
      <ErrorBox error={error} />
      {!!data?.usersWithoutGroup && (
        <div className="mb-4 flex items-center gap-2 rounded-control border border-warning/40 bg-warning/10 p-3 text-sm"><AlertTriangle className="size-4" />{fa(data.usersWithoutGroup)} کاربر هنوز گروه سازمانی ندارند؛ از صفحه «کاربران» گروهشان را تعیین کنید.</div>
      )}
      {loading && !data ? <LoadingBlock rows={6} /> : (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,360px)_minmax(0,1fr)]">
          <SectionCard title={<span className="flex items-center gap-2"><FolderTree className="size-4" />ساختار</span>} description={data?.unfiled ? `${fa(data.unfiled)} داشبورد بدون گروه` : undefined}>
            {all.length ? <Tree nodes={data.groups} selected={selected} onSelect={setSelected} open={open} toggle={toggle} /> : <p className="text-sm text-muted-foreground">هنوز گروهی ساخته نشده است.</p>}
          </SectionCard>
          <div className="min-w-0">{current ? <Detail key={current.id} g={current} all={all} maxDepth={data.maxDepth} onChanged={reload} onDeleted={() => { setSelected(null); reload(); }} onAddChild={(parent) => { setName(''); setAddError(null); setAdding({ parent }); }} /> : null}</div>
        </div>
      )}
      <Dialog open={!!adding} onOpenChange={(o) => !o && setAdding(null)} title={adding?.parent ? `زیرگروه جدید در «${adding.parent.name}»` : 'گروه سطح اول جدید'}
        description="به‌طور پیش‌فرض فقط اعضای همین گروه (و زیرگروه‌هایش) داشبوردهای آن را می‌بینند؛ بعداً قابل تغییر است."
        footer={<><Button variant="ghost" onClick={() => setAdding(null)}>انصراف</Button><Button onClick={add} disabled={!name.trim()}><Plus className="size-4" />ساخت</Button></>}>
        <div className="space-y-3">
          <ErrorBox error={addError} />
          <Field label="نام گروه" htmlFor="ng-name"><Input id="ng-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="مثلاً واحد منابع انسانی" onKeyDown={(e) => e.key === 'Enter' && name.trim() && add()} /></Field>
        </div>
      </Dialog>
    </>
  );
}
