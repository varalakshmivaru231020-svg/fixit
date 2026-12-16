# FixiT sitemap

Routes and screens for all four frontends. Access column uses admin `Permission` strings (`module:action`) from `packages/api-client/src/types.ts`; customer and technician screens are gated by session audience (`CUSTOMER` / `TECHNICIAN`) and, for technicians, by `kycStatus`.

Conventions
- Web routes are deep-linkable; list filters live in the query string (`?status=PENDING&page=2`).
- Unauthenticated access to a protected route redirects to the app's login with `?next=<route>`.
- Flutter screens are named as route constants (`/jobs/:id`) so push-notification deep links map 1:1.

---

## 1. Admin web (`apps/admin-web`, port 5174)

Layout: collapsible sidebar (256 / 72 px) + 64 px topbar (search, notifications, user menu). Every module is lazy-loaded.

### 1.1 Auth

| Route | Purpose | Access | Entry points |
|---|---|---|---|
| `/login` | Email + password, optional MFA code step | Public | Direct, redirect from guard |
| `/forgot-password` | Request reset email | Public | Login link |
| `/reset-password?token=` | Set new password | Public (token) | Email link |

### 1.2 Dashboard

| Route | Purpose | Access | Entry points |
|---|---|---|---|
| `/` | KPI stats, bookings/revenue charts, category performance, recent bookings, pending KYC approvals, payment method split | `dashboard:view` | Default landing after login, sidebar |

### 1.3 Bookings

| Route | Purpose | Access | Entry points |
|---|---|---|---|
| `/bookings` | Paginated list with filters (status incl. `unassigned`, payment status, technician, category, date range), export | `bookings:view` (`bookings:export` for export) | Sidebar, dashboard "unassigned" stat, customer/technician detail tabs |
| `/bookings/new` | Create booking on behalf of a customer (customer lookup, items, address, slot, payment method) | `bookings:create` | List header button |
| `/bookings/:id` | Detail: items, breakdown, timeline, assignment panel (suggestions), status actions, reschedule, cancel/refund, notes, invoice | `bookings:view`; actions need `bookings:edit`; refund needs `payments:approve` | List row, dashboard recent, scheduling board card, notifications |

### 1.4 Scheduling board

| Route | Purpose | Access | Entry points |
|---|---|---|---|
| `/scheduling?date=&categoryId=&areaId=` | Day view: technician rows x time columns, unassigned column; drag/assign | `bookings:view`; assign needs `bookings:edit` | Sidebar, booking detail "open in board" |

### 1.5 Customers

| Route | Purpose | Access | Entry points |
|---|---|---|---|
| `/customers` | List, search by name/phone, status filter | `customers:view` | Sidebar |
| `/customers/:id` | Profile, addresses, tabs: bookings, orders, transactions, tickets; activate/deactivate | `customers:view`; status change `customers:edit` | List row, booking detail customer link |

### 1.6 Technicians

| Route | Purpose | Access | Entry points |
|---|---|---|---|
| `/technicians?kycStatus=&online=&categoryId=&areaId=` | List with KYC status, online, load, rating | `technicians:view` | Sidebar, dashboard pending approvals |
| `/technicians/new` | Admin-created technician (phone, skills, categories, areas) | `technicians:create` | List header |
| `/technicians/:id` | Profile, tabs: KYC review, jobs, reviews, earnings/ledger, payouts, schedule; suspend/reactivate | `technicians:view`; edit `technicians:edit`; KYC decision `technicians:approve` | List row, booking assignment panel |
| `/technicians/:id/kyc` | Focused KYC review: document viewer (signed URL), per-document verify/reject, final decision | `technicians:approve` | Technician detail tab, dashboard approvals queue |

### 1.7 Services, categories, areas

| Route | Purpose | Access | Entry points |
|---|---|---|---|
| `/catalogue/categories` | Category list, reorder, active toggle, create/edit drawer | `services:view` / `services:edit` | Sidebar "Catalogue" |
| `/catalogue/services?categoryId=&active=` | Service list | `services:view` | Sidebar |
| `/catalogue/services/new` | Create service (pricing, duration, tax, options, additional charges, areas, images) | `services:create` | List header |
| `/catalogue/services/:id` | Edit service | `services:edit` | List row |
| `/catalogue/areas` | Service areas (city, pincodes, active) | `services:view` / `services:edit` | Sidebar |

### 1.8 Pricing and commissions

| Route | Purpose | Access | Entry points |
|---|---|---|---|
| `/pricing/commissions` | Commission rules (global / category / service), effective dates, split preview | `pricing:view` / `pricing:edit` | Sidebar |

### 1.9 Coupons and banners

