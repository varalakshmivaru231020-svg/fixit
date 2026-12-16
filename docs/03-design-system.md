# FixiT design system

Source of truth: `packages/design-tokens/src/tokens.css` (CSS variables), `theme.css` (Tailwind v4 bridge), `index.ts` (JS tokens, `chartPalette`, `breakpoints`, `motion`, `fonts`). Components: `packages/ui` (`@fixit/ui`). This document describes what exists; change the tokens first, then this file.

## 1. Token layers

```
Primitive (--fx-*)  ->  Semantic (--color-*, --text-*, --space-*, ...)  ->  Component (Tailwind utilities / Flutter theme)
```

- Primitives are raw brand values. Never referenced by components.
- Semantic tokens are the only layer components consume (`bg-primary`, `text-muted`, `border-border`).
- Component layer = `@fixit/ui` variants and Tailwind classes mapped in `theme.css`. No raw hex in app code (exceptions today: `Badge` purple/accent text colours, tracked as debt).
- Dark theme overrides semantic tokens only via `[data-theme="dark"]`.

### 1.1 Primitive palette

| Token | Hex | Role |
|---|---|---|
| `--fx-navy-950` | #0B1326 | Primary active, dark bg |
| `--fx-navy-900` | #0F172A | Dark navy text, inverse surface |
| `--fx-navy-800` | #1E293B | Dark raised surface |
| `--fx-navy-700` | #334155 | Dark strong border |
| `--fx-blue-900` | #0A2A6B | Deep Blue (primary) |
| `--fx-blue-800` | #0E3A8F | Primary hover |
| `--fx-blue-700` | #1446B8 | Info text |
| `--fx-blue-600` | #1D4ED8 | Secondary hover, link |
| `--fx-blue-500` | #2563EB | Bright Blue (secondary / interactive / ring) |
| `--fx-blue-400` | #3B82F6 | Dark-mode primary hover |
| `--fx-blue-100` | #DBEAFE | Info soft |
| `--fx-blue-50` | #EFF6FF | Secondary soft |
| `--fx-amber-600` | #D97706 | Accent hover |
| `--fx-amber-500` | #F59E0B | Accent (amber), warning |
| `--fx-amber-400` | #FBBF24 | reserved |
| `--fx-amber-100` | #FEF3C7 | Accent / warning soft |
| `--fx-amber-50` | #FFFBEB | reserved |
| `--fx-gray-900..50` | #111827, #374151, #4B5563, #6B7280, #9CA3AF, #D1D5DB, #E5E7EB, #F3F4F6, #F9FAFB | Text muted (600, 7.5:1), subtle (500, 4.6:1), disabled (400), borders (200/300), sunken (100), bg (50) |
| `--fx-white` | #FFFFFF | Surface |
| `--fx-green-700/600/100` | #15803D / #16A34A / #DCFCE7 | Success text / success / soft |
| `--fx-red-700/600/100` | #B91C1C / #DC2626 / #FEE2E2 | Danger text / danger / soft |
| `--fx-orange-700/100` | #C2410C / #FFEDD5 | Warning text / soft alt |
| `--fx-purple-700/100` | #6D28D9 / #EDE9FE | "In transit" tone, chart |
| `--fx-cyan-700/100` | #0E7490 / #CFFAFE | Chart |

### 1.2 Semantic colour tokens (light)

