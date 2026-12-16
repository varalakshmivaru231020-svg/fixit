import { Link, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { CalendarPlus, CheckCircle2, KeyRound } from 'lucide-react';
import { Button, Card, ErrorState, KeyValue, Skeleton, StatusBadge, formatDateTime, formatMoney } from '@fixit/ui';
import { api } from '@/lib/api';
import { useDocumentTitle } from '@/lib/useDocumentTitle';
import { downloadText, icsForBooking } from '@/lib/utils';
import { Page } from '@/components/Container';

export default function BookingConfirmedPage() {
  useDocumentTitle('Booking confirmed');
  const { id = '' } = useParams();
  const q = useQuery({ queryKey: ['customer', 'bookings', id], queryFn: () => api.bookings.get(id) });
  if (q.isPending) return <Page><Skeleton className="mx-auto h-96 max-w-2xl" /></Page>;
  if (q.isError) return <Page><ErrorState onRetry={() => void q.refetch()} /></Page>;
  const b = q.data;
  return (
    <Page>
      <div className="mx-auto max-w-2xl">
        <div className="text-center">
          <CheckCircle2 className="mx-auto h-14 w-14 text-success" aria-hidden />
          <h1 className="mt-4 font-display text-2xl font-bold md:text-3xl">Booking confirmed</h1>
          <p className="mt-2 text-muted">Reference <span className="font-mono font-semibold text-text">{b.reference}</span>. We have sent the details by SMS{b.customer ? '' : ''}.</p>
          <div className="mt-3"><StatusBadge status={b.status} /></div>
        </div>
        <Card className="mt-6 flex flex-col gap-5">
          <KeyValue columns={2} items={[
            { label: 'Service', value: b.items.map((i) => `${i.serviceName} × ${i.quantity}`).join(', ') },
            { label: 'When', value: formatDateTime(b.scheduledStart) },
            { label: 'Address', value: `${b.address.line1}, ${b.address.area}, ${b.address.city}` },
            { label: 'Amount', value: `${formatMoney(b.breakdown.total)} · ${b.paymentStatus === 'PAY_AFTER_SERVICE' ? 'pay after service' : b.paymentStatus.toLowerCase()}` },
          ]} />
          {b.startOtp && <div className="flex items-start gap-3 rounded-[var(--radius-md)] bg-accent-soft p-4 text-sm"><KeyRound className="mt-0.5 h-5 w-5 shrink-0 text-warning-text" aria-hidden /><p><span className="font-semibold">Your start OTP is {b.startOtp}.</span> Share it with the technician only when they arrive. It also appears on the booking page.</p></div>}
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button variant="outline" leftIcon={<CalendarPlus className="h-4 w-4" aria-hidden />} onClick={() => downloadText(`fixit-${b.reference}.ics`, icsForBooking(b), 'text/calendar')}>Add to calendar</Button>
            <Link to={`/bookings/${b.id}`} className="inline-flex h-11 items-center justify-center rounded-[var(--radius-md)] bg-primary px-4 text-sm font-medium text-on-primary hover:bg-primary-hover">View booking</Link>
            <Link to="/" className="inline-flex h-11 items-center justify-center rounded-[var(--radius-md)] px-4 text-sm font-medium text-text hover:bg-surface-sunken">Back to home</Link>
          </div>
        </Card>
        <section aria-labelledby="next" className="mt-6">
          <h2 id="next" className="font-display text-lg font-semibold">What happens next</h2>
          <ol className="mt-3 flex flex-col gap-3 text-sm">
            {['We assign a verified technician and notify you.', 'On the day, track them live from the booking page.', 'Share your start OTP when they arrive. Approve any extra work before it begins.', 'Pay (if not already paid) and rate your experience.'].map((t, i) => <li key={t} className="flex gap-3"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-secondary-soft text-xs font-bold text-primary">{i + 1}</span>{t}</li>)}
          </ol>
        </section>
      </div>
    </Page>
  );
}
