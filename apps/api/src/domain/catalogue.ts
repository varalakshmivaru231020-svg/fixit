/** Category pages: aggregate rating and jobs, content defaults, and validation of admin-edited content. */
import type { CategoryDetail, CategoryStep, FeaturedCategory, Service, ServiceCategory } from '@fixit/api-client';
import { withCategoryContent } from '@fixit/api-client';
import { validation } from '../http/errors';
import type { AppStore } from '../store/store';

export function aggregateRating(services: Service[]): { rating: number; ratingCount: number; completedCount: number } {
  const ratingCount = services.reduce((n, s) => n + s.ratingCount, 0);
  const rating = ratingCount ? Math.round((services.reduce((n, s) => n + s.rating * s.ratingCount, 0) / ratingCount) * 100) / 100 : 0;
  return { rating, ratingCount, completedCount: services.reduce((n, s) => n + s.completedCount, 0) };
}

/** Active category by id or slug, or undefined. */
export async function findActiveCategory(store: AppStore, idOrSlug: string): Promise<ServiceCategory | undefined> {
  const c = (await store.categories.get(idOrSlug)) ?? (idOrSlug ? await store.categories.findOne({ slug: idOrSlug }) : undefined);
  return c?.active ? c : undefined;
}

export async function categoryDetail(store: AppStore, c: ServiceCategory, services: Service[]): Promise<CategoryDetail> {
  const related = (await store.categories.find({ active: true }, { sort: 'displayOrder:asc' })).filter((x) => x.id !== c.id).slice(0, 4);
  return { category: withCategoryContent(c), services, ...aggregateRating(services), related };
}

export function featuredCategories(categories: ServiceCategory[], active: Service[]): FeaturedCategory[] {
  return categories.flatMap((category) => {
    const own = active.filter((s) => s.categoryId === category.id);
    if (!own.length) return [];
    return [{ category, rating: aggregateRating(own).rating, minPrice: Math.min(...own.map((s) => s.price)), maxPrice: Math.max(...own.map((s) => s.price)) }];
  });
}

const LIMITS = { highlights: 6, highlight: 120, steps: 8, stepTitle: 80, stepBody: 300, faqs: 12, question: 200, answer: 1000, warranty: 200 };

/**
 * Validated category-page content from an admin request body. Fields that are absent are left alone; an empty
 * array or null clears the field so the defaults apply again. Throws 422 with field details on bad input.
 */
export function cleanCategoryContent(body: Record<string, unknown>): Partial<Pick<ServiceCategory, 'highlights' | 'process' | 'faqs' | 'warrantyNote'>> {
  const out: Partial<Pick<ServiceCategory, 'highlights' | 'process' | 'faqs' | 'warrantyNote'>> = {};
  const errors: Record<string, string[]> = {};
  const text = (v: unknown, max: number) => (typeof v === 'string' && v.trim().length > 0 && v.trim().length <= max ? v.trim() : null);

  if ('highlights' in body) {
    const v = body.highlights;
    if (v === null || (Array.isArray(v) && v.length === 0)) out.highlights = [];
    else if (!Array.isArray(v) || v.length > LIMITS.highlights || v.some((x) => text(x, LIMITS.highlight) === null)) errors.highlights = [`Up to ${LIMITS.highlights} short lines (max ${LIMITS.highlight} characters each)`];
    else out.highlights = v.map((x) => (x as string).trim());
  }
  if ('process' in body) {
    const v = body.process;
    if (v === null || (Array.isArray(v) && v.length === 0)) out.process = [];
    else if (!Array.isArray(v) || v.length > LIMITS.steps) errors.process = [`Up to ${LIMITS.steps} steps`];
    else {
      const steps: CategoryStep[] = [];
      for (const raw of v as unknown[]) {
        const s = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
        const title = text(s.title, LIMITS.stepTitle); const stepBody = text(s.body, LIMITS.stepBody);
        if (!title || !stepBody) { errors.process = [`Each step needs a title (max ${LIMITS.stepTitle}) and a description (max ${LIMITS.stepBody})`]; break; }
        steps.push({ title, body: stepBody });
      }
      if (!errors.process) out.process = steps;
    }
  }
  if ('faqs' in body) {
    const v = body.faqs;
    if (v === null || (Array.isArray(v) && v.length === 0)) out.faqs = [];
    else if (!Array.isArray(v) || v.length > LIMITS.faqs) errors.faqs = [`Up to ${LIMITS.faqs} questions`];
    else {
      const faqs: { q: string; a: string }[] = [];
      for (const raw of v as unknown[]) {
        const f = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
        const q = text(f.q, LIMITS.question); const a = text(f.a, LIMITS.answer);
        if (!q || !a) { errors.faqs = [`Each FAQ needs a question (max ${LIMITS.question}) and an answer (max ${LIMITS.answer})`]; break; }
        faqs.push({ q, a });
      }
      if (!errors.faqs) out.faqs = faqs;
    }
  }
  if ('warrantyNote' in body) {
    const v = body.warrantyNote;
    if (v === null || v === '') out.warrantyNote = null;
    else if (text(v, LIMITS.warranty) === null) errors.warrantyNote = [`Max ${LIMITS.warranty} characters`];
    else out.warrantyNote = (v as string).trim();
  }
  if (Object.keys(errors).length) validation('Please fix the highlighted fields', errors);
  return out;
}
