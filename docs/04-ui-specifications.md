# FixiT UI specifications

Page-by-page spec for all four apps. Each screen lists: layout regions, components (`@fixit/ui` names; Flutter uses the `Fx*` equivalents), data source (functions in `endpoints.ts`), states, validations, actions with API calls, permissions, responsive behaviour.

Global rules applied to every screen (not repeated below)
- States: loading = skeleton matching layout; empty = `EmptyState` with specific copy and next action; error = `ErrorState` with retry (offline variant when `navigator.onLine` false); success = toast or inline confirmation.
- Mutations: button `loading`, double-submit blocked, `Modal locked` while running, invalidate affected query keys, toast on success and error.
- Forms: react-hook-form + zod (`schemas.ts` per feature), validate on blur and submit, errors inline via `FormField`.
- Money via `formatMoney`; dates via `formatDate*`; statuses via `StatusBadge`.
- Lists: paginated (`Paginated<T>`), filters in URL query, `DataTable` -> cards under 768px.
- Guards: unauthenticated -> login with `?next=`; admin routes additionally check `can(permission)`.

Query key convention: `['admin'|'customer'|'tech', module, ...params]`.

---

# A. Admin web

Shell: `AppShell` = sidebar (nav groups: Overview, Operations, Catalogue, Finance, Shop, Support, Reports, Access, Settings; collapsible 256/72; active item `bg-secondary-soft`), topbar (global search `SearchInput` with result groups bookings/customers/technicians, notifications `Menu`, user `Menu` with Profile/Logout). Sidebar hides items the user lacks `*:view` for. Breakpoint: below 1024 sidebar collapsed; below 768 sidebar becomes a `Drawer`.

## A1. Login `/login`
- Regions: centred `Card` (max 420px) with `Logo`, title, form; brand panel on left at >= 1024.
- Components: FormField, Input (email, password with show/hide IconButton), Checkbox "Remember me", Button primary fullWidth, InlineAlert, link to forgot password.
- Data: `auth.adminLogin(email, password, mfaCode?)`.
- States: idle; submitting; `mfaRequired` -> second step with 6-digit Input (mono) and "Back"; error InlineAlert danger ("Incorrect email or password" for 401; lockout message for 423/429).
- Validation: email format; password min 8.
- Actions: Sign in -> store session + `user`; redirect `?next` or `/`.
- Responsive: single column < 1024.

## A2. Forgot / reset password `/forgot-password`, `/reset-password`
- Components: FormField + Input, Button, InlineAlert success ("If the account exists, we sent a link").
- Data: `auth.adminForgotPassword(email)`, `auth.adminResetPassword(token, password)`.
- Validation: password min 8, one number; confirm match. Invalid/expired token -> ErrorState with link to request again.

## A3. Dashboard `/`
- Regions: page header (title, date range `Select` daily/weekly/monthly); KPI grid; two charts; two columns: recent bookings + pending approvals; payment method split.
- Components: SectionHeading, Stat x 8 (customers, technicians online/active, bookings today with delta, unassigned, revenue today/month, commission month, pending payouts, low stock), Card, recharts Line (bookings) + Area (revenue) using `chartPalette`, DataTable (recent bookings, dense), list of technician rows with Avatar + StatusBadge + "Review" Button, donut (payments).
- Data: `admin.dashboard.metrics`, `bookingsSeries(range)`, `revenueSeries(range)`, `categoryPerformance`, `recentBookings`, `pendingApprovals`, `paymentStats`.
- States: each card independent (skeleton per card; error per card with retry).
- Actions: Stat click -> filtered list (e.g. unassigned -> `/bookings?status=unassigned`); Review -> `/technicians/:id/kyc`.
- Permissions: `dashboard:view`; finance stats hidden without `payments:view`.
- Responsive: KPI grid 4/2/1 columns; charts stack < 1024.

## A4. Bookings list `/bookings`
- Regions: header (title, count, "New booking" Button, "Export" Button); filter bar (SearchInput q, Select status incl. "Unassigned", Select payment status, Select category, technician combobox, date range); Tabs quick filters (All, Today, Unassigned, In progress, Completed, Cancelled) mapped to query; DataTable; Pagination.
- Columns: reference (mono), customer (Avatar + name + maskPhone), services (first + "+n"), slot (`formatDateTime`), technician or "Unassigned" Badge warning, status StatusBadge, payment StatusBadge, total `formatMoney`, row Menu (View, Assign, Cancel).
- Data: `admin.bookings.list(params)`; export `admin.bookings.export(params)` -> open `url`.
- States: empty "No bookings match these filters" with "Clear filters".
- Actions: row click -> detail; Assign opens assignment Drawer (see A5); Cancel opens ConfirmDialog (A5).
- Permissions: `bookings:view`; New needs `bookings:create`; Export `bookings:export`.
- Responsive: mobileCard shows reference, customer, slot, status, total.

