/** Admin: service catalogue (categories, services, areas, image upload), commission rules, coupons, banners. */
import { randomBytes } from 'node:crypto';
import type { Banner, CommissionRule, Coupon, Service, ServiceArea, ServiceCategory } from '@fixit/api-client';
import { audit, requireAdmin } from '../auth/guards';
import { cleanCategoryContent } from '../domain/catalogue';
import { conflict, notFound, validation } from '../http/errors';
import { route, type RouteDef } from '../http/route';
import { nowIso, paginate, slugify, uid } from '../http/util';
import type { AppStore } from '../store/store';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
/** Catalogue images are effectively public, so their signed URLs are long-lived. */
const IMAGE_URL_TTL_SECONDS = 10 * 365 * 24 * 3600;
const IMAGE_EXTENSIONS: Record<string, string[]> = { 'image/jpeg': ['jpg', 'jpeg'], 'image/png': ['png'], 'image/webp': ['webp'], 'image/gif': ['gif'] };
const BANNER_ACTIONS: Banner['actionType'][] = ['SERVICE', 'CATEGORY', 'URL', 'COUPON', 'NONE'];
const RULE_SCOPES: CommissionRule['scope'][] = ['GLOBAL', 'CATEGORY', 'SERVICE'];

/* ---------------- Input helpers ---------------- */
type Kind = 'string' | 'number' | 'int' | 'boolean' | 'string[]' | 'date';
type Spec = Record<string, Kind | `${Kind}?`>;
type Input = Record<string, unknown>;

function matches(kind: Kind, v: unknown): boolean {
  switch (kind) {
    case 'string': return typeof v === 'string';
    case 'number': return typeof v === 'number' && Number.isFinite(v);
    case 'int': return typeof v === 'number' && Number.isInteger(v);
    case 'boolean': return typeof v === 'boolean';
    case 'string[]': return Array.isArray(v) && v.every((x) => typeof x === 'string');
    case 'date': return typeof v === 'string' && !Number.isNaN(new Date(v).getTime());
  }
}

/**
 * Copies only the listed fields, checking their types, so a request can never set fields it does not
 * own (ids, counters, ratings). A trailing `?` allows null; null on other fields is treated as absent.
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

async function recountServices(store: AppStore): Promise<void> {
  const services = await store.services.all();
  for (const c of await store.categories.all()) c.servicesCount = services.filter((s) => s.categoryId === c.id && s.active).length;
}

/** Commission rules carry the name of the category or service they target. */
async function renameRuleScope(store: AppStore, scope: CommissionRule['scope'], scopeId: string, name: string): Promise<void> {
  for (const r of await store.commissionRules.find({ scope, scopeId })) r.scopeName = name;
}

function cleanOptions(input: unknown): Service['options'] {
  if (!Array.isArray(input)) validation('Please fix the highlighted fields', { options: ['Invalid value'] });
  return input.map((raw: Input) => {
    const o = raw && typeof raw === 'object' ? raw : {};
    if (typeof o.name !== 'string' || !o.name.trim() || typeof o.price !== 'number' || !(o.price >= 0)) validation('Each option needs a name and a price', { options: ['Invalid option'] });
    return { id: typeof o.id === 'string' && o.id ? o.id : uid('opt'), name: o.name.trim(), price: Math.round(o.price), ...(typeof o.description === 'string' ? { description: o.description } : {}) };
  });
}

function cleanCharges(input: unknown): Service['additionalCharges'] {
  if (!Array.isArray(input)) validation('Please fix the highlighted fields', { additionalCharges: ['Invalid value'] });
  return input.map((raw: Input) => {
    const c = raw && typeof raw === 'object' ? raw : {};
    if (typeof c.label !== 'string' || !c.label.trim() || typeof c.amount !== 'number' || !(c.amount >= 0)) validation('Each additional charge needs a label and an amount', { additionalCharges: ['Invalid charge'] });
    return { label: c.label.trim(), amount: Math.round(c.amount), optional: !!c.optional };
  });
}

