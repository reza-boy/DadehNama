import * as React from 'react';
import { Search, Download } from 'lucide-react';
import { get } from '@/lib/api';
import { fa } from '@/lib/utils';
import { faDateTime } from '@/lib/format';
import { AUDIT_LABELS } from '@/lib/labels';
import { Button } from '@/components/ui/button';
import { Input, Field } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Pagination } from '@/components/ui/pagination';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { PageHeader, useAsync, ErrorBox, LoadingBlock, SectionCard } from '@/components/app/common';

const SIZE = 50;
const variantOf = (a: string) => (a.includes('failed') || a.includes('locked') || a.includes('deleted') || a.includes('disabled') ? 'destructive' : a.startsWith('auth.') ? 'secondary' : a.includes('created') || a.includes('published') ? 'success' : 'default');

function summary(e: any) {
  const d = e.details || {};
  if (d.title) return d.title;
  if (d.name) return d.name;
  if (d.username && e.action !== 'auth.login') return d.username;
  if (d.reason) return { unknown_user: 'کاربر ناشناخته', bad_password: 'رمز اشتباه', disabled: 'حساب غیرفعال', locked: 'حساب قفل' }[d.reason as string] || d.reason;
  if (d.query) return d.query;
  return '';
}

export default function AuditPage() {
  const [q, setQ] = React.useState('');
  const [query, setQuery] = React.useState('');
  const [action, setAction] = React.useState('');
  const [from, setFrom] = React.useState('');
  const [to, setTo] = React.useState('');
  const [page, setPage] = React.useState(1);
  React.useEffect(() => { const t = setTimeout(() => { setQuery(q); setPage(1); }, 400); return () => clearTimeout(t); }, [q]);
  const qs = new URLSearchParams({ q: query, action, from, to, page: String(page), size: String(SIZE) }).toString();
  const { data, loading, error } = useAsync((s) => get(`/system/audit?${qs}`, s), [qs]);
  const [open, setOpen] = React.useState<number | null>(null);

  const exportCsv = () => {
    const rows = [['زمان', 'کاربر', 'رویداد', 'هدف', 'جزئیات', 'IP'], ...(data?.entries || []).map((e: any) => [e.created_at, e.username || '', AUDIT_LABELS[e.action] || e.action, `${e.target_type || ''}:${e.target_id || ''}`, JSON.stringify(e.details || ''), e.ip || ''])];
    const csv = '﻿' + rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `audit-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
  };

  return (
    <>
      <PageHeader title="گزارش رویدادها" description="ثبت کامل ورودها، تغییر دسترسی‌ها، آپلود و انتشار داشبوردها، تغییر اتصال‌ها و اجرای پایپ‌لاین‌ها."
        actions={<Button variant="outline" onClick={exportCsv} disabled={!data?.entries.length}><Download className="size-4" />خروجی CSV این صفحه</Button>} />
      <SectionCard title="فیلتر" className="mb-6">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Field label="جست‌وجو"><Input value={q} onChange={(e) => setQ(e.target.value)} startAddon={<Search className="size-4" />} placeholder="کاربر، رویداد یا جزئیات" aria-label="جست‌وجو" /></Field>
          <Field label="نوع رویداد"><Select aria-label="نوع رویداد" value={action} onChange={(e) => { setAction(e.target.value); setPage(1); }} options={[{ value: '', label: 'همه رویدادها' }, ...(data?.actions || []).map((a: string) => ({ value: a, label: AUDIT_LABELS[a] || a }))]} /></Field>
          <Field label="از تاریخ (میلادی)"><Input type="date" dir="ltr" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} aria-label="از تاریخ" /></Field>
          <Field label="تا تاریخ (میلادی)"><Input type="date" dir="ltr" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} aria-label="تا تاریخ" /></Field>
        </div>
      </SectionCard>
      <ErrorBox error={error} />
      {loading && !data ? <LoadingBlock rows={8} /> : data && (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">{fa(data.total)} رویداد</p>
          <div className="overflow-x-auto rounded-surface border border-border bg-card">
            <Table>
              <TableHeader><TableRow><TableHead>زمان</TableHead><TableHead>کاربر</TableHead><TableHead>رویداد</TableHead><TableHead>جزئیات</TableHead><TableHead>IP</TableHead></TableRow></TableHeader>
              <TableBody>
                {data.entries.map((e: any) => (
                  <React.Fragment key={e.id}>
                    <TableRow className="cursor-pointer" onClick={() => setOpen(open === e.id ? null : e.id)}>
                      <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{faDateTime(e.created_at)}</TableCell>
                      <TableCell dir="ltr" className="text-start text-sm">{e.username || '—'}</TableCell>
                      <TableCell><Badge variant={variantOf(e.action) as any}>{AUDIT_LABELS[e.action] || e.action}</Badge></TableCell>
                      <TableCell className="max-w-md truncate text-sm" dir="auto">{summary(e)}</TableCell>
                      <TableCell dir="ltr" className="text-start text-xs text-muted-foreground">{e.ip}</TableCell>
                    </TableRow>
                    {open === e.id && (
                      <TableRow><TableCell colSpan={5} className="bg-muted/50"><pre dir="ltr" className="whitespace-pre-wrap text-start font-mono text-xs">{JSON.stringify({ target: `${e.target_type || ''}#${e.target_id || ''}`, ...e.details }, null, 2)}</pre></TableCell></TableRow>
                    )}
                  </React.Fragment>
                ))}
                {!data.entries.length && <TableRow><TableCell colSpan={5} className="py-10 text-center text-muted-foreground">رویدادی با این فیلتر ثبت نشده است</TableCell></TableRow>}
              </TableBody>
            </Table>
          </div>
          {data.total > SIZE && <Pagination page={page} total={Math.ceil(data.total / SIZE)} onChange={setPage} />}
        </div>
      )}
    </>
  );
}
