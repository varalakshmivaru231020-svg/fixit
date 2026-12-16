# FixiT user flows

Step-by-step flows with decision points and failure branches. Endpoint names refer to `packages/api-client/src/endpoints.ts`. Policy values (cancellation window, fee, response timeout, commission) are never hard-coded; the UI reads them from `AppSettings` or from fields the server returns on the entity (`canCancelUntil`, `commission`, `expiresAt`).

Legend: **D** = decision point, **F** = failure branch, **S** = system/backend action.

---

## 1. Customer OTP login

Actors: customer (web or app). Endpoints: `auth.requestOtp`, `auth.verifyOtp`, `auth.me`, `auth.registerDevice`.

1. User opens `/login?next=` (or is redirected by the route guard).
2. Enter phone (10 digits, India `+91` prefix fixed). Validation: digits only, length 10.
3. Tap "Send OTP" -> `auth.requestOtp(phone, 'CUSTOMER')`.
   - **F** 422 invalid phone -> inline error under field.
   - **F** 429 too many requests -> InlineAlert "Try again in N seconds" (from `resendAfterSeconds` when present, otherwise from error message).
   - **F** network -> ErrorState with retry.
4. OTP step: 6 boxes, auto-advance, paste support; show "Resend in {resendAfterSeconds}s" countdown; expiry from `expiresInSeconds`.
   - App: auto-read SMS where OS permits.
5. Submit -> `auth.verifyOtp(requestId, otp)`.
   - **F** 422 wrong OTP -> inline error, clear boxes, keep focus; after server-reported attempt limit, disable and force resend.
   - **F** 410/expired -> "Code expired" + Resend enabled.
6. **S** Session stored (web: memory + refresh token in httpOnly cookie if backend supports, else secure storage; see 06-testing security). `auth.me()` loads profile.
7. **D** `isNewUser` true -> inline name capture (optional, skippable) via `customer.updateProfile`.
8. App only: `auth.registerDevice(fcmToken, platform)`.
9. Redirect to `next` or `/`. Merge any anonymous local cart into server cart (`cart.addItem` per line).

```mermaid
flowchart TD
  A[Enter phone] --> B[requestOtp]
  B -->|422/429| A
  B --> C[Enter OTP]
  C --> D[verifyOtp]
  D -->|wrong| C
  D -->|expired| B
  D --> E{isNewUser?}
  E -->|yes| F[Optional name] --> G
  E -->|no| G[Redirect to next]
```

---

## 2. Service booking end-to-end

Actors: customer. Endpoints: `catalogue.*`, `cart.*`, `bookings.create`, `payments.verify`, `payments.retry`.

### 2.1 Discover and add to cart
1. Home / catalogue -> service detail (`catalogue.service`).
2. Pick options and quantity -> `cart.addItem(serviceId, optionIds, qty)`; toast "Added to cart".
   - **D** not logged in: keep item in local cart; prompt login at checkout.
3. Cart (`cart.get`): edit quantities (`cart.updateItem`), remove (`cart.removeItem`), apply coupon.

### 2.2 Coupon
4. Enter code -> `cart.applyCoupon(code)`.
   - Success: breakdown updates; show `couponMessage`.
   - **F** 422 invalid/expired/min-amount not met/first-booking-only/usage limit -> inline error with server message; cart unchanged.
   - Remove -> `cart.removeCoupon()`.

### 2.3 Checkout steps (Stepper: Address, Slot, Payment, Review)
5. Address: list `customer.addresses`; add new via drawer (`customer.createAddress`). On select -> `catalogue.checkArea(pincode)`.
   - **F** not serviceable -> InlineAlert "We don't serve this pincode yet", block Next.
6. Slot: date strip (today .. `booking.maxDaysAhead`), `catalogue.slots(serviceIds, date, areaId)`. Unavailable slots disabled with `capacityLeft` hint if present.
   - **F** no slots that day -> EmptyState "No slots on this day. Try another date."
