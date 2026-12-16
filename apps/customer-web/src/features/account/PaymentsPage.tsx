import { useSearchParams, Link } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { CreditCard } from 'lucide-react';
import type { Transaction } from '@fixit/api-client';
import { Badge, DataTable, EmptyState, ErrorState, Pagination, StatusBadge, formatDateTime, formatMoney } from '@fixit/ui';
import { api } from '@/lib/api';
import { useDocumentTitle } from '@/lib/useDocumentTitle';

export default function PaymentsPage() {
  useDocumentTitle('Payments');
  const [sp, setSp] = useSearchParams(); const page = Number(sp.get('page') ?? 1);
  const q = useQuery({ queryKey: ['customer', 'transactions', { page }], queryFn: () => api.customer.transactions({ page, pageSize: 15, sort: 'createdAt:desc' }), placeholderData: keepPreviousData });
  if (q.isError) return <ErrorState onRetry={() => void q.refetch()} />;
  if (q.isSuccess && q.data.items.length === 0) return <EmptyState icon={<CreditCard className="h-7 w-7" aria-hidden />} title="No payments yet" description="Payments and refunds for your bookings and orders will be listed here." />;
  return (
    <div className="flex flex-col gap-4">
      <h2 className="font-display text-xl font-bold">Payments and refunds</h2>
      <DataTable<Transaction> caption="Transactions" rows={q.data?.items} loading={q.isPending} rowKey={(r) => r.id}
        columns={[
          { key: 'createdAt', header: 'Date', cell: (r) => formatDateTime(r.createdAt) },
          { key: 'reference', header: 'Reference', cell: (r) => <span className="font-mono text-xs">{r.reference}</span> },
          { key: 'for', header: 'For', cell: (r) => r.bookingId ? <Link to={`/bookings/${r.bookingId}`} className="text-link hover:underline">Booking</Link> : r.orderId ? <Link to={`/orders/${r.orderId}`} className="text-link hover:underline">Order</Link> : '—', hideBelow: 'lg' },
          { key: 'type', header: 'Type', cell: (r) => <Badge tone={r.type === 'REFUND' ? 'info' : 'neutral'}>{r.type === 'REFUND' ? 'Refund' : 'Payment'}</Badge> },
          { key: 'method', header: 'Method', cell: (r) => r.method.replace(/_/g, ' ').toLowerCase(), hideBelow: 'md' },
          { key: 'status', header: 'Status', cell: (r) => <StatusBadge status={r.status === 'SUCCESS' ? 'PAID' : r.status} /> },
          { key: 'amount', header: 'Amount', align: 'right', cell: (r) => <span className={r.type === 'REFUND' ? 'text-success-text' : ''}>{r.type === 'REFUND' ? '+' : ''}{formatMoney(r.amount)}</span> },
        ]}
        mobileCard={(r) => <div className="flex items-center justify-between gap-3 text-sm"><div><p className="font-medium">{r.type === 'REFUND' ? 'Refund' : 'Payment'} · {r.method.replace(/_/g, ' ').toLowerCase()}</p><p className="text-xs text-muted">{formatDateTime(r.createdAt)} · {r.reference}</p></div><div className="text-right"><p className="font-semibold">{formatMoney(r.amount)}</p><StatusBadge size="sm" status={r.status === 'SUCCESS' ? 'PAID' : r.status} /></div></div>} />
      {q.data && <Pagination page={q.data.page} pageSize={q.data.pageSize} total={q.data.total} onPageChange={(p) => { const n = new URLSearchParams(sp); n.set('page', String(p)); setSp(n); }} />}
    </div>
  );
}
