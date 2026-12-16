import { rm } from 'node:fs/promises';
import path from 'node:path';
import type { Api, Order, OrderStatus, PaymentMethod, PaymentStatus, Product, Transaction } from '@fixit/api-client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addDays, dateKey, inRange, uid } from '../src/http/util';
import { createStore, type AppStore } from '../src/store/store';
import { expectHttpError, SEED, startTestServer, type TestServer } from './helpers';

let s: TestServer;
let admin: Api;
let support: Api; // CUSTOMER_SUPPORT: orders:view only
let finance: Api; // FINANCE_MANAGER: orders:view only
let ops: Api; // OPERATIONS_MANAGER: orders view + edit, no products
let bookingManager: Api; // BOOKING_MANAGER: neither products nor orders
let adminToken: string;
let orderSeq = 9000;
const stored: string[] = [];

beforeAll(async () => {
  s = await startTestServer();
  admin = await s.admin();
  support = await s.admin('customer_support');
  finance = await s.admin('finance_manager');
  ops = await s.admin('operations_manager');
  bookingManager = await s.admin('booking_manager');
  adminToken = (await s.anon.auth.adminLogin('admin@fixit.in', SEED.adminPassword, '123456')).session.accessToken;
});
afterAll(async () => {
  for (const key of stored) await rm(path.resolve(s.built.cfg.uploadDir, key), { force: true });
  await s.close();
});

const sql = async <R,>(text: string, params: unknown[] = []) => (await s.built.db.query<R>(text, params)).rows;
const count = async (text: string, params: unknown[] = []) => Number((await sql<{ n: number }>(`SELECT count(*)::int AS n FROM ${text}`, params))[0]!.n);
const withStore = <T,>(fn: (store: AppStore) => Promise<T>) => s.built.db.transaction(async (q) => { const store = createStore(q); const out = await fn(store); await store.flush(); return out; });
const audited = async (entityType: string, action: string, entityId?: string) => {
  const logs = await admin.admin.roles.auditLogs({ entityType, pageSize: 200 });
  return logs.items.some((l) => l.action === action && (entityId === undefined || l.entityId === entityId));
};
const stockOf = async (id: string) => (await admin.admin.shop.product(id)).stock;

/**
 * A fresh order in a known state, built from two in-stock products and a seeded order's customer and address.
 * `captured` adds the SUCCESS payment a paid order has: 'gateway' as left by a verified gateway payment, 'cash' without a gateway id.
 */
async function makeOrder(opts: { status?: OrderStatus; paymentStatus?: PaymentStatus; paymentMethod?: PaymentMethod; captured?: 'gateway' | 'cash' } = {}): Promise<Order> {
  const template = (await sql<{ doc: Order }>('SELECT doc FROM orders ORDER BY seq LIMIT 1'))[0]!.doc;
  const products = (await sql<{ doc: Product }>(`SELECT doc FROM products WHERE stock >= 20 AND active ORDER BY id LIMIT 2`)).map((r) => r.doc);
  expect(products).toHaveLength(2);
  const items = products.map((p, i) => ({ productId: p.id, name: p.name, imageUrl: p.images[0] ?? null, unitPrice: p.price, quantity: i + 2, stock: p.stock }));
  const subtotal = items.reduce((a, it) => a + it.unitPrice * it.quantity, 0);
  const id = uid('ord');
  const now = new Date().toISOString();
  const order: Order = {
    id, reference: `FO-${orderSeq++}`, customer: template.customer, items, address: template.address, status: opts.status ?? 'PLACED', paymentStatus: opts.paymentStatus ?? 'PAID', paymentMethod: opts.paymentMethod ?? 'UPI',
    subtotal, delivery: 0, discount: 0, total: subtotal, createdAt: now, timeline: [{ status: 'PLACED', at: now }], invoiceUrl: null, trackingRef: null,
  };
  await withStore(async (store) => {
    store.orders.add(order);
    if (opts.captured) store.transactions.add({ id: uid('txn'), orderId: id, reference: `pay_${id}`, customer: { id: order.customer.id, name: order.customer.name }, amount: order.total, method: order.paymentMethod, status: 'SUCCESS', gatewayRef: opts.captured === 'gateway' ? `pay_${id}` : null, createdAt: now, type: 'PAYMENT' });
  });
  return order;
}
const transactionsOf = async (orderId: string) => (await sql<{ doc: Transaction }>('SELECT doc FROM transactions WHERE order_id = $1 ORDER BY seq', [orderId])).map((r) => r.doc);

