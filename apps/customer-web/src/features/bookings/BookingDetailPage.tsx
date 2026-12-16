import * as React from 'react';
import { useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarClock, Download, KeyRound, Navigation, Phone, Star, XCircle } from 'lucide-react';
import type { Booking, BookingStatus } from '@fixit/api-client';
import { Avatar, Badge, Button, Card, CardHeader, ErrorState, InlineAlert, KeyValue, Rating, Skeleton, StatusBadge, Timeline, cn, customerActions, formatDateTime, formatMoney, formatRelative, maskPhone, statusMeta, useToast } from '@fixit/ui';
import { api } from '@/lib/api';
import { useDocumentTitle } from '@/lib/useDocumentTitle';
import { errorMessage } from '@/lib/utils';
import { Page } from '@/components/Container';
import { PriceBreakdownLines } from '@/components/PriceBreakdownCard';
import { MapPlaceholder } from '@/components/MapPlaceholder';
import { MockGatewaySheet } from '@/components/MockGatewaySheet';
import { CancelBookingDialog, RateDialog, RescheduleDialog } from './modals';

const FLOW: BookingStatus[] = ['CONFIRMED', 'TECHNICIAN_ASSIGNED', 'ON_THE_WAY', 'ARRIVED', 'IN_PROGRESS', 'COMPLETED'];
const RANK: Record<BookingStatus, number> = { PENDING: 0, CONFIRMED: 1, TECHNICIAN_ASSIGNED: 2, TECHNICIAN_ACCEPTED: 2, ON_THE_WAY: 3, ARRIVED: 4, IN_PROGRESS: 5, COMPLETED: 6, CANCELLED: -1, REFUND_PENDING: -1, REFUNDED: -1 };
const LIVE: BookingStatus[] = ['TECHNICIAN_ASSIGNED', 'TECHNICIAN_ACCEPTED', 'ON_THE_WAY', 'ARRIVED', 'IN_PROGRESS'];

export default function BookingDetailPage() {
  const { id = '' } = useParams();
  const q = useQuery({ queryKey: ['customer', 'bookings', id], queryFn: () => api.bookings.get(id), refetchInterval: (query) => (query.state.data && LIVE.includes(query.state.data.status) ? 30_000 : false) });
  useDocumentTitle(q.data ? `Booking ${q.data.reference}` : 'Booking');
  if (q.isPending) return <Page><div className="grid gap-6 lg:grid-cols-[1fr_360px]"><div className="flex flex-col gap-4"><Skeleton className="h-10 w-1/2" /><Skeleton className="h-24" /><Skeleton className="h-48" /></div><Skeleton className="h-64" /></div></Page>;
  if (q.isError) return <Page><ErrorState title="Could not load this booking" onRetry={() => void q.refetch()} /></Page>;
  return <Detail b={q.data} />;
}

