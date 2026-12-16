import type { Address, Api } from '@fixit/api-client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { notify } from '../src/auth/guards';
import { createStore, type AppStore } from '../src/store/store';
import { expectHttpError, SEED, startTestServer, type TestServer } from './helpers';

let s: TestServer;
beforeAll(async () => { s = await startTestServer(); });
afterAll(async () => { await s.close(); });

/** Direct store access to arrange data that has no customer endpoint. */
async function withStore<T>(fn: (store: AppStore) => Promise<T>): Promise<T> {
  return s.built.db.transaction(async (q) => { const store = createStore(q); const out = await fn(store); await store.flush(); return out; });
}

/**
 * Sign-ins are rate limited per IP, so each test customer signs in once and is reused.
 * Tests in this file run in order; P, A and B start with no addresses, notifications or tickets.
 */
const P = '9000000101';
const A = '9000000102';
const B = '9000000103';
const sessions = new Map<string, Promise<{ api: Api; id: string; phone: string; token: string }>>();
function customer(phone: string = SEED.customerPhone) {
  let hit = sessions.get(phone);
  if (!hit) {
    hit = (async () => {
      const { requestId } = await s.anon.auth.requestOtp(phone, 'CUSTOMER');
      const token = (await s.anon.auth.verifyOtp(requestId, SEED.otp)).session.accessToken;
      const api = s.client(token);
      return { api, id: ((await api.auth.me()) as { id: string }).id, phone, token };
    })();
    sessions.set(phone, hit);
  }
  return hit;
}

const address = (over: Partial<Omit<Address, 'id'>> = {}): Omit<Address, 'id'> => ({
  label: 'Home', contactName: 'Asha Rao', contactPhone: '9812345678', line1: '12 MG Road', area: 'Indiranagar', city: 'Bengaluru', state: 'Karnataka', pincode: '560038', isDefault: false, ...over,
});

describe('authentication', () => {
  it('requires a customer session on every endpoint', async () => {
    const a = s.anon.customer;
    const calls: (() => Promise<unknown>)[] = [
      () => a.profile(), () => a.updateProfile({ name: 'X Y' }), () => a.requestDeletion('bye'), () => a.addresses(), () => a.createAddress(address()),
      () => a.updateAddress('x', { line1: 'y' }), () => a.deleteAddress('x'), () => a.notifications(), () => a.markNotificationsRead(), () => a.coupons(),
      () => a.transactions(), () => a.tickets(), () => a.createTicket({ subject: 'a', message: 'b' }), () => a.replyTicket('x', 'y'),
    ];
    for (const call of calls) await expectHttpError(call(), 401, 'UNAUTHORIZED');
  });

  it('rejects technician and admin sessions', async () => {
    const tech = await s.technician();
    await expectHttpError(tech.api.customer.profile(), 401);
    await expectHttpError(tech.api.customer.addresses(), 401);
    const admin = await s.admin();
    await expectHttpError(admin.customer.notifications(), 401);
    await expectHttpError(admin.customer.tickets(), 401);
  });
});

