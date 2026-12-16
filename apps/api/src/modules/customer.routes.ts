/**
 * Customer "self" endpoints: profile, account deletion request, addresses, notifications, coupons,
 * transactions and support tickets. Every route needs a customer session and only ever reads or
 * changes rows that belong to that customer; another customer's id answers 404.
 *
 * Cart, bookings and payments live in booking.routes.ts; the shop in shop.routes.ts.
 */
import type { Address, Customer, SupportTicket } from '@fixit/api-client';
import { requireCustomer } from '../auth/guards';
import { notFound, validation } from '../http/errors';
import { route, type Ctx, type RouteDef } from '../http/route';
import { nowIso, uid } from '../http/util';

const ADDRESS_LABELS: Address['label'][] = ['Home', 'Work', 'Other'];
const MAX_SUBJECT = 200;
const MAX_MESSAGE = 5000;
/** GET /me/support/tickets returns a plain array in the contract, so it is capped instead of paged. */
const MAX_TICKETS = 200;
const MAX_READ_IDS = 500;

type AddressInput = Partial<Omit<Address, 'id'>>;

const str = (v: unknown): string => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '');
const optionalText = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined);
const coordinate = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const validPhone = (v: unknown) => /^[6-9]\d{9}$/.test(str(v).replace(/\D/g, ''));

function addressesOf(ctx: Ctx, c: Customer): Promise<Address[]> {
  return ctx.store.addresses.find({ owner: c.id });
}

async function ownAddress(ctx: Ctx, c: Customer, id: string): Promise<Address> {
  const a = await ctx.store.addresses.findOne({ id, owner: c.id });
  if (!a) notFound('Address');
  return a;
}

/** A ticket may only point at the customer's own booking or order. */
async function ownReference(ctx: Ctx, c: Customer, kind: 'bookingId' | 'orderId', value: unknown): Promise<string | undefined> {
  if (value === undefined || value === null || value === '') return undefined;
  const id = str(value);
  const found = kind === 'bookingId' ? await ctx.store.bookings.get(id) : await ctx.store.orders.get(id);
  if (!found || found.customer.id !== c.id) {
    const what = kind === 'bookingId' ? 'Booking' : 'Order';
    validation(`${what} not found`, { [kind]: [`${what} not found`] });
  }
  return id;
}

