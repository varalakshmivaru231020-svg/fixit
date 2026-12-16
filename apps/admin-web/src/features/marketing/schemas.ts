import { z } from 'zod';

export const couponSchema = z.object({
  code: z.string().min(3, 'At least 3 characters').max(20).regex(/^[A-Z0-9]+$/, 'Uppercase letters and numbers only'),
  description: z.string().max(200).optional(),
  type: z.enum(['PERCENT', 'FLAT']),
  value: z.coerce.number({ invalid_type_error: 'Enter a value' }).positive('Must be greater than zero'),
  maxDiscountRupees: z.coerce.number().min(0).optional(),
  minAmountRupees: z.coerce.number({ invalid_type_error: 'Enter a minimum' }).min(0),
  validFrom: z.string().min(1, 'Pick a start date'),
  validTo: z.string().min(1, 'Pick an end date'),
  usageLimit: z.coerce.number().int().min(0).optional(),
  perUserLimit: z.coerce.number().int().min(0).optional(),
  eligibleServiceIds: z.array(z.string()),
  firstBookingOnly: z.boolean(),
  active: z.boolean(),
}).refine((v) => v.type === 'FLAT' || v.value <= 100, { path: ['value'], message: 'Percent cannot exceed 100' })
  .refine((v) => new Date(v.validTo) >= new Date(v.validFrom), { path: ['validTo'], message: 'End date must be after start date' });
export type CouponValues = z.infer<typeof couponSchema>;

export const bannerSchema = z.object({
  title: z.string().min(2, 'Enter a title'),
  description: z.string().max(200).optional(),
  imageUrl: z.string().min(1, 'Upload or paste an image'),
  actionType: z.enum(['SERVICE', 'CATEGORY', 'URL', 'COUPON', 'NONE']),
  actionValue: z.string().optional(),
  startsAt: z.string().min(1, 'Pick a start date'),
  endsAt: z.string().min(1, 'Pick an end date'),
  displayOrder: z.coerce.number().int().min(0),
  active: z.boolean(),
}).refine((v) => v.actionType === 'NONE' || !!v.actionValue, { path: ['actionValue'], message: 'Required for this action type' })
  .refine((v) => new Date(v.endsAt) >= new Date(v.startsAt), { path: ['endsAt'], message: 'End date must be after start date' });
export type BannerValues = z.infer<typeof bannerSchema>;
