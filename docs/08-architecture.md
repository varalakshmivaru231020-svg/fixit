# FixiT architecture

How the FixiT frontends are put together, how they talk to the backend, and where each kind of code lives. Read `00-engineering-brief.md` for the rules; this document explains the structure those rules produce.

**Status of what is described here**

| Part | State |
|---|---|
| Admin web, customer web, customer app, technician app | Built in this repository |
| Shared packages (tokens, UI, API client) | Built in this repository |
| Browser mock API | Built, development and tests only |
| Backend API (`apps/api`) | Built: all contract endpoints on PostgreSQL. See section 11 and `apps/api/README.md` |
| Payment gateway, SMS, email, push, object storage, hosting | **Not integrated.** Behind interfaces with development stand-ins. Choices are open in `07-decisions-log.md` |

---

## 1. System context

Four client applications serve three kinds of user. All of them speak one REST contract (`/api/v1`).

```mermaid
flowchart TB
  customer([Customer])
  technician([Technician])
  staff([Admin staff<br/>7 roles])

  subgraph clients[Client applications - this repository]
    cweb[Customer web<br/>React SPA]
    capp[Customer app<br/>Flutter]
    papp[Technician app<br/>Flutter]
    admin[Admin panel<br/>React SPA]
  end

  api[[FixiT REST API<br/>/api/v1<br/>apps/api]]

  subgraph external[External services - to be chosen]
    pay[Payment gateway]
    sms[SMS / OTP]
    push[Push notifications]
    store[Object storage<br/>KYC, photos, invoices]
  end

  customer --> cweb
  customer --> capp
  technician --> papp
  staff --> admin

  cweb --> api
  capp --> api
  papp --> api
  admin --> api

  api --> pay
  api --> sms
  api --> push
  api --> store
  capp -. gateway SDK .-> pay
  cweb -. gateway checkout .-> pay
```

The clients never call SMS, push or storage providers directly. The only third party a client touches is the payment gateway's checkout, and the result is always verified by the backend before the UI trusts it.

---

## 2. Repository layout

A pnpm workspace holds the two web apps and three shared packages. The two Flutter apps live in the same repository but are outside the pnpm workspace graph; they mirror the shared packages by hand.

```
apps/
  admin-web/        React 19 + Vite, port 5174
  customer-web/     React 19 + Vite, port 5173
  customer-app/     Flutter, package fixit_customer
  provider-app/     Flutter, technician app
  api/              Node + Fastify REST API on PostgreSQL
packages/
  design-tokens/    CSS variables, Tailwind v4 theme bridge, JS tokens
  ui/               @fixit/ui React component library
  api-client/       types, HTTP client, endpoint contract, dev mock
docs/               product, design and engineering docs
```

### Dependency direction

```mermaid
flowchart LR
  subgraph web[TypeScript workspace]
    tokens[design-tokens]
    ui[ui]
    apic[api-client]
    mock[api-client/mock<br/>dev + test only]
    adminweb[admin-web]
    custweb[customer-web]
  end

  subgraph flutter[Flutter apps]
    capp[customer-app]
    papp[provider-app]
  end

  ui --> tokens
  adminweb --> ui
  adminweb --> tokens
  adminweb --> apic
  custweb --> ui
  custweb --> tokens
  custweb --> apic
  mock --> apic
  adminweb -. dynamic import in dev .-> mock
  custweb -. dynamic import in dev .-> mock

  capp -. mirrors by hand .-> tokens
  capp -. mirrors by hand .-> apic
  papp -. mirrors by hand .-> tokens
  papp -. mirrors by hand .-> apic
```

Rules that keep this graph clean:

- Packages never import from apps. Apps never import from each other.
- `ui` knows nothing about the API. `api-client` knows nothing about React.
- The mock is loaded with a dynamic import guarded by `import.meta.env.DEV`, so it is not part of production bundles.
- Packages are consumed as TypeScript source (`main` points at `src/index.ts`). There is no package build step; each app's Vite build compiles them.

### What "mirrors by hand" means

The Flutter apps cannot import TypeScript, so three things are duplicated and must be changed together:

