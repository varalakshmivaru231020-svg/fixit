# FixiT testing strategy

Applies to `apps/admin-web`, `apps/customer-web` (Vitest + Testing Library, MSW mock from `@fixit/api-client/mock`), the two Flutter apps (`flutter_test`, `integration_test`) and `apps/api` (Vitest driving the real server through the typed client). Most web page tests run against the mock, which implements the contract's status machines, idempotency and price calculation. Each web app also has `src/test/real-api.test.tsx`, which starts the real API as a child process (`@fixit/api/testing`, in-memory PostgreSQL with the demo seed) and renders the main pages against it, so drift between the pages, the contract and the server fails CI.

## 1. Test pyramid and ownership

| Layer | Web tooling | Flutter tooling | Scope | Gate |
|---|---|---|---|---|
| Unit | Vitest | `flutter_test` | helpers (`formatMoney`, `statusMeta`, `customerActions`, zod schemas, auth store, query key builders) | PR |
| Component | Testing Library + jsdom | widget tests | each `@fixit/ui` component: variants, states, a11y attributes | PR |
| Page / integration | Testing Library + MSW handlers (`setupServer(...handlers)`) | widget tests with mocked `Api` | each page in loading, empty, data, error; forms; mutations invalidate and toast | PR |
| Critical flow | Vitest + MSW, full router | `integration_test` on emulator | checkout, assignment, payout approval, job execution, KYC review | PR (web), nightly (Flutter) |
| Manual UAT | Scripts in section 4 | same | per release candidate on real devices | Release |
| Accessibility | `vitest-axe` on page renders + manual | Flutter semantics debugger + TalkBack/VoiceOver | section 5 | PR + release |
| Visual / responsive | manual matrix (section 6); optional Playwright screenshots later | device matrix | Release |

Minimums from the engineering brief: one render test per page (loading, empty, data), one test per form validation, one per critical flow.

## 2. Unit and component checklists

### 2.1 `@fixit/ui`
- Button: each variant renders; `loading` sets `aria-busy`, disables click, shows spinner; `IconButton` requires `label` and exposes `aria-label`.
- Input/Textarea/Select: `invalid` sets `aria-invalid`; `FormField` links label (`htmlFor`), hint and error via `aria-describedby`; error text present in DOM.
- Checkbox/Switch/RadioGroup: keyboard toggling, `disabled`, labels associated.
- StatusBadge: every status in `BOOKING_STATUSES`, `PAYMENT_STATUSES`, `KYC_STATUSES`, `PAYOUT_STATUSES`, `ORDER_STATUSES` resolves in `statusMeta` (snapshot test fails when a new status lacks a label); unknown status falls back to neutral.
- Modal/ConfirmDialog/Drawer: focus trap, Escape closes unless `locked`, focus returns to trigger, `role="dialog"` with `aria-labelledby`.
- DataTable: loading rows, error with retry, empty slot, sort callbacks, selectable with header checkbox, `mobileCard` renders under 768px (mock `matchMedia`).
- Pagination: disabled at bounds, correct page math.
- Tabs/Menu/Tooltip: keyboard navigation (arrow keys, Enter, Escape).
- Toast: `role="status"`, auto dismiss, stack order.
- Helpers: `formatMoney(123456)` = `₹1,235` (rounded), with decimals `₹1,234.56`; `maskPhone`; `initials`; `formatRelative` boundaries.

### 2.2 Schemas (zod)
One test per schema with valid input, each invalid field, and boundary values (phone 10 digits starting 6-9, pincode 6, IFSC pattern, rupee-to-paise conversion exactness, date ranges `validTo > validFrom`, `operatingHours.end > start`).

### 2.3 Auth store and http
- 401 triggers a single refresh for concurrent requests, then retry; failed refresh calls `onUnauthorized` and clears session.
- `Idempotency-Key` header present only on `idempotent` calls and stable across retry of the same action.
- Route guard redirects to `/login?next=<encoded path>` and returns after login.
- Admin `can()` hides UI and router guard blocks route for missing permission.

## 3. Page integration checklist (per app)

