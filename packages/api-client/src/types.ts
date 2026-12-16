/**
 * FixiT domain models shared by every frontend.
 * STATUS: PROPOSED CONTRACT. No backend exists yet; these shapes are the frontend's
 * request to the backend team and must be confirmed before integration (see docs/05-api-contract).
 * Conventions: ids are opaque strings, money is integer paise, timestamps are ISO-8601 UTC.
 */

export type Id = string;
export type Paise = number;
export type ISODate = string;

export type BookingStatus =
  | 'PENDING' | 'CONFIRMED' | 'TECHNICIAN_ASSIGNED' | 'TECHNICIAN_ACCEPTED' | 'ON_THE_WAY' | 'ARRIVED'
  | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED' | 'REFUND_PENDING' | 'REFUNDED';
export type PaymentStatus = 'PENDING' | 'PAID' | 'FAILED' | 'REFUND_PENDING' | 'REFUNDED' | 'PAY_AFTER_SERVICE';
export type PaymentMethod = 'UPI' | 'CARD' | 'NETBANKING' | 'WALLET' | 'PAY_AFTER_SERVICE';
export type KycStatus = 'SUBMITTED' | 'UNDER_REVIEW' | 'APPROVED' | 'REJECTED' | 'SUSPENDED';
export type PayoutStatus = 'PENDING' | 'PROCESSING' | 'APPROVED' | 'PAID' | 'REJECTED';
export type OrderStatus = 'PLACED' | 'CONFIRMED' | 'PACKED' | 'SHIPPED' | 'OUT_FOR_DELIVERY' | 'DELIVERED' | 'CANCELLED' | 'RETURNED' | 'REFUNDED';
export type AdminRole = 'SUPER_ADMIN' | 'ADMIN' | 'OPERATIONS_MANAGER' | 'BOOKING_MANAGER' | 'TECHNICIAN_MANAGER' | 'FINANCE_MANAGER' | 'CUSTOMER_SUPPORT';

export type PermissionModule = 'dashboard' | 'bookings' | 'customers' | 'technicians' | 'services' | 'pricing' | 'coupons' | 'banners' | 'payments' | 'payouts' | 'products' | 'orders' | 'reviews' | 'reports' | 'roles' | 'settings';
export type PermissionAction = 'view' | 'create' | 'edit' | 'delete' | 'approve' | 'export';
export type Permission = `${PermissionModule}:${PermissionAction}`;

export interface Paginated<T> { items: T[]; page: number; pageSize: number; total: number }
export interface ApiError { code: string; message: string; details?: Record<string, string[]> }

/* ---------- Identity ---------- */
export interface Customer {
  id: Id; name: string; phone: string; email?: string | null; avatarUrl?: string | null;
  status: 'ACTIVE' | 'INACTIVE'; createdAt: ISODate; bookingsCount: number; ordersCount: number; totalSpent: Paise; rating?: number | null;
}
export interface AdminUser { id: Id; name: string; email: string; role: AdminRole; permissions: Permission[]; avatarUrl?: string | null; lastLoginAt?: ISODate | null; status: 'ACTIVE' | 'INACTIVE'; mfaEnabled: boolean }
export interface Session { accessToken: string; refreshToken: string; expiresAt: ISODate }

