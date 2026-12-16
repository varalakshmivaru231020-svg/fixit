/**
 * In-memory mock database. Seeded deterministically (mulberry32, fixed seed) so data is stable across reloads;
 * only the calendar anchor (today) moves. `db.reset()` restores the seed and clears idempotency caches.
 */
import type { Address, AdminUser, AppSettings, AuditLog, Banner, Booking, Cart, ChecklistItem, CommissionRule, Complaint, Coupon, Customer, JobRequest, LedgerEntry, Notification, Order, Payout, Product, ProductCart, ProductCategory, Review, RoleDefinition, Service, ServiceArea, ServiceCategory, SupportTicket, Technician, Transaction } from '../types';
import { FAQS, seedAreas, seedBanners, seedCategories, seedCommissionRules, seedCoupons, seedServices } from './seed/catalogue';
import { seedAddresses, seedAdminUsers, seedCustomers, seedRoles, seedTechnicians } from './seed/users';
import { seedBookings } from './seed/bookings';
import { seedOrders, seedProductCategories, seedProducts, type StockHistoryEntry } from './seed/shop';
import { seedAuditLogs, seedComplaints, seedNotifications, seedSettings, seedTickets } from './seed/misc';

// Reference data that is not demo data: the role/permission matrix, default settings and FAQ copy.
// apps/api uses these to initialise an empty production database (src/bootstrap.ts).
export { ROLE_PERMISSIONS, seedRoles } from './seed/users';
export { seedSettings } from './seed/misc';
export { FAQS } from './seed/catalogue';
import { clearIdempotencyCache, createRng } from './util';

export interface OtpRequest { id: string; phone: string; audience: 'CUSTOMER' | 'TECHNICIAN'; attempts: number; createdAt: number; verified: boolean }
export interface DeviceRegistration { userId: string; fcmToken: string; platform: 'ANDROID' | 'IOS' | 'WEB'; registeredAt: string }

export interface MockState {
  seededAt: string;
  adminUsers: AdminUser[];
  roles: RoleDefinition[];
  customers: Customer[];
  addresses: Record<string, Address[]>;
  technicians: Technician[];
  technicianLocations: Record<string, { lat: number; lng: number; updatedAt: string }>;
  categories: ServiceCategory[];
  services: Service[];
  areas: ServiceArea[];
  faqs: { q: string; a: string }[];
  banners: Banner[];
  coupons: Coupon[];
  /** `${couponId}:${customerId}` -> times used */
  couponUsage: Record<string, number>;
  commissionRules: CommissionRule[];
  bookings: Booking[];
  checklists: Record<string, ChecklistItem[]>;
  jobRequests: JobRequest[];
  reviews: Review[];
  transactions: Transaction[];
  ledger: Record<string, LedgerEntry[]>;
  payouts: Payout[];
  productCategories: ProductCategory[];
  products: Product[];
  stockHistory: Record<string, StockHistoryEntry[]>;
  orders: Order[];
  carts: Record<string, Cart>;
  shopCarts: Record<string, ProductCart>;
  notifications: Record<string, Notification[]>;
  tickets: SupportTicket[];
  complaints: Complaint[];
  auditLogs: AuditLog[];
  settings: AppSettings;
  /** Write-only secrets: we only remember that a key was set. */
  secrets: Record<string, { setAt: string; lastTestedAt?: string }>;
  otpRequests: Record<string, OtpRequest>;
  devices: DeviceRegistration[];
  deletionRequests: { customerId: string; reason: string; at: string }[];
  issues: { bookingId: string; technicianId: string; reason: string; description: string; at: string }[];
}

export const SEED = 20251210;

export function buildSeed(now = new Date()): MockState {
  const rng = createRng(SEED);
  const areas = seedAreas();
  const categories = seedCategories();
  const services = seedServices(rng, categories, areas);
  const adminUsers = seedAdminUsers(now);
  const roles = seedRoles(adminUsers);
  const customers = seedCustomers(rng, now);
  const addresses = seedAddresses(rng, customers, areas);
  const technicians = seedTechnicians(rng, now, categories, areas);
  const settings = seedSettings();
  const coupons = seedCoupons(now);
  const banners = seedBanners(now);
  const commissionRules = seedCommissionRules(now);
  const bookingSeed = seedBookings(rng, now, { customers, addresses, services, technicians, commissionRate: settings.commission.defaultRatePercent });
  const productCategories = seedProductCategories();
  const { products, stockHistory } = seedProducts(rng, now, productCategories);
  const orderSeed = seedOrders(rng, now, { customers, addresses, products });
  const transactions = [...bookingSeed.transactions, ...orderSeed.transactions].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const notifications = seedNotifications(rng, now, { customers, technicians, bookings: bookingSeed.bookings, orders: orderSeed.orders });
  const tickets = seedTickets(rng, now, { customers, bookings: bookingSeed.bookings, orders: orderSeed.orders });
  const complaints = seedComplaints(rng, { bookings: bookingSeed.bookings });
  const auditLogs = seedAuditLogs(rng, now, { admins: adminUsers, bookings: bookingSeed.bookings, technicians });
  const technicianLocations: MockState['technicianLocations'] = {};
  for (const t of technicians) if (t.online) technicianLocations[t.id] = { lat: 12.93 + rng.next() * 0.06, lng: 77.58 + rng.next() * 0.06, updatedAt: now.toISOString() };
  // Demo customer already used FIXIT100 on one booking? Keep it unused so the coupon flow can be demoed.
  const couponUsage: Record<string, number> = {};

  return {
    seededAt: now.toISOString(),
    adminUsers, roles, customers, addresses, technicians, technicianLocations,
    categories, services, areas, faqs: FAQS, banners, coupons, couponUsage, commissionRules,
    bookings: bookingSeed.bookings, checklists: bookingSeed.checklists, jobRequests: bookingSeed.jobRequests, reviews: bookingSeed.reviews,
    transactions, ledger: bookingSeed.ledger, payouts: bookingSeed.payouts,
    productCategories, products, stockHistory, orders: orderSeed.orders,
    carts: {}, shopCarts: {}, notifications, tickets, complaints, auditLogs, settings,
    secrets: { RAZORPAY_KEY_ID: { setAt: now.toISOString() }, RAZORPAY_KEY_SECRET: { setAt: now.toISOString() }, MSG91_AUTH_KEY: { setAt: now.toISOString() } },
    otpRequests: {}, devices: [], deletionRequests: [], issues: [],
  };
}

export type MockDb = MockState & {
  /** Restore the deterministic seed and clear request caches. */
  reset(): void;
};

function createDb(): MockDb {
  const db = { ...buildSeed() } as MockDb;
  db.reset = () => {
    const fresh = buildSeed();
    for (const key of Object.keys(fresh) as (keyof MockState)[]) (db as unknown as Record<string, unknown>)[key] = fresh[key];
    clearIdempotencyCache();
  };
  return db;
}

export const db: MockDb = createDb();
