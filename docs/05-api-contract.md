# FixiT API contract (v1)

> **PROPOSED by frontend team; requires backend sign-off.** Source: `packages/api-client/src/endpoints.ts` and `types.ts`. Any change is made there first and mirrored here. Endpoints added after sign-off go under "Added by frontend, pending approval" at the end.

## 1. Conventions

| Topic | Rule |
|---|---|
| Base path | `/api/v1` |
| Auth | `Authorization: Bearer <accessToken>`. On 401 the client calls `POST /auth/refresh` once (single in-flight refresh), retries, then signs out. |
| Audience | OTP endpoints take `audience: CUSTOMER | TECHNICIAN`; a token is scoped to one audience. Admin uses email/password (+ optional MFA). |
| Content | JSON UTF-8; uploads are `multipart/form-data`. |
| Ids | Opaque strings. Never parsed client-side. |
| Money | Integer paise (`Paise`). No floats. Currency INR. |
| Dates | ISO-8601 UTC strings (`2026-12-10T09:30:00Z`). Date-only params (`date`, `from`, `to`, `month`) are `YYYY-MM-DD` / `YYYY-MM`, interpreted in `AppSettings.business.timezone`. |
| Pagination | List endpoints accept `page` (1-based), `pageSize` (default 20, max 100), `sort` (`field:asc|desc`), `q` (free text), plus typed filters. Response: `{ items, page, pageSize, total }`. |
| Idempotency | Mutations marked *idempotent* send `Idempotency-Key: <uuid>` (generated per user action, reused on retry). Server stores the key for >= 24h and returns the original response for a replay; a different body with the same key returns 422 `IDEMPOTENCY_MISMATCH`. |
| Errors | Body `{ code, message, details? }` where `details` maps field -> messages for 422. `message` is safe to display. |
| Status machines | Server is the only authority; clients render the next allowed action from the current status and handle 409 `INVALID_TRANSITION` by refetching. |
| Secrets | Integration secrets are write-only; read endpoints return `configured: boolean` only. |
| Rate limits | OTP request: server-defined per phone; response includes `resendAfterSeconds`. 429 includes `Retry-After`. |

### 1.1 Error codes

| HTTP | code | Meaning / client behaviour |
|---|---|---|
| 400 | `BAD_REQUEST` | Malformed request; developer error |
| 401 | `UNAUTHORIZED` | Missing/expired token -> refresh -> login |
| 403 | `FORBIDDEN` | Role/permission or ownership failure -> show "You don't have access" |
| 404 | `NOT_FOUND` | Entity missing -> ErrorState with back link |
| 409 | `INVALID_TRANSITION` | Status machine violation -> refetch entity |
| 409 | `TECHNICIAN_BUSY` | Assign conflicts with another job -> refresh suggestions |
| 409 | `SLOT_UNAVAILABLE` | Slot filled -> refresh slots |
| 409 | `OUT_OF_STOCK` | `details { productId: ["available: n"] }` -> adjust cart |
| 409 | `DUPLICATE` | Unique field clash (phone, email, coupon code, pincode in another area) -> inline field error |
| 409 | `REQUEST_EXPIRED` | Job request expired/reassigned |
| 409 | `PAYOUT_IN_PROGRESS`, `REFUND_IN_PROGRESS`, `RESCHEDULE_LIMIT`, `CHECKLIST_INCOMPLETE`, `EXTRA_WORK_PENDING` | Domain conflicts; message shown inline |
| 410 | `OTP_EXPIRED` | Resend |
| 413 / 415 | `FILE_TOO_LARGE` / `UNSUPPORTED_MEDIA` | Upload rejected |
| 422 | `VALIDATION_ERROR` | `details` per field; also used for invalid OTP, invalid coupon (`COUPON_INVALID` as code variant acceptable) |
| 423 | `ACCOUNT_LOCKED` | Admin login lockout |
| 429 | `RATE_LIMITED` | Back off per `Retry-After` |
| 502 | `GATEWAY_ERROR` | Payment/SMS provider failure; retry safe when idempotent |

## 2. Auth