| Source of truth | Flutter mirror |
|---|---|
| `packages/design-tokens/src/tokens.css` | `lib/core/theme/tokens.dart` in each app |
| `packages/api-client/src/types.ts` | `lib/core/models/*.dart` |
| `packages/api-client/src/endpoints.ts` | `lib/core/repositories/*.dart` |
| `packages/api-client/src/http.ts` | `lib/core/network/api_client.dart` |
| `packages/ui/src/lib/status.ts` | `lib/core/models/enums.dart` |

A contract change is not finished until both sides and `05-api-contract.md` are updated.

---

## 3. Shared packages

### 3.1 Design tokens

Three layers, each referring only to the one below it.

```mermaid
flowchart LR
  prim[Primitive<br/>blue-900, amber-500, gray-200] --> sem[Semantic<br/>primary, surface, text-muted, danger-soft]
  sem --> comp[Component usage<br/>Button, Badge, Card]
  sem --> tw[Tailwind v4 theme bridge<br/>bg-primary, text-muted]
  sem --> dart[Flutter FxSemanticColors<br/>context.fx.primary]
```

- `tokens.css` defines primitives and semantic variables for light and dark.
- `theme.css` maps semantic variables to Tailwind utilities with `@theme inline`.
- Components and screens use semantic names only. Raw hex values appear in the token files and nowhere else.

### 3.2 UI library (`@fixit/ui`)

Radix primitives plus Tailwind classes, exported from one entry point. It owns buttons, inputs, form fields, modals, tabs, dropdowns, toasts, data table, badges, skeletons and the three state components (empty, error, inline alert). It also owns formatting (`format.ts`, money in paise) and the status vocabulary (`status.ts`), so a status has one label and one colour everywhere.

Flutter has the same set as `Fx*` widgets in `lib/core/widgets`.

### 3.3 API client (`@fixit/api-client`)

| File | Role |
|---|---|
| `types.ts` | Domain types: entities, enums, permissions, error shape |
| `http.ts` | `createHttp(config)`: fetch wrapper with bearer auth, refresh, idempotency, error mapping |
| `endpoints.ts` | `createApi(http)`: one typed method per endpoint, grouped by module. This file is the proposed contract |
| `mock/` | MSW handlers, in-memory database, seed data and the server-side rules |

The HTTP layer is configured by each app, which supplies where the token lives and what to do on sign-out. The client itself holds no state.

---

## 4. Web application architecture

Both web apps share one shape.

```mermaid
flowchart TB
  subgraph app[app/]
    router[router.tsx<br/>lazy routes]
    layout[Layouts and guards]
    eb[ErrorBoundary]
  end

  subgraph features[features/&lt;module&gt;/]
    page[Pages]
    hooks[hooks.ts<br/>queries and mutations]
    schema[schemas.ts<br/>zod]
    dialogs[Dialogs and drawers]
  end

  subgraph shared[components/ and lib/]
    comps[App-level components<br/>PageHeader, Filters, QueryState]
    api[lib/api.ts<br/>configured Api instance]
    auth[lib/auth-store.ts]
    query[lib/query.ts<br/>QueryClient]
  end

  ui[@fixit/ui]
  client[@fixit/api-client]

  router --> layout --> page
  page --> hooks
  page --> schema
  page --> dialogs
  page --> comps
  page --> ui
  comps --> ui
  hooks --> api
  api --> client
  api --> auth
  hooks --> query
```

### Layers and what belongs in each

| Layer | Contains | Must not contain |
|---|---|---|
| `app/` | Router, layouts, route guards, providers, error boundary | Feature logic |
| `features/<module>/` | Pages, feature hooks, zod schemas, feature dialogs | Calls to `fetch`, raw colours, cross-feature imports of pages |
| `components/` | Components used by several features of that app | Data fetching tied to one feature |
| `lib/` | API instance, auth store, query client, utilities | JSX |
| `@fixit/ui` | Presentational components | Knowledge of the API or router |

### State

| Kind of state | Where it lives |
|---|---|
| Server data | TanStack Query cache. 30 s stale time, one retry, no refetch on focus |
| Session and current user | Small external store read with `useSyncExternalStore` |
| Form state | react-hook-form with a zod resolver |
| Filters, tabs, pagination | URL query string, so views are linkable |
| Guest carts (customer web) | `localStorage` list stores, merged into the server cart after sign-in |
| Everything else | Component state |

There is no global client-state library. Server data is never copied into another store.

### The four states

Every screen that loads data renders loading (skeleton), empty, error with retry, and data. In the admin app `QueryState` does this for a query result. Mutations disable their trigger while pending and report through toasts.

