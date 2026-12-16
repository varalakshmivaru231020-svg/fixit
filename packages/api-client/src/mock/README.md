# Mock API (development only)

In-browser implementation of `endpoints.ts` using MSW so the frontends can be built and tested before the backend exists.

Exports from `@fixit/api-client/mock`:

- `startMockWorker(): Promise<void>` — starts the MSW browser worker (`/mockServiceWorker.js` must exist in the app's `public/`).
- `handlers` — MSW request handlers for Node tests (`setupServer(...handlers)`).
- `db` — in-memory seed database (reset with `db.reset()`).
- `mockCredentials` — `{ admin: { email, password }, customerPhone, technicianPhone, otp }` (`admin@fixit.in` / `Admin@123`, OTP `123456`).
- `mockUsers` — one admin login per `AdminRole` (`<role_lowercase>@fixit.in`, same password) with that role's permission set, e.g. `mockUsers.FINANCE_MANAGER.email`.
- `setLatency(min, max)` — override the simulated 150–400 ms latency (use `setLatency(0, 0)` in tests).

Bearer tokens are `mock.<admin|customer|technician>.<id>`. Handlers match `*/api/v1/...` on any origin, so the same `handlers` work in the browser worker and in `setupServer` from `msw/node`.

Rules: server-side rules live here too (status transitions, price calculation, stock decrement, idempotency keys), so the UI is exercised against realistic behaviour. Seed data is Bengaluru-based and matches the proposal mockups (Sudhama Nagar, Jayanagar, BTM Layout, Koramangala).
