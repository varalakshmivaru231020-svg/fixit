/**
 * Admin: service catalogue, areas, pricing rules, coupons, banners, shop (products/orders).
 */
import type { Banner, CommissionRule, Coupon, OrderStatus, Product, ProductCategory, Service, ServiceArea, ServiceCategory } from '../../types';
import { db } from '../db';
import { audit, requireAdmin } from '../domain/auth';
import { adjustStock, cancelOrder, findOrder, findProduct, transitionOrder } from '../domain/shop';
import { conflict, inRange, notFound, paginate, route, slugify, uid, validation } from '../util';

const recountServices = () => { for (const c of db.categories) c.servicesCount = db.services.filter((s) => s.categoryId === c.id && s.active).length; };
const recountProducts = () => { for (const c of db.productCategories) c.productsCount = db.products.filter((p) => p.categoryId === c.id && p.active).length; };
const uniqueSlug = (base: string, taken: (slug: string) => boolean) => { let slug = slugify(base) || 'item'; let n = 2; while (taken(slug)) slug = `${slugify(base)}-${n++}`; return slug; };

export const adminCatalogueHandlers = [
  /* categories */
  route('get', '/admin/catalogue/categories', (ctx) => { requireAdmin(ctx, 'services:view'); return [...db.categories].sort((a, b) => a.displayOrder - b.displayOrder); }),
  route('post', '/admin/catalogue/categories', async (ctx) => {
    const u = requireAdmin(ctx, 'services:create');
    const data = await ctx.body<Omit<ServiceCategory, 'id' | 'servicesCount' | 'slug'>>();
    if (!data.name?.trim()) validation('Name is required', { name: ['Required'] });
    if (!data.iconKey?.trim()) validation('Pick an icon', { iconKey: ['Required'] });
    const c: ServiceCategory = { id: uid('cat'), name: data.name.trim(), slug: uniqueSlug(data.name, (s) => db.categories.some((x) => x.slug === s)), iconKey: data.iconKey, imageUrl: data.imageUrl ?? null, description: data.description, displayOrder: data.displayOrder ?? db.categories.length + 1, active: data.active ?? true, servicesCount: 0 };
    db.categories.push(c);
    audit(u, 'category.create', 'ServiceCategory', c.id, `Created category ${c.name}`);
    ctx.status(201);
    return c;
  }),
  route('put', '/admin/catalogue/categories/order', async (ctx) => {
    const u = requireAdmin(ctx, 'services:edit');
    const { ids } = await ctx.body<{ ids?: string[] }>();
    (ids ?? []).forEach((id, i) => { const c = db.categories.find((x) => x.id === id); if (c) c.displayOrder = i + 1; });
    audit(u, 'category.reorder', 'ServiceCategory', '*', 'Reordered categories');
    return undefined;
  }),
  route('patch', '/admin/catalogue/categories/:id', async (ctx) => {
    const u = requireAdmin(ctx, 'services:edit');
    const c = db.categories.find((x) => x.id === ctx.param('id'));
    if (!c) notFound('Category');
    const data = await ctx.body<Partial<Omit<ServiceCategory, 'id' | 'servicesCount'>>>();
    Object.assign(c, data, { id: c.id });
    for (const s of db.services) if (s.categoryId === c.id) s.categoryName = c.name;
    audit(u, 'category.update', 'ServiceCategory', c.id, `Updated category ${c.name}`);
    return c;
  }),

  /* services */
  route('get', '/admin/catalogue/services', (ctx) => {
    requireAdmin(ctx, 'services:view');
    let list = db.services;
    const cat = ctx.query('categoryId'); if (cat) list = list.filter((s) => s.categoryId === cat);
    const active = ctx.queryBool('active'); if (active !== undefined) list = list.filter((s) => s.active === active);
    return paginate(list, ctx.url);
  }),
  route('post', '/admin/catalogue/services', async (ctx) => {
    const u = requireAdmin(ctx, 'services:create');
    const data = await ctx.body<Omit<Service, 'id' | 'slug' | 'categoryName' | 'rating' | 'ratingCount' | 'completedCount'>>();
    const errors: Record<string, string[]> = {};
    if (!data.name?.trim()) errors.name = ['Name is required'];
    const cat = db.categories.find((c) => c.id === data.categoryId); if (!cat) errors.categoryId = ['Choose a category'];
    if (!(data.price > 0)) errors.price = ['Price must be greater than zero'];
    if (!(data.durationMinutes > 0)) errors.durationMinutes = ['Duration is required'];
    if (Object.keys(errors).length || !cat) validation('Please fix the highlighted fields', errors);
    const s: Service = {
      id: uid('svc'), categoryId: cat.id, categoryName: cat.name, name: data.name.trim(), slug: uniqueSlug(data.name, (x) => db.services.some((y) => y.slug === x)), description: data.description ?? '',
      images: data.images?.length ? data.images : [`https://picsum.photos/seed/${slugify(data.name)}/640/480`], price: Math.round(data.price), visitFee: Math.round(data.visitFee ?? 0), durationMinutes: data.durationMinutes,
      taxRatePercent: data.taxRatePercent ?? db.settings.taxes.defaultRatePercent, warrantyDays: data.warrantyDays ?? null, additionalCharges: data.additionalCharges ?? [],
      options: (data.options ?? []).map((o, i) => ({ ...o, id: o.id || `opt_${uid('')}_${i}` })), serviceAreaIds: data.serviceAreaIds?.length ? data.serviceAreaIds : db.areas.map((a) => a.id),
      active: data.active ?? true, rating: 0, ratingCount: 0, completedCount: 0, tags: data.tags ?? [],
    };
    db.services.push(s);
    recountServices();
    audit(u, 'service.create', 'Service', s.id, `Created service ${s.name}`);
    ctx.status(201);
    return s;
  }),
  route('patch', '/admin/catalogue/services/:id', async (ctx) => {
    const u = requireAdmin(ctx, 'services:edit');
    const s = db.services.find((x) => x.id === ctx.param('id'));
    if (!s) notFound('Service');
    const data = await ctx.body<Partial<Omit<Service, 'id' | 'categoryName' | 'rating' | 'ratingCount' | 'completedCount'>>>();
    if (data.price !== undefined && !(data.price > 0)) validation('Price must be greater than zero', { price: ['Invalid'] });
    if (data.categoryId && data.categoryId !== s.categoryId) { const cat = db.categories.find((c) => c.id === data.categoryId); if (!cat) validation('Unknown category', { categoryId: ['Invalid'] }); s.categoryName = cat.name; }
    if (data.options) data.options = data.options.map((o, i) => ({ ...o, id: o.id || `opt_${uid('')}_${i}` }));
    Object.assign(s, data, { id: s.id });
    recountServices();
    audit(u, 'service.update', 'Service', s.id, `Updated service ${s.name}`);
    return s;
  }),
  route('get', '/admin/catalogue/services/:id', (ctx) => { requireAdmin(ctx, 'services:view'); const s = db.services.find((x) => x.id === ctx.param('id') || x.slug === ctx.param('id')); if (!s) notFound('Service'); return s; }),
  route('post', '/admin/uploads/images', async (ctx) => {
    requireAdmin(ctx);
    const fd = await ctx.formData();
    if (!fd.get('file')) validation('Attach an image', { file: ['Required'] });
    ctx.status(201);
    return { url: `https://picsum.photos/seed/upload-${uid('')}/640/480` };
  }),

  /* areas */
  route('get', '/admin/catalogue/areas', (ctx) => { requireAdmin(ctx, 'services:view'); return db.areas; }),
  route('post', '/admin/catalogue/areas', async (ctx) => {
    const u = requireAdmin(ctx, 'services:create');
    const data = await ctx.body<Omit<ServiceArea, 'id'>>();
    if (!data.name?.trim()) validation('Name is required', { name: ['Required'] });
    const pincodes = (data.pincodes ?? []).map((p) => String(p).trim()).filter(Boolean);
    if (!pincodes.length || pincodes.some((p) => !/^\d{6}$/.test(p))) validation('Enter at least one valid 6-digit pincode', { pincodes: ['Invalid pincode'] });
    const a: ServiceArea = { id: uid('area'), name: data.name.trim(), city: data.city || 'Bengaluru', pincodes, active: data.active ?? true };
    db.areas.push(a);
    audit(u, 'area.create', 'ServiceArea', a.id, `Added service area ${a.name}`);
    ctx.status(201);
    return a;
  }),
  route('patch', '/admin/catalogue/areas/:id', async (ctx) => {
    const u = requireAdmin(ctx, 'services:edit');
    const a = db.areas.find((x) => x.id === ctx.param('id'));
    if (!a) notFound('Service area');
    const data = await ctx.body<Partial<Omit<ServiceArea, 'id'>>>();
    Object.assign(a, data, { id: a.id });
    audit(u, 'area.update', 'ServiceArea', a.id, `Updated service area ${a.name}`);
    return a;
  }),
];