### Routing and code splitting

Routes are lazy-loaded per page. Admin routes sit under `RequireAuth`, and each route is wrapped in `RequirePermission` with the permission string it needs. Customer web has public pages, and `RequireAuth` only around account, checkout and order pages.

---

## 5. Mobile application architecture

Both Flutter apps use Riverpod 2 for state and go_router for navigation. Models are hand-written; there is no code generation.

```mermaid
flowchart TB
  subgraph applayer[app/]
    boot[bootstrap.dart]
    router[router.dart<br/>redirects on auth state]
    shell[Bottom-nav shell]
  end

  subgraph feat[features/&lt;module&gt;/]
    screens[screens/]
    fproviders[providers/<br/>Notifier, AsyncNotifier, FutureProvider]
    fwidgets[widgets/]
  end

  subgraph core[core/]
    widgets[widgets/ Fx*]
    theme[theme/ tokens]
    repos[repositories/]
    net[network/ ApiClient - dio]
    models[models/]
    services[services/<br/>payment, push, location]
    storage[storage/<br/>secure tokens, prefs]
  end

  boot --> router --> screens
  screens --> fproviders
  screens --> fwidgets
  screens --> widgets
  fwidgets --> widgets
  widgets --> theme
  fproviders --> repos
  repos --> net
  repos --> models
  net --> storage
  fproviders --> services
```

| Layer | Responsibility |
|---|---|
| `screens/` | Layout and interaction. Watches providers, calls notifier methods. No HTTP |
| `providers/` | State and orchestration for one feature. Server cart, paged lists, checkout state |
| `repositories/` | One method per endpoint. Maps JSON to models. No UI, no state |
| `network/` | `ApiClient`: auth header, single-flight refresh, idempotency key, error mapping |
| `models/` | Immutable classes with defensive `fromJson` that never throws on a missing optional field |
| `services/` | Interfaces for platform capabilities, each with a safe default implementation |
| `widgets/` | The `Fx*` design-system widgets |

### Patterns worth knowing

- **Paged lists.** `PagedAsyncNotifier` holds a `Paginated<T>` and exposes `loadMore` and `refresh`. `FxPagedListView` triggers `loadMore` near the end of the list.
- **Server-owned carts.** Every cart mutation returns the whole cart from the server. On failure the last good cart stays on screen and the error is shown.
- **Four states.** `FxAsyncView` renders loading, error, empty and data for any `AsyncValue`.
- **Swappable services.** `PaymentGateway`, `NotificationService` and `LocationService` are provided through Riverpod. The defaults are an "unavailable" gateway and a no-op push service, so the app runs before those integrations exist. Overriding a provider in `bootstrap.dart` wires the real one.
- **Auth-driven routing.** The router listens to `authControllerProvider`. Signing out, an expired session, or an incomplete profile each cause a redirect; screens do not navigate on auth changes themselves.

---

## 6. Request lifecycle

The same behaviour is implemented twice: `http.ts` for web and `api_client.dart` for Flutter.

```mermaid
sequenceDiagram
  participant UI as Screen
  participant S as Query / Provider
  participant H as HTTP client
  participant A as API

  UI->>S: read or mutate
  S->>H: typed endpoint call
  H->>A: request + Bearer token<br/>+ Idempotency-Key if flagged
  alt 2xx
    A-->>H: JSON
    H-->>S: typed result
    S-->>UI: data
  else 401, first time
    A-->>H: 401
    H->>A: POST /auth/refresh (single flight)
    alt refreshed
      A-->>H: new session
      H->>A: retry original request once
      A-->>H: JSON
      H-->>S: typed result
    else refresh failed
      H-->>S: sign out, clear tokens
      S-->>UI: redirect to sign-in
    end
  else other error
    A-->>H: { code, message, details? }
    H-->>S: HttpError / ApiException
    S-->>UI: field errors, toast or error state
  end
```

Key points:

- **Single-flight refresh.** Concurrent 401s share one refresh call. A request is retried at most once.
- **Idempotency.** Calls that create money or bookings (create booking, checkout order, verify payment, payout actions) send an `Idempotency-Key`, so a retry after a timeout cannot create a duplicate.
- **One error shape.** `{ code, message, details }` where `details` maps field names to messages. Forms show `details` under the fields; everything else becomes a toast or an error state with retry.
- **Pagination.** List endpoints take `page`, `pageSize`, `sort`, `q` and return `{ items, page, pageSize, total }`.

