# Deployment: FixiT

Instructions for deploying the FixiT apps and API, and for the runtime configuration and launch readiness they depend on. Put deployment files (Dockerfiles, host configs, infrastructure code, runbooks) in this folder. The CI pipeline is covered in `.github/CLAUDE.md`.

## Current state (checked 2026-12-16)

Nothing is deployed, and no hosting, database or provider has been chosen. These decisions are open in `docs/07-decisions-log.md`:

| Decision | Topic | Recommendation in the log |
|---|---|---|
| D-01 | Database | Managed PostgreSQL |
| D-03 | Hosting | SPAs on a CDN (Vercel, Netlify or CloudFront); API on a managed container service in an Indian region; object storage with signed URLs |
| D-02 | Payment gateway | Razorpay |
| D-04 | SMS / OTP | MSG91 or Kaleyra |

Do not pick a provider, create cloud resources, or write provider-specific config until the user decides. Follow the recommendations above only once they are confirmed. When a decision is made, record it in `07-decisions-log.md` and update this file.

## What gets deployed

| Unit | Kind | Build | Output or run command |
|---|---|---|---|
| `apps/customer-web` | Static SPA | `pnpm --filter @fixit/customer-web build` | `apps/customer-web/dist` |
| `apps/admin-web` | Static SPA | `pnpm --filter @fixit/admin-web build` | `apps/admin-web/dist` |
| `apps/api` | Node service | `docker build -f deploy/api.Dockerfile .` (no compile step; `tsx` runs the TypeScript) | container `CMD`, or `pnpm --filter @fixit/api start` |
| `apps/customer-app`, `apps/provider-app` | Mobile apps | not yet possible | see "Mobile apps" below |

## Web apps (SPAs)

- `VITE_*` variables are baked in at build time, so build once per environment. Set them in the build environment, not in a committed `.env` file.
  - `VITE_USE_MOCK_API`: the mock only starts when `import.meta.env.DEV` is true, so production builds never run it. Set it to `false` anyway.
  - `VITE_API_BASE_URL`: the default `/api/v1` expects the host to proxy `/api/*` to the API on the same origin. That avoids CORS. Otherwise, set an absolute URL and add the SPA's origin to the API's `CORS_ORIGINS`.
- Rewrite every unknown path to `/index.html`. Both apps use client-side routing (react-router).
- Caching: serve `assets/*` (hashed filenames) as `immutable` with a long max-age, and `index.html` as `no-cache`.
- Do not ship `mockServiceWorker.js`. It is copied from `public/` into `dist/`. Delete it during the deploy, or change the build so it is not copied.
- Enforce HTTPS, add HSTS, and set a CSP (`docs/06-testing.md` section 8).
- Admin and customer are separate sites. Give the admin site its own hostname, and consider restricting access to it.

## API (`apps/api`)

