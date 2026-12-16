import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addDays, dateKey } from '../src/http/util';
import { createStore, type AppStore } from '../src/store/store';
import { expectHttpError, startTestServer, type TestServer } from './helpers';

let s: TestServer;
beforeAll(async () => { s = await startTestServer(); });
afterAll(async () => { await s.close(); });

/** Direct store access to arrange data that has no public endpoint. */
async function withStore<T>(fn: (store: AppStore) => Promise<T>): Promise<T> {
  return s.built.db.transaction(async (q) => { const store = createStore(q); const out = await fn(store); await store.flush(); return out; });
}

describe('categories', () => {
  it('lists active categories in display order without a session', async () => {
    const list = await s.anon.catalogue.categories();
    expect(list.length).toBeGreaterThan(0);
    expect(list.every((c) => c.active)).toBe(true);
    expect(list.map((c) => c.displayOrder)).toEqual([...list.map((c) => c.displayOrder)].sort((a, b) => a - b));
    expect(list[0]).toMatchObject({ id: expect.any(String), name: expect.any(String), slug: expect.any(String), iconKey: expect.any(String), servicesCount: expect.any(Number) });
  });

  it('hides inactive categories', async () => {
    const before = await s.anon.catalogue.categories();
    const hidden = before.at(-1)!;
    await withStore(async (store) => { (await store.categories.get(hidden.id))!.active = false; });
    try {
      const after = await s.anon.catalogue.categories();
      expect(after.map((c) => c.id)).not.toContain(hidden.id);
      expect(after).toHaveLength(before.length - 1);
    } finally {
      await withStore(async (store) => { (await store.categories.get(hidden.id))!.active = true; });
    }
  });
});