/* ---------- Catalogue ---------- */
/** One step of a category's "how it works" explanation. */
export interface CategoryStep { title: string; body: string }
export interface ServiceCategory {
  id: Id; name: string; slug: string; iconKey: string; imageUrl?: string | null; description?: string; displayOrder: number; active: boolean; servicesCount: number;
  /** Category-page content, all optional: the server fills sensible defaults when they are missing (see `withCategoryContent`). */
  highlights?: string[];
  process?: CategoryStep[];
  faqs?: { q: string; a: string }[];
  warrantyNote?: string | null;
}
/** GET /catalogue/categories/:idOrSlug: a category page in one call. */
export interface CategoryDetail { category: ServiceCategory; services: Service[]; rating: number; ratingCount: number; completedCount: number; related: ServiceCategory[] }
/** A category rail on the home page. */
export interface FeaturedCategory { category: ServiceCategory; rating: number; minPrice: Paise; maxPrice: Paise }
export interface ServiceOption { id: Id; name: string; price: Paise; description?: string }
export interface Service {
  id: Id; categoryId: Id; categoryName: string; name: string; slug: string; description: string; images: string[];
  price: Paise; visitFee: Paise; durationMinutes: number; taxRatePercent: number; warrantyDays?: number | null;
  additionalCharges: { label: string; amount: Paise; optional: boolean }[]; options: ServiceOption[];
  serviceAreaIds: Id[]; active: boolean; rating: number; ratingCount: number; completedCount: number; tags: string[];
}
export interface ServiceArea { id: Id; name: string; city: string; pincodes: string[]; active: boolean }

/* ---------- Addresses & slots ---------- */
export interface Address {
  id: Id; label: 'Home' | 'Work' | 'Other'; contactName: string; contactPhone: string; line1: string; line2?: string; area: string;
  city: string; state: string; pincode: string; instructions?: string; lat?: number | null; lng?: number | null; isDefault: boolean;
}
export interface TimeSlot { id: Id; start: ISODate; end: ISODate; available: boolean; capacityLeft?: number }

/* ---------- Cart & pricing ---------- */
export interface CartItem { serviceId: Id; serviceName: string; optionIds: Id[]; quantity: number; unitPrice: Paise; durationMinutes: number; imageUrl?: string | null }
export interface PriceBreakdown { subtotal: Paise; additionalCharges: Paise; visitFee: Paise; tax: Paise; discount: Paise; total: Paise; couponCode?: string | null; couponMessage?: string | null }
export interface Cart { items: CartItem[]; couponCode?: string | null; breakdown: PriceBreakdown; updatedAt: ISODate }

/* ---------- Technicians ---------- */
export interface Technician {
  id: Id; name: string; phone: string; email?: string | null; avatarUrl?: string | null; kycStatus: KycStatus; online: boolean; active: boolean;
  skills: string[]; categoryIds: Id[]; serviceAreaIds: Id[]; rating: number; ratingCount: number; jobsCompleted: number; jobsThisMonth: number;
  experienceYears: number; joinedAt: ISODate; lastActiveAt?: ISODate | null; currentLoad: number;
  bank?: { accountHolder: string; accountNumberMasked: string; ifsc: string; verified: boolean } | null;
  kycDocuments: KycDocument[]; rejectionReason?: string | null;
}
export interface KycDocument { id: Id; type: 'AADHAAR' | 'PAN' | 'DRIVING_LICENCE' | 'ADDRESS_PROOF' | 'CERTIFICATE' | 'PHOTO'; fileName: string; uploadedAt: ISODate; status: 'PENDING' | 'VERIFIED' | 'REJECTED'; note?: string }
export interface TechnicianSuggestion { technician: Technician; distanceKm?: number | null; score: number; reasons: string[]; conflicts: string[] }

/* ---------- Bookings ---------- */
export interface BookingItem { serviceId: Id; serviceName: string; optionNames: string[]; quantity: number; unitPrice: Paise; durationMinutes: number }
export interface BookingTimelineEvent { id: Id; status: BookingStatus | 'NOTE' | 'PAYMENT' | 'REASSIGNED'; title: string; note?: string; at: ISODate; actor: { type: 'CUSTOMER' | 'TECHNICIAN' | 'ADMIN' | 'SYSTEM'; name: string } }
export interface Booking {
  id: Id; reference: string; customer: Pick<Customer, 'id' | 'name' | 'phone' | 'avatarUrl'>; items: BookingItem[];
  address: Address; scheduledStart: ISODate; scheduledEnd: ISODate; status: BookingStatus; paymentStatus: PaymentStatus; paymentMethod: PaymentMethod;
  breakdown: PriceBreakdown; technician?: Pick<Technician, 'id' | 'name' | 'phone' | 'avatarUrl' | 'rating'> | null; instructions?: string;
  startOtp?: string | null; createdAt: ISODate; updatedAt: ISODate; timeline: BookingTimelineEvent[]; cancellationReason?: string | null;
  review?: Review | null; commission?: { platform: Paise; technician: Paise; ratePercent: number } | null;
  extraWork?: { label: string; amount: Paise; approvedByCustomer: boolean }[]; photos?: { before: string[]; after: string[] };
  invoiceUrl?: string | null; canCancelUntil?: ISODate | null; canRescheduleUntil?: ISODate | null;
}
export interface Review { id: Id; bookingId: Id; rating: number; comment?: string; createdAt: ISODate; customerName: string; technicianName?: string; serviceName?: string; flagged?: boolean; reply?: string | null }