---

## 7. Authentication and authorization

| Client | Sign-in | Session storage | Reason |
|---|---|---|---|
| Admin web | Email and password, optional MFA | `sessionStorage` | Staff sessions end with the tab |
| Customer web | Phone and OTP | `localStorage` | Customers stay signed in |
| Customer app | Phone and OTP | Platform secure storage | Keychain / Keystore |
| Technician app | Phone and OTP | Platform secure storage | Keychain / Keystore |

Sessions are an access token plus a refresh token.

### Permissions

Admin access is role-based. A permission is a string `module:action`.

- 16 modules: dashboard, bookings, customers, technicians, services, pricing, coupons, banners, payments, payouts, products, orders, reviews, reports, roles, settings.
- 6 actions: view, create, edit, delete, approve, export.
- 7 roles, each a set of permissions. The signed-in `AdminUser` carries its permission list.

```mermaid
flowchart LR
  user[AdminUser.permissions] --> nav[Sidebar hides<br/>modules without view]
  user --> route[RequirePermission<br/>shows Forbidden page]
  user --> action[Buttons hidden or disabled]
  user -. same strings .-> server[[Backend enforces<br/>on every request]]
```

The frontend checks are for usability only. The backend must enforce every permission; a hidden button is not a security control.

---

## 8. Domain invariants

These hold in every client. They are the reason several pieces of logic are deliberately absent from the frontends.

1. **Money is integer paise.** Formatting happens at the edge (`formatMoney`). No floating-point arithmetic on amounts.
2. **Totals come from the server.** Subtotal, tax, discount, delivery and total are rendered as returned. Clients do not recompute them, including after applying a coupon.
3. **Statuses are shared enums.** `UPPER_SNAKE` values, with label and colour defined once per platform.
4. **The server owns state transitions.** Clients offer an action only when the current status allows it, and the server decides.
5. **Payment status is trusted only from the backend.** A gateway success callback is followed by `POST /me/payments/verify`. If verification cannot run, the UI reports "pending", never "failed".
6. **Unknown values degrade safely.** An unrecognised status renders as neutral "Unknown" instead of crashing.

### Booking lifecycle

```mermaid
stateDiagram-v2
  [*] --> PENDING
  PENDING --> CONFIRMED
  CONFIRMED --> TECHNICIAN_ASSIGNED
  TECHNICIAN_ASSIGNED --> TECHNICIAN_ACCEPTED
  TECHNICIAN_ASSIGNED --> CONFIRMED: declined or timed out
  TECHNICIAN_ACCEPTED --> ON_THE_WAY
  ON_THE_WAY --> ARRIVED
  ARRIVED --> IN_PROGRESS: start OTP
  IN_PROGRESS --> COMPLETED

  PENDING --> CANCELLED
  CONFIRMED --> CANCELLED
  TECHNICIAN_ASSIGNED --> CANCELLED
  TECHNICIAN_ACCEPTED --> CANCELLED
  CANCELLED --> REFUND_PENDING: was paid online
  REFUND_PENDING --> REFUNDED
  COMPLETED --> [*]
  REFUNDED --> [*]
```

Customers can cancel up to `TECHNICIAN_ACCEPTED` and reschedule up to `TECHNICIAN_ASSIGNED`, each also limited by the server's `canCancelUntil` and `canRescheduleUntil`. The authoritative transition table, including admin overrides, is in `05-api-contract.md`.

### Shop order lifecycle

`PLACED → CONFIRMED → PACKED → SHIPPED → OUT_FOR_DELIVERY → DELIVERED`, with `CANCELLED` allowed until `PACKED`, and `RETURNED → REFUNDED` handled by admin.

---

## 9. Key flow: booking and payment

```mermaid
sequenceDiagram
  actor C as Customer
  participant App as Customer client
  participant API as API
  participant GW as Payment gateway

  C->>App: add services
  App->>API: POST /me/cart/items
  API-->>App: cart with breakdown
  C->>App: choose address, date, slot
  App->>API: GET slots
  App->>API: POST /me/cart/quote
  API-->>App: final price breakdown
  C->>App: confirm
  App->>API: POST /me/bookings (Idempotency-Key)
  API-->>App: booking (+ gateway order if online)
  alt pay after service
    App-->>C: booking confirmed
  else online payment
    App->>GW: open checkout
    GW-->>App: payment id, signature
    App->>API: POST /me/payments/verify (Idempotency-Key)
    API->>GW: verify
    API-->>App: PAID / FAILED / PENDING
    App-->>C: confirmed, or booking detail with retry
  end
```

