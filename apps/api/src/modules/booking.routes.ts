/**
 * Customer service cart, bookings and online payments (the `cart`, `bookings` and `payments` groups of endpoints.ts).
 * Every route needs a customer session and only touches that customer's cart and bookings; another customer's
 * booking id answers 404.
 *
 * Prices are always computed here from the catalogue (domain/pricing.ts); nothing a client sends is used as an amount.
 * Online payments are accepted only after the gateway signature is verified (domain/payments.ts): there is no
 * "settle later" timer and no payment id is trusted on its own.
 */
import type { Address, Booking, Cart, Customer, Paginated, PaymentMethod, PriceBreakdown } from '@fixit/api-client';
import { requireCustomer, notify } from '../auth/guards';
import {
  ACTIVE_STATUSES, addReview, addTimeline, cancelBooking, confirmBooking, createBooking, createBookingPayment, findBooking, linesFrom, priceLines,
  rescheduleBooking, resolveSlot, SYSTEM_ACTOR, verifyBookingPayment, type Actor,
} from '../domain/bookings';
import type { PaymentProof } from '../domain/payments';
import { serviceDuration, toCartItem } from '../domain/pricing';
import { findOrder, verifyOrderPayment } from '../domain/shop';
import { ApiFailure, conflict, fail, notFound, validation } from '../http/errors';
import { failAfterSaving, route, type Ctx, type RouteDef } from '../http/route';
import { nowIso } from '../http/util';

const PAYMENT_METHODS: PaymentMethod[] = ['UPI', 'CARD', 'NETBANKING', 'WALLET', 'PAY_AFTER_SERVICE'];
const MAX_QUANTITY = 10;
const MAX_INSTRUCTIONS = 1000;
const MAX_REASON = 500;
const MAX_COMMENT = 2000;
const DAY_MS = 86_400_000;
/** Sort fields accepted by the hand-written "past" bookings query. */
const PAST_SORT_COLUMNS: Record<string, string> = {
  scheduledStart: 'scheduled_start', scheduledEnd: 'scheduled_end', createdAt: 'created_at', updatedAt: 'updated_at', total: 'total', status: 'status', reference: 'reference',
};

/* ---------------- helpers ---------------- */
const text = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined);
const actorOf = (c: Customer): Actor => ({ type: 'CUSTOMER', name: c.name });

function quantityOf(v: unknown, fallback: number): number {
  if (v === undefined || v === null) return fallback;
  if (typeof v !== 'number' || !Number.isFinite(v)) validation('Quantity must be a number', { quantity: ['Invalid quantity'] });
  return v;
}
function optionIdsOf(v: unknown): string[] | undefined {
  if (v === undefined || v === null) return undefined;
  if (!Array.isArray(v)) validation('optionIds must be a list', { optionIds: ['Invalid options'] });
  return v.filter((x): x is string => typeof x === 'string').slice(0, 50);
}
/** `undefined` (not sent) falls back to the cart's coupon; null or '' means no coupon. */
function couponOf(v: unknown, cart: Cart): string | null | undefined {
  if (v === undefined) return cart.couponCode;
  if (v === null) return null;
  if (typeof v !== 'string') validation('Invalid coupon code', { couponCode: ['Invalid'] });
  return v.trim().toUpperCase() || null;
}
function validMethod(m: unknown): PaymentMethod {
  if (!PAYMENT_METHODS.includes(m as PaymentMethod)) validation('Choose a payment method', { paymentMethod: ['Invalid payment method'] });
  return m as PaymentMethod;
}

async function ownAddress(ctx: Ctx, c: Customer, id: unknown): Promise<Address> {
  const a = typeof id === 'string' && id ? await ctx.store.addresses.findOne({ id, owner: c.id }) : undefined;
  if (!a) validation('Please choose a valid address', { addressId: ['Address not found'] });
  return a;
}

/** The customer's booking by id or reference; someone else's booking is a 404. The result is the tracked document. */
async function ownBooking(ctx: Ctx, c: Customer, id: string): Promise<Booking> {
  const b = await findBooking(ctx.store, id);
  if (b.customer.id !== c.id) notFound('Booking');
  return b;
}

