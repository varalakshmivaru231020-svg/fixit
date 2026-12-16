import * as React from 'react';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import type { Booking } from '@fixit/api-client';
import { Button, Modal, Switch, FormField, RadioGroup, Skeleton, EmptyState, ErrorState, InlineAlert, formatTime, BOOKING_STATUSES, statusMeta, formatMoney } from '@fixit/ui';
import { api } from '@/lib/api';
import { useAppMutation } from '@/lib/mutation';
import { toDateInput } from '@/lib/utils';
import { TextField, TextareaField, SelectField, MoneyField } from '@/components/Fields';
import { bookingKeys } from './hooks';
import { statusSchema, cancelSchema, refundSchema, noteSchema, rescheduleSchema, type StatusValues, type CancelValues, type RefundValues, type NoteValues, type RescheduleValues } from './schemas';

type DialogProps = { booking: Booking; open: boolean; onOpenChange: (o: boolean) => void };
const inv = (id: string) => [bookingKeys.all, bookingKeys.detail(id), ['admin', 'dashboard'], ['admin', 'scheduling']];

export function RescheduleModal({ booking, open, onOpenChange }: DialogProps) {
  const form = useForm<RescheduleValues>({ resolver: zodResolver(rescheduleSchema), defaultValues: { date: toDateInput(booking.scheduledStart), slotId: '', reason: '' } });
  const date = form.watch('date');
  const slots = useQuery({ queryKey: ['catalogue', 'slots', booking.items.map((i) => i.serviceId), date], queryFn: () => api.catalogue.slots(booking.items.map((i) => i.serviceId), date), enabled: open && !!date });
  const m = useAppMutation({ fn: (v: RescheduleValues) => api.admin.bookings.reschedule(booking.id, v.slotId, v.reason || undefined), success: 'Booking rescheduled', invalidate: inv(booking.id), onSuccess: () => onOpenChange(false) });
  React.useEffect(() => { if (open) form.reset({ date: toDateInput(booking.scheduledStart), slotId: '', reason: '' }); }, [open, booking.scheduledStart, form]);
  return (
    <Modal open={open} onOpenChange={onOpenChange} title="Reschedule booking" description={`Currently ${formatTime(booking.scheduledStart)} – ${formatTime(booking.scheduledEnd)}`} locked={m.isPending}
      footer={<><Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button><Button form="reschedule-form" type="submit" loading={m.isPending}>Reschedule</Button></>}>
      <form id="reschedule-form" noValidate onSubmit={form.handleSubmit((v) => m.mutate(v))} className="flex flex-col gap-4">
        <TextField label="Date" type="date" required min={toDateInput()} error={form.formState.errors.date?.message} {...form.register('date', { onChange: () => form.setValue('slotId', '') })} />
        <FormField label="Time slot" htmlFor="slotId" required error={form.formState.errors.slotId?.message}>
          {slots.isPending ? <Skeleton className="h-24 w-full" /> : slots.isError ? <ErrorState compact onRetry={() => void slots.refetch()} />
            : !slots.data?.length ? <EmptyState compact title="No slots on this day" description="Pick another date." />
            : <Controller control={form.control} name="slotId" render={({ field }) => (
                <RadioGroup id="slotId" name="slotId" variant="cards" value={field.value} onValueChange={field.onChange} className="grid grid-cols-2 gap-2 sm:grid-cols-3"
                  options={slots.data.map((s) => ({ value: s.id, label: `${formatTime(s.start)} – ${formatTime(s.end)}`, disabled: !s.available, description: s.available ? (s.capacityLeft != null ? `${s.capacityLeft} left` : undefined) : 'Full' }))} />
              )} />}
        </FormField>
        <TextareaField label="Reason (optional)" rows={2} error={form.formState.errors.reason?.message} {...form.register('reason')} />
      </form>
    </Modal>
  );
}

export function StatusModal({ booking, open, onOpenChange }: DialogProps) {
  const form = useForm<StatusValues>({ resolver: zodResolver(statusSchema), defaultValues: { status: booking.status, note: '' } });
  const m = useAppMutation({ fn: (v: StatusValues) => api.admin.bookings.updateStatus(booking.id, v.status, v.note || undefined), success: (b) => `Status set to ${statusMeta[b.status]?.label ?? b.status}`, invalidate: inv(booking.id), onSuccess: () => onOpenChange(false) });
  return (
    <Modal open={open} onOpenChange={onOpenChange} title="Update status" description="The server validates allowed transitions; invalid moves are rejected." size="sm" locked={m.isPending}
      footer={<><Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button><Button form="status-form" type="submit" loading={m.isPending}>Update</Button></>}>
      <form id="status-form" noValidate onSubmit={form.handleSubmit((v) => m.mutate(v))} className="flex flex-col gap-4">
        <SelectField label="New status" required options={BOOKING_STATUSES.map((s) => ({ value: s, label: statusMeta[s]?.label ?? s }))} error={form.formState.errors.status?.message} {...form.register('status')} />
        <TextareaField label="Note (optional)" rows={2} {...form.register('note')} />
      </form>
    </Modal>
  );
}

