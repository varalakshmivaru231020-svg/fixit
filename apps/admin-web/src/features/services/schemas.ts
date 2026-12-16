import { z } from 'zod';

const money = (label: string) => z.coerce.number({ invalid_type_error: `Enter ${label}` }).min(0, 'Cannot be negative');

export const categorySchema = z.object({
  name: z.string().min(2, 'Enter a name'),
  iconKey: z.string().min(1, 'Pick an icon'),
  description: z.string().max(300).optional(),
  imageUrl: z.string().url('Enter a valid URL').or(z.literal('')).optional(),
  active: z.boolean(),
  /** One highlight per line (max 6). Empty = platform defaults. */
  highlights: z.string().max(800).optional(),
  /** One step per line as "Title: description" (max 8). Empty = platform defaults. */
  process: z.string().max(3200).optional(),
  /** One FAQ per line as "Question? | Answer" (max 12). Empty = platform defaults. */
  faqs: z.string().max(12000).optional(),
  warrantyNote: z.string().max(200).optional(),
});
export type CategoryValues = z.infer<typeof categorySchema>;

const lines = (s?: string) => (s ?? '').split('\n').map((l) => l.trim()).filter(Boolean);
/** Textareas -> the arrays the API stores. Lines that do not parse are reported as a field error instead of being dropped. */
export function categoryContentFromForm(v: CategoryValues): { highlights: string[]; process: { title: string; body: string }[]; faqs: { q: string; a: string }[]; warrantyNote: string | null; error?: { field: 'process' | 'faqs'; message: string } } {
  const process: { title: string; body: string }[] = [];
  for (const l of lines(v.process)) {
    const i = l.indexOf(':');
    if (i <= 0 || !l.slice(i + 1).trim()) return { highlights: [], process: [], faqs: [], warrantyNote: null, error: { field: 'process', message: `Write each step as "Title: description" (problem: "${l.slice(0, 40)}")` } };
    process.push({ title: l.slice(0, i).trim(), body: l.slice(i + 1).trim() });
  }
  const faqs: { q: string; a: string }[] = [];
  for (const l of lines(v.faqs)) {
    const i = l.indexOf('|');
    if (i <= 0 || !l.slice(i + 1).trim()) return { highlights: [], process: [], faqs: [], warrantyNote: null, error: { field: 'faqs', message: `Write each FAQ as "Question? | Answer" (problem: "${l.slice(0, 40)}")` } };
    faqs.push({ q: l.slice(0, i).trim(), a: l.slice(i + 1).trim() });
  }
  return { highlights: lines(v.highlights), process, faqs, warrantyNote: v.warrantyNote?.trim() || null };
}
export const categoryContentToForm = (c?: { highlights?: string[]; process?: { title: string; body: string }[]; faqs?: { q: string; a: string }[]; warrantyNote?: string | null }) => ({
  highlights: (c?.highlights ?? []).join('\n'),
  process: (c?.process ?? []).map((s) => `${s.title}: ${s.body}`).join('\n'),
  faqs: (c?.faqs ?? []).map((f) => `${f.q} | ${f.a}`).join('\n'),
  warrantyNote: c?.warrantyNote ?? '',
});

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