const emptyBreakdown = (): PriceBreakdown => ({ subtotal: 0, additionalCharges: 0, visitFee: 0, tax: 0, discount: 0, total: 0, couponCode: null, couponMessage: null });
function emptyCart(): Cart { return { items: [], couponCode: null, breakdown: emptyBreakdown(), updatedAt: nowIso() }; }

/** The customer's stored cart (created empty on first use). The returned document is tracked. */
async function cartOf(ctx: Ctx, c: Customer): Promise<Cart> {
  return (await ctx.store.carts.get(c.id)) ?? ctx.store.carts.add(emptyCart(), { id: c.id });
}

/**
 * Refreshes item snapshots from the catalogue and reprices the cart. Mutates and returns `cart`.
 * strict=true throws 422 COUPON_INVALID for a coupon that does not apply; otherwise the reason is in couponMessage.
 * touch=false keeps `updatedAt` when nothing changed (plain reads).
 */
async function recalcCart(ctx: Ctx, c: Customer, cart: Cart, opts: { strict?: boolean; touch?: boolean } = {}): Promise<Cart> {
  const before = opts.touch === false ? JSON.stringify([cart.items, cart.breakdown]) : null;
  if (!cart.items.length) {
    cart.breakdown = { ...emptyBreakdown(), couponCode: cart.couponCode ?? null };
  } else {
    const lines = await linesFrom(ctx.store, cart.items);
    cart.items = lines.map(toCartItem);
    cart.breakdown = await priceLines(ctx.store, lines, c, cart.couponCode, opts.strict === true);
  }
  if (before === null || before !== JSON.stringify([cart.items, cart.breakdown])) cart.updatedAt = nowIso();
  return cart;
}

/** Finished bookings plus anything whose slot ended more than a day ago, latest slot first. Needs an OR, so it is written by hand. */
async function pastBookings(ctx: Ctx, customerId: string): Promise<Paginated<Booking>> {
  const { page, pageSize, sort, q } = ctx.listQuery();
  const params: unknown[] = [customerId, new Date(Date.now() - DAY_MS).toISOString(), ...ACTIVE_STATUSES];
  const marks = ACTIVE_STATUSES.map((_, i) => `$${i + 3}`).join(', ');
  let where = `customer_id = $1 AND (status NOT IN (${marks}) OR scheduled_end < $2)`;
  if (q) { params.push(`%${q.toLowerCase()}%`); where += ` AND search LIKE $${params.length}`; }
  const [field, dir] = (sort ?? '').split(':');
  const column = PAST_SORT_COLUMNS[field ?? ''];
  const order = column ? `${column} ${dir === 'asc' ? 'ASC' : 'DESC'} NULLS LAST, seq DESC` : 'scheduled_start DESC, seq DESC';
  const counted = await ctx.store.sql<{ n: number | string }>(`SELECT count(*) AS n FROM bookings WHERE ${where}`, params);
  const rows = await ctx.store.sql<{ doc: Booking }>(`SELECT doc FROM bookings WHERE ${where} ORDER BY ${order} LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`, params);
  return { items: rows.map((r) => r.doc), page, pageSize, total: Number(counted[0]?.n ?? 0) };
}