## A5. Booking detail `/bookings/:id`
- Regions: Breadcrumbs; header (reference, StatusBadge x2, created `formatRelative`, action Menu: Reschedule, Cancel, Download invoice, Add note); 2-column at >= 1024: left = Items card (table with option names, qty, unit, line), Price breakdown card (`KeyValue` from `breakdown`; extra work rows with approval Badge), Photos card (before/after grid), Timeline card (`Timeline` from `booking.timeline`); right = Customer card (Avatar, name, phone call link, link to customer), Address card (map thumbnail if `mapsEnabled`), Schedule card (slot, duration), Assignment card, Payment card, Notes/Instructions card.
- Assignment card: if no technician -> "Suggest technicians" Button -> list of `TechnicianSuggestion` rows (Avatar, name, Rating, distance, score Badge, reasons as text, conflicts as warning Badges) with "Assign" Button; "Pick manually" opens technician search Drawer. If assigned -> technician row + "Unassign" ghost Button (ConfirmDialog with reason Textarea). Status progress `Stepper` (Pending, Confirmed, Assigned, Accepted, On the way, Arrived, In progress, Completed).
- Payment card: method, status, gateway ref, transactions list; "Issue refund" Button (see A5a). For PAY_AFTER_SERVICE bookings where the technician could not record collection, no admin endpoint exists yet; the UI offers "Add note" only and the gap is tracked in 05 open question 12.
- Data: `admin.bookings.get(id)`, `suggestions(id)`, `assign(id, techId, note)`, `unassign(id, reason)`, `reschedule(id, slotId, reason)` (slot picker Modal using `catalogue.slots`), `updateStatus(id, status, note)` (admin override Menu, only transitions allowed by status table in 05), `cancel(id, reason, refund)`, `addNote(id, note)`, `invoice(id)`, `refund(...)`.
- States: 404 -> ErrorState "Booking not found" with back link; 409 on actions -> InlineAlert + refetch.
- Validations: cancel reason required (min 5 chars); note min 2; refund amount > 0 and <= refundable.
- Permissions: view `bookings:view`; assign/unassign/reschedule/status/cancel `bookings:edit`; refund `payments:approve`.
- Responsive: single column < 1024, right column cards move above timeline.

### A5a. Refund modal
- Modal size sm: amount Input (prefix INR, default full), RadioGroup mode GATEWAY/MANUAL, reference Input (required when MANUAL), reason Textarea; footer Cancel + Button danger "Refund {amount}".
- `admin.bookings.refund(id, amount, reason, mode, reference)`; success toast, booking refetch.

## A6. New booking `/bookings/new`
- Regions: Stepper (Customer, Services, Address and slot, Payment, Review) in a single page with collapsible sections.
- Customer: SearchInput by phone/name (`admin.customers.list({q})`), select row; or "Create customer" inline (name, phone) - note: no admin customer-create endpoint exists; flagged in 05 open questions. Services: category Select -> service multi-select with options and qty (`admin.catalogue.services`). Address: `admin.customers.get(id).addresses` RadioGroup cards. Slot: date + `catalogue.slots`. Payment: RadioGroup. Review: server quote is unavailable for admin (open question); show item sum as "estimate" labelled clearly, final from created booking.
- Submit `admin.bookings.create(data)` (idempotent) -> navigate to detail.
- Validation: customer, >= 1 item, address, slot required.
- Permission: `bookings:create`.

## A7. Scheduling board `/scheduling`
- Regions: toolbar (date picker with prev/next, "Today", Select category, Select area, legend); board: left frozen column technicians (Avatar, name, online dot), horizontal time axis (operating hours from `AppSettings.booking.operatingHours`, slot width = `slotDurationMinutes`), job blocks coloured by status tone; right rail "Unassigned" list of booking cards (draggable).
- Components: Card, Avatar, StatusBadge, Tooltip (block hover: customer, service, address), Drawer (click block -> summary + "Open booking").
- Data: `admin.scheduling.board(date, {categoryId, areaId})`, `admin.settings.get` (hours); assign via `admin.bookings.assign`; move between technicians = unassign + assign (ConfirmDialog).
- States: empty day "No bookings on this date"; unassigned empty "All bookings assigned".
- Interaction: drag unassigned card onto a technician row at the booking's time -> ConfirmDialog -> assign. Keyboard alternative: card "Assign" Menu listing technicians.
- Permissions: `bookings:view`; drag needs `bookings:edit`.
- Responsive: < 1024 board scrolls horizontally inside its container; < 768 falls back to list grouped by technician with Assign buttons.

## A8. Customers list `/customers`, detail `/customers/:id`
- List: SearchInput (name/phone), Select status; DataTable columns: customer (Avatar), phone (maskPhone), bookings, orders, total spent, joined, status; `admin.customers.list`.
- Detail: header (Avatar lg, name, phone, email, status StatusBadge, Menu: Deactivate/Activate with reason ConfirmDialog -> `setStatus`); Stat row (bookings, orders, spent, rating); Addresses card (KeyValue per address); Tabs: Bookings (`customers.bookings`, DataTable), Orders (`customers.orders`), Transactions (`customers.transactions`), Tickets (`customers.tickets`, list with status Badge, link to `/support`).
- Permissions: view `customers:view`; status `customers:edit`.

## A9. Technicians list `/technicians`
- Filters: SearchInput, Select kycStatus, Switch "Online only", Select category, Select area. Columns: technician (Avatar, name, phone), categories (Badges, +n), areas, KYC StatusBadge, online Badge, rating `Rating`, jobs completed, load (currentLoad), joined. Row Menu: View, Review KYC, Suspend.
- Data: `admin.technicians.list`. "Add technician" -> A10.
- Permissions: `technicians:view`; add `technicians:create`.

## A10. Technician create/edit `/technicians/new`, edit Drawer
- Fields: name, phone (+91, 10 digits), email, experience years (0-50), skills (chip input), categories (multi Checkbox from `admin.catalogue.categories`), areas (multi from `admin.catalogue.areas`).
- `admin.technicians.create` / `update`. 409 DUPLICATE phone -> inline error on phone.
- Permission: `technicians:create` / `technicians:edit`.