For every route in `docs/01-sitemap.md`:
- [ ] Loading renders skeletons (no spinner for content).
- [ ] Empty renders `EmptyState` with the documented copy and action.
- [ ] Error renders `ErrorState`; retry refetches.
- [ ] Data renders key fields through `formatMoney` / `formatDate*` / `StatusBadge`.
- [ ] Filters round-trip to the URL query string and restore on reload.
- [ ] Each action calls the documented endpoint with the documented payload (assert via MSW request spy) and invalidates the right query keys.
- [ ] 409/422 responses render inline/InlineAlert messages from the server `message`/`details`.
- [ ] Destructive actions require `ConfirmDialog`.
- [ ] Permission-gated buttons are absent for users without the permission (admin).

## 4. Manual UAT scripts

Run against the mock (`VITE_USE_MOCK_API=true`) using `mockCredentials` (admin email/password, customer phone, technician phone, fixed OTP). Record pass/fail per step. Expected results come from `docs/02-user-flows.md`.

### UAT-01 Customer OTP login
| Step | Action | Expected |
|---|---|---|
| 1 | Open `/bookings` logged out | Redirect to `/login?next=/bookings` |
| 2 | Enter 9-digit phone | Inline error, Send disabled |
| 3 | Enter valid phone, Send | OTP step, resend countdown shown |
| 4 | Enter wrong OTP | Inline error, boxes cleared, focus on first box |
| 5 | Enter correct OTP | Redirect to `/bookings`; account avatar in nav |
| 6 | Reload | Session persists; no login prompt |

### UAT-02 Service booking (online payment)
| Step | Action | Expected |
|---|---|---|
| 1 | Add service with an option to cart | Toast "Added to cart", cart badge 1 |
| 2 | Apply invalid coupon | Inline error, totals unchanged |
| 3 | Apply valid coupon | Discount row appears, `couponMessage` shown |
| 4 | Checkout: pick non-serviceable address | Warning alert, Next disabled |
| 5 | Pick serviceable address, choose date with no slots | Empty "No slots on this day" |
| 6 | Choose slot, UPI, Review | Server breakdown matches cart; consent required |
| 7 | Confirm; simulate gateway failure | Confirm page "Payment pending" + Retry |
| 8 | Retry; simulate success | Status PAID, booking visible in Upcoming |
| 9 | Confirm with a slot the mock marks taken | 409 handling: back to Slot step, slot disabled |

### UAT-03 Pay after service booking
Confirm with PAY_AFTER_SERVICE -> booking CONFIRMED, payment badge "Pay after service", no gateway opened.

### UAT-04 Cancel and reschedule
| Step | Action | Expected |
|---|---|---|
| 1 | Open upcoming booking | Cancel/Reschedule visible, deadline copy from `canCancelUntil` |
| 2 | Reschedule to another slot | Slot updated, timeline event, toast |
| 3 | Exceed reschedule limit (mock) | Alert "reschedule limit" |
| 4 | Cancel with reason | Status CANCELLED; if paid, REFUND_PENDING then REFUNDED |
| 5 | Try cancel on ON_THE_WAY booking | Button absent; direct API returns 409 handled |

### UAT-05 Technician onboarding and KYC
| Step | Action | Expected |
|---|---|---|
| 1 | New technician OTP login | Lands on registration step 1 |
| 2 | Skip required field, Next | Inline error, step blocked |
| 3 | Complete wizard | Profile created, KYC screen |
| 4 | Upload required docs + bank, Submit | Verification screen "Under review" |
| 5 | Admin rejects PAN with note | Technician sees reason and PAN tile "Re-upload" |
| 6 | Re-upload, resubmit | Status SUBMITTED again |
| 7 | Admin approves | Technician app opens Dashboard; online toggle enabled |

### UAT-06 Dispatch
| Step | Action | Expected |
|---|---|---|
| 1 | Admin opens unassigned booking, Suggest | Ranked list with reasons/conflicts |
| 2 | Assign technician with conflict | Confirm dialog, then TECHNICIAN_ASSIGNED |
| 3 | Technician declines | Booking back to CONFIRMED, timeline REASSIGNED, reason logged |
| 4 | Assign again, let request time out | Card disappears at `expiresAt`; booking unassigned |
| 5 | Assign, technician accepts | TECHNICIAN_ACCEPTED; job appears in Today |
| 6 | Board drag assign | Same result as 5 |