describe('profile', () => {
  it('returns and updates the signed-in customer', async () => {
    const { api, id, phone, token } = await customer(P);
    expect(await api.customer.profile()).toMatchObject({ id, phone, status: 'ACTIVE', bookingsCount: 0, ordersCount: 0, totalSpent: 0 });

    const updated = await api.customer.updateProfile({ name: '  Meera Nair  ', email: 'meera@example.com' });
    expect(updated).toMatchObject({ id, name: 'Meera Nair', email: 'meera@example.com' });
    expect(await api.customer.profile()).toEqual(updated);

    // Only the fields sent are changed; an empty email clears it.
    expect(await api.customer.updateProfile({ email: '' })).toMatchObject({ name: 'Meera Nair', email: null });
    // Fields outside the contract are ignored.
    const raw = await s.raw('PATCH', '/me', { token, body: { name: 'Meera N', status: 'INACTIVE', totalSpent: 99, phone: '9111111111' } });
    expect(await raw.json()).toMatchObject({ name: 'Meera N', status: 'ACTIVE', totalSpent: 0, phone });
  });

  it('validates name and email', async () => {
    const { api } = await customer(P);
    const before = await api.customer.profile();
    const name = await expectHttpError(api.customer.updateProfile({ name: ' a ' }), 422, 'VALIDATION_ERROR');
    expect(name.body?.message).toBe('Name must be at least 2 characters');
    expect(name.body?.details?.name).toEqual(['Too short']);
    const email = await expectHttpError(api.customer.updateProfile({ name: 'Valid Name', email: 'not-an-email' }), 422, 'VALIDATION_ERROR');
    expect(email.body?.details?.email).toEqual(['Invalid email']);
    // A failed request changes nothing, including the valid name sent with the bad email.
    expect(await api.customer.profile()).toEqual(before);
  });

  it('records a deletion request', async () => {
    const { api, id } = await customer(P);
    await api.customer.requestDeletion('Moving abroad');
    const saved = await withStore((store) => store.deletionRequests.all());
    expect(saved.filter((d) => d.customerId === id)).toMatchObject([{ reason: 'Moving abroad' }]);
    expect((await api.customer.profile()).status).toBe('ACTIVE');
  });
});