The booking exists as soon as it is created. If payment is cancelled, fails or cannot be verified, the customer lands on the booking with a "pay now" action instead of losing the slot. How long an unpaid booking is held is decision D-18.

Dispatch after this point: an admin (or auto-assignment, decision D-10) assigns a technician; the technician app shows the job with a response countdown; accepting moves the booking forward and the customer client shows the technician, live ETA from a 15-second poll, and the start OTP.

---

## 10. Development mock, configuration and tests

### Mock API

```mermaid
flowchart LR
  app[Web app in dev] --> sw[MSW service worker]
  sw --> handlers[handlers/<br/>one file per module]
  handlers --> domain[domain/<br/>pricing, bookings, ledger, shop, auth rules]
  domain --> db[(In-memory db<br/>seeded, resettable)]
  tests[Vitest] --> node[msw/node setupServer]
  node --> handlers
```

The mock implements server rules as well as data: status transitions, price calculation, stock decrement, idempotency keys and per-role permissions. This lets the UI be exercised against realistic behaviour. It has one admin login per role for testing permission-dependent screens.

The mock runs only inside a browser or Node. **The Flutter apps cannot use it**; they run against `apps/api`. The web apps can use either: set `VITE_USE_MOCK_API=false` and the dev server proxies `/api` to the local API.

### Configuration

| App | Setting | Meaning |
|---|---|---|
| Web apps | `VITE_API_BASE_URL` | API base, default `/api/v1` |
| Web apps | `VITE_USE_MOCK_API` | `true` starts the mock in dev |
| Customer app | `--dart-define=API_BASE_URL` | API base, default emulator loopback |
| Technician app | `--dart-define=FIXIT_API_BASE_URL` | API base |
| Technician app | `FIXIT_SUPPORT_PHONE`, `FIXIT_SUPPORT_EMAIL` | Support contact shown in app |

No secrets belong in client configuration. Gateway keys reach the client per transaction from the API.

### Tests

| Layer | Tool | Covers |
|---|---|---|
| Web units | Vitest | zod schemas, formatters |
| Web components and pages | Vitest + Testing Library | Page states and flows, some against the mock handlers |
| Flutter units | `flutter test` | Model parsing, formatting, validators, link mapping |
| Flutter widgets | `flutter test` | Slot picker, payment picker, paged list, badges |
| Static checks | `tsc`, `flutter analyze` | Types and lints |

End-to-end tests and device runs are not in place yet. `06-testing.md` has the strategy and manual scripts.

---

## 11. Backend and deployment

The backend exists in `apps/api` as the modular monolith drawn below. Hosting, the production database service and every external provider are still open in `07-decisions-log.md`.

### What is built

| Concern | Implementation |
|---|---|
| Runtime | Node, TypeScript, Fastify 5, in the pnpm workspace so it shares the contract types |
| Database | PostgreSQL. Development and tests use PGlite, an embedded Postgres engine |
| Persistence | One row per aggregate: the API-shaped document in `jsonb` plus projected columns for filters, sorting and unique keys |
| Transactions | One per request, through a unit of work with optimistic row versions and automatic retry |
| Modules | One route file per endpoint group in `src/modules`, shared rules in `src/domain` |
| Auth | JWT access tokens, rotating hashed refresh tokens, scrypt passwords, hashed OTPs with attempt limits |
| Safety | Permission check on every admin route, audit log on admin changes, idempotency keys, rate limits on auth routes |
| Payments | Gateway interface with signature verification; a test gateway stands in for the real provider |
| Background work | In-process jobs for job-request expiry, refund settlement and cleanup |
| Tests | The real server driven through the typed client, plus a check that every contract endpoint has a route |

The aggregate-document storage was chosen so the rules already proven in the frontend mock could be ported without change. Reporting queries read projected columns and JSON fields in SQL. Tables that need relational reporting later can be normalised one at a time behind the store.

### Target deployment