export const bookingRoutes: RouteDef[] = [
  /* ---------------- Service cart ---------------- */
  route('get', '/me/cart', async (ctx) => {
    const c = await requireCustomer(ctx);
    return recalcCart(ctx, c, await cartOf(ctx, c), { touch: false });
  }),

  route('post', '/me/cart/items', async (ctx) => {
    const c = await requireCustomer(ctx);
    const data = await ctx.body<{ serviceId?: unknown; optionIds?: unknown; quantity?: unknown }>();
    const serviceId = text(data.serviceId);
    if (!serviceId) validation('serviceId is required', { serviceId: ['Required'] });
    const [line] = await linesFrom(ctx.store, [{ serviceId, optionIds: optionIdsOf(data.optionIds) ?? [], quantity: quantityOf(data.quantity, 1) }]);
    const cart = await cartOf(ctx, c);
    if (line) {
      const existing = cart.items.find((i) => i.serviceId === line.service.id);
      if (existing) { existing.quantity = Math.min(MAX_QUANTITY, existing.quantity + line.quantity); existing.optionIds = line.optionIds; }
      else cart.items.push(toCartItem(line));
    }
    return recalcCart(ctx, c, cart);
  }),

  route('patch', '/me/cart/items/:serviceId', async (ctx) => {
    const c = await requireCustomer(ctx);
    const cart = await cartOf(ctx, c);
    const item = cart.items.find((i) => i.serviceId === ctx.param('serviceId'));
    if (!item) notFound('Cart item');
    const data = await ctx.body<{ quantity?: unknown; optionIds?: unknown }>();
    const quantity = data.quantity === undefined || data.quantity === null ? undefined : quantityOf(data.quantity, 1);
    const optionIds = optionIdsOf(data.optionIds);
    if (quantity !== undefined && quantity <= 0) cart.items = cart.items.filter((i) => i !== item);
    else {
      if (quantity !== undefined) item.quantity = Math.min(MAX_QUANTITY, Math.floor(quantity));
      if (optionIds) item.optionIds = optionIds;
    }
    return recalcCart(ctx, c, cart);
  }),

  route('delete', '/me/cart/items/:serviceId', async (ctx) => {
    const c = await requireCustomer(ctx);
    const cart = await cartOf(ctx, c);
    cart.items = cart.items.filter((i) => i.serviceId !== ctx.param('serviceId'));
    return recalcCart(ctx, c, cart);
  }),

  route('post', '/me/cart/coupon', async (ctx) => {
    const c = await requireCustomer(ctx);
    const code = text((await ctx.body<{ code?: unknown }>()).code)?.trim();
    if (!code) validation('Enter a coupon code', { code: ['Required'] });
    const cart = await cartOf(ctx, c);
    if (!cart.items.length) validation('Add a service before applying a coupon', { code: ['Cart is empty'] });
    cart.couponCode = code.toUpperCase();
    try {
      return await recalcCart(ctx, c, cart, { strict: true });
    } catch (e) {
      if (!(e instanceof ApiFailure) || e.code !== 'COUPON_INVALID') throw e;
      // As in the mock, a rejected code also clears whatever coupon was on the cart; that change is kept.
      cart.couponCode = null;
      await recalcCart(ctx, c, cart);
      return failAfterSaving(e.status, e.code, e.message, e.details);
    }
  }),

  route('delete', '/me/cart/coupon', async (ctx) => {
    const c = await requireCustomer(ctx);
    const cart = await cartOf(ctx, c);
    cart.couponCode = null;
    return recalcCart(ctx, c, cart);
  }),

  route('post', '/me/cart/quote', async (ctx) => {
    const c = await requireCustomer(ctx);
    const data = await ctx.body<{ addressId?: unknown; slotId?: unknown; couponCode?: unknown; paymentMethod?: unknown }>();
    const cart = await cartOf(ctx, c);
    if (!cart.items.length) validation('Your cart is empty', { items: ['Add at least one service'] });
    await ownAddress(ctx, c, data.addressId);
    validMethod(data.paymentMethod);
    const lines = await linesFrom(ctx.store, cart.items);
    await resolveSlot(ctx.store, text(data.slotId), serviceDuration(lines));
    return priceLines(ctx.store, lines, c, couponOf(data.couponCode, cart), true);
  }),

  /* ---------------- Bookings ---------------- */
  route('post', '/me/bookings', async (ctx) => {
    const c = await requireCustomer(ctx);
    const data = await ctx.body<{ addressId?: unknown; slotId?: unknown; couponCode?: unknown; paymentMethod?: unknown; instructions?: unknown }>();
    const cart = await cartOf(ctx, c);
    if (!cart.items.length) validation('Your cart is empty', { items: ['Add at least one service'] });
    const address = await ownAddress(ctx, c, data.addressId);
    const paymentMethod = validMethod(data.paymentMethod);
    const instructions = text(data.instructions)?.trim() || undefined;
    if (instructions && instructions.length > MAX_INSTRUCTIONS) validation(`Instructions must be at most ${MAX_INSTRUCTIONS} characters`, { instructions: ['Too long'] });
    const lines = await linesFrom(ctx.store, cart.items);
    const booking = await createBooking(ctx.store, {
      customer: c, lines, address, slotId: text(data.slotId) ?? '', paymentMethod, couponCode: couponOf(data.couponCode, cart), instructions, actor: actorOf(c),
    });
    await ctx.store.carts.put(c.id, emptyCart());
    ctx.status(201);
    if (paymentMethod === 'PAY_AFTER_SERVICE') return { booking };
    // The booking stays PENDING and unpaid until POST /me/payments/verify proves the gateway captured the money.
    return { booking, payment: await createBookingPayment(ctx.store, ctx.services.gateway, booking) };
  }),

  route('get', '/me/bookings', async (ctx) => {
    const c = await requireCustomer(ctx);
    const status = ctx.query('status');
    const input = ctx.listQuery();
    if (status === 'upcoming') return ctx.store.bookings.list({ ...input, sort: input.sort ?? 'scheduledStart:asc' }, { customerId: c.id, status: ACTIVE_STATUSES });
    if (status === 'past') return pastBookings(ctx, c.id);
    return ctx.store.bookings.list(input, { customerId: c.id, status });
  }),

  route('get', '/me/bookings/:id', async (ctx) => ownBooking(ctx, await requireCustomer(ctx), ctx.param('id'))),

  route('post', '/me/bookings/:id/cancel', async (ctx) => {
    const c = await requireCustomer(ctx);
    const b = await ownBooking(ctx, c, ctx.param('id'));
    const reason = text((await ctx.body<{ reason?: unknown }>()).reason)?.trim();
    if (!reason) validation('Please tell us why you are cancelling', { reason: ['Required'] });
    if (reason.length > MAX_REASON) validation(`Reason must be at most ${MAX_REASON} characters`, { reason: ['Too long'] });
    return cancelBooking(ctx.store, b, actorOf(c), reason, { refund: true, byCustomer: true });
  }),

  route('post', '/me/bookings/:id/reschedule', async (ctx) => {
    const c = await requireCustomer(ctx);
    const b = await ownBooking(ctx, c, ctx.param('id'));
    const slotId = text((await ctx.body<{ slotId?: unknown }>()).slotId) ?? '';
    return rescheduleBooking(ctx.store, b, slotId, actorOf(c), undefined, { byCustomer: true });
  }),

  route('post', '/me/bookings/:id/review', async (ctx) => {
    const c = await requireCustomer(ctx);
    const b = await ownBooking(ctx, c, ctx.param('id'));
    const data = await ctx.body<{ rating?: unknown; comment?: unknown }>();
    const comment = text(data.comment);
    if (comment && comment.length > MAX_COMMENT) validation(`Comment must be at most ${MAX_COMMENT} characters`, { comment: ['Too long'] });
    const review = await addReview(ctx.store, b, typeof data.rating === 'number' ? data.rating : Number.NaN, comment);
    ctx.status(201);
    return review;
  }),

  route('post', '/me/bookings/:id/extra-work', async (ctx) => {
    const c = await requireCustomer(ctx);
    const b = await ownBooking(ctx, c, ctx.param('id'));
    const { approve } = await ctx.body<{ approve?: unknown }>();
    if (typeof approve !== 'boolean') validation('approve must be true or false', { approve: ['Required'] });
    const pending = (b.extraWork ?? []).filter((e) => !e.approvedByCustomer);
    if (!pending.length) conflict('NOTHING_TO_APPROVE', 'There is no extra work awaiting your approval');
    const labels = pending.map((e) => e.label).join(', ');
    if (approve) {
      for (const e of pending) e.approvedByCustomer = true;
      const extra = pending.reduce((s, e) => s + e.amount, 0);
      const tax = Math.round(extra * (await ctx.store.kv('settings')).taxes.defaultRatePercent / 100);
      b.breakdown = { ...b.breakdown, additionalCharges: b.breakdown.additionalCharges + extra, tax: b.breakdown.tax + tax, total: b.breakdown.total + extra + tax };
      addTimeline(b, 'NOTE', actorOf(c), labels, 'Extra work approved');
    } else {
      b.extraWork = (b.extraWork ?? []).filter((e) => e.approvedByCustomer);
      addTimeline(b, 'NOTE', actorOf(c), labels, 'Extra work declined');
    }
    if (b.technician) notify(ctx.store, b.technician.id, { title: approve ? 'Extra work approved' : 'Extra work declined', body: `${b.reference}: ${labels}`, type: 'BOOKING', link: `/jobs/${b.id}` });
    return b;
  }),

  route('get', '/me/bookings/:id/invoice', async (ctx) => {
    const b = await ownBooking(ctx, await requireCustomer(ctx), ctx.param('id'));
    if (!b.invoiceUrl) conflict('INVOICE_NOT_READY', 'The invoice is generated once the service is completed');
    return { url: b.invoiceUrl };
  }),

  route('get', '/me/bookings/:id/technician-location', async (ctx) => {
    const b = await ownBooking(ctx, await requireCustomer(ctx), ctx.param('id'));
    if (!b.technician || !['TECHNICIAN_ACCEPTED', 'ON_THE_WAY', 'ARRIVED', 'IN_PROGRESS'].includes(b.status)) conflict('LOCATION_UNAVAILABLE', 'Live location is shared once the technician is on the way');
    const stored = await ctx.store.technicianLocations.get(b.technician.id);
    // Same placeholder as the mock when the technician's app has not reported a position yet: a point near the address.
    const loc = stored
      ? { lat: stored.lat, lng: stored.lng, updatedAt: stored.updatedAt }
      : { lat: (b.address.lat ?? 12.95) + 0.012, lng: (b.address.lng ?? 77.6) - 0.009, updatedAt: nowIso() };
    return { ...loc, etaMinutes: b.status === 'ON_THE_WAY' ? 8 + (Date.now() % 7) : 0 };
  }),

  /* ---------------- Payments ---------------- */
  route('post', '/me/payments/verify', async (ctx) => {
    const c = await requireCustomer(ctx);
    const data = await ctx.body<{ bookingId?: unknown; orderId?: unknown; gatewayPaymentId?: unknown; gatewayOrderId?: unknown; signature?: unknown }>();
    const proof: PaymentProof = { gatewayOrderId: text(data.gatewayOrderId), gatewayPaymentId: text(data.gatewayPaymentId), signature: text(data.signature) };
    if (!proof.gatewayPaymentId) fail(422, 'PAYMENT_VERIFICATION_FAILED', 'Payment could not be verified', { gatewayPaymentId: ['Required'] });
    const bookingId = text(data.bookingId);
    const orderId = text(data.orderId);
    if (bookingId) {
      const b = await ownBooking(ctx, c, bookingId);
      if (b.paymentStatus === 'PENDING' || b.paymentStatus === 'FAILED') {
        // Throws 422 (and changes nothing) unless the gateway order belongs to this booking and the signature is valid.
        await verifyBookingPayment(ctx.store, ctx.services.gateway, b, proof, SYSTEM_ACTOR);
        await confirmBooking(ctx.store, b, SYSTEM_ACTOR);
      }
      return { status: b.paymentStatus };
    }
    if (orderId) {
      const o = await findOrder(ctx.store, orderId);
      if (o.customer.id !== c.id) notFound('Order');
      if (o.paymentStatus === 'PENDING' || o.paymentStatus === 'FAILED') await verifyOrderPayment(ctx.store, ctx.services.gateway, o, proof);
      return { status: o.paymentStatus };
    }
    return validation('bookingId or orderId is required');
  }),

  route('post', '/me/bookings/:id/payment/retry', async (ctx) => {
    const b = await ownBooking(ctx, await requireCustomer(ctx), ctx.param('id'));
    if (b.paymentStatus === 'PAID') conflict('ALREADY_PAID', 'This booking is already paid');
    if (!ACTIVE_STATUSES.includes(b.status)) conflict('INVALID_TRANSITION', 'This booking can no longer be paid');
    // The mock would switch a pay-after-service booking to an online payment here; that would leave it stuck in PENDING.
    if (b.paymentMethod === 'PAY_AFTER_SERVICE') conflict('INVALID_TRANSITION', 'This booking is paid after the service');
    b.paymentStatus = 'PENDING';
    return createBookingPayment(ctx.store, ctx.services.gateway, b);
  }),
];