/* ---------- Money ---------- */
export interface Transaction { id: Id; bookingId?: Id; orderId?: Id; reference: string; customer: Pick<Customer, 'id' | 'name'>; amount: Paise; method: PaymentMethod; status: 'SUCCESS' | 'FAILED' | 'PENDING' | 'REFUNDED'; gatewayRef?: string | null; createdAt: ISODate; type: 'PAYMENT' | 'REFUND' }
export interface EarningsSummary { today: Paise; week: Paise; month: Paise; pending: Paise; available: Paise; commissionDeducted: Paise; incentives: Paise; jobsCompleted: number }
export interface LedgerEntry { id: Id; at: ISODate; type: 'CREDIT' | 'COMMISSION' | 'ADJUSTMENT' | 'PAYOUT' | 'INCENTIVE'; description: string; amount: Paise; bookingId?: Id; balanceAfter: Paise }
export interface Payout { id: Id; technician: Pick<Technician, 'id' | 'name' | 'phone' | 'avatarUrl'>; amount: Paise; status: PayoutStatus; requestedAt: ISODate; processedAt?: ISODate | null; reference?: string | null; reason?: string | null; bankMasked: string }
export interface CommissionRule { id: Id; scope: 'GLOBAL' | 'CATEGORY' | 'SERVICE'; scopeId?: Id | null; scopeName: string; ratePercent: number; minPlatformFee: Paise; effectiveFrom: ISODate; active: boolean }

/* ---------- Marketing ---------- */
export interface Coupon { id: Id; code: string; type: 'PERCENT' | 'FLAT'; value: number; maxDiscount?: Paise | null; minAmount: Paise; validFrom: ISODate; validTo: ISODate; usageLimit?: number | null; perUserLimit?: number | null; usedCount: number; eligibleServiceIds: Id[]; firstBookingOnly: boolean; active: boolean; description?: string }
export interface Banner { id: Id; title: string; description?: string; imageUrl: string; actionType: 'SERVICE' | 'CATEGORY' | 'URL' | 'COUPON' | 'NONE'; actionValue?: string; startsAt: ISODate; endsAt: ISODate; active: boolean; displayOrder: number }

/* ---------- Shop ---------- */
export interface ProductCategory { id: Id; name: string; slug: string; active: boolean; productsCount: number }
export interface Product { id: Id; categoryId: Id; categoryName: string; name: string; slug: string; description: string; images: string[]; price: Paise; mrp?: Paise | null; stock: number; lowStockThreshold: number; active: boolean; rating: number; ratingCount: number; unit?: string }
export interface ProductCartItem { productId: Id; name: string; imageUrl?: string | null; unitPrice: Paise; quantity: number; stock: number }
export interface ProductCart { items: ProductCartItem[]; subtotal: Paise; delivery: Paise; discount: Paise; total: Paise; couponCode?: string | null }
export interface Order { id: Id; reference: string; customer: Pick<Customer, 'id' | 'name' | 'phone'>; items: ProductCartItem[]; address: Address; status: OrderStatus; paymentStatus: PaymentStatus; paymentMethod: PaymentMethod; subtotal: Paise; delivery: Paise; discount: Paise; total: Paise; createdAt: ISODate; timeline: { status: OrderStatus; at: ISODate; note?: string }[]; invoiceUrl?: string | null; trackingRef?: string | null }

