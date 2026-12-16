/**
 * Demo data loader. Reuses the deterministic seed of the frontend mock (@fixit/api-client/mock/db) so the
 * real API starts with the same catalogue, people, bookings and orders the screens were designed against.
 * Development and tests only; refuses to run in production.
 */
import { buildSeed } from '@fixit/api-client/mock/db';
import type { Config } from './config';
import type { Database } from './db/driver';
import { hashPassword } from './auth/tokens';
import { createStore } from './store/store';
import { collections, type CollectionName } from './store/collections';

export const SEED_ADMIN_PASSWORD = 'Admin@123';

export async function isEmpty(db: Database): Promise<boolean> {
  const res = await db.query<{ n: number | string }>('SELECT count(*) AS n FROM admin_users');
  return Number(res.rows[0]?.n ?? 0) === 0;
}

export async function seedDatabase(db: Database, cfg: Pick<Config, 'env'>, now = new Date()): Promise<void> {
  if (cfg.env === 'production') throw new Error('Refusing to load demo data in production');
  const seed = buildSeed(now);
  const passwordHash = await hashPassword(SEED_ADMIN_PASSWORD);

  await db.transaction(async (q) => {
    const store = createStore(q);
    // Arrays in the seed are newest-first; rows are inserted oldest-first so `seq DESC` reproduces that order.
    const addAll = <T,>(items: T[], add: (item: T) => void) => { for (const it of [...items].reverse()) add(it); };

    addAll(seed.adminUsers, (u) => { store.adminUsers.add(u); store.adminCredentials.add({ passwordHash, updatedAt: now.toISOString(), mfaSecret: null }, { id: u.id }); });
    addAll(seed.roles, (r) => store.roles.add(r));
    addAll(seed.customers, (c) => store.customers.add(c));
    for (const [customerId, list] of Object.entries(seed.addresses)) addAll(list, (a) => store.addresses.add(a, { owner: customerId }));
    addAll(seed.technicians, (t) => store.technicians.add(t));
    for (const [techId, loc] of Object.entries(seed.technicianLocations)) store.technicianLocations.add(loc, { id: techId });
    addAll(seed.categories, (c) => store.categories.add(c));
    addAll(seed.services, (s) => store.services.add(s));
    addAll(seed.areas, (a) => store.areas.add(a));
    addAll(seed.banners, (b) => store.banners.add(b));
    addAll(seed.coupons, (c) => store.coupons.add(c));
    for (const [key, count] of Object.entries(seed.couponUsage)) store.couponUsage.add({ count }, { id: key });
    addAll(seed.commissionRules, (r) => store.commissionRules.add(r));
    addAll(seed.bookings, (b) => store.bookings.add(b));
    for (const [bookingId, items] of Object.entries(seed.checklists)) store.checklists.add({ items }, { id: bookingId });
    addAll(seed.jobRequests, (j) => store.jobRequests.add({ ...j, technicianId: j.booking.technician?.id ?? '', status: 'OPEN' }));
    addAll(seed.reviews, (r) => store.reviews.add(r));
    addAll(seed.transactions, (t) => store.transactions.add(t));
    // Ledger and stock history are oldest-first in the seed, so they are inserted as they are.
    for (const [techId, entries] of Object.entries(seed.ledger)) for (const e of entries) store.ledger.add(e, { owner: techId });
    addAll(seed.payouts, (p) => store.payouts.add(p));
    addAll(seed.productCategories, (c) => store.productCategories.add(c));
    addAll(seed.products, (p) => store.products.add(p));
    for (const [productId, entries] of Object.entries(seed.stockHistory)) {
      entries.forEach((e, i) => store.stockHistory.add({ id: `stk_${productId}_${i + 1}`, ...e }, { owner: productId }));
    }
    addAll(seed.orders, (o) => store.orders.add(o));
    for (const [userId, list] of Object.entries(seed.notifications)) addAll(list, (n) => store.notifications.add(n, { owner: userId }));
    addAll(seed.tickets, (t) => store.tickets.add(t));
    addAll(seed.complaints, (c) => store.complaints.add(c));
    addAll(seed.auditLogs, (a) => store.auditLogs.add(a));
    await store.setKv('settings', seed.settings);
    await store.setKv('secrets', seed.secrets);
    await store.setKv('faqs', seed.faqs);
    await store.flush();
  });
}

/** Rewrites projected columns and search text for every collection (after changing collections.ts). */
export async function reprojectAll(db: Database): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  await db.transaction(async (q) => {
    const store = createStore(q);
    for (const name of Object.keys(collections) as CollectionName[]) out[name] = await store.collection(name).reproject();
  });
  return out;
}