| Method | Path | Auth | Request | Response |
|---|---|---|---|---|
| POST | `/auth/otp/request` | public | `{ phone, audience }` | `{ requestId, resendAfterSeconds, expiresInSeconds }` |
| POST | `/auth/otp/verify` | public | `{ requestId, otp }` | `{ session: Session, isNewUser }` |
| POST | `/auth/refresh` | public | `{ refreshToken }` | `Session` |
| POST | `/auth/logout` | any | - | 204 |
| POST | `/auth/admin/login` | public | `{ email, password, mfaCode? }` | `{ session, user: AdminUser, mfaRequired? }` (when `mfaRequired` true, session is absent) |
| POST | `/auth/admin/forgot-password` | public | `{ email }` | 204 always |
| POST | `/auth/admin/reset-password` | public | `{ token, password }` | 204 |
| GET | `/auth/me` | any | - | `Customer | AdminUser | Technician` by audience |
| POST | `/auth/devices` | customer, technician | `{ fcmToken, platform }` | 204 |

Errors: 422 invalid phone/OTP; 410 expired OTP; 429; 401 bad admin credentials; 423 locked.

## 3. Public catalogue

| Method | Path | Auth | Request | Response |
|---|---|---|---|---|
| GET | `/catalogue/categories` | public | - | `ServiceCategory[]` (active only, ordered) |
| GET | `/catalogue/categories/:idOrSlug` | public | `areaId?` | `CategoryDetail`: `{ category (content fields filled with defaults), services (popular first), rating, ratingCount, completedCount, related: ServiceCategory[] }`. 404 for inactive or unknown |
| GET | `/catalogue/services` | public | `page,pageSize,q,categoryId?,areaId?,minPrice?,maxPrice?,sort?=popular|price_asc|price_desc|rating|newest` | `Paginated<Service>` |
| GET | `/catalogue/services/:idOrSlug` | public | - | `Service` |
| GET | `/catalogue/featured` | public | `areaId?` | `{ popular, recommended, recent: Service[], newest?: Service[], categories?: FeaturedCategory[] }` (`FeaturedCategory = { category, rating, minPrice, maxPrice }`) |

`ServiceCategory` carries optional page content: `highlights: string[]` (max 6), `process: { title, body }[]` (max 8), `faqs: { q, a }[]` (max 12), `warrantyNote`. Admins edit them through the category endpoints; empty or missing values fall back to platform defaults (`withCategoryContent` in `@fixit/api-client`), so clients can rely on them being present in `CategoryDetail`.
| GET | `/catalogue/banners` | public | - | `Banner[]` (active, within schedule) |
| GET | `/catalogue/areas` | public | - | `ServiceArea[]` |
| GET | `/catalogue/areas/check` | public | `pincode` | `{ serviceable, area? }` |
| GET | `/catalogue/slots` | public | `serviceIds` (csv), `date`, `areaId?` | `TimeSlot[]` |
| GET | `/catalogue/services/:id/reviews` | public | pagination | `Paginated<Review>` |
| GET | `/catalogue/faqs` | public | - | `{ q, a }[]` |

## 4. Customer self-service (`/me`)

| Method | Path | Request | Response |
|---|---|---|---|
| GET | `/me` | - | `Customer` |
| PATCH | `/me` | `{ name?, email? }` | `Customer` |
| POST | `/me/deletion-request` | `{ reason }` | 204 |
| GET | `/me/addresses` | - | `Address[]` |
| POST | `/me/addresses` | `Omit<Address,'id'>` | `Address` |
| PATCH | `/me/addresses/:id` | partial | `Address` |
| DELETE | `/me/addresses/:id` | - | 204 (409 if referenced by active booking: open question) |
| GET | `/me/notifications` | pagination | `Paginated<Notification>` |
| POST | `/me/notifications/read` | `{ ids? }` (absent = all) | 204 |
| GET | `/me/coupons` | - | `Coupon[]` |
| GET | `/me/transactions` | pagination | `Paginated<Transaction>` |
| GET | `/me/support/tickets` | - | `SupportTicket[]` |
| POST | `/me/support/tickets` | `{ subject, message, bookingId?, orderId? }` | `SupportTicket` |
| POST | `/me/support/tickets/:id/messages` | `{ message }` | `SupportTicket` |

Auth: CUSTOMER. Ownership enforced (403 otherwise).

## 5. Service cart, bookings, payments (CUSTOMER)