describe('admin shop access', () => {
  it('requires a session and the products or orders permission', async () => {
    await expectHttpError(s.anon.admin.shop.categories(), 401);
    await expectHttpError(s.anon.admin.shop.products(), 401);
    await expectHttpError(s.anon.admin.shop.orders(), 401);
    await expectHttpError(s.anon.admin.shop.adjustStock('prod_x', 1, 'x'), 401);
    await expectHttpError((await s.customer()).api.admin.shop.orders(), 401);
    await expectHttpError((await s.technician()).api.admin.shop.products(), 401);

    // products:* is held by ADMIN only among these roles.
    for (const api of [support, finance, ops, bookingManager]) {
      await expectHttpError(api.admin.shop.categories(), 403);
      await expectHttpError(api.admin.shop.products(), 403);
      await expectHttpError(api.admin.shop.createCategory({ name: 'Nope', active: true }), 403);
      await expectHttpError(api.admin.shop.adjustStock('prod_x', 1, 'x'), 403);
      await expectHttpError(api.admin.shop.stockHistory('prod_x'), 403);
    }
    // orders: booking managers see nothing; support and finance can look but not change.
    await expectHttpError(bookingManager.admin.shop.orders(), 403);
    await expectHttpError(bookingManager.admin.shop.order('ord_0001'), 403);
    await expectHttpError(bookingManager.admin.shop.orderInvoice('ord_0001'), 403);
    const order = (await support.admin.shop.orders({ pageSize: 1 })).items[0]!;
    expect((await finance.admin.shop.order(order.id)).id).toBe(order.id);
    await expectHttpError(support.admin.shop.updateOrderStatus(order.id, 'CONFIRMED'), 403);
    await expectHttpError(finance.admin.shop.cancelOrder(order.id, 'No', false), 403);
    await expectHttpError(s.anon.admin.shop.cancelOrder(order.id, 'No', false), 401);
    expect((await support.admin.shop.order(order.id)).status).toBe(order.status);
  });
});

describe('admin product categories', () => {
  it('lists categories with their active product counts', async () => {
    const list = await admin.admin.shop.categories();
    expect(list.length).toBeGreaterThan(0);
    const products = (await sql<{ doc: Product }>('SELECT doc FROM products')).map((r) => r.doc);
    for (const c of list) {
      expect(Object.keys(c).sort()).toEqual(['active', 'id', 'name', 'productsCount', 'slug']);
      expect(c.productsCount, c.name).toBe(products.filter((p) => p.categoryId === c.id && p.active).length);
    }
  });

  it('creates categories with unique slugs and validates input', async () => {
    const a = await admin.admin.shop.createCategory({ name: '  Smart Home  ', active: true });
    expect(a).toEqual({ id: expect.any(String), name: 'Smart Home', slug: 'smart-home', active: true, productsCount: 0 });
    const b = await admin.admin.shop.createCategory({ name: 'Smart home!' } as never);
    expect(b).toMatchObject({ slug: 'smart-home-2', active: true });
    await expectHttpError(admin.admin.shop.createCategory({ name: '  ', active: true }), 422, 'VALIDATION_ERROR');
    await expectHttpError(admin.admin.shop.createCategory({ name: 42, active: true } as never), 422, 'VALIDATION_ERROR');
    await expectHttpError(admin.admin.shop.createCategory({ name: 'Typed', active: 'yes' } as never), 422, 'VALIDATION_ERROR');
    expect((await admin.admin.shop.categories()).filter((c) => c.slug.startsWith('smart-home'))).toHaveLength(2);
    expect(await audited('ProductCategory', 'product-category.create', a.id)).toBe(true);
  });

  it('updates a category, renames it on its products and refuses a duplicate slug', async () => {
    const [target, other] = (await admin.admin.shop.categories()).filter((c) => c.productsCount > 0);
    const renamed = await admin.admin.shop.updateCategory(target!.id, { name: ' Tools & Fixtures ', productsCount: 999, id: 'pcat_hijack' } as never);
    expect(renamed).toEqual({ ...target, name: 'Tools & Fixtures' });
    const products = (await admin.admin.shop.products({ categoryId: target!.id, pageSize: 200 })).items;
    expect(products.length).toBeGreaterThan(0);
    expect(products.every((p) => p.categoryName === 'Tools & Fixtures')).toBe(true);

    const dup = await expectHttpError(admin.admin.shop.updateCategory(target!.id, { slug: other!.slug.toUpperCase() }), 409, 'DUPLICATE_SLUG');
    expect(dup.body?.details?.slug).toBeTruthy();
    expect((await admin.admin.shop.updateCategory(target!.id, { slug: 'Tools  Fixtures', active: false })).slug).toBe('tools-fixtures');
    expect((await admin.admin.shop.updateCategory(target!.id, { slug: 'tools-fixtures', active: true })).active).toBe(true); // its own slug is fine
    await expectHttpError(admin.admin.shop.updateCategory(target!.id, { name: ' ' }), 422, 'VALIDATION_ERROR');
    await expectHttpError(admin.admin.shop.updateCategory(target!.id, { slug: '!!!' }), 422, 'VALIDATION_ERROR');
    await expectHttpError(admin.admin.shop.updateCategory('pcat_nope', { name: 'X' }), 404, 'NOT_FOUND');
    expect(await audited('ProductCategory', 'product-category.update', target!.id)).toBe(true);
  });
});

