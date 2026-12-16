import { rm } from 'node:fs/promises';
import path from 'node:path';
import type { Api } from '@fixit/api-client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { expectHttpError, startTestServer, type TestServer } from './helpers';

let s: TestServer;
let admin: Api;
let support: Api; // CUSTOMER_SUPPORT: no services, pricing, coupons or banners permissions
let finance: Api; // FINANCE_MANAGER: pricing view + edit only
let bookingManager: Api; // BOOKING_MANAGER: services:view and coupons:view only

beforeAll(async () => {
  s = await startTestServer();
  admin = await s.admin();
  support = await s.admin('customer_support');
  finance = await s.admin('finance_manager');
  bookingManager = await s.admin('booking_manager');
});
afterAll(async () => { await s.close(); });

const audited = async (entityType: string, action: string, entityId?: string) => {
  const logs = await admin.admin.roles.auditLogs({ entityType, pageSize: 200 });
  return logs.items.some((l) => l.action === action && (entityId === undefined || l.entityId === entityId));
};

describe('admin categories', () => {
  it('requires a session and the services permission', async () => {
    await expectHttpError(s.anon.admin.catalogue.categories(), 401);
    await expectHttpError(support.admin.catalogue.categories(), 403);
    await expectHttpError(bookingManager.admin.catalogue.createCategory({ name: 'X', iconKey: 'wrench', displayOrder: 1, active: true }), 403);
    const { api: customer } = await s.customer();
    await expectHttpError(customer.admin.catalogue.categories(), 401);
  });

  it('lists categories in display order', async () => {
    const list = await bookingManager.admin.catalogue.categories();
    expect(list.length).toBeGreaterThan(0);
    expect(list.map((c) => c.displayOrder)).toEqual([...list.map((c) => c.displayOrder)].sort((a, b) => a - b));
    expect(list[0]).toMatchObject({ id: expect.any(String), slug: expect.any(String), servicesCount: expect.any(Number), active: expect.any(Boolean) });
  });

  it('creates a category with a unique slug and writes an audit entry', async () => {
    const before = await admin.admin.catalogue.categories();
    const a = await admin.admin.catalogue.createCategory({ name: 'Solar Panels', iconKey: 'sun', displayOrder: 50, active: true, description: 'Rooftop solar' });
    expect(a).toMatchObject({ name: 'Solar Panels', slug: 'solar-panels', iconKey: 'sun', imageUrl: null, displayOrder: 50, active: true, servicesCount: 0, description: 'Rooftop solar' });
    const b = await admin.admin.catalogue.createCategory({ name: 'Solar panels!', iconKey: 'sun' } as never);
    expect(b.slug).toBe('solar-panels-2');
    expect(b.displayOrder).toBe(before.length + 2);
    expect(await audited('ServiceCategory', 'category.create', a.id)).toBe(true);
  });

  it('validates category input', async () => {
    const e = await expectHttpError(admin.admin.catalogue.createCategory({ name: ' ', iconKey: 'sun', displayOrder: 1, active: true }), 422, 'VALIDATION_ERROR');
    expect(e.body?.details?.name).toBeTruthy();
    await expectHttpError(admin.admin.catalogue.createCategory({ name: 'No icon', iconKey: '', displayOrder: 1, active: true }), 422, 'VALIDATION_ERROR');
    await expectHttpError(admin.admin.catalogue.createCategory({ name: 'Bad', iconKey: 'x', displayOrder: 'first', active: true } as never), 422, 'VALIDATION_ERROR');
    await expectHttpError(admin.admin.catalogue.updateCategory('cat_missing', { name: 'x' }), 404, 'NOT_FOUND');
  });

  it('renaming a category updates its services and rules; a taken slug is refused', async () => {
    const renamed = await admin.admin.catalogue.updateCategory('cat_painting', { name: 'Painting & Decor', servicesCount: 999, id: 'hacked' } as never);
    expect(renamed).toMatchObject({ id: 'cat_painting', name: 'Painting & Decor' });
    expect(renamed.servicesCount).not.toBe(999);
    const services = await admin.admin.catalogue.services({ categoryId: 'cat_painting', pageSize: 100 });
    expect(services.items.length).toBeGreaterThan(0);
    expect(services.items.every((x) => x.categoryName === 'Painting & Decor')).toBe(true);
    expect((await admin.admin.pricing.commissionRules()).find((r) => r.id === 'cr_painting')?.scopeName).toBe('Painting & Decor');
    const other = (await admin.admin.catalogue.categories()).find((c) => c.id !== 'cat_painting')!;
    await expectHttpError(admin.admin.catalogue.updateCategory('cat_painting', { slug: other.slug }), 409, 'DUPLICATE_SLUG');
  });

  it('reorders categories', async () => {
    const list = await admin.admin.catalogue.categories();
    const ids = list.map((c) => c.id).reverse();
    await admin.admin.catalogue.reorderCategories(ids);
    expect((await admin.admin.catalogue.categories()).map((c) => c.id)).toEqual(ids);
    expect(await audited('ServiceCategory', 'category.reorder')).toBe(true);
    await expectHttpError(support.admin.catalogue.reorderCategories(ids), 403);
  });
});

