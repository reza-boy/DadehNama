import * as React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ChevronLeft, Folder, FolderOpen, Globe2 } from 'lucide-react';
import { get } from '@/lib/api';
import { cn, fa } from '@/lib/utils';

type Node = { id: number; name: string; isPublic: boolean; count: number; mine: boolean; children: Node[] };

/**
 * Sidebar sections: the organisational groups this user may see (up to three levels),
 * each linking to its dashboards. The user's own branch and public sections start open.
 */
export function GroupMenu({ onNavigate }: { onNavigate?: () => void }) {
  const [tree, setTree] = React.useState<Node[]>([]);
  const [open, setOpen] = React.useState<Set<number>>(new Set());
  const loc = useLocation();
  const nav = useNavigate();
  const current = loc.pathname === '/dashboards' ? Number(new URLSearchParams(loc.search).get('group')) || null : null;

  React.useEffect(() => {
    get<{ groups: Node[] }>('/groups/menu').then((r) => {
      setTree(r.groups);
      setOpen((prev) => {
        if (prev.size) return prev;
        const s = new Set<number>();
        const walk = (n: Node) => { if (n.mine) s.add(n.id); n.children.forEach(walk); };
        r.groups.forEach(walk);
        return s;
      });
    }).catch(() => setTree([]));
  }, [loc.pathname]);

  if (!tree.length) return null;
  const toggle = (id: number) => setOpen((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const row = (n: Node, depth: number): React.ReactNode => {
    const expanded = open.has(n.id);
    const active = current === n.id;
    const Icon = n.isPublic ? Globe2 : expanded && n.children.length ? FolderOpen : Folder;
    return (
      <li key={n.id}>
        <div className={cn('group flex items-center rounded-md text-sm transition-colors', active ? 'bg-accent font-medium text-foreground' : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground')}
          style={{ paddingInlineStart: `${(depth - 1) * 14}px` }}>
          {n.children.length ? (
            <button type="button" onClick={() => toggle(n.id)} aria-expanded={expanded} aria-label={expanded ? `بستن ${n.name}` : `باز کردن ${n.name}`}
              className="grid size-7 shrink-0 place-items-center rounded hover:text-foreground">
              <ChevronLeft className={cn('size-3.5 transition-transform duration-(--motion)', expanded && '-rotate-90')} />
            </button>
          ) : <span className="size-7 shrink-0" />}
          <a href={`/dashboards?group=${n.id}`} aria-current={active ? 'page' : undefined}
            onClick={(e) => { e.preventDefault(); nav(`/dashboards?group=${n.id}`); onNavigate?.(); }}
            className="flex min-w-0 flex-1 items-center gap-2 py-1.5 pe-2.5">
            <Icon className={cn('size-4 shrink-0', n.mine && 'text-brand')} />
            <span className="truncate">{n.name}</span>
            {n.count > 0 && <span className="ms-auto shrink-0 text-[11px] tabular-nums text-muted-foreground">{fa(n.count)}</span>}
          </a>
        </div>
        {expanded && n.children.length > 0 && <ul className="space-y-0.5">{n.children.map((c) => row(c, depth + 1))}</ul>}
      </li>
    );
  };

  return (
    <nav aria-label="بخش‌های سازمان" className="pt-3">
      <p className="px-2.5 pb-1 text-[11px] font-medium text-muted-foreground">بخش‌ها</p>
      <ul className="space-y-0.5">{tree.map((n) => row(n, 1))}</ul>
    </nav>
  );
}