| Route | Purpose | Access | Entry points |
|---|---|---|---|
| `/coupons?active=` | Coupon list, usage, create/edit drawer, delete | `coupons:view` / `coupons:create` / `coupons:edit` / `coupons:delete` | Sidebar |
| `/banners` | Banner list (ordered), schedule, action target, create/edit, delete | `banners:view` / `banners:edit` / `banners:delete` | Sidebar |

### 1.10 Payments

| Route | Purpose | Access | Entry points |
|---|---|---|---|
| `/payments?status=&method=&type=&from=&to=` | Transactions list, reconcile, export | `payments:view`; reconcile `payments:approve`; export `payments:export` | Sidebar, booking detail payment card |
| `/payments/:id` | Transaction detail + gateway webhook events | `payments:view` | List row |

### 1.11 Payouts and ledger

| Route | Purpose | Access | Entry points |
|---|---|---|---|
| `/payouts?status=&technicianId=` | Payout queue with summary stats, approve/reject/mark paid | `payouts:view`; decisions `payouts:approve` | Sidebar, dashboard pending payouts |
| `/payouts/:id` | Payout detail with ledger snapshot | `payouts:view` | List row |
| `/payouts/ledger/:technicianId` | Technician ledger, manual adjustment | `payouts:view`; adjust `payouts:edit` | Payout detail, technician detail |

### 1.12 Shop: products, inventory, orders

| Route | Purpose | Access | Entry points |
|---|---|---|---|
| `/shop/categories` | Product categories | `products:view` / `products:edit` | Sidebar "Shop" |
| `/shop/products?categoryId=&lowStock=&active=` | Product list with stock column | `products:view` | Sidebar, dashboard low-stock stat |
| `/shop/products/new`, `/shop/products/:id` | Create / edit product; stock adjust + stock history drawer | `products:create` / `products:edit` | List |
| `/shop/orders?status=&from=&to=` | Order list | `orders:view` | Sidebar, dashboard orders today |
| `/shop/orders/:id` | Order detail, status progression, tracking ref, cancel/refund, invoice | `orders:view` / `orders:edit`; refund `payments:approve` | List row, customer detail |

### 1.13 Reviews, complaints, support

| Route | Purpose | Access | Entry points |
|---|---|---|---|
| `/reviews?rating=&flagged=&technicianId=` | Review moderation: reply, flag | `reviews:view` / `reviews:edit` | Sidebar |
| `/complaints?status=` | Complaint queue, update status + resolution | `reviews:view` / `reviews:edit` | Sidebar |
| `/support?status=` | Ticket inbox; reply, change status | `reviews:view` / `reviews:edit` (CUSTOMER_SUPPORT role) | Sidebar, customer detail tickets tab |

### 1.14 Reports

| Route | Purpose | Access | Entry points |
|---|---|---|---|
| `/reports` | Report picker (bookings, customers, technicians, revenue, commissions, payments, payouts, services, products, inventory, cancellations) | `reports:view` | Sidebar |
| `/reports/:type?from=&to=&groupBy=` | Table + series chart + totals, export csv/xlsx/pdf | `reports:view`; export `reports:export` | Picker |
| `/reports/technician-performance` | Technician leaderboard | `reports:view` | Picker |

### 1.15 Roles, users, audit log

| Route | Purpose | Access | Entry points |
|---|---|---|---|
| `/roles` | Role permission matrix editor | `roles:view` / `roles:edit` (system roles read-only) | Sidebar "Access" |
| `/users` | Admin users: invite, change role, deactivate | `roles:view` / `roles:create` / `roles:edit` | Sidebar |
| `/audit-log?actorId=&entityType=&from=&to=` | Audit trail | `roles:view` | Sidebar, entity detail "history" links |

### 1.16 Settings

| Route | Purpose | Access | Entry points |
|---|---|---|---|
| `/settings/business` | Name, support contacts, GSTIN, timezone | `settings:view` / `settings:edit` | Sidebar |
| `/settings/booking` | Slot duration, hours, days ahead, cancellation window/fee, reschedule limit, technician response seconds, auto-assign, pay-after-service | `settings:edit` | Sidebar |
| `/settings/taxes` | Default rate, inclusive flag | `settings:edit` | Sidebar |
| `/settings/commission` | Default rate, payout mode, min payout, payout day | `settings:edit` | Sidebar |
| `/settings/integrations` | Gateway, SMS, maps, push; write-only secrets, test buttons | `settings:edit` (SUPER_ADMIN recommended) | Sidebar |
| `/settings/notifications` | Template channels on/off | `settings:edit` | Sidebar |
| `/settings/legal` | Terms, privacy URLs, refund policy text | `settings:edit` | Sidebar |
| `/profile` | Own account, MFA toggle, password | Any admin | User menu |