describe('admin services', () => {
  const base = { categoryId: 'cat_ac', name: 'AC duct cleaning', description: 'Deep clean', images: [], price: 79900, visitFee: 4900, durationMinutes: 90, taxRatePercent: 18, additionalCharges: [], options: [], serviceAreaIds: [], active: true, tags: ['new'] };

  it('lists with filters and pagination', async () => {
    const page = await bookingManager.admin.catalogue.services({ categoryId: 'cat_ac', pageSize: 2 });
    expect(page).toMatchObject({ page: 1, pageSize: 2 });
    expect(page.total).toBeGreaterThan(2);
    expect(page.items).toHaveLength(2);
    expect(page.items.every((x) => x.categoryId === 'cat_ac')).toBe(true);
    const inactive = await admin.admin.catalogue.services({ active: false, pageSize: 100 });
    expect(inactive.items.every((x) => !x.active)).toBe(true);
    const found = await admin.admin.catalogue.services({ q: 'gas refill' });
    expect(found.items.some((x) => x.id === 'svc_ac_gas_refill')).toBe(true);
    await expectHttpError(s.anon.admin.catalogue.services(), 401);
    await expectHttpError(finance.admin.catalogue.services(), 403);
  });

  it('creates a service, fills defaults and recounts the category', async () => {
    const before = (await admin.admin.catalogue.categories()).find((c) => c.id === 'cat_ac')!.servicesCount;
    const svc = await admin.admin.catalogue.createService({ ...base, options: [{ id: '', name: 'Sanitise', price: 9900 }], additionalCharges: [{ label: 'Ladder', amount: 5000, optional: true }] });
    expect(svc).toMatchObject({ categoryId: 'cat_ac', name: 'AC duct cleaning', slug: 'ac-duct-cleaning', price: 79900, visitFee: 4900, durationMinutes: 90, rating: 0, ratingCount: 0, completedCount: 0, warrantyDays: null, active: true, tags: ['new'] });
    expect(svc.categoryName).toBeTruthy();
    expect(svc.images.length).toBe(1);
    expect(svc.serviceAreaIds.length).toBeGreaterThan(0);
    expect(svc.options[0]).toMatchObject({ name: 'Sanitise', price: 9900 });
    expect(svc.options[0]!.id).toBeTruthy();
    expect(svc.additionalCharges).toEqual([{ label: 'Ladder', amount: 5000, optional: true }]);
    expect((await admin.admin.catalogue.categories()).find((c) => c.id === 'cat_ac')!.servicesCount).toBe(before + 1);
    expect((await admin.admin.catalogue.createService(base)).slug).toBe('ac-duct-cleaning-2');
    expect(await audited('Service', 'service.create', svc.id)).toBe(true);
    expect(await admin.admin.catalogue.service(svc.id)).toMatchObject({ id: svc.id });
    expect(await admin.admin.catalogue.service(svc.slug)).toMatchObject({ id: svc.id });
    // The public catalogue sees it too.
    expect((await s.anon.catalogue.service(svc.id)).name).toBe('AC duct cleaning');
  });

  it('validates service input', async () => {
    const e = await expectHttpError(admin.admin.catalogue.createService({ ...base, name: '', categoryId: 'nope', price: 0, durationMinutes: 0 }), 422, 'VALIDATION_ERROR');
    expect(Object.keys(e.body?.details ?? {}).sort()).toEqual(['categoryId', 'durationMinutes', 'name', 'price']);
    await expectHttpError(admin.admin.catalogue.updateService('svc_split_ac_service', { price: -5 }), 422, 'VALIDATION_ERROR');
    await expectHttpError(admin.admin.catalogue.updateService('svc_split_ac_service', { categoryId: 'cat_nope' }), 422, 'VALIDATION_ERROR');
    await expectHttpError(admin.admin.catalogue.updateService('svc_split_ac_service', { slug: 'window-ac-service' }), 409, 'DUPLICATE_SLUG');
    await expectHttpError(admin.admin.catalogue.updateService('svc_nope', { price: 100 }), 404);
    await expectHttpError(admin.admin.catalogue.service('svc_nope'), 404);
    await expectHttpError(bookingManager.admin.catalogue.updateService('svc_split_ac_service', { price: 100 }), 403);
  });

  it('updates a service, moves it between categories and keeps counts right', async () => {
    const cats = await admin.admin.catalogue.categories();
    const from = cats.find((c) => c.id === 'cat_ac')!;
    const to = cats.find((c) => c.id === 'cat_painting')!;
    const svc = await admin.admin.catalogue.updateService('svc_window_ac_service', { categoryId: to.id, price: 45900, rating: 5, completedCount: 1 } as never);
    expect(svc).toMatchObject({ categoryId: to.id, categoryName: to.name, price: 45900 });
    expect(svc.rating).not.toBe(5);
    const after = await admin.admin.catalogue.categories();
    expect(after.find((c) => c.id === from.id)!.servicesCount).toBe(from.servicesCount - 1);
    expect(after.find((c) => c.id === to.id)!.servicesCount).toBe(to.servicesCount + 1);
    const off = await admin.admin.catalogue.updateService('svc_window_ac_service', { active: false });
    expect(off.active).toBe(false);
    expect((await admin.admin.catalogue.categories()).find((c) => c.id === to.id)!.servicesCount).toBe(to.servicesCount);
    expect(await audited('Service', 'service.update', 'svc_window_ac_service')).toBe(true);
  });
});