7. Payment: RadioGroup of methods; `PAY_AFTER_SERVICE` shown only when `AppSettings.booking.payAfterServiceEnabled`.
8. Review: `cart.quote({ addressId, slotId, couponCode, paymentMethod })` renders the server `PriceBreakdown`; instructions textarea; T&C consent checkbox.
   - **F** quote 422 (coupon no longer valid, slot gone) -> InlineAlert + step link back.

### 2.4 Create booking
9. Confirm -> `bookings.create(...)` with `Idempotency-Key`. Button `loading`, double submit disabled.
   - **F** 409 `SLOT_UNAVAILABLE` -> modal "That slot just filled up", return to Slot step with slots refreshed.
   - **F** 422 coupon -> as 2.2, return to Review.
   - **F** network timeout -> retry same idempotency key (safe); if still failing, show ErrorState; on next load `bookings.list` reveals whether it was created.
10. **D** paymentMethod == PAY_AFTER_SERVICE -> booking status `PENDING`/`CONFIRMED`, paymentStatus `PAY_AFTER_SERVICE`; go to confirm screen. End.
11. Otherwise response includes `payment { gatewayOrderId, amount, key }` -> open gateway checkout (web SDK / Flutter SDK).
12. Gateway returns -> `payments.verify({ bookingId, gatewayPaymentId, gatewayOrderId, signature })` (idempotent). Frontend never trusts the gateway callback alone.
    - Success `PAID` -> confirm screen `/checkout/confirm/:bookingId`.
    - **F** `FAILED` or user dismissed -> confirm screen in "Payment pending" variant with "Retry payment" -> `payments.retry(bookingId)` -> back to step 11. Booking remains `PENDING` with `paymentStatus FAILED`; server-side expiry of unpaid bookings is an open decision (see 07).
    - **F** verify network error -> show "Checking payment..." and poll `bookings.get` until `paymentStatus` resolves or user leaves; never show success before server confirms.
13. Confirm screen: reference, slot, address, breakdown, "Track booking" link. Cart cleared by server.

```mermaid
sequenceDiagram
  participant C as Customer
  participant FE as App
  participant API as Backend
  participant GW as Gateway
  C->>FE: Confirm booking
  FE->>API: POST /me/bookings (Idempotency-Key)
  alt slot gone
    API-->>FE: 409 SLOT_UNAVAILABLE
    FE-->>C: Back to slot step
  else pay after service
    API-->>FE: booking (PAY_AFTER_SERVICE)
    FE-->>C: Confirmation
  else online payment
    API-->>FE: booking + payment order
    FE->>GW: open checkout
    GW-->>FE: paymentId, signature
    FE->>API: POST /me/payments/verify
    API->>GW: verify signature/capture
    alt PAID
      API-->>FE: PAID
      FE-->>C: Confirmation
    else FAILED
      API-->>FE: FAILED
      FE-->>C: Retry payment
      FE->>API: POST /me/bookings/:id/payment/retry
    end
  end
```

---

## 3. Cancellation and reschedule (policy-driven)

Policy source: `AppSettings.booking.freeCancellationHours`, `cancellationFeePercent`, `rescheduleLimit`; per-booking `canCancelUntil`, `canRescheduleUntil`. UI enables actions from `customerActions[status]` AND the server timestamps.

### 3.1 Customer cancel
1. Booking detail -> "Cancel booking" (visible when `customerActions[status]` includes `cancel`).
2. ConfirmDialog shows policy text built from settings: free until `canCancelUntil`, otherwise fee `cancellationFeePercent`% (text only; amount comes from server on success).
3. Reason (Select + optional text) -> `bookings.cancel(id, reason)`.
   - **F** 409 `INVALID_TRANSITION` (technician already on the way / window passed) -> InlineAlert with server message; refresh booking.