function Detail({ b }: { b: Booking }) {
  const [dlg, setDlg] = React.useState<null | 'cancel' | 'reschedule' | 'rate'>(null);
  const actions = customerActions[b.status];
  const qc = useQueryClient(); const toast = useToast();
  const invoice = useMutation({ mutationFn: () => api.bookings.invoice(b.id), onSuccess: (r) => window.open(r.url, '_blank', 'noopener'), onError: (e) => toast.error('Invoice not ready', errorMessage(e)) });
  const extra = useMutation({ mutationFn: (approve: boolean) => api.bookings.approveExtraWork(b.id, approve), onSuccess: (nb, approve) => { qc.setQueryData(['customer', 'bookings', b.id], nb); toast.success(approve ? 'Extra work approved' : 'Extra work declined'); }, onError: (e) => toast.error('Could not update', errorMessage(e)) });
  const pendingExtra = b.extraWork?.filter((w) => !w.approvedByCustomer) ?? [];
  const cancelled = RANK[b.status] < 0;
  const showOtp = !!b.startOtp && RANK[b.status] >= RANK.TECHNICIAN_ACCEPTED && RANK[b.status] < RANK.IN_PROGRESS && !cancelled;
  const canRate = b.status === 'COMPLETED' && !b.review;

  return (
    <Page title={<span className="flex flex-wrap items-center gap-3">Booking <span className="font-mono text-xl text-muted">{b.reference}</span><StatusBadge status={b.status} /></span>} description={`Placed ${formatRelative(b.createdAt)} · ${formatDateTime(b.scheduledStart)}`}
      action={<>
        {actions.includes('reschedule') && <Button variant="outline" leftIcon={<CalendarClock className="h-4 w-4" aria-hidden />} onClick={() => setDlg('reschedule')}>Reschedule</Button>}
        {actions.includes('cancel') && <Button variant="outline" className="text-danger-text" leftIcon={<XCircle className="h-4 w-4" aria-hidden />} onClick={() => setDlg('cancel')}>Cancel</Button>}
        {actions.includes('invoice') && <Button variant="outline" leftIcon={<Download className="h-4 w-4" aria-hidden />} loading={invoice.isPending} onClick={() => invoice.mutate()}>Invoice</Button>}
        {canRate && <Button variant="accent" leftIcon={<Star className="h-4 w-4" aria-hidden />} onClick={() => setDlg('rate')}>Rate service</Button>}
      </>}>
      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="flex flex-col gap-6">
          {!cancelled ? <StatusSteps status={b.status} /> : <InlineAlert tone={b.status === 'REFUNDED' ? 'info' : 'danger'} title={statusMeta[b.status]?.label}>{b.cancellationReason ? `Reason: ${b.cancellationReason}` : 'This booking is no longer active.'}{b.status === 'REFUND_PENDING' && ' Your refund is being processed and usually lands in 5–7 working days.'}</InlineAlert>}

          {pendingExtra.length > 0 && (
            <InlineAlert tone="warning" title="Extra work needs your approval">
              <ul className="mt-1 flex flex-col gap-1">{pendingExtra.map((w) => <li key={w.label} className="flex justify-between"><span>{w.label}</span><span className="font-semibold">{formatMoney(w.amount)}</span></li>)}</ul>
              <div className="mt-3 flex gap-2"><Button size="sm" loading={extra.isPending && extra.variables === true} onClick={() => extra.mutate(true)}>Approve</Button><Button size="sm" variant="outline" loading={extra.isPending && extra.variables === false} onClick={() => extra.mutate(false)}>Decline</Button></div>
            </InlineAlert>
          )}

          {showOtp && (
            <Card className="flex items-center gap-4 border-accent/50 bg-accent-soft">
              <KeyRound className="h-8 w-8 shrink-0 text-warning-text" aria-hidden />
              <div><p className="text-sm font-semibold">Start OTP</p><p className="font-display text-3xl font-extrabold tracking-[0.3em]" aria-label={`Start OTP ${b.startOtp!.split('').join(' ')}`}>{b.startOtp}</p><p className="text-xs text-muted">Share only when the technician is at your door. Work starts after they enter it.</p></div>
            </Card>
          )}

          {b.technician ? (
            <Card>
              <CardHeader title="Your technician" />
              <div className="flex flex-wrap items-center gap-4">
                <Avatar name={b.technician.name} src={b.technician.avatarUrl} size="lg" />
                <div className="min-w-0 flex-1"><p className="font-semibold">{b.technician.name}</p><Rating value={b.technician.rating} /><p className="text-sm text-muted">{maskPhone(b.technician.phone)}</p></div>
                {LIVE.includes(b.status) && <a href={`tel:${b.technician.phone}`} className="inline-flex h-11 items-center gap-2 rounded-[var(--radius-md)] border border-border-strong px-4 text-sm font-medium hover:bg-surface-sunken" aria-label={`Call ${b.technician.name}`}><Phone className="h-4 w-4" aria-hidden />Call</a>}
              </div>
            </Card>
          ) : !cancelled && RANK[b.status] < RANK.TECHNICIAN_ASSIGNED ? <InlineAlert tone="info">We are assigning a verified technician. You will get an SMS with their details.</InlineAlert> : null}

          {b.status === 'ON_THE_WAY' && <TrackingCard bookingId={b.id} address={b.address} />}

          <Card>
            <CardHeader title="Service details" />
            <ul className="flex flex-col divide-y divide-border">{b.items.map((i) => <li key={i.serviceId} className="flex justify-between gap-3 py-2 text-sm"><span>{i.serviceName} × {i.quantity}{i.optionNames.length > 0 && <span className="block text-xs text-muted">{i.optionNames.join(', ')}</span>}</span><span className="font-medium">{formatMoney(i.unitPrice * i.quantity)}</span></li>)}</ul>
            <KeyValue className="mt-4" columns={2} items={[
              { label: 'Scheduled', value: `${formatDateTime(b.scheduledStart)} – ${new Date(b.scheduledEnd).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}` },
              { label: 'Address', value: `${b.address.line1}${b.address.line2 ? `, ${b.address.line2}` : ''}, ${b.address.area}, ${b.address.city} ${b.address.pincode}` },
              { label: 'Contact', value: `${b.address.contactName} · ${b.address.contactPhone}` },
              { label: 'Instructions', value: b.instructions || '—' },
            ]} />
          </Card>

          {b.review && <Card><CardHeader title="Your review" /><Rating value={b.review.rating} size="md" />{b.review.comment && <p className="mt-2 text-sm">{b.review.comment}</p>}{b.review.reply && <p className="mt-2 rounded-[var(--radius-md)] bg-surface-sunken p-3 text-sm text-muted"><span className="font-medium text-text">FixiT replied:</span> {b.review.reply}</p>}</Card>}

          <Card><CardHeader title="Timeline" /><Timeline events={[...b.timeline].sort((a, z) => +new Date(z.at) - +new Date(a.at)).map((e) => ({ title: e.title, at: formatDateTime(e.at), by: e.actor.name, note: e.note, tone: e.status === 'CANCELLED' ? 'danger' : e.status === 'COMPLETED' ? 'success' : e.status === 'PAYMENT' ? 'info' : 'neutral' }))} /></Card>
        </div>

        <aside className="flex flex-col gap-6 lg:sticky lg:top-24 lg:self-start">
          <Card>
            <CardHeader title="Payment" action={<Badge tone={statusMeta[b.paymentStatus]?.tone}>{statusMeta[b.paymentStatus]?.label ?? b.paymentStatus}</Badge>} />
            <PriceBreakdownLines b={b.breakdown} />
            <p className="mt-2 text-sm text-muted">Method: {b.paymentMethod.replace(/_/g, ' ').toLowerCase()}</p>
            {b.paymentStatus === 'FAILED' && <RetryPayment bookingId={b.id} />}
            {(b.invoiceUrl || actions.includes('invoice')) && <Button variant="outline" fullWidth className="mt-3" leftIcon={<Download className="h-4 w-4" aria-hidden />} loading={invoice.isPending} onClick={() => invoice.mutate()}>Download invoice</Button>}
          </Card>
          {(b.canCancelUntil || b.canRescheduleUntil) && !cancelled && RANK[b.status] < RANK.ON_THE_WAY && (
            <Card className="text-sm text-muted">
              {b.canCancelUntil && <p>Free cancellation until <span className="font-medium text-text">{formatDateTime(b.canCancelUntil)}</span>.</p>}
              {b.canRescheduleUntil && <p className="mt-1">Reschedule until <span className="font-medium text-text">{formatDateTime(b.canRescheduleUntil)}</span>.</p>}
            </Card>
          )}
        </aside>
      </div>
      <CancelBookingDialog booking={b} open={dlg === 'cancel'} onOpenChange={(o) => setDlg(o ? 'cancel' : null)} />
      <RescheduleDialog booking={b} open={dlg === 'reschedule'} onOpenChange={(o) => setDlg(o ? 'reschedule' : null)} />
      <RateDialog booking={b} open={dlg === 'rate'} onOpenChange={(o) => setDlg(o ? 'rate' : null)} />
    </Page>
  );
}

