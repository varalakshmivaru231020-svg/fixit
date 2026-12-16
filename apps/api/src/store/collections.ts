/**
 * Collection definitions.
 *
 * Persistence model: each aggregate (booking, order, technician, ...) is stored as one row holding
 * the API-shaped document in `doc jsonb`, plus *projected columns* copied out of the document for
 * everything that is filtered, sorted, joined or constrained in SQL (status, owner ids, dates,
 * unique keys, stock). Projected columns are written by the store on every save, never by hand.
 *
 * Adding a column: add it to `columns` and to `project`. The schema sync in db/schema.ts adds the
 * column and index on next start. Existing rows are back-filled by `pnpm --filter @fixit/api seed --reproject`.
 */
import type * as T from '@fixit/api-client';

export type ColType = 'text' | 'int' | 'bigint' | 'float' | 'bool' | 'timestamptz' | 'text[]';
export interface ColumnDef { type: ColType; unique?: boolean; index?: boolean }

export interface CollectionDef<D> {
  table: string;
  /** Projected columns (snake_case). */
  columns: Record<string, ColumnDef>;
  project: (doc: D) => Record<string, unknown>;
  /** When true, a lower-cased `search` column is maintained for `q` filtering. */
  searchable?: boolean;
  /** Id for documents that carry one; keyed collections pass the id to add(). */
  idOf?: (doc: D) => string | undefined;
}

const text = (o: Partial<ColumnDef> = {}): ColumnDef => ({ type: 'text', ...o });
const ts = (o: Partial<ColumnDef> = {}): ColumnDef => ({ type: 'timestamptz', ...o });
const int = (o: Partial<ColumnDef> = {}): ColumnDef => ({ type: 'int', ...o });
const big = (o: Partial<ColumnDef> = {}): ColumnDef => ({ type: 'bigint', ...o });
const bool = (o: Partial<ColumnDef> = {}): ColumnDef => ({ type: 'bool', ...o });
const arr = (o: Partial<ColumnDef> = {}): ColumnDef => ({ type: 'text[]', ...o });
const byId = <D extends { id: string }>(d: D) => d.id;

function def<D>(d: CollectionDef<D>): CollectionDef<D> { return d; }

/* ---------- Extra persisted shapes that are not part of the public contract ---------- */
export interface OtpRequestDoc { id: string; phone: string; audience: 'CUSTOMER' | 'TECHNICIAN'; codeHash: string; attempts: number; createdAt: string; expiresAt: string; verified: boolean }
export interface SessionDoc { id: string; principalType: 'admin' | 'customer' | 'technician'; principalId: string; tokenHash: string; createdAt: string; expiresAt: string; revokedAt?: string | null; userAgent?: string | null }
export interface AdminCredentialDoc { passwordHash: string; updatedAt: string; /** Hex TOTP secret; absent until MFA enrolment exists. */ mfaSecret?: string | null }
export interface PasswordResetDoc { id: string; adminId: string; tokenHash: string; expiresAt: string; usedAt?: string | null }
export interface DeviceDoc { userId: string; fcmToken: string; platform: 'ANDROID' | 'IOS' | 'WEB'; registeredAt: string }
export interface StockHistoryDoc { id: string; at: string; delta: number; reason: string; by: string; balance: number }
export interface TechnicianLocationDoc { lat: number; lng: number; updatedAt: string }
export interface DeletionRequestDoc { id: string; customerId: string; reason: string; at: string }
export interface IssueDoc { id: string; bookingId: string; technicianId: string; reason: string; description: string; at: string }
export interface CouponUsageDoc { count: number }
export interface ChecklistDoc { items: T.ChecklistItem[] }
export interface FileDoc { id: string; key: string; fileName: string; contentType: string; size: number; purpose: string; ownerId?: string | null; createdAt: string }
/** JobRequest as stored: the public shape plus who it was offered to. */
export type JobRequestDoc = T.JobRequest & { technicianId: string; status?: 'OPEN' | 'ACCEPTED' | 'DECLINED' | 'EXPIRED' };