| Method | Path | Request | Response | Notes |
|---|---|---|---|---|
| GET | `/me/cart` | - | `Cart` | |
| POST | `/me/cart/items` | `{ serviceId, optionIds[], quantity }` | `Cart` | 422 inactive service |
| PATCH | `/me/cart/items/:serviceId` | `{ quantity, optionIds? }` | `Cart` | quantity 0 removes |
| DELETE | `/me/cart/items/:serviceId` | - | `Cart` | |
| POST | `/me/cart/coupon` | `{ code }` | `Cart` | 422 with reason in `message` |
| DELETE | `/me/cart/coupon` | - | `Cart` | |
| POST | `/me/cart/quote` | `{ addressId, slotId, couponCode?, paymentMethod }` | `PriceBreakdown` | server-calculated; never computed client-side |
| POST | `/me/bookings` | `{ addressId, slotId, couponCode?, paymentMethod, instructions? }` | `{ booking, payment?: { gatewayOrderId, amount, key } }` | **idempotent**; 409 SLOT_UNAVAILABLE; clears cart |
| GET | `/me/bookings` | `status?=upcoming|past|<BookingStatus>` + pagination | `Paginated<Booking>` | |
| GET | `/me/bookings/:id` | - | `Booking` | includes `startOtp` once ARRIVED (or earlier: open question), `canCancelUntil`, `canRescheduleUntil` |
| POST | `/me/bookings/:id/cancel` | `{ reason }` | `Booking` | 409 INVALID_TRANSITION |
| POST | `/me/bookings/:id/reschedule` | `{ slotId }` | `Booking` | 409 SLOT_UNAVAILABLE / RESCHEDULE_LIMIT / INVALID_TRANSITION |
| POST | `/me/bookings/:id/review` | `{ rating 1-5, comment? }` | `Review` | only COMPLETED; 409 DUPLICATE if exists |
| POST | `/me/bookings/:id/extra-work` | `{ approve }` | `Booking` | applies to all pending extra-work items |
| GET | `/me/bookings/:id/invoice` | - | `{ url }` | short-lived URL |
| GET | `/me/bookings/:id/technician-location` | - | `{ lat, lng, etaMinutes?, updatedAt }` | only ON_THE_WAY/ARRIVED; 404 otherwise |
| POST | `/me/payments/verify` | `{ bookingId? | orderId?, gatewayPaymentId, gatewayOrderId, signature }` | `{ status: PaymentStatus }` | **idempotent**; server verifies with gateway |
| POST | `/me/bookings/:id/payment/retry` | - | `{ gatewayOrderId, amount, key }` | only when paymentStatus FAILED/PENDING |

## 6. Shop (CUSTOMER; catalogue public)

| Method | Path | Request | Response | Notes |
|---|---|---|---|---|
| GET | `/shop/categories` | - | `ProductCategory[]` | public |
| GET | `/shop/products` | `categoryId?, inStock?` + pagination | `Paginated<Product>` | public |
| GET | `/shop/products/:idOrSlug` | - | `Product` | public |
| GET | `/me/shop/cart` | - | `ProductCart` | |
| POST | `/me/shop/cart/items` | `{ productId, quantity }` | `ProductCart` | 409 OUT_OF_STOCK |
| PATCH | `/me/shop/cart/items/:productId` | `{ quantity }` | `ProductCart` | |
| DELETE | `/me/shop/cart/items/:productId` | - | `ProductCart` | |
| POST | `/me/shop/orders` | `{ addressId, paymentMethod, couponCode? }` | `{ order, payment? }` | **idempotent**; reserves stock atomically; 409 OUT_OF_STOCK |
| GET | `/me/shop/orders` | pagination | `Paginated<Order>` | |
| GET | `/me/shop/orders/:id` | - | `Order` | |
| POST | `/me/shop/orders/:id/cancel` | `{ reason }` | `Order` | allowed statuses per 10.3; restores stock |

## 7. Technician self-service (`/tech/me`, TECHNICIAN)

