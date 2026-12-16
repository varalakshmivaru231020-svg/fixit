import { Link, useNavigate, useSearchParams } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ChevronRight, Package } from 'lucide-react';
import { Button, Card, EmptyState, ErrorState, Pagination, SkeletonCard, StatusBadge, formatDateTime, formatMoney } from '@fixit/ui';
import { api } from '@/lib/api';
import { useDocumentTitle } from '@/lib/useDocumentTitle';
import { Page } from '@/components/Container';

export default function OrdersPage() {
  useDocumentTitle('My orders');
  const [sp, setSp] = useSearchParams(); const page = Number(sp.get('page') ?? 1); const navigate = useNavigate();
  const q = useQuery({ queryKey: ['shop', 'orders', { page }], queryFn: () => api.shop.orders({ page, pageSize: 10, sort: 'createdAt:desc' }), placeholderData: keepPreviousData });
  return (
    <Page title="My orders" action={<Button variant="accent" onClick={() => navigate('/shop')}>Shop</Button>}>
      {q.isPending ? <div className="grid gap-4 md:grid-cols-2">{[0, 1, 2, 3].map((i) => <SkeletonCard key={i} className="h-36" />)}</div>
        : q.isError ? <ErrorState onRetry={() => void q.refetch()} />
        : q.data.items.length === 0 ? <EmptyState icon={<Package className="h-7 w-7" aria-hidden />} title="No orders yet" description="Spares and supplies you buy will show up here." action={<Button onClick={() => navigate('/shop')}>Browse the shop</Button>} />
        : (<>
          <ul className="grid gap-4 md:grid-cols-2">{q.data.items.map((o) => (
            <li key={o.id}><Card as="article" className="flex flex-col gap-3 p-4">
              <div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="font-mono text-xs text-muted">{o.reference}</p><h2 className="truncate font-display text-base font-semibold">{o.items.map((i) => i.name).join(', ')}</h2></div><StatusBadge status={o.status} /></div>
              <dl className="grid grid-cols-2 gap-2 text-sm"><div><dt className="text-muted">Placed</dt><dd className="font-medium">{formatDateTime(o.createdAt)}</dd></div><div><dt className="text-muted">Total</dt><dd className="font-medium">{formatMoney(o.total)}</dd></div></dl>
              <Link to={`/orders/${o.id}`} className="inline-flex min-h-[44px] items-center gap-1 self-end text-sm font-medium text-link hover:underline" aria-label={`View order ${o.reference}`}>View<ChevronRight className="h-4 w-4" aria-hidden /></Link>
            </Card></li>))}</ul>
          <Pagination page={q.data.page} pageSize={q.data.pageSize} total={q.data.total} onPageChange={(p) => { const n = new URLSearchParams(sp); n.set('page', String(p)); setSp(n); }} className="mt-6" />
        </>)}
    </Page>
  );
}