describe('image upload', () => {
  const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0]);

  it('stores an image and returns a working URL', async () => {
    const { url } = await support.admin.catalogue.uploadImage(new File([PNG], 'tiny.png', { type: 'image/png' }));
    const parsed = new URL(url);
    const key = decodeURIComponent(parsed.pathname.split('/files/')[1]!);
    expect(key).toMatch(/^images\/[0-9a-f]{32}\.png$/);
    try {
      // The test config's public URL has no port, so fetch the same path on the listening server.
      const res = await fetch(`${s.baseUrl}/files/${key}${parsed.search}`);
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toBe('image/png');
      expect(new Uint8Array(await res.arrayBuffer())).toEqual(PNG);
      expect((await fetch(`${s.baseUrl}/files/${key}${parsed.search.replace(/sig=\w/, 'sig=')}`)).status).toBe(403);
    } finally {
      await rm(path.resolve(s.built.cfg.uploadDir, key), { force: true });
    }
  });

  it('rejects missing files, non-images and mismatched types', async () => {
    await expectHttpError(s.anon.admin.catalogue.uploadImage(new File([PNG], 'tiny.png', { type: 'image/png' })), 401);
    await expectHttpError(admin.admin.catalogue.uploadImage(new File(['<script>alert(1)</script>'], 'evil.png', { type: 'image/png' })), 422, 'VALIDATION_ERROR');
    await expectHttpError(admin.admin.catalogue.uploadImage(new File([PNG], 'tiny.html', { type: 'image/png' })), 422, 'VALIDATION_ERROR');
    await expectHttpError(admin.admin.catalogue.uploadImage(new File([PNG], 'tiny.gif', { type: 'image/gif' })), 422, 'VALIDATION_ERROR');
    await expectHttpError(admin.admin.catalogue.uploadImage(new File(['%PDF-1.4'], 'doc.pdf', { type: 'application/pdf' })), 422, 'VALIDATION_ERROR');
    await expectHttpError(admin.admin.catalogue.uploadImage(new File([], 'empty.png', { type: 'image/png' })), 422, 'VALIDATION_ERROR');
  });
});

