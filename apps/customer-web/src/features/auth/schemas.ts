import { z } from 'zod';
import { INDIA_PHONE } from '@/lib/utils';

export const phoneSchema = z.object({
  phone: z.string().trim().regex(INDIA_PHONE, 'Enter a valid 10-digit Indian mobile number'),
});
export type PhoneForm = z.infer<typeof phoneSchema>;

export const otpSchema = z.object({ otp: z.string().regex(/^\d{6}$/, 'Enter the 6-digit code') });

export const profileSchema = z.object({
  name: z.string().trim().min(2, 'Enter your name').max(60, 'Name is too long'),
  email: z.string().trim().email('Enter a valid email').or(z.literal('')),
});
export type ProfileForm = z.infer<typeof profileSchema>;
