import * as React from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Mail, Phone, UserX, UserCheck, MapPin } from 'lucide-react';
import type { Booking, Order, Transaction } from '@fixit/api-client';
import { Avatar, Button, Card, CardHeader, DataTable, KeyValue, Rating, StatusBadge, Tabs, Badge, EmptyState, ErrorState, Skeleton, formatDate, formatDateTime, formatMoney, type Column } from '@fixit/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-store';
import { useAppMutation } from '@/lib/mutation';
import { mapsLink, titleCase, DEFAULT_PAGE_SIZE } from '@/lib/utils';
import { PageHeader } from '@/components/PageHeader';
import { QueryState } from '@/components/QueryState';
import { ReasonDialog } from '@/components/ReasonDialog';
import { TablePagination } from '@/components/Filters';

const TABS = [{ value: 'profile', label: 'Profile' }, { value: 'bookings', label: 'Bookings' }, { value: 'orders', label: 'Orders' }, { value: 'payments', label: 'Payments' }, { value: 'support', label: 'Support' }];

export default function CustomerDetailPage() {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const { can } = useAuth();
  const [sp, setSp] = useSearchParams();
  const tab = sp.get('tab') ?? 'profile';
  const setTab = (t: string) => setSp((p) => { const n = new URLSearchParams(p); n.set('tab', t); n.delete('page'); return n; }, { replace: true });
  const [confirm, setConfirm] = React.useState(false);
  const q = useQuery({ queryKey: ['admin', 'customers', 'detail', id], queryFn: () => api.admin.customers.get(id) });
  const setStatus = useAppMutation({ fn: (v: { status: 'ACTIVE' | 'INACTIVE'; reason: string }) => api.admin.customers.setStatus(id, v.status, v.reason), success: (c) => c.status === 'ACTIVE' ? 'Customer reactivated' : 'Customer deactivated', invalidate: [['admin', 'customers']], onSuccess: () => setConfirm(false) });

  return (
    <QueryState query={q}>
      {(c) => {
        const inactive = c.status === 'INACTIVE';
        return (
          <>
            <PageHeader crumbs={[{ label: 'Customers', to: '/customers' }, { label: c.name }]}
              title={<span className="flex flex-wrap items-center gap-3"><Avatar name={c.name} src={c.avatarUrl} size="lg" />{c.name}<StatusBadge status={c.status} /></span>}
              description={`Customer since ${formatDate(c.createdAt)} · ${c.bookingsCount} bookings · ${formatMoney(c.totalSpent)} spent`}
              actions={<>
                {can('bookings:create') && !inactive && <Button variant="outline" onClick={() => nav('/bookings/new')}>New booking</Button>}
                {can('customers:edit') && <Button variant={inactive ? 'primary' : 'danger'} leftIcon={inactive ? <UserCheck className="h-4 w-4" /> : <UserX className="h-4 w-4" />} onClick={() => setConfirm(true)}>{inactive ? 'Reactivate' : 'Deactivate'}</Button>}
              </>} />
            <Tabs aria-label="Customer sections" value={tab} onValueChange={setTab} items={TABS} className="mb-4" />
            {tab === 'profile' && (
              <div className="grid gap-4 lg:grid-cols-3">
                <Card><CardHeader title="Contact" />
                  <KeyValue columns={1} items={[
                    { label: 'Phone', value: <a href={`tel:${c.phone}`} className="inline-flex items-center gap-1 text-link hover:underline"><Phone className="h-3.5 w-3.5" />{c.phone}</a> },
                    { label: 'Email', value: c.email ? <a href={`mailto:${c.email}`} className="inline-flex items-center gap-1 text-link hover:underline"><Mail className="h-3.5 w-3.5" />{c.email}</a> : '—' },
                    { label: 'Average rating given', value: c.rating != null ? <Rating value={c.rating} /> : '—' },
                    { label: 'Orders', value: c.ordersCount },
                  ]} />
                </Card>
                <Card className="lg:col-span-2"><CardHeader title="Saved addresses" description={`${c.addresses.length} address${c.addresses.length === 1 ? '' : 'es'}`} />
                  {c.addresses.length === 0 ? <EmptyState compact title="No addresses saved" description="The customer adds addresses from the app." /> : (
                    <ul className="grid gap-3 sm:grid-cols-2">
                      {c.addresses.map((a) => (
                        <li key={a.id} className="rounded-[var(--radius-md)] border border-border p-3 text-sm">
                          <div className="mb-1 flex items-center justify-between"><span className="font-medium">{a.label}</span>{a.isDefault && <Badge tone="info" size="sm">Default</Badge>}</div>
                          <p>{a.contactName} · {a.contactPhone}</p><p className="text-muted">{a.line1}{a.line2 && `, ${a.line2}`}, {a.area}, {a.city} {a.pincode}</p>
                          <a href={mapsLink(a)} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-link hover:underline"><MapPin className="h-3.5 w-3.5" />Open in maps</a>
                        </li>
                      ))}
                    </ul>
                  )}
                </Card>
              </div>
            )}
            {tab === 'bookings' && <CustomerBookings id={id} />}
            {tab === 'orders' && <CustomerOrders id={id} />}
            {tab === 'payments' && <CustomerPayments id={id} />}
            {tab === 'support' && <CustomerTickets id={id} />}
            <ReasonDialog open={confirm} onOpenChange={setConfirm} title={inactive ? `Reactivate ${c.name}?` : `Deactivate ${c.name}?`} description={inactive ? 'They will be able to sign in and book again.' : 'They will be signed out and unable to book until reactivated.'} confirmLabel={inactive ? 'Reactivate' : 'Deactivate'} destructive={!inactive} loading={setStatus.isPending} onConfirm={(reason) => setStatus.mutate({ status: inactive ? 'ACTIVE' : 'INACTIVE', reason })} />
          </>
        );
      }}
    </QueryState>
  );
}