describe('admin service areas', () => {
  it('lists, creates and updates areas', async () => {
    const list = await bookingManager.admin.catalogue.areas();
    expect(list[0]).toMatchObject({ id: 'area_sudhama_nagar', pincodes: ['560027'] });
    const a = await admin.admin.catalogue.createArea({ name: ' Indiranagar ', city: '', pincodes: ['560038', ' 560008 '], active: true });
    expect(a).toMatchObject({ name: 'Indiranagar', city: 'Bengaluru', pincodes: ['560038', '560008'], active: true });
    const updated = await admin.admin.catalogue.updateArea(a.id, { active: false, pincodes: ['560038'] });
    expect(updated).toMatchObject({ id: a.id, active: false, pincodes: ['560038'] });
    expect((await admin.admin.catalogue.areas()).some((x) => x.id === a.id)).toBe(true);
    expect(await audited('ServiceArea', 'area.create', a.id)).toBe(true);
    expect(await audited('ServiceArea', 'area.update', a.id)).toBe(true);
  });

  it('validates and guards areas', async () => {
    await expectHttpError(admin.admin.catalogue.createArea({ name: '', city: 'X', pincodes: ['560001'], active: true }), 422, 'VALIDATION_ERROR');
    const e = await expectHttpError(admin.admin.catalogue.createArea({ name: 'Bad', city: 'X', pincodes: ['5600'], active: true }), 422, 'VALIDATION_ERROR');
    expect(e.body?.details?.pincodes).toBeTruthy();
    await expectHttpError(admin.admin.catalogue.updateArea('area_jayanagar', { pincodes: ['abc'] }), 422, 'VALIDATION_ERROR');
    await expectHttpError(admin.admin.catalogue.updateArea('area_nope', { active: false }), 404);
    await expectHttpError(s.anon.admin.catalogue.areas(), 401);
    await expectHttpError(support.admin.catalogue.areas(), 403);
    await expectHttpError(bookingManager.admin.catalogue.createArea({ name: 'A', city: 'B', pincodes: ['560001'], active: true }), 403);
  });
});

describe('commission rules', () => {
  it('lists rules and previews a split', async () => {
    const rules = await finance.admin.pricing.commissionRules();
    expect(rules.map((r) => r.id)).toEqual(expect.arrayContaining(['cr_global', 'cr_ac_install']));
    // Global rule: 20% with a ₹49 minimum platform fee.
    expect(await finance.admin.pricing.preview(100000)).toMatchObject({ platform: 20000, technician: 80000, ratePercent: 20 });
    expect(await finance.admin.pricing.preview(10000)).toMatchObject({ platform: 4900, technician: 5100 });
    // Service rule wins over the global one: 18%.
    const p = await finance.admin.pricing.preview(100000, 'svc_ac_install');
    expect(p).toMatchObject({ platform: 18000, technician: 82000, ratePercent: 18 });
    expect(p.tax).toBe(Math.round(100000 * (await admin.admin.catalogue.service('svc_ac_install')).taxRatePercent / 100));
    await expectHttpError(finance.admin.pricing.preview(-1), 422, 'VALIDATION_ERROR');
  });

  it('creates and updates rules, keeping the default rate in settings in step', async () => {
    const r = await admin.admin.pricing.createCommissionRule({ scope: 'SERVICE', scopeId: 'svc_split_ac_service', ratePercent: 12, minPlatformFee: 2500, effectiveFrom: new Date().toISOString(), active: true });
    expect(r).toMatchObject({ scope: 'SERVICE', scopeId: 'svc_split_ac_service', scopeName: 'Split AC service', ratePercent: 12, minPlatformFee: 2500, active: true });
    expect((await admin.admin.pricing.preview(100000, 'svc_split_ac_service')).ratePercent).toBe(12);
    const off = await finance.admin.pricing.updateCommissionRule(r.id, { active: false });
    expect(off.active).toBe(false);
    expect((await admin.admin.pricing.preview(100000, 'svc_split_ac_service')).ratePercent).toBe(20);

    const g = await finance.admin.pricing.updateCommissionRule('cr_global', { ratePercent: 22 });
    expect(g).toMatchObject({ id: 'cr_global', scopeName: 'All services', ratePercent: 22 });
    expect((await admin.admin.settings.get()).commission.defaultRatePercent).toBe(22);
    await finance.admin.pricing.updateCommissionRule('cr_global', { ratePercent: 20 });
    expect(await audited('CommissionRule', 'commission.create', r.id)).toBe(true);
    expect(await audited('CommissionRule', 'commission.update', 'cr_global')).toBe(true);
  });

  it('validates and guards rules', async () => {
    const rule = { scope: 'CATEGORY' as const, scopeId: 'cat_ac', ratePercent: 10, minPlatformFee: 0, effectiveFrom: new Date().toISOString(), active: true };
    await expectHttpError(admin.admin.pricing.createCommissionRule({ ...rule, ratePercent: 101 }), 422, 'VALIDATION_ERROR');
    const e = await expectHttpError(admin.admin.pricing.createCommissionRule({ ...rule, scopeId: 'cat_nope' }), 422, 'VALIDATION_ERROR');
    expect(e.body?.details?.scopeId).toBeTruthy();
    await expectHttpError(admin.admin.pricing.createCommissionRule({ ...rule, scope: 'EVERYTHING' as never }), 422, 'VALIDATION_ERROR');
    await expectHttpError(admin.admin.pricing.updateCommissionRule('cr_global', { ratePercent: -1 }), 422, 'VALIDATION_ERROR');
    await expectHttpError(admin.admin.pricing.updateCommissionRule('cr_nope', { ratePercent: 5 }), 404);
    await expectHttpError(finance.admin.pricing.createCommissionRule(rule), 403); // has pricing:edit but not pricing:create
    await expectHttpError(support.admin.pricing.commissionRules(), 403);
    await expectHttpError(s.anon.admin.pricing.commissionRules(), 401);
    await expectHttpError(s.anon.admin.pricing.preview(100), 401);
  });
});

