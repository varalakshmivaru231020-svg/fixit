import { useNavigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import type { Customer } from '@fixit/api-client';
import { DataTable, StatusBadge, Tabs, Rating, formatDate, formatMoney, type Column } from '@fixit/ui';
import { api } from '@/lib/api';
import { useListParams, sortToState, stateToSort, DEFAULT_PAGE_SIZE } from '@/lib/utils';
import { PageHeader } from '@/components/PageHeader';
import { FilterBar, FilterSearch, TablePagination } from '@/components/Filters';
import { PersonCell } from '@/components/Entity';

export default function CustomersListPage() {
  const nav = useNavigate();
  const { params, set, page, sort } = useListParams(['q', 'status'] as const);
  const status = (params.status || undefined) as 'ACTIVE' | 'INACTIVE' | undefined;
  const query = useQuery({ queryKey: ['admin', 'customers', 'list', { q: params.q, status, page, sort }], queryFn: () => api.admin.customers.list({ q: params.q || undefined, status, page, pageSize: DEFAULT_PAGE_SIZE, sort: sort || undefined }), placeholderData: (p) => p });
  const columns: Column<Customer>[] = [
    { key: 'name', header: 'Customer', sortable: true, cell: (c) => <PersonCell name={c.name} sub={c.phone} avatarUrl={c.avatarUrl} /> },
    { key: 'email', header: 'Email', hideBelow: 'lg', cell: (c) => c.email ?? <span className="text-muted">—</span> },
    { key: 'bookingsCount', header: 'Bookings', align: 'right', sortable: true, cell: (c) => c.bookingsCount },
    { key: 'ordersCount', header: 'Orders', align: 'right', hideBelow: 'lg', cell: (c) => c.ordersCount },
    { key: 'totalSpent', header: 'Total spent', align: 'right', sortable: true, cell: (c) => formatMoney(c.totalSpent) },
    { key: 'rating', header: 'Avg rating', hideBelow: 'lg', cell: (c) => c.rating != null ? <Rating value={c.rating} /> : <span className="text-muted">—</span> },
    { key: 'createdAt', header: 'Joined', sortable: true, hideBelow: 'md', cell: (c) => formatDate(c.createdAt) },
    { key: 'status', header: 'Status', cell: (c) => <StatusBadge status={c.status} size="sm" /> },
  ];
  return (
    <>
      <PageHeader title="Customers" description="Everyone who has signed up on the FixiT app." crumbs={[{ label: 'Customers' }]} />
      <Tabs aria-label="Customer status" value={params.status} onValueChange={(v) => set({ status: v })} className="mb-4" items={[{ value: '', label: 'All' }, { value: 'ACTIVE', label: 'Active' }, { value: 'INACTIVE', label: 'Deactivated' }]} />
      <FilterBar hasFilters={!!params.q} onClear={() => set({ q: undefined })}>
        <FilterSearch value={params.q} onChange={(v) => set({ q: v })} placeholder="Search name, phone or email" />
      </FilterBar>
      <DataTable columns={columns} rows={query.data?.items} rowKey={(c) => c.id} loading={query.isPending} error={query.isError} onRetry={() => void query.refetch()} sort={sortToState(sort)} onSortChange={(s) => set({ sort: stateToSort(s) })} onRowClick={(c) => nav(`/customers/${c.id}`)} caption="Customers"
        empty={{ title: params.q ? 'No customers match your search' : 'No customers yet', description: params.q ? 'Check the spelling or try a phone number.' : 'Customers appear here after they sign up in the app.' }}
        mobileCard={(c) => <div className="flex items-center justify-between gap-3"><PersonCell name={c.name} sub={c.phone} avatarUrl={c.avatarUrl} /><div className="text-right"><StatusBadge status={c.status} size="sm" /><p className="mt-1 text-sm">{c.bookingsCount} bookings · {formatMoney(c.totalSpent)}</p></div></div>} />
      <TablePagination page={page} total={query.data?.total} onPageChange={(p) => set({ page: p })} />
    </>
  );
}
