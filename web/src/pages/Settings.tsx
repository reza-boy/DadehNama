import * as React from 'react';
import { Save } from 'lucide-react';
import { get, patch } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input, Field } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { PageHeader, SectionCard, useAsync, ErrorBox, LoadingBlock } from '@/components/app/common';

export default function SettingsPage() {
  const { toast } = useToast();
  const { data, loading, error } = useAsync((s) => get('/system/settings', s), []);
  const [f, setF] = React.useState<any>(null);
  const [saveError, setSaveError] = React.useState<any>(null);
  React.useEffect(() => { if (data) setF(data.settings); }, [data]);
  if (loading || !f) return error ? <ErrorBox error={error} /> : <LoadingBlock rows={4} />;
  const num = (k: string) => ({ value: String(f[k]), onChange: (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: Number(e.target.value) }) });
  return (
    <>
      <PageHeader title="تنظیمات سامانه" description="سیاست‌های امنیتی و مشخصات سازمان"
        actions={<Button onClick={async () => { setSaveError(null); try { const r = await patch('/system/settings', f); setF(r.settings); toast({ title: 'تنظیمات ذخیره شد', variant: 'success' }); } catch (e) { setSaveError(e); } }}><Save className="size-4" />ذخیره</Button>} />
      <ErrorBox error={saveError} className="mb-4" />
      <div className="grid gap-6 xl:grid-cols-2">
        <SectionCard title="سازمان">
          <Field label="نام سازمان" htmlFor="org" hint="در صفحه ورود و سربرگ سامانه نمایش داده می‌شود"><Input id="org" value={f.orgName} onChange={(e) => setF({ ...f, orgName: e.target.value })} /></Field>
        </SectionCard>
        <SectionCard title="نشست و رمز عبور">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="مدت اعتبار نشست (ساعت)" htmlFor="sh"><Input id="sh" dir="ltr" type="number" min={1} max={720} {...num('sessionHours')} /></Field>
            <Field label="حداقل طول رمز عبور" htmlFor="pl"><Input id="pl" dir="ltr" type="number" min={6} max={64} {...num('passwordMinLength')} /></Field>
            <Field label="قفل حساب پس از چند تلاش ناموفق" htmlFor="lt"><Input id="lt" dir="ltr" type="number" min={3} max={20} {...num('lockoutThreshold')} /></Field>
            <Field label="مدت قفل (دقیقه)" htmlFor="lm"><Input id="lm" dir="ltr" type="number" min={1} max={1440} {...num('lockoutMinutes')} /></Field>
          </div>
        </SectionCard>
      </div>
    </>
  );
}