### UAT-07 Job execution
| Step | Action | Expected |
|---|---|---|
| 1 | Tap "Start journey" | ON_THE_WAY; customer sees map/ETA |
| 2 | Tap "Arrived" | ARRIVED; customer sees OTP |
| 3 | Wrong OTP | Error, stays ARRIVED |
| 4 | Correct OTP | IN_PROGRESS; checklist and photos enabled |
| 5 | Mark complete with required checklist item undone | Blocked with hint / 409 message |
| 6 | Add extra work | Customer approval card; technician "Awaiting approval" |
| 7 | Customer approves | Total updates server-side; technician can complete |
| 8 | Complete, collect CASH | COMPLETED, PAID; earnings card shows commission snapshot |
| 9 | Call ON_THE_WAY again via API | 409 INVALID_TRANSITION, UI refetches |

### UAT-08 Payout
| Step | Action | Expected |
|---|---|---|
| 1 | Technician with available < min | Request disabled with hint |
| 2 | Request valid amount | PENDING; available reduced; ledger PAYOUT entry |
| 3 | Request again | Blocked (payout in progress) |
| 4 | Finance rejects with reason | REJECTED; balance restored; reason visible |
| 5 | Request, Finance approves, Mark paid with UTR | APPROVED -> PAID; reference shown |
| 6 | Finance adjustment -500 | ADJUSTMENT entry, balance updated, audit log row |

### UAT-09 Product order
| Step | Action | Expected |
|---|---|---|
| 1 | Add product qty > stock | Qty capped, alert |
| 2 | Checkout, mock stock race | 409 OUT_OF_STOCK, line highlighted |
| 3 | Place order, pay | PLACED, stock decremented in admin |
| 4 | Customer cancels | CANCELLED, stock restored, refund pending |
| 5 | Admin progresses to SHIPPED without tracking | 422; with tracking -> SHIPPED |
| 6 | Admin DELIVERED | Timeline complete; customer can view invoice |

### UAT-10 Admin refund
| Step | Action | Expected |
|---|---|---|
| 1 | Refund more than paid | Inline error |
| 2 | Gateway refund full | Transaction REFUND, booking REFUND_PENDING, then REFUNDED |
| 3 | Manual refund without reference | Validation error |
| 4 | Retry same refund (double click) | Single transaction (idempotency) |
| 5 | Check audit log | Refund entry with actor |

### UAT-11 Admin access control
Log in as each role; verify sidebar shows only permitted modules; direct URL to a forbidden module shows "no access"; API 403 handled.

### UAT-12 Settings propagation
Change `freeCancellationHours`, `payAfterServiceEnabled`, `autoAssign`; verify customer checkout and booking detail reflect new values after reload (no hard-coded policy).

## 5. Accessibility checklist (WCAG 2.1 AA)

- [ ] 1.1.1 Images have meaningful `alt` or `alt=""`; icons decorative or labelled.
- [ ] 1.3.1 Headings hierarchical; tables have `caption`/headers; form fields have programmatic labels.
- [ ] 1.4.1 Status never conveyed by colour alone (badge label present).
- [ ] 1.4.3 Text contrast >= 4.5:1 (check amber-on-white never used for text; `on-accent` navy on amber ok).
- [ ] 1.4.4 Zoom 200% without loss; 1.4.10 reflow at 320px CSS width.
- [ ] 1.4.11 Non-text contrast >= 3:1 (input borders gray-300 on white = 1.5:1 fails -> rely on focus ring and label; raise to gray-400 if audit flags).
- [ ] 2.1.1 All actions keyboard reachable (board drag has menu alternative; star picker arrows).
- [ ] 2.1.2 No focus traps outside dialogs.
- [ ] 2.2.1 Countdown timers (OTP, job request) are informational; expiry does not log the user out silently.
- [ ] 2.4.3 Focus order logical; 2.4.7 focus visible (`shadow-focus`).
- [ ] 2.5.5 Targets >= 44x44 on mobile.
- [ ] 3.3.1/3.3.3 Errors identified and suggestions given inline; 3.3.4 confirm before destructive/financial actions.
- [ ] 4.1.2 Custom controls expose name/role/state (Radix primitives); 4.1.3 toasts/alerts announced.
- [ ] Reduced motion honoured (web tokens; Flutter `disableAnimations`).
- [ ] Screen reader pass: NVDA + Chrome, VoiceOver + Safari (web); TalkBack, VoiceOver (apps) on checkout, job execution, KYC.