4. **S** Server sets `CANCELLED`; if paid, `paymentStatus REFUND_PENDING` then `REFUNDED` when gateway confirms. UI shows refund status badge and policy copy from `legal.refundPolicy`.

### 3.2 Customer reschedule
1. "Reschedule" visible when allowed and `now < canRescheduleUntil`.
2. Slot picker (`catalogue.slots`) -> `bookings.reschedule(id, slotId)`.
   - **F** 409 `SLOT_UNAVAILABLE` -> refresh slots.
   - **F** 409 `RESCHEDULE_LIMIT` -> InlineAlert "You've reached the reschedule limit; contact support".
   - **F** 409 `INVALID_TRANSITION` -> refresh.
3. **S** Assigned technician (if any) is notified; whether assignment is kept or reset is an open decision (07).

### 3.3 Admin cancel / reschedule
- `admin.bookings.cancel(id, reason, refund)` with ConfirmDialog; refund checkbox triggers 3.4-style refund.
- `admin.bookings.reschedule(id, slotId, reason)` bypasses customer limits (admin override; audit-logged).

---

## 4. Technician onboarding and KYC

Endpoints: `auth.requestOtp/verifyOtp` (audience TECHNICIAN), `technician.register`, `technician.uploadKyc`, `technician.updateBank`, `technician.submitKyc`, `technician.profile`; admin `admin.technicians.kycDocumentUrl`, `reviewKyc`.

```mermaid
stateDiagram-v2
  [*] --> Registered: register
  Registered --> SUBMITTED: submitKyc
  SUBMITTED --> UNDER_REVIEW: admin opens review
  UNDER_REVIEW --> APPROVED: reviewKyc APPROVED
  UNDER_REVIEW --> REJECTED: reviewKyc REJECTED
  REJECTED --> SUBMITTED: fix docs, submitKyc
  APPROVED --> SUSPENDED: setStatus SUSPEND
  SUSPENDED --> APPROVED: setStatus REACTIVATE
```

1. OTP login (as flow 1, audience `TECHNICIAN`). `isNewUser` -> `/register/1`.
2. Wizard (4 steps, each validated with zod, draft persisted locally):
   1. Personal: name, email (optional), experience years.
   2. Skills + categories (`catalogue.categories`).
   3. Service areas (`catalogue.areas`), at least one.
   4. Address + emergency contact.
   Submit -> `technician.register(data)`. **F** 422 -> map `details` to fields; jump to first invalid step.
3. KYC screen: required docs AADHAAR, PAN, PHOTO; optional DRIVING_LICENCE, ADDRESS_PROOF, CERTIFICATE (the required set is a backend decision; UI reads `required` flags if provided, else the above default). Each upload -> `technician.uploadKyc(type, file)`; show thumbnail + status `PENDING`.
   - **F** 413 too large / 415 type -> inline error on that tile; client pre-checks size and mime.
4. Bank details -> `technician.updateBank`. IFSC format validated client-side (`^[A-Z]{4}0[A-Z0-9]{6}$`).
5. "Submit for verification" enabled when required docs + bank present -> `technician.submitKyc()` -> `kycStatus SUBMITTED`. Land on `/verification`.
6. Admin: dashboard "Pending approvals" -> `/technicians/:id/kyc`. Opening the review moves status to `UNDER_REVIEW` (server action on first `kycDocumentUrl` fetch or explicit; open question in 05).
7. Admin views each document via short-lived signed URL (`kycDocumentUrl`), marks `VERIFIED`/`REJECTED` with note, then decision:
   - APPROVED -> `reviewKyc(id, 'APPROVED', undefined, documents)`; technician gets push; app gate opens `/dashboard`.
   - REJECTED -> `reviewKyc(id, 'REJECTED', reason, documents)`; technician sees reason and per-document notes; rejected tiles show "Re-upload".
