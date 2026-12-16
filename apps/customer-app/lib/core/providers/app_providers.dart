import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../network/api_client.dart';
import '../repositories/repositories.dart';
import '../services/location_service.dart';
import '../services/notification_service.dart';
import '../services/payment_gateway.dart';
import '../storage/app_prefs.dart';
import '../storage/token_storage.dart';

/// Overridden in bootstrap with the loaded instance.
final Provider<AppPrefs> appPrefsProvider = Provider<AppPrefs>((Ref ref) {
  throw UnimplementedError('appPrefsProvider must be overridden in bootstrap()');
});

final Provider<TokenStorage> tokenStorageProvider = Provider<TokenStorage>((Ref ref) => TokenStorage());

final Provider<ApiClient> apiClientProvider = Provider<ApiClient>((Ref ref) {
  return ApiClient(tokens: ref.watch(tokenStorageProvider));
});

final Provider<AuthRepository> authRepositoryProvider =
    Provider<AuthRepository>((Ref ref) => AuthRepository(ref.watch(apiClientProvider), ref.watch(tokenStorageProvider)));
final Provider<CatalogueRepository> catalogueRepositoryProvider =
    Provider<CatalogueRepository>((Ref ref) => CatalogueRepository(ref.watch(apiClientProvider)));
final Provider<CustomerRepository> customerRepositoryProvider =
    Provider<CustomerRepository>((Ref ref) => CustomerRepository(ref.watch(apiClientProvider)));
final Provider<CartRepository> cartRepositoryProvider =
    Provider<CartRepository>((Ref ref) => CartRepository(ref.watch(apiClientProvider)));
final Provider<BookingRepository> bookingRepositoryProvider =
    Provider<BookingRepository>((Ref ref) => BookingRepository(ref.watch(apiClientProvider)));
final Provider<PaymentRepository> paymentRepositoryProvider =
    Provider<PaymentRepository>((Ref ref) => PaymentRepository(ref.watch(apiClientProvider)));
final Provider<ShopRepository> shopRepositoryProvider =
    Provider<ShopRepository>((Ref ref) => ShopRepository(ref.watch(apiClientProvider)));

final Provider<NotificationService> notificationServiceProvider =
    Provider<NotificationService>((Ref ref) => NoopNotificationService());
final Provider<PaymentGateway> paymentGatewayProvider =
    Provider<PaymentGateway>((Ref ref) => UnavailablePaymentGateway());
final Provider<LocationService> locationServiceProvider = Provider<LocationService>((Ref ref) => LocationService());
