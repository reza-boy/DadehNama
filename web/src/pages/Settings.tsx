import * as React from 'react';
import { Save, Upload, Trash2, Check, Moon, Sun, Bot, KeyRound, Clock } from 'lucide-react';
import { Select } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { get, patch, upload, del } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { ACCENTS, DEFAULT_BRANDING, accentTone, type Branding } from '@/lib/branding';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input, Field } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/components/ui/toast';
import { PageHeader, SectionCard, useAsync, ErrorBox, LoadingBlock } from '@/components/app/common';
import { BrandMark } from '@/components/app/brand';
import { setDisplayTimezone } from '@/lib/format';

const COMMON_ZONES = ['Asia/Tehran', 'UTC', 'Asia/Dubai', 'Asia/Kabul', 'Asia/Baku', 'Europe/Istanbul', 'Europe/London', 'Europe/Berlin', 'America/New_York'];
const TIMEZONES: string[] = (() => {
  try { const all = (Intl as any).supportedValuesOf?.('timeZone') as string[] | undefined; return [...COMMON_ZONES, ...(all || []).filter((z) => !COMMON_ZONES.includes(z))]; } catch { return COMMON_ZONES; }
})();

const logoUrlOf = (s: any) => (s?.logo?.v ? `/api/auth/logo?v=${s.logo.v}` : null);
const brandingOf = (s: any): Partial<Branding> => ({
  appName: s.appName, orgName: s.orgName, loginTitle: s.loginTitle, loginText: s.loginText, supportText: s.supportText, loginPortalLabel: s.loginPortalLabel, loginHeadline: s.loginHeadline, loginSubheadline: s.loginSubheadline, loginPulseLabel: s.loginPulseLabel, loginFooter: s.loginFooter,
  accent: s.accent, accentButtons: !!s.accentButtons, defaultTheme: s.defaultTheme, logoUrl: logoUrlOf(s),
});

/** A miniature sidebar + login card painted with the chosen palette, independent of the live page. */
function BrandPreview({ f, mode }: { f: any; mode: 'light' | 'dark' }) {
  const t = accentTone(f.accent, mode);
  const vars = {
    '--brand': t.brand, '--brand-foreground': t.fg, '--chart-1': t.brand,
    ...(f.accentButtons ? { '--primary': t.brand, '--primary-foreground': t.fg } : {}),
  } as React.CSSProperties;
  return (
    <div data-theme={mode === 'light' ? 'paper' : 'graphite'} style={vars} className="overflow-hidden rounded-surface border border-border bg-background text-foreground">
      <div className="flex items-center gap-2.5 border-b border-border p-3">
        <BrandMark logoUrl={logoUrlOf(f)} className="size-8" />
        <div className="min-w-0 leading-5">
          <div className="truncate text-sm font-bold">{f.appName || '—'}</div>
          <div className="truncate text-[11px] text-muted-foreground">{f.orgName || '—'}</div>
        </div>
      </div>
      <div className="grid gap-3 p-4 sm:grid-cols-[1fr_120px]">
        <div className="min-w-0 space-y-2">
          <p className="font-display text-sm">{f.loginTitle || '—'}</p>
          <p className="line-clamp-2 text-xs leading-6 text-muted-foreground">{f.loginText}</p>
          <div className="flex flex-wrap gap-2 pt-1">
            <span className="rounded-control bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground">ورود</span>
            <span className="rounded-control bg-brand px-3 py-1.5 text-xs font-medium text-brand-foreground">اجرای کامل</span>
            <span className="text-xs text-brand underline underline-offset-4">پیوند</span>
          </div>
        </div>
        <div className="flex h-20 items-end gap-1.5" aria-hidden="true">
          {[40, 65, 50, 85, 60, 100].map((h, i) => <div key={i} className={cn('flex-1 rounded-t-sm', i === 5 ? 'bg-brand' : 'bg-foreground/15')} style={{ height: `${h}%` }} />)}
        </div>
      </div>
    </div>
  );
}

