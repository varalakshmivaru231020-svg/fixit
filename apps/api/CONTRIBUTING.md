# Working on the FixiT API

The contract is `packages/api-client/src/endpoints.ts` (paths, bodies, return types) and `types.ts`. The behaviour reference is the frontend mock in `packages/api-client/src/mock/` (`handlers/` and `domain/`). This service implements the same endpoints with the same rules on PostgreSQL.

## Layout

```
src/
  config.ts            environment
  app.ts, server.ts    Fastify assembly, entry point
  db/                  driver (pg or PGlite), schema sync and migrations
  store/               collections.ts (tables + projected columns), store.ts (unit of work)
  http/                route.ts (wrapper + Ctx), errors.ts, util.ts
  auth/                tokens.ts (JWT, refresh, scrypt), guards.ts (require*, audit, notify)
  services/            ports: SMS, mail, push, payment gateway, file storage
  domain/              business rules shared by modules (pricing, bookings, ledger, shop)
  modules/             one *.routes.ts per area of endpoints.ts
  jobs/                periodic background jobs
test/                  vitest; helpers.ts starts the real server and uses the typed client
```

## Writing a handler

```ts
import { route, type RouteDef } from '../http/route';
import { requireAdmin, audit, notify } from '../auth/guards';
import { notFound, validation, conflict, fail } from '../http/errors';

export const exampleRoutes: RouteDef[] = [
  route('patch', '/admin/coupons/:id', async (ctx) => {
    const admin = await requireAdmin(ctx, 'coupons:edit');
    const coupon = await ctx.store.coupons.get(ctx.param('id'));
    if (!coupon) notFound('Coupon');
    const patch = await ctx.body<Partial<Coupon>>();
    if (patch.value !== undefined && patch.value <= 0) validation('Value must be positive', { value: ['Invalid'] });
    Object.assign(coupon, pick(patch));          // mutate the loaded document: that IS the update
    audit(ctx, admin, 'coupon.update', 'Coupon', coupon.id, `Updated ${coupon.code}`);
    return coupon;
  }),
];
```

`Ctx` gives you: `store`, `cfg`, `services`, `principal`, `param()`, `query()`, `queryNum()`, `queryBool()`, `header()`, `listQuery()`, `body<T>()`, `formData()`, `status(code)`, `afterCommit(fn)`, `ip`, `url`.

- Return a value for 200 (or `ctx.status(201)`), return `undefined` for 204.
- Throw with `fail/notFound/validation/conflict/forbidden/unauthorized`. The transaction rolls back.
- `failAfterSaving(...)` (from `http/route`) sends an error but commits what you changed (attempt counters).
- External side effects (SMS, email, push, gateway calls that are not idempotent) go in `ctx.afterCommit(...)`, because a handler can be retried after an optimistic-concurrency conflict.

## The store

Every request has one transaction and one unit of work (`ctx.store`).

```ts
const b = await store.bookings.get(id);                                   // by primary key
const b2 = await store.bookings.findOne({ reference: 'FX-1001' });        // projected column
const mine = await store.bookings.find({ customerId: c.id, status: ['PENDING', 'CONFIRMED'] }, { sort: 'scheduledStart:asc', limit: 50 });
const page = await store.bookings.list(ctx.listQuery(), { status: 'COMPLETED', createdAt: { gte: from, lte: to } });
const n = await store.bookings.count({ technicianId: t.id });
store.reviews.add(review);                                                // insert
store.addresses.add(address, { owner: customer.id });                     // owned rows
await store.carts.put(customer.id, cart);                                 // keyed singleton (id = customerId)
store.addresses.remove(address.id);                                       // delete
const settings = await store.kv('settings');                              // singleton doc; mutate to update
const seq = await store.nextCounter('booking_ref', 5000);                 // atomic counter
const rows = await store.sql<{ day: string; total: number }>('SELECT ...', [params]); // aggregates
```

Rules:

1. **Loaded documents are live.** Changing a field on an object returned by `get/find/list` updates the row when the handler returns. So **never mutate a loaded document just to shape a response**. Use `clone(doc)` from `http/util` first (for example to hide `startOtp`).
2. `where` keys are **projected columns** from `store/collections.ts`, written camelCase (`customerId`) or snake_case, plus `id` and `owner`. Operators: equality, array (`IN`), `null`, `{ ne, gt, gte, lt, lte, like, isNull, notIn }`, and for `text[]` columns `{ has, hasAny }`. Filtering on anything else needs a new projected column or an in-memory filter.
3. Need a new filter or unique key? Add the column to `columns` and `project` in `collections.ts`. The schema sync adds it on next start. Keep edits to that file small and re-read it before editing, since other people change it too.
4. Default order is newest first (`seq DESC`). `sort` is `"field:asc|desc"`; non-projected fields sort by JSON path.
5. For big collections (bookings, transactions, orders, customers, notifications, audit logs, ledger) filter and paginate in SQL with `list()`. For small reference data (categories, services, areas, coupons, banners, products, roles) loading with `all()` and using `paginate(items, ctx.listQuery())` from `http/util` is fine.
6. Owned collections: `addresses` (customer), `ledger` (technician), `notifications` (any user), `stockHistory` (product), `devices` (user). Keyed singletons (id passed explicitly): `carts`, `shopCarts`, `checklists` (bookingId), `technicianLocations`, `couponUsage` (`${couponId}:${customerId}`), `adminCredentials`.

## Porting from the mock

The mock keeps everything in memory in `db` and is synchronous. Translate, do not redesign:

| Mock | Here |
|---|---|
| `db.bookings.find((x) => x.id === id)` | `await ctx.store.bookings.get(id)` |
| `db.bookings.filter(fn)` | `find(where)` on projected columns, then `.filter(fn)` for the rest |
| `paginate(list, ctx.url)` | `store.x.list(ctx.listQuery(), where)` or `paginate(list, ctx.listQuery())` |
| `db.x.unshift(doc)` / `push(doc)` | `ctx.store.x.add(doc)` |
| `db.addresses[customerId]` | `find({ owner: customerId })`, `add(doc, { owner })` |
| `db.carts[customerId]` | `get(customerId)` / `put(customerId, doc)` |
| `db.settings` | `await ctx.store.kv('settings')` |
| `requireCustomer(ctx)` | `await requireCustomer(ctx)` (same for technician, admin) |
| `audit(admin, ...)` | `audit(ctx, admin, ...)` |
| `notify(userId, n)` | `notify(ctx.store, userId, n)` |
| `uid('bk')` | `uid('bk')` from `http/util` |
| `setTimeout(...)` for timeouts | a job in `jobs/` that finds due rows |
| `mock.<type>.<id>` tokens | real sessions; never build tokens by hand |

Keep the mock's validation messages, error codes, status codes and field names: the frontends and their tests depend on them. Keep money as integer paise and compute every total on the server.

## Tests

`test/helpers.ts` starts the real server on an in-memory database with the demo seed and returns typed clients:

```ts
let s: TestServer;
beforeAll(async () => { s = await startTestServer(); });
afterAll(async () => { await s.close(); });

it('lists coupons for a signed-in customer', async () => {
  const { api } = await s.customer();          // seeded demo customer; pass a phone for a fresh one
  const admin = await s.admin('finance_manager');
  expect((await api.customer.coupons()).length).toBeGreaterThan(0);
  await expectHttpError(s.anon.customer.coupons(), 401);
});
```

Use the typed client (`api.<group>.<method>`) so tests also check the contract. Cover for each area: the happy path, permission and ownership checks (another customer's booking must be 404 or 403), validation errors, and state-machine rules.

Run one file: `pnpm vitest run test/<name>.test.ts`. Run all: `pnpm test`. Typecheck: `pnpm typecheck`.
