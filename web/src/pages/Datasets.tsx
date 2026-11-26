import { useNavigate } from 'react-router-dom';
import { Plus, ShieldCheck, Workflow } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { get } from '@/lib/api';
import { fa } from '@/lib/utils';
import { relTime } from '@/lib/format';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { DataTable, type Column } from '@/components/ui/data-table';
import { PageHeader, useAsync, ErrorBox } from '@/components/app/common';

type Ds = { id: number; name: string; description: string | null; connection: { name: string; label: string } | null; params: any[]; columns: any[]; rlsFilter: string | null; cacheTtl: number; sourcePipelineId: number | null; usage: number; updatedAt: string };

export default function DatasetsPage() {
  const { can } = useAuth();
  const nav = useNavigate();
  const { data, loading, error } = useAsync((s) => get<{ datasets: Ds[] }>('/datasets', s), []);
  const rows = (data?.datasets || []).map((d) => ({ ...d, connName: d.connection?.name || '' }));
  const columns: Column<any>[] = [
    { key: 'name', header: 'نام دیتاست', sortable: true, cell: (d) => (
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2 font-medium">{d.name}
          {d.sourcePipelineId && <Badge variant="brand" className="gap-1"><Workflow className="size-3" />خروجی ETL</Badge>}
          {d.rlsFilter && <Badge variant="warning" className="gap-1"><ShieldCheck className="size-3" />امنیت سطح سطر</Badge>}
        </div>
        {d.description && <p className="max-w-md truncate text-xs text-muted-foreground">{d.description}</p>}
      </div>
    ) },
    { key: 'connName', header: 'اتصال', sortable: true, cell: (d) => <span className="text-sm">{d.connName}</span> },
    { key: 'columns', header: 'ستون / پارامتر', cell: (d) => <span className="text-xs text-muted-foreground">{fa(d.columns.length)} ستون · {fa(d.params.length)} پارامتر</span> },
    { key: 'usage', header: 'داشبورد', numeric: true, sortable: true, cell: (d) => fa(d.usage) },
    { key: 'updatedAt', header: 'آخرین تغییر', sortable: true, cell: (d) => <span className="text-xs text-muted-foreground">{relTime(d.updatedAt)}</span> },
  ];
  return (
    <>
      <PageHeader title="دیتاست‌ها" description="دیتاست، کوئری ذخیره‌شده روی یک اتصال است و داشبوردها فقط از طریق دیتاست به داده دسترسی دارند. پارامترها با فیلترهای داشبورد پر می‌شوند."
        actions={can('datasets.manage') && <Button onClick={() => nav('/datasets/new')}><Plus className="size-4" />دیتاست جدید</Button>} />
      <ErrorBox error={error} className="mb-4" />
      <DataTable rows={rows} columns={columns} rowKey={(r) => String(r.id)} loading={loading && !data} pageSize={12} onRowClick={(r) => nav(`/datasets/${r.id}`)}
        searchKeys={['name', 'connName', 'description']} searchPlaceholder="جست‌وجوی دیتاست" emptyTitle="هنوز دیتاستی ساخته نشده" emptyDescription="یک دیتاست روی یکی از اتصال‌ها بسازید یا خروجی یک پایپ‌لاین ETL را استفاده کنید." />
    </>
  );
}
