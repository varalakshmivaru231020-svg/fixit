/**
 * Default category-page content. A category can carry its own highlights, process steps, FAQs and warranty
 * note (edited in the admin panel); anything missing falls back to these, so every category page is complete.
 * Shared by the API and the mock so both serve the same shape.
 */
import type { CategoryStep, ServiceCategory } from './types';

export const DEFAULT_CATEGORY_HIGHLIGHTS: readonly string[] = [
  'Verified, background-checked technicians',
  'Fixed, upfront pricing',
  '30-day workmanship warranty on repairs',
  'Pay online or after the service',
];

export function defaultCategoryProcess(categoryName: string): CategoryStep[] {
  const lower = categoryName.toLowerCase();
  return [
    { title: 'Pick a service and a slot', body: `Choose the ${lower} service you need and a time that suits you. Prices are shown before you book.` },
    { title: 'A verified technician arrives', body: 'Your technician is background-checked and rated by other customers. Share the start code from your app to begin.' },
    { title: 'Diagnosis and quote first', body: 'If extra work is needed, it is quoted in the app and only starts after you approve it.' },
    { title: 'Done, checked and covered', body: 'Pay online or after the job. Repairs carry a 30-day workmanship warranty.' },
  ];
}

export function defaultCategoryFaqs(categoryName: string): { q: string; a: string }[] {
  const lower = categoryName.toLowerCase();
  return [
    { q: 'Are spare parts included in the price?', a: 'The price covers the technician\'s visit and labour. Spare parts, if needed, are quoted separately in the app and fitted only after you approve.' },
    { q: 'What if the problem comes back?', a: `Repairs carry a 30-day workmanship warranty. If the same ${lower} issue returns within that time, we send a technician again at no charge.` },
    { q: 'Can I cancel or reschedule?', a: 'Yes, from My bookings. Cancellation is free until the window shown on your booking; after that a small fee may apply.' },
  ];
}

/** The category with every content field present (its own values first, defaults for the rest). */
export function withCategoryContent(c: ServiceCategory): ServiceCategory & Required<Pick<ServiceCategory, 'highlights' | 'process' | 'faqs'>> {
  return {
    ...c,
    highlights: c.highlights?.length ? c.highlights : [...DEFAULT_CATEGORY_HIGHLIGHTS],
    process: c.process?.length ? c.process : defaultCategoryProcess(c.name),
    faqs: c.faqs?.length ? c.faqs : defaultCategoryFaqs(c.name),
    warrantyNote: c.warrantyNote ?? '30-day workmanship warranty on repairs',
  };
}
