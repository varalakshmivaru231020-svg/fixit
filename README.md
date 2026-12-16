# FixiT — frontend monorepo

Multi-service home booking platform: customer app, technician app, customer website and admin panel sharing one design system and one API contract.

> `packages/api-client/src/endpoints.ts` is the REST contract. `apps/api` implements it. `packages/api-client/src/mock` is a browser-only mock of the same contract for frontend development.

## Layout

```
apps/
  admin-web/        React 19 + Vite + TS — admin panel (port 5174)
  customer-web/     React 19 + Vite + TS — customer website (port 5173)
  customer-app/     Flutter — customer mobile app
  provider-app/     Flutter — technician mobile app
  api/              Node + Fastify REST API on PostgreSQL (port 3000)
packages/
  design-tokens/    CSS variables, Tailwind v4 theme bridge, JS tokens
  ui/               Shared React component library (@fixit/ui)
  api-client/       Domain types, HTTP client, endpoint contract, dev mock
docs/               Sitemap, user flows, design system, UI specs, API contract, testing, decisions
```

## Run

```bash
pnpm install
pnpm dev:admin       # http://localhost:5174  (mock login: admin@fixit.in / Admin@123)
pnpm dev:customer    # http://localhost:5173  (mock OTP: 123456)
pnpm dev:api         # http://localhost:3000/api/v1  (same logins; see apps/api/README.md)
pnpm typecheck
pnpm test
pnpm build
```

Mock mode is controlled by `VITE_USE_MOCK_API` in each app's `.env.development`. Set `VITE_USE_MOCK_API=false` to use the local API through the dev proxy, or set `VITE_API_BASE_URL` to a deployed backend.

Flutter apps: see `apps/customer-app/README.md` and `apps/provider-app/README.md`.

## Rules

Read `docs/00-engineering-brief.md` before contributing. `docs/08-architecture.md` explains how the apps and packages fit together. Tokens only (no raw colours), shared components, four states per screen, server-calculated money, backend-enforced permissions.