## A11. Technician detail `/technicians/:id`
- Header: Avatar xl, name, phone, KYC StatusBadge, online Badge, Rating, Menu (Edit, Suspend/Reactivate with reason, Review KYC).
- Stat row: jobs completed, jobs this month, rating, current load.
- Tabs: Overview (KeyValue: skills, categories, areas, experience, joined, last active, bank masked + verified Badge), KYC (A12 inline), Jobs (`technicians.jobs` DataTable), Reviews (`technicians.reviews` list with Rating), Earnings (`technicians.earnings` -> Stat row + ledger DataTable), Payouts (`technicians.payouts` DataTable with StatusBadge), Schedule (date picker + `technicians.schedule` list).
- Permissions: view `technicians:view`; edit/suspend `technicians:edit`; KYC `technicians:approve`.

## A12. KYC review `/technicians/:id/kyc`
- Regions: left = document list (KycDocTile: type label, fileName, uploadedAt, status Badge, note); centre = viewer (image/PDF iframe from signed URL, zoom, rotate IconButtons); right = decision panel.
- Decision panel: per-document RadioGroup VERIFIED/REJECTED + note Input; overall: Button primary "Approve technician", Button danger "Reject" (reason Textarea required, min 10 chars); InlineAlert listing docs still PENDING (approve disabled until all required verified).
- Data: `admin.technicians.get`, `kycDocumentUrl(id, docId)` (fetched on select; refetch on `expiresAt`), `reviewKyc(id, decision, reason, documents)`.
- States: no documents -> EmptyState "Technician has not uploaded documents"; URL expired -> inline "Reload document".
- Permission: `technicians:approve`.
- Responsive: < 1024 stacked: list -> viewer -> decision; viewer full width.

## A13. Catalogue: categories `/catalogue/categories`
- Sortable list (drag handle, keyboard up/down) of categories: icon (lucide from iconKey), image thumb, name, servicesCount, active Switch. "Add category" -> Drawer form: name, iconKey (icon picker), image upload (`uploadImage`), description, displayOrder, active.
- Data: `admin.catalogue.categories`, `createCategory`, `updateCategory`, `reorderCategories(ids)` (optimistic, revert on error).
- Permission: `services:view` / `services:edit`.

## A14. Services list `/catalogue/services`, editor `/catalogue/services/new|:id`
- List: Select category, Switch active, SearchInput; columns image, name, category, price, visit fee, duration, rating, completed, active Switch (inline `updateService`).
- Editor (two-column form): Basics (name, category Select, description Textarea, tags chips, images multi-upload with reorder and alt); Pricing (price, visitFee, taxRatePercent 0-100, warrantyDays, additionalCharges repeater label/amount/optional Checkbox, options repeater name/price/description); Availability (durationMinutes step 15, serviceAreaIds multi, active Switch). Sticky footer: Cancel, Save.
- Validation: name 3-80; price >= 0 integer paise (input in rupees, converted once at submit boundary; display back via formatMoney); duration 15-600; at least one image; at least one area.
- Data: `admin.catalogue.service(id)`, `createService`, `updateService`, `uploadImage`.
- Permission: `services:create` / `services:edit`.

## A15. Service areas `/catalogue/areas`
- DataTable: name, city, pincodes count (Tooltip full list), active Switch. Drawer form: name, city, pincodes (chip input, 6 digits each, unique), active.
- Data: `admin.catalogue.areas`, `createArea`, `updateArea`.
- Permission: `services:edit`.

## A16. Commission rules `/pricing/commissions`
- Regions: InlineAlert info showing default rate from settings; DataTable rules: scope Badge (GLOBAL/CATEGORY/SERVICE), scope name, rate %, min platform fee, effective from, active Switch; "Add rule" Drawer: scope RadioGroup, scope target Select (categories/services), ratePercent (0-100, 2 decimals), minPlatformFee, effectiveFrom date, active. Preview card: amount Input + optional service Select -> `preview(amount, serviceId)` shows platform/technician/tax split.
- Data: `admin.pricing.commissionRules`, `createCommissionRule`, `updateCommissionRule`, `preview`.
- Permission: `pricing:view` / `pricing:edit`.

## A17. Coupons `/coupons`
- List: SearchInput code, Switch active; columns code (mono, copy IconButton), type/value, min amount, validity, used/limit, active, Menu (Edit, Delete ConfirmDialog).
- Drawer form: code (uppercase, 3-20, alnum), description, type RadioGroup PERCENT/FLAT, value (PERCENT 1-100; FLAT paise), maxDiscount (PERCENT only), minAmount, validFrom/validTo (to > from), usageLimit, perUserLimit, eligibleServiceIds multi (empty = all), firstBookingOnly Switch, active Switch.
- Data: `admin.coupons.list/create/update/delete`. 409 DUPLICATE code -> inline.
- Permission: `coupons:*`.

## A18. Banners `/banners`
- Ordered card grid (image 16:9, title, schedule, active Badge, action type) with reorder (displayOrder edit) and Menu (Edit, Delete). Drawer form: title, description, image upload (recommended 1600x900), actionType Select, actionValue (service/category picker, URL, coupon code depending on type), startsAt/endsAt, displayOrder, active.
- Data: `admin.banners.list/create/update/delete`, `admin.catalogue.uploadImage`.
- Permission: `banners:*`.

## A19. Payments `/payments`, `/payments/:id`
- List filters: status, method, type, date range; Stat row (sum success, refunds, failed count - computed server-side? No endpoint; show counts from `total` only, otherwise omit). Columns: reference, type Badge, customer, booking/order link, amount (refund negative, danger), method, status, gateway ref, created. Buttons: "Reconcile" (date range Modal -> `reconcile(from,to)` -> result Modal with matched count and mismatched DataTable), "Export".
- Detail: KeyValue transaction fields; webhook events Timeline (event, at, verified Badge).
- Data: `admin.payments.list/get/reconcile/export`.
- Permission: `payments:view`; reconcile `payments:approve`; export `payments:export`.

