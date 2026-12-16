import { useNavigate } from 'react-router';
import { useQueries, useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import type { KycStatus, Technician } from '@fixit/api-client';
import { Button, DataTable, StatusBadge, Tabs, Rating, Badge, KYC_STATUSES, statusMeta, formatRelative, type Column } from '@fixit/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-store';
import { useListParams, sortToState, stateToSort, DEFAULT_PAGE_SIZE } from '@/lib/utils';
import { PageHeader } from '@/components/PageHeader';
import { FilterBar, FilterSearch, FilterSelect, TablePagination } from '@/components/Filters';
import { PersonCell } from '@/components/Entity';
import { useCategoryOptions } from '@/features/bookings/hooks';

const KEYS = ['q', 'kycStatus', 'online', 'categoryId', 'areaId'] as const;

export default function TechniciansListPage() {
  const nav = useNavigate();
  const { can } = useAuth();
  const { params, set, page, sort } = useListParams(KEYS);
  const kyc = (params.kycStatus || undefined) as KycStatus | undefined;
  const online = params.online === 'true' ? true : params.online === 'false' ? false : undefined;
  const filters = { q: params.q || undefined, online, categoryId: params.categoryId || undefined, areaId: params.areaId || undefined };
  const query = useQuery({ queryKey: ['admin', 'technicians', 'list', { ...filters, kyc, page, sort }], queryFn: () => api.admin.technicians.list({ ...filters, kycStatus: kyc, page, pageSize: DEFAULT_PAGE_SIZE, sort: sort || undefined }), placeholderData: (p) => p });
  const counts = useQueries({ queries: ['', ...KYC_STATUSES].map((s) => ({ queryKey: ['admin', 'technicians', 'counts', s, filters], queryFn: async () => (await api.admin.technicians.list({ ...filters, kycStatus: (s || undefined) as KycStatus | undefined, page: 1, pageSize: 1 })).total, staleTime: 60_000 })) });
  const cats = useCategoryOptions();
  const areas = useQuery({ queryKey: ['admin', 'catalogue', 'areas'], queryFn: () => api.admin.catalogue.areas(), staleTime: 300_000 });

  const columns: Column<Technician>[] = [
    { key: 'name', header: 'Technician', sortable: true, cell: (t) => <PersonCell name={t.name} sub={t.phone} avatarUrl={t.avatarUrl} /> },
    { key: 'skills', header: 'Skills', hideBelow: 'lg', cell: (t) => <span className="block max-w-[240px] truncate">{t.skills.join(', ')}</span> },
    { key: 'online', header: 'Presence', cell: (t) => t.active ? <StatusBadge status={t.online ? 'ONLINE' : 'OFFLINE'} size="sm" /> : <StatusBadge status="SUSPENDED" size="sm" /> },
    { key: 'rating', header: 'Rating', sortable: true, hideBelow: 'md', cell: (t) => <Rating value={t.rating} count={t.ratingCount} /> },
    { key: 'jobsCompleted', header: 'Jobs', align: 'right', sortable: true, hideBelow: 'md', cell: (t) => <>{t.jobsCompleted}<span className="text-xs text-muted"> · {t.jobsThisMonth} this month</span></> },
    { key: 'currentLoad', header: 'Today', align: 'right', hideBelow: 'lg', cell: (t) => <Badge tone={t.currentLoad >= 4 ? 'warning' : 'neutral'} size="sm">{t.currentLoad} jobs</Badge> },
    { key: 'kycStatus', header: 'KYC', cell: (t) => <StatusBadge status={t.kycStatus} size="sm" /> },
    { key: 'lastActiveAt', header: 'Last active', hideBelow: 'lg', cell: (t) => t.lastActiveAt ? formatRelative(t.lastActiveAt) : '—' },
  ];
  const hasFilters = KEYS.some((k) => !!params[k]);
  return (
    <>
      <PageHeader title="Technicians" description="Approve, monitor and manage your service partners." crumbs={[{ label: 'Technicians' }]}
        actions={can('technicians:create') && <Button leftIcon={<Plus className="h-4 w-4" />} onClick={() => nav('/technicians/new')}>Add technician</Button>} />
      <Tabs aria-label="KYC status" value={params.kycStatus} onValueChange={(v) => set({ kycStatus: v })} className="mb-4" items={['', ...KYC_STATUSES].map((s, i) => ({ value: s, label: s ? statusMeta[s]?.label ?? s : 'All', count: counts[i]?.data }))} />
      <FilterBar hasFilters={hasFilters} onClear={() => set(Object.fromEntries(KEYS.map((k) => [k, undefined])))}>
        <FilterSearch value={params.q} onChange={(v) => set({ q: v })} placeholder="Search name, phone, skill" />
        <FilterSelect label="Presence" value={params.online} onChange={(v) => set({ online: v })} options={[{ value: 'true', label: 'Online' }, { value: 'false', label: 'Offline' }]} />
        <FilterSelect label="Category" value={params.categoryId} onChange={(v) => set({ categoryId: v })} options={cats.data ?? []} />
        <FilterSelect label="Area" value={params.areaId} onChange={(v) => set({ areaId: v })} options={areas.data?.map((a) => ({ value: a.id, label: a.name })) ?? []} />
      </FilterBar>
      <DataTable columns={columns} rows={query.data?.items} rowKey={(t) => t.id} loading={query.isPending} error={query.isError} onRetry={() => void query.refetch()} sort={sortToState(sort)} onSortChange={(s) => set({ sort: stateToSort(s) })} onRowClick={(t) => nav(`/technicians/${t.id}`)} caption="Technicians"
        empty={{ title: hasFilters ? 'No technicians match these filters' : 'No technicians yet', description: hasFilters ? 'Try clearing a filter.' : 'Add your first technician to start assigning jobs.', action: !hasFilters && can('technicians:create') ? <Button onClick={() => nav('/technicians/new')}>Add technician</Button> : undefined }}
        mobileCard={(t) => <div className="flex items-center justify-between gap-3"><PersonCell name={t.name} sub={t.skills.slice(0, 2).join(', ')} avatarUrl={t.avatarUrl} /><div className="flex flex-col items-end gap-1"><StatusBadge status={t.kycStatus} size="sm" /><Rating value={t.rating} /></div></div>} />
      <TablePagination page={page} total={query.data?.total} onPageChange={(p) => set({ page: p })} />
    </>
  );
}