| Method | Path | Request | Response | Notes |
|---|---|---|---|---|
| GET | `/tech/me` | - | `Technician` | 404 when registered phone has no profile -> register |
| POST | `/tech/me/register` | `{ name, email?, experienceYears, skills[], categoryIds[], serviceAreaIds[], address, emergencyContact? }` | `Technician` | 409 DUPLICATE if exists |
| PATCH | `/tech/me` | `{ name?, email?, skills?, categoryIds?, serviceAreaIds? }` | `Technician` | |
| POST | `/tech/me/kyc` | multipart `type`, `file` | `KycDocument` | replaces existing doc of same type |
| POST | `/tech/me/kyc/submit` | - | `Technician` | -> SUBMITTED; 422 if required docs/bank missing |
| PUT | `/tech/me/bank` | `{ accountHolder, accountNumber, ifsc }` | `Technician['bank']` | response masked |
| POST | `/tech/me/availability` | `{ online }` | `{ online }` | 403 unless APPROVED |
| GET | `/tech/me/dashboard` | - | `{ earnings, jobsToday[], newRequests[], rating, completed, pending, upcoming }` | |
| GET | `/tech/me/requests` | - | `JobRequest[]` | |
| POST | `/tech/me/requests/:id/respond` | `{ accept, reason? }` | `Booking | null` | **idempotent**; 409 REQUEST_EXPIRED |
| GET | `/tech/me/jobs` | `status?=today|upcoming|completed|all` + pagination | `Paginated<Booking>` | |
| GET | `/tech/me/jobs/:id` | - | `Booking & { checklist }` | 403 if not assigned |
| POST | `/tech/me/jobs/:id/status` | `{ status: ON_THE_WAY|ARRIVED|COMPLETED, lat?, lng? }` | `Booking` | **idempotent**; 409 INVALID_TRANSITION / CHECKLIST_INCOMPLETE / EXTRA_WORK_PENDING |
| POST | `/tech/me/jobs/:id/start` | `{ otp }` | `Booking` | ARRIVED -> IN_PROGRESS; 422 wrong OTP |
| PUT | `/tech/me/jobs/:id/checklist` | `{ items: [{ id, done }] }` | `ChecklistItem[]` | |
| POST | `/tech/me/jobs/:id/photos` | multipart `phase`, `file` | `{ url }` | |
| POST | `/tech/me/jobs/:id/extra-work` | `{ items: [{ label, amount }] }` | `Booking` | amount in paise; only IN_PROGRESS |
| POST | `/tech/me/jobs/:id/collect-payment` | `{ method: CASH|UPI, reference? }` | `Booking` | **idempotent**; only COMPLETED and unpaid |
| POST | `/tech/me/jobs/:id/issues` | `{ reason, description }` | 204 | creates Complaint |
| GET | `/tech/me/earnings` | `range=day|week|month` | `{ summary, series }` | |
| GET | `/tech/me/ledger` | pagination | `Paginated<LedgerEntry>` | |
| GET | `/tech/me/payouts` | pagination | `Paginated<Payout>` | |
| POST | `/tech/me/payouts` | `{ amount }` | `Payout` | **idempotent**; 409 PAYOUT_IN_PROGRESS; 422 below min / above available |
| GET | `/tech/me/earnings/statement` | `month=YYYY-MM` | `{ url }` | |
| GET | `/tech/me/reviews` | pagination | `Paginated<Review>` | |
| POST | `/tech/me/location` | `{ lat, lng }` | 204 | high frequency; no body echo |
| GET | `/tech/me/notifications` | pagination | `Paginated<Notification>` | |

## 8. Admin (`/admin`, AdminUser with permission)

Permission column uses `module:action`. SUPER_ADMIN implicitly has all.

### 8.1 Dashboard (`dashboard:view`)
| Method | Path | Request | Response |
|---|---|---|---|
| GET | `/admin/dashboard/metrics` | - | `DashboardMetrics` |
| GET | `/admin/dashboard/series/bookings` | `range=daily|weekly|monthly, from?, to?` | `SeriesPoint[]` |
| GET | `/admin/dashboard/series/revenue` | same | `SeriesPoint[]` (value = revenue, secondary = commission) |
| GET | `/admin/dashboard/categories` | `from?, to?` | `CategoryPerformance[]` |
| GET | `/admin/dashboard/recent-bookings` | - | `Booking[]` (latest 10) |
| GET | `/admin/dashboard/pending-approvals` | - | `Technician[]` (SUBMITTED/UNDER_REVIEW) |
| GET | `/admin/dashboard/payments` | `from?, to?` | `{ method, count, amount }[]` |