### 1.17 Role to module map (default; editable in `/roles`)

| Module | SUPER_ADMIN | ADMIN | OPERATIONS_MANAGER | BOOKING_MANAGER | TECHNICIAN_MANAGER | FINANCE_MANAGER | CUSTOMER_SUPPORT |
|---|---|---|---|---|---|---|---|
| dashboard | all | all | view | view | view | view | view |
| bookings | all | all | all | all | view | view | view, edit |
| customers | all | all | view | view | - | view | view, edit |
| technicians | all | all | view, edit | view | all | view | view |
| services, pricing, coupons, banners | all | all | view | - | - | pricing view | - |
| payments, payouts | all | all | view | - | - | all | view |
| products, orders | all | all | all | - | - | view | view, edit |
| reviews (incl. complaints, support) | all | all | view | - | view | - | all |
| reports | all | all | view | view | view | view, export | - |
| roles, settings | all | view | - | - | - | - | - |

The matrix above is a frontend default for the mock; the backend's `RoleDefinition.permissions` is authoritative.

---

## 2. Customer web (`apps/customer-web`, port 5173)

Layout: sticky top nav (logo, area picker, search, Services, Shop, Bookings, Cart, Account) and mobile bottom nav (Home, Services, Bookings, Shop, Account). Footer with legal links.

### 2.1 Public

| Route | Purpose | Access | Entry points |
|---|---|---|---|
| `/` | Home: area check, banners, categories, popular/recommended/recent services, how it works, FAQs | Public | Default |
| `/services?categoryId=&areaId=&sort=&minPrice=&maxPrice=&q=` | Service catalogue with filters | Public | Nav, home categories, banners |
| `/services/c/:slug` | Category page (rate card): category rating and jobs done, promise strip, service rows with Add buttons, sticky cart summary, how it works, FAQs, related categories | Public | Home category grid and rails, related chips |
| `/services/:slug` | Service detail: gallery, price, options, additional charges, duration, warranty, reviews, add to cart / book now | Public | Catalogue card, search, banner |
| `/shop?categoryId=&inStock=&q=` | Product catalogue | Public | Nav |
| `/shop/:slug` | Product detail, stock, add to cart | Public | Shop card |
| `/legal/terms`, `/legal/privacy`, `/legal/refund` | Legal pages (from `AppSettings.legal`) | Public | Footer, checkout consent |
| `/help` | FAQs + contact | Public | Footer, account |

### 2.2 Auth

| Route | Purpose | Access | Entry points |
|---|---|---|---|
| `/login?next=` | Phone entry, then OTP step (same route, two steps) | Public | Account icon, guard redirect, checkout |

Cart is readable anonymously (local), but `cart.*` endpoints require a session; the cart page prompts login before checkout.

### 2.3 Booking

| Route | Purpose | Access | Entry points |
|---|---|---|---|
| `/cart` | Service cart: items, quantity, options, coupon, breakdown | Public view; mutations need CUSTOMER | Nav cart icon, service detail |
| `/checkout/address` | Pick or add address; serviceability check | CUSTOMER | Cart "Proceed" |
| `/checkout/slot` | Date strip + slot grid | CUSTOMER | Address step |
| `/checkout/payment` | Payment method (UPI/CARD/NETBANKING/WALLET/PAY_AFTER_SERVICE if enabled) | CUSTOMER | Slot step |
| `/checkout/review` | Server quote, instructions, consent, confirm | CUSTOMER | Payment step |
| `/checkout/confirm/:bookingId` | Success screen, reference, next steps; payment retry if failed | CUSTOMER | Booking create / gateway return |
| `/bookings?status=upcoming|past` | Booking list | CUSTOMER | Nav |
| `/bookings/:id` | Detail + live tracking (technician location, OTP, timeline), cancel, reschedule, extra-work approval, rate, invoice | CUSTOMER (owner) | List, confirmation, notifications |
| `/bookings/:id/reschedule` | Slot picker for reschedule | CUSTOMER (owner, within `canRescheduleUntil`) | Detail |

### 2.4 Shop checkout and orders

| Route | Purpose | Access | Entry points |
|---|---|---|---|
| `/shop/cart` | Product cart | CUSTOMER | Shop cart icon |
| `/shop/checkout` | Address + payment method + totals, place order | CUSTOMER | Product cart |
| `/shop/orders` | Order list | CUSTOMER | Account |
| `/shop/orders/:id` | Order detail, timeline, tracking ref, cancel, invoice | CUSTOMER (owner) | List, confirmation |

### 2.5 Account

