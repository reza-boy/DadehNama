import * as React from 'react';
import { get, post, patch, setUnauthorizedHandler } from './api';
import { applyBranding, DEFAULT_BRANDING, type Branding } from './branding';
import { setDisplayTimezone } from './format';

export type Me = {
  id: number;
  username: string;
  email: string;
  fullName: string;
  salutation?: '' | 'mr' | 'ms';
  lastName?: string;
  department: string | null;
  mustChangePassword: boolean;
  locale: string;
  theme: 'light' | 'dark' | null;
  roles: { id: number; name: string }[];
  permissions: string[];
  group: { id: number; name: string; path: string[] } | null;
  steward?: boolean;
};

type Ctx = {
  me: Me | null;
  loading: boolean;
  orgName: string;
  appName: string;
  branding: Branding;
  setBranding: (b: Partial<Branding>) => void;
  can: (...perms: string[]) => boolean;
  canAny: (...perms: string[]) => boolean;
  login: (login: string, password: string, remember?: boolean) => Promise<Me>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
  setMe: (m: Me) => void;
  theme: 'light' | 'dark';
  setTheme: (t: 'light' | 'dark') => void;
};

const AuthCtx = React.createContext<Ctx>(null as any);
export const useAuth = () => React.useContext(AuthCtx);

function applyTheme(t: 'light' | 'dark') {
  document.documentElement.setAttribute('data-theme', t === 'light' ? 'paper' : 'graphite');
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [me, setMe] = React.useState<Me | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [branding, setBrandingState] = React.useState<Branding>(DEFAULT_BRANDING);
  const { appName, orgName } = branding;
  // A theme the user picked on this device wins; otherwise the admin's default applies.
  const storedTheme = React.useRef<'light' | 'dark' | null>((() => { try { return localStorage.getItem('prism-theme') as 'light' | 'dark' | null; } catch { return null; } })());
  const [theme, setThemeState] = React.useState<'light' | 'dark'>(storedTheme.current || 'dark');

  React.useEffect(() => applyTheme(theme), [theme]);
  React.useEffect(() => applyBranding(branding, theme), [branding, theme]);

  const refresh = React.useCallback(async () => {
    try {
      const r = await get<{ user: Me }>('/auth/me');
      setMe(r.user);
      if (r.user.theme) setThemeState(r.user.theme);
    } catch {
      setMe(null);
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    setUnauthorizedHandler(() => setMe(null));
    get<Branding & { timezone?: string }>('/auth/config').then((c) => {
      setBrandingState({ ...DEFAULT_BRANDING, ...c });
      setDisplayTimezone(c.timezone);
      if (!storedTheme.current && c.defaultTheme) setThemeState(c.defaultTheme);
    }).catch(() => {});
    refresh();
  }, [refresh]);

  const value = React.useMemo<Ctx>(() => {
    const perms = new Set(me?.permissions || []);
    return {
      me,
      loading,
      orgName,
      appName,
      branding,
      setBranding: (b) => setBrandingState((cur) => ({ ...cur, ...b })),
      can: (...p) => p.every((x) => perms.has(x)),
      canAny: (...p) => p.some((x) => perms.has(x)),
      login: async (login, password, remember = true) => {
        const r = await post<{ user: Me }>('/auth/login', { login, password, remember });
        setMe(r.user);
        if (r.user.theme) setThemeState(r.user.theme);
        return r.user;
      },
      logout: async () => {
        await post('/auth/logout').catch(() => {});
        setMe(null);
      },
      refresh,
      setMe,
      theme,
      setTheme: (t) => {
        setThemeState(t);
        storedTheme.current = t;
        try { localStorage.setItem('prism-theme', t); } catch { /* storage unavailable */ }
        if (me) patch('/auth/profile', { theme: t }).catch(() => {});
      },
    };
  }, [me, loading, branding, orgName, appName, refresh, theme]);

  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}

export const SALUTATIONS = [
  { value: '', label: 'بدون عنوان' },
  { value: 'mr', label: 'آقا' },
  { value: 'ms', label: 'خانم' },
];

/** Formal address used in greetings: «خانم احمدی» / «آقای رضایی»; falls back to the full name when no title is set. */
export function formalName(u: { fullName?: string; salutation?: string; lastName?: string } | null | undefined): string {
  if (!u) return '';
  const full = (u.fullName || '').trim();
  const family = (u.lastName || '').trim() || full.split(/\s+/).slice(1).join(' ') || full;
  if (u.salutation === 'ms') return `خانم ${family}`;
  if (u.salutation === 'mr') return `آقای ${family}`;
  return full;
}
