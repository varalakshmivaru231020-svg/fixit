import * as React from 'react';
import { Link, useParams } from 'react-router';
import { MoreHorizontal, UserPlus, CalendarClock, RefreshCw, XCircle, Receipt, StickyNote, FileText, MapPin, Phone, ExternalLink, Image as ImageIcon } from 'lucide-react';
import type { Booking } from '@fixit/api-client';
import { Button, Card, CardHeader, KeyValue, Menu, StatusBadge, Timeline, Avatar, Rating, formatDateTime, formatMoney, formatDate, SkeletonCard, EmptyState, useToast, Badge, type MenuItem } from '@fixit/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-store';
import { openUrl, errorMessage, mapsLink, titleCase } from '@/lib/utils';
import { PageHeader } from '@/components/PageHeader';
import { QueryState } from '@/components/QueryState';
import { useBooking } from './hooks';
import { AssignmentDrawer } from './AssignmentDrawer';
import { RescheduleModal, StatusModal, CancelModal, RefundModal, NoteModal } from './BookingDialogs';

type Dialog = 'assign' | 'reschedule' | 'status' | 'cancel' | 'refund' | 'note' | null;

export default function BookingDetailPage() {
  const { id } = useParams();
  const q = useBooking(id);
  return (
    <QueryState query={q} skeleton={<div className="grid gap-4 lg:grid-cols-3"><SkeletonCard className="lg:col-span-2" /><SkeletonCard /><SkeletonCard className="lg:col-span-2" /><SkeletonCard /></div>}>
      {(b) => <BookingDetail booking={b} />}
    </QueryState>
  );
}

export function PriceBreakdownView({ b }: { b: Booking['breakdown'] }) {
  const rows: [string, number][] = [['Subtotal', b.subtotal], ['Additional charges', b.additionalCharges], ['Visit fee', b.visitFee], ['Tax', b.tax]];
  return (
    <dl className="text-sm">
      {rows.filter(([, v]) => v !== 0).map(([k, v]) => <div key={k} className="flex justify-between py-1"><dt className="text-muted">{k}</dt><dd className="tabular-nums">{formatMoney(v)}</dd></div>)}
      {b.discount > 0 && <div className="flex justify-between py-1 text-success-text"><dt>Discount{b.couponCode && ` (${b.couponCode})`}</dt><dd className="tabular-nums">−{formatMoney(b.discount)}</dd></div>}
      <div className="mt-1 flex justify-between border-t border-border pt-2 text-base font-semibold"><dt>Total</dt><dd className="tabular-nums">{formatMoney(b.total)}</dd></div>
      {b.couponMessage && <p className="mt-1 text-xs text-muted">{b.couponMessage}</p>}
    </dl>
  );
}