function StatusSteps({ status }: { status: BookingStatus }) {
  const rank = RANK[status];
  return (
    <ol aria-label="Booking progress" className="grid grid-cols-3 gap-2 sm:grid-cols-6">
      {FLOW.map((s) => { const r = RANK[s]; const done = rank > r || status === 'COMPLETED'; const active = rank === r || (s === 'TECHNICIAN_ASSIGNED' && status === 'TECHNICIAN_ACCEPTED'); return (
        <li key={s} aria-current={active ? 'step' : undefined} className="flex flex-col gap-1.5">
          <span aria-hidden className={cn('h-1.5 rounded-full', done ? 'bg-success' : active ? 'bg-primary' : 'bg-border')} />
          <span className={cn('text-xs', active ? 'font-semibold text-text' : done ? 'text-success-text' : 'text-muted')}>{statusMeta[s]?.label}</span>
        </li>
      ); })}
    </ol>
  );
}

function TrackingCard({ bookingId, address }: { bookingId: string; address: Booking['address'] }) {
  const q = useQuery({ queryKey: ['customer', 'bookings', bookingId, 'location'], queryFn: () => api.bookings.technicianLocation(bookingId), refetchInterval: 15_000 });
  return (
    <Card>
      <CardHeader title="Live tracking" description={q.data ? `Updated ${formatRelative(q.data.updatedAt)}` : 'Refreshes every 15 seconds'} action={q.data?.etaMinutes !== undefined && <Badge tone="purple" dot>ETA {q.data.etaMinutes} min</Badge>} />
      {q.isError ? <ErrorState compact title="Location unavailable" description="The technician's phone may be offline. We will keep trying." onRetry={() => void q.refetch()} />
        : <MapPlaceholder lat={q.data?.lat} lng={q.data?.lng} label={`technician heading to ${address.area}`} />}
      <p className="mt-3 inline-flex items-center gap-1.5 text-sm text-muted"><Navigation className="h-4 w-4" aria-hidden />Heading to {address.line1}, {address.area}</p>
    </Card>
  );
}

function RetryPayment({ bookingId }: { bookingId: string }) {
  const [payment, setPayment] = React.useState<{ gatewayOrderId: string; amount: number; key: string } | null>(null);
  const qc = useQueryClient(); const toast = useToast();
  const retry = useMutation({ mutationFn: () => api.payments.retry(bookingId), onSuccess: setPayment, onError: (e) => toast.error('Could not restart payment', errorMessage(e)) });
  return (
    <>
      <Button variant="accent" fullWidth className="mt-3" loading={retry.isPending} onClick={() => retry.mutate()}>Retry payment</Button>
      {payment && <MockGatewaySheet open={!!payment} onOpenChange={(o) => { if (!o) setPayment(null); }} payment={payment} bookingId={bookingId} onPaid={() => { toast.success('Payment received'); void qc.invalidateQueries({ queryKey: ['customer', 'bookings', bookingId] }); }} onFailed={(m) => toast.error('Payment failed', m)} />}
    </>
  );
}
