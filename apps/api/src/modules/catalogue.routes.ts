/**
 * Public catalogue: categories, services, featured lists, banners, service areas, FAQs and service reviews.
 * No sign-in is needed. Only active categories, services, banners and areas are exposed.
 *
 * GET /catalogue/slots uses the booking rules in domain/bookings.ts.
 */
import type { Paginated, Review, Service } from '@fixit/api-client';
import { slotsFor } from '../domain/bookings';
import { categoryDetail, featuredCategories, findActiveCategory } from '../domain/catalogue';
import { notFound, validation } from '../http/errors';
import { route, type Ctx, type RouteDef } from '../http/route';
import { paginate } from '../http/util';
import type { Where } from '../store/store';

const SERVICE_SORTS = ['popular', 'price_asc', 'price_desc', 'rating', 'newest'];
/** Bookings read to work out a customer's recently booked services. */
const RECENT_BOOKINGS = 50;

/** `list` must be in store order (newest first). */
export function sortServices(list: Service[], sort: string | undefined): Service[] {
  switch (sort) {
    case 'price_asc': return [...list].sort((a, b) => a.price - b.price);
    case 'price_desc': return [...list].sort((a, b) => b.price - a.price);
    case 'rating': return [...list].sort((a, b) => b.rating - a.rating || b.ratingCount - a.ratingCount);
    case 'newest': return [...list];
    case 'popular': case undefined: return [...list].sort((a, b) => b.completedCount - a.completedCount);
    default: return list;
  }
}

async function findService(ctx: Ctx, idOrSlug: string): Promise<Service | undefined> {
  return (await ctx.store.services.get(idOrSlug)) ?? (await ctx.store.services.findOne({ slug: idOrSlug }));
}

const REVIEW_SORT_COLUMNS: Record<string, string> = { createdAt: 'r.created_at', rating: 'r.rating' };

/** Reviews of bookings that included the service, newest first unless sorted by rating or createdAt. */
async function reviewsForService(ctx: Ctx, serviceId: string): Promise<Paginated<Review>> {
  const { page, pageSize, sort, q } = ctx.listQuery();
  const params: unknown[] = [JSON.stringify([{ serviceId }])];
  let where = `b.doc->'items' @> $1::jsonb`;
  if (q) { params.push(`%${q.toLowerCase()}%`); where += ` AND r.search LIKE $${params.length}`; }
  const [field, dir] = (sort ?? '').split(':');
  const column = REVIEW_SORT_COLUMNS[field ?? ''];
  const order = column ? `${column} ${dir === 'asc' ? 'ASC' : 'DESC'}, r.seq DESC` : 'r.created_at DESC, r.seq DESC';
  const from = 'FROM reviews r JOIN bookings b ON b.id = r.booking_id';
  const counted = await ctx.store.sql<{ n: number | string }>(`SELECT count(*) AS n ${from} WHERE ${where}`, params);
  const rows = await ctx.store.sql<{ doc: Review }>(`SELECT r.doc AS doc ${from} WHERE ${where} ORDER BY ${order} LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`, params);
  return { items: rows.map((r) => r.doc), page, pageSize, total: Number(counted[0]?.n ?? 0) };
}