| Token | Value | Use |
|---|---|---|
| `--color-primary` / `-hover` / `-active` | blue-900 / blue-800 / navy-950 | Primary buttons, sidebar, headings accents |
| `--color-on-primary` | white | Text on primary |
| `--color-secondary` / `-hover` / `-soft` | blue-500 / blue-600 / blue-50 | Interactive controls, selected states, tabs |
| `--color-accent` / `-hover` / `-soft` | amber-500 / amber-600 / amber-100 | High-emphasis CTAs: Book now, Accept job, Withdraw |
| `--color-on-accent` | navy-900 | Text on amber (contrast 8.6:1) |
| `--color-bg` | gray-50 | Page background |
| `--color-surface` / `-raised` / `-sunken` / `-inverse` | white / white / gray-100 / navy-900 | Cards, popovers, wells, dark panels |
| `--color-text` / `-muted` / `-subtle` / `-disabled` | navy-900 / gray-600 / gray-500 / gray-400 | Body, secondary, placeholder, disabled |
| `--color-link` | blue-600 | Inline links |
| `--color-border` / `-strong` | gray-200 / gray-300 | Dividers, inputs |
| `--color-ring` | blue-500 | Focus ring colour |
| `--color-success` / `-text` / `-soft` | green-600 / green-700 / green-100 | Positive |
| `--color-warning` / `-text` / `-soft` | amber-500 / orange-700 / amber-100 | Caution |
| `--color-danger` / `-hover` / `-text` / `-soft` | red-600 / red-700 / red-700 / red-100 | Destructive, errors |
| `--color-info` / `-text` / `-soft` | blue-500 / blue-700 / blue-100 | Informational |
| `--color-overlay` | rgb(15 23 42 / 0.55) | Modal scrim |

Dark theme (`[data-theme="dark"]`): bg navy-950, surface navy-900, raised navy-800, sunken #0B1120, text gray-50, muted #B6C2D4, subtle #8B9BB4, disabled #5B6B85, border #263247 / strong #334155, primary blue-500 (hover blue-400), soft tones #14243F (secondary/info), #3A2A08 (accent), #0C2A17 (success), #3A2607 (warning), #3B1111 (danger), link #93C5FD, overlay rgb(0 0 0 / 0.65). Dark mode is supported by tokens; apps ship light by default.

## 2. Typography

| Token | Size | Use |
|---|---|---|
| `--text-xs` | 12px | Captions, badges only. Never body. |
| `--text-sm` | 14px | Secondary text, table cells, hints |
| `--text-base` | 16px | Body default |
| `--text-lg` | 18px | Lead text, card titles |
| `--text-xl` | 20px | H3 |
| `--text-2xl` | 24px | H2 / page title (mobile) |
| `--text-3xl` | 30px | H1 page title (desktop) |
| `--text-4xl` | 36px | Hero (customer) |
| `--text-5xl` | 48px | Marketing hero only |

- Families: `--font-display` Plus Jakarta Sans (headings, Stat values, Logo), `--font-body` Inter (everything else), `--font-mono` JetBrains Mono (references, OTP, IDs).
- Weights: 400 regular, 500 medium (labels, buttons), 600 semibold (card titles), 700 bold (headings). Display font loaded at 600/700/800.
- Line heights: tight 1.2 (headings), snug 1.35 (titles), normal 1.5 (body), relaxed 1.65 (long copy). Tracking: tight -0.02em on headings >= 24px, wide 0.04em on uppercase eyebrow labels.
- Minimum text size anywhere: 12px. Minimum body: 16px on mobile.

## 3. Spacing, radius, elevation, motion, layout

Spacing (4px base): `--space-1` 4, `-2` 8, `-3` 12, `-4` 16, `-5` 20, `-6` 24, `-8` 32, `-10` 40, `-12` 48, `-16` 64, `-20` 80, `-24` 96.
- Component internal padding: 12/16. Card padding 16 (mobile) / 24 (desktop). Section gaps 24/32. Page gutters 16 (mobile) / 24 / 32.

Radius: `xs` 4 (checkbox), `sm` 6 (badges, chips), `md` 10 (inputs, buttons), `lg` 14 (cards), `xl` 20 (modals), `2xl` 28 (bottom sheets), `full` pill/avatar.

Elevation: `shadow-xs` hairline, `sm` cards at rest, `md` raised cards / dropdowns, `lg` drawers / popovers, `xl` modals, `shadow-focus` 3px blue ring at 35%. Never stack more than one shadow level per component; prefer borders over shadows for density (tables, lists).

Motion: `--duration-fast` 120ms (hover, toggles), `base` 180ms (dropdowns, tabs), `slow` 280ms (drawers, modals, sheets). Easing: `--ease-standard` cubic-bezier(0.2,0,0,1) default, `--ease-emphasized` (0.3,0,0,1) for entrances, `--ease-exit` (0.4,0,1,1) for dismissals. Animate opacity and transform only. `prefers-reduced-motion: reduce` sets all durations to 0 (tokens handle this; components must not hard-code durations).

