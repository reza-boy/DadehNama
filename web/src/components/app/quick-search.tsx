import * as React from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, LayoutGrid, Folder } from 'lucide-react';
import { get } from '@/lib/api';
import { cn } from '@/lib/utils';

type Hit = { kind: 'dashboard' | 'section'; id: number; title: string; sub?: string; to: string };

/** Header search across the dashboards and sections this user can open. */
export function QuickSearch() {
  const nav = useNavigate();
  const [q, setQ] = React.useState('');
  const [open, setOpen] = React.useState(false);
  const [active, setActive] = React.useState(0);
  const [items, setItems] = React.useState<Hit[] | null>(null);
  const ref = React.useRef<HTMLDivElement>(null);
  const load = () => {
    if (items) return;
    Promise.all([get('/dashboards').catch(() => ({ dashboards: [] })), get('/groups/options').catch(() => ({ groups: [] }))]).then(([d, g]: any[]) => setItems([
      ...d.dashboards.map((x: any) => ({ kind: 'dashboard', id: x.id, title: x.title, sub: x.group?.path.join(' › ') || x.description || '', to: x.status === 'published' ? `/d/${x.id}` : `/dashboards/${x.id}` })),
      ...g.groups.map((x: any) => ({ kind: 'section', id: x.id, title: x.name, sub: x.path.slice(0, -1).join(' › '), to: `/dashboards?group=${x.id}` })),
    ]));
  };
  React.useEffect(() => {
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);
  const norm = (s: string) => s.replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').toLowerCase();
  const hits = q.trim() && items ? items.filter((h) => norm(`${h.title} ${h.sub}`).includes(norm(q.trim()))).slice(0, 8) : [];
  const go = (h: Hit) => { setOpen(false); setQ(''); nav(h.to); };
  return (
    <div ref={ref} className="relative w-full max-w-md">
      <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      <input type="search" value={q} placeholder="جست‌وجو در داشبوردها و بخش‌ها…" aria-label="جست‌وجو در داشبوردها و بخش‌ها"
        onFocus={() => { load(); setOpen(true); }} onChange={(e) => { setQ(e.target.value); setActive(0); setOpen(true); }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, hits.length - 1)); }
          if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
          if (e.key === 'Enter' && hits[active]) go(hits[active]);
          if (e.key === 'Escape') setOpen(false);
        }}
        className="h-10 w-full rounded-control border border-transparent bg-muted ps-9 pe-3 text-sm outline-none placeholder:text-muted-foreground focus:border-ring focus:bg-card" />
      {open && q.trim() && (
        <div className="absolute inset-x-0 top-12 z-50 rounded-overlay border border-border bg-popover p-1.5 shadow-overlay">
          {!items ? <p className="p-3 text-sm text-muted-foreground">در حال بارگذاری…</p> : !hits.length ? <p className="p-3 text-sm text-muted-foreground">چیزی پیدا نشد</p> : (
            <ul role="listbox">
              {hits.map((h, i) => (
                <li key={`${h.kind}${h.id}`} role="option" aria-selected={i === active}>
                  <button type="button" onMouseEnter={() => setActive(i)} onClick={() => go(h)} className={cn('flex w-full items-center gap-3 rounded-control px-3 py-2 text-start', i === active && 'bg-accent')}>
                    {h.kind === 'dashboard' ? <LayoutGrid className="size-4 shrink-0 text-brand" /> : <Folder className="size-4 shrink-0 text-muted-foreground" />}
                    <span className="min-w-0"><span className="block truncate text-sm">{h.title}</span>{h.sub && <span className="block truncate text-xs text-muted-foreground">{h.sub}</span>}</span>
                    <span className="ms-auto shrink-0 text-[11px] text-muted-foreground">{h.kind === 'dashboard' ? 'داشبورد' : 'بخش'}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