export const catalogueRoutes: RouteDef[] = [
  route('get', '/catalogue/categories', (ctx) => ctx.store.categories.find({ active: true }, { sort: 'displayOrder:asc' })),

  /** A whole category page: the category with its content, its services (popular first), aggregate rating and related categories. */
  route('get', '/catalogue/categories/:id', async (ctx) => {
    const c = await findActiveCategory(ctx.store, ctx.param('id'));
    if (!c) notFound('Category');
    const areaId = ctx.query('areaId');
    const services = sortServices(await ctx.store.services.find({ active: true, categoryId: c.id, areaIds: areaId ? { has: areaId } : undefined }), 'popular');
    return categoryDetail(ctx.store, c, services);
  }),

  route('get', '/catalogue/services', async (ctx) => {
    const where: Where = { active: true };
    const categoryId = ctx.query('categoryId');
    if (categoryId) {
      // Accepts a category id or slug.
      const bySlug = await ctx.store.categories.findOne({ slug: categoryId });
      where.categoryId = bySlug && bySlug.id !== categoryId ? [categoryId, bySlug.id] : categoryId;
    }
    const areaId = ctx.query('areaId');
    if (areaId) where.areaIds = { has: areaId };
    const min = ctx.queryNum('minPrice');
    const max = ctx.queryNum('maxPrice');
    if (min !== undefined || max !== undefined) where.price = { gte: min, lte: max };

    const list = await ctx.store.services.find(where);
    const input = ctx.listQuery();
    const sort = ctx.query('sort');
    const custom = sort === undefined || SERVICE_SORTS.includes(sort);
    return custom ? paginate(sortServices(list, sort), { ...input, sort: undefined }) : paginate(list, input);
  }),

  route('get', '/catalogue/featured', async (ctx) => {
    const areaId = ctx.query('areaId');
    const active = await ctx.store.services.find({ active: true, areaIds: areaId ? { has: areaId } : undefined });
    const popular = sortServices(active, 'popular').slice(0, 8);
    const recommended = active.filter((s) => s.tags.includes('popular') || s.rating >= 4.5).sort((a, b) => b.rating - a.rating).slice(0, 8);
    let recent: Service[] = [];
    const p = ctx.principal;
    if (p?.type === 'customer') {
      const bookings = await ctx.store.bookings.find({ customerId: p.id }, { limit: RECENT_BOOKINGS });
      const ids = [...new Set(bookings.flatMap((b) => b.items.map((i) => i.serviceId)))];
      recent = ids.map((id) => active.find((s) => s.id === id)).filter((s): s is Service => !!s).slice(0, 6);
    }
    if (!recent.length) recent = sortServices(active, 'newest').slice(0, 6);
    const newest = sortServices(active, 'newest').slice(0, 8);
    const categories = featuredCategories(await ctx.store.categories.find({ active: true }, { sort: 'displayOrder:asc' }), active);
    return { popular, recommended, recent, newest, categories };
  }),

  route('get', '/catalogue/banners', async (ctx) => {
    const now = Date.now();
    const banners = await ctx.store.banners.find({ active: true }, { sort: 'displayOrder:asc' });
    return banners.filter((b) => new Date(b.startsAt).getTime() <= now && new Date(b.endsAt).getTime() >= now);
  }),

  route('get', '/catalogue/areas', (ctx) => ctx.store.areas.find({ active: true })),

  route('get', '/catalogue/areas/check', async (ctx) => {
    const pincode = (ctx.query('pincode') ?? '').trim();
    if (!/^\d{6}$/.test(pincode)) validation('Enter a valid 6-digit pincode', { pincode: ['Invalid pincode'] });
    const area = await ctx.store.areas.findOne({ active: true, pincodes: { has: pincode } });
    return area ? { serviceable: true, area } : { serviceable: false };
  }),

  route('get', '/catalogue/faqs', (ctx) => ctx.store.kv('faqs')),

  route('get', '/catalogue/services/:id/reviews', async (ctx) => {
    const s = await findService(ctx, ctx.param('id'));
    if (!s) notFound('Service');
    return reviewsForService(ctx, s.id);
  }),

  route('get', '/catalogue/services/:id', async (ctx) => {
    const s = await findService(ctx, ctx.param('id'));
    if (!s || !s.active) notFound('Service');
    return s;
  }),

  route('get', '/catalogue/slots', async (ctx) => {
    const date = ctx.query('date');
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) validation('date must be YYYY-MM-DD', { date: ['Invalid date'] });
    const ids = (ctx.query('serviceIds') ?? '').split(',').filter(Boolean).slice(0, 20);
    let duration = 0;
    for (const id of ids) duration += (await findService(ctx, id))?.durationMinutes ?? 60;
    const maxAhead = (await ctx.store.kv('settings')).booking.maxDaysAhead;
    if (new Date(date).getTime() > Date.now() + maxAhead * 86_400_000) return [];
    return slotsFor(ctx.store, date, duration || 60);
  }),
];