export const collections = {
  adminUsers: def<T.AdminUser>({
    table: 'admin_users', idOf: byId, searchable: true,
    columns: { email: text({ unique: true }), role: text({ index: true }), status: text() },
    project: (d) => ({ email: d.email.toLowerCase(), role: d.role, status: d.status }),
  }),
  adminCredentials: def<AdminCredentialDoc>({ table: 'admin_credentials', columns: {}, project: () => ({}) }),
  passwordResets: def<PasswordResetDoc>({
    table: 'password_resets', idOf: byId,
    columns: { token_hash: text({ unique: true }), expires_at: ts() },
    project: (d) => ({ token_hash: d.tokenHash, expires_at: d.expiresAt }),
  }),
  roles: def<T.RoleDefinition>({ table: 'roles', idOf: (d) => d.role, columns: {}, project: () => ({}) }),
  sessions: def<SessionDoc>({
    table: 'sessions', idOf: byId,
    columns: { token_hash: text({ unique: true }), principal_id: text({ index: true }), expires_at: ts({ index: true }) },
    project: (d) => ({ token_hash: d.tokenHash, principal_id: d.principalId, expires_at: d.expiresAt }),
  }),
  otpRequests: def<OtpRequestDoc>({
    table: 'otp_requests', idOf: byId,
    columns: { phone: text({ index: true }), created_at: ts({ index: true }) },
    project: (d) => ({ phone: d.phone, created_at: d.createdAt }),
  }),
  devices: def<DeviceDoc>({ table: 'devices', idOf: (d) => d.fcmToken, columns: {}, project: () => ({}) }),

  customers: def<T.Customer>({
    table: 'customers', idOf: byId, searchable: true,
    columns: { phone: text({ unique: true }), status: text({ index: true }), name: text(), created_at: ts({ index: true }) },
    project: (d) => ({ phone: d.phone, status: d.status, name: d.name, created_at: d.createdAt }),
  }),
  /** owner = customerId */
  addresses: def<T.Address>({ table: 'addresses', idOf: byId, columns: { is_default: bool() }, project: (d) => ({ is_default: d.isDefault }) }),
  deletionRequests: def<DeletionRequestDoc>({ table: 'deletion_requests', idOf: byId, columns: {}, project: () => ({}) }),

  technicians: def<T.Technician>({
    table: 'technicians', idOf: byId, searchable: true,
    columns: { phone: text({ unique: true }), kyc_status: text({ index: true }), online: bool({ index: true }), active: bool(), name: text(), category_ids: arr(), area_ids: arr(), joined_at: ts(), rating: { type: 'float' } },
    project: (d) => ({ phone: d.phone, kyc_status: d.kycStatus, online: d.online, active: d.active, name: d.name, category_ids: d.categoryIds, area_ids: d.serviceAreaIds, joined_at: d.joinedAt, rating: d.rating }),
  }),
  /** id = technicianId */
  technicianLocations: def<TechnicianLocationDoc>({ table: 'technician_locations', columns: {}, project: () => ({}) }),
  issues: def<IssueDoc>({ table: 'issues', idOf: byId, columns: { booking_id: text({ index: true }) }, project: (d) => ({ booking_id: d.bookingId }) }),

  categories: def<T.ServiceCategory>({
    table: 'service_categories', idOf: byId, searchable: true,
    columns: { slug: text({ unique: true }), active: bool(), display_order: int() },
    project: (d) => ({ slug: d.slug, active: d.active, display_order: d.displayOrder }),
  }),
  services: def<T.Service>({
    table: 'services', idOf: byId, searchable: true,
    columns: { slug: text({ unique: true }), category_id: text({ index: true }), active: bool({ index: true }), area_ids: arr(), price: big(), name: text(), rating: { type: 'float' }, completed_count: int() },
    project: (d) => ({ slug: d.slug, category_id: d.categoryId, active: d.active, area_ids: d.serviceAreaIds, price: d.price, name: d.name, rating: d.rating, completed_count: d.completedCount }),
  }),
  areas: def<T.ServiceArea>({ table: 'service_areas', idOf: byId, searchable: true, columns: { active: bool(), pincodes: arr() }, project: (d) => ({ active: d.active, pincodes: d.pincodes }) }),
  banners: def<T.Banner>({ table: 'banners', idOf: byId, searchable: true, columns: { active: bool(), display_order: int() }, project: (d) => ({ active: d.active, display_order: d.displayOrder }) }),
  coupons: def<T.Coupon>({ table: 'coupons', idOf: byId, searchable: true, columns: { code: text({ unique: true }), active: bool() }, project: (d) => ({ code: d.code.toUpperCase(), active: d.active }) }),
  /** id = `${couponId}:${customerId}` */
  couponUsage: def<CouponUsageDoc>({ table: 'coupon_usage', columns: {}, project: () => ({}) }),
  commissionRules: def<T.CommissionRule>({
    table: 'commission_rules', idOf: byId,
    columns: { scope: text({ index: true }), scope_id: text(), active: bool() },
    project: (d) => ({ scope: d.scope, scope_id: d.scopeId ?? null, active: d.active }),
  }),

  bookings: def<T.Booking>({
    table: 'bookings', idOf: byId, searchable: true,
    columns: {
      reference: text({ unique: true }), customer_id: text({ index: true }), technician_id: text({ index: true }), status: text({ index: true }),
      payment_status: text({ index: true }), payment_method: text(), scheduled_start: ts({ index: true }), scheduled_end: ts(), total: big(),
      created_at: ts({ index: true }), updated_at: ts(), area: text(), pincode: text(), service_ids: arr(),
    },
    project: (d) => ({
      reference: d.reference, customer_id: d.customer.id, technician_id: d.technician?.id ?? null, status: d.status, payment_status: d.paymentStatus,
      payment_method: d.paymentMethod, scheduled_start: d.scheduledStart, scheduled_end: d.scheduledEnd, total: d.breakdown.total,
      created_at: d.createdAt, updated_at: d.updatedAt, area: d.address.area, pincode: d.address.pincode, service_ids: d.items.map((i) => i.serviceId),
    }),
  }),
  /** id = bookingId */
  checklists: def<ChecklistDoc>({ table: 'checklists', columns: {}, project: () => ({}) }),
  jobRequests: def<JobRequestDoc>({
    table: 'job_requests', idOf: byId,
    columns: { booking_id: text({ index: true }), technician_id: text({ index: true }), expires_at: ts({ index: true }), status: text() },
    project: (d) => ({ booking_id: d.booking.id, technician_id: d.technicianId, expires_at: d.expiresAt, status: d.status ?? 'OPEN' }),
  }),
  reviews: def<T.Review>({
    table: 'reviews', idOf: byId, searchable: true,
    columns: { booking_id: text({ unique: true }), rating: int({ index: true }), flagged: bool(), created_at: ts({ index: true }) },
    project: (d) => ({ booking_id: d.bookingId, rating: d.rating, flagged: !!d.flagged, created_at: d.createdAt }),
  }),

  transactions: def<T.Transaction>({
    table: 'transactions', idOf: byId, searchable: true,
    columns: { booking_id: text({ index: true }), order_id: text({ index: true }), customer_id: text({ index: true }), status: text({ index: true }), type: text(), method: text(), amount: big(), created_at: ts({ index: true }), gateway_ref: text({ index: true }), reference: text({ index: true }) },
    project: (d) => ({ booking_id: d.bookingId ?? null, order_id: d.orderId ?? null, customer_id: d.customer.id, status: d.status, type: d.type, method: d.method, amount: d.amount, created_at: d.createdAt, gateway_ref: d.gatewayRef ?? null, reference: d.reference }),
  }),
  /** owner = technicianId */
  ledger: def<T.LedgerEntry>({
    table: 'ledger_entries', idOf: byId,
    columns: { at: ts({ index: true }), type: text(), booking_id: text({ index: true }), amount: big() },
    project: (d) => ({ at: d.at, type: d.type, booking_id: d.bookingId ?? null, amount: d.amount }),
  }),
  payouts: def<T.Payout>({
    table: 'payouts', idOf: byId, searchable: true,
    columns: { technician_id: text({ index: true }), status: text({ index: true }), requested_at: ts({ index: true }), amount: big() },
    project: (d) => ({ technician_id: d.technician.id, status: d.status, requested_at: d.requestedAt, amount: d.amount }),
  }),

  productCategories: def<T.ProductCategory>({ table: 'product_categories', idOf: byId, searchable: true, columns: { slug: text({ unique: true }), active: bool() }, project: (d) => ({ slug: d.slug, active: d.active }) }),
  products: def<T.Product>({
    table: 'products', idOf: byId, searchable: true,
    columns: { slug: text({ unique: true }), category_id: text({ index: true }), active: bool({ index: true }), stock: int(), price: big(), name: text() },
    project: (d) => ({ slug: d.slug, category_id: d.categoryId, active: d.active, stock: d.stock, price: d.price, name: d.name }),
  }),
  /** owner = productId */
  stockHistory: def<StockHistoryDoc>({ table: 'stock_history', idOf: byId, columns: { at: ts() }, project: (d) => ({ at: d.at }) }),
  orders: def<T.Order>({
    table: 'orders', idOf: byId, searchable: true,
    columns: { reference: text({ unique: true }), customer_id: text({ index: true }), status: text({ index: true }), payment_status: text(), total: big(), created_at: ts({ index: true }) },
    project: (d) => ({ reference: d.reference, customer_id: d.customer.id, status: d.status, payment_status: d.paymentStatus, total: d.total, created_at: d.createdAt }),
  }),
  /** id = customerId */
  carts: def<T.Cart>({ table: 'carts', columns: {}, project: () => ({}) }),
  /** id = customerId */
  shopCarts: def<T.ProductCart>({ table: 'shop_carts', columns: {}, project: () => ({}) }),

  /** owner = user id (customer, technician or admin) */
  notifications: def<T.Notification>({
    table: 'notifications', idOf: byId,
    columns: { read: bool({ index: true }), created_at: ts({ index: true }), type: text() },
    project: (d) => ({ read: d.read, created_at: d.createdAt, type: d.type }),
  }),
  tickets: def<T.SupportTicket>({
    table: 'support_tickets', idOf: byId, searchable: true,
    columns: { customer_id: text({ index: true }), status: text({ index: true }), priority: text(), booking_id: text(), order_id: text(), created_at: ts(), updated_at: ts({ index: true }) },
    project: (d) => ({ customer_id: d.customer.id, status: d.status, priority: d.priority, booking_id: d.bookingId ?? null, order_id: d.orderId ?? null, created_at: d.createdAt, updated_at: d.updatedAt }),
  }),
  complaints: def<T.Complaint>({
    table: 'complaints', idOf: byId, searchable: true,
    columns: { booking_id: text({ index: true }), status: text({ index: true }), created_at: ts({ index: true }) },
    project: (d) => ({ booking_id: d.bookingId, status: d.status, created_at: d.createdAt }),
  }),
  auditLogs: def<T.AuditLog>({
    table: 'audit_logs', idOf: byId, searchable: true,
    columns: { at: ts({ index: true }), actor_id: text({ index: true }), entity_type: text({ index: true }), entity_id: text(), action: text() },
    project: (d) => ({ at: d.at, actor_id: d.actor.id, entity_type: d.entityType, entity_id: d.entityId, action: d.action }),
  }),
  files: def<FileDoc>({ table: 'files', idOf: byId, columns: { key: text({ unique: true }) }, project: (d) => ({ key: d.key }) }),
} as const;

export type Collections = typeof collections;
export type CollectionName = keyof Collections;
export type DocOf<K extends CollectionName> = Collections[K] extends CollectionDef<infer D> ? D : never;

/** Singleton documents stored in the `kv` table. */
export interface KvShape {
  settings: T.AppSettings;
  secrets: Record<string, { setAt: string; lastTestedAt?: string }>;
  faqs: { q: string; a: string }[];
}
