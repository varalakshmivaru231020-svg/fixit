# FixiT API

REST backend for the four FixiT clients. It implements the contract in `packages/api-client/src/endpoints.ts` under `/api/v1`.

Stack: Node 20+, TypeScript, Fastify 5, PostgreSQL. No ORM. In development and tests it runs on PGlite, a real Postgres engine embedded in the process, so nothing has to be installed.

## Run

```bash
pnpm install
pnpm dev:api                         # http://localhost:3000/api/v1, health at /health
pnpm --filter @fixit/api test
pnpm --filter @fixit/api typecheck
```

On first start in development the database is empty, so the demo data is loaded automatically. It is the same data as the frontend mock.

Other packages can start this API for their own tests with `import { spawnApi, DEMO } from '@fixit/api/testing'` (`testing/spawn.ts`): a child process on a random port with an in-memory database, the demo seed and the fixed OTP; `close()` stops it.

Tests run on an in-memory PGlite by default. Set `TEST_DATABASE_URL=postgres://user:pass@host:5432/db` to run the same suite against a PostgreSQL server; each test file gets its own schema, dropped afterwards. CI does this on PostgreSQL 16 (job `api-postgres`).

| Login | Value |
|---|---|
| Admin | `admin@fixit.in` / `Admin@123` (one account per role: `<role>@fixit.in`) |
| Customer phone | `9876543210` |
| Technician phone | `9876501234` |
| OTP in `OTP_MODE=fixed` | `123456` |

Local data lives in `apps/api/var/` (database in `var/pgdata`, uploads in `var/uploads`). Delete that folder to start again from the seed.

## Point the apps at it

- **Web apps:** set `VITE_USE_MOCK_API=false` in the app's `.env.development`. The Vite dev server proxies `/api` to `http://localhost:3000`.
- **Customer app:** `flutter run --dart-define=API_BASE_URL=http://10.0.2.2:3000/api/v1`
- **Technician app:** `flutter run --dart-define=FIXIT_API_BASE_URL=http://10.0.2.2:3000/api/v1`

`10.0.2.2` is the Android emulator's address for the host machine. Use the machine's LAN address for a physical phone.

## First start of a real database