describe('admin coupons', () => {
  const coupon = () => ({ code: 'monsoon25', type: 'PERCENT' as const, value: 25, minAmount: 49900, validFrom: new Date().toISOString(), validTo: new Date(Date.now() + 30 * 86_400_000).toISOString(), eligibleServiceIds: [], firstBookingOnly: false, active: true });

  it('creates, lists, updates and deletes a coupon', async () => {
    const c = await admin.admin.coupons.create({ ...coupon(), maxDiscount: 20000, description: 'Monsoon offer' });
    expect(c).toMatchObject({ code: 'MONSOON25', type: 'PERCENT', value: 25, usedCount: 0, minAmount: 49900, maxDiscount: 20000, usageLimit: null, perUserLimit: null, eligibleServiceIds: [], firstBookingOnly: false, active: true, description: 'Monsoon offer' });
    const list = await bookingManager.admin.coupons.list({ active: true, pageSize: 100 });
    expect(list.items.some((x) => x.id === c.id)).toBe(true);
    expect(list.items.every((x) => x.active)).toBe(true);
    expect(list.total).toBe(list.items.length);

    const updated = await admin.admin.coupons.update(c.id, { value: 30, active: false, usedCount: 77 } as never);
    expect(updated).toMatchObject({ id: c.id, value: 30, active: false, usedCount: 0 });
    expect((await admin.admin.coupons.list({ active: false, pageSize: 100 })).items.some((x) => x.id === c.id)).toBe(true);

    await admin.admin.coupons.delete(c.id);
    expect((await admin.admin.coupons.list({ pageSize: 200 })).items.some((x) => x.id === c.id)).toBe(false);
    await expectHttpError(admin.admin.coupons.delete(c.id), 404);
    for (const action of ['coupon.create', 'coupon.update', 'coupon.delete']) expect(await audited('Coupon', action, c.id)).toBe(true);
  });

  it('refuses duplicate codes and invalid input', async () => {
    const first = await admin.admin.coupons.create({ ...coupon(), code: 'UNIQUE01' });
    const dup = await expectHttpError(admin.admin.coupons.create({ ...coupon(), code: 'unique01' }), 409, 'DUPLICATE_CODE');
    expect(dup.body?.details?.code).toBeTruthy();
    const second = await admin.admin.coupons.create({ ...coupon(), code: 'UNIQUE02' });
    await expectHttpError(admin.admin.coupons.update(second.id, { code: 'unique01' }), 409, 'DUPLICATE_CODE');
    expect((await admin.admin.coupons.update(first.id, { code: 'unique01' })).code).toBe('UNIQUE01');

    const e = await expectHttpError(admin.admin.coupons.create({ ...coupon(), code: 'no', value: 0, validTo: new Date(Date.now() - 86_400_000).toISOString() }), 422, 'VALIDATION_ERROR');
    expect(Object.keys(e.body?.details ?? {}).sort()).toEqual(['code', 'validTo', 'value']);
    await expectHttpError(admin.admin.coupons.create({ ...coupon(), code: 'PCT150', value: 150 }), 422, 'VALIDATION_ERROR');
    await expectHttpError(admin.admin.coupons.create({ ...coupon(), code: 'BADTYPE', type: 'BOGO' as never }), 422, 'VALIDATION_ERROR');
    await expectHttpError(admin.admin.coupons.update(first.id, { value: -1 }), 422, 'VALIDATION_ERROR');
    await expectHttpError(admin.admin.coupons.update('cpn_nope', { value: 5 }), 404);
  });

  it('guards coupons by permission', async () => {
    await expectHttpError(s.anon.admin.coupons.list(), 401);
    await expectHttpError(finance.admin.coupons.list(), 403);
    await expectHttpError(bookingManager.admin.coupons.create(coupon()), 403); // coupons:view only
    const existing = (await admin.admin.coupons.list()).items[0]!;
    await expectHttpError(bookingManager.admin.coupons.update(existing.id, { active: false }), 403);
    await expectHttpError(bookingManager.admin.coupons.delete(existing.id), 403);
  });
});

