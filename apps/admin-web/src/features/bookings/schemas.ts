import { z } from 'zod';
import { BOOKING_STATUSES } from '@fixit/ui';

export const statusSchema = z.object({ status: z.enum(BOOKING_STATUSES), note: z.string().max(500).optional() });
export type StatusValues = z.infer<typeof statusSchema>;

export const cancelSchema = z.object({ reason: z.string().min(5, 'Give a reason of at least 5 characters'), refund: z.boolean() });
export type CancelValues = z.infer<typeof cancelSchema>;

export const refundSchema = z.object({
  amountRupees: z.coerce.number({ invalid_type_error: 'Enter an amount' }).positive('Amount must be greater than zero'),
  reason: z.string().min(5, 'Give a reason of at least 5 characters'),
  mode: z.enum(['GATEWAY', 'MANUAL']),
  reference: z.string().optional(),
}).refine((v) => v.mode === 'GATEWAY' || (v.reference && v.reference.trim().length >= 3), { path: ['reference'], message: 'Reference is required for manual refunds' });
export type RefundValues = z.infer<typeof refundSchema>;

export const noteSchema = z.object({ note: z.string().min(2, 'Write a note').max(1000) });
export type NoteValues = z.infer<typeof noteSchema>;

export const rescheduleSchema = z.object({ date: z.string().min(1, 'Pick a date'), slotId: z.string().min(1, 'Pick a time slot'), reason: z.string().optional() });
export type RescheduleValues = z.infer<typeof rescheduleSchema>;

export const createBookingSchema = z.object({
  customerId: z.string().min(1, 'Select a customer'),
  items: z.array(z.object({ serviceId: z.string(), optionIds: z.array(z.string()), quantity: z.number().int().min(1) })).min(1, 'Add at least one service'),
  addressId: z.string().min(1, 'Select an address'),
  slotId: z.string().min(1, 'Select a time slot'),
  paymentMethod: z.enum(['UPI', 'CARD', 'NETBANKING', 'WALLET', 'PAY_AFTER_SERVICE']),
  instructions: z.string().max(500).optional(),
  couponCode: z.string().optional(),
});
export type CreateBookingValues = z.infer<typeof createBookingSchema>;