describe('admin products', () => {
  it('lists products with filters, search and pagination', async () => {
    const all = (await sql<{ doc: Product }>('SELECT doc FROM products')).map((r) => r.doc);
    const page = await admin.admin.shop.products({ pageSize: 5 });
    expect(page).toMatchObject({ page: 1, pageSize: 5, total: all.length });
    expect(page.items).toHaveLength(5);
    const page2 = await admin.admin.shop.products({ pageSize: 5, page: 2 });
    expect(page2.items.some((p) => page.items.some((x) => x.id === p.id))).toBe(false);

    const categoryId = all[0]!.categoryId;
    const inCategory = await admin.admin.shop.products({ categoryId, pageSize: 200 });
    expect(inCategory.total).toBe(all.filter((p) => p.categoryId === categoryId).length);
    expect(inCategory.items.every((p) => p.categoryId === categoryId)).toBe(true);

    const low = await admin.admin.shop.products({ lowStock: true, pageSize: 200 });
    expect(low.total).toBe(all.filter((p) => p.stock <= p.lowStockThreshold).length);
    expect(low.total).toBeGreaterThan(0);
    expect(low.items.every((p) => p.stock <= p.lowStockThreshold)).toBe(true);

    const inactive = await admin.admin.shop.products({ active: false, pageSize: 200 });
    expect(inactive.total).toBe(all.filter((p) => !p.active).length);
    expect((await admin.admin.shop.products({ active: true, lowStock: true, categoryId, pageSize: 200 })).items.every((p) => p.active && p.stock <= p.lowStockThreshold && p.categoryId === categoryId)).toBe(true);

    const found = await admin.admin.shop.products({ q: all[4]!.name.toUpperCase() });
    expect(found.items.map((p) => p.id)).toContain(all[4]!.id);
    const sorted = await admin.admin.shop.products({ sort: 'price:asc', pageSize: 200 });
    expect(sorted.items.map((p) => p.price)).toEqual([...sorted.items.map((p) => p.price)].sort((a, b) => a - b));
  });

  it('returns a product by id or slug', async () => {
    const p = (await admin.admin.shop.products({ pageSize: 1 })).items[0]!;
    expect(await admin.admin.shop.product(p.id)).toEqual(p);
    expect((await admin.admin.shop.product(p.slug)).id).toBe(p.id);
    await expectHttpError(admin.admin.shop.product('prod_nope'), 404, 'NOT_FOUND');
  });

  it('creates a product with opening stock history and keeps the category count right', async () => {
    const category = (await admin.admin.shop.categories())[0]!;
    const created = await admin.admin.shop.createProduct({
      categoryId: category.id, name: '  Cordless Drill 12V ', description: 'Compact drill', images: ['https://example.com/drill.jpg'], price: 249_900.4, mrp: 299_900, stock: 12, lowStockThreshold: 3, active: true, unit: 'piece',
      rating: 5, ratingCount: 900, id: 'prod_hijack', slug: 'chosen-by-client',
    } as never);
    expect(created).toEqual({
      id: expect.stringMatching(/^prod_/), categoryId: category.id, categoryName: category.name, name: 'Cordless Drill 12V', slug: 'cordless-drill-12v', description: 'Compact drill', images: ['https://example.com/drill.jpg'],
      price: 249_900, mrp: 299_900, stock: 12, lowStockThreshold: 3, active: true, rating: 0, ratingCount: 0, unit: 'piece',
    });
    expect(created.id).not.toBe('prod_hijack');
    expect(await admin.admin.shop.stockHistory(created.id)).toEqual([{ at: expect.any(String), delta: 12, reason: 'Initial stock', by: expect.any(String), balance: 12 }]);
    expect((await admin.admin.shop.categories()).find((c) => c.id === category.id)!.productsCount).toBe(category.productsCount + 1);

    // Same name again gets the next slug; defaults apply when fields are left out.
    const second = await admin.admin.shop.createProduct({ categoryId: category.id, name: 'Cordless drill 12V', price: 100 } as never);
    expect(second).toMatchObject({ slug: 'cordless-drill-12v-2', description: '', mrp: null, stock: 0, lowStockThreshold: 10, active: true });
    expect(second.images).toHaveLength(1);
    expect(second).not.toHaveProperty('unit');
    expect(await audited('Product', 'product.create', created.id)).toBe(true);
  });

  it('validates product input', async () => {
    const category = (await admin.admin.shop.categories())[0]!;
    const e = await expectHttpError(admin.admin.shop.createProduct({ categoryId: 'pcat_nope', name: ' ', description: '', images: [], price: 0, mrp: null, stock: 0, lowStockThreshold: 0, active: true }), 422, 'VALIDATION_ERROR');
    expect(Object.keys(e.body?.details ?? {}).sort()).toEqual(['categoryId', 'name', 'price']);
    const base = { categoryId: category.id, name: 'Valid name', description: '', images: [], price: 5000, mrp: null, stock: 0, lowStockThreshold: 0, active: true };
    expect((await expectHttpError(admin.admin.shop.createProduct({ ...base, mrp: 4000 }), 422, 'VALIDATION_ERROR')).body?.details?.mrp).toBeTruthy();
    expect((await expectHttpError(admin.admin.shop.createProduct({ ...base, stock: -1 }), 422, 'VALIDATION_ERROR')).body?.details?.stock).toBeTruthy();
    expect((await expectHttpError(admin.admin.shop.createProduct({ ...base, stock: 1.5 }), 422, 'VALIDATION_ERROR')).body?.details?.stock).toBeTruthy();
    expect((await expectHttpError(admin.admin.shop.createProduct({ ...base, images: 'https://x/y.jpg' } as never), 422, 'VALIDATION_ERROR')).body?.details?.images).toBeTruthy();
    expect((await expectHttpError(admin.admin.shop.createProduct({ ...base, price: '5000' } as never), 422, 'VALIDATION_ERROR')).body?.details?.price).toBeTruthy();
    expect((await admin.admin.shop.products({ q: 'Valid name' })).total).toBe(0);
  });

  it('updates a product: whitelisted fields, slug uniqueness, category move and counts', async () => {
    const [from, to] = await admin.admin.shop.categories();
    const p = await admin.admin.shop.createProduct({ categoryId: from!.id, name: 'Patch Me', description: '', images: [], price: 10_000, mrp: 12_000, stock: 5, lowStockThreshold: 2, active: true });
    const other = (await admin.admin.shop.products({ pageSize: 1, sort: 'price:asc' })).items[0]!;
    const counts = async () => Object.fromEntries((await admin.admin.shop.categories()).map((c) => [c.id, c.productsCount]));
    const before = await counts();

    const updated = await admin.admin.shop.updateProduct(p.id, { name: ' Patched ', price: 11_000.4, description: 'New text', images: ['https://example.com/a.png', 'https://example.com/b.png'], unit: 'box', rating: 5, ratingCount: 10, id: 'prod_hijack', categoryName: 'Hijack' } as never);
    expect(updated).toEqual({ ...p, name: 'Patched', price: 11_000, description: 'New text', images: ['https://example.com/a.png', 'https://example.com/b.png'], unit: 'box' });

    await expectHttpError(admin.admin.shop.updateProduct(p.id, { slug: other.slug }), 409, 'DUPLICATE_SLUG');
    expect((await admin.admin.shop.updateProduct(p.id, { slug: 'Patched Product' })).slug).toBe('patched-product');
    expect((await admin.admin.shop.product('patched-product')).id).toBe(p.id);
    await expectHttpError(admin.admin.shop.updateProduct(p.id, { name: ' ' }), 422, 'VALIDATION_ERROR');
    await expectHttpError(admin.admin.shop.updateProduct(p.id, { price: 0 }), 422, 'VALIDATION_ERROR');
    await expectHttpError(admin.admin.shop.updateProduct(p.id, { price: 13_000 }), 422, 'VALIDATION_ERROR'); // above the MRP
    await expectHttpError(admin.admin.shop.updateProduct(p.id, { mrp: 9_000 }), 422, 'VALIDATION_ERROR');
    expect((await admin.admin.shop.updateProduct(p.id, { price: 13_000, mrp: null })).mrp).toBeNull();
    await expectHttpError(admin.admin.shop.updateProduct(p.id, { categoryId: 'pcat_nope' }), 422, 'VALIDATION_ERROR');
    await expectHttpError(admin.admin.shop.updateProduct(p.id, { stock: -4 }), 422, 'VALIDATION_ERROR');
    await expectHttpError(admin.admin.shop.updateProduct('prod_nope', { name: 'X' }), 404, 'NOT_FOUND');

    const moved = await admin.admin.shop.updateProduct(p.id, { categoryId: to!.id });
    expect(moved).toMatchObject({ categoryId: to!.id, categoryName: to!.name });
    expect(await counts()).toEqual({ ...before, [from!.id]: before[from!.id]! - 1, [to!.id]: before[to!.id]! + 1 });
    await admin.admin.shop.updateProduct(p.id, { active: false });
    expect(await counts()).toEqual({ ...before, [from!.id]: before[from!.id]! - 1 });

    // Editing the stock field is recorded as a stock movement.
    expect((await admin.admin.shop.updateProduct(p.id, { stock: 9, lowStockThreshold: 4 })).stock).toBe(9);
    expect((await admin.admin.shop.updateProduct(p.id, { stock: 9 })).stock).toBe(9);
    expect((await admin.admin.shop.stockHistory(p.id)).map((h) => [h.delta, h.reason, h.balance])).toEqual([[4, 'Manual edit', 9], [5, 'Initial stock', 5]]);
    expect(await audited('Product', 'product.update', p.id)).toBe(true);
  });

  it('adjusts stock up and down with history, and never below zero', async () => {
    const category = (await admin.admin.shop.categories())[0]!;
    const p = await admin.admin.shop.createProduct({ categoryId: category.id, name: 'Stock Probe', description: '', images: [], price: 5_000, mrp: null, stock: 10, lowStockThreshold: 2, active: true });
    expect((await admin.admin.shop.adjustStock(p.id, 5, ' Supplier delivery ')).stock).toBe(15);
    expect((await admin.admin.shop.adjustStock(p.slug, -12, 'Damaged in storage')).stock).toBe(3);
    expect(await admin.admin.shop.stockHistory(p.id)).toEqual([
      { at: expect.any(String), delta: -12, reason: 'Damaged in storage', by: expect.any(String), balance: 3 },
      { at: expect.any(String), delta: 5, reason: 'Supplier delivery', by: expect.any(String), balance: 15 },
      { at: expect.any(String), delta: 10, reason: 'Initial stock', by: expect.any(String), balance: 10 },
    ]);

    const e = await expectHttpError(admin.admin.shop.adjustStock(p.id, -4, 'Too many'), 409, 'OUT_OF_STOCK');
    expect(e.body?.message).toContain('Only 3');
    await expectHttpError(admin.admin.shop.adjustStock(p.id, 0, 'Nothing'), 422, 'VALIDATION_ERROR');
    await expectHttpError(admin.admin.shop.adjustStock(p.id, 1.5, 'Half'), 422, 'VALIDATION_ERROR');
    await expectHttpError(admin.admin.shop.adjustStock(p.id, '2' as never, 'String'), 422, 'VALIDATION_ERROR');
    await expectHttpError(admin.admin.shop.adjustStock(p.id, 2, '  '), 422, 'VALIDATION_ERROR');
    await expectHttpError(admin.admin.shop.adjustStock('prod_nope', 2, 'Missing'), 404, 'NOT_FOUND');
    await expectHttpError(admin.admin.shop.stockHistory('prod_nope'), 404, 'NOT_FOUND');
    expect(await stockOf(p.id)).toBe(3);
    expect(await admin.admin.shop.stockHistory(p.id)).toHaveLength(3);
    expect((await admin.admin.shop.adjustStock(p.id, -3, 'Sold offline')).stock).toBe(0);
    expect(await audited('Product', 'product.stock.adjust', p.id)).toBe(true);

    // A retried request with the same Idempotency-Key moves the stock once.
    const send = () => s.raw('POST', `/admin/shop/products/${p.id}/stock`, { token: adminToken, body: { delta: 7, reason: 'Restock' }, headers: { 'Idempotency-Key': 'restock-once' } });
    const [first, second] = [await send(), await send()];
    expect([first.status, second.status]).toEqual([200, 200]);
    expect(await second.json()).toEqual(await first.json());
    expect(await stockOf(p.id)).toBe(7);
    expect((await admin.admin.shop.stockHistory(p.id)).filter((h) => h.reason === 'Restock')).toHaveLength(1);
  });
});