describe('addresses', () => {
  it('lists the seeded customer\'s addresses', async () => {
    const { api } = await customer();
    const list = await api.customer.addresses();
    expect(list.length).toBeGreaterThan(0);
    expect(list.filter((a) => a.isDefault)).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: expect.any(String), line1: expect.any(String), pincode: expect.stringMatching(/^\d{6}$/), contactPhone: expect.any(String) });
  });

  it('creates, updates and deletes addresses while keeping exactly one default', async () => {
    const { api } = await customer(A);
    expect(await api.customer.addresses()).toEqual([]);

    // The first address becomes the default even when not asked for.
    const first = await api.customer.createAddress(address());
    expect(first).toMatchObject({ ...address(), isDefault: true, id: expect.any(String) });
    const second = await api.customer.createAddress(address({ label: 'Work', line1: '4 Residency Road' }));
    expect(second.isDefault).toBe(false);
    // A new default takes over from the old one.
    const third = await api.customer.createAddress(address({ label: 'Other', line1: '9 Church Street', isDefault: true }));
    expect(third.isDefault).toBe(true);
    let list = await api.customer.addresses();
    expect(list).toHaveLength(3);
    expect(list.filter((a) => a.isDefault).map((a) => a.id)).toEqual([third.id]);

    const patched = await api.customer.updateAddress(second.id, { line1: '5 Residency Road', instructions: 'Ring twice', isDefault: true });
    expect(patched).toMatchObject({ id: second.id, line1: '5 Residency Road', instructions: 'Ring twice', isDefault: true, label: 'Work', pincode: '560038' });
    list = await api.customer.addresses();
    expect(list.filter((a) => a.isDefault).map((a) => a.id)).toEqual([second.id]);
    expect(list.find((a) => a.id === second.id)).toEqual(patched);

    // Deleting a non-default address leaves the default alone.
    await api.customer.deleteAddress(first.id);
    list = await api.customer.addresses();
    expect(list.map((a) => a.id).sort()).toEqual([second.id, third.id].sort());
    expect(list.find((a) => a.id === second.id)?.isDefault).toBe(true);
    // Deleting the default promotes a remaining address.
    await api.customer.deleteAddress(second.id);
    list = await api.customer.addresses();
    expect(list).toMatchObject([{ id: third.id, isDefault: true }]);
    await api.customer.deleteAddress(third.id);
    expect(await api.customer.addresses()).toEqual([]);
    await expectHttpError(api.customer.deleteAddress(third.id), 404, 'NOT_FOUND');
  });

  it('fills area, city and state when they are left blank and ignores unknown fields', async () => {
    const { api, token } = await customer(A);
    const area = (await s.anon.catalogue.areas())[0]!;
    const res = await s.raw('POST', '/me/addresses', { token, body: { contactName: 'Ravi', contactPhone: '98123 45678', line1: '1 Lake View', pincode: area.pincodes[0], id: 'addr_forged', owner: 'someone', admin: true } });
    expect(res.status).toBe(201);
    const created = (await res.json()) as Address & Record<string, unknown>;
    expect(created).toMatchObject({ label: 'Home', area: area.name, city: 'Bengaluru', state: 'Karnataka', isDefault: true });
    expect(created.id).not.toBe('addr_forged');
    expect(created).not.toHaveProperty('owner');
    expect(created).not.toHaveProperty('admin');
    expect((await api.customer.addresses()).map((a) => a.id)).toEqual([created.id]);
    await api.customer.deleteAddress(created.id);
  });

  it('validates new and changed addresses with per-field details', async () => {
    const { api } = await customer(B);
    const e = await expectHttpError(api.customer.createAddress(address({ line1: ' ', pincode: '5600', contactName: '', contactPhone: '12345' })), 422, 'VALIDATION_ERROR');
    expect(e.body?.message).toBe('Please fix the highlighted fields');
    expect(e.body?.details).toEqual({
      line1: ['Address line is required'], pincode: ['Enter a valid 6-digit pincode'], contactName: ['Contact name is required'], contactPhone: ['Enter a valid mobile number'],
    });
    expect(await api.customer.addresses()).toEqual([]);

    const a = await api.customer.createAddress(address());
    const pin = await expectHttpError(api.customer.updateAddress(a.id, { pincode: 'abc' }), 422, 'VALIDATION_ERROR');
    expect(pin.body?.message).toBe('Enter a valid 6-digit pincode');
    expect(pin.body?.details?.pincode).toEqual(['Invalid pincode']);
    const phone = await expectHttpError(api.customer.updateAddress(a.id, { contactPhone: '123', line1: 'New line' }), 422, 'VALIDATION_ERROR');
    expect(phone.body?.details?.contactPhone).toBeTruthy();
    expect(await api.customer.addresses()).toEqual([a]);
  });

  it('never exposes or changes another customer\'s address', async () => {
    const owner = await customer(P);
    const other = await customer(B);
    const mine = await owner.api.customer.createAddress(address());
    const theirs = await other.api.customer.createAddress(address({ line1: 'Other house' }));

    const before = await other.api.customer.addresses();
    expect(before.map((a) => a.id)).toContain(theirs.id);
    expect(before.map((a) => a.id)).not.toContain(mine.id);
    await expectHttpError(other.api.customer.updateAddress(mine.id, { line1: 'Hijacked', isDefault: true }), 404, 'NOT_FOUND');
    await expectHttpError(other.api.customer.deleteAddress(mine.id), 404, 'NOT_FOUND');
    await expectHttpError(other.api.customer.updateAddress('addr_missing', { line1: 'x' }), 404, 'NOT_FOUND');
    expect(await owner.api.customer.addresses()).toEqual([mine]);
    // The other customer's default was not disturbed either.
    expect(await other.api.customer.addresses()).toEqual(before);
  });
});