### 8.2 Bookings
| Method | Path | Permission | Request | Response / errors |
|---|---|---|---|---|
| GET | `/admin/bookings` | bookings:view | filters `status?` (incl. `unassigned`), `paymentStatus?, technicianId?, categoryId?, from?, to?` | `Paginated<Booking>` |
| GET | `/admin/bookings/:id` | bookings:view | - | `Booking` |
| POST | `/admin/bookings` | bookings:create | `{ customerId, items[], addressId, slotId, paymentMethod, instructions?, couponCode? }` | `Booking`; **idempotent**; 409 SLOT_UNAVAILABLE |
| GET | `/admin/bookings/:id/assignment/suggestions` | bookings:view | - | `TechnicianSuggestion[]` ranked |
| POST | `/admin/bookings/:id/assignment` | bookings:edit | `{ technicianId, note? }` | `Booking`; **idempotent**; 409 TECHNICIAN_BUSY / INVALID_TRANSITION |
| DELETE | `/admin/bookings/:id/assignment` | bookings:edit | `{ reason }` | `Booking` (back to CONFIRMED, timeline REASSIGNED) |
| POST | `/admin/bookings/:id/reschedule` | bookings:edit | `{ slotId, reason? }` | `Booking` |
| POST | `/admin/bookings/:id/status` | bookings:edit | `{ status, note? }` | `Booking`; admin override subject to table 10.1 |
| POST | `/admin/bookings/:id/cancel` | bookings:edit | `{ reason, refund }` | `Booking` |
| POST | `/admin/bookings/:id/refund` | payments:approve | `{ amount, reason, mode: GATEWAY|MANUAL, reference? }` | `Transaction`; **idempotent**; 422 over refundable; 409 REFUND_IN_PROGRESS |
| POST | `/admin/bookings/:id/notes` | bookings:edit | `{ note }` | `Booking` |
| GET | `/admin/bookings/:id/invoice` | bookings:view | - | `{ url }` |
| GET | `/admin/bookings/export` | bookings:export | same filters | `{ url }` |

### 8.3 Customers (`customers:*`)
| Method | Path | Permission | Response |
|---|---|---|---|
| GET | `/admin/customers` | view | `Paginated<Customer>` (`status?`) |
| GET | `/admin/customers/:id` | view | `Customer & { addresses }` |
| GET | `/admin/customers/:id/bookings` / `orders` / `transactions` | view | `Paginated<...>` |
| GET | `/admin/customers/:id/tickets` | view | `SupportTicket[]` |
| POST | `/admin/customers/:id/status` | edit | `{ status, reason }` -> `Customer` |

### 8.4 Technicians (`technicians:*`)
| Method | Path | Permission | Request -> Response |
|---|---|---|---|
| GET | `/admin/technicians` | view | filters `kycStatus?, online?, categoryId?, areaId?` -> `Paginated<Technician>` |
| GET | `/admin/technicians/:id` | view | `Technician` |
| POST | `/admin/technicians` | create | `{ name, phone, email?, categoryIds, serviceAreaIds, skills, experienceYears }` -> `Technician`; 409 DUPLICATE |
| PATCH | `/admin/technicians/:id` | edit | partial -> `Technician` |
| GET | `/admin/technicians/:id/kyc/:docId/url` | approve | `{ url, expiresAt }` signed, short-lived; audit-logged |
| POST | `/admin/technicians/:id/kyc/review` | approve | `{ decision: APPROVED|REJECTED, reason?, documents?: [{ id, status, note? }] }` -> `Technician`; 422 reason required when REJECTED; 409 INVALID_TRANSITION unless SUBMITTED/UNDER_REVIEW |
| POST | `/admin/technicians/:id/status` | edit | `{ action: SUSPEND|REACTIVATE, reason }` -> `Technician` |
| GET | `/admin/technicians/:id/jobs` / `reviews` | view | `Paginated<...>` |
| GET | `/admin/technicians/:id/earnings` | view (+payouts:view) | `{ summary, ledger }` |
| GET | `/admin/technicians/:id/payouts` | view | `Payout[]` |
| GET | `/admin/technicians/:id/schedule` | view | `date` -> `Booking[]` |

### 8.5 Scheduling (`bookings:view`)
`GET /admin/scheduling/board?date&categoryId?&areaId?` -> `{ technicians: [{ id, name, avatarUrl, online, jobs: Booking[] }], unassigned: Booking[] }`.

### 8.6 Catalogue (`services:*`)
| Method | Path | Permission |
|---|---|---|
| GET `/admin/catalogue/categories` | view | all incl. inactive |
| POST `/admin/catalogue/categories`, PATCH `/:id` | edit (create for POST) | 409 DUPLICATE name |
| PUT `/admin/catalogue/categories/order` `{ ids }` | edit | 204 |
| GET `/admin/catalogue/services` (`categoryId?, active?`), GET `/:id` | view | `Paginated<Service>` / `Service` |
| POST `/admin/catalogue/services`, PATCH `/:id` | create / edit | body per `Service` minus computed fields |
| POST `/admin/uploads/images` multipart | edit (any module) | `{ url }`; 413/415 |
| GET/POST/PATCH `/admin/catalogue/areas` | view / edit | 409 DUPLICATE pincode overlap |

### 8.7 Pricing (`pricing:*`)
`GET/POST/PATCH /admin/pricing/commission-rules` (view/edit); `GET /admin/pricing/preview?amount&serviceId?` -> `{ platform, technician, ratePercent, tax }`. Rule resolution order: SERVICE > CATEGORY > GLOBAL, latest `effectiveFrom` <= now, active.