describe('admin orders', () => {
  it('lists orders with status, customer and date filters in SQL', async () => {
    const all = (await sql<{ doc: Order }>('SELECT doc FROM orders')).map((r) => r.doc);
    const page = await support.admin.shop.orders({ pageSize: 6 });
    expect(page).toMatchObject({ page: 1, pageSize: 6, total: all.length });
    expect(page.items).toHaveLength(6);
    expect(page.items[0]).toMatchObject({ id: expect.any(String), reference: expect.stringMatching(/^FO-/), customer: { id: expect.any(String), name: expect.any(String), phone: expect.any(String) }, items: expect.any(Array), status: expect.any(String), total: expect.any(Number), timeline: expect.any(Array) });
    const page2 = await support.admin.shop.orders({ pageSize: 6, page: 2 });
    expect(page2.items.some((o) => page.items.some((x) => x.id === o.id))).toBe(false);

    const delivered = await support.admin.shop.orders({ status: 'DELIVERED', pageSize: 200 });
    expect(delivered.total).toBe(all.filter((o) => o.status === 'DELIVERED').length);
    expect(delivered.total).toBeGreaterThan(0);
    expect(delivered.items.every((o) => o.status === 'DELIVERED')).toBe(true);

    const from = dateKey(addDays(new Date(), -20));
    const to = dateKey(addDays(new Date(), -5));
    const ranged = await support.admin.shop.orders({ from, to, pageSize: 200 });
    expect(ranged.total).toBe(all.filter((o) => inRange(o.createdAt, from, to)).length);
    expect(ranged.total).toBeGreaterThan(0);
    expect(ranged.items.every((o) => inRange(o.createdAt, from, to))).toBe(true);
    expect((await support.admin.shop.orders({ from: '2001-01-01', to: '2001-01-31' })).total).toBe(0);

    const customerId = all[0]!.customer.id;
    const res = await s.raw('GET', `/admin/shop/orders?customerId=${customerId}&status=${all[0]!.status}&pageSize=200`, { token: adminToken });
    const mine = await res.json() as { total: number; items: Order[] };
    expect(mine.total).toBe(all.filter((o) => o.customer.id === customerId && o.status === all[0]!.status).length);
    expect(mine.items.every((o) => o.customer.id === customerId)).toBe(true);
    expect((await support.admin.shop.orders({ q: all[2]!.reference })).items.map((o) => o.id)).toContain(all[2]!.id);
  });

  it('returns an order by id or reference', async () => {
    const o = (await support.admin.shop.orders({ pageSize: 1 })).items[0]!;
    expect(await support.admin.shop.order(o.id)).toEqual(o);
    expect((await support.admin.shop.order(o.reference)).id).toBe(o.id);
    await expectHttpError(support.admin.shop.order('ord_nope'), 404, 'NOT_FOUND');
  });

  it('walks an order through its statuses and refuses illegal moves', async () => {
    const o = await makeOrder({ paymentMethod: 'PAY_AFTER_SERVICE', paymentStatus: 'PAY_AFTER_SERVICE' });
    await expectHttpError(ops.admin.shop.updateOrderStatus(o.id, undefined as never), 422, 'VALIDATION_ERROR');
    const skip = await expectHttpError(ops.admin.shop.updateOrderStatus(o.id, 'DELIVERED'), 409, 'INVALID_TRANSITION');
    expect(skip.body?.details?.status?.[0]).toBe('PLACED -> DELIVERED is not allowed');
    await expectHttpError(ops.admin.shop.updateOrderStatus(o.id, 'SHIPPED'), 409, 'INVALID_TRANSITION');
    await expectHttpError(ops.admin.shop.updateOrderStatus(o.id, 'TELEPORTED' as never), 409, 'INVALID_TRANSITION');
    await expectHttpError(ops.admin.shop.updateOrderStatus(o.id, 'REFUNDED'), 409, 'INVALID_TRANSITION');
    await expectHttpError(ops.admin.shop.updateOrderStatus('ord_nope', 'CONFIRMED'), 404, 'NOT_FOUND');
    expect((await ops.admin.shop.order(o.id)).timeline).toHaveLength(1);

    expect((await ops.admin.shop.updateOrderStatus(o.id, 'CONFIRMED', ' Stock checked ')).timeline.at(-1)).toMatchObject({ status: 'CONFIRMED', note: 'Stock checked' });
    expect((await ops.admin.shop.updateOrderStatus(o.reference, 'PACKED')).status).toBe('PACKED');
    const shipped = await ops.admin.shop.updateOrderStatus(o.id, 'SHIPPED', undefined, ' BLR123456 ');
    expect(shipped).toMatchObject({ status: 'SHIPPED', trackingRef: 'BLR123456' });
    await expectHttpError(ops.admin.shop.updateOrderStatus(o.id, 'CANCELLED'), 409, 'INVALID_TRANSITION'); // too late to cancel
    await expectHttpError(ops.admin.shop.cancelOrder(o.id, 'Changed mind', true), 409, 'INVALID_TRANSITION');
    await expectHttpError(ops.admin.shop.updateOrderStatus(o.id, 'PACKED'), 409, 'INVALID_TRANSITION'); // no going back
    expect((await ops.admin.shop.updateOrderStatus(o.id, 'OUT_FOR_DELIVERY')).status).toBe('OUT_FOR_DELIVERY');

    // Delivering a pay-on-delivery order records the cash payment.
    const delivered = await ops.admin.shop.updateOrderStatus(o.id, 'DELIVERED');
    expect(delivered).toMatchObject({ status: 'DELIVERED', paymentStatus: 'PAID', trackingRef: 'BLR123456' });
    expect(delivered.invoiceUrl).toBeTruthy();
    expect(delivered.timeline.map((e) => e.status)).toEqual(['PLACED', 'CONFIRMED', 'PACKED', 'SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED']);
    expect(await transactionsOf(o.id)).toMatchObject([{ type: 'PAYMENT', status: 'SUCCESS', method: 'PAY_AFTER_SERVICE', amount: o.total }]);
    await expectHttpError(ops.admin.shop.updateOrderStatus(o.id, 'CONFIRMED'), 409, 'INVALID_TRANSITION');

    // Returned, then refunded: the cash payment is refunded at once (no gateway involved).
    await expectHttpError(ops.admin.shop.updateOrderStatus(o.id, 'REFUNDED'), 409, 'INVALID_TRANSITION');
    expect((await ops.admin.shop.updateOrderStatus(o.id, 'RETURNED', 'Damaged on arrival')).status).toBe('RETURNED');
    const refunded = await ops.admin.shop.updateOrderStatus(o.id, 'REFUNDED');
    expect(refunded).toMatchObject({ status: 'REFUNDED', paymentStatus: 'REFUNDED' });
    expect(await transactionsOf(o.id)).toMatchObject([{ type: 'PAYMENT', status: 'REFUNDED' }, { type: 'REFUND', status: 'SUCCESS', amount: o.total, gatewayRef: null }]);
    await expectHttpError(ops.admin.shop.updateOrderStatus(o.id, 'REFUNDED'), 409, 'INVALID_TRANSITION');
    expect(await transactionsOf(o.id)).toHaveLength(2);
    expect(await audited('Order', 'order.status', o.id)).toBe(true);
    expect(await count(`notifications WHERE owner_id = $1 AND doc->>'title' = $2`, [o.customer.id, `Order ${o.reference}`])).toBe(5); // confirmed, shipped, out for delivery, delivered, refunded
  });

  it('assigns a tracking reference when none is given', async () => {
    const o = await makeOrder({ status: 'PACKED', captured: 'gateway' });
    expect((await ops.admin.shop.updateOrderStatus(o.id, 'SHIPPED')).trackingRef).toMatch(/^DLV\d{9}$/);
  });

  it('cancels with restock and a pending gateway refund', async () => {
    const o = await makeOrder({ status: 'CONFIRMED', captured: 'gateway' });
    const before = await Promise.all(o.items.map((it) => stockOf(it.productId)));
    const e = await expectHttpError(ops.admin.shop.cancelOrder(o.id, '  ', true), 422, 'VALIDATION_ERROR');
    expect(e.body?.details?.reason).toBeTruthy();
    await expectHttpError(ops.admin.shop.cancelOrder('ord_nope', 'Gone', true), 404, 'NOT_FOUND');

    const cancelled = await ops.admin.shop.cancelOrder(o.id, ' Customer changed their mind ', true);
    expect(cancelled).toMatchObject({ id: o.id, status: 'REFUNDED', paymentStatus: 'REFUNDED' });
    expect(cancelled.timeline.slice(-2)).toMatchObject([{ status: 'CANCELLED', note: 'Customer changed their mind' }, { status: 'REFUNDED' }]);
    // Items are back on the shelf, with history.
    expect(await Promise.all(o.items.map((it) => stockOf(it.productId)))).toEqual(before.map((n, i) => n + o.items[i]!.quantity));
    for (const it of o.items) expect((await admin.admin.shop.stockHistory(it.productId))[0]).toMatchObject({ delta: it.quantity, reason: `Order ${o.reference} cancelled` });
    // The refund waits for the settlement job, which calls the gateway with the captured payment id.
    expect(await transactionsOf(o.id)).toMatchObject([{ type: 'PAYMENT', status: 'REFUNDED' }, { type: 'REFUND', status: 'PENDING', amount: o.total, gatewayRef: `pay_${o.id}` }]);

    await expectHttpError(ops.admin.shop.cancelOrder(o.id, 'Again', true), 409, 'INVALID_TRANSITION');
    expect(await Promise.all(o.items.map((it) => stockOf(it.productId)))).toEqual(before.map((n, i) => n + o.items[i]!.quantity));
    expect(await transactionsOf(o.id)).toHaveLength(2);
    expect(await audited('Order', 'order.cancel', o.id)).toBe(true);
    const log = (await admin.admin.roles.auditLogs({ entityType: 'Order', pageSize: 200 })).items.find((l) => l.entityId === o.id && l.action === 'order.cancel')!;
    expect(log.summary).toBe(`Cancelled ${o.reference} with refund`);
  });

  it('cancels without a refund, which can be issued later through the status change', async () => {
    const o = await makeOrder({ status: 'PACKED', captured: 'gateway' });
    const before = await Promise.all(o.items.map((it) => stockOf(it.productId)));
    const cancelled = await ops.admin.shop.updateOrderStatus(o.id, 'CANCELLED');
    expect(cancelled).toMatchObject({ status: 'CANCELLED', paymentStatus: 'PAID' });
    expect(cancelled.timeline.at(-1)).toMatchObject({ status: 'CANCELLED', note: 'Cancelled by admin' });
    expect(await Promise.all(o.items.map((it) => stockOf(it.productId)))).toEqual(before.map((n, i) => n + o.items[i]!.quantity));
    expect(await transactionsOf(o.id)).toMatchObject([{ type: 'PAYMENT', status: 'SUCCESS' }]);

    const refunded = await ops.admin.shop.updateOrderStatus(o.id, 'REFUNDED', 'Refund approved by finance');
    expect(refunded).toMatchObject({ status: 'REFUNDED', paymentStatus: 'REFUNDED' });
    expect(refunded.timeline.at(-1)).toMatchObject({ status: 'REFUNDED', note: 'Refund approved by finance' });
    expect(await transactionsOf(o.id)).toMatchObject([{ type: 'PAYMENT', status: 'REFUNDED' }, { type: 'REFUND', status: 'PENDING', amount: o.total }]);
    // Stock was returned once, at cancellation.
    expect(await Promise.all(o.items.map((it) => stockOf(it.productId)))).toEqual(before.map((n, i) => n + o.items[i]!.quantity));
  });

  it('does not refund an order that was never paid', async () => {
    const o = await makeOrder({ paymentMethod: 'PAY_AFTER_SERVICE', paymentStatus: 'PAY_AFTER_SERVICE' });
    const cancelled = await ops.admin.shop.cancelOrder(o.id, 'Out of stock at the warehouse', true);
    expect(cancelled).toMatchObject({ status: 'CANCELLED', paymentStatus: 'PAY_AFTER_SERVICE' });
    await expectHttpError(ops.admin.shop.updateOrderStatus(o.id, 'REFUNDED'), 409, 'NOT_REFUNDABLE');
    expect(await transactionsOf(o.id)).toEqual([]);
    expect((await ops.admin.shop.order(o.id)).status).toBe('CANCELLED');
  });

  it('produces an order invoice as a real PDF behind a signed link', async () => {
    const o = (await support.admin.shop.orders({ status: 'DELIVERED', pageSize: 1 })).items[0]!;
    const { url } = await support.admin.shop.orderInvoice(o.id);
    const parsed = new URL(url);
    const key = decodeURIComponent(parsed.pathname.split('/files/')[1]!);
    stored.push(key);
    expect(key).toMatch(new RegExp(`^invoices/${o.reference}-[0-9a-f]{32}\\.pdf$`));
    const res = await fetch(`${s.baseUrl}/files/${key}${parsed.search}`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/pdf');
    const bytes = Buffer.from(await res.arrayBuffer());
    expect(bytes.subarray(0, 8).toString('latin1')).toBe('%PDF-1.4');
    expect((await fetch(`${s.baseUrl}/files/${key}`)).status).toBe(403);
    await expectHttpError(support.admin.shop.orderInvoice('ord_nope'), 404, 'NOT_FOUND');
  });
});