Layout: `--container-max` 1280px, `--sidebar-width` 256px, `--sidebar-collapsed` 72px, `--topbar-height` 64px, `--touch-target` 44px. Z-index: dropdown 40, sticky 50, drawer 60, modal 70, toast 80.

## 4. Iconography

- Web: `lucide-react`; Flutter: `lucide_icons`. Same icon names across platforms.
- Sizes: 16 (inline, badges), 20 (buttons, inputs, nav), 24 (list leading, empty states hero 40-48). Stroke width 2 (1.75 at 24+ when paired with light text).
- Colour inherits `currentColor`; never a hard-coded icon colour.
- Icon-only controls use `IconButton` with mandatory `label` (aria-label + tooltip).
- No emoji as icons. Category icons come from `ServiceCategory.iconKey` mapped to lucide names in one registry per app.

## 5. Component inventory (`@fixit/ui`)

| Component | Key props | Variants | States |
|---|---|---|---|
| `Button` | `variant`, `size`, `loading`, `leftIcon`, `rightIcon`, `fullWidth` | primary, secondary, accent, outline, ghost, danger, link; sizes sm, md, lg, icon | default, hover, active, focus-visible, disabled, loading (spinner, aria-busy, click blocked) |
| `IconButton` | `label` (required), `size` sm/md, inherits Button variants | as Button | as Button; 44px hit area at md |
| `Input` | `invalid`, `leftAddon`, `rightAddon`, native attrs | - | default, focus ring, invalid (danger border + `aria-invalid`), disabled, read-only |
| `Textarea` | `invalid` | - | as Input |
| `NativeSelect` | `invalid` | - | as Input |
| `Select` | `value`, `onValueChange`, `options`, `placeholder`, `invalid`, `size` | sm, md | open, selected, disabled, invalid |
| `FormField` | `label`, `htmlFor`, `required`, `hint`, `error` | - | error announced via `aria-describedby`; `fieldA11y()` helper |
| `Checkbox` | `label`, `description` + Radix props | - | unchecked, checked, indeterminate, disabled |
| `Switch` | `label` + Radix props | - | off, on, disabled |
| `RadioGroup` | `options[{value,label,description,disabled}]`, `variant` | list, cards | selected, disabled |
| `Badge` | `tone`, `dot`, `size` | tones neutral, info, success, warning, danger, accent, purple; sm, md | - |
| `StatusBadge` | `status` (any status string), `size` | tone from `statusMeta` | unknown status falls back to neutral with raw label |
| `Card` | `padded`, `interactive`, `as` | - | rest, hover (interactive), focus-visible |
| `CardHeader` | `title`, `description`, `action` | - | - |
| `SectionHeading` | `title`, `description`, `action`, `level` h1/h2 | - | - |
| `Stat` | `label`, `value`, `delta`, `deltaLabel`, `icon`, `hint`, `loading`, `onClick` | - | loading skeleton, delta positive/negative colour, clickable |
| `Skeleton`, `SkeletonText(lines)`, `SkeletonCard` | `className` | - | pulse; disabled under reduced motion |
| `EmptyState` | `icon`, `title`, `description`, `action`, `compact` | compact | - |
| `ErrorState` | `title`, `description`, `onRetry`, `compact`, `offline` | offline copy | - |
| `InlineAlert` | `tone` info/success/warning/danger, `title` | 4 tones | `role="alert"` for danger |
| `Avatar` | `name`, `src`, `size` sm/md/lg/xl | - | image, initials fallback (`initials()`) |
| `Modal` | `open`, `onOpenChange`, `title`, `description`, `footer`, `size` sm/md/lg, `locked` | sizes | locked (no outside dismiss while mutation runs) |
| `ConfirmDialog` | `title`, `description`, `confirmLabel`, `cancelLabel`, `destructive`, `loading`, `onConfirm` | destructive | loading |
| `Drawer` | Modal props minus size, `side` right/bottom, `width` | right (desktop), bottom (mobile sheet, radius 2xl) | - |
| `Tabs` | `items[{value,label,count,disabled}]`, `value`, `onValueChange`, `variant` | underline, pills | selected, disabled, count badge |
| `Menu` | `trigger`, `items` (MenuItem or 'separator'), `align` | - | item destructive, disabled |
| `Tooltip` | `content` | - | shown on hover/focus |
| `ToastProvider` / `useToast` | - | success, error, info (see Toast.tsx) | auto-dismiss, stacked at z-toast |
| `DataTable<T>` | `columns`, `rows`, `rowKey`, `loading`, `error`, `onRetry`, `sort`, `onSortChange`, `onRowClick`, `empty`, `selectable`, `selected`, `caption`, `dense`, `mobileCard` | dense; column `hideBelow` sm/md/lg | loading (skeleton rows), error (ErrorState), empty, sorted, selected rows; switches to cards < 768px |
| `Pagination` | `page`, `pageSize`, `total`, `onPageChange` | - | first/last disabled |
| `Breadcrumbs` | `items[{label,href,onClick}]` | - | current item `aria-current` |
| `SearchInput` | `value`, `onChange`, `placeholder` | - | clear button |
| `Rating` | `value`, `count`, `size` | sm, md | read-only |
| `StarPicker` | `value`, `onChange`, `id` | - | keyboard arrow selection |
| `Divider` | `label` | with label | - |
| `KeyValue` | `items[{label,value}]`, `columns` 1/2 | - | - |
| `Timeline` | `events[{title,at,by,note,tone}]` | tone neutral/success/danger/info | - |
| `Stepper` | `steps[]`, `current` | - | done, current, upcoming |
| `Logo` | `variant` dark/light, `size` | - | - |