8. Resubmit: technician replaces rejected docs -> `submitKyc()` -> `SUBMITTED` again. Loop until approved.
9. Suspension (`admin.technicians.setStatus(id,'SUSPEND',reason)`) locks the app to `/verification` with support contact; reactivation restores.

---

## 5. Job request dispatch

Endpoints: `admin.bookings.suggestions`, `admin.bookings.assign`, `admin.bookings.unassign`, `technician.requests`, `technician.respondRequest`, `admin.scheduling.board`. Timeout: `AppSettings.booking.technicianResponseSeconds`; `JobRequest.expiresAt` is authoritative.

```mermaid
flowchart TD
  A[Booking CONFIRMED / PENDING] --> B{autoAssign on?}
  B -->|yes| C[System picks top suggestion]
  B -->|no| D[Admin opens assignment panel]
  D --> E[GET suggestions]
  E --> F[Admin assigns technician]
  C --> G[TECHNICIAN_ASSIGNED + JobRequest sent]
  F --> G
  G --> H{Technician response}
  H -->|accept| I[TECHNICIAN_ACCEPTED]
  H -->|decline| J[Unassigned, reason logged]
  H -->|timeout expiresAt| J
  J --> K{autoAssign?}
  K -->|yes, next candidate| C
  K -->|no / exhausted| L[Flag unassigned, notify admin]
  L --> D
```

Admin steps
1. `/bookings/:id` assignment panel -> `suggestions(id)` returns ranked `TechnicianSuggestion[]` (score, distance, reasons, conflicts). Conflicts render as warning badges; a suggestion with conflicts needs an explicit confirm.
2. Assign -> `assign(id, technicianId, note)` (idempotent).
   - **F** 409 `TECHNICIAN_BUSY` -> InlineAlert, refresh suggestions.
   - **F** 409 `INVALID_TRANSITION` (booking cancelled meanwhile) -> refresh.
3. Booking -> `TECHNICIAN_ASSIGNED`; timeline event; technician receives push.

Technician steps
4. `/requests` shows `JobRequest` cards with countdown to `expiresAt`, expected earnings, distance.
5. Accept -> `respondRequest(id, true)` -> returns `Booking` (`TECHNICIAN_ACCEPTED`), navigate to job.
   - **F** 409 `REQUEST_EXPIRED` / already reassigned -> toast "This request is no longer available", remove card.
6. Decline -> reason sheet -> `respondRequest(id, false, reason)` -> returns null; card removed.
7. Timeout -> card auto-removes at `expiresAt`; server unassigns.

Reassign
8. Admin `unassign(id, reason)` at any time before `IN_PROGRESS` (ConfirmDialog) -> booking back to `CONFIRMED` with `REASSIGNED` timeline event -> repeat from step 1. Scheduling board supports drag-to-assign calling the same `assign`.

Open decisions: auto-assignment ranking rules, retry count, fallback behaviour (07).

---

## 6. Job execution

Endpoints: `technician.job`, `updateStatus`, `verifyStartOtp`, `checklist`, `uploadPhoto`, `addExtraWork`, `collectPayment`, `reportIssue`, `updateLocation`; customer `bookings.get`, `technicianLocation`, `approveExtraWork`. Status machine enforced server-side: `TECHNICIAN_ACCEPTED -> ON_THE_WAY -> ARRIVED -> IN_PROGRESS -> COMPLETED`.

1. Job detail shows next-action button only for the valid next transition.
2. "On the way" -> `updateStatus(id, 'ON_THE_WAY', {lat,lng})`. App starts periodic `updateLocation` (interval and battery policy: open decision). Customer tracking screen polls `technicianLocation`.
3. "Arrived" -> `updateStatus(id, 'ARRIVED')`. Customer is notified; customer booking detail shows `startOtp`.
4. Start: technician enters OTP from customer -> `verifyStartOtp(id, otp)`.
   - **F** 422 wrong OTP -> inline error; attempt limit server-side.
   - Success -> `IN_PROGRESS`.