export default function SettingsPage() {
  const { toast } = useToast();
  const { setBranding, theme } = useAuth();
  const { data, loading, error } = useAsync((s) => get('/system/settings', s), []);
  const [f, setF] = React.useState<any>(null);
  const [saveError, setSaveError] = React.useState<any>(null);
  const [busy, setBusy] = React.useState(false);
  const [previewMode, setPreviewMode] = React.useState<'light' | 'dark'>(theme);
  const fileRef = React.useRef<HTMLInputElement>(null);
  const [apiKey, setApiKey] = React.useState('');
  React.useEffect(() => { if (data) setF(data.settings); }, [data]);
  if (loading || !f) return error ? <ErrorBox error={error} /> : <LoadingBlock rows={4} />;
  const num = (k: string) => ({ value: String(f[k]), onChange: (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: Number(e.target.value) }) });
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });

  const save = async () => {
    setSaveError(null); setBusy(true);
    try {
      const { logo, aiApiKeySet, aiStatus, serverTimezone, effectiveTimezone, ...body } = f;
      const r = await patch('/system/settings', { ...body, ...(apiKey ? { aiApiKey: apiKey } : {}) });
      setApiKey('');
      setF(r.settings);
      setBranding(brandingOf(r.settings));
      setDisplayTimezone(r.settings.effectiveTimezone);
      toast({ title: 'تنظیمات ذخیره شد', variant: 'success' });
    } catch (e) { setSaveError(e); } finally { setBusy(false); }
  };
  const uploadLogo = async (file: File) => {
    setSaveError(null);
    const fd = new FormData(); fd.append('file', file);
    try {
      const r = await upload('/system/branding/logo', fd);
      // keep unsaved text edits; only take the new logo from the server
      setF((cur: any) => ({ ...cur, logo: r.settings.logo }));
      setBranding({ logoUrl: logoUrlOf(r.settings) });
      toast({ title: 'لوگو بارگذاری شد', variant: 'success' });
    } catch (e) { setSaveError(e); }
  };
  const removeLogo = async () => {
    try {
      const r = await del('/system/branding/logo');
      setF((cur: any) => ({ ...cur, logo: r.settings.logo }));
      setBranding({ logoUrl: null });
    } catch (e) { setSaveError(e); }
  };
  const resetTexts = () => setF({ ...f, loginTitle: DEFAULT_BRANDING.loginTitle, loginText: DEFAULT_BRANDING.loginText, loginPortalLabel: DEFAULT_BRANDING.loginPortalLabel, loginHeadline: DEFAULT_BRANDING.loginHeadline, loginSubheadline: DEFAULT_BRANDING.loginSubheadline, loginPulseLabel: DEFAULT_BRANDING.loginPulseLabel, loginFooter: DEFAULT_BRANDING.loginFooter });

  return (
    <>
      <PageHeader title="تنظیمات سامانه" description="هویت بصری، سیاست‌های امنیتی و مشخصات سازمان"
        actions={<Button onClick={save} disabled={busy}><Save className="size-4" />ذخیره</Button>} />
      <ErrorBox error={saveError} className="mb-4" />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,420px)]">
        <div className="min-w-0 space-y-6">
          <SectionCard title="نام و لوگو" description="در صفحه ورود، منوی کناری، عنوان و آیکون تب مرورگر نمایش داده می‌شود.">
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="نام سامانه" htmlFor="app"><Input id="app" maxLength={60} value={f.appName} onChange={set('appName')} placeholder="مثلاً داده‌نما" /></Field>
                <Field label="زیرعنوان (شعار)" htmlFor="org"><Input id="org" maxLength={120} value={f.orgName} onChange={set('orgName')} placeholder="مثلاً رصد هوشمند داده" /></Field>
              </div>
              <div className="flex flex-wrap items-center gap-4 rounded-control border border-border p-3">
                <BrandMark logoUrl={logoUrlOf(f)} className="size-14" alt="لوگوی فعلی" />
                <div className="min-w-0 flex-1 basis-48 text-sm">
                  <p className="font-medium">{f.logo ? 'لوگوی سازمان' : 'لوگوی پیش‌فرض'}</p>
                  <p className="text-xs leading-6 text-muted-foreground">PNG، JPG، WebP یا SVG، حداکثر ۵۱۲ کیلوبایت. تصویر مربعی با پس‌زمینه شفاف بهترین نتیجه را می‌دهد.</p>
                </div>
                <div className="flex gap-2">
                  <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="hidden" aria-label="انتخاب فایل لوگو"
                    onChange={(e) => { const file = e.target.files?.[0]; if (file) uploadLogo(file); e.target.value = ''; }} />
                  <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()}><Upload className="size-4" />{f.logo ? 'تغییر لوگو' : 'بارگذاری لوگو'}</Button>
                  {f.logo && <Button variant="ghost" size="sm" onClick={removeLogo}><Trash2 className="size-4" />حذف لوگو</Button>}
                </div>
              </div>
            </div>
          </SectionCard>

          <SectionCard title="رنگ سامانه" description="رنگ شاخص در نمودارها، نشانه‌ها و پیوندها؛ برای حالت تیره و روشن جداگانه تنظیم شده تا خوانا بماند.">
            <div className="space-y-5">
              <div role="radiogroup" aria-label="رنگ سامانه" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {ACCENTS.map((a) => {
                  const on = f.accent === a.id;
                  return (
                    <button key={a.id} type="button" role="radio" aria-checked={on} onClick={() => setF({ ...f, accent: a.id })}
                      className={cn('flex items-center gap-2.5 rounded-control border p-2.5 text-start text-sm transition-colors', on ? 'border-foreground/60 bg-accent' : 'border-border hover:bg-accent/60')}>
                      <span className="relative flex size-7 shrink-0 overflow-hidden rounded-full border border-border" aria-hidden="true">
                        <span className="flex-1" style={{ background: a.dark.brand }} />
                        <span className="flex-1" style={{ background: a.light.brand }} />
                        {on && <Check className="absolute inset-0 m-auto size-4 text-white drop-shadow" />}
                      </span>
                      {a.label}
                    </button>
                  );
                })}
              </div>
              <label className="flex items-center justify-between gap-3 text-sm">
                <span>
                  دکمه‌های اصلی هم‌رنگ سامانه شوند
                  <span className="block text-xs text-muted-foreground">خاموش: دکمه‌ها خنثی (سفید/مشکی) و رنگ فقط در جزئیات</span>
                </span>
                <Switch checked={!!f.accentButtons} onCheckedChange={(v) => setF({ ...f, accentButtons: v })} aria-label="دکمه‌های اصلی هم‌رنگ سامانه" />
              </label>
              <Field label="حالت پیش‌فرض برای کاربران" hint="هر کاربر همچنان می‌تواند با دکمه خورشید/ماه حالت دلخواهش را انتخاب کند؛ این پیش‌فرض برای کسانی است که انتخابی نکرده‌اند.">
                <div role="radiogroup" aria-label="حالت پیش‌فرض" className="grid grid-cols-2 gap-2">
                  {([['dark', 'تیره', Moon], ['light', 'روشن', Sun]] as const).map(([v, label, Icon]) => (
                    <button key={v} type="button" role="radio" aria-checked={f.defaultTheme === v} onClick={() => setF({ ...f, defaultTheme: v })}
                      className={cn('flex items-center justify-center gap-2 rounded-control border p-2.5 text-sm', f.defaultTheme === v ? 'border-foreground/60 bg-accent' : 'border-border hover:bg-accent/60')}>
                      <Icon className="size-4" />{label}
                    </button>
                  ))}
                </div>
              </Field>
            </div>
          </SectionCard>

          <SectionCard title="صفحه ورود" actions={<Button variant="ghost" size="sm" onClick={resetTexts}>متن پیش‌فرض</Button>}>
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="برچسب بالای فرم" htmlFor="lp"><Input id="lp" maxLength={60} value={f.loginPortalLabel} onChange={set('loginPortalLabel')} /></Field>
                <Field label="عنوان کنار فرم" htmlFor="lh"><Input id="lh" maxLength={80} value={f.loginHeadline} onChange={set('loginHeadline')} placeholder="مثلاً داده‌ها در گردش‌اند." /></Field>
                <Field label="زیرعنوان کنار فرم" htmlFor="ls" className="sm:col-span-2"><Input id="ls" maxLength={160} value={f.loginSubheadline} onChange={set('loginSubheadline')} /></Field>
                <Field label="عنوان کارت نمودار" htmlFor="lpl"><Input id="lpl" maxLength={40} value={f.loginPulseLabel} onChange={set('loginPulseLabel')} /></Field>
                <Field label="شعار پایین صفحه" htmlFor="lf"><Input id="lf" maxLength={80} value={f.loginFooter} onChange={set('loginFooter')} /></Field>
              </div>
              <Field label="عنوان پایین کنار فرم" htmlFor="lt"><Input id="lt" maxLength={80} value={f.loginTitle} onChange={set('loginTitle')} /></Field>
              <Field label="متن معرفی پایین کنار فرم" htmlFor="lx"><Textarea id="lx" maxLength={300} showCount rows={3} value={f.loginText} onChange={set('loginText')} /></Field>
              <label className="flex items-center justify-between gap-3 text-sm">
                <span>فید «تازه‌های سامانه» کنار فرم ورود<span className="block text-xs text-muted-foreground">اخبار و اطلاعیه‌ها (از «اخبار و اطلاعیه‌ها» در پنل مدیریت)</span></span>
                <Switch checked={f.loginNews !== false} onCheckedChange={(v) => setF({ ...f, loginNews: v })} aria-label="فید خبری صفحه ورود" />
              </label>
              <label className="flex items-center justify-between gap-3 text-sm">
                <span>نمایش داشبوردهای تازه بخش‌های عمومی در فید<span className="block text-xs text-muted-foreground">فقط داشبوردهای بخش‌های عمومی؛ نام داشبوردهای خصوصی هرگز در صفحه ورود نمی‌آید</span></span>
                <Switch checked={f.loginNewDashboards !== false} onCheckedChange={(v) => setF({ ...f, loginNewDashboards: v })} aria-label="داشبوردهای تازه در فید" />
              </label>
              <Field label="راه ارتباط با پشتیبانی (اختیاری)" htmlFor="sp" hint="زیر فرم ورود نمایش داده می‌شود؛ مثلاً «پشتیبانی: واحد فناوری اطلاعات، داخلی ۲۴۵۰»">
                <Input id="sp" maxLength={160} value={f.supportText} onChange={set('supportText')} />
              </Field>
            </div>
          </SectionCard>

          <SectionCard title={<span className="flex items-center gap-2"><Bot className="size-4" />هوش مصنوعی (استودیو داشبورد)</span>}
            description="سرویسی که در استودیو داشبورد را از روی داده‌های انتخابی کاربر می‌سازد. تا وقتی وصل نشده، سازنده داخلی قالب پایه را می‌سازد."
            actions={<Badge variant={f.aiStatus?.provider === 'template' ? 'secondary' : f.aiStatus?.ready ? 'success' : 'warning'}>{f.aiStatus?.provider === 'template' ? 'سازنده داخلی' : f.aiStatus?.ready ? 'آماده' : 'ناقص'}</Badge>}>
            <div className="space-y-4">
              <Field label="سرویس"><Select aria-label="سرویس هوش مصنوعی" value={f.aiProvider} onChange={(e) => setF({ ...f, aiProvider: e.target.value })}
                options={[{ value: 'template', label: 'سازنده داخلی (بدون هوش مصنوعی)' }, { value: 'openai_compatible', label: 'سرویس سازگار با OpenAI (OpenAI، Azure، vLLM، Ollama، LiteLLM…)' }]} /></Field>
              {f.aiProvider === 'openai_compatible' && (
                <>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="آدرس API" htmlFor="ai-url" hint="مثلاً https://api.openai.com/v1 یا آدرس سرور داخلی"><Input id="ai-url" dir="ltr" value={f.aiBaseUrl} onChange={set('aiBaseUrl')} placeholder="https://…/v1" /></Field>
                    <Field label="مدل" htmlFor="ai-model"><Input id="ai-model" dir="ltr" value={f.aiModel} onChange={set('aiModel')} placeholder="مثلاً gpt-4o یا qwen2.5-coder" /></Field>
                  </div>
                  <Field label="کلید API" htmlFor="ai-key" hint="رمزنگاری‌شده ذخیره می‌شود و هرگز نمایش داده نمی‌شود.">
                    <div className="flex gap-2">
                      <Input id="ai-key" dir="ltr" type="password" autoComplete="off" value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder={f.aiApiKeySet ? '•••••••• (تنظیم شده؛ برای تغییر کلید تازه وارد کنید)' : 'کلید را وارد کنید'} startAddon={<KeyRound className="size-4" />} />
                      {f.aiApiKeySet && <Button variant="ghost" size="sm" className="h-10" onClick={async () => { const r = await patch('/system/settings', { aiApiKey: '' }); setF(r.settings); }}>حذف کلید</Button>}
                    </div>
                  </Field>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="حداکثر زمان پاسخ (ثانیه)" htmlFor="ai-to"><Input id="ai-to" dir="ltr" type="number" min={10} max={600} {...num('aiTimeoutSec')} /></Field>
                  </div>
                  <label className="flex items-center justify-between gap-3 text-sm">
                    <span>ارسال چند سطر نمونه از داده به هوش مصنوعی
                      <span className="block text-xs leading-6 text-muted-foreground">خاموش (پیشنهادی): فقط نام و نوع ستون‌ها فرستاده می‌شود و داده واقعی از سازمان خارج نمی‌شود.</span>
                    </span>
                    <Switch checked={!!f.aiSendSamples} onCheckedChange={(v) => setF({ ...f, aiSendSamples: v })} aria-label="ارسال داده نمونه" />
                  </label>
                </>
              )}
              <Field label="دستورالعمل سازمانی برای هوش مصنوعی (اختیاری)" htmlFor="ai-ins" hint="به همه درخواست‌ها اضافه می‌شود؛ مثلاً «اعداد ریالی را به میلیارد ریال نمایش بده».">
                <Textarea id="ai-ins" rows={3} maxLength={2000} value={f.aiInstructions} onChange={set('aiInstructions')} />
              </Field>
            </div>
          </SectionCard>

          <SectionCard title={<span className="flex items-center gap-2"><Clock className="size-4" />زمان و منطقه زمانی</span>}
            description="زمان‌بندی پایپ‌لاین‌ها، «امروز» در دوره‌های شمسی، روزهای آمار استفاده و نمایش ساعت‌ها در پنل از این منطقه زمانی پیروی می‌کنند.">
            <div className="space-y-3">
              <Field label="منطقه زمانی سامانه">
                <Select aria-label="منطقه زمانی" value={f.timezone || ''} onChange={(e) => setF({ ...f, timezone: e.target.value })}
                  options={[{ value: '', label: `ساعت سرور (${f.serverTimezone})` }, ...TIMEZONES.filter((z) => z !== f.serverTimezone).map((z) => ({ value: z, label: z }))]} />
              </Field>
              <p className="text-xs leading-6 text-muted-foreground">
                ساعت فعلی در این منطقه: <span dir="ltr" className="font-medium text-foreground">{new Intl.DateTimeFormat('fa-IR-u-ca-persian', { dateStyle: 'medium', timeStyle: 'short', timeZone: f.timezone || f.serverTimezone }).format(new Date())}</span>
                {' '}· با تغییر آن، زمان‌بندی همه پایپ‌لاین‌ها بلافاصله بازتنظیم می‌شود.
              </p>
            </div>
          </SectionCard>

          <SectionCard title="نشست و رمز عبور">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="مدت اعتبار نشست (ساعت)" htmlFor="sh"><Input id="sh" dir="ltr" type="number" min={1} max={720} {...num('sessionHours')} /></Field>
              <Field label="حداقل طول رمز عبور" htmlFor="pl"><Input id="pl" dir="ltr" type="number" min={6} max={64} {...num('passwordMinLength')} /></Field>
              <Field label="قفل حساب پس از چند تلاش ناموفق" htmlFor="lk"><Input id="lk" dir="ltr" type="number" min={3} max={20} {...num('lockoutThreshold')} /></Field>
              <Field label="مدت قفل (دقیقه)" htmlFor="lm"><Input id="lm" dir="ltr" type="number" min={1} max={1440} {...num('lockoutMinutes')} /></Field>
            </div>
          </SectionCard>
        </div>

        <div className="min-w-0">
          <div className="space-y-3 xl:sticky xl:top-6">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium">پیش‌نمایش</p>
              <div className="flex gap-1" role="radiogroup" aria-label="حالت پیش‌نمایش">
                {([['dark', Moon], ['light', Sun]] as const).map(([v, Icon]) => (
                  <Button key={v} size="icon" variant={previewMode === v ? 'secondary' : 'ghost'} role="radio" aria-checked={previewMode === v} aria-label={v === 'dark' ? 'پیش‌نمایش تیره' : 'پیش‌نمایش روشن'} onClick={() => setPreviewMode(v)}><Icon className="size-4" /></Button>
                ))}
              </div>
            </div>
            <BrandPreview f={f} mode={previewMode} />
            <p className="text-xs leading-6 text-muted-foreground">نام، رنگ و متن‌ها پس از «ذخیره» برای همه کاربران اعمال می‌شود؛ لوگو بلافاصله پس از بارگذاری.</p>
          </div>
        </div>
      </div>
    </>
  );
}
