import * as React from 'react';
import { Plus, Megaphone, Pencil, Trash2, Save } from 'lucide-react';
import { get, post, patch, del } from '@/lib/api';
import { faDateTime } from '@/lib/format';
import { Button } from '@/components/ui/button';
import { Input, Field } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/components/ui/toast';
import { PageHeader, SectionCard, useAsync, ErrorBox, LoadingBlock } from '@/components/app/common';

export const NEWS_KINDS: Record<string, { label: string; variant: any }> = {
  news: { label: 'خبر', variant: 'secondary' },
  update: { label: 'به‌روزرسانی', variant: 'brand' },
  maintenance: { label: 'نگهداری', variant: 'warning' },
  dashboard: { label: 'داشبورد تازه', variant: 'success' },
};

type Form = { id?: number; kind: string; title: string; body: string; showOnLogin: boolean; notify: boolean };
const blank: Form = { kind: 'update', title: '', body: '', showOnLogin: true, notify: true };

/** Announcements: shown in the login page feed and (optionally) sent to everyone's notifications. */
export default function NewsAdminPage() {
  const { toast } = useToast();
  const { data, loading, error, reload } = useAsync((s) => get('/system/announcements', s), []);
  const [f, setF] = React.useState<Form>(blank);
  const [saveError, setSaveError] = React.useState<any>(null);
  const save = async () => {
    setSaveError(null);
    try {
      if (f.id) await patch(`/system/announcements/${f.id}`, f);
      else await post('/system/announcements', f);
      toast({ title: f.id ? 'خبر ویرایش شد' : 'خبر منتشر شد', variant: 'success' });
      setF(blank); reload();
    } catch (e) { setSaveError(e); }
  };
  return (
    <>
      <PageHeader title="اخبار و اطلاعیه‌ها" description="تازه‌های سامانه، به‌روزرسانی‌ها و زمان‌های نگهداری؛ در صفحه ورود و در اعلان‌های همه کاربران نمایش داده می‌شوند. داشبوردهای تازه بخش‌های عمومی خودکار به فید صفحه ورود اضافه می‌شوند." />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)]">
        <SectionCard title={f.id ? 'ویرایش خبر' : 'خبر تازه'} actions={f.id ? <Button variant="ghost" size="sm" onClick={() => setF(blank)}>انصراف</Button> : undefined}>
          <div className="space-y-4">
            <ErrorBox error={saveError} />
            <Field label="نوع"><Select aria-label="نوع خبر" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })} options={['update', 'news', 'maintenance'].map((k) => ({ value: k, label: NEWS_KINDS[k].label }))} /></Field>
            <Field label="عنوان" htmlFor="n-title"><Input id="n-title" maxLength={160} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="مثلاً: تقویم شمسی به همه فیلترها اضافه شد" /></Field>
            <Field label="متن" htmlFor="n-body"><Textarea id="n-body" rows={4} maxLength={2000} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} /></Field>
            <label className="flex items-center justify-between gap-3 text-sm">نمایش در صفحه ورود<Switch checked={f.showOnLogin} onCheckedChange={(showOnLogin) => setF({ ...f, showOnLogin })} aria-label="نمایش در صفحه ورود" /></label>
            {!f.id && <label className="flex items-center justify-between gap-3 text-sm">ارسال اعلان برای همه کاربران<Switch checked={f.notify} onCheckedChange={(notify) => setF({ ...f, notify })} aria-label="ارسال اعلان برای همه" /></label>}
            <Button onClick={save} disabled={!f.title.trim()}>{f.id ? <><Save className="size-4" />ذخیره</> : <><Plus className="size-4" />انتشار</>}</Button>
          </div>
        </SectionCard>
        <div className="min-w-0">
          <ErrorBox error={error} />
          {loading && !data ? <LoadingBlock rows={4} /> : !data?.announcements.length ? (
            <div className="flex flex-col items-center gap-2 rounded-surface border border-dashed border-border p-12 text-sm text-muted-foreground"><Megaphone className="size-8" />هنوز خبری منتشر نشده است.</div>
          ) : (
            <ul className="space-y-3">
              {data.announcements.map((a: any) => (
                <li key={a.id} className="rounded-surface border border-border bg-card p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={NEWS_KINDS[a.kind]?.variant}>{NEWS_KINDS[a.kind]?.label}</Badge>
                    {!a.showOnLogin && <Badge variant="secondary">فقط اعلان</Badge>}
                    <span className="ms-auto text-xs text-muted-foreground">{a.author} · {faDateTime(a.publishedAt)}</span>
                  </div>
                  <p className="mt-2 font-medium">{a.title}</p>
                  {a.body && <p className="mt-1 whitespace-pre-wrap text-sm leading-7 text-muted-foreground">{a.body}</p>}
                  <div className="mt-2 flex gap-1">
                    <Button size="sm" variant="ghost" onClick={() => setF({ id: a.id, kind: a.kind, title: a.title, body: a.body || '', showOnLogin: a.showOnLogin, notify: false })}><Pencil className="size-4" />ویرایش</Button>
                    <Button size="sm" variant="ghost" onClick={async () => { await del(`/system/announcements/${a.id}`); reload(); }}><Trash2 className="size-4" />حذف</Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </>
  );
}
