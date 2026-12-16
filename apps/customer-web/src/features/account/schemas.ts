import { z } from 'zod';
import { INDIA_PHONE, PINCODE } from '@/lib/utils';

export const addressSchema = z.object({
  label: z.enum(['Home', 'Work', 'Other']),
  contactName: z.string().trim().min(2, 'Enter the contact name'),
  contactPhone: z.string().trim().regex(INDIA_PHONE, 'Enter a valid 10-digit mobile number'),
  line1: z.string().trim().min(3, 'Enter flat, house number and building'),
  line2: z.string().trim().max(120).optional().or(z.literal('')),
  area: z.string().trim().min(2, 'Enter the area or locality'),
  city: z.string().trim().min(2, 'Enter the city'),
  state: z.string().trim().min(2, 'Enter the state'),
  pincode: z.string().trim().regex(PINCODE, 'Enter a valid 6-digit pincode'),
  instructions: z.string().trim().max(200, 'Keep instructions under 200 characters').optional().or(z.literal('')),
  lat: z.number().nullable().optional(),
  lng: z.number().nullable().optional(),
  isDefault: z.boolean(),
});
export type AddressForm = z.infer<typeof addressSchema>;

export const profileSchema = z.object({
  name: z.string().trim().min(2, 'Enter your name').max(60),
  email: z.string().trim().email('Enter a valid email').or(z.literal('')),
});
export type ProfileFormValues = z.infer<typeof profileSchema>;

export const ticketSchema = z.object({
  subject: z.string().trim().min(4, 'Give your issue a short subject').max(100),
  message: z.string().trim().min(10, 'Describe the issue in at least 10 characters').max(2000),
  bookingId: z.string().optional().or(z.literal('')),
});
export type TicketForm = z.infer<typeof ticketSchema>;

export const deletionSchema = z.object({ reason: z.string().trim().min(5, 'Tell us why you are leaving (at least 5 characters)').max(500), confirm: z.literal(true, { errorMap: () => ({ message: 'Confirm you understand this is permanent' }) }) });
export type DeletionForm = z.infer<typeof deletionSchema>;
