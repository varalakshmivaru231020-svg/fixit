/** Category pages: GET /catalogue/categories/:idOrSlug, featured rails, and admin-edited category content. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORY_HIGHLIGHTS } from '@fixit/api-client';
import { expectHttpError, startTestServer, type TestServer } from './helpers';

let s: TestServer;
beforeAll(async () => { s = await startTestServer(); });
afterAll(async () => { await s.close(); });

describe('GET /catalogue/categories/:idOrSlug', () => {
  it('returns the category, its services, aggregate rating and related categories, by slug or id', async () => {
    const bySlug = await s.anon.catalogue.category('ac-repair');
    expect(bySlug.category).toMatchObject({ id: 'cat_ac', slug: 'ac-repair' });
    expect(bySlug.services.length).toBeGreaterThan(0);
    expect(bySlug.services.every((x) => x.categoryId === 'cat_ac' && x.active)).toBe(true);
    // Popular first.
    expect(bySlug.services.map((x) => x.completedCount)).toEqual([...bySlug.services.map((x) => x.completedCount)].sort((a, b) => b - a));
    expect(bySlug.rating).toBeGreaterThan(0);
    expect(bySlug.ratingCount).toBe(bySlug.services.reduce((n, x) => n + x.ratingCount, 0));
    expect(bySlug.completedCount).toBe(bySlug.services.reduce((n, x) => n + x.completedCount, 0));
    expect(bySlug.related.length).toBeGreaterThan(0);
    expect(bySlug.related.some((c) => c.id === 'cat_ac')).toBe(false);
    const byId = await s.anon.catalogue.category('cat_ac');
    expect(byId.category.id).toBe('cat_ac');
  });

  it('serves the category\'s own content where it has some, and defaults elsewhere', async () => {
    const ac = await s.anon.catalogue.category('ac-repair');
    expect(ac.category.highlights).toContain('AC-certified technicians');
    expect(ac.category.faqs?.some((f) => /ladder/i.test(f.q))).toBe(true);
    const plumber = await s.anon.catalogue.category('plumber');
    expect(plumber.category.highlights).toEqual([...DEFAULT_CATEGORY_HIGHLIGHTS]);
    expect(plumber.category.process?.length).toBe(4);
    expect(plumber.category.faqs?.length).toBe(3);
    expect(plumber.category.warrantyNote).toBeTruthy();
  });

  it('filters services by area and 404s for unknown or inactive categories', async () => {
    const all = await s.anon.catalogue.category('ac-repair');
    const area = (await s.anon.catalogue.areas())[0]!;
    const inArea = await s.anon.catalogue.category('ac-repair', area.id);
    expect(inArea.services.every((x) => x.serviceAreaIds.includes(area.id))).toBe(true);
    expect(inArea.services.length).toBeLessThanOrEqual(all.services.length);
    await expectHttpError(s.anon.catalogue.category('no-such-category'), 404);
    const admin = await s.admin();
    await admin.admin.catalogue.updateCategory('cat_pest', { active: false });
    await expectHttpError(s.anon.catalogue.category('pest-control'), 404);
    await admin.admin.catalogue.updateCategory('cat_pest', { active: true });
  });
});

describe('GET /catalogue/featured rails', () => {
  it('adds the newest services and one entry per category with rating and price range', async () => {
    const f = await s.anon.catalogue.featured();
    expect(f.newest?.length).toBeGreaterThan(0);
    expect(f.categories?.length).toBeGreaterThan(0);
    for (const c of f.categories!) {
      expect(c.minPrice).toBeLessThanOrEqual(c.maxPrice);
      expect(c.rating).toBeGreaterThanOrEqual(0);
      expect(c.category.active).toBe(true);
    }
  });
});

describe('admin category content', () => {
  it('stores validated content and serves it; empty lists restore the defaults', async () => {
    const admin = await s.admin();
    const updated = await admin.admin.catalogue.updateCategory('cat_plumber', {
      highlights: ['Leak fixed or you do not pay', 'Genuine fittings'],
      process: [{ title: 'Inspect', body: 'The plumber finds the source of the leak.' }],
      faqs: [{ q: 'Do you bring taps?', a: 'Standard fittings yes; premium ones are quoted.' }],
      warrantyNote: '15-day leak-free guarantee',
    });
    expect(updated.highlights).toEqual(['Leak fixed or you do not pay', 'Genuine fittings']);
    const page = await s.anon.catalogue.category('plumber');
    expect(page.category.process).toEqual([{ title: 'Inspect', body: 'The plumber finds the source of the leak.' }]);
    expect(page.category.warrantyNote).toBe('15-day leak-free guarantee');

    await admin.admin.catalogue.updateCategory('cat_plumber', { highlights: [], process: [], faqs: [], warrantyNote: null });
    const reset = await s.anon.catalogue.category('plumber');
    expect(reset.category.highlights).toEqual([...DEFAULT_CATEGORY_HIGHLIGHTS]);
    expect(reset.category.process?.length).toBe(4);
  });

  it('rejects malformed content with field errors', async () => {
    const admin = await s.admin();
    const tooMany = await expectHttpError(admin.admin.catalogue.updateCategory('cat_plumber', { highlights: Array.from({ length: 7 }, (_, i) => `h${i}`) }), 422);
    expect(tooMany.body?.details?.highlights).toBeTruthy();
    const badStep = await expectHttpError(admin.admin.catalogue.updateCategory('cat_plumber', { process: [{ title: 'No body', body: '' }] }), 422);
    expect(badStep.body?.details?.process).toBeTruthy();
    const badFaq = await expectHttpError(admin.admin.catalogue.updateCategory('cat_plumber', { faqs: [{ q: 'Q only' } as { q: string; a: string }] }), 422);
    expect(badFaq.body?.details?.faqs).toBeTruthy();
    const created = await admin.admin.catalogue.createCategory({ name: 'Gardening', iconKey: 'home', imageUrl: null, description: 'Lawns and plants', displayOrder: 99, active: true, highlights: ['Trained gardeners'] });
    expect(created.highlights).toEqual(['Trained gardeners']);
  });
});
