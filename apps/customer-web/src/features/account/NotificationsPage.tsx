import { Link, useSearchParams } from 'react-router';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, CheckCheck } from 'lucide-react';
import { Badge, Button, EmptyState, ErrorState, Pagination, Skeleton, cn, formatRelative, useToast } from '@fixit/ui';
import { api } from '@/lib/api';
import { useDocumentTitle } from '@/lib/useDocumentTitle';
import { errorMessage } from '@/lib/utils';

const tone = { BOOKING: 'info', PAYMENT: 'success', ORDER: 'purple', PROMO: 'accent', SYSTEM: 'neutral' } as const;
export default function NotificationsPage() {
  useDocumentTitle('Notifications');
  const [sp, setSp] = useSearchParams(); const page = Number(sp.get('page') ?? 1);
  const qc = useQueryClient(); const toast = useToast();
  const q = useQuery({ queryKey: ['customer', 'notifications', { page }], queryFn: () => api.customer.notifications({ page, pageSize: 20, sort: 'createdAt:desc' }), placeholderData: keepPreviousData });
  const mark = useMutation({ mutationFn: (ids?: string[]) => api.customer.markNotificationsRead(ids), onSuccess: (_, ids) => { void qc.invalidateQueries({ queryKey: ['customer', 'notifications'] }); if (!ids) toast.success('All notifications marked read'); }, onError: (e) => toast.error('Could not update', errorMessage(e)) });
  const unread = q.data?.items.filter((n) => !n.read).length ?? 0;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3"><h2 className="font-display text-xl font-bold">Notifications{unread > 0 && <Badge tone="danger" className="ml-2">{unread} unread</Badge>}</h2>{unread > 0 && <Button variant="outline" size="sm" leftIcon={<CheckCheck className="h-4 w-4" aria-hidden />} loading={mark.isPending && !mark.variables} onClick={() => mark.mutate(undefined)}>Mark all read</Button>}</div>
      {q.isPending ? <div className="flex flex-col gap-2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-20" />)}</div>
        : q.isError ? <ErrorState onRetry={() => void q.refetch()} />
        : q.data.items.length === 0 ? <EmptyState icon={<Bell className="h-7 w-7" aria-hidden />} title="You are all caught up" description="Booking updates, payment receipts and offers will appear here." />
        : (<>
          <ul className="flex flex-col divide-y divide-border rounded-[var(--radius-lg)] border border-border bg-surface">{q.data.items.map((n) => (
            <li key={n.id} className={cn('flex gap-3 p-4', !n.read && 'bg-secondary-soft/40')}>
              <span aria-hidden className={cn('mt-2 h-2 w-2 shrink-0 rounded-full', n.read ? 'bg-transparent' : 'bg-secondary')} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2"><p className={cn('text-sm', !n.read && 'font-semibold')}>{n.title}</p><Badge size="sm" tone={tone[n.type]}>{n.type.toLowerCase()}</Badge><span className="ml-auto text-xs text-muted">{formatRelative(n.createdAt)}</span></div>
                <p className="mt-0.5 text-sm text-muted">{n.body}</p>
                <div className="mt-1 flex gap-3">{n.link && <Link to={n.link} className="inline-flex min-h-[44px] items-center text-sm font-medium text-link hover:underline" onClick={() => { if (!n.read) mark.mutate([n.id]); }}>View</Link>}{!n.read && <button type="button" className="min-h-[44px] text-sm text-muted hover:text-text" onClick={() => mark.mutate([n.id])}>Mark read</button>}</div>
              </div>
            </li>))}</ul>
          <Pagination page={q.data.page} pageSize={q.data.pageSize} total={q.data.total} onPageChange={(p) => { const n = new URLSearchParams(sp); n.set('page', String(p)); setSp(n); }} />
        </>)}
    </div>
  );
}