function usePage() { const [sp, setSp] = useSearchParams(); const page = Math.max(1, Number(sp.get('page')) || 1); return { page, setPage: (p: number) => setSp((x) => { const n = new URLSearchParams(x); n.set('page', String(p)); return n; }) }; }

function CustomerBookings({ id }: { id: string }) {
  const nav = useNavigate();
  const { page, setPage } = usePage();
  const q = useQuery({ queryKey: ['admin', 'customers', id, 'bookings', page], queryFn: () => api.admin.customers.bookings(id, { page, pageSize: DEFAULT_PAGE_SIZE }) });
  const cols: Column<Booking>[] = [
    { key: 'ref', header: 'Reference', cell: (b) => <span className="font-medium">{b.reference}</span> },
    { key: 'service', header: 'Service', cell: (b) => b.items.map((i) => i.serviceName).join(', ') },
    { key: 'when', header: 'Scheduled', cell: (b) => formatDateTime(b.scheduledStart) },
    { key: 'tech', header: 'Technician', hideBelow: 'md', cell: (b) => b.technician?.name ?? <span className="text-muted">Unassigned</span> },
    { key: 'status', header: 'Status', cell: (b) => <StatusBadge status={b.status} size="sm" /> },
    { key: 'total', header: 'Total', align: 'right', cell: (b) => formatMoney(b.breakdown.total) },
  ];
  return <><DataTable columns={cols} rows={q.data?.items} rowKey={(b) => b.id} loading={q.isPending} error={q.isError} onRetry={() => void q.refetch()} onRowClick={(b) => nav(`/bookings/${b.id}`)} empty={{ title: 'No bookings yet', description: 'This customer has not booked a service.' }} caption="Customer bookings" /><TablePagination page={page} total={q.data?.total} onPageChange={setPage} /></>;
}
function CustomerOrders({ id }: { id: string }) {
  const nav = useNavigate();
  const { page, setPage } = usePage();
  const q = useQuery({ queryKey: ['admin', 'customers', id, 'orders', page], queryFn: () => api.admin.customers.orders(id, { page, pageSize: DEFAULT_PAGE_SIZE }) });
  const cols: Column<Order>[] = [
    { key: 'ref', header: 'Order', cell: (o) => <span className="font-medium">{o.reference}</span> },
    { key: 'items', header: 'Items', cell: (o) => `${o.items.length} item${o.items.length === 1 ? '' : 's'}` },
    { key: 'when', header: 'Placed', cell: (o) => formatDateTime(o.createdAt) },
    { key: 'status', header: 'Status', cell: (o) => <StatusBadge status={o.status} size="sm" /> },
    { key: 'total', header: 'Total', align: 'right', cell: (o) => formatMoney(o.total) },
  ];
  return <><DataTable columns={cols} rows={q.data?.items} rowKey={(o) => o.id} loading={q.isPending} error={q.isError} onRetry={() => void q.refetch()} onRowClick={(o) => nav(`/orders/${o.id}`)} empty={{ title: 'No orders yet', description: 'Product orders from the shop will show here.' }} caption="Customer orders" /><TablePagination page={page} total={q.data?.total} onPageChange={setPage} /></>;
}
function CustomerPayments({ id }: { id: string }) {
  const { page, setPage } = usePage();
  const q = useQuery({ queryKey: ['admin', 'customers', id, 'transactions', page], queryFn: () => api.admin.customers.transactions(id, { page, pageSize: DEFAULT_PAGE_SIZE }) });
  const cols: Column<Transaction>[] = [
    { key: 'ref', header: 'Reference', cell: (t) => <span className="font-medium">{t.reference}</span> },
    { key: 'type', header: 'Type', cell: (t) => <Badge tone={t.type === 'REFUND' ? 'warning' : 'neutral'} size="sm">{titleCase(t.type)}</Badge> },
    { key: 'method', header: 'Method', hideBelow: 'md', cell: (t) => titleCase(t.method) },
    { key: 'when', header: 'Date', cell: (t) => formatDateTime(t.createdAt) },
    { key: 'status', header: 'Status', cell: (t) => <StatusBadge status={t.status} size="sm" /> },
    { key: 'amount', header: 'Amount', align: 'right', cell: (t) => formatMoney(t.amount) },
  ];
  return <><DataTable columns={cols} rows={q.data?.items} rowKey={(t) => t.id} loading={q.isPending} error={q.isError} onRetry={() => void q.refetch()} empty={{ title: 'No payments yet' }} caption="Customer payments" /><TablePagination page={page} total={q.data?.total} onPageChange={setPage} /></>;
}
function CustomerTickets({ id }: { id: string }) {
  const nav = useNavigate();
  const q = useQuery({ queryKey: ['admin', 'customers', id, 'tickets'], queryFn: () => api.admin.customers.tickets(id) });
  if (q.isPending) return <div className="flex flex-col gap-2">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-16 w-full" />)}</div>;
  if (q.isError) return <ErrorState compact onRetry={() => void q.refetch()} />;
  if (!q.data.length) return <Card><EmptyState compact title="No support tickets" description="This customer has not contacted support." /></Card>;
  return (
    <ul className="flex flex-col gap-2">
      {q.data.map((t) => (
        <li key={t.id}><button type="button" onClick={() => nav(`/support?q=${encodeURIComponent(t.subject)}`)} className="flex w-full items-center justify-between gap-3 rounded-[var(--radius-lg)] border border-border bg-surface p-4 text-left hover:bg-surface-sunken">
          <div className="min-w-0"><p className="truncate font-medium">{t.subject}</p><p className="text-xs text-muted">{t.messages.length} messages · updated {formatDateTime(t.updatedAt)}</p></div>
          <div className="flex items-center gap-2"><Badge tone={t.priority === 'HIGH' ? 'danger' : t.priority === 'MEDIUM' ? 'warning' : 'neutral'} size="sm">{titleCase(t.priority)}</Badge><Badge tone={t.status === 'OPEN' ? 'info' : t.status === 'RESOLVED' ? 'success' : 'neutral'} size="sm">{titleCase(t.status)}</Badge></div>
        </button></li>
      ))}
    </ul>
  );
}