const SERVICE_SPEC: Spec = {
  name: 'string', slug: 'string', categoryId: 'string', description: 'string', images: 'string[]', price: 'number', visitFee: 'number', durationMinutes: 'number',
  taxRatePercent: 'number', warrantyDays: 'number?', serviceAreaIds: 'string[]', active: 'boolean', tags: 'string[]',
};

function checkServiceNumbers(d: Input, errors: Record<string, string[]>): void {
  if (d.visitFee !== undefined && !((d.visitFee as number) >= 0)) errors.visitFee = ['Cannot be negative'];
  if (d.taxRatePercent !== undefined && !((d.taxRatePercent as number) >= 0 && (d.taxRatePercent as number) <= 100)) errors.taxRatePercent = ['0 to 100'];
  if (d.warrantyDays != null && !((d.warrantyDays as number) >= 0)) errors.warrantyDays = ['Cannot be negative'];
}

/** Detects the image type from the file's leading bytes. */
function sniffImage(buf: Buffer): string | null {
  const ascii = (from: number, to: number) => buf.subarray(from, to).toString('latin1');
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.length >= 6 && (ascii(0, 6) === 'GIF87a' || ascii(0, 6) === 'GIF89a')) return 'image/gif';
  if (buf.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp';
  return null;
}

const COUPON_SPEC: Spec = {
  code: 'string', type: 'string', value: 'number', maxDiscount: 'number?', minAmount: 'number', validFrom: 'date', validTo: 'date', usageLimit: 'int?', perUserLimit: 'int?',
  eligibleServiceIds: 'string[]', firstBookingOnly: 'boolean', active: 'boolean', description: 'string',
};

function couponErrors(c: Pick<Coupon, 'type' | 'value' | 'validFrom' | 'validTo'> & Partial<Coupon>): Record<string, string[]> {
  const errors: Record<string, string[]> = {};
  if (c.type !== 'PERCENT' && c.type !== 'FLAT') errors.type = ['Choose percent or flat'];
  if (!(c.value > 0)) errors.value = ['Value must be greater than zero'];
  if (c.type === 'PERCENT' && c.value > 100) errors.value = ['Percent cannot exceed 100'];
  if (!c.validFrom || !c.validTo || new Date(c.validTo) < new Date(c.validFrom)) errors.validTo = ['End date must be after start date'];
  if (c.minAmount !== undefined && !(c.minAmount >= 0)) errors.minAmount = ['Cannot be negative'];
  if (c.maxDiscount != null && !(c.maxDiscount > 0)) errors.maxDiscount = ['Must be greater than zero'];
  if (c.usageLimit != null && !(c.usageLimit > 0)) errors.usageLimit = ['Must be greater than zero'];
  if (c.perUserLimit != null && !(c.perUserLimit > 0)) errors.perUserLimit = ['Must be greater than zero'];
  return errors;
}

const BANNER_SPEC: Spec = {
  title: 'string', description: 'string', imageUrl: 'string', actionType: 'string', actionValue: 'string', startsAt: 'date', endsAt: 'date', active: 'boolean', displayOrder: 'number',
};

