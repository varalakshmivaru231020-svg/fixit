import * as React from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { Booking, TimeSlot } from '@fixit/api-client';
import { Button, ConfirmDialog, FormField, InlineAlert, Modal, NativeSelect, StarPicker, Textarea, formatDateTime, useToast } from '@fixit/ui';
import { api } from '@/lib/api';
import { errorMessage } from '@/lib/utils';
import { SlotPicker } from '@/components/SlotPicker';

const CANCEL_REASONS = ['Change of plans', 'Booked by mistake', 'Found another provider', 'Technician delay', 'Price too high', 'Other'];
const bookingKey = (id: string) => ['customer', 'bookings', id];

export function CancelBookingDialog({ booking, open, onOpenChange }: { booking: Booking; open: boolean; onOpenChange: (o: boolean) => void }) {
  const [reason, setReason] = React.useState(CANCEL_REASONS[0]!);
  const [note, setNote] = React.useState('');
  const [serverError, setServerError] = React.useState<string | null>(null);
  const qc = useQueryClient(); const toast = useToast();
  const m = useMutation({
    mutationFn: () => api.bookings.cancel(booking.id, note.trim() ? `${reason}: ${note.trim()}` : reason),
    onSuccess: (b) => { qc.setQueryData(bookingKey(booking.id), b); void qc.invalidateQueries({ queryKey: ['customer', 'bookings'] }); toast.success('Booking cancelled', b.breakdown.discount ? undefined : 'Any refund due will show under Payments.'); onOpenChange(false); },
    onError: (e) => setServerError(errorMessage(e)),
  });
  return (
    <ConfirmDialog open={open} onOpenChange={(o) => { if (!m.isPending) { onOpenChange(o); setServerError(null); } }} title="Cancel this booking?" description={booking.canCancelUntil ? `Free cancellation until ${formatDateTime(booking.canCancelUntil)}. After that a fee may apply as per policy.` : 'A cancellation fee may apply as per the policy shown at checkout.'} confirmLabel="Cancel booking" cancelLabel="Keep booking" destructive loading={m.isPending} onConfirm={() => m.mutate()}>
      <div className="flex flex-col gap-3">
        <FormField label="Reason" htmlFor="cancel-reason" required><NativeSelect id="cancel-reason" value={reason} onChange={(e) => setReason(e.target.value)}>{CANCEL_REASONS.map((r) => <option key={r}>{r}</option>)}</NativeSelect></FormField>
        <FormField label="Anything else?" htmlFor="cancel-note"><Textarea id="cancel-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} /></FormField>
        {serverError && <InlineAlert tone="danger" title="Could not cancel">{serverError}</InlineAlert>}
      </div>
    </ConfirmDialog>
  );
}

export function RescheduleDialog({ booking, open, onOpenChange }: { booking: Booking; open: boolean; onOpenChange: (o: boolean) => void }) {
  const [v, setV] = React.useState<{ date: string; slot: TimeSlot | null }>({ date: '', slot: null });
  const [serverError, setServerError] = React.useState<string | null>(null);
  const qc = useQueryClient(); const toast = useToast();
  const m = useMutation({
    mutationFn: () => api.bookings.reschedule(booking.id, v.slot!.id),
    onSuccess: (b) => { qc.setQueryData(bookingKey(booking.id), b); void qc.invalidateQueries({ queryKey: ['customer', 'bookings'] }); toast.success('Booking rescheduled', formatDateTime(b.scheduledStart)); onOpenChange(false); },
    onError: (e) => setServerError(errorMessage(e)),
  });
  return (
    <Modal open={open} onOpenChange={(o) => { if (!m.isPending) onOpenChange(o); }} title="Pick a new slot" description={booking.canRescheduleUntil ? `You can reschedule until ${formatDateTime(booking.canRescheduleUntil)}.` : undefined} size="lg" locked={m.isPending}
      footer={<><Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button><Button disabled={!v.slot} loading={m.isPending} onClick={() => m.mutate()}>Confirm new slot</Button></>}>
      <SlotPicker serviceIds={booking.items.map((i) => i.serviceId)} value={v} onChange={setV} />
      {serverError && <InlineAlert tone="danger" className="mt-3">{serverError}</InlineAlert>}
    </Modal>
  );
}

export function RateDialog({ booking, open, onOpenChange }: { booking: Booking; open: boolean; onOpenChange: (o: boolean) => void }) {
  const [rating, setRating] = React.useState(0);
  const [comment, setComment] = React.useState('');
  const [err, setErr] = React.useState<string | null>(null);
  const qc = useQueryClient(); const toast = useToast();
  const m = useMutation({
    mutationFn: () => api.bookings.review(booking.id, rating, comment.trim() || undefined),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: bookingKey(booking.id) }); toast.success('Thanks for your review'); onOpenChange(false); },
    onError: (e) => setErr(errorMessage(e)),
  });
  return (
    <Modal open={open} onOpenChange={onOpenChange} title="How did it go?" description={booking.technician ? `Rate ${booking.technician.name}'s work` : 'Rate this service'} size="sm" locked={m.isPending}
      footer={<><Button variant="outline" onClick={() => onOpenChange(false)}>Later</Button><Button loading={m.isPending} onClick={() => { if (!rating) { setErr('Pick a star rating'); return; } setErr(null); m.mutate(); }}>Submit review</Button></>}>
      <div className="flex flex-col gap-4">
        <div><StarPicker id="rating" value={rating} onChange={(v) => { setRating(v); setErr(null); }} />{err && <p role="alert" className="mt-1.5 text-sm text-danger-text">{err}</p>}</div>
        <FormField label="Comment" htmlFor="review-comment" hint="Optional. What went well, what could improve?"><Textarea id="review-comment" rows={3} maxLength={500} value={comment} onChange={(e) => setComment(e.target.value)} /></FormField>
      </div>
    </Modal>
  );
}
