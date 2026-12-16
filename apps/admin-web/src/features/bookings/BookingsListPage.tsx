import * as React from 'react';
import { useNavigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Download, Plus, UserPlus } from 'lucide-react';
import type { Booking, BookingStatus, PaymentStatus } from '@fixit/api-client';
import { Button, DataTable, StatusBadge, Tabs, formatDateTime, formatMoney, PAYMENT_STATUSES, statusMeta, useToast, type Column } from '@fixit/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-store';
import { useListParams, sortToState, stateToSort, DEFAULT_PAGE_SIZE, openUrl, errorMessage } from '@/lib/utils';
import { PageHeader } from '@/components/PageHeader';
import { FilterBar, FilterSelect, FilterSearch, DateRange, TablePagination } from '@/components/Filters';
import { PersonCell } from '@/components/Entity';
import { bookingKeys, STATUS_TABS, useBookingStatusCounts, useTechnicianOptions, useCategoryOptions } from './hooks';
import { AssignmentDrawer } from './AssignmentDrawer';

const KEYS = ['q', 'status', 'paymentStatus', 'technicianId', 'categoryId', 'from', 'to'] as const;

export default function BookingsListPage() {
  const nav = useNavigate();
  const toast = useToast();
  const { can } = useAuth();
  const { params, set, page, sort } = useListParams(KEYS);
  const [assignFor, setAssignFor] = React.useState<string | null>(null);
  const filters = { q: params.q || undefined, paymentStatus: (params.paymentStatus || undefined) as PaymentStatus | undefined, technicianId: params.technicianId || undefined, categoryId: params.categoryId || undefined, from: params.from || undefined, to: params.to || undefined };
  const query = useQuery({
    queryKey: bookingKeys.list({ ...filters, status: params.status, page, sort }),
    queryFn: () => api.admin.bookings.list({ ...filters, status: (params.status || undefined) as BookingStatus | 'unassigned' | undefined, page, pageSize: DEFAULT_PAGE_SIZE, sort: sort || undefined }),
    placeholderData: (prev) => prev,
  });
  const counts = useBookingStatusCounts(filters);
  const techs = useTechnicianOptions();
  const cats = useCategoryOptions();
  const [exporting, setExporting] = React.useState(false);
  const doExport = async () => {
    setExporting(true);
    try { const { url } = await api.admin.bookings.export({ ...filters, status: params.status || undefined }); openUrl(url); toast.success('Export ready', 'Your file opened in a new tab.'); }
    catch (e) { toast.error('Export failed', errorMessage(e)); } finally { setExporting(false); }
  };

  const columns: Column<Booking>[] = [
    { key: 'reference', header: 'Reference', sortable: true, cell: (b) => <span className="font-medium">{b.reference}</span>, width: '130px' },
    { key: 'customer', header: 'Customer', cell: (b) => <PersonCell name={b.customer.name} sub={b.customer.phone} avatarUrl={b.customer.avatarUrl} to={can('customers:view') ? `/customers/${b.customer.id}` : undefined} /> },
    { key: 'service', header: 'Service', hideBelow: 'lg', cell: (b) => <span className="block max-w-[220px] truncate">{b.items.map((i) => i.serviceName).join(', ')}</span> },
    { key: 'scheduledStart', header: 'Scheduled', sortable: true, cell: (b) => <span className="whitespace-nowrap">{formatDateTime(b.scheduledStart)}</span> },
    { key: 'technician', header: 'Technician', hideBelow: 'md', cell: (b) => b.technician ? <PersonCell name={b.technician.name} avatarUrl={b.technician.avatarUrl} to={can('technicians:view') ? `/technicians/${b.technician.id}` : undefined} /> : can('bookings:edit') ? <Button size="sm" variant="outline" leftIcon={<UserPlus className="h-4 w-4" />} onClick={(e) => { e.stopPropagation(); setAssignFor(b.id); }}>Assign</Button> : <span className="text-muted">Unassigned</span> },
    { key: 'status', header: 'Status', cell: (b) => <StatusBadge status={b.status} /> },
    { key: 'paymentStatus', header: 'Payment', hideBelow: 'lg', cell: (b) => <StatusBadge status={b.paymentStatus} size="sm" /> },
    { key: 'total', header: 'Total', align: 'right', sortable: true, cell: (b) => formatMoney(b.breakdown.total) },
  ];
  const hasFilters = KEYS.some((k) => !!params[k]);

  return (
    <>
      <PageHeader title="Bookings" description="Every service booking across the platform." crumbs={[{ label: 'Bookings' }]}
        actions={<>
          {can('bookings:export') && <Button variant="outline" leftIcon={<Download className="h-4 w-4" />} loading={exporting} onClick={() => void doExport()}>Export</Button>}
          {can('bookings:create') && <Button leftIcon={<Plus className="h-4 w-4" />} onClick={() => nav('/bookings/new')}>New booking</Button>}
        </>} />
      <Tabs aria-label="Booking status" value={params.status} onValueChange={(v) => set({ status: v })} className="mb-4" items={STATUS_TABS.map((t) => ({ value: t.value, label: t.label, count: counts[t.value] }))} />
      <FilterBar hasFilters={hasFilters} onClear={() => set(Object.fromEntries(KEYS.map((k) => [k, undefined])))}>
        <FilterSearch value={params.q} onChange={(v) => set({ q: v })} placeholder="Search reference, customer, phone" />
        <FilterSelect label="Payment" value={params.paymentStatus} onChange={(v) => set({ paymentStatus: v })} options={PAYMENT_STATUSES.map((s) => ({ value: s, label: statusMeta[s]?.label ?? s }))} />
        <FilterSelect label="Technician" value={params.technicianId} onChange={(v) => set({ technicianId: v })} options={techs.data ?? []} />
        <FilterSelect label="Category" value={params.categoryId} onChange={(v) => set({ categoryId: v })} options={cats.data ?? []} />
        <DateRange from={params.from} to={params.to} onChange={(r) => set(r)} />
      </FilterBar>
      <DataTable columns={columns} rows={query.data?.items} rowKey={(b) => b.id} loading={query.isPending} error={query.isError} onRetry={() => void query.refetch()}
        sort={sortToState(sort)} onSortChange={(s) => set({ sort: stateToSort(s) })} onRowClick={(b) => nav(`/bookings/${b.id}`)} caption="Bookings"
        empty={{ title: hasFilters ? 'No bookings match these filters' : 'No bookings yet', description: hasFilters ? 'Try clearing a filter or widening the date range.' : 'Bookings appear here as customers book services.', action: hasFilters ? <Button variant="outline" onClick={() => set(Object.fromEntries(KEYS.map((k) => [k, undefined])))}>Clear filters</Button> : undefined }}
        mobileCard={(b) => (
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0"><p className="font-medium">{b.reference} · {b.customer.name}</p><p className="truncate text-sm text-muted">{b.items.map((i) => i.serviceName).join(', ')}</p><p className="text-xs text-muted">{formatDateTime(b.scheduledStart)}</p></div>
            <div className="flex flex-col items-end gap-1"><StatusBadge status={b.status} size="sm" /><span className="text-sm font-medium">{formatMoney(b.breakdown.total)}</span></div>
          </div>
        )} />
      <TablePagination page={page} total={query.data?.total} onPageChange={(p) => set({ page: p })} />
      <AssignmentDrawer bookingId={assignFor} open={!!assignFor} onOpenChange={(o) => !o && setAssignFor(null)} />
    </>
  );
}
