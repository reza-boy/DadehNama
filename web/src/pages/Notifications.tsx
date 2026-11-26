import * as React from 'react';
import { Link } from 'react-router-dom';
import { Bell, CheckCheck, Megaphone, AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import { get, post } from '@/lib/api';
import { cn, fa } from '@/lib/utils';
import { relTime, faDateTime } from '@/lib/format';
import { Button } from '@/components/ui/button';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { PageHeader, useAsync, ErrorBox, LoadingBlock } from '@/components/app/common';

const ICON: Record<string, React.ComponentType<{ className?: string }>> = { error: AlertTriangle, warning: AlertTriangle, success: CheckCircle2, info: Info };
const TONE: Record<string, string> = { error: 'text-destructive', warning: 'text-warning', success: 'text-success', info: 'text-muted-foreground' };

/** Notification center: everything addressed to the user plus organisation-wide announcements. */
export default function NotificationsPage() {
  const [tab, setTab] = React.useState('all');
  const { data, loading, error, reload } = useAsync((s) => get('/system/notifications?limit=200', s), []);
  const list = (data?.notifications || []).filter((n: any) => tab === 'all' || !n.read);
  const markAll = async () => { await post('/system/notifications/read', {}); reload(); window.dispatchEvent(new Event('prism:notifications')); };
  const open = async (n: any) => { if (!n.read) { await post('/system/notifications/read', { ids: [n.id] }); window.dispatchEvent(new Event('prism:notifications')); } };
  return (
    <>
      <PageHeader title="اعلان‌ها" description="پیام‌های مربوط به شما و اطلاعیه‌های سامانه"
        actions={<Button variant="outline" onClick={markAll} disabled={!data?.unread}><CheckCheck className="size-4" />علامت همه به‌عنوان خوانده‌شده</Button>} />
      <ErrorBox error={error} />
      <Tabs value={tab} onValueChange={setTab}><TabsList className="mb-4">
        <TabsTrigger value="all">همه</TabsTrigger><TabsTrigger value="unread">خوانده‌نشده{data?.unread ? ` (${fa(data.unread)})` : ''}</TabsTrigger>
      </TabsList></Tabs>
      {loading && !data ? <LoadingBlock rows={6} /> : !list.length ? (
        <div className="flex flex-col items-center gap-2 rounded-surface border border-dashed border-border p-12 text-sm text-muted-foreground"><Bell className="size-8" />اعلانی نیست</div>
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-surface border border-border bg-card">
          {list.map((n: any) => {
            const Icon = n.user_id == null ? Megaphone : ICON[n.level] || Info;
            const body = (
              <div className="flex gap-3 p-4">
                <Icon className={cn('mt-1 size-4 shrink-0', n.user_id == null ? 'text-brand' : TONE[n.level])} />
                <div className="min-w-0 flex-1">
                  <p className={cn('text-sm', !n.read && 'font-semibold')}>{n.title}{n.user_id == null && <span className="ms-2 text-xs font-normal text-brand">اطلاعیه</span>}</p>
                  {n.body && <p className="mt-0.5 whitespace-pre-wrap text-sm leading-7 text-muted-foreground">{n.body}</p>}
                  <p className="mt-1 text-xs text-muted-foreground" title={faDateTime(n.created_at)}>{relTime(n.created_at)}</p>
                </div>
                {!n.read && <span className="mt-2 size-2 shrink-0 rounded-full bg-brand" aria-label="خوانده‌نشده" />}
              </div>
            );
            return <li key={n.id} className={cn(!n.read && 'bg-brand/5')}>{n.link && n.link !== '/notifications' ? <Link to={n.link} onClick={() => open(n)} className="block hover:bg-accent/50">{body}</Link> : <button type="button" onClick={() => { open(n); reload(); }} className="block w-full text-start hover:bg-accent/50">{body}</button>}</li>;
          })}
        </ul>
      )}
    </>
  );
}
