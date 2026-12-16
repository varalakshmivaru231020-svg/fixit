import { useNavigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import type { Service } from '@fixit/api-client';
import { Button, DataTable, Rating, StatusBadge, Switch, Tabs, formatMoney, type Column } from '@fixit/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-store';
import { useAppMutation } from '@/lib/mutation';
import { useListParams, sortToState, stateToSort, DEFAULT_PAGE_SIZE } from '@/lib/utils';
import { PageHeader } from '@/components/PageHeader';
import { FilterBar, FilterSearch, FilterSelect, TablePagination } from '@/components/Filters';
import { useCategoryOptions } from '@/features/bookings/hooks';

export default function ServicesListPage() {
  const nav = useNavigate();
  const { can } = useAuth();
  const { params, set, page, sort } = useListParams(['q', 'categoryId', 'active'] as const);
  const active = params.active === 'true' ? true : params.active === 'false' ? false : undefined;
  const query = useQuery({ queryKey: ['admin', 'catalogue', 'services', { q: params.q, categoryId: params.categoryId, active, page, sort }], queryFn: () => api.admin.catalogue.services({ q: params.q || undefined, categoryId: params.categoryId || undefined, active, page, pageSize: DEFAULT_PAGE_SIZE, sort: sort || undefined }), placeholderData: (p) => p });
  const cats = useCategoryOptions();
  const toggle = useAppMutation({ fn: (v: { id: string; active: boolean }) => api.admin.catalogue.updateService(v.id, { active: v.active }), success: (s) => `${s.name} ${s.active ? 'activated' : 'deactivated'}`, invalidate: [['admin', 'catalogue']] });
  const edit = can('services:edit');
  const columns: Column<Service>[] = [
    { key: 'name', header: 'Service', sortable: true, cell: (s) => <div className="flex items-center gap-3"><div className="h-10 w-10 shrink-0 overflow-hidden rounded-[var(--radius-sm)] bg-surface-sunken">{s.images[0] && <img src={s.images[0]} alt="" loading="lazy" className="h-full w-full object-cover" />}</div><div className="min-w-0"><p className="truncate font-medium">{s.name}</p><p className="truncate text-xs text-muted">{s.categoryName}</p></div></div> },
    { key: 'price', header: 'Price', align: 'right', sortable: true, cell: (s) => <>{formatMoney(s.price)}{s.visitFee > 0 && <span className="block text-xs text-muted">+{formatMoney(s.visitFee)} visit</span>}</> },
    { key: 'durationMinutes', header: 'Duration', hideBelow: 'md', cell: (s) => `${s.durationMinutes} min` },
    { key: 'rating', header: 'Rating', hideBelow: 'lg', cell: (s) => <Rating value={s.rating} count={s.ratingCount} /> },
    { key: 'completedCount', header: 'Completed', align: 'right', sortable: true, hideBelow: 'lg', cell: (s) => s.completedCount },
    { key: 'options', header: 'Options', hideBelow: 'lg', cell: (s) => s.options.length },
    { key: 'active', header: 'Active', cell: (s) => edit ? <span onClick={(e) => e.stopPropagation()}><Switch aria-label={`${s.name} active`} checked={s.active} onCheckedChange={(c) => toggle.mutate({ id: s.id, active: c })} /></span> : <StatusBadge status={s.active ? 'ACTIVE' : 'INACTIVE'} size="sm" /> },
  ];
  const hasFilters = !!(params.q || params.categoryId || params.active);
  return (
    <>
      <PageHeader title="Services" description="The catalogue customers book from." crumbs={[{ label: 'Services' }]}
        actions={<>
          <Button variant="outline" onClick={() => nav('/services/categories')}>Categories</Button>
          <Button variant="outline" onClick={() => nav('/services/areas')}>Service areas</Button>
          {can('services:create') && <Button leftIcon={<Plus className="h-4 w-4" />} onClick={() => nav('/services/new')}>New service</Button>}
        </>} />
      <Tabs aria-label="Active filter" value={params.active} onValueChange={(v) => set({ active: v })} className="mb-4" items={[{ value: '', label: 'All' }, { value: 'true', label: 'Active' }, { value: 'false', label: 'Inactive' }]} />
      <FilterBar hasFilters={hasFilters} onClear={() => set({ q: undefined, categoryId: undefined, active: undefined })}>
        <FilterSearch value={params.q} onChange={(v) => set({ q: v })} placeholder="Search services" />
        <FilterSelect label="Category" value={params.categoryId} onChange={(v) => set({ categoryId: v })} options={cats.data ?? []} />
      </FilterBar>
      <DataTable columns={columns} rows={query.data?.items} rowKey={(s) => s.id} loading={query.isPending} error={query.isError} onRetry={() => void query.refetch()} sort={sortToState(sort)} onSortChange={(s) => set({ sort: stateToSort(s) })} onRowClick={edit ? (s) => nav(`/services/${s.id}/edit`) : undefined} caption="Services"
        empty={{ title: hasFilters ? 'No services match' : 'No services yet', description: hasFilters ? 'Try another filter.' : 'Create your first service so customers can book it.', action: !hasFilters && can('services:create') ? <Button onClick={() => nav('/services/new')}>New service</Button> : undefined }} />
      <TablePagination page={page} total={query.data?.total} onPageChange={(p) => set({ page: p })} />
    </>
  );
}