### 8.8 Coupons (`coupons:*`) and banners (`banners:*`)
CRUD on `/admin/coupons` (`active?` filter; DELETE 409 if used -> prefer deactivate: open question) and `/admin/banners`. 409 DUPLICATE coupon code. 422 `validTo <= validFrom`.

### 8.9 Payments (`payments:*`)
| Method | Path | Permission | Notes |
|---|---|---|---|
| GET `/admin/payments` | view | filters `status?, method?, type?, from?, to?` |
| GET `/admin/payments/:id` | view | includes `webhookEvents[]` |
| POST `/admin/payments/reconcile` `{ from, to }` | approve | `{ matched, mismatched[] }`; may be long-running (open question: async job) |
| GET `/admin/payments/export` | export | `{ url }` |

### 8.10 Payouts and ledger (`payouts:*`)
| Method | Path | Permission | Notes |
|---|---|---|---|
| GET `/admin/payouts` | view | `status?, technicianId?` |
| GET `/admin/payouts/summary` | view | `{ pendingAmount, pendingCount, paidThisMonth, totalEarnings, totalDeductions }` |
| GET `/admin/payouts/:id` | view | `Payout & { ledger }` |
| POST `/admin/payouts/:id/approve` | approve | **idempotent**; PENDING -> APPROVED |
| POST `/admin/payouts/:id/reject` `{ reason }` | approve | PENDING/PROCESSING -> REJECTED; reverses reservation |
| POST `/admin/payouts/:id/paid` `{ reference, paidAt }` | approve | **idempotent**; APPROVED -> PAID (MANUAL mode) |
| GET `/admin/payouts/ledger/:technicianId` | view | `Paginated<LedgerEntry>` |
| POST `/admin/payouts/ledger/:technicianId/adjustments` `{ amount, reason }` | edit | **idempotent**; signed amount |

### 8.11 Shop (`products:*`, `orders:*`)
| Method | Path | Permission | Notes |
|---|---|---|---|
| GET/POST/PATCH `/admin/shop/categories` | products view/edit | |
| GET `/admin/shop/products` (`categoryId?, lowStock?, active?`), GET `/:id` | products:view | |
| POST `/admin/shop/products`, PATCH `/:id` | products:create / edit | |
| POST `/admin/shop/products/:id/stock` `{ delta, reason }` | products:edit | **idempotent**; 422 if result < 0 |
| GET `/admin/shop/products/:id/stock-history` | products:view | `{ at, delta, reason, by, balance }[]` |
| GET `/admin/shop/orders` (`status?, from?, to?`), GET `/:id` | orders:view | |
| POST `/admin/shop/orders/:id/status` `{ status, note?, trackingRef? }` | orders:edit | table 10.3; 422 trackingRef required for SHIPPED |
| POST `/admin/shop/orders/:id/cancel` `{ reason, refund }` | orders:edit (+payments:approve if refund) | restores stock |
| GET `/admin/shop/orders/:id/invoice` | orders:view | `{ url }` |

### 8.12 Reviews, complaints, support (`reviews:*`)
| Method | Path | Permission |
|---|---|---|
| GET `/admin/reviews` (`rating?, flagged?, technicianId?`) | view |
| POST `/admin/reviews/:id/reply` `{ reply }`, POST `/admin/reviews/:id/flag` `{ flagged }` | edit |
| GET `/admin/complaints` (`status?`), POST `/admin/complaints/:id` `{ status, resolution? }` | view / edit; 422 resolution required for RESOLVED/DISMISSED |
| GET `/admin/support/tickets` (`status?`), POST `/admin/support/tickets/:id/messages` `{ message, status? }` | view / edit |

### 8.13 Reports (`reports:*`)
- `GET /admin/reports/:type?from&to&groupBy?` -> `{ columns[], rows[], totals?, series? }`; `type` in bookings, customers, technicians, revenue, commissions, payments, payouts, services, products, inventory, cancellations.
- `GET /admin/reports/:type/export?format=csv|xlsx|pdf&...` -> `{ url }` (`reports:export`).
- `GET /admin/reports/technician-performance?from&to` -> `TechnicianPerformance[]`.