The demo seed must never reach staging or production: its admin logins are public. Initialise an empty database with the bootstrap command instead. It writes the role definitions, default settings (business details blank, policies at the mock's defaults), the FAQ copy and one SUPER_ADMIN, and refuses to run if any admin already exists.

```bash
BOOTSTRAP_ADMIN_EMAIL=you@company.in \
BOOTSTRAP_ADMIN_PASSWORD='at least 12 characters' \
BOOTSTRAP_ADMIN_NAME='Your name' \
pnpm --filter @fixit/api bootstrap
```

It reads the same environment as the server, so in production `DATABASE_URL`, `JWT_SECRET` and `OTP_MODE=sms` must be set too. Afterwards sign in to the admin panel, complete Settings > Business, and invite the other admins from Roles. MFA is off for the bootstrapped account because the contract has no enrolment endpoint yet.

A production container image is defined in `deploy/api.Dockerfile` (build from the repository root). `deploy/CLAUDE.md` has the runtime details.

## Configuration

See `.env.example`. The important ones:

| Variable | Meaning |
|---|---|
| `DATABASE_URL` | PostgreSQL URL. Empty means embedded PGlite |
| `JWT_SECRET` | Token signing secret, at least 32 characters. Required in production |
| `OTP_MODE` | `fixed` (dev: OTP is always 123456) or `sms` |
| `SMS_PROVIDER`, `MSG91_AUTH_KEY`, `MSG91_OTP_TEMPLATE_ID` | `console` or `msg91`; production with `OTP_MODE=sms` requires `msg91` and both keys |
| `PAYMENT_GATEWAY`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | `mock`, `razorpay` or `disabled`; production refuses `mock` and requires all three keys for `razorpay` |
| `CORS_ORIGINS` | Allowed browser origins, comma-separated |
| `PUBLIC_URL` | Public base URL used in file links |
| `SEED_ON_EMPTY` | Load demo data into an empty database. Development only |
| `UNPAID_HOLD_MINUTES` | Minutes an unpaid prepaid booking or order keeps its slot or stock before it is cancelled (default 30, decision D-18) |

With `NODE_ENV=production` the server refuses to start with a default secret, without `DATABASE_URL`, with `OTP_MODE=fixed`, with `SEED_ON_EMPTY=true`, with the mock gateway, with the console SMS provider, or with a provider whose keys are missing.

Refunds through Razorpay are created with `speed: normal` and settled in our books as soon as Razorpay accepts them; the later `refund.processed` webhook then finds nothing pending. A refund Razorpay rejects stays PENDING and is retried by the `refund-settlement` job.

## How it is built

`CONTRIBUTING.md` has the working conventions. In short:

- **Storage.** Each aggregate (booking, order, technician, ...) is one row: the API-shaped document in `doc jsonb`, plus projected columns for everything filtered, sorted or constrained in SQL. `src/store/collections.ts` defines them. Tables and columns are created from those definitions at start-up; changes are additive.
- **Unit of work.** Every request runs in one transaction. Handlers load documents, change them, and the store writes the differences at the end. Rows carry a version; a concurrent change makes the write fail and the request is retried.
- **Rules.** Pricing, the booking state machine, ledger, payouts and stock live in `src/domain/`, ported from the frontend mock so both behave the same.
- **Auth.** Access tokens are short-lived JWTs. Refresh tokens are random, stored hashed, rotated on use, and replaying an old one ends every session of that user. Admin passwords use scrypt. OTPs are stored hashed with attempt limits.
- **Idempotency.** Requests with an `Idempotency-Key` header store their response and replay it for the same caller, method and path.
- **Permissions.** Every admin route checks a `module:action` permission; data-changing admin actions write an audit log entry.
- **Tests.** `test/helpers.ts` starts the real server on an in-memory database and calls it through the frontends' typed client, so tests also check the contract.

## Provider status

External providers sit behind interfaces in `src/services/`. The decisions are still open in `docs/07-decisions-log.md`.

| Capability | Today | To go live |
|---|---|---|
| Payment gateway | `PAYMENT_GATEWAY=mock` (development), `razorpay` (Orders, Refunds with `X-Refund-Idempotency`, webhook at `POST /api/v1/webhooks/razorpay`) or `disabled` (online payment refused with 503). The Razorpay adapter is tested against recorded request and response shapes, not yet against a live account | Set the Razorpay keys and webhook secret, point the dashboard webhook (events `payment.captured`, `refund.processed`) at the public URL, run one test-mode payment end to end |
| SMS (OTP) | `SMS_PROVIDER=console` (OTP logged) or `msg91` (OTP API v5 with a DLT template; the server generates the code and sends it as `OTP`). Tested against recorded shapes only | Set `MSG91_AUTH_KEY` and `MSG91_OTP_TEMPLATE_ID`, send one real OTP; if MSG91's current API expects a different field for the code, adjust `Msg91Sms` |
| Email | Logged, not sent | Implement `Mailer` |
| Push notifications | Not sent; in-app notifications are stored | Implement `PushProvider` |
| File storage | Local disk with signed, expiring links | Implement `FileStorage` for object storage |
| Integration secrets | Only "set at" is recorded; values are discarded | Choose a secret manager |
| Background jobs | In-process timers | Single worker or advisory lock when running several instances |
| Admin MFA | TOTP verification is implemented; there is no enrolment endpoint in the contract | Add enrolment to the contract |

## Known limitations

These are behaviours carried over from the mock or left open on purpose. Each needs a product or engineering decision before launch.

**Payments and money**

- Unpaid prepaid bookings and orders are cancelled after `UNPAID_HOLD_MINUTES` (default 30) by the `unpaid-expiry` job, which releases the slot or stock and fails the open gateway attempt. D-18 recommends 15 to 30 minutes but is not signed off, so the value is configuration, not a constant. A payment that is still verified afterwards is refunded automatically.
- A booking can be completed while unpaid (a prepaid payment that was never verified, or pay-after-service not yet collected). Completion never records a payment; the booking stays visibly unpaid and nothing chases it.
- The contract has no partial-refund payment status. After a partial refund the booking status is REFUNDED and its payment status stays PAID for the amount kept; the original payment transaction stays SUCCESS until the whole amount has been refunded.
- The gateway order is created inside the request transaction. With a real provider a retried request can leave an unused gateway order.
- Commission uses a fixed minimum platform fee; the per-rule `minPlatformFee` is ignored. Extra-work tax is fixed at 18%.
- Booking invoices and technician statements return placeholder links. Order invoices are generated as a simple PDF without tax lines.

**Operations**

- Slot capacity and technician distance are placeholder models, not based on real rosters or geography.
- The technician start code is four digits with no attempt limit.
- A job can be completed before a pay-after-service payment is collected.
- Suspending a technician returns their assigned and accepted jobs to the dispatch queue (CONFIRMED, no technician). Jobs already on the way, arrived or in progress are left as they are for an admin to handle.
- Job request expiry unassigns the technician but does not alert an admin or try the next candidate (decisions D-10, D-11).

**Data and files**

- Technician bank details store only a masked account number, so automated payouts are not possible yet.
- Customers see the commission split on their own bookings, as in the mock.
- Catalogue images and job photos use signed links valid for ten years. Replaced KYC files and generated exports are never deleted.
- After adding a projected column to an existing database, run `pnpm --filter @fixit/api seed --reproject`.

**Not verified**

- The full suite runs against a multi-connection PostgreSQL 16 server in CI (job `api-postgres`, since 2026-12-16), but nothing has measured behaviour under real concurrent load. Row versioning and retries are exercised by tests, not by contention.
- The web apps render their pages against this API in their own test suites (`apps/*-web/src/test/real-api.test.tsx`, using `@fixit/api/testing` to start the server as a child process), but nobody has yet used them against it in a browser. The mobile apps have not been run against it at all.