describe('notifications', () => {
  async function seedNotifications(userId: string, count: number) {
    await withStore(async (store) => { for (let i = 1; i <= count; i++) notify(store, userId, { title: `Note ${i}`, body: i % 2 ? 'odd body' : 'even body', type: i % 2 ? 'BOOKING' : 'PROMO', link: `/n/${i}` }); });
  }

  it('lists the caller\'s notifications newest first, paginated and searchable', async () => {
    const { api, id } = await customer(P);
    expect(await api.customer.notifications()).toEqual({ items: [], page: 1, pageSize: 20, total: 0 });
    await seedNotifications(id, 5);

    const all = await api.customer.notifications();
    expect(all).toMatchObject({ page: 1, pageSize: 20, total: 5 });
    expect(all.items.map((n) => n.title)).toEqual(['Note 5', 'Note 4', 'Note 3', 'Note 2', 'Note 1']);
    expect(all.items[0]).toEqual({ id: expect.any(String), title: 'Note 5', body: 'odd body', type: 'BOOKING', read: false, createdAt: expect.any(String), link: '/n/5' });

    const page2 = await api.customer.notifications({ page: 2, pageSize: 2 });
    expect(page2).toMatchObject({ page: 2, pageSize: 2, total: 5 });
    expect(page2.items.map((n) => n.title)).toEqual(['Note 3', 'Note 2']);
    expect((await api.customer.notifications({ q: 'even' })).total).toBe(2);
    expect((await api.customer.notifications({ sort: 'title:asc' })).items[0]!.title).toBe('Note 1');
  });

  it('marks chosen notifications, then all, as read', async () => {
    const { api, id } = await customer(A);
    await seedNotifications(id, 4);
    const before = (await api.customer.notifications()).items;

    await api.customer.markNotificationsRead([before[0]!.id, before[2]!.id]);
    let now = (await api.customer.notifications()).items;
    expect(now.filter((n) => n.read).map((n) => n.id).sort()).toEqual([before[0]!.id, before[2]!.id].sort());
    // An empty list marks nothing.
    await api.customer.markNotificationsRead([]);
    expect((await api.customer.notifications()).items.filter((n) => n.read)).toHaveLength(2);
    await api.customer.markNotificationsRead();
    now = (await api.customer.notifications()).items;
    expect(now.every((n) => n.read)).toBe(true);
  });

  it('keeps notifications private to their owner', async () => {
    const a = await customer(B);
    const b = await customer(A);
    await seedNotifications(a.id, 2);
    await seedNotifications(b.id, 1);
    const mine = (await a.api.customer.notifications()).items;
    expect(mine).toHaveLength(2);
    expect((await b.api.customer.notifications()).items.map((n) => n.id)).not.toContain(mine[0]!.id);

    // Neither naming another user's ids nor "mark all" touches their rows.
    await b.api.customer.markNotificationsRead(mine.map((n) => n.id));
    await b.api.customer.markNotificationsRead();
    expect((await a.api.customer.notifications()).items.every((n) => !n.read)).toBe(true);
    expect((await b.api.customer.notifications()).items.every((n) => n.read)).toBe(true);
  });
});

describe('coupons', () => {
  it('lists coupons the customer can use right now', async () => {
    const { api, id } = await customer(P);
    const list = await api.customer.coupons();
    const now = Date.now();
    expect(list.length).toBeGreaterThan(0);
    expect(list.every((c) => c.active && new Date(c.validFrom).getTime() <= now && new Date(c.validTo).getTime() >= now && (c.usageLimit == null || c.usedCount < c.usageLimit))).toBe(true);
    expect(list[0]).toMatchObject({ id: expect.any(String), code: expect.any(String), type: expect.stringMatching(/^(PERCENT|FLAT)$/), value: expect.any(Number), minAmount: expect.any(Number) });

    // Exactly the usable subset of everything stored, for a customer with no history.
    const expected = await withStore(async (store) => (await store.coupons.all()).filter((c) => c.active && new Date(c.validFrom).getTime() <= now && new Date(c.validTo).getTime() >= now && (c.usageLimit == null || c.usedCount < c.usageLimit)).map((c) => c.id));
    expect(list.map((c) => c.id).sort()).toEqual(expected.sort());

    // A coupon used up to its per-customer limit disappears for that customer only.
    const limited = list.find((c) => c.perUserLimit != null) ?? list[0]!;
    await withStore(async (store) => {
      const c = (await store.coupons.get(limited.id))!;
      c.perUserLimit ??= 1;
      await store.couponUsage.put(`${c.id}:${id}`, { count: c.perUserLimit });
    });
    expect((await api.customer.coupons()).map((c) => c.id)).not.toContain(limited.id);
    const other = await customer(A);
    expect((await other.api.customer.coupons()).map((c) => c.id)).toContain(limited.id);
  });

  it('hides first-booking coupons from customers who have booked, and inactive ones from everyone', async () => {
    const seeded = await customer();
    const fresh = await customer(P);
    const target = (await fresh.api.customer.coupons())[0]!;
    const original = await withStore(async (store) => { const c = (await store.coupons.get(target.id))!; const was = { firstBookingOnly: c.firstBookingOnly, perUserLimit: c.perUserLimit }; c.firstBookingOnly = true; c.perUserLimit = null; return was; });
    try {
      const hasBooked = await withStore((store) => store.bookings.count({ customerId: seeded.id, status: { notIn: ['CANCELLED', 'REFUNDED'] } }));
      expect(hasBooked).toBeGreaterThan(0);
      expect((await seeded.api.customer.coupons()).map((c) => c.id)).not.toContain(target.id);
      expect((await fresh.api.customer.coupons()).map((c) => c.id)).toContain(target.id);

      await withStore(async (store) => { (await store.coupons.get(target.id))!.active = false; });
      expect((await fresh.api.customer.coupons()).map((c) => c.id)).not.toContain(target.id);
    } finally {
      await withStore(async (store) => { Object.assign((await store.coupons.get(target.id))!, original, { active: true }); });
    }
  });
});