### 8.14 Roles, users, audit (`roles:*`)
| Method | Path | Permission |
|---|---|---|
| GET `/admin/roles` | view |
| PUT `/admin/roles/:role` `{ permissions }` | edit; 403 for `system` roles |
| GET `/admin/users` | view |
| POST `/admin/users` `{ name, email, role }` | create; 409 DUPLICATE email; sends invite |
| PATCH `/admin/users/:id` `{ name?, role?, status? }` | edit; 422 cannot deactivate self / last SUPER_ADMIN |
| GET `/admin/audit-logs` (`actorId?, entityType?, from?, to?`) | view |

### 8.15 Settings (`settings:*`)
| Method | Path | Permission |
|---|---|---|
| GET `/admin/settings` | view -> `AppSettings` |
| PATCH `/admin/settings/:section` | edit; section in business, booking, taxes, commission, integrations, notificationTemplates, legal |
| GET `/admin/settings/integrations/status` | view -> `{ key, label, configured, lastTestedAt? }[]` |
| PUT `/admin/settings/integrations/:key` `{ value }` | edit (recommend SUPER_ADMIN only); write-only |
| POST `/admin/settings/integrations/:key/test` | edit -> `{ ok, message }` |

## 9. Shared read model notes

- `Booking.commission` is a **snapshot** written at completion (or at creation; open question) and never recalculated when rules change.
- `Booking.canCancelUntil` / `canRescheduleUntil` are computed by the server from `AppSettings.booking` and are the only source for enabling those actions.
- `TimeSlot.capacityLeft` is optional; when absent the UI does not show scarcity hints.
- `Technician.bank.accountNumberMasked` only; full number never returned.
- `Notification.link` is an app-relative route (e.g. `/bookings/abc`).

## 10. Status machines

### 10.1 Booking (`BookingStatus`)

| From | To | Trigger | Who |
|---|---|---|---|
| (create) | PENDING | `POST /me/bookings` with online payment not yet verified, or PAS awaiting confirmation | Customer, Admin |
| (create) | CONFIRMED | PAS booking, or payment verified at creation | System |
| PENDING | CONFIRMED | payment verified (`/me/payments/verify`) or admin confirm | System, Admin |
| PENDING, CONFIRMED | TECHNICIAN_ASSIGNED | `assign` / auto-assign | Admin, System |
| TECHNICIAN_ASSIGNED | TECHNICIAN_ACCEPTED | `respondRequest accept` | Technician |
| TECHNICIAN_ASSIGNED | CONFIRMED | decline, timeout, `unassign` | Technician, System, Admin |
| TECHNICIAN_ACCEPTED | CONFIRMED | `unassign` | Admin |
| TECHNICIAN_ACCEPTED | ON_THE_WAY | `status ON_THE_WAY` | Technician |
| ON_THE_WAY | ARRIVED | `status ARRIVED` | Technician |
| ARRIVED | IN_PROGRESS | `start` with OTP | Technician (+ customer OTP) |
| IN_PROGRESS | COMPLETED | `status COMPLETED` | Technician; Admin override |
| PENDING, CONFIRMED, TECHNICIAN_ASSIGNED, TECHNICIAN_ACCEPTED | CANCELLED | `cancel` | Customer (policy window), Admin |
| ON_THE_WAY, ARRIVED, IN_PROGRESS | CANCELLED | `cancel` | Admin only |
| CANCELLED, COMPLETED (paid) | REFUND_PENDING | `refund` / cancel with refund | Admin, System |
| REFUND_PENDING | REFUNDED | gateway webhook / MANUAL refund | System, Admin |

Terminal: COMPLETED (payment may still change), CANCELLED (unless refund), REFUNDED. Reschedule keeps status; whether it resets assignment is an open question.

### 10.2 Payment (`PaymentStatus`)
PENDING -> PAID (verify) | FAILED (verify/gateway); FAILED -> PENDING (retry); PAY_AFTER_SERVICE -> PAID (collect-payment); PAID -> REFUND_PENDING -> REFUNDED (admin refund). Partial refunds keep PAID and add a REFUND transaction.

### 10.3 Order (`OrderStatus`)

| From | To | Who |
|---|---|---|
| (create) | PLACED | Customer |
| PLACED | CONFIRMED | Admin (or System on payment) |
| CONFIRMED | PACKED | Admin |
| PACKED | SHIPPED (trackingRef required) | Admin |
| SHIPPED | OUT_FOR_DELIVERY | Admin |
| OUT_FOR_DELIVERY | DELIVERED | Admin |
| PLACED, CONFIRMED | CANCELLED | Customer, Admin (stock restored) |
| PACKED, SHIPPED, OUT_FOR_DELIVERY | CANCELLED | Admin only |
| DELIVERED | RETURNED | Admin (policy open) |
| CANCELLED (paid), RETURNED | REFUNDED | System/Admin |