## A20. Payouts `/payouts`, `/payouts/:id`, ledger `/payouts/ledger/:technicianId`
- List: Stat row from `summary` (pending amount/count, paid this month, total earnings, total deductions); Tabs by status; columns technician (Avatar), amount, bank masked, requested, status, processed, reference, row actions Approve / Reject / Mark paid (per status rules in 05). Bulk select approve (sequential calls, progress toast).
- Detail: payout KeyValue + ledger DataTable snapshot; action footer.
- Approve ConfirmDialog; Reject Modal reason (min 5); Mark paid Modal: reference (UTR, required), paidAt datetime (default now, not future).
- Ledger page: technician header, balance Stat, DataTable (at, type Badge, description, amount signed, balance after, booking link), "Add adjustment" Modal (amount signed, reason min 5) -> `adjust`.
- Data: `admin.payouts.list/summary/get/approve/reject/markPaid/ledger/adjust`.
- Permission: `payouts:view`; approve/reject/markPaid `payouts:approve`; adjust `payouts:edit`.

## A21. Shop categories `/shop/categories`, products `/shop/products`, editor
- Categories: simple DataTable + Drawer (name, active).
- Products list: filters category, lowStock Switch, active; columns image, name, category, price/MRP, stock (Badge danger when <= lowStockThreshold), rating, active Switch; Menu (Edit, Adjust stock, Stock history).
- Editor: name, category, description, images, price, mrp (>= price), unit, stock (initial only on create), lowStockThreshold, active.
- Adjust stock Modal: delta (non-zero integer, negative allowed down to -stock), reason -> `adjustStock` (idempotent). Stock history Drawer: Timeline from `stockHistory`.
- Data: `admin.shop.*`.
- Permission: `products:*`.

## A22. Orders `/shop/orders`, `/shop/orders/:id`
- List filters status, date range; columns reference, customer, items count, total, payment status, status, created.
- Detail: header with StatusBadge + next-status Button (label from allowed transition: Confirm, Mark packed, Mark shipped (Modal trackingRef required), Out for delivery, Delivered) and Menu (Cancel with refund Checkbox, Invoice); items table; address; payment KeyValue; Timeline.
- Data: `admin.shop.orders/order/updateOrderStatus/cancelOrder/orderInvoice`.
- Permission: `orders:view` / `orders:edit`; refund `payments:approve`.

## A23. Reviews `/reviews`, complaints `/complaints`, support `/support`
- Reviews: filters rating Select, flagged Switch, technician; list cards: Rating, comment, customer, technician, service, date, flagged Badge, reply (if any); actions Reply (Modal Textarea 2-500) -> `reply`; Flag/Unflag -> `flag`.
- Complaints: Tabs by status; DataTable: booking ref, customer, technician, reason, created, status; Drawer detail with description and "Update" form (status Select, resolution Textarea required for RESOLVED/DISMISSED) -> `updateComplaint`.
- Support: two-pane inbox (list left: subject, customer, priority Badge, status, updated; thread right: messages bubbles CUSTOMER/AGENT, reply Textarea, status Select) -> `replyTicket(id, message, status)`. Below 1024 list and thread are separate views.
- Data: `admin.reviews.*`.
- Permission: `reviews:view` / `reviews:edit`.

## A24. Reports `/reports`, `/reports/:type`
- Picker: card grid of 11 report types + technician performance.
- Report page: toolbar (from/to date range required, groupBy Select, type-specific filters), Export Menu (csv/xlsx/pdf -> `export` -> open url), chart (series when present), DataTable built from `columns` metadata (type money -> formatMoney, percent -> 1 decimal, date -> formatDate), totals footer row.
- Technician performance: DataTable sortable (jobs, rating, earnings, cancellations, on-time rate).
- Data: `admin.reports.run(type, params)`, `export`, `technicianPerformance`.
- Permission: `reports:view`; export `reports:export`.

## A25. Roles `/roles`, users `/users`, audit log `/audit-log`
- Roles: left list of roles (label, usersCount, system Badge); right permission matrix (rows = modules, columns = actions, Checkbox each; "select row" helper); Save Button -> `roles.update(role, permissions)`; system roles read-only with InlineAlert.
- Users: DataTable (Avatar, name, email, role Badge, status, MFA Badge, last login); "Invite user" Modal (name, email, role Select) -> `inviteUser`; row Menu: Change role (Select Modal), Deactivate/Activate (ConfirmDialog) -> `updateUser`. Cannot deactivate self (disabled with Tooltip).
- Audit log: filters actor, entityType, date range; DataTable (at, actor + role, action, entity type/id link, summary, ip); row click Drawer with full summary.
- Permission: `roles:view` / `roles:edit` / `roles:create`.

