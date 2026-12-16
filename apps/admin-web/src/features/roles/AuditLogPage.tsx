import * as React from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import type { AuditLog } from '@fixit/api-client';
import { Badge, Button, DataTable, Drawer, KeyValue, formatDateTime, type Column } from '@fixit/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-store';
import { useListParams, DEFAULT_PAGE_SIZE, titleCase } from '@/lib/utils';
import { PageHeader } from '@/components/PageHeader';
import { FilterBar, FilterSearch, FilterSelect, DateRange, TablePagination } from '@/components/Filters';
import { PersonCell, Mono } from '@/components/Entity';

const KEYS = ['q', 'actorId', 'entityType', 'from', 'to'] as const;
/** Entity types the backend writes audit entries for, and where each one lives in the panel. */
const ENTITIES: { type: string; label: string; to?: (id: string) => string; permission?: Parameters<ReturnType<typeof useAuth>['can']>[0] }[] = [
  { type: 'Booking', label: 'Booking', to: (id) => `/bookings/${id}`, permission: 'bookings:view' },
  { type: 'Technician', label: 'Technician', to: (id) => `/technicians/${id}`, permission: 'technicians:view' },
  { type: 'Order', label: 'Order', to: (id) => `/orders/${id}`, permission: 'orders:view' },
  { type: 'Transaction', label: 'Transaction', to: (id) => `/payments?open=${id}`, permission: 'payments:view' },
  { type: 'Payout', label: 'Payout', to: () => '/payouts', permission: 'payouts:view' },
  { type: 'Service', label: 'Service', to: (id) => `/services/${id}/edit`, permission: 'services:edit' },
  { type: 'ServiceCategory', label: 'Service category', to: () => '/services/categories', permission: 'services:view' },
  { type: 'ServiceArea', label: 'Service area', to: () => '/services/areas', permission: 'services:view' },
  { type: 'CommissionRule', label: 'Commission rule', to: () => '/pricing', permission: 'pricing:view' },
  { type: 'Coupon', label: 'Coupon', to: () => '/coupons', permission: 'coupons:view' },
  { type: 'Banner', label: 'Banner', to: () => '/banners', permission: 'banners:view' },
  { type: 'Product', label: 'Product', to: (id) => `/products/${id}/edit`, permission: 'products:edit' },
  { type: 'Review', label: 'Review', to: () => '/reviews', permission: 'reviews:view' },
  { type: 'Complaint', label: 'Complaint', to: () => '/complaints', permission: 'reviews:view' },
  { type: 'SupportTicket', label: 'Support ticket', to: (id) => `/support?open=${id}`, permission: 'reviews:view' },
  { type: 'Role', label: 'Role', to: (id) => `/roles?role=${id}`, permission: 'roles:view' },
  { type: 'AdminUser', label: 'Admin user', to: () => '/roles/users', permission: 'roles:view' },
  { type: 'Settings', label: 'Settings', to: () => '/settings', permission: 'settings:view' },
];
const entityMeta = (type: string) => ENTITIES.find((e) => e.type === type) ?? { type, label: type.replace(/([a-z])([A-Z])/g, '$1 $2') };