function checkBanner(b: Pick<Banner, 'actionType'> & Partial<Banner>): void {
  if (!BANNER_ACTIONS.includes(b.actionType)) validation('Choose a valid banner action', { actionType: ['Invalid'] });
  if (b.actionType === 'URL' && !/^https?:\/\//i.test(b.actionValue ?? '')) validation('Enter a link starting with http:// or https://', { actionValue: ['Invalid link'] });
  if (b.startsAt && b.endsAt && new Date(b.endsAt) < new Date(b.startsAt)) validation('End date must be after start date', { endsAt: ['Must be after the start date'] });
}

async function scopeNameOf(store: AppStore, scope: CommissionRule['scope'], scopeId: string | null | undefined): Promise<string | undefined> {
  if (scope === 'GLOBAL') return 'All services';
  if (scope === 'CATEGORY') return (await store.categories.get(scopeId))?.name;
  return (await store.services.get(scopeId))?.name;
}

export const adminCatalogueRoutes: RouteDef[] = [
  /* ---------------- Categories ---------------- */
  route('get', '/admin/catalogue/categories', async (ctx) => {
    await requireAdmin(ctx, 'services:view');
    return (await ctx.store.categories.all()).sort((a, b) => a.displayOrder - b.displayOrder);
  }),

  route('post', '/admin/catalogue/categories', async (ctx) => {
    const admin = await requireAdmin(ctx, 'services:create');
    const body = await ctx.body<Input>();
    const data = pickFields(body, { name: 'string', iconKey: 'string', imageUrl: 'string?', description: 'string', displayOrder: 'number', active: 'boolean' }) as Partial<ServiceCategory>;
    if (!data.name?.trim()) validation('Name is required', { name: ['Required'] });
    if (!data.iconKey?.trim()) validation('Pick an icon', { iconKey: ['Required'] });
    const content = cleanCategoryContent(body);
    const existing = await ctx.store.categories.all();
    const c: ServiceCategory = {
      id: uid('cat'), name: data.name.trim(), slug: uniqueSlug(data.name, new Set(existing.map((x) => x.slug))), iconKey: data.iconKey, imageUrl: data.imageUrl ?? null,
      ...(data.description !== undefined ? { description: data.description } : {}), displayOrder: data.displayOrder ?? existing.length + 1, active: data.active ?? true, servicesCount: 0,
      ...content,
    };
    ctx.store.categories.add(c);
    audit(ctx, admin, 'category.create', 'ServiceCategory', c.id, `Created category ${c.name}`);
    ctx.status(201);
    return c;
  }),

  route('put', '/admin/catalogue/categories/order', async (ctx) => {
    const admin = await requireAdmin(ctx, 'services:edit');
    const { ids } = await ctx.body<{ ids?: unknown }>();
    if (ids !== undefined && !(Array.isArray(ids) && ids.every((x) => typeof x === 'string'))) validation('ids must be a list of category ids', { ids: ['Invalid'] });
    const byId = new Map((await ctx.store.categories.all()).map((c) => [c.id, c]));
    ((ids as string[] | undefined) ?? []).forEach((id, i) => { const c = byId.get(id); if (c) c.displayOrder = i + 1; });
    audit(ctx, admin, 'category.reorder', 'ServiceCategory', '*', 'Reordered categories');
    return undefined;
  }),

  route('patch', '/admin/catalogue/categories/:id', async (ctx) => {
    const admin = await requireAdmin(ctx, 'services:edit');
    const c = await ctx.store.categories.get(ctx.param('id'));
    if (!c) notFound('Category');
    const body = await ctx.body<Input>();
    const data = { ...pickFields(body, { name: 'string', slug: 'string', iconKey: 'string', imageUrl: 'string?', description: 'string', displayOrder: 'number', active: 'boolean' }), ...cleanCategoryContent(body) } as Partial<ServiceCategory>;
    if (data.name !== undefined) { data.name = data.name.trim(); if (!data.name) validation('Name is required', { name: ['Required'] }); }
    if (data.iconKey !== undefined && !data.iconKey.trim()) validation('Pick an icon', { iconKey: ['Required'] });
    if (data.slug !== undefined) {
      data.slug = slugify(data.slug);
      if (!data.slug) validation('Slug is required', { slug: ['Required'] });
      const other = await ctx.store.categories.findOne({ slug: data.slug });
      if (other && other.id !== c.id) conflict('DUPLICATE_SLUG', `Another category already uses the slug ${data.slug}`, { slug: ['Already in use'] });
    }
    const renamed = data.name !== undefined && data.name !== c.name;
    Object.assign(c, data);
    if (renamed) {
      for (const s of await ctx.store.services.find({ categoryId: c.id })) s.categoryName = c.name;
      await renameRuleScope(ctx.store, 'CATEGORY', c.id, c.name);
    }
    audit(ctx, admin, 'category.update', 'ServiceCategory', c.id, `Updated category ${c.name}`);
    return c;
  }),

  /* ---------------- Services ---------------- */
  route('get', '/admin/catalogue/services', async (ctx) => {
    await requireAdmin(ctx, 'services:view');
    return ctx.store.services.list(ctx.listQuery(), { categoryId: ctx.query('categoryId'), active: ctx.queryBool('active') });
  }),

  route('post', '/admin/catalogue/services', async (ctx) => {
    const admin = await requireAdmin(ctx, 'services:create');
    const body = await ctx.body<Input>();
    const data = pickFields(body, SERVICE_SPEC) as Partial<Service>;
    const errors: Record<string, string[]> = {};
    if (!data.name?.trim()) errors.name = ['Name is required'];
    const cat = await ctx.store.categories.get(data.categoryId);
    if (!cat) errors.categoryId = ['Choose a category'];
    if (!((data.price as number) > 0)) errors.price = ['Price must be greater than zero'];
    if (!((data.durationMinutes as number) > 0)) errors.durationMinutes = ['Duration is required'];
    checkServiceNumbers(data as Input, errors);
    if (Object.keys(errors).length || !cat || !data.name) validation('Please fix the highlighted fields', errors);
    const settings = await ctx.store.kv('settings');
    const taken = new Set((await ctx.store.services.all()).map((x) => x.slug));
    const s: Service = {
      id: uid('svc'), categoryId: cat.id, categoryName: cat.name, name: data.name.trim(), slug: uniqueSlug(data.name, taken), description: data.description ?? '',
      images: data.images?.length ? data.images : [`https://picsum.photos/seed/${slugify(data.name)}/640/480`], price: Math.round(data.price as number), visitFee: Math.round(data.visitFee ?? 0),
      durationMinutes: data.durationMinutes as number, taxRatePercent: data.taxRatePercent ?? settings.taxes.defaultRatePercent, warrantyDays: data.warrantyDays ?? null,
      additionalCharges: body.additionalCharges == null ? [] : cleanCharges(body.additionalCharges), options: body.options == null ? [] : cleanOptions(body.options),
      serviceAreaIds: data.serviceAreaIds?.length ? data.serviceAreaIds : (await ctx.store.areas.all()).map((a) => a.id),
      active: data.active ?? true, rating: 0, ratingCount: 0, completedCount: 0, tags: data.tags ?? [],
    };
    ctx.store.services.add(s);
    await recountServices(ctx.store);
    audit(ctx, admin, 'service.create', 'Service', s.id, `Created service ${s.name}`);
    ctx.status(201);
    return s;
  }),

  route('patch', '/admin/catalogue/services/:id', async (ctx) => {
    const admin = await requireAdmin(ctx, 'services:edit');
    const s = await ctx.store.services.get(ctx.param('id'));
    if (!s) notFound('Service');
    const body = await ctx.body<Input>();
    const data = pickFields(body, SERVICE_SPEC) as Partial<Service>;
    if (data.price !== undefined && !(data.price > 0)) validation('Price must be greater than zero', { price: ['Invalid'] });
    if (data.name !== undefined) { data.name = data.name.trim(); if (!data.name) validation('Name is required', { name: ['Required'] }); }
    if (data.durationMinutes !== undefined && !(data.durationMinutes > 0)) validation('Duration is required', { durationMinutes: ['Invalid'] });
    const errors: Record<string, string[]> = {};
    checkServiceNumbers(data as Input, errors);
    if (Object.keys(errors).length) validation('Please fix the highlighted fields', errors);
    if (data.price !== undefined) data.price = Math.round(data.price);
    if (data.visitFee !== undefined) data.visitFee = Math.round(data.visitFee);
    if (data.slug !== undefined) {
      data.slug = slugify(data.slug);
      if (!data.slug) validation('Slug is required', { slug: ['Required'] });
      const other = await ctx.store.services.findOne({ slug: data.slug });
      if (other && other.id !== s.id) conflict('DUPLICATE_SLUG', `Another service already uses the slug ${data.slug}`, { slug: ['Already in use'] });
    }
    if (data.categoryId && data.categoryId !== s.categoryId) {
      const cat = await ctx.store.categories.get(data.categoryId);
      if (!cat) validation('Unknown category', { categoryId: ['Invalid'] });
      s.categoryName = cat.name;
    } else delete data.categoryId;
    if (body.options != null) data.options = cleanOptions(body.options);
    if (body.additionalCharges != null) data.additionalCharges = cleanCharges(body.additionalCharges);
    const renamed = data.name !== undefined && data.name !== s.name;
    Object.assign(s, data);
    if (renamed) await renameRuleScope(ctx.store, 'SERVICE', s.id, s.name);
    await recountServices(ctx.store);
    audit(ctx, admin, 'service.update', 'Service', s.id, `Updated service ${s.name}`);
    return s;
  }),

  route('get', '/admin/catalogue/services/:id', async (ctx) => {
    await requireAdmin(ctx, 'services:view');
    const s = (await ctx.store.services.get(ctx.param('id'))) ?? (await ctx.store.services.findOne({ slug: ctx.param('id') }));
    if (!s) notFound('Service');
    return s;
  }),

  route('post', '/admin/uploads/images', async (ctx) => {
    const admin = await requireAdmin(ctx);
    const file = (await ctx.formData()).file('file');
    if (!file || file.size === 0) validation('Attach an image', { file: ['Required'] });
    const detected = sniffImage(file.data);
    const extension = file.fileName.split('.').pop()?.toLowerCase() ?? '';
    const declared = file.contentType.toLowerCase();
    // The declared type, the file name and the actual bytes must all agree on a supported image format.
    if (!detected || declared !== detected || !IMAGE_EXTENSIONS[detected]!.includes(extension)) validation('Upload a JPEG, PNG, WebP or GIF image', { file: ['Unsupported file type'] });
    const key = `images/${randomBytes(16).toString('hex')}.${IMAGE_EXTENSIONS[detected]![0]}`;
    await ctx.services.storage.put(key, file.data, detected);
    ctx.store.files.add({ id: uid('file'), key, fileName: file.fileName.slice(0, 200), contentType: detected, size: file.size, purpose: 'catalogue-image', ownerId: admin.id, createdAt: nowIso() });
    ctx.status(201);
    return { url: ctx.services.storage.signedUrl(key, IMAGE_URL_TTL_SECONDS) };
  }, { maxFileBytes: MAX_IMAGE_BYTES }),

  /* ---------------- Service areas ---------------- */
  route('get', '/admin/catalogue/areas', async (ctx) => {
    await requireAdmin(ctx, 'services:view');
    return ctx.store.areas.all();
  }),

  route('post', '/admin/catalogue/areas', async (ctx) => {
    const admin = await requireAdmin(ctx, 'services:create');
    const body = await ctx.body<Input>();
    const data = pickFields(body, { name: 'string', city: 'string', active: 'boolean' }) as Partial<ServiceArea>;
    if (!data.name?.trim()) validation('Name is required', { name: ['Required'] });
    const pincodes = (Array.isArray(body.pincodes) ? body.pincodes : []).map((p) => String(p).trim()).filter(Boolean);
    if (!pincodes.length || pincodes.some((p) => !/^\d{6}$/.test(p))) validation('Enter at least one valid 6-digit pincode', { pincodes: ['Invalid pincode'] });
    const a: ServiceArea = { id: uid('area'), name: data.name.trim(), city: data.city?.trim() || 'Bengaluru', pincodes: [...new Set(pincodes)], active: data.active ?? true };
    ctx.store.areas.add(a);
    audit(ctx, admin, 'area.create', 'ServiceArea', a.id, `Added service area ${a.name}`);
    ctx.status(201);
    return a;
  }),

  route('patch', '/admin/catalogue/areas/:id', async (ctx) => {
    const admin = await requireAdmin(ctx, 'services:edit');
    const a = await ctx.store.areas.get(ctx.param('id'));
    if (!a) notFound('Service area');
    const body = await ctx.body<Input>();
    const data = pickFields(body, { name: 'string', city: 'string', active: 'boolean' }) as Partial<ServiceArea>;
    if (data.name !== undefined) { data.name = data.name.trim(); if (!data.name) validation('Name is required', { name: ['Required'] }); }
    if (data.city !== undefined && !data.city.trim()) delete data.city;
    if (body.pincodes != null) {
      const pincodes = (Array.isArray(body.pincodes) ? body.pincodes : []).map((p) => String(p).trim()).filter(Boolean);
      if (!pincodes.length || pincodes.some((p) => !/^\d{6}$/.test(p))) validation('Enter at least one valid 6-digit pincode', { pincodes: ['Invalid pincode'] });
      data.pincodes = [...new Set(pincodes)];
    }
    Object.assign(a, data);
    audit(ctx, admin, 'area.update', 'ServiceArea', a.id, `Updated service area ${a.name}`);
    return a;
  }),

  /* ---------------- Commission rules ---------------- */
  route('get', '/admin/pricing/commission-rules', async (ctx) => {
    await requireAdmin(ctx, 'pricing:view');
    return ctx.store.commissionRules.all();
  }),

  route('post', '/admin/pricing/commission-rules', async (ctx) => {
    const admin = await requireAdmin(ctx, 'pricing:create');
    const data = pickFields(await ctx.body<Input>(), { scope: 'string', scopeId: 'string?', ratePercent: 'number', minPlatformFee: 'number', effectiveFrom: 'date', active: 'boolean' }) as Partial<CommissionRule>;
    if (!((data.ratePercent as number) >= 0 && (data.ratePercent as number) <= 100)) validation('Rate must be between 0 and 100', { ratePercent: ['0–100'] });
    if (!data.scope || !RULE_SCOPES.includes(data.scope)) validation('Choose a valid scope', { scope: ['Invalid'] });
    if (data.minPlatformFee !== undefined && !(data.minPlatformFee >= 0)) validation('Minimum platform fee cannot be negative', { minPlatformFee: ['Invalid'] });
    const scopeName = await scopeNameOf(ctx.store, data.scope, data.scopeId);
    if (!scopeName) validation('Choose a valid scope target', { scopeId: ['Not found'] });
    const r: CommissionRule = {
      id: uid('cr'), scope: data.scope, scopeId: data.scope === 'GLOBAL' ? null : data.scopeId ?? null, scopeName, ratePercent: data.ratePercent as number,
      minPlatformFee: Math.round(data.minPlatformFee ?? 0), effectiveFrom: data.effectiveFrom ?? nowIso(), active: data.active ?? true,
    };
    ctx.store.commissionRules.add(r);
    if (r.scope === 'GLOBAL' && r.active) (await ctx.store.kv('settings')).commission.defaultRatePercent = r.ratePercent;
    audit(ctx, admin, 'commission.create', 'CommissionRule', r.id, `Created ${r.ratePercent}% rule for ${scopeName}`);
    ctx.status(201);
    return r;
  }),

  route('patch', '/admin/pricing/commission-rules/:id', async (ctx) => {
    const admin = await requireAdmin(ctx, 'pricing:edit');
    const r = await ctx.store.commissionRules.get(ctx.param('id'));
    if (!r) notFound('Commission rule');
    const data = pickFields(await ctx.body<Input>(), { scope: 'string', scopeId: 'string?', ratePercent: 'number', minPlatformFee: 'number', effectiveFrom: 'date', active: 'boolean' }) as Partial<CommissionRule>;
    if (data.ratePercent !== undefined && !(data.ratePercent >= 0 && data.ratePercent <= 100)) validation('Rate must be between 0 and 100', { ratePercent: ['0–100'] });
    if (data.minPlatformFee !== undefined) { if (!(data.minPlatformFee >= 0)) validation('Minimum platform fee cannot be negative', { minPlatformFee: ['Invalid'] }); data.minPlatformFee = Math.round(data.minPlatformFee); }
    if (data.scope !== undefined || data.scopeId !== undefined) {
      const scope = data.scope ?? r.scope;
      if (!RULE_SCOPES.includes(scope)) validation('Choose a valid scope', { scope: ['Invalid'] });
      const scopeId = scope === 'GLOBAL' ? null : data.scopeId !== undefined ? data.scopeId : r.scopeId;
      const scopeName = await scopeNameOf(ctx.store, scope, scopeId);
      if (!scopeName) validation('Choose a valid scope target', { scopeId: ['Not found'] });
      Object.assign(data, { scope, scopeId, scopeName });
    }
    Object.assign(r, data);
    if (r.scope === 'GLOBAL' && r.active) (await ctx.store.kv('settings')).commission.defaultRatePercent = r.ratePercent;
    audit(ctx, admin, 'commission.update', 'CommissionRule', r.id, `Updated rule for ${r.scopeName}`);
    return r;
  }),

  route('get', '/admin/pricing/preview', async (ctx) => {
    await requireAdmin(ctx, 'pricing:view');
    const amount = ctx.queryNum('amount');
    if (amount === undefined || amount < 0) validation('amount is required', { amount: ['Required'] });
    const svc = await ctx.store.services.get(ctx.query('serviceId'));
    const settings = await ctx.store.kv('settings');
    const active = await ctx.store.commissionRules.find({ active: true });
    const rule = (svc && active.find((r) => r.scope === 'SERVICE' && r.scopeId === svc.id)) || (svc && active.find((r) => r.scope === 'CATEGORY' && r.scopeId === svc.categoryId)) || active.find((r) => r.scope === 'GLOBAL');
    const ratePercent = rule?.ratePercent ?? settings.commission.defaultRatePercent;
    const platform = Math.min(amount, Math.max(rule?.minPlatformFee ?? 0, Math.round(amount * ratePercent / 100)));
    return { platform, technician: amount - platform, ratePercent, tax: Math.round(amount * (svc?.taxRatePercent ?? settings.taxes.defaultRatePercent) / 100) };
  }),

  /* ---------------- Coupons ---------------- */
  route('get', '/admin/coupons', async (ctx) => {
    await requireAdmin(ctx, 'coupons:view');
    const active = ctx.queryBool('active');
    const coupons = await ctx.store.coupons.all();
    return paginate(active === undefined ? coupons : coupons.filter((c) => c.active === active), ctx.listQuery());
  }),

  route('post', '/admin/coupons', async (ctx) => {
    const admin = await requireAdmin(ctx, 'coupons:create');
    const data = pickFields(await ctx.body<Input>(), COUPON_SPEC) as Partial<Coupon>;
    const code = (data.code ?? '').trim().toUpperCase();
    const errors = couponErrors(data as Coupon);
    if (!/^[A-Z0-9]{4,16}$/.test(code)) errors.code = ['4–16 letters or digits'];
    if (Object.keys(errors).length) validation('Please fix the highlighted fields', errors);
    if (await ctx.store.coupons.findOne({ code })) conflict('DUPLICATE_CODE', `Coupon ${code} already exists`, { code: ['Already in use'] });
    const d = data as Coupon;
    const c: Coupon = {
      id: uid('cpn'), code, type: d.type, value: d.value, maxDiscount: d.maxDiscount ?? null, minAmount: d.minAmount ?? 0, validFrom: d.validFrom, validTo: d.validTo,
      usageLimit: d.usageLimit ?? null, perUserLimit: d.perUserLimit ?? null, usedCount: 0, eligibleServiceIds: d.eligibleServiceIds ?? [], firstBookingOnly: !!d.firstBookingOnly,
      active: d.active ?? true, ...(d.description !== undefined ? { description: d.description } : {}),
    };
    ctx.store.coupons.add(c);
    audit(ctx, admin, 'coupon.create', 'Coupon', c.id, `Created coupon ${c.code}`);
    ctx.status(201);
    return c;
  }),

  route('patch', '/admin/coupons/:id', async (ctx) => {
    const admin = await requireAdmin(ctx, 'coupons:edit');
    const c = await ctx.store.coupons.get(ctx.param('id'));
    if (!c) notFound('Coupon');
    const data = pickFields(await ctx.body<Input>(), COUPON_SPEC) as Partial<Coupon>;
    if (data.code !== undefined) {
      const code = data.code.trim().toUpperCase();
      if (!/^[A-Z0-9]{4,16}$/.test(code)) validation('Please fix the highlighted fields', { code: ['4–16 letters or digits'] });
      const other = await ctx.store.coupons.findOne({ code });
      if (other && other.id !== c.id) conflict('DUPLICATE_CODE', `Coupon ${code} already exists`, { code: ['Already in use'] });
      data.code = code;
    }
    const errors = couponErrors({ ...c, ...data });
    if (Object.keys(errors).length) validation('Please fix the highlighted fields', errors);
    Object.assign(c, data);
    audit(ctx, admin, 'coupon.update', 'Coupon', c.id, `Updated coupon ${c.code}`);
    return c;
  }),

  route('delete', '/admin/coupons/:id', async (ctx) => {
    const admin = await requireAdmin(ctx, 'coupons:delete');
    const c = await ctx.store.coupons.get(ctx.param('id'));
    if (!c) notFound('Coupon');
    ctx.store.coupons.remove(c.id);
    audit(ctx, admin, 'coupon.delete', 'Coupon', c.id, `Deleted coupon ${c.code}`);
    return undefined;
  }),

  /* ---------------- Banners ---------------- */
  route('get', '/admin/banners', async (ctx) => {
    await requireAdmin(ctx, 'banners:view');
    return (await ctx.store.banners.all()).sort((a, b) => a.displayOrder - b.displayOrder);
  }),

  route('post', '/admin/banners', async (ctx) => {
    const admin = await requireAdmin(ctx, 'banners:create');
    const data = pickFields(await ctx.body<Input>(), BANNER_SPEC) as Partial<Banner>;
    if (!data.title?.trim()) validation('Title is required', { title: ['Required'] });
    if (!data.imageUrl) validation('Upload a banner image', { imageUrl: ['Required'] });
    const b: Banner = {
      id: uid('bnr'), title: data.title.trim(), ...(data.description !== undefined ? { description: data.description } : {}), imageUrl: data.imageUrl, actionType: data.actionType ?? 'NONE',
      ...(data.actionValue !== undefined ? { actionValue: data.actionValue } : {}), startsAt: data.startsAt ?? nowIso(), endsAt: data.endsAt ?? new Date(Date.now() + 30 * 86_400_000).toISOString(),
      active: data.active ?? true, displayOrder: data.displayOrder ?? (await ctx.store.banners.count()) + 1,
    };
    checkBanner(b);
    ctx.store.banners.add(b);
    audit(ctx, admin, 'banner.create', 'Banner', b.id, `Created banner "${b.title}"`);
    ctx.status(201);
    return b;
  }),

  route('patch', '/admin/banners/:id', async (ctx) => {
    const admin = await requireAdmin(ctx, 'banners:edit');
    const b = await ctx.store.banners.get(ctx.param('id'));
    if (!b) notFound('Banner');
    const data = pickFields(await ctx.body<Input>(), BANNER_SPEC) as Partial<Banner>;
    if (data.title !== undefined) { data.title = data.title.trim(); if (!data.title) validation('Title is required', { title: ['Required'] }); }
    if (data.imageUrl !== undefined && !data.imageUrl) validation('Upload a banner image', { imageUrl: ['Required'] });
    checkBanner({ ...b, ...data });
    Object.assign(b, data);
    audit(ctx, admin, 'banner.update', 'Banner', b.id, `Updated banner "${b.title}"`);
    return b;
  }),

  route('delete', '/admin/banners/:id', async (ctx) => {
    const admin = await requireAdmin(ctx, 'banners:delete');
    const b = await ctx.store.banners.get(ctx.param('id'));
    if (!b) notFound('Banner');
    ctx.store.banners.remove(b.id);
    audit(ctx, admin, 'banner.delete', 'Banner', b.id, 'Deleted banner');
    return undefined;
  }),
];
