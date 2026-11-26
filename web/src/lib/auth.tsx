import * as React from 'react';
import { get, post, patch, setUnauthorizedHandler } from './api';

export type Me = {
  id: number;
  username: string;
  email: string;
  fullName: string;
  department: string | null;
  mustChangePassword: boolean;
  locale: string;
  theme: 'light' | 'dark';
  roles: { id: number; name: string }[];
  permissions: string[];
};

type Ctx = {
  me: Me | null;
  loading: boolean;
  orgName: string;
  appName: string;
  setBranding: (b: { appName: string; orgName: string }) => void;
  can: (...perms: string[]) => boolean;
  canAny: (...perms: string[]) => boolean;
  login: (login: string, password: string) => Promise<Me>;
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
  try { localStorage.setItem('prism-theme', t); } catch { /* storage unavailable */ }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [me, setMe] = React.useState<Me | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [orgName, setOrgName] = React.useState('رصد هوشمند داده');
  const [appName, setAppName] = React.useState('داده‌نما');
  React.useEffect(() => { document.title = `${appName} | ${orgName}`; }, [appName, orgName]);
  const [theme, setThemeState] = React.useState<'light' | 'dark'>(() => {
    try { return (localStorage.getItem('prism-theme') as 'light' | 'dark') || 'dark'; } catch { return 'dark'; }
  });

  React.useEffect(() => applyTheme(theme), [theme]);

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
    get('/auth/config').then((c) => { setOrgName(c.orgName); if (c.appName) setAppName(c.appName); }).catch(() => {});
    refresh();
  }, [refresh]);

  const value = React.useMemo<Ctx>(() => {
    const perms = new Set(me?.permissions || []);
    return {
      me,
      loading,
      orgName,
      appName,
      setBranding: (b) => { setAppName(b.appName); setOrgName(b.orgName); },
      can: (...p) => p.every((x) => perms.has(x)),
      canAny: (...p) => p.some((x) => perms.has(x)),
      login: async (login, password) => {
        const r = await post<{ user: Me }>('/auth/login', { login, password });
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
        if (me) patch('/auth/profile', { theme: t }).catch(() => {});
      },
    };
  }, [me, loading, orgName, appName, refresh, theme]);

  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}