| Route | Purpose | Access | Entry points |
|---|---|---|---|
| `/account` | Hub: profile summary + links | CUSTOMER | Nav |
| `/account/profile` | Name, email | CUSTOMER | Hub |
| `/account/addresses` | Address book CRUD, default | CUSTOMER | Hub, checkout |
| `/account/payments` | Transaction history | CUSTOMER | Hub |
| `/account/coupons` | Available coupons | CUSTOMER | Hub, cart |
| `/account/notifications` | Notification list, mark read | CUSTOMER | Bell icon |
| `/account/support` | Tickets list, new ticket, thread | CUSTOMER | Hub, booking detail "Need help" |
| `/account/delete` | Request account deletion | CUSTOMER | Hub (footer of page) |

---

## 3. Customer Flutter app (`apps/customer-app`)

Same information architecture as customer web; differences are noted. Bottom tabs: Home, Services, Bookings, Shop, Account.

| Screen (route) | Purpose | Access | Entry points |
|---|---|---|---|
| `/onboarding` | 3-slide intro, location permission prompt | First launch | App start |
| `/auth/phone`, `/auth/otp` | OTP login (auto-read SMS where permitted) | Public | Onboarding, guard |
| `/home` | As web home; area derived from GPS or saved address | Public | Tab |
| `/services`, `/services/:slug` | Catalogue, detail (bottom-sheet option picker) | Public | Tab, home |
| `/cart` | Service cart | CUSTOMER | Cart badge |
| `/checkout/address`, `/checkout/slot`, `/checkout/payment`, `/checkout/review`, `/checkout/confirm/:id` | Checkout steps; payment via gateway SDK | CUSTOMER | Cart |
| `/bookings`, `/bookings/:id`, `/bookings/:id/reschedule` | Bookings, live map tracking, OTP card | CUSTOMER | Tab, push notification |
| `/shop`, `/shop/:slug`, `/shop/cart`, `/shop/checkout`, `/shop/orders`, `/shop/orders/:id` | Shop | Public / CUSTOMER | Tab |
| `/account/*` | Profile, addresses (map pin), payments, coupons, notifications, support, delete account | CUSTOMER | Tab |
| `/legal/*`, `/help` | In-app web views of legal pages, FAQs | Public | Account |

Device-specific: push token registration (`auth.registerDevice`) after login; notification taps deep-link via `Notification.link`.

---

## 4. Technician Flutter app (`apps/provider-app`)

Gating: after OTP login, `technician.profile()` decides the landing screen by `kycStatus`:
- no profile -> `/register`
- `SUBMITTED` / `UNDER_REVIEW` -> `/verification`
- `REJECTED` -> `/verification` with resubmit CTA
- `SUSPENDED` -> `/verification` (locked, support contact)
- `APPROVED` -> `/dashboard`

| Screen (route) | Purpose | Access | Entry points |
|---|---|---|---|
| `/onboarding` | Intro slides: how jobs, earnings, payouts work | First launch | App start |
| `/auth/phone`, `/auth/otp` | OTP login (audience `TECHNICIAN`) | Public | Onboarding |
| `/register/1..4` | Registration wizard: personal, skills and categories, service areas, address and emergency contact | Logged in, no profile | After first OTP (`isNewUser`) |
| `/kyc` | Upload documents (AADHAAR, PAN, DRIVING_LICENCE, ADDRESS_PROOF, CERTIFICATE, PHOTO), bank details, submit | Registered, KYC not APPROVED | Registration end, verification screen |
| `/verification` | Status screen: submitted / under review / rejected (reasons, per-document notes) / suspended | Registered | Gate |
| `/dashboard` | Online toggle, earnings summary, today's jobs, new requests, rating | APPROVED | Tab |
| `/requests` | Job requests with countdown, accept/decline | APPROVED and online | Tab, push |
| `/jobs?status=today|upcoming|completed|all` | Job list | APPROVED | Tab |
| `/jobs/:id` | Job detail: customer, address (map/navigate), items, instructions, status stepper | APPROVED (assigned) | List, request accept, push |
| `/jobs/:id/execute` | Execution: on the way -> arrived -> start OTP -> checklist -> before/after photos -> extra work -> complete -> collect payment | APPROVED (assigned) | Job detail |
| `/jobs/:id/issue` | Report issue | APPROVED | Job detail |
| `/earnings` | Day/week/month summary + chart, statement download | APPROVED | Tab |
| `/earnings/ledger` | Ledger entries | APPROVED | Earnings |
| `/payouts` | Payout history, request payout | APPROVED, bank verified | Earnings |
| `/reviews` | Reviews received | APPROVED | Profile |
| `/profile` | Profile, skills, areas, bank, documents, notifications, support, logout | Registered | Tab |
| `/notifications` | Notification list | Registered | Bell |

Bottom tabs: Dashboard, Requests, Jobs, Earnings, Profile.
