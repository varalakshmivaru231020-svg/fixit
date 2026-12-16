import * as React from 'react';
import { useNavigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { CalendarCheck, IndianRupee, Wrench, AlertTriangle, ArrowRight, Users, Package } from 'lucide-react';
import type { Booking, Technician } from '@fixit/api-client';
import { Button, Card, CardHeader, DataTable, Stat, StatusBadge, Tabs, Avatar, Badge, formatDateTime, formatMoney, formatRelative, Skeleton, EmptyState, ErrorState, type Column } from '@fixit/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-store';
import { defaultRange, titleCase } from '@/lib/utils';
import { PageHeader } from '@/components/PageHeader';
import { SeriesChart, BarList, type ChartKind } from '@/components/Charts';
import { DateRange } from '@/components/Filters';
import { PersonCell } from '@/components/Entity';
import { AssignmentDrawer } from '@/features/bookings/AssignmentDrawer';

type Range = 'daily' | 'weekly' | 'monthly';

export default function DashboardPage() {
  const nav = useNavigate();
  const { can, user } = useAuth();
  const [range, setRange] = React.useState<Range>('daily');
  const [dates, setDates] = React.useState(defaultRange(30));
  const [kind, setKind] = React.useState<ChartKind>('area');
  const [assignFor, setAssignFor] = React.useState<string | null>(null);

  const metrics = useQuery({ queryKey: ['admin', 'dashboard', 'metrics'], queryFn: () => api.admin.dashboard.metrics(), refetchInterval: 60_000 });
  const bookings = useQuery({ queryKey: ['admin', 'dashboard', 'series', 'bookings', range, dates], queryFn: () => api.admin.dashboard.bookingsSeries(range, dates.from, dates.to) });
  const revenue = useQuery({ queryKey: ['admin', 'dashboard', 'series', 'revenue', range, dates], queryFn: () => api.admin.dashboard.revenueSeries(range, dates.from, dates.to) });
  const cats = useQuery({ queryKey: ['admin', 'dashboard', 'categories', dates], queryFn: () => api.admin.dashboard.categoryPerformance(dates.from, dates.to) });
  const payments = useQuery({ queryKey: ['admin', 'dashboard', 'payments', dates], queryFn: () => api.admin.dashboard.paymentStats(dates.from, dates.to) });
  const recent = useQuery({ queryKey: ['admin', 'dashboard', 'recent-bookings'], queryFn: () => api.admin.dashboard.recentBookings() });
  const approvals = useQuery({ queryKey: ['admin', 'dashboard', 'pending-approvals'], queryFn: () => api.admin.dashboard.pendingApprovals() });
  const unassigned = useQuery({ queryKey: ['admin', 'bookings', 'list', { status: 'unassigned', dashboard: true }], queryFn: () => api.admin.bookings.list({ status: 'unassigned', pageSize: 5, sort: 'scheduledStart:asc' }) });

  const m = metrics.data;
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  const recentCols: Column<Booking>[] = [
    { key: 'reference', header: 'Reference', cell: (b) => <span className="font-medium">{b.reference}</span> },
    { key: 'customer', header: 'Customer', cell: (b) => <PersonCell name={b.customer.name} avatarUrl={b.customer.avatarUrl} /> },
    { key: 'service', header: 'Service', hideBelow: 'lg', cell: (b) => <span className="block max-w-[200px] truncate">{b.items.map((i) => i.serviceName).join(', ')}</span> },
    { key: 'when', header: 'Scheduled', cell: (b) => <span className="whitespace-nowrap">{formatDateTime(b.scheduledStart)}</span> },
    { key: 'status', header: 'Status', cell: (b) => <StatusBadge status={b.status} size="sm" /> },
    { key: 'total', header: 'Total', align: 'right', cell: (b) => formatMoney(b.breakdown.total) },
  ];

  return (
    <>
      <PageHeader title={`${greeting}, ${user?.name.split(' ')[0] ?? 'there'}`} description="Here is what is happening across FixiT today." />
      {metrics.isError ? <ErrorState compact onRetry={() => void metrics.refetch()} /> : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Stat label="Bookings today" value={m?.bookingsToday ?? 0} delta={m?.bookingsTodayDelta} deltaLabel="vs yesterday" icon={<CalendarCheck className="h-5 w-5" />} loading={metrics.isPending} onClick={() => nav('/bookings')} />
          <Stat label="Revenue today" value={formatMoney(m?.revenueToday ?? 0)} hint={`Commission ${formatMoney(m?.commissionToday ?? 0)}`} icon={<IndianRupee className="h-5 w-5" />} loading={metrics.isPending} onClick={() => nav('/payments')} />
          <Stat label="Technicians online" value={<>{m?.onlineTechnicians ?? 0} <span className="text-base font-medium text-muted">of {m?.activeTechnicians ?? 0}</span></>} hint={`${m?.pendingApprovals ?? 0} awaiting approval`} icon={<Wrench className="h-5 w-5" />} loading={metrics.isPending} onClick={() => nav('/technicians?online=true')} />
          <div className="relative">
            <Stat label="Unassigned bookings" value={m?.unassignedBookings ?? 0} hint={m?.unassignedBookings ? 'Needs a technician' : 'All bookings covered'} icon={<AlertTriangle className="h-5 w-5" />} loading={metrics.isPending} className={m?.unassignedBookings ? 'border-warning/50 pb-14' : 'pb-14'} />
            <Button size="sm" variant={m?.unassignedBookings ? 'accent' : 'outline'} className="absolute bottom-4 left-5" onClick={() => nav('/bookings?status=unassigned')} rightIcon={<ArrowRight className="h-4 w-4" />}>Assign now</Button>
          </div>
        </div>
      )}

      <Card className="mt-6">
        <CardHeader title="Bookings & revenue" description="Trend over the selected period"
          action={<div className="flex flex-wrap items-end gap-3">
            <Tabs variant="pills" aria-label="Granularity" value={range} onValueChange={(v) => setRange(v as Range)} items={[{ value: 'daily', label: 'Daily' }, { value: 'weekly', label: 'Weekly' }, { value: 'monthly', label: 'Monthly' }]} />
            <Tabs variant="pills" aria-label="Chart type" value={kind} onValueChange={(v) => setKind(v as ChartKind)} items={[{ value: 'area', label: 'Area' }, { value: 'line', label: 'Line' }, { value: 'bar', label: 'Bar' }]} />
            <DateRange from={dates.from} to={dates.to} onChange={setDates} />
          </div>} />
        <div className="grid gap-6 lg:grid-cols-2">
          <div><p className="mb-2 text-sm font-medium text-muted">Bookings</p><SeriesChart data={bookings.data} kind={kind} loading={bookings.isPending} error={bookings.isError} onRetry={() => void bookings.refetch()} label="Bookings" secondaryLabel="Completed" /></div>
          <div><p className="mb-2 text-sm font-medium text-muted">Revenue</p><SeriesChart data={revenue.data} kind={kind} money loading={revenue.isPending} error={revenue.isError} onRetry={() => void revenue.refetch()} label="Revenue" secondaryLabel="Commission" /></div>
        </div>
      </Card>

      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader title="Bookings by service" description="Category performance" action={can('reports:view') && <Button variant="link" size="sm" onClick={() => nav('/reports?type=services')}>Report</Button>} />
          {cats.isError ? <ErrorState compact onRetry={() => void cats.refetch()} /> : <BarList loading={cats.isPending} items={cats.data?.slice().sort((a, b) => b.bookings - a.bookings).slice(0, 7).map((c) => ({ key: c.categoryId, label: c.name, value: c.bookings, display: `${c.bookings} bookings`, sub: `${Math.round(c.completionRate)}% completed` }))} />}
        </Card>
        <Card>
          <CardHeader title="Payment methods" description="Share of collected amount" />
          {payments.isError ? <ErrorState compact onRetry={() => void payments.refetch()} /> : <BarList loading={payments.isPending} items={payments.data?.slice().sort((a, b) => b.amount - a.amount).map((p) => ({ key: p.method, label: titleCase(p.method), value: p.amount, display: formatMoney(p.amount), sub: `${p.count} txns` }))} />}
        </Card>
        <Card>
          <CardHeader title="Technician approvals" description={`${m?.pendingApprovals ?? approvals.data?.length ?? 0} waiting for KYC review`} action={<Button variant="link" size="sm" onClick={() => nav('/technicians?kycStatus=SUBMITTED')}>View all</Button>} />
          <ApprovalsList q={approvals} onReview={(t) => nav(`/technicians/${t.id}?tab=kyc`)} />
        </Card>
      </div>

      <div className="mt-6 grid gap-4 xl:grid-cols-3">
        <Card padded={false} className="xl:col-span-2">
          <CardHeader className="px-5 pt-5" title="Recent bookings" action={<Button variant="link" size="sm" onClick={() => nav('/bookings')}>All bookings</Button>} />
          <div className="-m-px"><DataTable dense columns={recentCols} rows={recent.data} rowKey={(b) => b.id} loading={recent.isPending} error={recent.isError} onRetry={() => void recent.refetch()} onRowClick={(b) => nav(`/bookings/${b.id}`)} empty={{ title: 'No bookings yet today', description: 'New bookings will show up here as customers book.' }} caption="Recent bookings" /></div>
        </Card>
        <Card>
          <CardHeader title="Unassigned bookings" description="Quick-assign a technician" action={<Button variant="link" size="sm" onClick={() => nav('/bookings?status=unassigned')}>See all</Button>} />
          {unassigned.isPending ? <div className="flex flex-col gap-2">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-14 w-full" />)}</div> : unassigned.isError ? <ErrorState compact onRetry={() => void unassigned.refetch()} /> : !unassigned.data?.items.length ? <EmptyState compact title="Every booking has a technician" description="Nice work." /> : (
            <ul className="flex flex-col divide-y divide-border">
              {unassigned.data.items.map((b) => (
                <li key={b.id} className="flex items-center justify-between gap-3 py-2.5">
                  <button type="button" onClick={() => nav(`/bookings/${b.id}`)} className="min-w-0 text-left hover:underline"><span className="block truncate text-sm font-medium">{b.items[0]?.serviceName ?? b.reference}</span><span className="block text-xs text-muted">{b.reference} · {formatDateTime(b.scheduledStart)} · {b.address.area}</span></button>
                  {can('bookings:edit') && <Button size="sm" onClick={() => setAssignFor(b.id)}>Assign</Button>}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {m && (
        <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Stat label="Customers" value={m.customers.toLocaleString('en-IN')} icon={<Users className="h-5 w-5" />} onClick={() => nav('/customers')} />
          <Stat label="Revenue this month" value={formatMoney(m.revenueMonth)} hint={`Technician earnings ${formatMoney(m.technicianEarningsMonth)}`} />
          <Stat label="Pending payouts" value={formatMoney(m.pendingPayouts)} hint={`${m.pendingPayoutCount} requests`} onClick={can('payouts:view') ? () => nav('/payouts?status=PENDING') : undefined} />
          <Stat label="Orders today" value={m.ordersToday} hint={`${m.lowStockProducts} products low on stock`} icon={<Package className="h-5 w-5" />} onClick={can('orders:view') ? () => nav('/orders') : undefined} />
        </div>
      )}

      <AssignmentDrawer bookingId={assignFor} open={!!assignFor} onOpenChange={(o) => !o && setAssignFor(null)} />
    </>
  );
}

function ApprovalsList({ q, onReview }: { q: { data?: Technician[]; isPending: boolean; isError: boolean; refetch: () => unknown }; onReview: (t: Technician) => void }) {
  if (q.isPending) return <div className="flex flex-col gap-2">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-12 w-full" />)}</div>;
  if (q.isError) return <ErrorState compact onRetry={() => void q.refetch()} />;
  if (!q.data?.length) return <EmptyState compact title="No approvals waiting" description="New technician sign-ups will appear here." />;
  return (
    <ul className="flex flex-col divide-y divide-border">
      {q.data.slice(0, 6).map((t) => (
        <li key={t.id} className="flex items-center gap-3 py-2.5">
          <Avatar name={t.name} src={t.avatarUrl} size="sm" />
          <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{t.name}</p><p className="truncate text-xs text-muted">{t.skills.slice(0, 2).join(', ')} · {t.kycDocuments.length} docs · {formatRelative(t.joinedAt)}</p></div>
          <Badge tone={t.kycStatus === 'UNDER_REVIEW' ? 'warning' : 'info'} size="sm">{t.kycStatus === 'UNDER_REVIEW' ? 'In review' : 'New'}</Badge>
          <Button size="sm" variant="outline" onClick={() => onReview(t)}>Review</Button>
        </li>
      ))}
    </ul>
  );
}