**Process.** `deploy/api.Dockerfile` is the supported way to run it: Node 24 Alpine, `pnpm install --frozen-lockfile --filter @fixit/api... --prod` (installs only the API's and the contract package's dependencies; the `.dockerignore` keeps the other workspace members' `package.json` files because the frozen lockfile lists them), non-root `node` user, `HEALTHCHECK` on `/health`, uploads at `/data/uploads` (declare a volume). The CI job `api-container` builds this image on every change, bootstraps an empty PostgreSQL, starts the container with production settings and signs in. Without Docker: Node 20 or later from the repo root with the workspace installed, `pnpm --filter @fixit/api start`. `src/server.ts` handles `SIGTERM` and closes cleanly. It sets `TZ=Asia/Kolkata` unless `TZ` is already set, and slot days and "today" metrics depend on that.

**First start of a new database.** Run the bootstrap command once, against the same `DATABASE_URL` and with the same production variables as the server:

```bash
docker run --rm -e NODE_ENV=production -e DATABASE_URL=... -e JWT_SECRET=... -e OTP_MODE=sms \
  -e BOOTSTRAP_ADMIN_EMAIL=... -e BOOTSTRAP_ADMIN_PASSWORD=... -e BOOTSTRAP_ADMIN_NAME=... \
  fixit-api node node_modules/tsx/dist/cli.mjs src/bootstrap-cli.ts
```

It creates the role definitions, default settings, FAQ copy and one SUPER_ADMIN with those credentials (password at least 12 characters, not the demo password), and exits non-zero without changing anything if an admin already exists. Then the admin completes Settings > Business and invites colleagues. Pass the password through the platform's secret store, not a shell history.

**Health.** `GET /health` returns `{ status: 'ok', database }`, or 503 when the database is unreachable. The route is not rate-limited. Use it for load balancer and container health checks.

**Configuration.** Values come from the environment; `apps/api/.env.example` documents them. With `NODE_ENV=production`, the server **refuses to start** if `JWT_SECRET` is missing, is the development default, or is shorter than 32 characters; if `DATABASE_URL` is empty; if `OTP_MODE=fixed`; or if `SEED_ON_EMPTY=true`.

| Variable | Production value |
|---|---|
| `NODE_ENV` | `production` |
| `DATABASE_URL` | Managed PostgreSQL URL (from the secret manager) |
| `JWT_SECRET` | Random, at least 32 characters (from the secret manager) |
| `OTP_MODE` | `sms` |
| `SMS_PROVIDER`, `MSG91_AUTH_KEY`, `MSG91_OTP_TEMPLATE_ID` | `msg91` plus both values (from the secret store). The console provider is refused in production |
| `SEED_ON_EMPTY` | `false` |
| `PAYMENT_GATEWAY` | `razorpay` with `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, or `disabled` (pay after service only). `mock` is refused |
| `CORS_ORIGINS` | The exact SPA origins, comma-separated |
| `PUBLIC_URL` | The API's public base URL, used in signed file links |
| `PORT`, `HOST` | Default `3000`, `0.0.0.0` |
| `UPLOAD_DIR` | Default `./var/uploads`. Must be persistent storage until object storage is implemented |
| `PG_POOL_MAX` | Default 10 connections. Size it against the database's connection limit |
| `UNPAID_HOLD_MINUTES` | Default 30. How long an unpaid prepaid booking or order holds its slot or stock before the `unpaid-expiry` job cancels it (D-18) |
| `ACCESS_TOKEN_MINUTES`, `REFRESH_TOKEN_DAYS`, `LOG_LEVEL` | Defaults 60, 30, `info` |

**Schema.** No migration tool exists. On startup the API creates tables and columns from `src/store/collections.ts`, and these changes are additive only. After a release that adds a projected column, run `pnpm --filter @fixit/api seed --reproject` once against that environment's database.

**Run a single instance only.** Today several pieces assume one process:
- Background jobs (job-request expiry, refund settlement, cleanup) run on in-process timers. Several instances would run them all at once. A worker or an advisory lock is needed first.
- File storage is local disk, so a second instance or a container restart without a volume loses uploads.
- Rate-limit counters are kept in memory, separately for each instance.

**Rollback.** Schema changes are additive, so the previous build can run against a newer database. Take a database backup before each release anyway. Keep the previous SPA build so a web rollback is a pointer switch.

## Launch blockers

These must be resolved before real customers use it. Raise them with the user instead of working around them:

- **Providers are implemented but untested against live accounts.** `SMS_PROVIDER=msg91` (D-04) and `PAYMENT_GATEWAY=razorpay` (D-02) exist and are unit-tested against recorded request shapes. Before launch: run one OTP and one test-mode payment, refund and webhook delivery against the real accounts, and register the webhook URL `<PUBLIC_URL>/api/v1/webhooks/razorpay` with its secret in the Razorpay dashboard. Until the gateway is verified, run with `PAYMENT_GATEWAY=disabled` (pay after service only).
- **Never use the demo seed for a real database.** It creates `admin@fixit.in` / `Admin@123` and other publicly documented accounts. Use the bootstrap command above (added 2026-12-16).
- Email, push notifications and object storage are stubs (`apps/api/src/services`).
- The behaviour gaps listed under "Known limitations" in `apps/api/README.md`, especially unpaid-booking expiry (D-18) and refunds.
- Placeholder legal copy (D-24) and support contact details in both mobile apps.
- The web and mobile apps have never been run against the real API.

## Mobile apps

- Neither app has real `android/` or `ios/` projects. Run `flutter create --platforms=android,ios --org in.fixit --project-name <name> .` once in each app, then add the manifest and Info.plist entries described in each app's README. No store build is possible before that.
- The API URL is a compile-time `--dart-define`, and the name differs between the apps:
  - Customer app: `API_BASE_URL`. The default is the emulator loopback `http://10.0.2.2:3000/api/v1`, so a release build without it is broken.
  - Technician app: `FIXIT_API_BASE_URL`, plus `FIXIT_SUPPORT_PHONE` and `FIXIT_SUPPORT_EMAIL`. The defaults (`https://api.fixit.in/api/v1`, `+918000000000`) are placeholders.
- Signing keys and store credentials belong in the CI secret store, never in the repo.
- Use staged rollouts (`docs/06-testing.md` section 9).

## Rules for Claude

- Deploying, creating or changing cloud resources, editing DNS, rotating secrets and running commands against a non-local database are outward-facing. Ask the user each time. An earlier approval does not carry over to the next deploy.
- Never run `seed` (without `--reproject`) against a staging or production database. The seed CLI has no production guard. Run `--reproject` only with the user's approval. The bootstrap command is the only way to initialise a real database, and it is safe to run by mistake: it refuses when an admin exists.
- Never commit secrets, `.env` files or generated credentials. Never print secret values in logs or replies.
- Never weaken the production configuration checks in `apps/api/src/config.ts` to make a deploy start. Fix the configuration instead.
- Keep this file current. When a decision is made or a blocker is fixed, update the tables above.
