# FixiT Partner (provider-app)

Technician / service-provider mobile app. Flutter, Riverpod 2, go_router, dio, hand-written models.

Verified with Flutter 3.44.1 / Dart 3.12.1.

## Run

```bash
cd apps/provider-app
flutter pub get
flutter analyze
flutter test
```

There are no `android/` or `ios/` folders in this app yet, so `flutter run` has no device target.
Generate them once (this only adds platform folders, it does not touch `lib/`):

```bash
flutter create --platforms=android,ios --org in.fixit --project-name fixit_partner .
flutter run --dart-define=FIXIT_API_BASE_URL=http://10.0.2.2:3000/api/v1
```

After generating them, add the platform permissions the plugins need: location (geolocator),
camera and photo library (image_picker), and the `tel:` / `geo:` / `https:` URL-launcher queries.

## Configuration

Build-time values are read with `--dart-define` in `lib/app/app_info.dart`:

| Define | Default |
| --- | --- |
| `FIXIT_API_BASE_URL` | `https://api.fixit.in/api/v1` (must include `/api/v1`) |
| `FIXIT_SUPPORT_PHONE` | `+918000000000` |
| `FIXIT_SUPPORT_EMAIL` | `partners@fixit.in` |

## Backend and sign-in

The app has no built-in mock. Every screen calls the REST contract in
`packages/api-client/src/endpoints.ts` (`/auth/*`, `/tech/me/*`, catalogue lookups) at
`FIXIT_API_BASE_URL`. The backend is not part of this repository and the dev mock in
`packages/api-client/src/mock` runs only in the browser, so to use the app you need a server
that implements the contract. Without one, sign-in fails with the offline message.

Sign-in is phone + 6-digit OTP (`/auth/otp/request`, `/auth/otp/verify`). The OTP is checked by
the server; the app does not hard-code one. `123456` is the OTP accepted by the web mock, so it
works here only if your server follows the same convention.

The session (access + refresh token) is kept in `flutter_secure_storage`.

## What is not implemented

- **Push notifications**: no Firebase/FCM dependency. `AuthRepository.registerDevice` exists to
  match the contract but is never called. The notifications screen lists `/tech/me/notifications`.
- **Online payments**: none in this app. For pay-after-service jobs the technician records a
  collection (method + optional reference) via `/tech/me/jobs/:id/collect-payment`. Payouts are a
  withdrawal request to the server.
- **Background location**: location is sent in the foreground only, every 30 seconds while a job
  is on the way.
- **Bundled fonts**: Inter and Plus Jakarta Sans are fetched at runtime by `google_fonts`
  (needs network on first launch).
- **Integration tests**: `test/` has unit and widget tests only.

## Structure

```
lib/app        bootstrap, router, build-time config
lib/core       models, network client, repositories, theme tokens, shared Fx* widgets, utils
lib/features   auth, onboarding, registration, kyc, dashboard, jobs, earnings, profile, location
test           models, utils, validators, widgets
```

Colours, spacing, radius and motion come from `lib/core/theme/tokens.dart`; do not write raw hex
colours in widgets. Money is integer paise and is rendered through `formatMoney` / `FxMoney`.