describe('transactions', () => {
  it('lists only the caller\'s transactions, paginated', async () => {
    const { api, id } = await customer();
    const expected = await withStore((store) => store.transactions.count({ customerId: id }));
    expect(expected).toBeGreaterThan(1);
    const all = await api.customer.transactions({ pageSize: 200 });
    expect(all.total).toBe(expected);
    expect(all.items.every((t) => t.customer.id === id)).toBe(true);
    expect(all.items[0]).toMatchObject({ id: expect.any(String), reference: expect.any(String), amount: expect.any(Number), method: expect.any(String), status: expect.any(String), type: expect.stringMatching(/^(PAYMENT|REFUND)$/), createdAt: expect.any(String) });

    const page1 = await api.customer.transactions({ pageSize: 1 });
    const page2 = await api.customer.transactions({ pageSize: 1, page: 2 });
    expect(page1).toMatchObject({ page: 1, pageSize: 1, total: expected });
    expect(page1.items[0]!.id).toBe(all.items[0]!.id);
    expect(page2.items[0]!.id).toBe(all.items[1]!.id);

    const byAmount = (await api.customer.transactions({ pageSize: 200, sort: 'amount:asc' })).items.map((t) => t.amount);
    expect(byAmount).toEqual([...byAmount].sort((a, b) => a - b));
    expect((await api.customer.transactions({ q: all.items[0]!.reference })).items.map((t) => t.id)).toContain(all.items[0]!.id);
  });

  it('shows nothing to a customer with no payments', async () => {
    const { api } = await customer(P);
    expect(await api.customer.transactions()).toEqual({ items: [], page: 1, pageSize: 20, total: 0 });
  });
});

