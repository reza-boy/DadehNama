import * as React from 'react';
import { marked } from 'marked';
import { Download, Copy, FileCode2, Package, BookOpen, Bot, ClipboardCheck } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { PageHeader, useAsync, ErrorBox, LoadingBlock } from '@/components/app/common';

const DOCS = [
  { key: 'guide', label: 'استاندارد ساخت داشبورد', icon: BookOpen },
  { key: 'sdk', label: 'مرجع Prism SDK', icon: FileCode2 },
  { key: 'manifest', label: 'مشخصات Manifest', icon: Package },
  { key: 'ai-prompt', label: 'پرامپت آماده برای AI', icon: Bot },
  { key: 'checklist', label: 'چک‌لیست قبل از آپلود', icon: ClipboardCheck },
];

function download(href: string) {
  const a = document.createElement('a');
  a.href = href;
  a.click();
}

export default function KitPage() {
  const { toast } = useToast();
  const [doc, setDoc] = React.useState('guide');
  const { data, loading, error } = useAsync(async (s) => {
    const r = await fetch(`/api/kit/docs/${doc}`, { signal: s, credentials: 'same-origin' });
    if (!r.ok) throw new Error('سند در دسترس نیست');
    return r.text();
  }, [doc]);
  const html = React.useMemo(() => (data ? (marked.parse(data, { async: false }) as string) : ''), [data]);
  const promptText = doc === 'ai-prompt' && data ? data.split('```text')[1]?.split('```')[0]?.trim() : null;

  return (
    <>
      <PageHeader title="راهنمای ساخت داشبورد" description="استاندارد، SDK و ابزارهایی که تیم‌ها برای ساخت داشبورد با هوش مصنوعی و آپلود آن در سامانه لازم دارند."
        actions={<>
          <Button onClick={() => download('/api/kit/ai-pack.zip')}><Bot className="size-4" />بسته هوش مصنوعی سازندگان</Button>
          <Button variant="secondary" onClick={() => download('/api/kit/sample.zip')}><Download className="size-4" />داشبورد نمونه (ZIP)</Button>
          <Button variant="outline" onClick={() => download('/api/kit/prism-sdk.js')}><Download className="size-4" />prism-sdk.js</Button>
        </>} />
      <div className="grid gap-6 lg:grid-cols-[240px_minmax(0,1fr)]">
        <nav aria-label="اسناد" className="space-y-1 lg:sticky lg:top-24 lg:self-start">
          {DOCS.map((d) => (
            <button key={d.key} type="button" onClick={() => setDoc(d.key)} aria-current={doc === d.key}
              className={cn('flex min-h-11 w-full items-center gap-3 rounded-control px-3 text-start text-sm', doc === d.key ? 'bg-accent font-medium' : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground')}>
              <d.icon className="size-4" strokeWidth={1.5} />{d.label}
            </button>
          ))}
        </nav>
        <article className="min-w-0 rounded-surface border-line border-border bg-card p-6 shadow-surface lg:p-10">
          <ErrorBox error={error} />
          {promptText && (
            <Button className="mb-6" onClick={() => { navigator.clipboard?.writeText(promptText); toast({ title: 'پرامپت کپی شد', description: 'آن را در ابتدای گفت‌وگو با دستیار هوش مصنوعی بگذارید.', variant: 'success' }); }}>
              <Copy className="size-4" />کپی پرامپت
            </Button>
          )}
          {loading && !data ? <LoadingBlock rows={6} /> : <div className="prose-doc" dangerouslySetInnerHTML={{ __html: html }} />}
        </article>
      </div>
    </>
  );
}