### 10.4 Payout (`PayoutStatus`)

| From | To | Who |
|---|---|---|
| (request) | PENDING | Technician (MANUAL mode) / System (AUTO) |
| PENDING | APPROVED | Finance (`approve`) |
| PENDING | REJECTED | Finance (`reject`) |
| APPROVED | PAID | Finance (`paid`, MANUAL) |
| APPROVED | PROCESSING | System (AUTO gateway transfer) |
| PROCESSING | PAID / REJECTED | System webhook |

### 10.5 KYC (`KycStatus`)

| From | To | Who |
|---|---|---|
| (none) | SUBMITTED | Technician `kyc/submit` |
| SUBMITTED | UNDER_REVIEW | Admin opens review (explicit or on first doc URL fetch: open) |
| SUBMITTED, UNDER_REVIEW | APPROVED / REJECTED | Admin `kyc/review` |
| REJECTED | SUBMITTED | Technician resubmits |
| APPROVED | SUSPENDED | Admin `status SUSPEND` |
| SUSPENDED | APPROVED | Admin `status REACTIVATE` |

### 10.6 Complaint / ticket
Complaint: OPEN -> INVESTIGATING -> RESOLVED | DISMISSED (Admin). Ticket: OPEN -> IN_PROGRESS -> RESOLVED -> CLOSED (Admin); customer reply reopens RESOLVED -> IN_PROGRESS.

## 11. Added by frontend, pending approval

_None yet. Add rows here (method, path, reason, screen) when a screen needs an endpoint not in `endpoints.ts`._

## 12. Open questions for backend

1. **Refresh token storage**: httpOnly cookie (web) vs body token; CSRF strategy if cookie.
2. **OTP policy**: length, attempt limit, resend limit, lockout; are these in `requestOtp` response?
3. **Unpaid booking expiry**: how long a PENDING/FAILED-payment booking holds a slot before auto-cancel; same for unpaid shop orders holding stock.
4. **`startOtp` exposure**: returned to the customer from TECHNICIAN_ACCEPTED or only from ARRIVED?
5. **Reschedule and assignment**: does reschedule keep the technician (if available) or reset to CONFIRMED?
6. **Commission snapshot timing**: at booking creation or at completion; how extra work is split.
7. **Earnings settlement**: when `pending` becomes `available`; is there a hold period after completion?
8. **Payout mode**: MANUAL (finance marks paid with UTR) vs AUTO (gateway payouts) - which ships first; PROCESSING semantics.
9. **Auto-assignment**: ranking inputs (distance, rating, load, skills), retry count, fallback to admin; is `TechnicianSuggestion.score` 0-100?
10. **Slot capacity**: per area, per technician, or per service; is `capacityLeft` returned?
11. **Admin-created customers**: no `POST /admin/customers`; needed for `/bookings/new` walk-in bookings? Also an admin quote endpoint for admin-created bookings.
12. **Admin marking PAS payment collected** when the technician could not record it; and recording cash collection discrepancies.
13. **Shop coupons**: cart-level coupon validation for products (currently only at checkout).
14. **Order payment retry**: endpoint for retrying failed order payment (only booking retry exists).
15. **Returns**: `RETURNED` flow for products: who initiates, pickup, refund timing.
16. **Delete address** referenced by an active booking: block (409) or allow (snapshot already on booking)?
17. **Coupon delete** when `usedCount > 0`: hard delete or force deactivate?
18. **Reconcile** as synchronous call vs async job with polling.
19. **Admin MFA enrolment and password change** endpoints (not in contract).
20. **Technician location** update cadence, retention, and whether customer ETA is computed server-side.
21. **Push payloads**: standard shape `{ type, entityId, link }` for all notification types.
22. **Rate limits** per endpoint and `Retry-After` presence.
23. **Required KYC document set** and whether it is configurable (`required` flag per type in a settings/metadata endpoint).
24. **Technician-facing settings**: how the technician app reads `minPayout`, `payoutMode`, `payoutDay` (new `GET /tech/me/settings` or embedded in dashboard?).
25. **Invoice numbering and tax**: GST invoice generation, inclusive vs exclusive, per-item tax rates vs `taxes.defaultRatePercent`.
26. **Data retention / account deletion** SLA and what happens to bookings/reviews after deletion.
27. **Webhook verification** details exposed in `webhookEvents.verified` and the list of gateway events supported.
28. **ARRIVED geofence**: does the server reject ARRIVED when far from the address?
