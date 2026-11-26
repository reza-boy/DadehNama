import * as React from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowRight, Play, Plus, Trash2, Wand2, Save, ShieldCheck, DatabaseZap } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { get, post, patch, del } from '@/lib/api';
import { fa } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input, Field } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { AlertDialog } from '@/components/ui/alert-dialog';
import { useToast } from '@/components/ui/toast';
import { PageHeader, SectionCard, useAsync, ErrorBox, LoadingBlock, ResultTable, AccessEditor, CodeArea, type AccessEntry } from '@/components/app/common';
import { IsoDatePicker, JalaliPeriodInput, PERIOD_TYPES, PERIOD_TYPE_LABELS, type PeriodType } from '@/components/app/jalali-inputs';

type Param = { name: string; label: string; type: 'text' | 'number' | 'date' | PeriodType; multiple: boolean; required: boolean; default: any };
const EMPTY = { name: '', description: '', connectionId: '', query: '', params: [] as Param[], rlsFilter: '', cacheTtl: 60 };
const PARAM_RE = /\{\{\s*([A-Za-z_]\w*(?:\.[A-Za-z_]\w*)?)\s*\}\}/g;

export default function DatasetEditPage() {
  const { id } = useParams();
  const isNew = id === 'new';
  const nav = useNavigate();
  const { can } = useAuth();
  const { toast } = useToast();
  const manage = can('datasets.manage');
  const conns = useAsync((s) => (manage ? get('/connections', s) : Promise.resolve({ connections: [] })), []);
  const types = useAsync((s) => (manage ? get('/connections/types', s) : Promise.resolve({ types: [] })), []);
  const existing = useAsync((s) => (isNew ? Promise.resolve(null) : get(`/datasets/${id}`, s)), [id]);
  const [f, setF] = React.useState<typeof EMPTY>(EMPTY);
  const [access, setAccess] = React.useState<AccessEntry[]>([]);
  const [values, setValues] = React.useState<Record<string, string>>({});
  const [result, setResult] = React.useState<any>(null);
  const [runError, setRunError] = React.useState<any>(null);
  const [saveError, setSaveError] = React.useState<any>(null);
  const [busy, setBusy] = React.useState<'' | 'run' | 'save'>('');
  const [confirmDel, setConfirmDel] = React.useState(false);

  React.useEffect(() => {
    const d = existing.data?.dataset;
    if (d) {
      setF({ name: d.name, description: d.description || '', connectionId: String(d.connectionId), query: d.query, params: d.params, rlsFilter: d.rlsFilter || '', cacheTtl: d.cacheTtl });
      setAccess(existing.data.access || []);
    }
  }, [existing.data]);

  const conn = conns.data?.connections.find((c: any) => String(c.id) === f.connectionId);
  const ctype = types.data?.types.find((t: any) => t.type === conn?.type);
  const isSql = !ctype || ctype.language === 'sql';
  const used = [...new Set([...f.query.matchAll(PARAM_RE), ...f.rlsFilter.matchAll(PARAM_RE)].map((m) => m[1]))];
  const undeclared = used.filter((n) => !n.startsWith('user.') && !f.params.some((p) => p.name === n || (PERIOD_TYPES.includes(p.type as PeriodType) && ['from', 'to', 'end'].some((x) => `${p.name}.${x}` === n))));

  const setParam = (i: number, patchP: Partial<Param>) => setF({ ...f, params: f.params.map((p, j) => (j === i ? { ...p, ...patchP } : p)) });
  const coerced = () => Object.fromEntries(f.params.map((p) => {
    const v = values[p.name];
    if (v === undefined || v === '') return [p.name, null];
    return [p.name, p.multiple ? v.split(/[،,]/).map((x) => x.trim()).filter(Boolean) : v];
  }));

  const run = async () => {
    setBusy('run'); setRunError(null);
    try {
      setResult(isNew || manage
        ? await post('/datasets/preview', { connectionId: Number(f.connectionId), query: f.query, params: f.params, rlsFilter: f.rlsFilter || null, values: coerced() })
        : await post(`/datasets/${id}/run`, { values: coerced() }));
    } catch (e) { setRunError(e); setResult(null); } finally { setBusy(''); }
  };
  const save = async () => {
    setBusy('save'); setSaveError(null);
    try {
      const body = { ...f, connectionId: Number(f.connectionId), rlsFilter: f.rlsFilter || null, access };
      const r = isNew ? await post('/datasets', body) : await patch(`/datasets/${id}`, body);
      toast({ title: 'دیتاست ذخیره شد', description: `${fa(r.dataset.columns.length)} ستون شناسایی شد`, variant: 'success' });
      if (isNew) nav(`/datasets/${r.dataset.id}`, { replace: true }); else existing.reload();
    } catch (e) { setSaveError(e); } finally { setBusy(''); }
  };

  if (!isNew && existing.loading && !existing.data) return <LoadingBlock rows={6} />;
  if (existing.error) return <ErrorBox error={existing.error} />;
  const d = existing.data?.dataset;

  return (
    <>
      <PageHeader
        back={<Link to="/datasets" className="mb-2 flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowRight className="size-4" />دیتاست‌ها</Link>}
        title={isNew ? 'دیتاست جدید' : f.name || d?.name}
        description={d?.sourcePipelineId ? 'این دیتاست خروجی یک پایپ‌لاین ETL است و با هر اجرای موفق به‌روز می‌شود.' : 'کوئری را بنویسید، با مقادیر نمونه اجرا کنید و ذخیره کنید.'}
        actions={manage && <>
          <Button onClick={save} disabled={!!busy || !f.name || !f.connectionId || !f.query}><Save className="size-4" />{busy === 'save' ? 'در حال ذخیره…' : 'ذخیره دیتاست'}</Button>
          {!isNew && can('etl.manage') && <Button variant="outline" title="ساخت پایپ‌لاینی که داده این دیتاست را در یک جدول پایگاه داده بارگذاری کند" onClick={() => nav(`/etl/new?fromDataset=${id}`)}><DatabaseZap className="size-4" />انتقال به جدول</Button>}
          {!isNew && <Button variant="ghost" onClick={() => setConfirmDel(true)}><Trash2 className="size-4" />حذف</Button>}
        </>}
      />
      <ErrorBox error={saveError} className="mb-4" />
      <div className="grid gap-6 2xl:grid-cols-[minmax(0,1fr)_420px]">
        <div className="min-w-0 space-y-6">
          <SectionCard title="تعریف داده">
            <div className="space-y-4">
              <div className="grid gap-4 md:grid-cols-2">
                <Field label="نام دیتاست" htmlFor="ds-name"><Input id="ds-name" disabled={!manage} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="مثلاً فروش ماهانه به تفکیک منطقه" /></Field>
                <Field label="اتصال" htmlFor="ds-conn">
                  <Select id="ds-conn" disabled={!manage} value={f.connectionId} onChange={(e) => setF({ ...f, connectionId: e.target.value })} placeholder="انتخاب اتصال"
                    options={(conns.data?.connections || []).map((c: any) => ({ value: String(c.id), label: `${c.name} · ${c.label}` }))} />
                </Field>
                <Field label="توضیح" htmlFor="ds-desc" className="md:col-span-2"><Input id="ds-desc" disabled={!manage} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
              </div>
              <Field label={isSql ? 'کوئری SQL' : 'کوئری JSON'} hint={<>برای پارامتر از <code dir="ltr">{'{{name}}'}</code> استفاده کنید؛ مقدار به‌صورت امن (bind) ارسال می‌شود، نه به‌صورت متن. ویژگی‌های کاربر با <code dir="ltr">{'{{user.region}}'}</code> در دسترس‌اند. پارامتر دوره شمسی (سال/فصل/ماه) بازه میلادی می‌دهد: <code dir="ltr">{'order_date >= {{period.from}} AND order_date < {{period.end}}'}</code></>}>
                <CodeArea ariaLabel="کوئری" rows={12} value={f.query} onChange={(v) => manage && setF({ ...f, query: v })}
                  placeholder={ctype?.placeholder || "SELECT region, SUM(amount) AS revenue\nFROM sales\nWHERE ({{year}} IS NULL OR strftime('%Y', order_date) = {{year}})\nGROUP BY region"} />
              </Field>
              {undeclared.length > 0 && manage && (
                <div className="flex flex-wrap items-center gap-3 rounded-control border border-warning/40 bg-warning/10 p-3 text-sm">
                  پارامترهای تعریف‌نشده: {undeclared.map((n) => <code key={n} dir="ltr">{n}</code>)}
                  <Button size="sm" variant="outline" onClick={() => setF({ ...f, params: [...f.params, ...[...new Set(undeclared.map((n) => n.split('.')[0]))].map((n) => ({ name: n, label: n, type: (undeclared.some((u) => u.startsWith(`${n}.`)) ? 'jalali_month' : 'text') as Param['type'], multiple: false, required: false, default: null }))] })}><Wand2 className="size-4" />افزودن خودکار</Button>
                </div>
              )}
            </div>
          </SectionCard>

          <SectionCard title="اجرای آزمایشی" actions={<Button variant="secondary" onClick={run} disabled={!!busy || !f.connectionId || !f.query}><Play className="size-4" />{busy === 'run' ? 'در حال اجرا…' : 'اجرا'}</Button>}>
            {f.params.length > 0 && (
              <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {f.params.map((p) => (
                  <Field key={p.name} label={p.label || p.name} htmlFor={`v-${p.name}`} hint={p.multiple ? 'چند مقدار را با ویرگول جدا کنید' : PERIOD_TYPES.includes(p.type as PeriodType) ? `در کوئری: {{${p.name}.from}} تا {{${p.name}.to}}` : undefined}>
                    {p.type === 'date' ? (
                      <IsoDatePicker value={values[p.name] || null} onChange={(v) => setValues({ ...values, [p.name]: v || '' })} placeholder={p.default != null ? `پیش‌فرض: ${p.default}` : 'خالی = همه'} />
                    ) : PERIOD_TYPES.includes(p.type as PeriodType) ? (
                      <JalaliPeriodInput type={p.type as PeriodType} value={values[p.name] || null} onChange={(v) => setValues({ ...values, [p.name]: v || '' })} ariaLabel={p.label || p.name} />
                    ) : (
                      <Input id={`v-${p.name}`} dir={p.type === 'text' ? undefined : 'ltr'} placeholder={p.default != null ? `پیش‌فرض: ${p.default}` : 'خالی = همه'} value={values[p.name] ?? ''} onChange={(e) => setValues({ ...values, [p.name]: e.target.value })} />
                    )}
                  </Field>
                ))}
              </div>
            )}
            <ErrorBox error={runError} className="mb-3" />
            {result ? <ResultTable result={result} /> : !runError && <p className="text-sm text-muted-foreground">برای دیدن نتیجه، کوئری را اجرا کنید. حداکثر ۵۰٬۰۰۰ سطر برگردانده می‌شود.</p>}
          </SectionCard>
        </div>

        <div className="space-y-6">
          <SectionCard title="پارامترها" description="پارامترها از فیلترهای داشبورد مقدار می‌گیرند. مقدار خالی یعنی «همه»."
            actions={manage && <Button size="sm" variant="outline" onClick={() => setF({ ...f, params: [...f.params, { name: '', label: '', type: 'text', multiple: false, required: false, default: null }] })}><Plus className="size-4" />افزودن</Button>}>
            {f.params.length === 0 ? <p className="text-sm text-muted-foreground">این دیتاست پارامتری ندارد.</p> : (
              <ul className="space-y-4">
                {f.params.map((p, i) => (
                  <li key={i} className="space-y-3 rounded-control border border-border p-3">
                    <div className="grid grid-cols-2 gap-2">
                      <Input dir="ltr" aria-label="نام پارامتر" placeholder="name" disabled={!manage} value={p.name} onChange={(e) => setParam(i, { name: e.target.value })} />
                      <Input aria-label="عنوان پارامتر" placeholder="عنوان" disabled={!manage} value={p.label} onChange={(e) => setParam(i, { label: e.target.value })} />
                      <Select aria-label="نوع" disabled={!manage} value={p.type} onChange={(e) => setParam(i, { type: e.target.value as Param['type'] })} options={[{ value: 'text', label: 'متن' }, { value: 'number', label: 'عدد' }, { value: 'date', label: 'تاریخ' }, ...PERIOD_TYPES.map((t) => ({ value: t, label: PERIOD_TYPE_LABELS[t] }))]} />
                      <Input aria-label="مقدار پیش‌فرض" dir={PERIOD_TYPES.includes(p.type as PeriodType) ? 'ltr' : undefined} placeholder={PERIOD_TYPES.includes(p.type as PeriodType) ? 'current / previous / 1404-07' : 'پیش‌فرض'} disabled={!manage} value={p.default ?? ''} onChange={(e) => setParam(i, { default: e.target.value || null })} />
                    </div>
                    <div className="flex flex-wrap items-center gap-4 text-sm">
                      <label className="flex items-center gap-2"><Switch checked={p.multiple} disabled={!manage} onCheckedChange={(v) => setParam(i, { multiple: v })} aria-label="چندمقداری" />چندمقداری</label>
                      <label className="flex items-center gap-2"><Switch checked={p.required} disabled={!manage} onCheckedChange={(v) => setParam(i, { required: v })} aria-label="الزامی" />الزامی</label>
                      {manage && <Button variant="ghost" size="icon" className="ms-auto" aria-label="حذف پارامتر" onClick={() => setF({ ...f, params: f.params.filter((_, j) => j !== i) })}><Trash2 className="size-4" /></Button>}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>

          {isSql && (
            <SectionCard title={<span className="flex items-center gap-2"><ShieldCheck className="size-4 text-brand" />امنیت سطح سطر</span>}
              description="شرطی که برای هر کاربر به کوئری اضافه می‌شود. کاربرانی که مجوز «عبور از امنیت سطح سطر» دارند همه سطرها را می‌بینند.">
              <CodeArea ariaLabel="شرط امنیت سطح سطر" rows={3} value={f.rlsFilter} onChange={(v) => manage && setF({ ...f, rlsFilter: v })} placeholder="region = {{user.region}}" />
              <p className="mt-2 text-xs text-muted-foreground">ویژگی‌ها (مثل region) در صفحه کاربران برای هر کاربر تعریف می‌شوند. کاربر بدون ویژگی لازم، داده‌ای نمی‌بیند.</p>
            </SectionCard>
          )}

          <SectionCard title="کش و دسترسی">
            <div className="space-y-4">
              <Field label="نگه‌داری نتیجه در کش" htmlFor="ds-ttl">
                <Select id="ds-ttl" disabled={!manage} value={String(f.cacheTtl)} onChange={(e) => setF({ ...f, cacheTtl: Number(e.target.value) })}
                  options={[{ value: '0', label: 'بدون کش (همیشه زنده)' }, { value: '60', label: '۱ دقیقه' }, { value: '300', label: '۵ دقیقه' }, { value: '900', label: '۱۵ دقیقه' }, { value: '3600', label: '۱ ساعت' }, { value: '86400', label: '۱ روز' }]} />
              </Field>
              {manage && <AccessEditor value={access} onChange={setAccess} levels={false} emptyHint="همه کاربرانی که مجوز مشاهده دیتاست دارند می‌توانند آن را به داشبورد وصل کنند." />}
            </div>
          </SectionCard>

          {!!existing.data?.usedBy?.length && (
            <SectionCard title="استفاده در داشبوردها">
              <ul className="space-y-2">{existing.data.usedBy.map((u: any) => <li key={u.id}><Link className="text-sm hover:text-brand" to={`/dashboards/${u.id}`}>{u.title}</Link></li>)}</ul>
            </SectionCard>
          )}
          {d?.columns?.length > 0 && (
            <SectionCard title={`ستون‌ها (${fa(d.columns.length)})`}>
              <ul className="flex flex-wrap gap-2" dir="ltr">{d.columns.map((c: any) => <li key={c.name}><Badge variant="secondary" className="font-mono">{c.name}<span className="ms-1 opacity-60">{c.type}</span></Badge></li>)}</ul>
            </SectionCard>
          )}
        </div>
      </div>
      <AlertDialog open={confirmDel} onOpenChange={setConfirmDel} destructive title="دیتاست حذف شود؟"
        description={existing.data?.usedBy?.length ? `این دیتاست به ${fa(existing.data.usedBy.length)} داشبورد متصل است؛ اتصال آن‌ها هم حذف می‌شود.` : 'این کار برگشت‌پذیر نیست.'}
        confirmText="حذف" onConfirm={async () => { await del(`/datasets/${id}?force=1`); toast({ title: 'دیتاست حذف شد' }); nav('/datasets'); }} />
    </>
  );
}
