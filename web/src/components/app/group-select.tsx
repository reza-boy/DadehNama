import * as React from 'react';
import { get } from '@/lib/api';
import { Select } from '@/components/ui/select';

export type GroupOption = { id: number; name: string; depth: number; path: string[]; isPublic: boolean };

let cache: Promise<GroupOption[]> | null = null;
export const loadGroupOptions = (fresh = false) => {
  if (fresh) cache = null;
  return (cache ??= get<{ groups: GroupOption[] }>('/groups/options').then((r) => r.groups).catch((e) => { cache = null; throw e; }));
};

export function useGroupOptions() {
  const [list, setList] = React.useState<GroupOption[]>([]);
  React.useEffect(() => { loadGroupOptions().then(setList).catch(() => setList([])); }, []);
  return list;
}

/** Tree-indented picker of organisational groups. */
export function GroupSelect({ value, onChange, allowEmpty, emptyLabel = 'بدون گروه', ariaLabel = 'گروه', disabled, exclude }: {
  value: number | null | undefined; onChange: (id: number | null) => void; allowEmpty?: boolean; emptyLabel?: string; ariaLabel?: string; disabled?: boolean; exclude?: (g: GroupOption) => boolean;
}) {
  const list = useGroupOptions();
  const options = [
    ...(allowEmpty || !value ? [{ value: '', label: allowEmpty ? emptyLabel : 'انتخاب گروه…', disabled: !allowEmpty }] : []),
    ...list.filter((g) => !exclude?.(g)).map((g) => ({ value: String(g.id), label: `${'   '.repeat(g.depth - 1)}${g.depth > 1 ? '└ ' : ''}${g.name}${g.isPublic ? ' (عمومی)' : ''}` })),
  ];
  return <Select aria-label={ariaLabel} disabled={disabled} value={value ? String(value) : ''} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)} options={options} />;
}