export function CancelModal({ booking, open, onOpenChange }: DialogProps) {
  const form = useForm<CancelValues>({ resolver: zodResolver(cancelSchema), defaultValues: { reason: '', refund: booking.paymentStatus === 'PAID' } });
  const m = useAppMutation({ fn: (v: CancelValues) => api.admin.bookings.cancel(booking.id, v.reason, v.refund), success: 'Booking cancelled', invalidate: inv(booking.id), onSuccess: () => onOpenChange(false) });
  return (
    <Modal open={open} onOpenChange={onOpenChange} title={`Cancel ${booking.reference}?`} description="The customer and technician will be notified." size="sm" locked={m.isPending}
      footer={<><Button variant="outline" onClick={() => onOpenChange(false)}>Keep booking</Button><Button variant="danger" form="cancel-form" type="submit" loading={m.isPending}>Cancel booking</Button></>}>
      <form id="cancel-form" noValidate onSubmit={form.handleSubmit((v) => m.mutate(v))} className="flex flex-col gap-4">
        <TextareaField label="Reason" required rows={3} error={form.formState.errors.reason?.message} {...form.register('reason')} />
        <Controller control={form.control} name="refund" render={({ field }) => <Switch label={`Refund ${formatMoney(booking.breakdown.total)} to customer`} checked={field.value} onCheckedChange={field.onChange} disabled={booking.paymentStatus !== 'PAID'} />} />
        {booking.paymentStatus !== 'PAID' && <p className="text-xs text-muted">No payment captured yet, so there is nothing to refund.</p>}
      </form>
    </Modal>
  );
}

export function RefundModal({ booking, open, onOpenChange }: DialogProps) {
  const form = useForm<RefundValues>({ resolver: zodResolver(refundSchema), defaultValues: { amountRupees: booking.breakdown.total / 100, reason: '', mode: 'GATEWAY', reference: '' } });
  const mode = form.watch('mode');
  const m = useAppMutation({ fn: (v: RefundValues) => api.admin.bookings.refund(booking.id, Math.round(v.amountRupees * 100), v.reason, v.mode, v.reference || undefined), success: (t) => `Refund of ${formatMoney(t.amount)} recorded`, invalidate: [...inv(booking.id), ['admin', 'payments']], onSuccess: () => onOpenChange(false) });
  return (
    <Modal open={open} onOpenChange={onOpenChange} title="Record refund" description={`Paid ${formatMoney(booking.breakdown.total)} via ${booking.paymentMethod.replace(/_/g, ' ').toLowerCase()}`} size="sm" locked={m.isPending}
      footer={<><Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button><Button form="refund-form" type="submit" loading={m.isPending}>Record refund</Button></>}>
      <form id="refund-form" noValidate onSubmit={form.handleSubmit((v) => m.mutate(v))} className="flex flex-col gap-4">
        <MoneyField label="Amount" required error={form.formState.errors.amountRupees?.message} {...form.register('amountRupees')} />
        <SelectField label="Mode" required options={[{ value: 'GATEWAY', label: 'Gateway (automatic)' }, { value: 'MANUAL', label: 'Manual (bank transfer / cash)' }]} {...form.register('mode')} />
        {mode === 'MANUAL' && <TextField label="Reference" required hint="UTR / transaction id of the manual refund" error={form.formState.errors.reference?.message} {...form.register('reference')} />}
        <TextareaField label="Reason" required rows={2} error={form.formState.errors.reason?.message} {...form.register('reason')} />
      </form>
    </Modal>
  );
}

export function NoteModal({ booking, open, onOpenChange }: DialogProps) {
  const form = useForm<NoteValues>({ resolver: zodResolver(noteSchema), defaultValues: { note: '' } });
  const m = useAppMutation({ fn: (v: NoteValues) => api.admin.bookings.addNote(booking.id, v.note), success: 'Note added', invalidate: inv(booking.id), onSuccess: () => { onOpenChange(false); form.reset(); } });
  return (
    <Modal open={open} onOpenChange={onOpenChange} title="Add internal note" size="sm" locked={m.isPending}
      footer={<><Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button><Button form="note-form" type="submit" loading={m.isPending}>Add note</Button></>}>
      <form id="note-form" noValidate onSubmit={form.handleSubmit((v) => m.mutate(v))}>
        <TextareaField label="Note" required rows={4} autoFocus error={form.formState.errors.note?.message} {...form.register('note')} />
        <InlineAlert tone="info" className="mt-3">Notes are visible to admins only and appear in the timeline.</InlineAlert>
      </form>
    </Modal>
  );
}