## A26. Settings `/settings/*`
- Layout: left vertical Tabs (Business, Booking, Taxes, Commission, Integrations, Notifications, Legal); right form Card with sticky Save; unsaved-changes guard on navigation (ConfirmDialog).
- Business: name, supportEmail, supportPhone, address, gstin (15 chars pattern), timezone Select, currency read-only INR.
- Booking: slotDurationMinutes (15/30/60 Select), operatingHours start/end (end > start), maxDaysAhead (1-60), freeCancellationHours (>= 0), cancellationFeePercent (0-100), rescheduleLimit (0-5), technicianResponseSeconds (30-600), autoAssign Switch, payAfterServiceEnabled Switch.
- Taxes: defaultRatePercent, inclusive Switch.
- Commission: defaultRatePercent, payoutMode RadioGroup MANUAL/AUTO, minPayout, payoutDay Select.
- Integrations: paymentGateway Select, smsProvider Input, mapsEnabled/pushEnabled Switch; secrets table from `integrationStatus` (key, label, configured Badge, lastTestedAt) with "Set" Modal (password Input, write-only) -> `setSecret`, and "Test" Button -> `testIntegration` result toast.
- Notifications: table of templates: label, channels Checkbox group, enabled Switch.
- Legal: termsUrl, privacyUrl (URL format), refundPolicy Textarea (markdown).
- Data: `admin.settings.get`, `update(section, data)`, `integrationStatus`, `setSecret`, `testIntegration`.
- Permission: `settings:view` / `settings:edit`.

## A27. Profile `/profile`
- Own `AdminUser` KeyValue, MFA toggle (flow depends on backend; open question), change password (reuse reset endpoints is not possible; open question), Logout -> `auth.logout`.

---

# B. Customer web

Shell: top nav sticky (Logo, area pill with pincode -> area Modal, SearchInput, links Services/Shop/Bookings, cart IconButton with count Badge, account Avatar or "Log in" Button); mobile bottom nav 5 items (Home, Services, Bookings, Shop, Account); footer (legal links, support contacts from settings).

## B1. Home `/`
- Regions: hero (headline, area/pincode Input + "Check" -> `catalogue.checkArea`; result InlineAlert success/warning), banner carousel (`catalogue.banners`, 16:9, auto-advance paused on hover/focus, dots, `prefers-reduced-motion` disables auto), category grid (`catalogue.categories`, icon tiles), "Popular", "Recommended", "Recently viewed" rails (`catalogue.featured(areaId)`, ServiceCard: image 4:3, name, Rating, price "from"), how it works (3 steps), FAQs accordion (`catalogue.faqs`), download app CTA.
- States: skeleton rails; no banners -> hide section; area not serviceable -> InlineAlert with "Notify me" (no endpoint; link to support).
- Responsive: grid 6/4/2 columns; rails scroll-snap horizontally on mobile.

## B2. Services catalogue `/services`
- Regions: filter sidebar (>= 1024) or filter Drawer bottom (mobile): category Checkbox list, price range (min/max Inputs), sort Select (popular, price asc/desc, rating, newest); results header (count, active filter chips); ServiceCard grid; Pagination (or "Load more").
- Data: `catalogue.services(params)`; filters synced to URL.
- Empty: "No services match. Clear filters or try another area."
- Responsive: grid 3/2/1 (cards horizontal on mobile).

## B3. Service detail `/services/:slug`
- Regions: gallery (main image 4:3 + thumbs), title, Rating + count + completed count, price card (price, visit fee, duration, warranty, tax note), options list (Checkbox/Radio per `options` with price), additional charges list (optional ones with Checkbox), description, "What's included" tags, reviews section (`catalogue.reviews(serviceId)` paginated, Rating), sticky bottom bar (mobile) / right sticky card (desktop): quantity stepper, "Add to cart" Button secondary, "Book now" Button accent.
- Data: `catalogue.service(idOrSlug)`, `catalogue.reviews`, `cart.addItem`.
- Actions: Add to cart -> toast with "View cart"; Book now -> addItem then `/checkout/address` (login first if needed).
- States: 404 -> ErrorState "Service not found" + browse link; inactive service -> InlineAlert "Currently unavailable", CTAs disabled.
- Validation: quantity 1-10 (server may cap).

## B4. Cart `/cart`
- Regions: items list (image, name, options, qty stepper, line total, remove IconButton), coupon card (Input + Apply Button; applied state shows code Badge + Remove; `couponMessage`), breakdown card (`PriceBreakdown` rows: subtotal, additional charges, visit fee, tax, discount, total), "Proceed to checkout" Button accent fullWidth, "Browse services" link.
- Data: `cart.get`, `updateItem`, `removeItem`, `applyCoupon`, `removeCoupon`.
- States: empty -> EmptyState "Your cart is empty. Browse services."; coupon 422 -> inline error; anonymous -> local cart with InlineAlert "Log in to apply coupons and book".
- Responsive: two-column >= 1024 (items left, summary sticky right); stacked on mobile with sticky bottom CTA.

## B5. Checkout `/checkout/*`
Shared: Stepper (Address, Slot, Payment, Review) at top; order summary card (collapsible on mobile); Back/Next buttons; guard redirects to `/cart` if cart empty.
- Address: RadioGroup variant cards from `customer.addresses` (label Badge, contact, lines, default Badge), "Add address" Button -> Drawer form (label RadioGroup, contactName, contactPhone, line1, line2, area, city, state, pincode 6 digits, instructions, isDefault Switch; map pin when maps enabled) -> `createAddress`; on select `catalogue.checkArea(pincode)`; not serviceable -> InlineAlert warning, Next disabled.
- Slot: horizontal date strip (today + `maxDaysAhead`), slot grid (`catalogue.slots(serviceIds, date, areaId)`; unavailable disabled; `capacityLeft` <= 2 shows "Few left" Badge warning); empty -> "No slots on this day".
- Payment: RadioGroup cards UPI, CARD, NETBANKING, WALLET, PAY_AFTER_SERVICE (if enabled; description "Pay the technician after the job"); saved coupons shortcut (`customer.coupons`).
- Review: address, slot, items, `cart.quote(...)` breakdown (refetch on any change), instructions Textarea (max 300), Checkbox "I agree to Terms and refund policy" (links), Button accent "Confirm and pay {total}" / "Confirm booking" for PAS.
- Actions: `bookings.create` (idempotent) -> if `payment` open gateway -> `payments.verify` -> `/checkout/confirm/:id`. Errors per flow 2.
- Confirm: success illustration, reference (mono, copy), slot, address, technician "will be assigned", breakdown, Buttons: "Track booking", "Book another"; failed-payment variant: InlineAlert danger + "Retry payment" (`payments.retry`) + "Pay later" info if allowed.
- Validation: address and slot required; consent required.

