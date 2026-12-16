# FixiT documentation

Product, design and engineering docs for the FixiT home-services marketplace frontends (Admin web, Customer web, Customer app, Technician app). The backend does not exist yet; the API contract is a proposal.

| Doc | What it covers |
|---|---|
| [00-engineering-brief.md](./00-engineering-brief.md) | The rulebook: stack, brand tokens, UX rules, engineering rules, definition of done. Read first. |
| [01-sitemap.md](./01-sitemap.md) | Every route/screen in the four apps with purpose, access (role/permission) and entry points. |
| [02-user-flows.md](./02-user-flows.md) | Step-by-step flows with decision points and failure branches (login, booking, cancel/reschedule, KYC, dispatch, job execution, payouts, orders, refunds). |
| [03-design-system.md](./03-design-system.md) | Token layers with actual values, typography, spacing, radius, elevation, motion, icons, component inventory, status colours, a11y, breakpoints, Flutter parity. |
| [04-ui-specifications.md](./04-ui-specifications.md) | Screen-by-screen UI spec: regions, components, endpoints, states, validations, actions, permissions, responsive behaviour. |
| [05-api-contract.md](./05-api-contract.md) | Human-readable REST contract (proposed): endpoints by module, errors, idempotency, pagination, status machines, open questions for backend. |
| [06-testing.md](./06-testing.md) | Test strategy, per-app checklists, UAT scripts, WCAG 2.1 AA checklist, responsive matrix, performance budget, security checks, release checklist. |
| [07-decisions-log.md](./07-decisions-log.md) | Open business/technical decisions with options, recommendations and owners. |
| [08-architecture.md](./08-architecture.md) | System context, package dependencies, web and mobile app layers, request lifecycle, auth and permissions, domain invariants, key flows, proposed backend shape, known gaps. |

## How to run

Prerequisites: Node 20+, pnpm 10 (`packageManager` is pinned in the root `package.json`), Flutter stable for the mobile apps.

Root scripts (`package.json`):

| Command | Does |
|---|---|
| `pnpm install` | Install all workspaces |
| `pnpm dev:admin` | Admin web on http://localhost:5174 |
| `pnpm dev:customer` | Customer web on http://localhost:5173 |
| `pnpm build` | Build every app under `apps/**` |
| `pnpm typecheck` | `tsc` across all packages and apps |
| `pnpm lint` | ESLint across workspaces |
| `pnpm test` | Vitest across workspaces |

Per-app scripts (`apps/admin-web/package.json`, `apps/customer-web/package.json`): `dev`, `build`, `preview`, `typecheck`, `test`, `lint`.

Mock API: set `VITE_USE_MOCK_API=true` to run the web apps against the in-browser MSW mock. Credentials and behaviour are documented in `packages/api-client/src/mock/README.md` (`mockCredentials` export). The mock is never included in production builds.

Flutter apps (`apps/customer-app`, `apps/provider-app`): `flutter pub get`, `flutter run`; point `API_BASE_URL` at the mock-backed dev server or the backend once available. See each app's README when present.

## Keeping docs current
- Contract change -> edit `packages/api-client/src/endpoints.ts` and `05-api-contract.md` together.
- Token change -> edit `packages/design-tokens/src/tokens.css` and `03-design-system.md` together.
- New screen -> add to `01-sitemap.md` and `04-ui-specifications.md`; add tests per `06-testing.md`.
- New policy question -> add a row to `07-decisions-log.md`; never hard-code a value.
