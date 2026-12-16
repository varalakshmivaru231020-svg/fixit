# FixiT customer app (Flutter)

Customer mobile app: browse services, book a slot, track the technician, shop for products, manage the account.

Stack: Flutter 3.24+ (verified on 3.44.1), Riverpod 2, go_router, dio. Models are hand-written; there is no code generation step.

## Run

```bash
cd apps/customer-app
flutter pub get
flutter run --dart-define=API_BASE_URL=http://10.0.2.2:3000/api/v1
flutter analyze
flutter test
```

`API_BASE_URL` defaults to `http://10.0.2.2:3000/api/v1` (the Android emulator's view of the host machine). The app needs a running backend that implements `docs/05-api-contract.md`. The mock in `packages/api-client/src/mock` runs only inside a browser, so it cannot serve this app. Without a backend, sign-in shows the offline message.

## Platform folders

`android/` and `ios/` currently hold only tool-generated files, not real platform projects. Generate them once before the first device run:

```bash
flutter create --platforms=android,ios --org in.fixit --project-name fixit_customer .
```

Then add the location permission entries and the `tel:` / `https:` URL-launcher queries to the Android manifest and Info.plist.

## Structure

```
lib/
  app/        bootstrap, router (go_router), routes, bottom-nav shell
  core/       models, network (ApiClient), repositories, providers, services, theme tokens, shared Fx* widgets, utils
  features/   onboarding, auth, home, categories, search, service_list, service_detail,
              cart, checkout, bookings, shop, notifications, account
test/         model, utility and widget tests
```

Rules are the same as the web apps (`docs/00-engineering-brief.md`): colours and spacing come from `core/theme/tokens.dart`, money is integer paise and totals are never computed on the client, every async screen handles loading, empty, error and data.

## Not wired yet

- **Online payments.** `PaymentGateway` is an interface with an "unavailable" implementation. Online methods are shown disabled and bookings use pay-after-service. Add the gateway SDK and override `paymentGatewayProvider`; the verify and retry flow in `features/checkout/providers/payment_flow.dart` is already in place.
- **Push notifications.** `NotificationService` is a no-op. Add Firebase Messaging and override `notificationServiceProvider`; device registration and deep-linking are already handled in `features/notifications/providers/push_listener.dart`.
- **Live map.** Booking detail shows the technician ETA from a 15-second poll. No map SDK is included.
- **Legal copy.** Terms and Privacy text is a draft and must be replaced by legal counsel.
- **Support phone number** in the Help screen is a placeholder.