```mermaid
flowchart TB
  subgraph edge[Edge]
    cdn[CDN<br/>admin and customer SPAs]
    gwy[API gateway / load balancer<br/>TLS, rate limits]
  end

  subgraph backend[Backend - modular monolith]
    auth[Auth<br/>OTP, admin login, tokens, RBAC]
    cat[Catalogue<br/>services, areas, slots, pricing]
    book[Bookings<br/>cart, quote, status machine]
    disp[Dispatch<br/>assignment, timeouts]
    payx[Payments<br/>gateway, refunds, verify]
    led[Ledger and payouts<br/>commission, earnings]
    shopx[Shop<br/>products, stock, orders]
    sup[Support<br/>tickets, reviews, complaints]
    rep[Reports and audit log]
    notif[Notifications<br/>push, SMS, in-app]
  end

  db[(Relational database)]
  cache[(Cache / queue)]
  obj[(Object storage<br/>signed URLs)]

  cdn --> gwy
  mobile[Mobile apps] --> gwy
  gwy --> backend
  backend --> db
  backend --> cache
  backend --> obj
  notif --> ext1[Push provider]
  notif --> ext2[SMS provider]
  payx --> ext3[Payment gateway]
  ext3 -. webhooks .-> payx
```

Why this shape:

- **Modular monolith first.** The modules match the endpoint groups in `endpoints.ts` and the 16 permission modules. One deployable unit keeps bookings, payments and ledger in one transaction boundary, which the idempotency and stock rules depend on. Modules can be split out later if load requires it.
- **Relational database.** Bookings, the ledger and status machines need constraints and transactions (D-01).
- **Background work.** Technician response timeouts, unpaid-booking expiry, payout batches and notification fan-out need a queue or scheduler.
- **Signed URLs.** KYC documents, job photos and invoices are private files. Clients upload and download through short-lived signed URLs, never public links.
- **Webhooks plus verify.** Gateway webhooks are the source of truth for payment state; the client-triggered verify call exists so the UI gets an immediate answer.
- **Static web hosting.** Both SPAs are static builds served from a CDN, with a rewrite of all paths to `index.html`.

### Backend obligations the frontends rely on

- Enforce every permission and every status transition server-side.
- Calculate all prices, taxes, discounts, delivery fees and commission.
- Honour `Idempotency-Key` on the flagged endpoints.
- Return errors as `{ code, message, details }` with field-level details for validation failures.
- Return `canCancelUntil` and `canRescheduleUntil` on bookings.
- Record an audit log entry for admin actions that change data.

---

## 12. Known gaps

| Gap | Effect | Where tracked |
|---|---|---|
| Backend not deployed | A container image (`deploy/api.Dockerfile`) and a first-start command (`pnpm --filter @fixit/api bootstrap`) exist and are exercised in CI, but no hosting or production database service has been chosen | D-01, D-03 |
| Backend limitations | Carried-over mock behaviours around payments, slots and payouts | `apps/api/README.md` |
| Mobile apps not run against the API | Both web apps now render their pages against the real server in `src/test/real-api.test.tsx` (the API runs as a child process via `@fixit/api/testing`). The Flutter apps have not been run against it | App READMEs |
| No Android or iOS project folders | Mobile apps compile but have not run on a device | App READMEs |
| Payment gateway and SMS not verified live | Razorpay and MSG91 adapters exist behind `PAYMENT_GATEWAY` / `SMS_PROVIDER` and are tested against recorded request shapes only; the mobile apps still ship with online methods disabled until a live test-mode run | D-02, D-04 |
| Push notifications not integrated | In-app notification list only | D-04 |
| No map SDK | ETA text instead of a live map | - |
| Types duplicated between TypeScript and Dart | Contract drift is possible | Section 2 |
| No end-to-end tests | CI (`.github/workflows/ci.yml`) runs typecheck, unit and integration tests, web builds and Flutter analyze/test/compile, but no browser or device flows | `06-testing.md` |
| Legal copy is placeholder | Must be replaced before launch | D-24 |

### Suggested order of work

1. Run the mobile apps against `apps/api` and fix what surfaces (the web apps are covered by their real-API tests).
2. Decide the open items in `apps/api/README.md`, starting with unpaid-booking expiry and refunds.
3. Integrate the payment gateway and push notifications behind the existing service interfaces.
4. Add browser and device end-to-end flows to CI.
5. Consider generating Dart models from the TypeScript contract or an OpenAPI file to remove the hand-mirroring.
