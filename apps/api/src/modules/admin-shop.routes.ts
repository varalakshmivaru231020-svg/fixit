/** Admin: shop (product categories, products and stock, orders). */
import type { Order, OrderStatus, Product, ProductCategory } from '@fixit/api-client';
import { audit, requireAdmin } from '../auth/guards';
import { adjustStock, cancelOrder, findOrder, findProduct, recordStockHistory, refundOrder, transitionOrder } from '../domain/shop';
import { conflict, notFound, validation } from '../http/errors';
import { route, type RouteDef } from '../http/route';
import { dateKey, paginate, rangeBounds, slugify, uid } from '../http/util';
import type { AppStore } from '../store/store';
import { pdfDocument, publishFile, type PdfText } from './admin-finance.routes';

/* ---------------- Input helpers (same rules as the service catalogue) ---------------- */
type Kind = 'string' | 'number' | 'int' | 'boolean' | 'string[]';
type Spec = Record<string, Kind | `${Kind}?`>;
type Input = Record<string, unknown>;

function matches(kind: Kind, v: unknown): boolean {
  switch (kind) {
    case 'string': return typeof v === 'string';
    case 'number': return typeof v === 'number' && Number.isFinite(v);
    case 'int': return typeof v === 'number' && Number.isInteger(v);
    case 'boolean': return typeof v === 'boolean';
    case 'string[]': return Array.isArray(v) && v.every((x) => typeof x === 'string');
  }
}

/**
 * Copies only the listed fields, checking their types, so a request can never set fields it does not
 * own (ids, ratings, counters). A trailing `?` allows null; null on other fields is treated as absent.
 */
function pickFields(data: Input, spec: Spec): Input {
  const out: Input = {};
  const errors: Record<string, string[]> = {};
  for (const [key, raw] of Object.entries(spec)) {
    const v = data[key];
    if (v === undefined) continue;
    const nullable = raw.endsWith('?');
    if (v === null) { if (nullable) out[key] = null; continue; }
    if (matches((nullable ? raw.slice(0, -1) : raw) as Kind, v)) out[key] = v;
    else errors[key] = ['Invalid value'];
  }
  if (Object.keys(errors).length) validation('Please fix the highlighted fields', errors);
  return out;
}

function uniqueSlug(base: string, taken: Set<string>): string {
  const root = slugify(base);
  let slug = root || 'item';
  let n = 2;
  while (taken.has(slug)) slug = `${root}-${n++}`;
  return slug;
}

/** A category shows how many active products it holds. */
async function recountProducts(store: AppStore): Promise<void> {
  const products = await store.products.all();
  for (const c of await store.productCategories.all()) c.productsCount = products.filter((p) => p.categoryId === c.id && p.active).length;
}

const PRODUCT_SPEC: Spec = {
  name: 'string', slug: 'string', categoryId: 'string', description: 'string', images: 'string[]', price: 'number', mrp: 'number?', stock: 'int', lowStockThreshold: 'int', active: 'boolean', unit: 'string',
};

function checkProductNumbers(d: Partial<Product>, errors: Record<string, string[]>): void {
  if (d.stock !== undefined && d.stock < 0) errors.stock = ['Cannot be negative'];
  if (d.lowStockThreshold !== undefined && d.lowStockThreshold < 0) errors.lowStockThreshold = ['Cannot be negative'];
}

