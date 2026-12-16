import type { Address, Booking, Cart, CartItem, Customer, PaymentMethod, SupportTicket } from '../../types';
import { db } from '../db';
import { notify, requireCustomer } from '../domain/auth';
import { ACTIVE_STATUSES, addReview, cancelBooking, confirmBooking, createBooking, findBooking, linesFrom, priceLines, recordPayment, rescheduleBooking, resolveSlot, SYSTEM_ACTOR } from '../domain/bookings';
import { serviceDuration, toCartItem } from '../domain/pricing';
import { cancelOrder, checkout, findOrder, findProduct, recordOrderPayment, setShopCartItem, shopCartOf, recalcShopCart } from '../domain/shop';
import { conflict, fail, notFound, paginate, route, uid, validation } from '../util';

/* ---------------- helpers ---------------- */
function addressesOf(c: Customer) { return (db.addresses[c.id] ??= []); }
function ownAddress(c: Customer, id: string | undefined): Address {
  const a = id ? addressesOf(c).find((x) => x.id === id) : undefined;
  if (!a) validation('Please choose a valid address', { addressId: ['Address not found'] });
  return a;
}
function ownBooking(c: Customer, id: string): Booking {
  const b = findBooking(id);
  if (b.customer.id !== c.id) notFound('Booking');
  return b;
}
function emptyCart(): Cart { return { items: [], couponCode: null, breakdown: { subtotal: 0, additionalCharges: 0, visitFee: 0, tax: 0, discount: 0, total: 0, couponCode: null, couponMessage: null }, updatedAt: new Date().toISOString() }; }
function cartOf(c: Customer): Cart { return (db.carts[c.id] ??= emptyCart()); }
function recalcCart(c: Customer, cart: Cart, strict = false): Cart {
  if (!cart.items.length) { cart.breakdown = emptyCart().breakdown; cart.breakdown.couponCode = cart.couponCode ?? null; cart.updatedAt = new Date().toISOString(); return cart; }
  const lines = linesFrom(cart.items);
  cart.items = lines.map(toCartItem);
  cart.breakdown = priceLines(lines, c, cart.couponCode, strict);
  cart.updatedAt = new Date().toISOString();
  return cart;
}
const PAYMENT_METHODS: PaymentMethod[] = ['UPI', 'CARD', 'NETBANKING', 'WALLET', 'PAY_AFTER_SERVICE'];
function validMethod(m: unknown): PaymentMethod {
  if (!PAYMENT_METHODS.includes(m as PaymentMethod)) validation('Choose a payment method', { paymentMethod: ['Invalid payment method'] });
  return m as PaymentMethod;
}
/** Simulates the gateway webhook: settles a pending online payment a few seconds after checkout if the client never calls verify. */
function settleLater(fn: () => void, ms = 6000) {
  const t = setTimeout(() => { try { fn(); } catch { /* already settled */ } }, ms);
  if (typeof t === 'object' && t && 'unref' in t) (t as { unref(): void }).unref();
}
const gatewayOrder = (amount: number) => ({ gatewayOrderId: `order_${uid('')}`, amount, key: 'rzp_test_mockfixit' });

