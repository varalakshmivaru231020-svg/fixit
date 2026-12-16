import { z } from 'zod';

export const technicianSchema = z.object({
  name: z.string().min(2, 'Enter the full name'),
  phone: z.string().regex(/^\+?[0-9]{10,13}$/, 'Enter a valid phone number (10 digits, optional +91)'),
  email: z.string().email('Enter a valid email').or(z.literal('')).optional(),
  experienceYears: z.coerce.number({ invalid_type_error: 'Enter years of experience' }).int().min(0, 'Cannot be negative').max(60),
  skills: z.array(z.string().min(1)).min(1, 'Add at least one skill'),
  categoryIds: z.array(z.string()).min(1, 'Pick at least one category'),
  serviceAreaIds: z.array(z.string()).min(1, 'Pick at least one service area'),
});
export type TechnicianValues = z.infer<typeof technicianSchema>;

export const kycReviewSchema = z.object({
  decision: z.enum(['APPROVED', 'REJECTED']),
  reason: z.string().optional(),
  documents: z.array(z.object({ id: z.string(), status: z.enum(['PENDING', 'VERIFIED', 'REJECTED']), note: z.string().optional() })),
}).refine((v) => v.decision === 'APPROVED' || (v.reason && v.reason.trim().length >= 5), { path: ['reason'], message: 'Tell the technician why they were rejected (at least 5 characters)' })
  .refine((v) => v.decision === 'REJECTED' || v.documents.every((d) => d.status === 'VERIFIED'), { path: ['decision'], message: 'Every document must be verified before approving' });
export type KycReviewValues = z.infer<typeof kycReviewSchema>;
