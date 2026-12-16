import { Link, useNavigate, useSearchParams } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { CalendarCheck, ChevronRight } from 'lucide-react';
import type { Booking } from '@fixit/api-client';
import { Avatar, Button, Card, EmptyState, ErrorState, Pagination, SkeletonCard, StatusBadge, Tabs, formatDateTime, formatMoney } from '@fixit/ui';
import { api } from '@/lib/api';
import { useDocumentTitle } from '@/lib/useDocumentTitle';
import { Page } from '@/components/Container';

export default function BookingsPage() {
  useDocumentTitle('My bookings');
  const [sp, setSp] = useSearchParams();
  const tab = (sp.get('tab') === 'past' ? 'past' : 'upcoming') as 'upcoming' | 'past';
  const page = Number(sp.get('page') ?? 1);
  const navigate = useNavigate();
  const q = useQuery({ queryKey: ['customer', 'bookings', { status: tab, page }], queryFn: () => api.bookings.list({ status: tab, page, pageSize: 10, sort: tab === 'past' ? 'scheduledStart:desc' : 'scheduledStart:asc' }), placeholderData: keepPreviousData });
  const setTab = (v: string) => { const n = new URLSearchParams(); n.set('tab', v); setSp(n); };
  return (
    <Page title="My bookings" action={<Button variant="accent" onClick={() => navigate('/services')}>Book a service</Button>}>
      <Tabs aria-label="Booking filters" items={[{ value: 'upcoming', label: 'Upcoming' }, { value: 'past', label: 'Past' }]} value={tab} onValueChange={setTab} className="mb-5" />
      {q.isPending ? <div className="grid gap-4 md:grid-cols-2">{Array.from({ length: 4 }).map((_, i) => <SkeletonCard key={i} className="h-40" />)}</div>
        : q.isError ? <ErrorState onRetry={() => void q.refetch()} />
        : q.data.items.length === 0 ? <EmptyState icon={<CalendarCheck className="h-7 w-7" aria-hidden />} title={tab === 'upcoming' ? 'No upcoming bookings' : 'No past bookings yet'} description={tab === 'upcoming' ? 'Book your first service and it will show up here.' : 'Completed and cancelled bookings appear here.'} action={<Button onClick={() => navigate('/services')}>Browse services</Button>} />
        : (
          <>
            <ul className="grid gap-4 md:grid-cols-2" aria-busy={q.isPlaceholderData}>{q.data.items.map((b) => <li key={b.id}><BookingCard b={b} /></li>)}</ul>
            <Pagination page={q.data.page} pageSize={q.data.pageSize} total={q.data.total} onPageChange={(p) => { const n = new URLSearchParams(sp); n.set('page', String(p)); setSp(n); }} className="mt-6" />
          </>
        )}
    </Page>
  );
}

function BookingCard({ b }: { b: Booking }) {
  return (
    <Card as="article" className="flex flex-col gap-3 p-4 transition-shadow hover:shadow-md">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0"><p className="font-mono text-xs text-muted">{b.reference}</p><h2 className="truncate font-display text-base font-semibold">{b.items.map((i) => i.serviceName).join(', ')}</h2></div>
        <StatusBadge status={b.status} />
      </div>
      <dl className="grid grid-cols-2 gap-2 text-sm">
        <div><dt className="text-muted">When</dt><dd className="font-medium">{formatDateTime(b.scheduledStart)}</dd></div>
        <div><dt className="text-muted">Amount</dt><dd className="font-medium">{formatMoney(b.breakdown.total)}</dd></div>
      </dl>
      <div className="flex items-center justify-between gap-3 border-t border-border pt-3">
        {b.technician ? <div className="flex items-center gap-2 text-sm"><Avatar name={b.technician.name} src={b.technician.avatarUrl} size="sm" /><span className="truncate">{b.technician.name}</span></div> : <span className="text-sm text-muted">Technician to be assigned</span>}
        <Link to={`/bookings/${b.id}`} className="inline-flex min-h-[44px] items-center gap-1 text-sm font-medium text-link hover:underline" aria-label={`View booking ${b.reference}`}>View<ChevronRight className="h-4 w-4" aria-hidden /></Link>
      </div>
    </Card>
  );
}