/* ---------------- Order invoice ---------------- */
const inr = (paise: number) => `Rs ${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** One-page A4 order invoice (pro-forma until the order is delivered). */
function orderInvoicePdf(o: Order, business: { name: string; address: string; gstin?: string; supportEmail: string; supportPhone: string }): Buffer {
  const W = 595; const H = 842; const M = 48;
  const lines: PdfText[] = [];
  let y = H - M;
  const line = (text: string, opts: { size?: number; bold?: boolean; x?: number; gap?: number } = {}) => { lines.push({ x: opts.x ?? M, y, size: opts.size ?? 10, text, bold: opts.bold }); y -= opts.gap ?? 15; };
  line(business.name, { size: 16, bold: true, gap: 18 });
  line(business.address, { size: 9, gap: 12 });
  line([business.gstin ? `GSTIN ${business.gstin}` : '', business.supportEmail, business.supportPhone].filter(Boolean).join('   '), { size: 9, gap: 30 });
  line(o.status === 'DELIVERED' ? 'Invoice' : 'Pro-forma invoice', { size: 14, bold: true, gap: 20 });
  line(`Order ${o.reference}   Placed ${dateKey(o.createdAt)}   Status ${o.status}`);
  line(`Payment ${o.paymentMethod.replace(/_/g, ' ')} (${o.paymentStatus.replace(/_/g, ' ')})`, { gap: 24 });
  line('Bill to', { bold: true });
  line(`${o.customer.name}   ${o.customer.phone}`);
  line([o.address.line1, o.address.line2, o.address.area].filter(Boolean).join(', '));
  line(`${o.address.city}, ${o.address.state} ${o.address.pincode}`, { gap: 28 });
  const cols = [M, 330, 380, 470];
  ['Item', 'Qty', 'Unit price', 'Amount'].forEach((h, i) => lines.push({ x: cols[i]!, y, size: 10, text: h, bold: true }));
  y -= 16;
  for (const it of o.items.slice(0, 30)) {
    [it.name.length > 52 ? `${it.name.slice(0, 50)}..` : it.name, String(it.quantity), inr(it.unitPrice), inr(it.unitPrice * it.quantity)].forEach((t, i) => lines.push({ x: cols[i]!, y, size: 10, text: t }));
    y -= 15;
  }
  y -= 10;
  const totals: [string, string, boolean][] = [['Subtotal', inr(o.subtotal), false], ['Delivery', inr(o.delivery), false], ...(o.discount > 0 ? [['Discount', `- ${inr(o.discount)}`, false] as [string, string, boolean]] : []), ['Total', inr(o.total), true]];
  for (const [label, amount, bold] of totals) {
    lines.push({ x: cols[2]!, y, size: 10, text: label, bold }, { x: cols[3]!, y, size: 10, text: amount, bold });
    y -= 15;
  }
  return pdfDocument([lines], W, H);
}

export const adminShopRoutes: RouteDef[] = [
  /* ---------------- Product categories ---------------- */
  route('get', '/admin/shop/categories', async (ctx) => {
    await requireAdmin(ctx, 'products:view');
    return ctx.store.productCategories.all();
  }),

  route('post', '/admin/shop/categories', async (ctx) => {
    const admin = await requireAdmin(ctx, 'products:create');
    const data = pickFields(await ctx.body<Input>(), { name: 'string', active: 'boolean' }) as Partial<ProductCategory>;
    if (!data.name?.trim()) validation('Name is required', { name: ['Required'] });
    const existing = await ctx.store.productCategories.all();
    const c: ProductCategory = { id: uid('pcat'), name: data.name.trim(), slug: uniqueSlug(data.name, new Set(existing.map((x) => x.slug))), active: data.active ?? true, productsCount: 0 };
    ctx.store.productCategories.add(c);
    audit(ctx, admin, 'product-category.create', 'ProductCategory', c.id, `Created product category ${c.name}`);
    ctx.status(201);
    return c;
  }),

  route('patch', '/admin/shop/categories/:id', async (ctx) => {
    const admin = await requireAdmin(ctx, 'products:edit');
    const c = await ctx.store.productCategories.get(ctx.param('id'));
    if (!c) notFound('Product category');
    const data = pickFields(await ctx.body<Input>(), { name: 'string', slug: 'string', active: 'boolean' }) as Partial<ProductCategory>;
    if (data.name !== undefined) { data.name = data.name.trim(); if (!data.name) validation('Name is required', { name: ['Required'] }); }
    if (data.slug !== undefined) {
      data.slug = slugify(data.slug);
      if (!data.slug) validation('Slug is required', { slug: ['Required'] });
      const other = await ctx.store.productCategories.findOne({ slug: data.slug });
      if (other && other.id !== c.id) conflict('DUPLICATE_SLUG', `Another product category already uses the slug ${data.slug}`, { slug: ['Already in use'] });
    }
    const renamed = data.name !== undefined && data.name !== c.name;
    Object.assign(c, data);
    if (renamed) for (const p of await ctx.store.products.find({ categoryId: c.id })) p.categoryName = c.name;
    audit(ctx, admin, 'product-category.update', 'ProductCategory', c.id, `Updated product category ${c.name}`);
    return c;
  }),

  /* ---------------- Products ---------------- */
  route('get', '/admin/shop/products', async (ctx) => {
    await requireAdmin(ctx, 'products:view');
    const categoryId = ctx.query('categoryId');
    const lowStock = ctx.queryBool('lowStock');
    const active = ctx.queryBool('active');
    const list = (await ctx.store.products.all()).filter((p) => (!categoryId || p.categoryId === categoryId) && (!lowStock || p.stock <= p.lowStockThreshold) && (active === undefined || p.active === active));
    return paginate(list, ctx.listQuery());
  }),

  route('post', '/admin/shop/products', async (ctx) => {
    const admin = await requireAdmin(ctx, 'products:create');
    const data = pickFields(await ctx.body<Input>(), PRODUCT_SPEC) as Partial<Product>;
    const errors: Record<string, string[]> = {};
    if (!data.name?.trim()) errors.name = ['Name is required'];
    const cat = await ctx.store.productCategories.get(data.categoryId);
    if (!cat) errors.categoryId = ['Choose a category'];
    if (!((data.price as number) > 0)) errors.price = ['Price must be greater than zero'];
    if (data.mrp != null && data.mrp < (data.price as number)) errors.mrp = ['MRP cannot be lower than price'];
    checkProductNumbers(data, errors);
    if (Object.keys(errors).length || !cat || !data.name) validation('Please fix the highlighted fields', errors);
    const taken = new Set((await ctx.store.products.all()).map((x) => x.slug));
    const p: Product = {
      id: uid('prod'), categoryId: cat.id, categoryName: cat.name, name: data.name.trim(), slug: uniqueSlug(data.name, taken), description: data.description ?? '',
      images: data.images?.length ? data.images : [`https://picsum.photos/seed/${slugify(data.name)}/600/600`], price: Math.round(data.price as number), mrp: data.mrp != null ? Math.round(data.mrp) : null,
      stock: data.stock ?? 0, lowStockThreshold: data.lowStockThreshold ?? 10, active: data.active ?? true, rating: 0, ratingCount: 0, ...(data.unit !== undefined ? { unit: data.unit } : {}),
    };
    ctx.store.products.add(p);
    recordStockHistory(ctx.store, p.id, { delta: p.stock, reason: 'Initial stock', by: admin.name, balance: p.stock });
    await recountProducts(ctx.store);
    audit(ctx, admin, 'product.create', 'Product', p.id, `Created product ${p.name}`);
    ctx.status(201);
    return p;
  }),

  route('patch', '/admin/shop/products/:id', async (ctx) => {
    const admin = await requireAdmin(ctx, 'products:edit');
    const p = await findProduct(ctx.store, ctx.param('id'));
    const data = pickFields(await ctx.body<Input>(), PRODUCT_SPEC) as Partial<Product>;
    if (data.name !== undefined) { data.name = data.name.trim(); if (!data.name) validation('Name is required', { name: ['Required'] }); }
    if (data.price !== undefined) { if (!(data.price > 0)) validation('Price must be greater than zero', { price: ['Invalid'] }); data.price = Math.round(data.price); }
    if (data.mrp != null) data.mrp = Math.round(data.mrp);
    const mrp = data.mrp !== undefined ? data.mrp : p.mrp;
    if (mrp != null && mrp < (data.price ?? p.price)) validation('MRP cannot be lower than price', { mrp: ['MRP cannot be lower than price'] });
    const errors: Record<string, string[]> = {};
    checkProductNumbers(data, errors);
    if (Object.keys(errors).length) validation('Please fix the highlighted fields', errors);
    if (data.slug !== undefined) {
      data.slug = slugify(data.slug);
      if (!data.slug) validation('Slug is required', { slug: ['Required'] });
      const other = await ctx.store.products.findOne({ slug: data.slug });
      if (other && other.id !== p.id) conflict('DUPLICATE_SLUG', `Another product already uses the slug ${data.slug}`, { slug: ['Already in use'] });
    }
    if (data.categoryId && data.categoryId !== p.categoryId) {
      const cat = await ctx.store.productCategories.get(data.categoryId);
      if (!cat) validation('Unknown category', { categoryId: ['Invalid'] });
      p.categoryName = cat.name;
    } else delete data.categoryId;
    // A stock edit is a stock movement like any other, so it goes through the same rule and history.
    if (data.stock !== undefined && data.stock !== p.stock) adjustStock(ctx.store, p, data.stock - p.stock, 'Manual edit', admin.name);
    delete data.stock;
    Object.assign(p, data);
    await recountProducts(ctx.store);
    audit(ctx, admin, 'product.update', 'Product', p.id, `Updated product ${p.name}`);
    return p;
  }),

  route('post', '/admin/shop/products/:id/stock', async (ctx) => {
    const admin = await requireAdmin(ctx, 'products:edit');
    const p = await findProduct(ctx.store, ctx.param('id'));
    const { delta, reason } = await ctx.body<{ delta?: number; reason?: string }>();
    if (typeof delta !== 'number' || !Number.isInteger(delta) || delta === 0) validation('Enter a non-zero whole number', { delta: ['Invalid'] });
    if (typeof reason !== 'string' || !reason.trim()) validation('A reason is required', { reason: ['Required'] });
    adjustStock(ctx.store, p, delta, reason.trim(), admin.name);
    audit(ctx, admin, 'product.stock.adjust', 'Product', p.id, `Stock ${delta > 0 ? '+' : ''}${delta} on ${p.name}: ${reason.trim()}`);
    return p;
  }),

  route('get', '/admin/shop/products/:id/stock-history', async (ctx) => {
    await requireAdmin(ctx, 'products:view');
    const p = await findProduct(ctx.store, ctx.param('id'));
    // Newest first (insertion order reversed).
    return (await ctx.store.stockHistory.find({ owner: p.id })).map((h) => ({ at: h.at, delta: h.delta, reason: h.reason, by: h.by, balance: h.balance }));
  }),

  route('get', '/admin/shop/products/:id', async (ctx) => {
    await requireAdmin(ctx, 'products:view');
    return findProduct(ctx.store, ctx.param('id'));
  }),

  /* ---------------- Orders ---------------- */
  route('get', '/admin/shop/orders', async (ctx) => {
    await requireAdmin(ctx, 'orders:view');
    const from = ctx.query('from');
    const to = ctx.query('to');
    return ctx.store.orders.list(ctx.listQuery(), { status: ctx.query('status'), customerId: ctx.query('customerId'), createdAt: from || to ? rangeBounds(from, to) : undefined });
  }),

  route('post', '/admin/shop/orders/:id/status', async (ctx) => {
    const admin = await requireAdmin(ctx, 'orders:edit');
    const o = await findOrder(ctx.store, ctx.param('id'));
    const body = await ctx.body<{ status?: OrderStatus; note?: string; trackingRef?: string }>();
    const status = body.status;
    if (typeof status !== 'string' || !status) validation('status is required', { status: ['Required'] });
    const note = typeof body.note === 'string' && body.note.trim() ? body.note.trim() : undefined;
    const trackingRef = typeof body.trackingRef === 'string' && body.trackingRef.trim() ? body.trackingRef.trim().slice(0, 100) : undefined;
    // Cancelling restocks the items and refunding moves money, so both use their own domain rules.
    if (status === 'CANCELLED') await cancelOrder(ctx.store, o, note ?? 'Cancelled by admin', false, admin.name);
    else if (status === 'REFUNDED') await refundOrder(ctx.store, o, note);
    else await transitionOrder(ctx.store, o, status, note, trackingRef);
    audit(ctx, admin, 'order.status', 'Order', o.id, `${o.reference} moved to ${status}`);
    return o;
  }),

  route('post', '/admin/shop/orders/:id/cancel', async (ctx) => {
    const admin = await requireAdmin(ctx, 'orders:edit');
    const o = await findOrder(ctx.store, ctx.param('id'));
    const { reason, refund } = await ctx.body<{ reason?: string; refund?: boolean }>();
    if (typeof reason !== 'string' || !reason.trim()) validation('A reason is required', { reason: ['Required'] });
    await cancelOrder(ctx.store, o, reason.trim(), refund === true, admin.name);
    audit(ctx, admin, 'order.cancel', 'Order', o.id, `Cancelled ${o.reference}${refund === true ? ' with refund' : ''}`);
    return o;
  }),

  route('get', '/admin/shop/orders/:id/invoice', async (ctx) => {
    const admin = await requireAdmin(ctx, 'orders:view');
    const o = await findOrder(ctx.store, ctx.param('id'));
    // Generated on request from the order as it stands, and served through a short-lived signed link.
    const pdf = orderInvoicePdf(o, (await ctx.store.kv('settings')).business);
    return publishFile(ctx, admin, 'invoices', o.reference, 'pdf', pdf, 'application/pdf', 'order-invoice');
  }),

  route('get', '/admin/shop/orders/:id', async (ctx) => {
    await requireAdmin(ctx, 'orders:view');
    return findOrder(ctx.store, ctx.param('id'));
  }),
];
