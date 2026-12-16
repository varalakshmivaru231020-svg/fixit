# FixiT frontend engineering brief

This is the single rulebook for everyone building FixiT frontends (React web apps and Flutter mobile apps). Read it before writing a screen.

## 1. What exists

| Path | Purpose |
|---|---|
| `packages/design-tokens` | Source of truth for colour, type, spacing, radius, shadow, motion. `tokens.css` (CSS variables), `theme.css` (Tailwind v4 bridge + base reset), `index.ts` (JS tokens). |
| `packages/ui` | Shared React component library (`@fixit/ui`). Button, IconButton, Input, Textarea, NativeSelect, Select, FormField, Checkbox, Switch, RadioGroup, Badge, StatusBadge, Card, CardHeader, SectionHeading, Stat, Skeleton*, EmptyState, ErrorState, InlineAlert, Avatar, Modal, ConfirmDialog, Drawer, Tabs, Menu, Tooltip, ToastProvider/useToast, DataTable, Pagination, Breadcrumbs, SearchInput, Rating, StarPicker, Divider, KeyValue, Timeline, Stepper, Logo. Helpers: `cn`, `formatMoney` (paise in), `formatDate*`, `statusMeta`, `customerActions`. |
| `packages/api-client` | `types.ts` (domain models), `http.ts` (fetch wrapper with bearer auth, refresh, idempotency), `endpoints.ts` (the full REST contract as typed functions), `mock/` (dev-only in-browser mock implementing the contract). |
| `apps/admin-web` | React 19 + Vite 6 + TypeScript strict + Tailwind v4 + react-router 7 + TanStack Query 5 + react-hook-form + zod + recharts. Port 5174. |
| `apps/customer-web` | Same stack minus recharts. Port 5173. |
| `apps/customer-app`, `apps/provider-app` | Flutter. |

No backend exists. `packages/api-client/src/endpoints.ts` is the **proposed** contract. Do not add endpoints outside it; if a screen needs one, add it to `endpoints.ts` AND to `docs/05-api-contract.md` under "Added by frontend, pending approval".

## 2. Brand and design system

- Primary Deep Blue `--color-primary`, interactive Bright Blue `--color-secondary`, accent Amber `--color-accent` (CTAs that must pop: Book now, Accept job, Withdraw), text Dark Navy `--color-text`, background light grey `--color-bg`, cards white `--color-surface`.
- Type: Plus Jakarta Sans for headings (`font-display`), Inter for body (`font-body`). Body is 16px, never under 12px anywhere, captions 12px only.
- Spacing is a 4px scale. Radius: inputs/buttons 10px, cards 14px, modals 20px, sheets 28px.
- Use Tailwind utilities mapped to tokens: `bg-primary`, `text-muted`, `border-border`, `bg-surface-sunken`, `rounded-[var(--radius-lg)]`, `shadow-md`, etc. **Never write a raw hex colour in a component.** Status colours come from `StatusBadge`/`statusMeta`, chart colours from `chartPalette` in design-tokens.
- Icons: lucide-react on web, `lucide_icons` on Flutter. No emoji as icons.
- Motion: 120 to 280ms, `--ease-standard`; respect `prefers-reduced-motion`. Animate opacity/transform only.

## 3. UX rules (from UI/UX Pro Max, priority order)

1. Accessibility: 4.5:1 text contrast, visible focus ring (never remove), every icon-only control has `aria-label`, forms use `FormField` so labels are visible and errors are announced.
2. Touch: every tappable thing is at least 44x44px with 8px gaps. Buttons show `loading` while a mutation runs; disable double submit.
3. Performance: paginate lists, lazy-load route chunks (`React.lazy`), reserve image space (aspect ratio boxes) to keep CLS low, `loading="lazy"` on below-fold images.
4. Layout: mobile-first. Breakpoints 640/768/1024/1280. No horizontal scroll on 375px. Tables use `DataTable` which switches to cards below 768px.
5. Forms: visible label, hint text, inline error below field, validation with zod on blur/submit, success toast after submit, destructive actions go through `ConfirmDialog`.
6. Every screen implements the four states: loading (skeleton, not spinner, for content), empty (`EmptyState` with a next action), error (`ErrorState` with retry), success (toast or inline confirmation).
7. Navigation: admin sidebar (collapsible, 256px / 72px), customer top nav (sticky) + mobile bottom nav (max 5 items), predictable back behaviour, deep-linkable routes with filters in the URL query string.
8. Money: API amounts are integer paise. Always render through `formatMoney`. Never compute totals client-side; show the server `PriceBreakdown`.
9. Copy: sentence case, plain language, specific empty states ("No bookings yet. Book your first service." not "No data").

## 4. Engineering rules

- Strict TypeScript. No `any`. Components are function components with explicit prop interfaces.
- Data: TanStack Query. Query keys are arrays namespaced by module, e.g. `['admin','bookings', params]`. Mutations invalidate affected keys and show a toast on success and error.
- Forms: react-hook-form + zod schemas colocated in `schemas.ts` per feature.
- Folder shape per app: `src/app` (router, providers, layout), `src/features/<module>` (pages, components, hooks, schemas), `src/lib` (api, auth, utils), `src/components` (app-specific shared bits).
- Auth: web apps read `useAuth()` from `src/lib/auth-store.ts`. Admin enforces permissions with `can('bookings:edit')` in UI AND the router guard; backend remains the authority.
- Route guard: unauthenticated users are redirected to login with `?next=`.
- Dev mock: when `VITE_USE_MOCK_API=true`, `main.tsx` awaits `startMockWorker()` from `@fixit/api-client/mock` before rendering. Mock credentials are exported from the same module (`mockCredentials`). Never ship the mock in production builds (guard with `import.meta.env.DEV`).
- Tests: Vitest + Testing Library. At minimum: one render test per page (loading, empty, data), one test per form validation, one for each critical flow (booking checkout, assignment, payout approval).
- Do not invent business policies (cancellation fee, commission %, slot capacity). Read them from `AppSettings` / server responses and show what the server returns.

## 5. Definition of done for a screen

- [ ] Renders at 375, 768, 1024, 1440 without overflow
- [ ] Loading, empty, error, success states present
- [ ] Every button and link does something real against the API layer
- [ ] Keyboard reachable, focus visible, labels and aria present
- [ ] Zod validation with inline errors
- [ ] Typecheck and tests pass
