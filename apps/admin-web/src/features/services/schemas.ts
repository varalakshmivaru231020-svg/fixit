import { z } from 'zod';

const money = (label: string) => z.coerce.number({ invalid_type_error: `Enter ${label}` }).min(0, 'Cannot be negative');

export const categorySchema = z.object({
  name: z.string().min(2, 'Enter a name'),
  iconKey: z.string().min(1, 'Pick an icon'),
  description: z.string().max(300).optional(),
  imageUrl: z.string().url('Enter a valid URL').or(z.literal('')).optional(),
  active: z.boolean(),
});
export type CategoryValues = z.infer<typeof categorySchema>;

export const serviceSchema = z.object({
  name: z.string().min(2, 'Enter a service name'),
  categoryId: z.string().min(1, 'Pick a category'),
  description: z.string().min(10, 'Describe the service in at least 10 characters'),
  images: z.array(z.string()).max(6, 'Up to 6 images'),
  priceRupees: money('a price').positive('Price must be greater than zero'),
  visitFeeRupees: money('a visit fee'),
  durationMinutes: z.coerce.number({ invalid_type_error: 'Enter duration' }).int().min(15, 'At least 15 minutes').max(480),
  taxRatePercent: z.coerce.number({ invalid_type_error: 'Enter tax rate' }).min(0).max(28),
  warrantyDays: z.coerce.number().int().min(0).max(365).optional(),
  additionalCharges: z.array(z.object({ label: z.string().min(1, 'Label required'), amountRupees: money('an amount'), optional: z.boolean() })),
  options: z.array(z.object({ id: z.string().optional(), name: z.string().min(1, 'Name required'), priceRupees: money('a price'), description: z.string().optional() })),
  serviceAreaIds: z.array(z.string()).min(1, 'Pick at least one area'),
  tags: z.array(z.string()),
  active: z.boolean(),
});
export type ServiceValues = z.infer<typeof serviceSchema>;

export const areaSchema = z.object({
  name: z.string().min(2, 'Enter an area name'),
  city: z.string().min(2, 'Enter a city'),
  pincodes: z.array(z.string().regex(/^\d{6}$/, 'Pincodes are 6 digits')).min(1, 'Add at least one pincode'),
  active: z.boolean(),
});
export type AreaValues = z.infer<typeof areaSchema>;