Helpers: `cn`, `formatMoney(paise, {decimals})` (INR, en-IN), `formatDate`, `formatDateTime`, `formatTime`, `formatRelative`, `initials`, `maskPhone`, `statusMeta`, `customerActions`, status constant arrays.

Components listed in the engineering brief but not yet in `packages/ui` (treat as backlog): none; all brief components exist. App-specific composites (AddressCard, SlotGrid, PriceBreakdownTable, BookingCard, JobCard, KycDocTile) live in each app's `src/components`.

## 6. Status colour vocabulary (`statusMeta`)

| Tone | Light classes | Statuses |
|---|---|---|
| neutral | `bg-surface-sunken text-muted` | REFUNDED, PAY_AFTER_SERVICE, RETURNED, INACTIVE, OFFLINE |
| info | `bg-info-soft text-info-text` | CONFIRMED, TECHNICIAN_ASSIGNED, TECHNICIAN_ACCEPTED, SUBMITTED, PROCESSING, PLACED, PACKED |
| success | `bg-success-soft text-success-text` | COMPLETED, PAID, APPROVED, DELIVERED, ACTIVE, ONLINE |
| warning | `bg-warning-soft text-warning-text` | PENDING, REFUND_PENDING, UNDER_REVIEW |
| danger | `bg-danger-soft text-danger-text` | CANCELLED, FAILED, REJECTED, SUSPENDED |
| accent | `bg-accent-soft` + amber-900 text | IN_PROGRESS |
| purple | purple-100 bg + purple-800 text | ON_THE_WAY, ARRIVED, SHIPPED, OUT_FOR_DELIVERY |

Rules: statuses are always rendered through `StatusBadge`; the label text comes from `statusMeta` (sentence case). Chart series use `chartPalette` in order: #0A2A6B, #2563EB, #F59E0B, #0E7490, #6D28D9, #16A34A, #C2410C. Do not encode meaning with colour alone; pair with label or icon.

## 7. Accessibility rules