export const customerHandlers = [
  /* ---------------- Profile ---------------- */
  route('get', '/me', (ctx) => requireCustomer(ctx)),
  route('patch', '/me', async (ctx) => {
    const c = requireCustomer(ctx);
    const data = await ctx.body<{ name?: string; email?: string | null }>();
    if (data.name !== undefined) { if (!data.name.trim() || data.name.trim().length < 2) validation('Name must be at least 2 characters', { name: ['Too short'] }); c.name = data.name.trim(); }
    if (data.email !== undefined) { if (data.email && !/^\S+@\S+\.\S+$/.test(data.email)) validation('Enter a valid email', { email: ['Invalid email'] }); c.email = data.email || null; }
    return c;
  }),
  route('post', '/me/deletion-request', async (ctx) => {
    const c = requireCustomer(ctx);
    const { reason } = await ctx.body<{ reason?: string }>();
    db.deletionRequests.push({ customerId: c.id, reason: reason ?? '', at: new Date().toISOString() });
    return undefined;
  }),

  /* ---------------- Addresses ---------------- */
  route('get', '/me/addresses', (ctx) => addressesOf(requireCustomer(ctx))),
  route('post', '/me/addresses', async (ctx) => {
    const c = requireCustomer(ctx);
    const data = await ctx.body<Omit<Address, 'id'>>();
    const errors: Record<string, string[]> = {};
    if (!data.line1?.trim()) errors.line1 = ['Address line is required'];
    if (!/^\d{6}$/.test(data.pincode ?? '')) errors.pincode = ['Enter a valid 6-digit pincode'];
    if (!data.contactName?.trim()) errors.contactName = ['Contact name is required'];
    if (!/^[6-9]\d{9}$/.test((data.contactPhone ?? '').replace(/\D/g, ''))) errors.contactPhone = ['Enter a valid mobile number'];
    if (Object.keys(errors).length) validation('Please fix the highlighted fields', errors);
    const list = addressesOf(c);
    const area = db.areas.find((a) => a.pincodes.includes(data.pincode));
    const addr: Address = { ...data, id: uid('addr'), label: data.label ?? 'Home', area: data.area || area?.name || '', city: data.city || 'Bengaluru', state: data.state || 'Karnataka', isDefault: data.isDefault || list.length === 0 };
    if (addr.isDefault) list.forEach((a) => { a.isDefault = false; });
    list.push(addr);
    ctx.status(201);
    return addr;
  }),
  route('patch', '/me/addresses/:id', async (ctx) => {
    const c = requireCustomer(ctx);
    const a = ownAddress(c, ctx.param('id'));
    const data = await ctx.body<Partial<Omit<Address, 'id'>>>();
    if (data.pincode !== undefined && !/^\d{6}$/.test(data.pincode)) validation('Enter a valid 6-digit pincode', { pincode: ['Invalid pincode'] });
    Object.assign(a, data, { id: a.id });
    if (data.isDefault) addressesOf(c).forEach((x) => { if (x.id !== a.id) x.isDefault = false; });
    return a;
  }),
  route('delete', '/me/addresses/:id', (ctx) => {
    const c = requireCustomer(ctx);
    const list = addressesOf(c);
    const idx = list.findIndex((x) => x.id === ctx.param('id'));
    if (idx < 0) notFound('Address');
    const [removed] = list.splice(idx, 1);
    if (removed?.isDefault && list[0]) list[0].isDefault = true;
    return undefined;
  }),

  /* ---------------- Notifications, coupons, transactions ---------------- */
  route('get', '/me/notifications', (ctx) => { const c = requireCustomer(ctx); return paginate(db.notifications[c.id] ?? [], ctx.url); }),
  route('post', '/me/notifications/read', async (ctx) => {
    const c = requireCustomer(ctx);
    const { ids } = await ctx.body<{ ids?: string[] }>();
    for (const n of db.notifications[c.id] ?? []) if (!ids || ids.includes(n.id)) n.read = true;
    return undefined;
  }),
  route('get', '/me/coupons', (ctx) => {
    const c = requireCustomer(ctx);
    const now = Date.now();
    const hasBooked = db.bookings.some((b) => b.customer.id === c.id && !['CANCELLED', 'REFUNDED'].includes(b.status));
    return db.coupons.filter((x) => x.active && new Date(x.validFrom).getTime() <= now && new Date(x.validTo).getTime() >= now
      && (x.usageLimit == null || x.usedCount < x.usageLimit) && (x.perUserLimit == null || (db.couponUsage[`${x.id}:${c.id}`] ?? 0) < x.perUserLimit) && (!x.firstBookingOnly || !hasBooked));
  }),
  route('get', '/me/transactions', (ctx) => { const c = requireCustomer(ctx); return paginate(db.transactions.filter((t) => t.customer.id === c.id), ctx.url); }),

  /* ---------------- Support tickets ---------------- */
  route('get', '/me/support/tickets', (ctx) => { const c = requireCustomer(ctx); return db.tickets.filter((t) => t.customer.id === c.id); }),
  route('post', '/me/support/tickets', async (ctx) => {
    const c = requireCustomer(ctx);
    const data = await ctx.body<{ subject?: string; message?: string; bookingId?: string; orderId?: string }>();
    if (!data.subject?.trim()) validation('Subject is required', { subject: ['Required'] });
    if (!data.message?.trim()) validation('Message is required', { message: ['Required'] });
    const now = new Date().toISOString();
    const t: SupportTicket = { id: uid('tkt'), subject: data.subject.trim(), bookingId: data.bookingId, orderId: data.orderId, status: 'OPEN', priority: /refund|not arrive|cash|damage/i.test(data.subject) ? 'HIGH' : 'MEDIUM', customer: { id: c.id, name: c.name }, createdAt: now, updatedAt: now, messages: [{ id: uid('tm'), from: 'CUSTOMER', body: data.message.trim(), at: now }] };
    db.tickets.unshift(t);
    ctx.status(201);
    return t;
  }),
  route('post', '/me/support/tickets/:id/messages', async (ctx) => {
    const c = requireCustomer(ctx);
    const t = db.tickets.find((x) => x.id === ctx.param('id') && x.customer.id === c.id);
    if (!t) notFound('Ticket');
    const { message } = await ctx.body<{ message?: string }>();
    if (!message?.trim()) validation('Message is required', { message: ['Required'] });
    const now = new Date().toISOString();
    t.messages.push({ id: uid('tm'), from: 'CUSTOMER', body: message.trim(), at: now });
    t.updatedAt = now;
    if (t.status === 'RESOLVED' || t.status === 'CLOSED') t.status = 'OPEN';
    return t;
  }),

  /* ---------------- Service cart ---------------- */
  route('get', '/me/cart', (ctx) => { const c = requireCustomer(ctx); return recalcCart(c, cartOf(c)); }),
  route('post', '/me/cart/items', async (ctx) => {
    const c = requireCustomer(ctx);
    const { serviceId, optionIds = [], quantity = 1 } = await ctx.body<{ serviceId?: string; optionIds?: string[]; quantity?: number }>();
    if (!serviceId) validation('serviceId is required', { serviceId: ['Required'] });
    const [line] = linesFrom([{ serviceId, optionIds, quantity }]);
    const cart = cartOf(c);
    const existing = cart.items.find((i) => i.serviceId === line?.service.id);
    if (existing && line) { existing.quantity = Math.min(10, existing.quantity + line.quantity); existing.optionIds = line.optionIds; }
    else if (line) cart.items.push(toCartItem(line));
    return recalcCart(c, cart);
  }),
  route('patch', '/me/cart/items/:serviceId', async (ctx) => {
    const c = requireCustomer(ctx);
    const cart = cartOf(c);
    const item = cart.items.find((i) => i.serviceId === ctx.param('serviceId'));
    if (!item) notFound('Cart item');
    const { quantity, optionIds } = await ctx.body<{ quantity?: number; optionIds?: string[] }>();
    if (quantity !== undefined && quantity <= 0) cart.items = cart.items.filter((i) => i !== item);
    else { if (quantity !== undefined) item.quantity = Math.min(10, Math.floor(quantity)); if (optionIds) item.optionIds = optionIds; }
    return recalcCart(c, cart);
  }),
  route('delete', '/me/cart/items/:serviceId', (ctx) => {
    const c = requireCustomer(ctx);
    const cart = cartOf(c);
    cart.items = cart.items.filter((i) => i.serviceId !== ctx.param('serviceId'));
    return recalcCart(c, cart);
  }),
  route('post', '/me/cart/coupon', async (ctx) => {
    const c = requireCustomer(ctx);
    const { code } = await ctx.body<{ code?: string }>();
    if (!code?.trim()) validation('Enter a coupon code', { code: ['Required'] });
    const cart = cartOf(c);
    if (!cart.items.length) validation('Add a service before applying a coupon', { code: ['Cart is empty'] });
    cart.couponCode = code.trim().toUpperCase();
    try { return recalcCart(c, cart, true); }
    catch (e) { cart.couponCode = null; recalcCart(c, cart); throw e; }
  }),
  route('delete', '/me/cart/coupon', (ctx) => { const c = requireCustomer(ctx); const cart = cartOf(c); cart.couponCode = null; return recalcCart(c, cart); }),
  route('post', '/me/cart/quote', async (ctx) => {
    const c = requireCustomer(ctx);
    const data = await ctx.body<{ addressId?: string; slotId?: string; couponCode?: string | null; paymentMethod?: PaymentMethod }>();
    const cart = cartOf(c);
    if (!cart.items.length) validation('Your cart is empty', { items: ['Add at least one service'] });
    ownAddress(c, data.addressId);
    validMethod(data.paymentMethod);
    const lines = linesFrom(cart.items);
    resolveSlot(data.slotId, serviceDuration(lines));
    return priceLines(lines, c, data.couponCode === undefined ? cart.couponCode : data.couponCode, true);
  }),

  /* ---------------- Bookings ---------------- */
  route('post', '/me/bookings', async (ctx) => {
    const c = requireCustomer(ctx);
    const data = await ctx.body<{ addressId?: string; slotId?: string; couponCode?: string | null; paymentMethod?: PaymentMethod; instructions?: string }>();
    const cart = cartOf(c);
    if (!cart.items.length) validation('Your cart is empty', { items: ['Add at least one service'] });
    const address = ownAddress(c, data.addressId);
    const paymentMethod = validMethod(data.paymentMethod);
    const lines = linesFrom(cart.items);
    const booking = createBooking({ customer: c, lines, address, slotId: data.slotId ?? '', paymentMethod, couponCode: data.couponCode === undefined ? cart.couponCode : data.couponCode, instructions: data.instructions, actor: { type: 'CUSTOMER', name: c.name } });
    db.carts[c.id] = emptyCart();
    ctx.status(201);
    if (paymentMethod === 'PAY_AFTER_SERVICE') return { booking };
    settleLater(() => { if (booking.paymentStatus === 'PENDING') { recordPayment(booking, paymentMethod, `pay_${uid('')}`, SYSTEM_ACTOR); confirmBooking(booking, SYSTEM_ACTOR); } });
    return { booking, payment: gatewayOrder(booking.breakdown.total) };
  }),
  route('get', '/me/bookings', (ctx) => {
    const c = requireCustomer(ctx);
    const status = ctx.query('status');
    const now = Date.now();
    let list = db.bookings.filter((b) => b.customer.id === c.id);
    if (status === 'upcoming') list = list.filter((b) => ACTIVE_STATUSES.includes(b.status)).sort((a, b) => a.scheduledStart.localeCompare(b.scheduledStart));
    else if (status === 'past') list = list.filter((b) => !ACTIVE_STATUSES.includes(b.status) || new Date(b.scheduledEnd).getTime() < now - 86_400_000).sort((a, b) => b.scheduledStart.localeCompare(a.scheduledStart));
    else if (status) list = list.filter((b) => b.status === status);
    return paginate(list, ctx.url);
  }),
  route('get', '/me/bookings/:id', (ctx) => ownBooking(requireCustomer(ctx), ctx.param('id'))),
  route('post', '/me/bookings/:id/cancel', async (ctx) => {
    const c = requireCustomer(ctx);
    const b = ownBooking(c, ctx.param('id'));
    const { reason } = await ctx.body<{ reason?: string }>();
    if (!reason?.trim()) validation('Please tell us why you are cancelling', { reason: ['Required'] });
    return cancelBooking(b, { type: 'CUSTOMER', name: c.name }, reason.trim(), { refund: true, byCustomer: true });
  }),
  route('post', '/me/bookings/:id/reschedule', async (ctx) => {
    const c = requireCustomer(ctx);
    const b = ownBooking(c, ctx.param('id'));
    const { slotId } = await ctx.body<{ slotId?: string }>();
    return rescheduleBooking(b, slotId ?? '', { type: 'CUSTOMER', name: c.name }, undefined, { byCustomer: true });
  }),
  route('post', '/me/bookings/:id/review', async (ctx) => {
    const c = requireCustomer(ctx);
    const b = ownBooking(c, ctx.param('id'));
    const { rating, comment } = await ctx.body<{ rating?: number; comment?: string }>();
    ctx.status(201);
    return addReview(b, Number(rating), comment);
  }),
  route('post', '/me/bookings/:id/extra-work', async (ctx) => {
    const c = requireCustomer(ctx);
    const b = ownBooking(c, ctx.param('id'));
    const { approve } = await ctx.body<{ approve?: boolean }>();
    const pending = (b.extraWork ?? []).filter((e) => !e.approvedByCustomer);
    if (!pending.length) conflict('NOTHING_TO_APPROVE', 'There is no extra work awaiting your approval');
    if (approve) {
      for (const e of pending) e.approvedByCustomer = true;
      const extra = pending.reduce((s, e) => s + e.amount, 0);
      const tax = Math.round(extra * db.settings.taxes.defaultRatePercent / 100);
      b.breakdown = { ...b.breakdown, additionalCharges: b.breakdown.additionalCharges + extra, tax: b.breakdown.tax + tax, total: b.breakdown.total + extra + tax };
      b.timeline.push({ id: uid('ev'), status: 'NOTE', title: 'Extra work approved', note: pending.map((e) => e.label).join(', '), at: new Date().toISOString(), actor: { type: 'CUSTOMER', name: c.name } });
    } else {
      b.extraWork = (b.extraWork ?? []).filter((e) => e.approvedByCustomer);
      b.timeline.push({ id: uid('ev'), status: 'NOTE', title: 'Extra work declined', note: pending.map((e) => e.label).join(', '), at: new Date().toISOString(), actor: { type: 'CUSTOMER', name: c.name } });
    }
    b.updatedAt = new Date().toISOString();
    if (b.technician) notify(b.technician.id, { title: approve ? 'Extra work approved' : 'Extra work declined', body: `${b.reference}: ${pending.map((e) => e.label).join(', ')}`, type: 'BOOKING', link: `/jobs/${b.id}` });
    return b;
  }),
  route('get', '/me/bookings/:id/invoice', (ctx) => {
    const b = ownBooking(requireCustomer(ctx), ctx.param('id'));
    if (!b.invoiceUrl) conflict('INVOICE_NOT_READY', 'The invoice is generated once the service is completed');
    return { url: b.invoiceUrl };
  }),
  route('get', '/me/bookings/:id/technician-location', (ctx) => {
    const b = ownBooking(requireCustomer(ctx), ctx.param('id'));
    if (!b.technician || !['TECHNICIAN_ACCEPTED', 'ON_THE_WAY', 'ARRIVED', 'IN_PROGRESS'].includes(b.status)) conflict('LOCATION_UNAVAILABLE', 'Live location is shared once the technician is on the way');
    const loc = db.technicianLocations[b.technician.id] ?? { lat: (b.address.lat ?? 12.95) + 0.012, lng: (b.address.lng ?? 77.6) - 0.009, updatedAt: new Date().toISOString() };
    return { ...loc, etaMinutes: b.status === 'ON_THE_WAY' ? 8 + (Date.now() % 7) : 0 };
  }),

  /* ---------------- Payments ---------------- */
  route('post', '/me/payments/verify', async (ctx) => {
    const c = requireCustomer(ctx);
    const data = await ctx.body<{ bookingId?: string; orderId?: string; gatewayPaymentId?: string; gatewayOrderId?: string; signature?: string }>();
    if (!data.gatewayPaymentId) fail(422, 'PAYMENT_VERIFICATION_FAILED', 'Payment could not be verified', { gatewayPaymentId: ['Required'] });
    if (data.bookingId) {
      const b = ownBooking(c, data.bookingId);
      if (b.paymentStatus === 'PENDING' || b.paymentStatus === 'FAILED') { recordPayment(b, b.paymentMethod, data.gatewayPaymentId, SYSTEM_ACTOR); confirmBooking(b, SYSTEM_ACTOR); }
      return { status: b.paymentStatus };
    }
    if (data.orderId) {
      const o = findOrder(data.orderId);
      if (o.customer.id !== c.id) notFound('Order');
      if (o.paymentStatus === 'PENDING' || o.paymentStatus === 'FAILED') recordOrderPayment(o, data.gatewayPaymentId);
      return { status: o.paymentStatus };
    }
    validation('bookingId or orderId is required');
  }),
  route('post', '/me/bookings/:id/payment/retry', (ctx) => {
    const b = ownBooking(requireCustomer(ctx), ctx.param('id'));
    if (b.paymentStatus === 'PAID') conflict('ALREADY_PAID', 'This booking is already paid');
    if (!ACTIVE_STATUSES.includes(b.status)) conflict('INVALID_TRANSITION', 'This booking can no longer be paid');
    b.paymentStatus = 'PENDING';
    return gatewayOrder(b.breakdown.total);
  }),

  /* ---------------- Shop cart & orders ---------------- */
  route('get', '/me/shop/cart', (ctx) => recalcShopCart(shopCartOf(requireCustomer(ctx)))),
  route('post', '/me/shop/cart/items', async (ctx) => {
    const c = requireCustomer(ctx);
    const { productId, quantity = 1 } = await ctx.body<{ productId?: string; quantity?: number }>();
    if (!productId) validation('productId is required', { productId: ['Required'] });
    const cart = shopCartOf(c);
    const existing = cart.items.find((i) => i.productId === productId);
    return setShopCartItem(cart, findProduct(productId), (existing?.quantity ?? 0) + quantity);
  }),
  route('patch', '/me/shop/cart/items/:productId', async (ctx) => {
    const c = requireCustomer(ctx);
    const { quantity } = await ctx.body<{ quantity?: number }>();
    return setShopCartItem(shopCartOf(c), findProduct(ctx.param('productId')), quantity ?? 1);
  }),
  route('delete', '/me/shop/cart/items/:productId', (ctx) => {
    const c = requireCustomer(ctx);
    const cart = shopCartOf(c);
    cart.items = cart.items.filter((i) => i.productId !== ctx.param('productId'));
    return recalcShopCart(cart);
  }),
  route('post', '/me/shop/orders', async (ctx) => {
    const c = requireCustomer(ctx);
    const data = await ctx.body<{ addressId?: string; paymentMethod?: PaymentMethod; couponCode?: string | null }>();
    const address = ownAddress(c, data.addressId);
    const paymentMethod = validMethod(data.paymentMethod);
    const result = checkout({ customer: c, cart: shopCartOf(c), address, paymentMethod, couponCode: data.couponCode });
    ctx.status(201);
    if (result.payment) settleLater(() => { if (result.order.paymentStatus === 'PENDING') recordOrderPayment(result.order, `pay_${uid('')}`); });
    return result;
  }),
  route('get', '/me/shop/orders', (ctx) => { const c = requireCustomer(ctx); return paginate(db.orders.filter((o) => o.customer.id === c.id), ctx.url); }),
  route('get', '/me/shop/orders/:id', (ctx) => { const c = requireCustomer(ctx); const o = findOrder(ctx.param('id')); if (o.customer.id !== c.id) notFound('Order'); return o; }),
  route('post', '/me/shop/orders/:id/cancel', async (ctx) => {
    const c = requireCustomer(ctx);
    const o = findOrder(ctx.param('id'));
    if (o.customer.id !== c.id) notFound('Order');
    const { reason } = await ctx.body<{ reason?: string }>();
    if (!reason?.trim()) validation('Please tell us why you are cancelling', { reason: ['Required'] });
    return cancelOrder(o, reason.trim(), true, c.name);
  }),
];

export type { CartItem };
