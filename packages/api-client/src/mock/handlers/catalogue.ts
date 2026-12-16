import type { Review, Service } from '../../types';
import { withCategoryContent } from '../../content';
import { db } from '../db';
import { slotsFor } from '../domain/bookings';
import { findProduct } from '../domain/shop';
import { notFound, paginate, principalOf, route, validation } from '../util';

function withoutSort(url: URL) { const u = new URL(url.toString()); u.searchParams.delete('sort'); return u; }

export function sortServices(list: Service[], sort: string | undefined): Service[] {
  switch (sort) {
    case 'price_asc': return [...list].sort((a, b) => a.price - b.price);
    case 'price_desc': return [...list].sort((a, b) => b.price - a.price);
    case 'rating': return [...list].sort((a, b) => b.rating - a.rating || b.ratingCount - a.ratingCount);
    case 'newest': return [...list].reverse();
    case 'popular': case undefined: return [...list].sort((a, b) => b.completedCount - a.completedCount);
    default: return list;
  }
}

export function reviewsForService(serviceId: string): Review[] {
  return db.bookings.filter((b) => b.review && b.items.some((i) => i.serviceId === serviceId)).map((b) => b.review as Review).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export const catalogueHandlers = [
  route('get', '/catalogue/categories', () => db.categories.filter((c) => c.active).sort((a, b) => a.displayOrder - b.displayOrder)),

  route('get', '/catalogue/categories/:id', (ctx) => {
    const id = ctx.param('id');
    const c = db.categories.find((x) => x.active && (x.id === id || x.slug === id));
    if (!c) notFound('Category');
    const areaId = ctx.query('areaId');
    const services = sortServices(db.services.filter((s) => s.active && s.categoryId === c.id && (!areaId || s.serviceAreaIds.includes(areaId))), 'popular');
    const ratingCount = services.reduce((n, s) => n + s.ratingCount, 0);
    const rating = ratingCount ? Math.round((services.reduce((n, s) => n + s.rating * s.ratingCount, 0) / ratingCount) * 100) / 100 : 0;
    const related = db.categories.filter((x) => x.active && x.id !== c.id).sort((a, b) => a.displayOrder - b.displayOrder).slice(0, 4);
    return { category: withCategoryContent(c), services, rating, ratingCount, completedCount: services.reduce((n, s) => n + s.completedCount, 0), related };
  }),

  route('get', '/catalogue/services', (ctx) => {
    let list = db.services.filter((s) => s.active);
    const categoryId = ctx.query('categoryId'); if (categoryId) list = list.filter((s) => s.categoryId === categoryId || db.categories.find((c) => c.slug === categoryId)?.id === s.categoryId);
    const areaId = ctx.query('areaId'); if (areaId) list = list.filter((s) => s.serviceAreaIds.includes(areaId));
    const min = ctx.queryNum('minPrice'); if (min !== undefined) list = list.filter((s) => s.price >= min);
    const max = ctx.queryNum('maxPrice'); if (max !== undefined) list = list.filter((s) => s.price <= max);
    const sort = ctx.query('sort');
    const custom = ['popular', 'price_asc', 'price_desc', 'rating', 'newest'].includes(sort ?? '') || sort === undefined;
    if (custom) list = sortServices(list, sort);
    return paginate(list, custom ? withoutSort(ctx.url) : ctx.url);
  }),

  route('get', '/catalogue/featured', (ctx) => {
    const areaId = ctx.query('areaId');
    const active = db.services.filter((s) => s.active && (!areaId || s.serviceAreaIds.includes(areaId)));
    const popular = sortServices(active, 'popular').slice(0, 8);
    const recommended = [...active].filter((s) => s.tags.includes('popular') || s.rating >= 4.5).sort((a, b) => b.rating - a.rating).slice(0, 8);
    const p = principalOf(ctx.request);
    let recent: Service[] = [];
    if (p?.type === 'customer') {
      const ids = [...new Set(db.bookings.filter((b) => b.customer.id === p.id).flatMap((b) => b.items.map((i) => i.serviceId)))];
      recent = ids.map((id) => active.find((s) => s.id === id)).filter((s): s is Service => !!s).slice(0, 6);
    }
    if (!recent.length) recent = sortServices(active, 'newest').slice(0, 6);
    const newest = sortServices(active, 'newest').slice(0, 8);
    const categories = db.categories.filter((c) => c.active).sort((a, b) => a.displayOrder - b.displayOrder).flatMap((category) => {
      const own = active.filter((s) => s.categoryId === category.id);
      if (!own.length) return [];
      const count = own.reduce((n, s) => n + s.ratingCount, 0);
      const rating = count ? Math.round((own.reduce((n, s) => n + s.rating * s.ratingCount, 0) / count) * 100) / 100 : 0;
      return [{ category, rating, minPrice: Math.min(...own.map((s) => s.price)), maxPrice: Math.max(...own.map((s) => s.price)) }];
    });
    return { popular, recommended, recent, newest, categories };
  }),

  route('get', '/catalogue/banners', () => {
    const now = Date.now();
    return db.banners.filter((b) => b.active && new Date(b.startsAt).getTime() <= now && new Date(b.endsAt).getTime() >= now).sort((a, b) => a.displayOrder - b.displayOrder);
  }),

  route('get', '/catalogue/areas', () => db.areas.filter((a) => a.active)),

  route('get', '/catalogue/areas/check', (ctx) => {
    const pincode = (ctx.query('pincode') ?? '').trim();
    if (!/^\d{6}$/.test(pincode)) validation('Enter a valid 6-digit pincode', { pincode: ['Invalid pincode'] });
    const area = db.areas.find((a) => a.active && a.pincodes.includes(pincode));
    return area ? { serviceable: true, area } : { serviceable: false };
  }),

  route('get', '/catalogue/slots', (ctx) => {
    const date = ctx.query('date');
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) validation('date must be YYYY-MM-DD', { date: ['Invalid date'] });
    const ids = (ctx.query('serviceIds') ?? '').split(',').filter(Boolean);
    const duration = ids.map((id) => db.services.find((s) => s.id === id || s.slug === id)?.durationMinutes ?? 60).reduce((a, b) => a + b, 0) || 60;
    const maxAhead = db.settings.booking.maxDaysAhead;
    const target = new Date(date).getTime();
    if (target > Date.now() + maxAhead * 86_400_000) return [];
    return slotsFor(date, duration);
  }),

  route('get', '/catalogue/faqs', () => db.faqs),

  route('get', '/catalogue/services/:id/reviews', (ctx) => {
    const s = db.services.find((x) => x.id === ctx.param('id') || x.slug === ctx.param('id'));
    if (!s) notFound('Service');
    return paginate(reviewsForService(s.id), ctx.url);
  }),

  route('get', '/catalogue/services/:id', (ctx) => {
    const s = db.services.find((x) => (x.id === ctx.param('id') || x.slug === ctx.param('id')) && x.active);
    if (!s) notFound('Service');
    return s;
  }),

  /* ---------------- Shop (public) ---------------- */
  route('get', '/shop/categories', () => db.productCategories.filter((c) => c.active)),

  route('get', '/shop/products', (ctx) => {
    let list = db.products.filter((p) => p.active);
    const categoryId = ctx.query('categoryId'); if (categoryId) list = list.filter((p) => p.categoryId === categoryId || db.productCategories.find((c) => c.slug === categoryId)?.id === p.categoryId);
    if (ctx.queryBool('inStock')) list = list.filter((p) => p.stock > 0);
    const sort = ctx.query('sort');
    if (sort === 'price_asc') list = [...list].sort((a, b) => a.price - b.price);
    else if (sort === 'price_desc') list = [...list].sort((a, b) => b.price - a.price);
    else if (sort === 'rating') list = [...list].sort((a, b) => b.rating - a.rating);
    else if (sort === 'popular' || !sort) list = [...list].sort((a, b) => b.ratingCount - a.ratingCount);
    const custom = !sort || ['price_asc', 'price_desc', 'rating', 'popular'].includes(sort);
    return paginate(list, custom ? withoutSort(ctx.url) : ctx.url);
  }),

  route('get', '/shop/products/:id', (ctx) => { const p = findProduct(ctx.param('id')); if (!p.active) notFound('Product'); return p; }),
];