export const adminPricingHandlers = [
  route('get', '/admin/pricing/commission-rules', (ctx) => { requireAdmin(ctx, 'pricing:view'); return db.commissionRules; }),
  route('post', '/admin/pricing/commission-rules', async (ctx) => {
    const u = requireAdmin(ctx, 'pricing:create');
    const data = await ctx.body<Omit<CommissionRule, 'id' | 'scopeName'>>();
    if (!(data.ratePercent >= 0 && data.ratePercent <= 100)) validation('Rate must be between 0 and 100', { ratePercent: ['0–100'] });
    const scopeName = data.scope === 'GLOBAL' ? 'All services' : data.scope === 'CATEGORY' ? db.categories.find((c) => c.id === data.scopeId)?.name : db.services.find((s) => s.id === data.scopeId)?.name;
    if (!scopeName) validation('Choose a valid scope target', { scopeId: ['Not found'] });
    const r: CommissionRule = { id: uid('cr'), scope: data.scope, scopeId: data.scope === 'GLOBAL' ? null : data.scopeId ?? null, scopeName, ratePercent: data.ratePercent, minPlatformFee: data.minPlatformFee ?? 0, effectiveFrom: data.effectiveFrom ?? new Date().toISOString(), active: data.active ?? true };
    db.commissionRules.push(r);
    if (r.scope === 'GLOBAL' && r.active) db.settings.commission.defaultRatePercent = r.ratePercent;
    audit(u, 'commission.create', 'CommissionRule', r.id, `Created ${r.ratePercent}% rule for ${scopeName}`);
    ctx.status(201);
    return r;
  }),
  route('patch', '/admin/pricing/commission-rules/:id', async (ctx) => {
    const u = requireAdmin(ctx, 'pricing:edit');
    const r = db.commissionRules.find((x) => x.id === ctx.param('id'));
    if (!r) notFound('Commission rule');
    const data = await ctx.body<Partial<Omit<CommissionRule, 'id' | 'scopeName'>>>();
    Object.assign(r, data, { id: r.id });
    if (r.scope === 'GLOBAL' && r.active) db.settings.commission.defaultRatePercent = r.ratePercent;
    audit(u, 'commission.update', 'CommissionRule', r.id, `Updated rule for ${r.scopeName}`);
    return r;
  }),
  route('get', '/admin/pricing/preview', (ctx) => {
    requireAdmin(ctx, 'pricing:view');
    const amount = ctx.queryNum('amount');
    if (amount === undefined || amount < 0) validation('amount is required', { amount: ['Required'] });
    const serviceId = ctx.query('serviceId');
    const svc = serviceId ? db.services.find((s) => s.id === serviceId) : undefined;
    const active = db.commissionRules.filter((r) => r.active);
    const rule = (svc && active.find((r) => r.scope === 'SERVICE' && r.scopeId === svc.id)) || (svc && active.find((r) => r.scope === 'CATEGORY' && r.scopeId === svc.categoryId)) || active.find((r) => r.scope === 'GLOBAL');
    const ratePercent = rule?.ratePercent ?? db.settings.commission.defaultRatePercent;
    const platform = Math.min(amount, Math.max(rule?.minPlatformFee ?? 0, Math.round(amount * ratePercent / 100)));
    return { platform, technician: amount - platform, ratePercent, tax: Math.round(amount * (svc?.taxRatePercent ?? db.settings.taxes.defaultRatePercent) / 100) };
  }),
];

