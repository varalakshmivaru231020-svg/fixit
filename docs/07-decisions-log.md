# FixiT decisions log

Every open business and technical decision the frontends depend on. Recommendations are the frontend team's suggestions, not decisions; nothing below is implemented as a hard-coded value. Owner: **Client** (business policy) or **Supreme One** (engineering). Status is `Open` until the owner records a decision here with a date.

| # | Decision | Options | Recommendation (not a decision) | Owner | Status |
|---|---|---|---|---|---|
| D-01 | Database | PostgreSQL; MySQL; MongoDB; managed (RDS/Cloud SQL/Supabase/Neon) | Managed PostgreSQL: relational model fits bookings/ledger/status machines; strong constraints for idempotency and stock | Supreme One | Open |
| D-02 | Payment gateway | Razorpay; PayU; Stripe (India) | Razorpay for UPI/cards/netbanking/wallet coverage and payouts API (enables D-05 AUTO later); contract already types `paymentGateway: 'RAZORPAY' | 'PAYU' | 'STRIPE'` | Client (commercials) + Supreme One (integration) | Open |
| D-03 | Hosting | AWS; GCP; Azure; Vercel/Netlify (web) + managed backend; single VPS | Static web apps on a CDN host (Vercel/Netlify/CloudFront) with backend on a managed container service in an Indian region; object storage with signed URLs for KYC/photos/invoices | Supreme One | Open |
| D-04 | SMS / OTP provider | MSG91; Twilio; Kaleyra; Gupshup; Firebase Auth phone | MSG91 or Kaleyra (DLT-registered templates, India pricing); abstract behind backend so provider swaps do not touch frontends | Client (cost) + Supreme One | Open |
| D-05 | Payouts: manual vs automated | MANUAL (finance approves, transfers via bank, marks paid with UTR); AUTO (gateway payouts after approval); hybrid | Launch MANUAL with approval queue (already in contract); move to AUTO once volume justifies; keep `payoutMode` setting switchable | Client | Open |
| D-06 | Commission percentage and structure | Flat global %; per category; per service; min platform fee; tiered by technician rating/volume | Start with global default + category overrides (contract supports GLOBAL/CATEGORY/SERVICE rules and `minPlatformFee`); snapshot rate on each booking | Client | Open |
| D-07 | Commission snapshot timing | At booking creation; at completion; recalculated | At completion using rule in force at booking creation time; extra work uses same rate | Client + Supreme One | Open |
| D-08 | Earnings settlement / hold period | Immediate available; T+N days; after customer review window | Define a short hold (T+N) to allow complaints; expose as `pending` -> `available` only | Client | Open |
| D-09 | Minimum payout amount, payout day | Any amount; fixed minimum; weekly/fortnightly/monthly day | Minimum threshold + weekly payout day; configurable in settings (already modelled) | Client | Open |
| D-10 | Auto-assignment rules | Manual only; auto-suggest with admin confirm; full auto with fallback | Phase 1: suggestions + manual assign; Phase 2: auto-assign toggle with ranking (skill match, area, distance, load, rating) and timeout fallback to admin queue | Client (policy) + Supreme One (algorithm) | Open |
| D-11 | Technician response timeout and retry count | 60/120/300 s; retries 1-3 before admin alert | Configurable (`technicianResponseSeconds`); retry next candidate up to N then flag unassigned | Client | Open |
| D-12 | Service areas | Single city launch; multi-city; pincode-based; polygon/geo-based | Pincode-based areas per city (modelled); start with launch city pincodes; geo polygons later | Client | Open |
| D-13 | Slot capacity and operating hours | Capacity per area; per technician; per service; hours 8-20 vs 24h | Capacity derived from online approved technicians per area/category per slot; operating hours configurable; `capacityLeft` returned for scarcity hints | Client + Supreme One | Open |
| D-14 | Slot duration and booking horizon | 30/60/120 min; 7/14/30 days ahead | 60-min slots, 14 days ahead, configurable | Client | Open |
| D-15 | Cancellation policy | Free until X hours before; fixed fee; % fee; no refund within window; admin discretion | Free cancellation until N hours before slot; % fee after; no customer cancel once ON_THE_WAY; configurable (`freeCancellationHours`, `cancellationFeePercent`) | Client | Open |
| D-16 | Reschedule policy | Unlimited; limited count; cut-off before slot | Limited count (`rescheduleLimit`) with cut-off same as cancellation window; keep technician if available else re-dispatch | Client | Open |
| D-17 | Refund policy and timing | Automatic to source; manual; store credit; partial refunds | Automatic to source via gateway for online payments; manual with reference for cash; partial refunds allowed by admin with `payments:approve`; publish policy text in settings | Client | Open |
| D-18 | Unpaid booking / order expiry | Hold slot/stock indefinitely; auto-cancel after N minutes | Auto-cancel after N minutes (e.g. 15-30) releasing slot/stock; show countdown on confirm page | Client + Supreme One | Open |
| D-19 | Pay after service availability | Always; per service/category; per customer trust; off | On by default with toggle (`payAfterServiceEnabled`); consider restricting for first bookings later | Client | Open |
| D-20 | Taxes and invoicing | GST inclusive vs exclusive; per-item rate; invoice numbering; who issues (platform vs technician) | Exclusive display with tax line; per-service `taxRatePercent` with default; platform issues GST invoice PDF via signed URL | Client (CA input) | Open |
| D-21 | Product delivery | Own delivery; third-party courier; pickup; delivery fee rules | Third-party courier with manual tracking ref; flat delivery fee with free-above threshold; fee returned by server in `ProductCart.delivery` | Client | Open |
| D-22 | Product returns | No returns; N-day returns; defective only | Defective-only within N days via support ticket; admin sets RETURNED -> REFUNDED | Client | Open |
| D-23 | Support escalation | Tickets only; phone; chat; SLA tiers | Tickets with priority LOW/MEDIUM/HIGH; HIGH for active-job issues; SLA targets per priority; complaints auto-created from technician issue reports | Client | Open |
| D-24 | Data retention and account deletion | Immediate delete; soft delete with N-day grace; anonymise | Soft delete with grace period, then anonymise personal data while retaining financial records for statutory period | Client (legal) + Supreme One | Open |
| D-25 | KYC required documents | AADHAAR + PAN + PHOTO; plus address proof; police verification | AADHAAR, PAN, PHOTO required; others optional; set configurable and exposed to the app | Client | Open |
| D-26 | Technician location tracking cadence and retention | Every 10/30/60 s while ON_THE_WAY; keep N days | 30 s while ON_THE_WAY only; retain 30 days; customer ETA computed server-side | Client (privacy) + Supreme One | Open |
| D-27 | Refresh token storage (web) | httpOnly cookie + CSRF token; token in JS memory/localStorage | httpOnly secure cookie with SameSite and CSRF header for refresh; access token in memory | Supreme One | Open |
| D-28 | Push notifications | FCM only; FCM + APNs direct; OneSignal | FCM for Android and iOS (via APNs) with standard payload `{ type, entityId, link }` | Supreme One | Open |
| D-29 | Maps provider | Google Maps; Mapbox; OpenStreetMap | Google Maps (geocoding quality in India); `mapsEnabled` toggle keeps UI functional without it | Client (cost) + Supreme One | Open |
| D-30 | Admin MFA | Mandatory for all; mandatory for SUPER_ADMIN/FINANCE; optional | Mandatory for SUPER_ADMIN and FINANCE_MANAGER, optional for others; TOTP | Client + Supreme One | Open |
| D-31 | Dark mode | Ship light only; user toggle; system | Light only at launch; tokens already support dark for later | Client | Open |
| D-32 | Coupon deletion semantics | Hard delete; deactivate only once used | Deactivate once `usedCount > 0` | Supreme One | Open |
| D-33 | Mobile certificate pinning | None; pin leaf; pin intermediate | Pin intermediate CA with remote kill-switch | Supreme One | Open |
| D-34 | Walk-in / phone bookings by admin | Not supported; admin creates customer + booking | Support with `POST /admin/customers` (to be added to contract) and OTP-less customer record | Client | Open |

## How to close a decision
1. Owner records the decision, date and rationale in a new "Decision" column or a note under the table.
2. If the decision changes a contract shape, update `packages/api-client/src/endpoints.ts`/`types.ts` and `docs/05-api-contract.md`.
3. If it changes policy values, they live in `AppSettings` (admin Settings UI), never in frontend code.