function BookingDetail({ booking: b }: { booking: Booking }) {
  const { can } = useAuth();
  const toast = useToast();
  const [dialog, setDialog] = React.useState<Dialog>(null);
  const [busy, setBusy] = React.useState(false);
  const closed = ['COMPLETED', 'CANCELLED', 'REFUNDED'].includes(b.status);
  const invoice = async () => {
    setBusy(true);
    try { const { url } = await api.admin.bookings.invoice(b.id); openUrl(url); } catch (e) { toast.error('Could not open invoice', errorMessage(e)); } finally { setBusy(false); }
  };
  const edit = can('bookings:edit');
  const items: (MenuItem | 'separator')[] = [
    { label: b.technician ? 'Reassign technician' : 'Assign technician', icon: <UserPlus />, onSelect: () => setDialog('assign'), disabled: !edit || closed },
    { label: 'Reschedule', icon: <CalendarClock />, onSelect: () => setDialog('reschedule'), disabled: !edit || closed },
    { label: 'Update status', icon: <RefreshCw />, onSelect: () => setDialog('status'), disabled: !edit },
    { label: 'Add note', icon: <StickyNote />, onSelect: () => setDialog('note'), disabled: !edit },
    'separator',
    { label: 'Record refund', icon: <Receipt />, onSelect: () => setDialog('refund'), disabled: !can('payments:edit') || b.paymentStatus !== 'PAID' },
    { label: 'Download invoice', icon: <FileText />, onSelect: () => void invoice(), disabled: busy },
    'separator',
    { label: 'Cancel booking', icon: <XCircle />, destructive: true, onSelect: () => setDialog('cancel'), disabled: !edit || closed },
  ];
  const timeline = b.timeline.slice().sort((x, y) => +new Date(y.at) - +new Date(x.at)).map((e) => ({ title: e.title, at: formatDateTime(e.at), by: `${titleCase(e.actor.type)} · ${e.actor.name}`, note: e.note, tone: e.status === 'CANCELLED' ? 'danger' as const : e.status === 'COMPLETED' ? 'success' as const : e.status === 'NOTE' ? 'neutral' as const : 'info' as const }));
  const transactions = b.timeline.filter((e) => e.status === 'PAYMENT');
  const assignments = b.timeline.filter((e) => e.status === 'TECHNICIAN_ASSIGNED' || e.status === 'REASSIGNED');

  return (
    <>
      <PageHeader crumbs={[{ label: 'Bookings', to: '/bookings' }, { label: b.reference }]}
        title={<span className="flex flex-wrap items-center gap-3">{b.reference}<StatusBadge status={b.status} /><StatusBadge status={b.paymentStatus} size="sm" /></span>}
        description={`Created ${formatDateTime(b.createdAt)} · Scheduled ${formatDateTime(b.scheduledStart)}`}
        actions={<>
          {edit && !b.technician && !closed && <Button leftIcon={<UserPlus className="h-4 w-4" />} onClick={() => setDialog('assign')}>Assign technician</Button>}
          <Menu trigger={<Button variant="outline" rightIcon={<MoreHorizontal className="h-4 w-4" />}>Actions</Button>} items={items} />
        </>} />

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="flex flex-col gap-4 lg:col-span-2">
          <Card>
            <CardHeader title="Services" description={`${b.items.length} item${b.items.length > 1 ? 's' : ''}`} />
            <ul className="divide-y divide-border">
              {b.items.map((it, i) => (
                <li key={i} className="flex items-start justify-between gap-4 py-3 text-sm">
                  <div><p className="font-medium">{it.serviceName}{it.quantity > 1 && <span className="text-muted"> × {it.quantity}</span>}</p>{it.optionNames.length > 0 && <p className="text-muted">{it.optionNames.join(', ')}</p>}<p className="text-xs text-muted">{it.durationMinutes} min</p></div>
                  <span className="tabular-nums">{formatMoney(it.unitPrice * it.quantity)}</span>
                </li>
              ))}
            </ul>
            {b.extraWork && b.extraWork.length > 0 && (
              <div className="mt-3 rounded-[var(--radius-md)] bg-surface-sunken p-3 text-sm">
                <p className="mb-1 font-medium">Extra work</p>
                {b.extraWork.map((w, i) => <div key={i} className="flex justify-between py-0.5"><span>{w.label} {w.approvedByCustomer ? <Badge tone="success" size="sm">Approved</Badge> : <Badge tone="warning" size="sm">Awaiting customer</Badge>}</span><span className="tabular-nums">{formatMoney(w.amount)}</span></div>)}
              </div>
            )}
            <div className="mt-4 border-t border-border pt-4"><PriceBreakdownView b={b.breakdown} /></div>
            {b.commission && <p className="mt-3 text-xs text-muted">Commission {b.commission.ratePercent}%: platform {formatMoney(b.commission.platform)} · technician {formatMoney(b.commission.technician)}</p>}
          </Card>

          <Card>
            <CardHeader title="Timeline" action={edit && <Button size="sm" variant="outline" onClick={() => setDialog('note')}>Add note</Button>} />
            {timeline.length ? <Timeline events={timeline} /> : <EmptyState compact title="No events yet" />}
          </Card>

          <div className="grid gap-4 md:grid-cols-2">
            <Card>
              <CardHeader title="Payment & transactions" />
              <KeyValue items={[{ label: 'Method', value: titleCase(b.paymentMethod) }, { label: 'Status', value: <StatusBadge status={b.paymentStatus} size="sm" /> }, { label: 'Amount', value: formatMoney(b.breakdown.total) }]} columns={1} />
              <div className="mt-3 text-sm">
                {transactions.length === 0 ? <p className="text-muted">No payment events recorded.</p> : transactions.map((t) => <p key={t.id} className="py-1">{t.title} <span className="text-xs text-muted">· {formatDateTime(t.at)}</span></p>)}
                {can('payments:view') && <Link to={`/payments?q=${encodeURIComponent(b.reference)}`} className="mt-2 inline-flex items-center gap-1 text-link hover:underline">View transactions <ExternalLink className="h-3.5 w-3.5" /></Link>}
              </div>
            </Card>
            <Card>
              <CardHeader title="Assignment history" />
              {assignments.length === 0 ? <p className="text-sm text-muted">Not assigned yet.</p> : <ul className="text-sm">{assignments.map((a) => <li key={a.id} className="py-1"><span className="font-medium">{a.title}</span>{a.note && <span className="text-muted"> — {a.note}</span>}<span className="block text-xs text-muted">{formatDateTime(a.at)} · {a.actor.name}</span></li>)}</ul>}
            </Card>
          </div>

          <Card>
            <CardHeader title="Photos" description="Before and after, uploaded by the technician" />
            {!b.photos || (b.photos.before.length === 0 && b.photos.after.length === 0) ? <EmptyState compact icon={<ImageIcon className="h-7 w-7" />} title="No photos uploaded yet" /> : (
              <div className="grid gap-4 sm:grid-cols-2">
                {(['before', 'after'] as const).map((ph) => (
                  <div key={ph}><p className="mb-2 text-sm font-medium capitalize">{ph}</p>
                    <div className="grid grid-cols-3 gap-2">{b.photos![ph].map((src, i) => <a key={i} href={src} target="_blank" rel="noreferrer" className="aspect-square overflow-hidden rounded-[var(--radius-md)] bg-surface-sunken"><img src={src} alt={`${ph} photo ${i + 1}`} loading="lazy" className="h-full w-full object-cover" /></a>)}</div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>

        <div className="flex flex-col gap-4">
          <Card>
            <CardHeader title="Customer" />
            <div className="flex items-center gap-3"><Avatar name={b.customer.name} src={b.customer.avatarUrl} /><div><p className="font-medium">{b.customer.name}</p><a href={`tel:${b.customer.phone}`} className="inline-flex items-center gap-1 text-sm text-link hover:underline"><Phone className="h-3.5 w-3.5" />{b.customer.phone}</a></div></div>
            {can('customers:view') && <Link to={`/customers/${b.customer.id}`} className="mt-3 inline-block text-sm text-link hover:underline">View customer</Link>}
          </Card>
          <Card>
            <CardHeader title="Address" action={<a href={mapsLink(b.address)} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center gap-1 rounded-[var(--radius-md)] px-2 text-sm text-link hover:bg-surface-sunken"><MapPin className="h-4 w-4" />Map</a>} />
            <address className="text-sm not-italic">
              <p className="font-medium">{b.address.contactName} <span className="text-muted">· {b.address.label}</span></p>
              <p>{b.address.line1}{b.address.line2 && `, ${b.address.line2}`}</p><p>{b.address.area}, {b.address.city} {b.address.pincode}</p>
              {b.address.instructions && <p className="mt-1 text-muted">“{b.address.instructions}”</p>}
            </address>
            {b.instructions && <p className="mt-2 rounded-[var(--radius-md)] bg-accent-soft p-2 text-sm">Customer note: {b.instructions}</p>}
          </Card>
          <Card>
            <CardHeader title="Technician" action={edit && !closed && <Button size="sm" variant="outline" onClick={() => setDialog('assign')}>{b.technician ? 'Reassign' : 'Assign'}</Button>} />
            {b.technician ? (
              <div className="flex items-center gap-3"><Avatar name={b.technician.name} src={b.technician.avatarUrl} /><div><p className="font-medium">{can('technicians:view') ? <Link to={`/technicians/${b.technician.id}`} className="hover:underline">{b.technician.name}</Link> : b.technician.name}</p><Rating value={b.technician.rating} /><a href={`tel:${b.technician.phone}`} className="block text-sm text-link hover:underline">{b.technician.phone}</a></div></div>
            ) : <p className="text-sm text-muted">No technician assigned yet.</p>}
            {b.startOtp && <p className="mt-3 text-xs text-muted">Start OTP: <span className="font-mono font-semibold text-text">{b.startOtp}</span></p>}
          </Card>
          <Card>
            <CardHeader title="Policy" />
            <KeyValue columns={1} items={[{ label: 'Can cancel until', value: b.canCancelUntil ? formatDateTime(b.canCancelUntil) : '—' }, { label: 'Can reschedule until', value: b.canRescheduleUntil ? formatDateTime(b.canRescheduleUntil) : '—' }, { label: 'Last updated', value: formatDate(b.updatedAt) }, ...(b.cancellationReason ? [{ label: 'Cancellation reason', value: b.cancellationReason }] : [])]} />
          </Card>
          {b.review && <Card><CardHeader title="Customer review" /><Rating value={b.review.rating} size="md" />{b.review.comment && <p className="mt-2 text-sm">{b.review.comment}</p>}</Card>}
        </div>
      </div>

      <AssignmentDrawer bookingId={b.id} currentTechnicianId={b.technician?.id} open={dialog === 'assign'} onOpenChange={(o) => !o && setDialog(null)} />
      <RescheduleModal booking={b} open={dialog === 'reschedule'} onOpenChange={(o) => !o && setDialog(null)} />
      <StatusModal booking={b} open={dialog === 'status'} onOpenChange={(o) => !o && setDialog(null)} />
      <CancelModal booking={b} open={dialog === 'cancel'} onOpenChange={(o) => !o && setDialog(null)} />
      <RefundModal booking={b} open={dialog === 'refund'} onOpenChange={(o) => !o && setDialog(null)} />
      <NoteModal booking={b} open={dialog === 'note'} onOpenChange={(o) => !o && setDialog(null)} />
    </>
  );
}