describe('services', () => {
  it('lists active services, most completed first by default, with pagination', async () => {
    const page1 = await s.anon.catalogue.services({ pageSize: 5 });
    expect(page1).toMatchObject({ page: 1, pageSize: 5 });
    expect(page1.items).toHaveLength(5);
    expect(page1.total).toBeGreaterThan(5);
    expect(page1.items.every((x) => x.active)).toBe(true);
    const counts = page1.items.map((x) => x.completedCount);
    expect(counts).toEqual([...counts].sort((a, b) => b - a));
    expect(page1.items[0]).toMatchObject({ id: expect.any(String), slug: expect.any(String), categoryId: expect.any(String), price: expect.any(Number), options: expect.any(Array), serviceAreaIds: expect.any(Array) });

    const page2 = await s.anon.catalogue.services({ pageSize: 5, page: 2 });
    expect(page2.page).toBe(2);
    expect(page2.items.map((x) => x.id)).not.toEqual(page1.items.map((x) => x.id));
    expect(page2.items.some((x) => page1.items.some((y) => y.id === x.id))).toBe(false);
  });

  it('sorts by price and rating', async () => {
    const asc = (await s.anon.catalogue.services({ sort: 'price_asc', pageSize: 200 })).items.map((x) => x.price);
    expect(asc).toEqual([...asc].sort((a, b) => a - b));
    const desc = (await s.anon.catalogue.services({ sort: 'price_desc', pageSize: 200 })).items.map((x) => x.price);
    expect(desc).toEqual([...desc].sort((a, b) => b - a));
    const rating = (await s.anon.catalogue.services({ sort: 'rating', pageSize: 200 })).items.map((x) => x.rating);
    expect(rating).toEqual([...rating].sort((a, b) => b - a));
    expect((await s.anon.catalogue.services({ sort: 'newest', pageSize: 200 })).total).toBe(asc.length);
    // A generic field sort still works.
    const byName = (await s.anon.catalogue.services({ sort: 'name:asc' as never, pageSize: 200 })).items.map((x) => x.name);
    expect(byName).toEqual([...byName].sort((a, b) => a.localeCompare(b)));
  });

  it('filters by category id or slug, area, price range and search text', async () => {
    const all = (await s.anon.catalogue.services({ pageSize: 200 })).items;
    const cat = (await s.anon.catalogue.categories()).find((c) => all.some((x) => x.categoryId === c.id))!;
    const expected = all.filter((x) => x.categoryId === cat.id).map((x) => x.id).sort();
    const byId = await s.anon.catalogue.services({ categoryId: cat.id, pageSize: 200 });
    expect(byId.items.map((x) => x.id).sort()).toEqual(expected);
    expect(byId.total).toBe(expected.length);
    const bySlug = await s.anon.catalogue.services({ categoryId: cat.slug, pageSize: 200 });
    expect(bySlug.items.map((x) => x.id).sort()).toEqual(expected);
    expect((await s.anon.catalogue.services({ categoryId: 'no-such-category' })).total).toBe(0);

    const areaId = all[0]!.serviceAreaIds[0]!;
    const inArea = await s.anon.catalogue.services({ areaId, pageSize: 200 });
    expect(inArea.total).toBe(all.filter((x) => x.serviceAreaIds.includes(areaId)).length);
    expect(inArea.items.every((x) => x.serviceAreaIds.includes(areaId))).toBe(true);

    const prices = all.map((x) => x.price).sort((a, b) => a - b);
    const min = prices[Math.floor(prices.length / 3)]!;
    const max = prices[Math.floor((prices.length * 2) / 3)]!;
    const ranged = await s.anon.catalogue.services({ minPrice: min, maxPrice: max, pageSize: 200 });
    expect(ranged.total).toBe(all.filter((x) => x.price >= min && x.price <= max).length);
    expect(ranged.items.every((x) => x.price >= min && x.price <= max)).toBe(true);
    expect((await s.anon.catalogue.services({ minPrice: min, pageSize: 200 })).total).toBe(all.filter((x) => x.price >= min).length);

    const word = all[0]!.name.split(' ')[0]!;
    const found = await s.anon.catalogue.services({ q: word, pageSize: 200 });
    expect(found.items.map((x) => x.id)).toContain(all[0]!.id);
    expect((await s.anon.catalogue.services({ q: 'zzz-no-such-service-zzz' })).total).toBe(0);
  });

  it('returns a service by id or slug and hides inactive ones everywhere', async () => {
    const svc = (await s.anon.catalogue.services({ pageSize: 1 })).items[0]!;
    expect(await s.anon.catalogue.service(svc.id)).toEqual(svc);
    expect((await s.anon.catalogue.service(svc.slug)).id).toBe(svc.id);
    await expectHttpError(s.anon.catalogue.service('no-such-service'), 404, 'NOT_FOUND');

    const total = (await s.anon.catalogue.services({ pageSize: 1 })).total;
    await withStore(async (store) => { (await store.services.get(svc.id))!.active = false; });
    try {
      await expectHttpError(s.anon.catalogue.service(svc.id), 404, 'NOT_FOUND');
      await expectHttpError(s.anon.catalogue.service(svc.slug), 404, 'NOT_FOUND');
      const list = await s.anon.catalogue.services({ pageSize: 200 });
      expect(list.total).toBe(total - 1);
      expect(list.items.map((x) => x.id)).not.toContain(svc.id);
      const featured = await s.anon.catalogue.featured();
      expect([...featured.popular, ...featured.recommended, ...featured.recent].map((x) => x.id)).not.toContain(svc.id);
    } finally {
      await withStore(async (store) => { (await store.services.get(svc.id))!.active = true; });
    }
  });
});

describe('featured', () => {
  it('returns popular, recommended and recent lists to anonymous callers', async () => {
    const f = await s.anon.catalogue.featured();
    expect(f.popular.length).toBeGreaterThan(0);
    expect(f.popular.length).toBeLessThanOrEqual(8);
    expect(f.recommended.length).toBeLessThanOrEqual(8);
    expect(f.recent.length).toBeGreaterThan(0);
    expect(f.recent.length).toBeLessThanOrEqual(6);
    const counts = f.popular.map((x) => x.completedCount);
    expect(counts).toEqual([...counts].sort((a, b) => b - a));
    expect(f.recommended.every((x) => x.tags.includes('popular') || x.rating >= 4.5)).toBe(true);
    expect([...f.popular, ...f.recommended, ...f.recent].every((x) => x.active)).toBe(true);
  });

  it('limits every list to the requested area', async () => {
    const areaId = (await s.anon.catalogue.areas())[0]!.id;
    const f = await s.anon.catalogue.featured(areaId);
    expect([...f.popular, ...f.recommended, ...f.recent].every((x) => x.serviceAreaIds.includes(areaId))).toBe(true);
    const none = await s.anon.catalogue.featured('no-such-area');
    expect(none).toEqual({ popular: [], recommended: [], recent: [], newest: [], categories: [] });
  });

  it('shows a signed-in customer the services they booked recently', async () => {
    const { api, id } = await s.customer();
    const booked = await withStore(async (store) => new Set((await store.bookings.find({ customerId: id })).flatMap((b) => b.items.map((i) => i.serviceId))));
    expect(booked.size).toBeGreaterThan(0);
    const f = await api.catalogue.featured();
    expect(f.recent.length).toBeGreaterThan(0);
    expect(f.recent.every((x) => booked.has(x.id))).toBe(true);
  });
});