## B6. Bookings list `/bookings`
- Tabs Upcoming / Past (`status=upcoming|past`); BookingCard list: service names, slot, address short, StatusBadge, technician Avatar if any, total, quick actions from `customerActions[status]` (Track, Cancel, Reschedule, Rate, Invoice).
- Data: `bookings.list(params)`; Pagination.
- Empty: "No bookings yet. Book your first service." with Button to `/services`.

## B7. Booking detail `/bookings/:id`
- Regions: header (reference, StatusBadge, payment StatusBadge); status Stepper; live card (when ON_THE_WAY/ARRIVED: map with technician marker + ETA from `technicianLocation`, poll 15s while visible; technician Avatar, name, Rating, Call Button); OTP card (when ARRIVED/TECHNICIAN_ACCEPTED+: large mono `startOtp`, "Share with technician to start"); extra work approval card (list items + "Approve"/"Decline" Buttons -> `approveExtraWork`); items + breakdown; address; instructions; photos (before/after); Timeline; actions footer (Cancel, Reschedule gated by `canCancelUntil`/`canRescheduleUntil` with countdown copy; Download invoice; Need help -> ticket prefilled with bookingId); review card when COMPLETED (StarPicker + Textarea -> `bookings.review`; shows existing review).
- Cancel Modal: policy text from settings, reason Select (Changed plans, Booked by mistake, Found another provider, Other + Textarea), Button danger -> `bookings.cancel`.
- Data: `bookings.get`, `technicianLocation`, `approveExtraWork`, `cancel`, `reschedule` (B8), `review`, `invoice`.
- States: refund in progress -> InlineAlert info with policy copy.
- Responsive: map 16:9 on mobile, side card on desktop.

## B8. Reschedule `/bookings/:id/reschedule`
- Same slot picker as checkout; current slot highlighted; Confirm -> `bookings.reschedule(id, slotId)`; 409 handling per flow 3.

## B9. Shop `/shop`, product `/shop/:slug`, cart `/shop/cart`, checkout `/shop/checkout`
- Shop: category chips, inStock Switch, SearchInput; ProductCard grid (image 1:1, name, price, MRP strike, discount Badge, "Add" Button; out of stock Badge neutral + disabled). `shop.products`.
- Product: gallery, name, Rating, price/MRP, unit, stock copy ("Only 3 left" when <= lowStockThreshold... threshold not exposed to customer; use `stock <= 5` only if backend provides flag; otherwise show "In stock"/"Out of stock"), description, qty stepper (max stock), Add to cart. `shop.product`, `shop.addToCart`.
- Cart: lines with qty (capped at `stock`, InlineAlert when reduced), subtotal/delivery/discount/total from `ProductCart`, coupon Input (applied via checkout `couponCode`; no cart-level coupon endpoint for shop; open question), "Checkout" accent. `shop.cart`, `updateCart`, `removeFromCart`.
- Checkout: address RadioGroup (+ add), payment RadioGroup, summary, consent, "Place order" -> `shop.checkout` (idempotent) -> gateway -> `payments.verify({orderId})` -> `/shop/orders/:id?placed=1`. 409 OUT_OF_STOCK -> highlight lines.

## B10. Orders `/shop/orders`, `/shop/orders/:id`
- List: OrderCard (reference, items thumbnails, total, StatusBadge, date). `shop.orders`.
- Detail: Stepper of order statuses; items; address; payment KeyValue; tracking ref (copy); Timeline; Cancel Button (when server allows; ConfirmDialog with reason) -> `shop.cancelOrder`; Invoice link (`invoiceUrl`); failed payment -> retry (no order retry endpoint; open question).

## B11. Account `/account/*`
- Hub: Avatar, name, phone; list links with icons; Logout (ConfirmDialog) -> `auth.logout`.
- Profile: name (2-60), email (format, optional) -> `customer.updateProfile`; phone read-only with hint "Contact support to change".
- Addresses: cards with Edit (Drawer), Delete (ConfirmDialog; default address cannot be deleted while others exist, server enforces), Set default -> `updateAddress({isDefault:true})`.
- Payments: DataTable/cards from `customer.transactions` (type Badge, amount, method, status, date, booking/order link).
- Coupons: cards (code copy, description, validity, min amount, "Apply in cart"). `customer.coupons`.
- Notifications: list grouped by day, unread dot, "Mark all read" -> `markNotificationsRead()`; item click -> `link`. `customer.notifications`.
- Support: tickets list (status Badge), "New ticket" Modal (subject 5-100, message 10-1000, optional booking/order Select) -> `createTicket`; thread view with reply Textarea -> `replyTicket`.
- Delete account: InlineAlert warning explaining consequences, reason Textarea, Checkbox confirm, Button danger -> `requestDeletion`; success state "Request received" + logout.

## B12. Login `/login`
- Card: phone step (Input with +91 prefix addon, Button accent "Send OTP"), OTP step (6 mono Inputs, resend countdown, "Change number" link), consent copy linking Terms. Data per flow 1. New user -> optional name Modal.