describe('support tickets', () => {
  const ownBookingId = (api: Api, customerId: string) => withStore(async (store) => (await store.bookings.findOne({ customerId }))!.id).then((id) => ({ api, id }));

  it('lists the seeded customer\'s tickets only', async () => {
    const { api, id } = await customer();
    const list = await api.customer.tickets();
    expect(list.length).toBeGreaterThan(0);
    expect(list.every((t) => t.customer.id === id)).toBe(true);
    expect(list).toHaveLength(await withStore((store) => store.tickets.count({ customerId: id })));
    expect(list[0]).toMatchObject({ id: expect.any(String), subject: expect.any(String), status: expect.any(String), priority: expect.any(String), messages: expect.any(Array) });
  });

  it('creates a ticket and adds replies, reopening a resolved ticket', async () => {
    const { api, id } = await customer(P);
    await api.customer.updateProfile({ name: 'Kiran Das' });
    expect(await api.customer.tickets()).toEqual([]);

    const t = await api.customer.createTicket({ subject: '  Refund not received  ', message: '  Paid twice.  ' });
    expect(t).toMatchObject({ id: expect.any(String), subject: 'Refund not received', status: 'OPEN', priority: 'HIGH', customer: { id, name: 'Kiran Das' } });
    expect(t.messages).toEqual([{ id: expect.any(String), from: 'CUSTOMER', body: 'Paid twice.', at: t.createdAt }]);
    expect(t.updatedAt).toBe(t.createdAt);
    expect(t.bookingId).toBeUndefined();
    const plain = await api.customer.createTicket({ subject: 'Need GST invoice', message: 'Please share.' });
    expect(plain.priority).toBe('MEDIUM');
    // Newest first.
    expect((await api.customer.tickets()).map((x) => x.id)).toEqual([plain.id, t.id]);

    await withStore(async (store) => { (await store.tickets.get(t.id))!.status = 'RESOLVED'; });
    const replied = await api.customer.replyTicket(t.id, '  Still waiting  ');
    expect(replied.status).toBe('OPEN');
    expect(replied.messages.map((m) => m.body)).toEqual(['Paid twice.', 'Still waiting']);
    expect(replied.messages[1]).toMatchObject({ from: 'CUSTOMER', at: replied.updatedAt });
    expect((await api.customer.tickets()).find((x) => x.id === t.id)).toEqual(replied);

    // A ticket being worked on keeps its status.
    await withStore(async (store) => { (await store.tickets.get(t.id))!.status = 'IN_PROGRESS'; });
    expect((await api.customer.replyTicket(t.id, 'Any update?')).status).toBe('IN_PROGRESS');
  });

  it('links a ticket to the customer\'s own booking only', async () => {
    const seeded = await customer();
    const { id: bookingId } = await ownBookingId(seeded.api, seeded.id);
    const linked = await seeded.api.customer.createTicket({ subject: 'Reschedule request', message: 'Next week please', bookingId });
    expect(linked.bookingId).toBe(bookingId);

    const stranger = await customer(A);
    const e = await expectHttpError(stranger.api.customer.createTicket({ subject: 'Peek', message: 'hello', bookingId }), 422, 'VALIDATION_ERROR');
    expect(e.body?.details?.bookingId).toBeTruthy();
    await expectHttpError(stranger.api.customer.createTicket({ subject: 'Peek', message: 'hello', orderId: 'ord_missing' }), 422, 'VALIDATION_ERROR');
    expect(await stranger.api.customer.tickets()).toEqual([]);
  });

  it('validates subject and message', async () => {
    const { api } = await customer(B);
    const subject = await expectHttpError(api.customer.createTicket({ subject: '  ', message: 'hello' }), 422, 'VALIDATION_ERROR');
    expect(subject.body?.message).toBe('Subject is required');
    expect(subject.body?.details?.subject).toEqual(['Required']);
    const message = await expectHttpError(api.customer.createTicket({ subject: 'Help', message: '' }), 422, 'VALIDATION_ERROR');
    expect(message.body?.message).toBe('Message is required');
    expect(message.body?.details?.message).toEqual(['Required']);
    await expectHttpError(api.customer.createTicket({ subject: 'x'.repeat(201), message: 'hello' }), 422, 'VALIDATION_ERROR');
    expect(await api.customer.tickets()).toEqual([]);

    const t = await api.customer.createTicket({ subject: 'Help', message: 'hello' });
    const reply = await expectHttpError(api.customer.replyTicket(t.id, '   '), 422, 'VALIDATION_ERROR');
    expect(reply.body?.details?.message).toEqual(['Required']);
    expect((await api.customer.tickets())[0]!.messages).toHaveLength(1);
  });

  it('answers 404 when replying to another customer\'s or an unknown ticket', async () => {
    const owner = await customer(P);
    const other = await customer(A);
    const t = await owner.api.customer.createTicket({ subject: 'Private', message: 'mine' });
    await expectHttpError(other.api.customer.replyTicket(t.id, 'intruding'), 404, 'NOT_FOUND');
    await expectHttpError(other.api.customer.replyTicket('tkt_missing', 'hello'), 404, 'NOT_FOUND');
    expect(await other.api.customer.tickets()).toEqual([]);
    expect((await owner.api.customer.tickets())[0]!.messages).toHaveLength(1);
  });
});