describe('banners', () => {
  it('lists only active banners inside their date window, in display order', async () => {
    const list = await s.anon.catalogue.banners();
    const now = Date.now();
    expect(list.length).toBeGreaterThan(0);
    expect(list.every((b) => b.active && new Date(b.startsAt).getTime() <= now && new Date(b.endsAt).getTime() >= now)).toBe(true);
    expect(list.map((b) => b.displayOrder)).toEqual([...list.map((b) => b.displayOrder)].sort((a, b) => a - b));
    expect(list[0]).toMatchObject({ id: expect.any(String), title: expect.any(String), imageUrl: expect.any(String), actionType: expect.any(String) });

    const [first, second] = list;
    const originalEnd = first!.endsAt;
    await withStore(async (store) => {
      (await store.banners.get(first!.id))!.endsAt = new Date(now - 60_000).toISOString();
      if (second) (await store.banners.get(second.id))!.active = false;
    });
    try {
      const ids = (await s.anon.catalogue.banners()).map((b) => b.id);
      expect(ids).not.toContain(first!.id);
      if (second) expect(ids).not.toContain(second.id);
    } finally {
      await withStore(async (store) => {
        (await store.banners.get(first!.id))!.endsAt = originalEnd;
        if (second) (await store.banners.get(second.id))!.active = true;
      });
    }
  });
});

describe('service areas', () => {
  it('lists active areas and checks a pincode', async () => {
    const areas = await s.anon.catalogue.areas();
    expect(areas.length).toBeGreaterThan(0);
    expect(areas.every((a) => a.active)).toBe(true);
    expect(areas[0]).toMatchObject({ id: expect.any(String), name: expect.any(String), city: expect.any(String), pincodes: expect.any(Array) });

    const pincode = areas[0]!.pincodes[0]!;
    const hit = await s.anon.catalogue.checkArea(pincode);
    expect(hit.serviceable).toBe(true);
    expect(hit.area?.pincodes).toContain(pincode);
    expect(await s.anon.catalogue.checkArea('999999')).toEqual({ serviceable: false });
  });

  it('rejects a malformed pincode with field details', async () => {
    for (const bad of ['', '5600', '56000a', '5600011']) {
      const e = await expectHttpError(s.anon.catalogue.checkArea(bad), 422, 'VALIDATION_ERROR');
      expect(e.body?.message).toBe('Enter a valid 6-digit pincode');
      expect(e.body?.details?.pincode).toEqual(['Invalid pincode']);
    }
  });

  it('does not serve a pincode whose area is inactive', async () => {
    const area = (await s.anon.catalogue.areas()).at(-1)!;
    const others = (await s.anon.catalogue.areas()).filter((a) => a.id !== area.id).flatMap((a) => a.pincodes);
    const pincode = area.pincodes.find((p) => !others.includes(p))!;
    await withStore(async (store) => { (await store.areas.get(area.id))!.active = false; });
    try {
      expect((await s.anon.catalogue.areas()).map((a) => a.id)).not.toContain(area.id);
      expect(await s.anon.catalogue.checkArea(pincode)).toEqual({ serviceable: false });
    } finally {
      await withStore(async (store) => { (await store.areas.get(area.id))!.active = true; });
    }
  });
});

describe('FAQs', () => {
  it('returns question and answer pairs', async () => {
    const faqs = await s.anon.catalogue.faqs();
    expect(faqs.length).toBeGreaterThan(0);
    expect(faqs.every((f) => typeof f.q === 'string' && typeof f.a === 'string')).toBe(true);
  });
});