export const adminMarketingHandlers = [
  route('get', '/admin/coupons', (ctx) => {
    requireAdmin(ctx, 'coupons:view');
    let list = db.coupons;
    const active = ctx.queryBool('active'); if (active !== undefined) list = list.filter((c) => c.active === active);
    return paginate(list, ctx.url);
  }),
  route('post', '/admin/coupons', async (ctx) => {
    const u = requireAdmin(ctx, 'coupons:create');
    const data = await ctx.body<Omit<Coupon, 'id' | 'usedCount'>>();
    const code = (data.code ?? '').trim().toUpperCase();
    const errors: Record<string, string[]> = {};
    if (!/^[A-Z0-9]{4,16}$/.test(code)) errors.code = ['4–16 letters or digits'];
    if (!(data.value > 0)) errors.value = ['Value must be greater than zero'];
    if (data.type === 'PERCENT' && data.value > 100) errors.value = ['Percent cannot exceed 100'];
    if (!data.validFrom || !data.validTo || new Date(data.validTo) < new Date(data.validFrom)) errors.validTo = ['End date must be after start date'];
    if (Object.keys(errors).length) validation('Please fix the highlighted fields', errors);
    if (db.coupons.some((c) => c.code === code)) conflict('DUPLICATE_CODE', `Coupon ${code} already exists`, { code: ['Already in use'] });
    const c: Coupon = { ...data, id: uid('cpn'), code, usedCount: 0, minAmount: data.minAmount ?? 0, eligibleServiceIds: data.eligibleServiceIds ?? [], firstBookingOnly: !!data.firstBookingOnly, active: data.active ?? true, maxDiscount: data.maxDiscount ?? null, usageLimit: data.usageLimit ?? null, perUserLimit: data.perUserLimit ?? null };
    db.coupons.unshift(c);
    audit(u, 'coupon.create', 'Coupon', c.id, `Created coupon ${c.code}`);
    ctx.status(201);
    return c;
  }),
  route('patch', '/admin/coupons/:id', async (ctx) => {
    const u = requireAdmin(ctx, 'coupons:edit');
    const c = db.coupons.find((x) => x.id === ctx.param('id'));
    if (!c) notFound('Coupon');
    const data = await ctx.body<Partial<Omit<Coupon, 'id' | 'usedCount'>>>();
    if (data.code) { const code = data.code.trim().toUpperCase(); if (db.coupons.some((x) => x.code === code && x.id !== c.id)) conflict('DUPLICATE_CODE', `Coupon ${code} already exists`, { code: ['Already in use'] }); data.code = code; }
    Object.assign(c, data, { id: c.id });
    audit(u, 'coupon.update', 'Coupon', c.id, `Updated coupon ${c.code}`);
    return c;
  }),
  route('delete', '/admin/coupons/:id', (ctx) => {
    const u = requireAdmin(ctx, 'coupons:delete');
    const idx = db.coupons.findIndex((x) => x.id === ctx.param('id'));
    if (idx < 0) notFound('Coupon');
    const [c] = db.coupons.splice(idx, 1);
    audit(u, 'coupon.delete', 'Coupon', ctx.param('id'), `Deleted coupon ${c?.code ?? ''}`);
    return undefined;
  }),

  route('get', '/admin/banners', (ctx) => { requireAdmin(ctx, 'banners:view'); return [...db.banners].sort((a, b) => a.displayOrder - b.displayOrder); }),
  route('post', '/admin/banners', async (ctx) => {
    const u = requireAdmin(ctx, 'banners:create');
    const data = await ctx.body<Omit<Banner, 'id'>>();
    if (!data.title?.trim()) validation('Title is required', { title: ['Required'] });
    if (!data.imageUrl) validation('Upload a banner image', { imageUrl: ['Required'] });
    const b: Banner = { ...data, id: uid('bnr'), actionType: data.actionType ?? 'NONE', active: data.active ?? true, displayOrder: data.displayOrder ?? db.banners.length + 1, startsAt: data.startsAt ?? new Date().toISOString(), endsAt: data.endsAt ?? new Date(Date.now() + 30 * 86_400_000).toISOString() };
    db.banners.push(b);
    audit(u, 'banner.create', 'Banner', b.id, `Created banner "${b.title}"`);
    ctx.status(201);
    return b;
  }),
  route('patch', '/admin/banners/:id', async (ctx) => {
    const u = requireAdmin(ctx, 'banners:edit');
    const b = db.banners.find((x) => x.id === ctx.param('id'));
    if (!b) notFound('Banner');
    Object.assign(b, await ctx.body<Partial<Omit<Banner, 'id'>>>(), { id: b.id });
    audit(u, 'banner.update', 'Banner', b.id, `Updated banner "${b.title}"`);
    return b;
  }),
  route('delete', '/admin/banners/:id', (ctx) => {
    const u = requireAdmin(ctx, 'banners:delete');
    const idx = db.banners.findIndex((x) => x.id === ctx.param('id'));
    if (idx < 0) notFound('Banner');
    db.banners.splice(idx, 1);
    audit(u, 'banner.delete', 'Banner', ctx.param('id'), 'Deleted banner');
    return undefined;
  }),
];

