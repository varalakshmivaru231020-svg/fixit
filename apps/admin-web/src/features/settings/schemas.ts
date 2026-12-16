import { z } from 'zod';

const num = (label: string) => z.coerce.number({ invalid_type_error: `Enter ${label}` });
const percent = (label: string) => num(label).min(0, 'Must be 0 or more').max(100, 'Cannot exceed 100');
const url = z.string().trim().min(1, 'Enter a URL').url('Enter a full URL starting with https://');

export const businessSchema = z.object({
  name: z.string().trim().min(2, 'Enter the business name'),
  supportEmail: z.string().trim().min(1, 'Enter a support email').email('Enter a valid email'),
  supportPhone: z.string().trim().regex(/^\+?[0-9][0-9 -]{7,17}$/, 'Enter a valid phone number'),
  address: z.string().trim().min(5, 'Enter the registered address'),
  gstin: z.string().trim().toUpperCase().regex(/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/, 'GSTIN must be 15 characters, e.g. 29ABCDE1234F1Z5').or(z.literal('')).optional(),
  timezone: z.string().min(1, 'Pick a timezone'),
});
export type BusinessValues = z.infer<typeof businessSchema>;

const time = z.string().regex(/^\d{2}:\d{2}$/, 'Use HH:mm');
export const bookingSettingsSchema = z.object({
  slotDurationMinutes: num('a slot duration').int().min(15, '15 to 240 minutes').max(240, '15 to 240 minutes'),
  operatingStart: time,
  operatingEnd: time,
  maxDaysAhead: num('a number of days').int('Whole days only').min(1, '1 to 60 days').max(60, '1 to 60 days'),
  freeCancellationHours: num('a number of hours').min(0, 'Cannot be negative'),
  cancellationFeePercent: percent('a percentage'),
  rescheduleLimit: num('a limit').int('Whole number only').min(0, '0 to 5').max(5, '0 to 5'),
  technicianResponseSeconds: num('a number of seconds').int('Whole seconds only').min(30, '30 to 600 seconds').max(600, '30 to 600 seconds'),
  autoAssign: z.boolean(),
  payAfterServiceEnabled: z.boolean(),
}).refine((v) => v.operatingEnd > v.operatingStart, { path: ['operatingEnd'], message: 'Closing time must be after opening time' });
export type BookingSettingsValues = z.infer<typeof bookingSettingsSchema>;

export const taxesSchema = z.object({ defaultRatePercent: percent('a tax rate'), inclusive: z.boolean() });
export type TaxesValues = z.infer<typeof taxesSchema>;

export const commissionSchema = z.object({
  defaultRatePercent: percent('a commission rate'),
  payoutMode: z.enum(['MANUAL', 'AUTO']),
  minPayoutRupees: num('a minimum payout').min(0, 'Cannot be negative'),
  payoutDay: z.string().min(1, 'Pick a day'),
});
export type CommissionValues = z.infer<typeof commissionSchema>;

export const integrationsSchema = z.object({
  paymentGateway: z.enum(['RAZORPAY', 'PAYU', 'STRIPE']),
  smsProvider: z.string().trim().min(2, 'Enter the SMS provider name'),
  mapsEnabled: z.boolean(),
  pushEnabled: z.boolean(),
});
export type IntegrationsValues = z.infer<typeof integrationsSchema>;

export const secretSchema = z.object({ value: z.string().trim().min(1, 'Enter the secret value') });
export type SecretValues = z.infer<typeof secretSchema>;

export const legalSchema = z.object({
  termsUrl: url,
  privacyUrl: url,
  refundPolicy: z.string().trim().min(20, 'Describe the refund policy in at least 20 characters'),
});
export type LegalValues = z.infer<typeof legalSchema>;