/* ---------- Support & notifications ---------- */
export interface Notification { id: Id; title: string; body: string; type: 'BOOKING' | 'PAYMENT' | 'ORDER' | 'PROMO' | 'SYSTEM'; read: boolean; createdAt: ISODate; link?: string }
export interface SupportTicket { id: Id; subject: string; bookingId?: Id; orderId?: Id; status: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED'; priority: 'LOW' | 'MEDIUM' | 'HIGH'; customer: Pick<Customer, 'id' | 'name'>; createdAt: ISODate; updatedAt: ISODate; messages: { id: Id; from: 'CUSTOMER' | 'AGENT'; body: string; at: ISODate }[] }
export interface Complaint { id: Id; bookingId: Id; customer: Pick<Customer, 'id' | 'name'>; technician?: Pick<Technician, 'id' | 'name'> | null; reason: string; description: string; status: 'OPEN' | 'INVESTIGATING' | 'RESOLVED' | 'DISMISSED'; createdAt: ISODate; resolution?: string | null }

/* ---------- Admin analytics ---------- */
export interface DashboardMetrics {
  customers: number; technicians: number; activeTechnicians: number; onlineTechnicians: number; pendingApprovals: number;
  bookingsTotal: number; bookingsToday: number; bookingsTodayDelta: number; unassignedBookings: number; pendingBookings: number; completedBookings: number; cancelledBookings: number;
  revenueToday: Paise; revenueMonth: Paise; commissionToday: Paise; commissionMonth: Paise; technicianEarningsMonth: Paise; pendingPayouts: Paise; pendingPayoutCount: number;
  products: number; lowStockProducts: number; productSalesToday: Paise; ordersToday: number;
}
export interface SeriesPoint { date: ISODate; value: number; secondary?: number }
export interface CategoryPerformance { categoryId: Id; name: string; bookings: number; revenue: Paise; completionRate: number }
export interface TechnicianPerformance { technicianId: Id; name: string; jobs: number; rating: number; earnings: Paise; cancellations: number; onTimeRate: number }
export interface AuditLog { id: Id; at: ISODate; actor: { id: Id; name: string; role: AdminRole }; action: string; entityType: string; entityId: Id; summary: string; ip?: string }

/* ---------- Settings ---------- */
export interface AppSettings {
  business: { name: string; supportEmail: string; supportPhone: string; address: string; gstin?: string; currency: 'INR'; timezone: string };
  booking: { slotDurationMinutes: number; operatingHours: { start: string; end: string }; maxDaysAhead: number; freeCancellationHours: number; cancellationFeePercent: number; rescheduleLimit: number; technicianResponseSeconds: number; autoAssign: boolean; payAfterServiceEnabled: boolean };
  taxes: { defaultRatePercent: number; inclusive: boolean };
  commission: { defaultRatePercent: number; payoutMode: 'MANUAL' | 'AUTO'; minPayout: Paise; payoutDay: string };
  integrations: { paymentGateway: 'RAZORPAY' | 'PAYU' | 'STRIPE'; smsProvider: string; mapsEnabled: boolean; pushEnabled: boolean };
  notificationTemplates: { key: string; label: string; channels: ('PUSH' | 'SMS' | 'EMAIL')[]; enabled: boolean }[];
  legal: { termsUrl: string; privacyUrl: string; refundPolicy: string };
}
export interface RoleDefinition { role: AdminRole; label: string; description: string; permissions: Permission[]; usersCount: number; system: boolean }

/* ---------- Technician-app views ---------- */
export interface JobRequest { id: Id; booking: Booking; expiresAt: ISODate; expectedEarnings: Paise; distanceKm?: number | null }
export interface ChecklistItem { id: Id; label: string; required: boolean; done: boolean }