## B13. Legal `/legal/*`, Help `/help`
- Rendered from `AppSettings.legal` (URLs embedded or text as markdown) and `catalogue.faqs`; contact card with support phone/email.

---

# C. Customer Flutter app

Mirrors B1-B13. Differences only:

| Screen | Difference |
|---|---|
| Onboarding | 3 PageView slides, "Skip", location permission rationale sheet before OS prompt; GPS -> reverse geocode pincode -> `catalogue.checkArea` |
| Auth | OTP auto-fill (SMS Retriever on Android, iOS textContentType oneTimeCode); biometric unlock optional for returning session |
| Home | Pull-to-refresh; area pill in app bar; rails as horizontal ListView |
| Service detail | Options in bottom sheet (`FxBottomSheet`, radius 28); sticky CTA bar above safe area |
| Checkout | Address step has map pin picker (maps enabled) and "Use current location"; payment via gateway Flutter SDK; `payments.verify` on SDK success callback; app-resume re-check via `bookings.get` |
| Booking tracking | Full-screen map option, ETA chip, call via `tel:`; OTP card with large digits; push notifications on each status change deep-link here |
| Notifications | FCM; `auth.registerDevice` on login and token refresh; in-app badge count |
| Account | Delete account per store guidelines (Apple/Google require in-app path) |
| Offline | Cached last catalogue and bookings read-only; `FxErrorState(offline: true)` on mutations |
| States | Shimmer skeletons; `RefreshIndicator`; snack bars for toasts |

Navigation: go_router with routes matching the sitemap; bottom `NavigationBar` 5 items; back button predictable (never traps in checkout; confirm exit from checkout review step).

---

# D. Technician Flutter app (`provider-app`)

Shell: bottom `NavigationBar` (Dashboard, Requests with count badge, Jobs, Earnings, Profile); app bar with online `Switch` on Dashboard. Gate per sitemap section 4 on every cold start (`technician.profile`).

## D1. Onboarding and auth
- Slides: "Get jobs near you", "Earn with transparent commission", "Weekly payouts" (copy must not state numbers). Auth as C with audience TECHNICIAN.

## D2. Registration wizard `/register/1..4`
- `FxStepper` 4 steps; each step a form persisted to local storage; Next validates step; final "Create profile" -> `technician.register`.
- Step 1 fields: name (2-60), email optional, experienceYears (0-50 number picker). Step 2: skills chip input (1-10), categories multi-select from `catalogue.categories` (>= 1). Step 3: areas multi-select grouped by city from `catalogue.areas` (>= 1). Step 4: address form (pincode 6 digits), emergency contact name/phone optional.
- Errors: 422 details mapped to fields and the wizard jumps to the first invalid step.

## D3. KYC `/kyc`
- Regions: progress header (x of n required uploaded); document tiles grid (type label, required Badge, status Badge PENDING/VERIFIED/REJECTED, note text, thumbnail; tap -> camera/gallery sheet); bank card (accountHolder, accountNumber + confirm, IFSC uppercase pattern; masked after save; verified Badge); submit Button accent "Submit for verification" (enabled when required docs + bank present); InlineAlert info "Verification usually takes N business days" only if backend provides SLA; otherwise generic copy.
- Data: `technician.uploadKyc(type, file)` (client compresses images to <= 2 MB, accepts jpg/png/pdf), `updateBank`, `submitKyc`.
- States: upload progress ring per tile; failure -> retry on tile; submit 422 -> InlineAlert listing missing items.

## D4. Verification status `/verification`
- Variants by `kycStatus`: SUBMITTED/UNDER_REVIEW (illustration, "We're reviewing your documents", Timeline of events, "Refresh" and "Contact support"); REJECTED (InlineAlert danger with `rejectionReason`, list of rejected documents with notes, Button "Fix and resubmit" -> `/kyc`); SUSPENDED (locked copy, support contact, Logout).
- Data: `technician.profile` (pull-to-refresh; also refreshed on push).

## D5. Dashboard `/dashboard`
- Regions: header (Avatar, greeting, online `Switch` -> `setOnline`; offline banner when off); Stat row (today earnings, jobs completed, rating, pending); "New requests" rail (JobRequestCard with countdown; see D6); "Today's jobs" list (JobCard: time, service, area, StatusBadge, next-action chip); earnings mini chart.
- Data: `technician.dashboard` (poll 30s when foreground; push triggers refetch).
- States: no jobs -> EmptyState "No jobs today. Stay online to receive requests."; online toggle failure -> revert + toast.
- Permission: APPROVED only; bank unverified -> InlineAlert warning linking to profile.

## D6. Job requests `/requests`
- List of `JobRequest` cards: service names, slot, distance, expected earnings (formatMoney, labelled "Estimated earnings after commission"), address area, countdown ring to `expiresAt`; Buttons: Decline (ghost) / Accept (accent).
- Decline sheet: reason RadioGroup (Too far, Not available, Skill mismatch, Other) + optional text.
- Data: `technician.requests` (poll 10s + push), `respondRequest(id, accept, reason)` (idempotent).
- States: expired -> card fades and removes; 409 -> toast "No longer available"; offline -> EmptyState "Go online to receive requests".

## D7. Jobs list `/jobs`
- Tabs Today / Upcoming / Completed / All (`status` param); JobCard list grouped by date; Pagination via infinite scroll.
- Data: `technician.jobs(params)`.