describe('service reviews', () => {
  it('lists reviews of bookings that included the service, newest first, with pagination', async () => {
    // Pick the seeded service with the most reviews.
    const counts = await withStore(async (store) => {
      const out = new Map<string, Set<string>>();
      const reviewed = new Set((await store.reviews.all()).map((r) => r.bookingId));
      for (const b of await store.bookings.all()) {
        if (!reviewed.has(b.id)) continue;
        for (const i of b.items) { if (!out.has(i.serviceId)) out.set(i.serviceId, new Set()); out.get(i.serviceId)!.add(b.id); }
      }
      return out;
    });
    const [serviceId, bookingIds] = [...counts.entries()].sort((a, b) => b[1].size - a[1].size)[0]!;
    expect(bookingIds.size).toBeGreaterThan(1);

    const all = await s.anon.catalogue.reviews(serviceId, { pageSize: 200 });
    expect(all.total).toBe(bookingIds.size);
    expect(all.items.every((r) => bookingIds.has(r.bookingId))).toBe(true);
    expect(all.items.map((r) => r.createdAt)).toEqual([...all.items.map((r) => r.createdAt)].sort((a, b) => b.localeCompare(a)));
    expect(all.items[0]).toMatchObject({ id: expect.any(String), bookingId: expect.any(String), rating: expect.any(Number), createdAt: expect.any(String), customerName: expect.any(String) });

    const first = await s.anon.catalogue.reviews(serviceId, { pageSize: 1 });
    const second = await s.anon.catalogue.reviews(serviceId, { pageSize: 1, page: 2 });
    expect(first).toMatchObject({ page: 1, pageSize: 1, total: bookingIds.size });
    expect(first.items[0]!.id).toBe(all.items[0]!.id);
    expect(second.items[0]!.id).toBe(all.items[1]!.id);

    const byRating = (await s.anon.catalogue.reviews(serviceId, { pageSize: 200, sort: 'rating:asc' })).items.map((r) => r.rating);
    expect(byRating).toEqual([...byRating].sort((a, b) => a - b));
    expect((await s.anon.catalogue.reviews(serviceId, { q: 'zzz-no-such-text-zzz' })).total).toBe(0);

    // The slug works too.
    const svc = await s.anon.catalogue.service(serviceId);
    expect((await s.anon.catalogue.reviews(svc.slug)).total).toBe(bookingIds.size);
  });

  it('answers 404 for an unknown service', async () => {
    await expectHttpError(s.anon.catalogue.reviews('no-such-service'), 404, 'NOT_FOUND');
  });
});

describe('slots', () => {
  const day = (offset: number) => dateKey(addDays(new Date(), offset));

  it('lists the slots of a day without a session', async () => {
    const slots = await s.anon.catalogue.slots(['svc_split_ac_service'], day(1));
    // 08:00 to 20:00 in one-hour slots.
    expect(slots).toHaveLength(12);
    expect(slots[0]).toMatchObject({ id: `slot_${day(1)}_0800`, start: expect.any(String), end: expect.any(String), available: expect.any(Boolean), capacityLeft: expect.any(Number) });
    expect(slots.at(-1)!.id).toBe(`slot_${day(1)}_1900`);
    expect(slots.some((x) => x.available)).toBe(true);
    expect(slots.every((x) => x.available === ((x.capacityLeft ?? 0) > 0))).toBe(true);
    expect(new Date(slots[0]!.end).getTime() - new Date(slots[0]!.start).getTime()).toBe(3_600_000);
    // Service slugs, unknown ids and no ids at all are accepted.
    const svc = await s.anon.catalogue.service('svc_split_ac_service');
    expect(await s.anon.catalogue.slots([svc.slug, 'no-such-service'], day(1))).toHaveLength(12);
    expect(await s.anon.catalogue.slots([], day(1))).toHaveLength(12);
  });

  it('marks past slots unavailable and returns nothing beyond the booking horizon', async () => {
    const yesterday = await s.anon.catalogue.slots(['svc_split_ac_service'], day(-1));
    expect(yesterday).toHaveLength(12);
    expect(yesterday.every((x) => !x.available && x.capacityLeft === 0)).toBe(true);
    expect(await s.anon.catalogue.slots(['svc_split_ac_service'], day(13))).toHaveLength(12);
    expect(await s.anon.catalogue.slots(['svc_split_ac_service'], day(16))).toEqual([]);
  });

  it('validates the date', async () => {
    await expectHttpError(s.anon.catalogue.slots(['svc_split_ac_service'], 'tomorrow'), 422, 'VALIDATION_ERROR');
    await expectHttpError(s.anon.catalogue.slots(['svc_split_ac_service'], ''), 422, 'VALIDATION_ERROR');
    await expectHttpError(s.anon.catalogue.slots(['svc_split_ac_service'], '2026/01/01'), 422, 'VALIDATION_ERROR');
  });
});
