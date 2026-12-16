import { z } from 'zod';

export const loginSchema = z.object({
  email: z.string().min(1, 'Email is required').email('Enter a valid email address'),
  password: z.string().min(1, 'Password is required').min(8, 'Password must be at least 8 characters'),
});
export type LoginValues = z.infer<typeof loginSchema>;

export const mfaSchema = z.object({ code: z.string().regex(/^\d{6}$/, 'Enter the 6-digit code from your authenticator') });
export type MfaValues = z.infer<typeof mfaSchema>;

export const forgotSchema = z.object({ email: z.string().min(1, 'Email is required').email('Enter a valid email address') });
export type ForgotValues = z.infer<typeof forgotSchema>;

export const resetSchema = z.object({
  password: z.string().min(8, 'Use at least 8 characters').regex(/[A-Z]/, 'Include an uppercase letter').regex(/[0-9]/, 'Include a number'),
  confirm: z.string(),
}).refine((v) => v.password === v.confirm, { path: ['confirm'], message: 'Passwords do not match' });
export type ResetValues = z.infer<typeof resetSchema>;
