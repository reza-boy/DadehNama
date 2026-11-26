/**
 * Organisation branding: name, tagline, logo and accent palette.
 * The admin picks one palette in Settings; each palette has a tuned colour for the
 * dark (Graphite) and light (Paper) modes so contrast stays readable in both.
 */

export type Branding = {
  appName: string;
  orgName: string;
  loginTitle: string;
  loginText: string;
  supportText: string;
  loginPortalLabel: string;
  loginHeadline: string;
  loginSubheadline: string;
  loginPulseLabel: string;
  loginFooter: string;
  accent: AccentId;
  accentButtons: boolean;
  defaultTheme: 'light' | 'dark';
  logoUrl: string | null;
  loginNews?: boolean;
};

export type AccentId = 'dadehnama' | 'amber' | 'turquoise' | 'lapis' | 'emerald' | 'pomegranate' | 'violet' | 'saffron' | 'rose';

type Tone = { brand: string; fg: string };
export type Accent = { id: AccentId; label: string; dark: Tone; light: Tone };

export const ACCENTS: Accent[] = [
  { id: 'dadehnama', label: 'فیروزه و شن (پیش‌فرض)', dark: { brand: '#6BD2C4', fg: '#0F2E2A' }, light: { brand: '#0F8B83', fg: '#FFFFFF' } },
  { id: 'amber', label: 'کهربا', dark: { brand: '#F5A524', fg: '#2B1A04' }, light: { brand: '#C2410C', fg: '#FFFFFF' } },
  { id: 'turquoise', label: 'فیروزه', dark: { brand: '#2DD4BF', fg: '#042F2C' }, light: { brand: '#0F766E', fg: '#FFFFFF' } },
  { id: 'lapis', label: 'لاجورد', dark: { brand: '#60A5FA', fg: '#0B1B3A' }, light: { brand: '#1D4ED8', fg: '#FFFFFF' } },
  { id: 'emerald', label: 'زمرد', dark: { brand: '#34D399', fg: '#052E1C' }, light: { brand: '#047857', fg: '#FFFFFF' } },
  { id: 'pomegranate', label: 'انار', dark: { brand: '#FB7185', fg: '#3B0712' }, light: { brand: '#BE123C', fg: '#FFFFFF' } },
  { id: 'violet', label: 'یاس بنفش', dark: { brand: '#A78BFA', fg: '#1E1038' }, light: { brand: '#6D28D9', fg: '#FFFFFF' } },
  { id: 'saffron', label: 'زعفران', dark: { brand: '#FACC15', fg: '#2A2100' }, light: { brand: '#A16207', fg: '#FFFFFF' } },
  { id: 'rose', label: 'گل‌بهی', dark: { brand: '#F9A8D4', fg: '#3B0823' }, light: { brand: '#BE185D', fg: '#FFFFFF' } },
];

export const DEFAULT_BRANDING: Branding = {
  appName: 'داده‌نما',
  orgName: 'رصد هوشمند داده',
  loginTitle: 'از داده تا داشبورد، با هوش مصنوعی',
  loginText: 'داده‌های واحد خود را با کمک هوش مصنوعی به داشبوردهای تحلیلی تبدیل کنید و آن‌ها را با دسترسی کنترل‌شده در اختیار همکاران خود قرار دهید.',
  supportText: '',
  loginPortalLabel: 'درگاه ورود سازمانی',
  loginHeadline: 'داده‌ها در گردش‌اند.',
  loginSubheadline: 'از منابع پراکنده، تا یک تصویر روشن و یکپارچه',
  loginPulseLabel: 'نبض داده',
  loginFooter: 'تصمیم روشن، بر پایه داده',
  accent: 'dadehnama',
  accentButtons: true,
  defaultTheme: 'light',
  logoUrl: null,
};

export const accentOf = (id: string | undefined) => ACCENTS.find((a) => a.id === id) || ACCENTS[0];
export const accentTone = (id: string | undefined, theme: 'light' | 'dark') => accentOf(id)[theme];

const VARS = ['--brand', '--brand-foreground', '--chart-1', '--primary', '--primary-foreground', '--ring'];

/** Apply the palette as CSS variables on <html>; called whenever branding or light/dark changes. */
export function applyBranding(b: Branding, theme: 'light' | 'dark') {
  const root = document.documentElement.style;
  for (const v of VARS) root.removeProperty(v);
  const t = accentTone(b.accent, theme);
  root.setProperty('--brand', t.brand);
  root.setProperty('--brand-foreground', t.fg);
  root.setProperty('--chart-1', t.brand);
  if (b.accentButtons) {
    root.setProperty('--primary', t.brand);
    root.setProperty('--primary-foreground', t.fg);
    root.setProperty('--ring', t.brand);
  }
  document.title = `${b.appName} | ${b.orgName}`;
  setFavicon(b.logoUrl);
}

function setFavicon(url: string | null) {
  let link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
  if (!link) { link = document.createElement('link'); link.rel = 'icon'; document.head.appendChild(link); }
  link.type = url ? '' : 'image/png';
  link.href = url || '/favicon.png';
}