export default function AuditLogPage() {
  const { can } = useAuth();
  const { params, set, page } = useListParams(KEYS);
  const filters = { q: params.q || undefined, actorId: params.actorId || undefined, entityType: params.entityType || undefined, from: params.from || undefined, to: params.to || undefined };
  const q = useQuery({ queryKey: ['admin', 'audit-logs', 'list', { ...filters, page }], queryFn: () => api.admin.roles.auditLogs({ ...filters, page, pageSize: DEFAULT_PAGE_SIZE, sort: 'at:desc' }), placeholderData: (p) => p });
  const actors = useQuery({ queryKey: ['admin', 'users', 'options'], queryFn: async () => (await api.admin.roles.users({ pageSize: 200 })).items.map((u) => ({ value: u.id, label: u.name })), staleTime: 300_000 });
  const [open, setOpen] = React.useState<AuditLog | null>(null);
  const hasFilters = KEYS.some((k) => !!params[k]);
  const entityLink = (l: AuditLog) => { const m = entityMeta(l.entityType); return m.to && (!m.permission || can(m.permission)) ? m.to(l.entityId) : undefined; };
  const columns: Column<AuditLog>[] = [
    { key: 'at', header: 'When', cell: (l) => <span className="whitespace-nowrap">{formatDateTime(l.at)}</span> },
    { key: 'actor', header: 'Who', cell: (l) => <PersonCell name={l.actor.name} sub={titleCase(l.actor.role)} /> },
    { key: 'action', header: 'Action', hideBelow: 'md', cell: (l) => <Mono>{l.action}</Mono> },
    { key: 'entity', header: 'Record', hideBelow: 'md', cell: (l) => { const to = entityLink(l); return <><Badge size="sm">{entityMeta(l.entityType).label}</Badge>{to ? <Link to={to} onClick={(e) => e.stopPropagation()} className="mt-0.5 block hover:underline"><Mono className="text-link">{l.entityId}</Mono></Link> : <Mono className="mt-0.5 block">{l.entityId}</Mono>}</>; } },
    { key: 'summary', header: 'Summary', cell: (l) => <span className="block max-w-[320px] truncate">{l.summary}</span> },
    { key: 'ip', header: 'IP address', hideBelow: 'lg', cell: (l) => l.ip ? <Mono>{l.ip}</Mono> : <span className="text-muted">—</span> },
  ];
  return (
    <>
      <PageHeader title="Audit log" description="A permanent record of who changed what, and when." crumbs={[{ label: 'Roles & users', to: '/roles' }, { label: 'Audit log' }]} />
      <FilterBar hasFilters={hasFilters} onClear={() => set(Object.fromEntries(KEYS.map((k) => [k, undefined])))}>
        <FilterSearch value={params.q} onChange={(v) => set({ q: v })} placeholder="Search summary or action" />
        <FilterSelect label="Who" value={params.actorId} onChange={(v) => set({ actorId: v })} options={actors.data ?? []} />
        <FilterSelect label="Record type" value={params.entityType} onChange={(v) => set({ entityType: v })} options={ENTITIES.map((e) => ({ value: e.type, label: e.label }))} />
        <DateRange from={params.from} to={params.to} onChange={(r) => set(r)} />
      </FilterBar>
      <DataTable columns={columns} rows={q.data?.items} rowKey={(l) => l.id} loading={q.isPending} error={q.isError} onRetry={() => void q.refetch()} onRowClick={setOpen} caption="Audit log"
        empty={{ title: hasFilters ? 'No entries match these filters' : 'Nothing logged yet', description: hasFilters ? 'Try a wider date range or clear the filters.' : 'Changes made in this panel are recorded here automatically.' }} />
      <TablePagination page={page} total={q.data?.total} onPageChange={(p) => set({ page: p })} />
      <Drawer open={!!open} onOpenChange={(o) => !o && setOpen(null)} title="Audit entry" description={open ? formatDateTime(open.at) : undefined}
        footer={<Button variant="outline" onClick={() => setOpen(null)}>Close</Button>}>
        {open && (
          <div className="flex flex-col gap-5">
            <p className="whitespace-pre-wrap text-sm text-text">{open.summary}</p>
            <KeyValue columns={2} items={[
              { label: 'Who', value: open.actor.name },
              { label: 'Role', value: titleCase(open.actor.role) },
              { label: 'Action', value: <Mono>{open.action}</Mono> },
              { label: 'Record type', value: entityMeta(open.entityType).label },
              { label: 'Record ID', value: (() => { const to = entityLink(open); return to ? <Link to={to} className="hover:underline"><Mono className="text-link">{open.entityId}</Mono></Link> : <Mono>{open.entityId}</Mono>; })() },
              { label: 'IP address', value: open.ip ? <Mono>{open.ip}</Mono> : '—' },
            ]} />
          </div>
        )}
      </Drawer>
    </>
  );
}