## D8. Job detail `/jobs/:id`
- Regions: header (reference, StatusBadge, scheduled time); customer card (name, masked phone until TECHNICIAN_ACCEPTED, Call Button when allowed, instructions); address card (map preview, "Navigate" opens maps app); items card with options and durations; earnings card (expected technician share; after completion shows `commission` snapshot: total, platform, technician, ratePercent); payment card (method, status); status `FxStepper`; primary action Button accent for the next valid transition ("Start journey", "I've arrived", "Enter start OTP", "Continue job", "Collect payment"); secondary: Report issue, Call support.
- Data: `technician.job(id)` (includes `checklist`).
- Permission: only assigned technician; 403/404 -> ErrorState.

## D9. Job execution `/jobs/:id/execute`
- Step 1 On the way: confirm sheet -> `updateStatus(id,'ON_THE_WAY',{lat,lng})`; location permission rationale; background location updates `updateLocation` every N seconds (open decision) while ON_THE_WAY.
- Step 2 Arrived: `updateStatus(id,'ARRIVED',{lat,lng})`; if far from address (client heuristic > 500 m) show warning sheet "You seem far from the address" with proceed/cancel (server may enforce; open question).
- Step 3 Start OTP: 4-6 digit mono input (length from server `startOtp` length when known), "Ask customer for the OTP shown in their app", Button "Start job" -> `verifyStartOtp`; 422 -> shake + error; attempt limit copy from server.
- Step 4 Work: checklist (Checkbox list; required marked) -> `checklist(id, items)` debounced; photos before/after (grid tiles, camera, compress, progress, retry) -> `uploadPhoto`; "Add extra work" sheet (repeater label 3-60, amount in rupees -> paise) -> `addExtraWork`; extra work list shows approval StatusBadge (Awaiting / Approved / Declined); "Report issue" -> D10.
- Step 5 Complete: Button accent "Mark complete" disabled with hint until required checklist done and after photos >= 1 (client rule; server enforces) and no extra work awaiting approval -> `updateStatus(id,'COMPLETED')`; 409 -> InlineAlert naming blocker.
- Step 6 Collect payment (if `paymentStatus != PAID`): amount (server total incl. approved extra work), RadioGroup CASH / UPI (UPI shows QR if backend supplies; otherwise reference Input), Button accent "Confirm collected" -> `collectPayment` (idempotent); "Customer couldn't pay" -> `reportIssue(id,'PAYMENT',...)`.
- Done screen: earnings credited card (commission snapshot), "Back to jobs".
- Responsive: single column; sticky bottom action bar; prevents accidental back during OTP/payment with confirm.

## D10. Report issue `/jobs/:id/issue`
- Reason Select (Customer unavailable, Wrong address, Safety concern, Payment, Other), description Textarea (10-500), optional photo; `reportIssue`. Success -> toast and return.

## D11. Earnings `/earnings`
- Segmented control day/week/month; Stat grid from `EarningsSummary` (today/week/month, pending, available, commissionDeducted, incentives, jobsCompleted); bar chart `series`; Buttons: "Ledger", "Payouts", "Download statement" (month picker -> `statement(month)` -> open URL).
- Data: `technician.earnings(range)`.
- Copy: "Available" explained with info Tooltip: "Earnings move from pending to available after settlement" (no duration stated).

## D12. Ledger `/earnings/ledger`
- Infinite list: date groups; row: type Badge (CREDIT success, COMMISSION danger, PAYOUT neutral, ADJUSTMENT info, INCENTIVE accent), description, signed amount, balance after; tap -> booking if `bookingId`.
- Data: `technician.ledger`.

## D13. Payouts `/payouts`
- Header card: available balance, bank masked + verified Badge, "Request payout" Button accent (rules per flow 7; disabled reasons shown as hint); list of payouts (amount, StatusBadge, requested/processed, reference, rejection `reason`).
- Request sheet: amount Input (default available; min `minPayout`, max available), ConfirmDialog -> `requestPayout` (idempotent).
- Data: `technician.payouts`, `requestPayout`, settings values via `technician.dashboard` or a settings endpoint (open question: technician-facing settings exposure).

## D14. Reviews `/reviews`
- List: Rating, comment, service, date, admin reply if any; header average Rating + count. `technician.reviews`.

## D15. Profile `/profile`
- Header Avatar, name, phone, KYC StatusBadge, Rating; sections: Personal (edit name/email -> `updateProfile`), Skills and categories, Service areas (multi-select sheets -> `updateProfile`), Bank details (view masked, update -> `updateBank`; InlineAlert that changes may require re-verification), Documents (read-only tiles, link to `/kyc` when REJECTED), Notifications (`technician.notifications`), Support (call/email), Legal, Logout (ConfirmDialog).

## D16. Notifications `/notifications`
- Grouped list, unread dot, tap deep-links (`link`). `technician.notifications`.

---

# E. Cross-app validation reference

| Field | Rule |
|---|---|
| Phone | 10 digits, starts 6-9, stored with +91 |
| OTP | 6 digits numeric (length from server if provided) |
| Pincode | 6 digits |
| IFSC | `^[A-Z]{4}0[A-Z0-9]{6}$` |
| GSTIN | 15 chars `^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$` |
| Email | RFC-ish, optional where typed `?` |
| Money inputs | Entered in rupees with up to 2 decimals, converted to integer paise once at the API boundary |
| Names | 2-60 chars, trimmed |
| Free text reasons | min 5 (admin), min 10 for complaint/rejection, max 500 |
| Images | jpg/png/webp (pdf for KYC), <= 5 MB web, compressed <= 2 MB mobile |
| Dates | ISO-8601 UTC on the wire; displayed in `AppSettings.business.timezone` |