describe('admin banners', () => {
  it('creates, lists in order, updates and deletes a banner', async () => {
    const b = await admin.admin.banners.create({ title: ' Diwali cleaning ', imageUrl: 'https://example.com/diwali.jpg', displayOrder: 0 } as never);
    expect(b).toMatchObject({ title: 'Diwali cleaning', imageUrl: 'https://example.com/diwali.jpg', actionType: 'NONE', active: true, displayOrder: 0 });
    expect(new Date(b.endsAt).getTime()).toBeGreaterThan(new Date(b.startsAt).getTime());
    const list = await admin.admin.banners.list();
    expect(list[0]!.id).toBe(b.id);
    expect(list.map((x) => x.displayOrder)).toEqual([...list.map((x) => x.displayOrder)].sort((x, y) => x - y));

    const updated = await admin.admin.banners.update(b.id, { actionType: 'URL', actionValue: 'https://fixit.in/diwali', active: false });
    expect(updated).toMatchObject({ id: b.id, actionType: 'URL', actionValue: 'https://fixit.in/diwali', active: false });
    await admin.admin.banners.delete(b.id);
    expect((await admin.admin.banners.list()).some((x) => x.id === b.id)).toBe(false);
    for (const action of ['banner.create', 'banner.update', 'banner.delete']) expect(await audited('Banner', action, b.id)).toBe(true);
  });

  it('validates and guards banners', async () => {
    const banner = { title: 'Offer', imageUrl: 'https://example.com/a.jpg', actionType: 'NONE' as const, startsAt: new Date().toISOString(), endsAt: new Date(Date.now() + 86_400_000).toISOString(), active: true, displayOrder: 9 };
    await expectHttpError(admin.admin.banners.create({ ...banner, title: '' }), 422, 'VALIDATION_ERROR');
    const e = await expectHttpError(admin.admin.banners.create({ ...banner, imageUrl: '' }), 422, 'VALIDATION_ERROR');
    expect(e.body?.details?.imageUrl).toBeTruthy();
    await expectHttpError(admin.admin.banners.create({ ...banner, actionType: 'URL', actionValue: 'javascript:alert(1)' }), 422, 'VALIDATION_ERROR');
    await expectHttpError(admin.admin.banners.create({ ...banner, actionType: 'POPUP' as never }), 422, 'VALIDATION_ERROR');
    await expectHttpError(admin.admin.banners.update('bnr_nope', { active: false }), 404);
    await expectHttpError(admin.admin.banners.delete('bnr_nope'), 404);
    await expectHttpError(s.anon.admin.banners.list(), 401);
    await expectHttpError(support.admin.banners.list(), 403);
    await expectHttpError(bookingManager.admin.banners.create(banner), 403);
  });
});