## 6. Responsive and device matrix

| Width / device | Admin | Customer web | Customer app | Technician app |
|---|---|---|---|---|
| 375 (iPhone SE/13 mini class) | Drawer sidebar; tables as cards; board as list | Bottom nav; sticky CTA; filters in bottom drawer | Primary target | Primary target |
| 768 (iPad portrait) | Collapsed sidebar; tables | Two-column cards | Tablet layout check | Tablet layout check |
| 1024 (iPad landscape / small laptop) | Expanded sidebar; 2-pane details | Sidebar filters | - | - |
| 1440 | Full dashboard 4-col KPIs | Container 1280 | - | - |
| Android | Chrome 2 latest | Chrome 2 latest | Android 10+ (API 29), 3 OEM devices incl. one low-end | Same, plus background location behaviour |
| iOS | Safari 2 latest | Safari 2 latest | iOS 15+ | iOS 15+ |

Checks at each width: no horizontal scroll, no clipped text, images reserve space (no CLS), modals fit viewport, keyboards do not hide inputs (mobile).

## 7. Performance budget

| Metric | Admin | Customer web | Apps |
|---|---|---|---|
| Initial JS (gzip) | <= 250 KB shell; routes lazy | <= 180 KB shell | App size growth tracked per release |
| LCP (4G, mid device) | <= 2.5 s | <= 2.0 s | First frame <= 1.5 s cold |
| CLS | < 0.1 | < 0.1 | No layout jumps on image load |
| INP | < 200 ms | < 200 ms | 60 fps lists (no jank in profiler) |
| API | Lists paginated (<= 50 rows); polling intervals: tracking 15 s, requests 10 s, dashboard 30 s, stop when hidden | | |
| Images | Lazy below fold, width-sized, webp when backend provides | | Cached with disk cache; compressed uploads <= 2 MB |
| Charts | recharts only in admin; code-split | - | - |

Measure with Lighthouse CI on `/`, `/services`, `/bookings/:id` (customer) and `/`, `/bookings`, `/scheduling` (admin) per release.

## 8. Frontend security checks

- [ ] No secrets in bundles: `grep` build output for `key`, `secret`, gateway keys; only the public gateway `key` returned per order is used at runtime.
- [ ] Mock worker and `mockCredentials` excluded from production builds (`import.meta.env.DEV` guard; verify `dist` has no `msw`).
- [ ] Token storage: access token in memory; refresh token per backend decision (httpOnly cookie preferred; if not, secure storage on mobile, never `localStorage` for refresh tokens on web without accepting the XSS trade-off documented in 07).
- [ ] Logout clears tokens, query cache, and local cart drafts.
- [ ] All input validated with zod before send; server messages rendered as text (no `dangerouslySetInnerHTML`; legal markdown sanitised).
- [ ] Signed URLs (KYC docs, invoices, statements) opened in new tab and never persisted.
- [ ] Phone numbers masked in lists (`maskPhone`); full number only on detail with permission.
- [ ] Route guards + `can()` mirror backend permissions; UI hiding is not treated as security.
- [ ] Idempotency keys are UUIDs, not derived from user data.
- [ ] Mobile: certificate pinning decision recorded (07); screenshots disabled on OTP and bank screens (Android `FLAG_SECURE`) where feasible; clipboard cleared after OTP paste.
- [ ] Dependency audit (`pnpm audit`, `flutter pub outdated`) clean of high severity.
- [ ] CSP and HTTPS enforced at hosting (hosting decision open).

## 9. Release checklist

- [ ] `pnpm typecheck`, `pnpm lint`, `pnpm test` green; `flutter analyze`, `flutter test` green.
- [ ] Definition of done met for every screen touched (brief section 5).
- [ ] UAT scripts 01-12 executed on the release candidate; defects triaged.
- [ ] Accessibility checklist run on changed screens.
- [ ] Responsive matrix run at 375/768/1024/1440 and on one Android + one iOS device.
- [ ] Lighthouse budgets met.
- [ ] Security checks (section 8) signed off; production build contains no mock.
- [ ] `docs/05-api-contract.md` "Added by frontend" section empty or acknowledged by backend.
- [ ] Changelog and version bump; app store metadata/screenshots updated (apps).
- [ ] Rollback plan: previous web build retained; staged rollout for apps.