5. Checklist: toggle items -> `checklist(id, items)` (debounced PUT). Required items block completion.
6. Photos: before/after -> `uploadPhoto(id, phase, file)`; compress client-side; show upload progress; **F** retry per tile.
7. Extra work (optional): technician adds line items -> `addExtraWork(id, items)`; booking `extraWork[]` with `approvedByCustomer=false`.
   - Customer gets push; booking detail shows approval card -> `approveExtraWork(id, true|false)`.
   - Technician screen shows "Awaiting approval"; polls or receives push. Declined items are shown struck through and excluded from total.
8. Complete -> `updateStatus(id, 'COMPLETED')`.
   - **F** 409 `CHECKLIST_INCOMPLETE` / `EXTRA_WORK_PENDING` / `INVALID_TRANSITION` -> InlineAlert naming the blocker.
   - Any out-of-order call -> 409 `INVALID_TRANSITION`; UI refetches job and re-renders correct step.
9. **D** Payment collection:
   - `paymentStatus PAID` -> skip; show "Paid online".
   - `PAY_AFTER_SERVICE` -> "Collect payment" sheet: CASH or UPI (+ reference) -> `collectPayment(id, method, reference)` (idempotent). Amount shown from server `breakdown.total` including approved extra work.
   - **F** customer cannot pay -> `reportIssue(id, 'PAYMENT', ...)`; booking stays COMPLETED with paymentStatus PENDING for admin follow-up.
10. **S** Earnings credit: server writes `LedgerEntry CREDIT` and `COMMISSION` using the commission rule in force at booking time, snapshotted into `Booking.commission { platform, technician, ratePercent }`. Technician job detail shows the snapshot; earnings summary `pending` increases until the server moves it to `available` (settlement delay: open decision).
11. Customer: rate (`bookings.review`) and download invoice (`bookings.invoice`).
12. Issues at any step: `reportIssue(id, reason, description)` creates a Complaint for admin.

```mermaid
stateDiagram-v2
  TECHNICIAN_ACCEPTED --> ON_THE_WAY: tech
  ON_THE_WAY --> ARRIVED: tech
  ARRIVED --> IN_PROGRESS: tech + customer OTP
  IN_PROGRESS --> COMPLETED: tech (checklist ok, extra work resolved)
  COMPLETED --> [*]
```

---

## 7. Payout: request -> finance approval -> paid

Endpoints: `technician.requestPayout`, `technician.payouts`, `admin.payouts.list/get/approve/reject/markPaid`, `admin.payouts.ledger/adjust`. Policy: `AppSettings.commission.payoutMode`, `minPayout`, `payoutDay`.

1. Technician `/payouts`: shows `EarningsSummary.available`; "Request payout" enabled when `available >= minPayout` and `bank.verified` and no payout in `PENDING`/`PROCESSING`/`APPROVED`.
   - **D** `payoutMode == 'AUTO'` -> button hidden; copy explains automatic payout on `payoutDay`.
2. Amount input (default full available, max available) -> ConfirmDialog -> `requestPayout(amount)` (idempotent).
   - **F** 409 `PAYOUT_IN_PROGRESS` -> refresh list.
   - **F** 422 below minimum / exceeds available -> inline.
   - **S** Ledger `PAYOUT` entry (negative) reserves the amount; `available` drops immediately.
3. Finance `/payouts?status=PENDING`: review detail (`get` includes ledger). Approve -> `approve(id)` (idempotent) -> `APPROVED`. Reject -> reason -> `reject(id, reason)` -> `REJECTED`, ledger reversal credited back; technician sees reason.
4. **D** Manual payouts (bank transfer done outside the system): finance enters UTR -> `markPaid(id, reference, paidAt)` -> `PAID`. Automated payouts (gateway): server moves `APPROVED -> PROCESSING -> PAID` via webhook; UI only displays. Which mode: open decision.
5. Technician sees status transitions and `reference`; statement download via `technician.statement(month)`.
6. Adjustments: finance `adjust(technicianId, amount, reason)` (positive or negative, idempotent, audit-logged) appears as `ADJUSTMENT` ledger entry.