- Contrast: text 4.5:1 (muted gray-600 on white = 7.5:1; subtle gray-500 = 4.6:1, placeholder only); UI components 3:1.
- Focus: never `outline: none` without `shadow-focus` replacement; focus order follows DOM; modals trap focus and restore on close.
- Every icon-only control has `aria-label`. Every input has a visible label (`FormField`). Errors linked via `aria-describedby`, `aria-invalid`.
- Live regions: toasts `role="status"`; danger `InlineAlert` `role="alert"`; OTP countdown polite.
- Touch targets 44x44 with 8px spacing; table row actions exposed as buttons, not row-click only.
- Motion respects `prefers-reduced-motion`. No content conveyed by animation alone.
- Images: service/product images have `alt` = name; decorative banners `alt=""`.
- Language: `lang="en-IN"`; dates and currency via Intl (en-IN).

## 8. Responsive breakpoints

| Name | Min width | Behaviour |
|---|---|---|
| base | 0 | Single column, bottom nav (customer), full-width sheets, DataTable as cards |
| `sm` | 640 | Two-column cards |
| `md` | 768 | DataTable as table, drawers side-right, admin sidebar collapsed (72) |
| `lg` | 1024 | Admin sidebar expanded (256), two-pane detail layouts |
| `xl` | 1280 | Container max; three-column dashboards |
| `2xl` | 1536 | No layout change; extra whitespace |

Test widths: 375, 768, 1024, 1440. No horizontal scroll at 375.

## 9. Flutter parity

Dart token file mirrors semantic names (camelCase). Both Flutter apps consume `FxTokens` only.

| CSS | Dart |
|---|---|
| `--color-primary` | `FxColors.primary` (0xFF0A2A6B) |
| `--color-secondary` | `FxColors.secondary` (0xFF2563EB) |
| `--color-accent` / `--color-on-accent` | `FxColors.accent` (0xFFF59E0B) / `FxColors.onAccent` |
| `--color-text` / `-muted` / `-subtle` | `FxColors.text`, `textMuted`, `textSubtle` |
| `--color-bg` / `-surface` / `-surfaceSunken` | `FxColors.bg`, `surface`, `surfaceSunken` |
| `--color-success|warning|danger|info` (+ `Soft`, `Text`) | `FxColors.success`, `successSoft`, `successText`, ... |
| `--text-*` | `FxType.xs..xl5` (TextStyle with Inter; headings use `FxType.display*` with Plus Jakarta Sans) |
| `--space-*` | `FxSpace.s1..s24` (double, logical px) |
| `--radius-*` | `FxRadius.xs..full` (BorderRadius) |
| `--shadow-*` | `FxShadow.xs..xl` (List<BoxShadow>) |
| `--duration-*`, `--ease-*` | `FxMotion.fast/base/slow` (Duration), `FxMotion.standard/emphasized/exit` (Curve) |
| `statusMeta` | `FxStatus.meta[status]` -> `(label, tone)`; `FxTone` enum |

- Material 3 `ThemeData` built from `FxColors` (`ColorScheme.fromSeed` is NOT used; set colours explicitly). Fonts via `google_fonts` (Inter, Plus Jakarta Sans).
- Widgets map 1:1 to `@fixit/ui` names: `FxButton`, `FxInput`, `FxFormField`, `FxStatusBadge`, `FxCard`, `FxStat`, `FxEmptyState`, `FxErrorState`, `FxSkeleton`, `FxBottomSheet` (Drawer bottom), `FxStepper`, `FxTimeline`.
- Reduced motion: honour `MediaQuery.disableAnimations`.

## 10. Do / don't

| Do | Don't |
|---|---|
| Use semantic tokens (`bg-primary`, `text-muted`) | Write hex colours or `--fx-*` primitives in components |
| Use `StatusBadge` for every status | Build ad-hoc coloured pills |
| Use amber `accent` for one primary CTA per screen | Use amber for secondary buttons or several CTAs |
| Use `formatMoney` for all paise values | Divide by 100 in templates or compute totals client-side |
| Skeletons for content loading | Full-page spinners |
| `EmptyState` with a specific next action | "No data" |
| `ConfirmDialog` for destructive actions | Immediate deletes |
| Keep body 16px, captions 12px | Any text under 12px |
| lucide icons with `aria-label` on icon-only controls | Emoji or unlabeled icon buttons |
| Opacity/transform transitions at 120-280ms | Animating layout properties or durations > 300ms |
| Filters in the URL query string | Filter state only in memory |
