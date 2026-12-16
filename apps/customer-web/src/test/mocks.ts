import { vi } from 'vitest';
import type { Address, Booking, Cart, Customer, Service, Session, TimeSlot } from '@fixit/api-client';

/** Deep vi.fn() tree shaped like `api` from src/lib/api.ts. Tests set return values per case. */
function fnTree<T extends Record<string, readonly string[]>>(shape: T) {
  const out: Record<string, Record<string, ReturnType<typeof vi.fn>>> = {};
  for (const [ns, names] of Object.entries(shape)) { out[ns] = {}; for (const n of names) out[ns]![n] = vi.fn(); }
  return out;
}
export const apiMock = fnTree({
  auth: ['requestOtp', 'verifyOtp', 'refresh', 'logout', 'me'],
  catalogue: ['categories', 'category', 'services', 'service', 'featured', 'banners', 'areas', 'checkArea', 'slots', 'reviews', 'faqs'],
  customer: ['profile', 'updateProfile', 'requestDeletion', 'addresses', 'createAddress', 'updateAddress', 'deleteAddress', 'notifications', 'markNotificationsRead', 'coupons', 'transactions', 'tickets', 'createTicket', 'replyTicket'],
  cart: ['get', 'addItem', 'updateItem', 'removeItem', 'applyCoupon', 'removeCoupon', 'quote'],
  bookings: ['create', 'list', 'get', 'cancel', 'reschedule', 'review', 'approveExtraWork', 'invoice', 'technicianLocation'],
  payments: ['verify', 'retry'],
  shop: ['categories', 'products', 'product', 'cart', 'addToCart', 'updateCart', 'removeFromCart', 'checkout', 'orders', 'order', 'cancelOrder'],
});
/** Default: unresolved-safe empty responses so unrelated queries do not blow up. */
export function resetApiDefaults() {
  apiMock.catalogue!.areas!.mockResolvedValue([]);
  apiMock.catalogue!.categories!.mockResolvedValue([]);
  apiMock.customer!.notifications!.mockResolvedValue({ items: [], page: 1, pageSize: 50, total: 0 });
  apiMock.cart!.get!.mockResolvedValue(emptyCart);
  apiMock.shop!.cart!.mockResolvedValue({ items: [], subtotal: 0, delivery: 0, discount: 0, total: 0 });
}

export const session: Session = { accessToken: 'a', refreshToken: 'r', expiresAt: new Date(Date.now() + 3600e3).toISOString() };
export const customer: Customer = { id: 'c1', name: 'Priya Sharma', phone: '+919876543210', email: 'priya@example.com', status: 'ACTIVE', createdAt: '2025-01-01T00:00:00Z', bookingsCount: 3, ordersCount: 1, totalSpent: 450000, rating: 4.8 };
export const service: Service = { id: 's1', categoryId: 'cat1', categoryName: 'AC', name: 'AC deep clean', slug: 'ac-deep-clean', description: 'Full split AC service with foam jet wash.', images: [], price: 79900, visitFee: 9900, durationMinutes: 60, taxRatePercent: 18, warrantyDays: 30, additionalCharges: [], options: [], serviceAreaIds: ['a1'], active: true, rating: 4.7, ratingCount: 120, completedCount: 900, tags: ['popular'] };
export const emptyCart: Cart = { items: [], couponCode: null, breakdown: { subtotal: 0, additionalCharges: 0, visitFee: 0, tax: 0, discount: 0, total: 0 }, updatedAt: new Date().toISOString() };
export const cartWithItem: Cart = { items: [{ serviceId: 's1', serviceName: 'AC deep clean', optionIds: [], quantity: 1, unitPrice: 79900, durationMinutes: 60, imageUrl: null }], couponCode: null, breakdown: { subtotal: 79900, additionalCharges: 0, visitFee: 0, tax: 14382, discount: 0, total: 94282 }, updatedAt: new Date().toISOString() };
export const address: Address = { id: 'ad1', label: 'Home', contactName: 'Priya Sharma', contactPhone: '9876543210', line1: '12, 4th Cross', area: 'Sudhama Nagar', city: 'Bengaluru', state: 'Karnataka', pincode: '560027', isDefault: true };
export const slot: TimeSlot = { id: 'sl1', start: '2026-12-15T04:30:00Z', end: '2026-12-15T06:30:00Z', available: true, capacityLeft: 3 };
export const booking: Booking = {
  id: 'b1', reference: 'FX-2026-00042', customer: { id: 'c1', name: 'Priya Sharma', phone: '+919876543210' }, items: [{ serviceId: 's1', serviceName: 'AC deep clean', optionNames: [], quantity: 1, unitPrice: 79900, durationMinutes: 60 }],
  address, scheduledStart: '2026-12-15T04:30:00Z', scheduledEnd: '2026-12-15T06:30:00Z', status: 'CONFIRMED', paymentStatus: 'PAID', paymentMethod: 'UPI',
  breakdown: cartWithItem.breakdown, technician: null, createdAt: '2026-12-10T10:00:00Z', updatedAt: '2026-12-10T10:00:00Z', timeline: [{ id: 't1', status: 'CONFIRMED', title: 'Booking confirmed', at: '2026-12-10T10:00:00Z', actor: { type: 'SYSTEM', name: 'FixiT' } }],
  canCancelUntil: '2026-12-14T04:30:00Z', canRescheduleUntil: '2026-12-14T04:30:00Z',
};