```mermaid
stateDiagram-v2
  [*] --> PENDING: technician requests
  PENDING --> APPROVED: finance approve
  PENDING --> REJECTED: finance reject
  APPROVED --> PROCESSING: gateway initiated (AUTO)
  APPROVED --> PAID: markPaid (MANUAL)
  PROCESSING --> PAID: webhook
  PROCESSING --> REJECTED: gateway failure, funds returned
```

---

## 8. Product order (shop)

Endpoints: `shop.*`, `payments.verify`, admin `admin.shop.updateOrderStatus`, `cancelOrder`, `adjustStock`.

1. Product detail -> `shop.addToCart(productId, qty)`. Cart shows `stock` per line; quantity capped at stock.
2. `/shop/checkout`: address, payment method, totals from `ProductCart` (server). Place order -> `shop.checkout(...)` (idempotent).
   - **S** Server reserves stock atomically for all lines.
   - **F** 409 `OUT_OF_STOCK` with `details { productId: [...] }` -> cart lines highlighted, quantities adjusted to available, user re-confirms.
3. Online payment as flow 2 steps 11-12 with `orderId`. **F** payment failed -> order `PLACED` with `paymentStatus FAILED`; retry from order detail; unpaid-order expiry: open decision (stock release timing).
4. Fulfilment (admin): `PLACED -> CONFIRMED -> PACKED -> SHIPPED (trackingRef) -> OUT_FOR_DELIVERY -> DELIVERED` via `updateOrderStatus`. Each step appends to `timeline`. Out-of-order -> 409 `INVALID_TRANSITION`.
5. Customer cancel (`shop.cancelOrder`) allowed while status in `PLACED`/`CONFIRMED` (server decides; UI shows button only when server flags allow). **S** Stock restored; paid amount -> `REFUND_PENDING -> REFUNDED`.
6. Admin cancel (`admin.shop.cancelOrder(id, reason, refund)`) at any pre-delivery stage; stock restored.
7. Returns (`RETURNED -> REFUNDED`): policy and flow are open decisions; UI shows statuses only.

---

## 9. Admin refund

Endpoints: `admin.bookings.refund`, `admin.bookings.get`, `admin.payments.get`. Permission: `payments:approve`.

1. Booking detail payment card -> "Issue refund" (enabled when `paymentStatus` is `PAID` or booking `CANCELLED` with paid amount).
2. Modal: amount (default full, max = paid amount minus previous refunds, server-validated), reason, mode:
   - `GATEWAY`: server calls gateway refund API; result async.
   - `MANUAL`: finance did a bank transfer; reference (UTR) required.
3. Confirm -> `refund(id, amount, reason, mode, reference)` (idempotent) -> returns `Transaction type REFUND`.
   - **F** 422 amount exceeds refundable -> inline.
   - **F** 409 `REFUND_IN_PROGRESS` -> show existing refund transaction.
   - **F** 502 gateway error -> ErrorState with retry (same idempotency key).
4. Booking shows `REFUND_PENDING` until gateway webhook flips to `REFUNDED`; timeline event `PAYMENT`; audit log entry; customer notified.
5. Partial refunds leave `paymentStatus PAID` with a refund transaction listed; UI shows "Partially refunded {amount}" from transactions.

```mermaid
sequenceDiagram
  participant A as Admin
  participant API as Backend
  participant GW as Gateway
  A->>API: POST /admin/bookings/:id/refund (Idempotency-Key)
  API->>GW: refund request
  GW-->>API: accepted (async)
  API-->>A: Transaction REFUND, booking REFUND_PENDING
  GW-->>API: webhook refund.processed
  API-->>A: booking REFUNDED (on next fetch)
```
