import { useNavigate } from 'react-router';
import { useQueries, useQuery } from '@tanstack/react-query';
import type { Order, OrderStatus } from '@fixit/api-client';
import { DataTable, StatusBadge, Tabs, ORDER_STATUSES, statusMeta, formatDateTime, formatMoney, type Column } from '@fixit/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-store';
import { useListParams, sortToState, stateToSort, DEFAULT_PAGE_SIZE, titleCase } from '@/lib/utils';
import { PageHeader } from '@/components/PageHeader';
import { FilterBar, FilterSearch, DateRange, TablePagination } from '@/components/Filters';
import { PersonCell } from '@/components/Entity';

const KEYS = ['q', 'status', 'from', 'to'] as const;
const TABS: ('' | OrderStatus)[] = ['', 'PLACED', 'CONFIRMED', 'PACKED', 'SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED', 'RETURNED'];

export default function OrdersListPage() {
  const nav = useNavigate();
  const { can } = useAuth();
  const { params, set, page, sort } = useListParams(KEYS);
  const filters = { q: params.q || undefined, from: params.from || undefined, to: params.to || undefined };
  const status = (params.status || undefined) as OrderStatus | undefined;
  const q = useQuery({ queryKey: ['admin', 'shop', 'orders', 'list', { ...filters, status, page, sort }], queryFn: () => api.admin.shop.orders({ ...filters, status, page, pageSize: DEFAULT_PAGE_SIZE, sort: sort || undefined }), placeholderData: (p) => p });
  const counts = useQueries({ queries: TABS.map((s) => ({ queryKey: ['admin', 'shop', 'orders', 'counts', s, filters], queryFn: async () => (await api.admin.shop.orders({ ...filters, status: s || undefined, page: 1, pageSize: 1 })).total, staleTime: 60_000 })) });
  const columns: Column<Order>[] = [
    { key: 'reference', header: 'Order', sortable: true, cell: (o) => <span className="font-medium">{o.reference}</span> },
    { key: 'customer', header: 'Customer', cell: (o) => <PersonCell name={o.customer.name} sub={o.customer.phone} to={can('customers:view') ? `/customers/${o.customer.id}` : undefined} /> },
    { key: 'items', header: 'Items', hideBelow: 'md', cell: (o) => <span className="block max-w-[220px] truncate">{o.items.map((i) => `${i.name} ×${i.quantity}`).join(', ')}</span> },
    { key: 'createdAt', header: 'Placed', sortable: true, cell: (o) => <span className="whitespace-nowrap">{formatDateTime(o.createdAt)}</span> },
    { key: 'payment', header: 'Payment', hideBelow: 'lg', cell: (o) => <><StatusBadge status={o.paymentStatus} size="sm" /><span className="block text-xs text-muted">{titleCase(o.paymentMethod)}</span></> },
    { key: 'status', header: 'Status', cell: (o) => <StatusBadge status={o.status} size="sm" /> },
    { key: 'total', header: 'Total', align: 'right', sortable: true, cell: (o) => formatMoney(o.total) },
  ];
  const hasFilters = KEYS.some((k) => !!params[k]);
  return (
    <>
      <PageHeader title="Orders" description="Product orders from the in-app shop." crumbs={[{ label: 'Products', to: '/products' }, { label: 'Orders' }]} />
      <Tabs aria-label="Order status" value={params.status} onValueChange={(v) => set({ status: v })} className="mb-4" items={TABS.map((s, i) => ({ value: s, label: s ? statusMeta[s]?.label ?? s : 'All', count: counts[i]?.data }))} />
      <FilterBar hasFilters={hasFilters} onClear={() => set(Object.fromEntries(KEYS.map((k) => [k, undefined])))}>
        <FilterSearch value={params.q} onChange={(v) => set({ q: v })} placeholder="Search order, customer, phone" />
        <DateRange from={params.from} to={params.to} onChange={(r) => set(r)} />
      </FilterBar>
      <DataTable columns={columns} rows={q.data?.items} rowKey={(o) => o.id} loading={q.isPending} error={q.isError} onRetry={() => void q.refetch()} sort={sortToState(sort)} onSortChange={(s) => set({ sort: stateToSort(s) })} onRowClick={(o) => nav(`/orders/${o.id}`)} caption="Orders"
        empty={{ title: hasFilters ? 'No orders match' : 'No orders yet', description: hasFilters ? 'Try another status or date range.' : 'Orders appear as customers buy products in the app.' }} />
      <TablePagination page={page} total={q.data?.total} onPageChange={(p) => set({ page: p })} />
    </>
  );
}