export const adminShopHandlers = [
  route('get', '/admin/shop/categories', (ctx) => { requireAdmin(ctx, 'products:view'); return db.productCategories; }),
  route('post', '/admin/shop/categories', async (ctx) => {
    const u = requireAdmin(ctx, 'products:create');
    const data = await ctx.body<Omit<ProductCategory, 'id' | 'slug' | 'productsCount'>>();
    if (!data.name?.trim()) validation('Name is required', { name: ['Required'] });
    const c: ProductCategory = { id: uid('pcat'), name: data.name.trim(), slug: uniqueSlug(data.name, (s) => db.productCategories.some((x) => x.slug === s)), active: data.active ?? true, productsCount: 0 };
    db.productCategories.push(c);
    audit(u, 'product-category.create', 'ProductCategory', c.id, `Created product category ${c.name}`);
    ctx.status(201);
    return c;
  }),
  route('patch', '/admin/shop/categories/:id', async (ctx) => {
    const u = requireAdmin(ctx, 'products:edit');
    const c = db.productCategories.find((x) => x.id === ctx.param('id'));
    if (!c) notFound('Product category');
    Object.assign(c, await ctx.body<Partial<Omit<ProductCategory, 'id' | 'productsCount'>>>(), { id: c.id });
    for (const p of db.products) if (p.categoryId === c.id) p.categoryName = c.name;
    audit(u, 'product-category.update', 'ProductCategory', c.id, `Updated product category ${c.name}`);
    return c;
  }),
  route('get', '/admin/shop/products', (ctx) => {
    requireAdmin(ctx, 'products:view');
    let list = db.products;
    const cat = ctx.query('categoryId'); if (cat) list = list.filter((p) => p.categoryId === cat);
    if (ctx.queryBool('lowStock')) list = list.filter((p) => p.stock <= p.lowStockThreshold);
    const active = ctx.queryBool('active'); if (active !== undefined) list = list.filter((p) => p.active === active);
    return paginate(list, ctx.url);
  }),
  route('post', '/admin/shop/products', async (ctx) => {
    const u = requireAdmin(ctx, 'products:create');
    const data = await ctx.body<Omit<Product, 'id' | 'slug' | 'categoryName' | 'rating' | 'ratingCount'>>();
    const errors: Record<string, string[]> = {};
    if (!data.name?.trim()) errors.name = ['Name is required'];
    const cat = db.productCategories.find((c) => c.id === data.categoryId); if (!cat) errors.categoryId = ['Choose a category'];
    if (!(data.price > 0)) errors.price = ['Price must be greater than zero'];
    if (data.mrp != null && data.mrp < data.price) errors.mrp = ['MRP cannot be lower than price'];
    if (Object.keys(errors).length || !cat) validation('Please fix the highlighted fields', errors);
    const p: Product = { id: uid('prod'), categoryId: cat.id, categoryName: cat.name, name: data.name.trim(), slug: uniqueSlug(data.name, (s) => db.products.some((x) => x.slug === s)), description: data.description ?? '', images: data.images?.length ? data.images : [`https://picsum.photos/seed/${slugify(data.name)}/600/600`], price: Math.round(data.price), mrp: data.mrp ?? null, stock: Math.max(0, Math.floor(data.stock ?? 0)), lowStockThreshold: data.lowStockThreshold ?? 10, active: data.active ?? true, rating: 0, ratingCount: 0, unit: data.unit };
    db.products.push(p);
    db.stockHistory[p.id] = [{ at: new Date().toISOString(), delta: p.stock, reason: 'Initial stock', by: u.name, balance: p.stock }];
    recountProducts();
    audit(u, 'product.create', 'Product', p.id, `Created product ${p.name}`);
    ctx.status(201);
    return p;
  }),
  route('patch', '/admin/shop/products/:id', async (ctx) => {
    const u = requireAdmin(ctx, 'products:edit');
    const p = findProduct(ctx.param('id'));
    const data = await ctx.body<Partial<Omit<Product, 'id' | 'categoryName' | 'rating' | 'ratingCount'>>>();
    if (data.categoryId && data.categoryId !== p.categoryId) { const cat = db.productCategories.find((c) => c.id === data.categoryId); if (!cat) validation('Unknown category', { categoryId: ['Invalid'] }); p.categoryName = cat.name; }
    if (data.stock !== undefined && data.stock !== p.stock) { (db.stockHistory[p.id] ??= []).push({ at: new Date().toISOString(), delta: data.stock - p.stock, reason: 'Manual edit', by: u.name, balance: data.stock }); }
    Object.assign(p, data, { id: p.id });
    recountProducts();
    audit(u, 'product.update', 'Product', p.id, `Updated product ${p.name}`);
    return p;
  }),
  route('post', '/admin/shop/products/:id/stock', async (ctx) => {
    const u = requireAdmin(ctx, 'products:edit');
    const p = findProduct(ctx.param('id'));
    const { delta, reason } = await ctx.body<{ delta?: number; reason?: string }>();
    if (!Number.isInteger(delta) || delta === 0) validation('Enter a non-zero whole number', { delta: ['Invalid'] });
    if (!reason?.trim()) validation('A reason is required', { reason: ['Required'] });
    adjustStock(p, delta as number, reason.trim(), u.name);
    audit(u, 'product.stock.adjust', 'Product', p.id, `Stock ${(delta as number) > 0 ? '+' : ''}${delta} on ${p.name}: ${reason}`);
    return p;
  }),
  route('get', '/admin/shop/products/:id/stock-history', (ctx) => { requireAdmin(ctx, 'products:view'); const p = findProduct(ctx.param('id')); return [...(db.stockHistory[p.id] ?? [])].reverse(); }),
  route('get', '/admin/shop/products/:id', (ctx) => { requireAdmin(ctx, 'products:view'); return findProduct(ctx.param('id')); }),

  route('get', '/admin/shop/orders', (ctx) => {
    requireAdmin(ctx, 'orders:view');
    let list = db.orders;
    const status = ctx.query('status'); if (status) list = list.filter((o) => o.status === status);
    const from = ctx.query('from'); const to = ctx.query('to'); if (from || to) list = list.filter((o) => inRange(o.createdAt, from, to));
    const cid = ctx.query('customerId'); if (cid) list = list.filter((o) => o.customer.id === cid);
    return paginate(list, ctx.url);
  }),
  route('post', '/admin/shop/orders/:id/status', async (ctx) => {
    const u = requireAdmin(ctx, 'orders:edit');
    const o = findOrder(ctx.param('id'));
    const { status, note, trackingRef } = await ctx.body<{ status?: OrderStatus; note?: string; trackingRef?: string }>();
    if (!status) validation('status is required', { status: ['Required'] });
    if (status === 'CANCELLED') cancelOrder(o, note?.trim() || 'Cancelled by admin', false, u.name);
    else transitionOrder(o, status, note, trackingRef);
    audit(u, 'order.status', 'Order', o.id, `${o.reference} moved to ${status}`);
    return o;
  }),
  route('post', '/admin/shop/orders/:id/cancel', async (ctx) => {
    const u = requireAdmin(ctx, 'orders:edit');
    const o = findOrder(ctx.param('id'));
    const { reason, refund } = await ctx.body<{ reason?: string; refund?: boolean }>();
    if (!reason?.trim()) validation('A reason is required', { reason: ['Required'] });
    cancelOrder(o, reason.trim(), !!refund, u.name);
    audit(u, 'order.cancel', 'Order', o.id, `Cancelled ${o.reference}${refund ? ' with refund' : ''}`);
    return o;
  }),
  route('get', '/admin/shop/orders/:id/invoice', (ctx) => { requireAdmin(ctx, 'orders:view'); const o = findOrder(ctx.param('id')); return { url: o.invoiceUrl ?? `https://mock.fixit.in/invoices/${o.id}-proforma.pdf` }; }),
  route('get', '/admin/shop/orders/:id', (ctx) => { requireAdmin(ctx, 'orders:view'); return findOrder(ctx.param('id')); }),
];