export const customerRoutes: RouteDef[] = [
  /* ---------------- Profile ---------------- */
  route('get', '/me', (ctx) => requireCustomer(ctx)),

  route('patch', '/me', async (ctx) => {
    const c = await requireCustomer(ctx);
    const data = await ctx.body<{ name?: unknown; email?: unknown }>();
    if (data.name !== undefined) {
      const name = str(data.name).trim();
      if (name.length < 2) validation('Name must be at least 2 characters', { name: ['Too short'] });
      c.name = name;
    }
    if (data.email !== undefined) {
      const email = str(data.email).trim();
      if (email && !/^\S+@\S+\.\S+$/.test(email)) validation('Enter a valid email', { email: ['Invalid email'] });
      c.email = email || null;
    }
    return c;
  }),

  route('post', '/me/deletion-request', async (ctx) => {
    const c = await requireCustomer(ctx);
    const { reason } = await ctx.body<{ reason?: unknown }>();
    ctx.store.deletionRequests.add({ id: uid('del'), customerId: c.id, reason: str(reason).slice(0, MAX_MESSAGE), at: nowIso() });
    return undefined;
  }),

  /* ---------------- Addresses ---------------- */
  route('get', '/me/addresses', async (ctx) => addressesOf(ctx, await requireCustomer(ctx))),

  route('post', '/me/addresses', async (ctx) => {
    const c = await requireCustomer(ctx);
    const data = await ctx.body<AddressInput>();
    const errors: Record<string, string[]> = {};
    if (!str(data.line1).trim()) errors.line1 = ['Address line is required'];
    if (!/^\d{6}$/.test(str(data.pincode))) errors.pincode = ['Enter a valid 6-digit pincode'];
    if (!str(data.contactName).trim()) errors.contactName = ['Contact name is required'];
    if (!validPhone(data.contactPhone)) errors.contactPhone = ['Enter a valid mobile number'];
    if (data.label != null && !ADDRESS_LABELS.includes(data.label)) errors.label = ['Choose Home, Work or Other'];
    if (Object.keys(errors).length) validation('Please fix the highlighted fields', errors);

    const list = await addressesOf(ctx, c);
    const pincode = str(data.pincode);
    const area = await ctx.store.areas.findOne({ pincodes: { has: pincode } });
    const addr: Address = {
      id: uid('addr'), label: data.label ?? 'Home', contactName: str(data.contactName), contactPhone: str(data.contactPhone), line1: str(data.line1),
      line2: optionalText(data.line2), area: str(data.area) || area?.name || '', city: str(data.city) || 'Bengaluru', state: str(data.state) || 'Karnataka', pincode,
      instructions: optionalText(data.instructions), lat: coordinate(data.lat), lng: coordinate(data.lng), isDefault: data.isDefault === true || list.length === 0,
    };
    if (addr.isDefault) for (const a of list) a.isDefault = false;
    ctx.store.addresses.add(addr, { owner: c.id });
    ctx.status(201);
    return addr;
  }),

  route('patch', '/me/addresses/:id', async (ctx) => {
    const c = await requireCustomer(ctx);
    const a = await ownAddress(ctx, c, ctx.param('id'));
    const data = await ctx.body<AddressInput>();
    if (data.pincode !== undefined && !/^\d{6}$/.test(str(data.pincode))) validation('Enter a valid 6-digit pincode', { pincode: ['Invalid pincode'] });
    const errors: Record<string, string[]> = {};
    if (data.line1 !== undefined && !str(data.line1).trim()) errors.line1 = ['Address line is required'];
    if (data.contactName !== undefined && !str(data.contactName).trim()) errors.contactName = ['Contact name is required'];
    if (data.contactPhone !== undefined && !validPhone(data.contactPhone)) errors.contactPhone = ['Enter a valid mobile number'];
    if (data.label !== undefined && !ADDRESS_LABELS.includes(data.label)) errors.label = ['Choose Home, Work or Other'];
    if (Object.keys(errors).length) validation('Please fix the highlighted fields', errors);

    if (data.label !== undefined) a.label = data.label;
    if (data.contactName !== undefined) a.contactName = str(data.contactName);
    if (data.contactPhone !== undefined) a.contactPhone = str(data.contactPhone);
    if (data.line1 !== undefined) a.line1 = str(data.line1);
    if (data.line2 !== undefined) a.line2 = optionalText(data.line2);
    if (data.area !== undefined) a.area = str(data.area);
    if (data.city !== undefined) a.city = str(data.city);
    if (data.state !== undefined) a.state = str(data.state);
    if (data.pincode !== undefined) a.pincode = str(data.pincode);
    if (data.instructions !== undefined) a.instructions = optionalText(data.instructions);
    if (data.lat !== undefined) a.lat = coordinate(data.lat);
    if (data.lng !== undefined) a.lng = coordinate(data.lng);
    if (data.isDefault !== undefined) a.isDefault = data.isDefault === true;
    if (a.isDefault && data.isDefault === true) {
      for (const other of await addressesOf(ctx, c)) if (other.id !== a.id) other.isDefault = false;
    }
    return a;
  }),

  route('delete', '/me/addresses/:id', async (ctx) => {
    const c = await requireCustomer(ctx);
    const list = await addressesOf(ctx, c);
    const removed = list.find((x) => x.id === ctx.param('id'));
    if (!removed) notFound('Address');
    ctx.store.addresses.remove(removed.id);
    const next = list.find((x) => x.id !== removed.id);
    if (removed.isDefault && next) next.isDefault = true;
    return undefined;
  }),

  /* ---------------- Notifications, coupons, transactions ---------------- */
  route('get', '/me/notifications', async (ctx) => {
    const c = await requireCustomer(ctx);
    return ctx.store.notifications.list(ctx.listQuery(), { owner: c.id });
  }),

  route('post', '/me/notifications/read', async (ctx) => {
    const c = await requireCustomer(ctx);
    const { ids } = await ctx.body<{ ids?: unknown }>();
    // No ids (or null) marks everything as read; an explicit list marks only those.
    const only = Array.isArray(ids) ? ids.filter((x): x is string => typeof x === 'string').slice(0, MAX_READ_IDS) : undefined;
    const unread = await ctx.store.notifications.find({ owner: c.id, read: false, id: only });
    for (const n of unread) n.read = true;
    return undefined;
  }),

  route('get', '/me/coupons', async (ctx) => {
    const c = await requireCustomer(ctx);
    const now = Date.now();
    const hasBooked = (await ctx.store.bookings.count({ customerId: c.id, status: { notIn: ['CANCELLED', 'REFUNDED'] } })) > 0;
    const live = (await ctx.store.coupons.find({ active: true })).filter((x) => new Date(x.validFrom).getTime() <= now && new Date(x.validTo).getTime() >= now
      && (x.usageLimit == null || x.usedCount < x.usageLimit) && (!x.firstBookingOnly || !hasBooked));
    const out = [];
    for (const x of live) {
      if (x.perUserLimit != null && ((await ctx.store.couponUsage.get(`${x.id}:${c.id}`))?.count ?? 0) >= x.perUserLimit) continue;
      out.push(x);
    }
    return out;
  }),

  route('get', '/me/transactions', async (ctx) => {
    const c = await requireCustomer(ctx);
    return ctx.store.transactions.list(ctx.listQuery(), { customerId: c.id });
  }),

  /* ---------------- Support tickets ---------------- */
  route('get', '/me/support/tickets', async (ctx) => {
    const c = await requireCustomer(ctx);
    return ctx.store.tickets.find({ customerId: c.id }, { limit: MAX_TICKETS });
  }),

  route('post', '/me/support/tickets', async (ctx) => {
    const c = await requireCustomer(ctx);
    const data = await ctx.body<{ subject?: unknown; message?: unknown; bookingId?: unknown; orderId?: unknown }>();
    const subject = str(data.subject).trim();
    const message = str(data.message).trim();
    if (!subject) validation('Subject is required', { subject: ['Required'] });
    if (subject.length > MAX_SUBJECT) validation(`Subject must be at most ${MAX_SUBJECT} characters`, { subject: ['Too long'] });
    if (!message) validation('Message is required', { message: ['Required'] });
    if (message.length > MAX_MESSAGE) validation(`Message must be at most ${MAX_MESSAGE} characters`, { message: ['Too long'] });
    const bookingId = await ownReference(ctx, c, 'bookingId', data.bookingId);
    const orderId = await ownReference(ctx, c, 'orderId', data.orderId);
    const now = nowIso();
    const t: SupportTicket = {
      id: uid('tkt'), subject, bookingId, orderId, status: 'OPEN', priority: /refund|not arrive|cash|damage/i.test(subject) ? 'HIGH' : 'MEDIUM',
      customer: { id: c.id, name: c.name }, createdAt: now, updatedAt: now, messages: [{ id: uid('tm'), from: 'CUSTOMER', body: message, at: now }],
    };
    ctx.store.tickets.add(t);
    ctx.status(201);
    return t;
  }),

  route('post', '/me/support/tickets/:id/messages', async (ctx) => {
    const c = await requireCustomer(ctx);
    const t = await ctx.store.tickets.findOne({ id: ctx.param('id'), customerId: c.id });
    if (!t) notFound('Ticket');
    const body = str((await ctx.body<{ message?: unknown }>()).message).trim();
    if (!body) validation('Message is required', { message: ['Required'] });
    if (body.length > MAX_MESSAGE) validation(`Message must be at most ${MAX_MESSAGE} characters`, { message: ['Too long'] });
    const now = nowIso();
    t.messages.push({ id: uid('tm'), from: 'CUSTOMER', body, at: now });
    t.updatedAt = now;
    if (t.status === 'RESOLVED' || t.status === 'CLOSED') t.status = 'OPEN';
    return t;
  }),
];
