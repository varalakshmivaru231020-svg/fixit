import '../models/models.dart';
import '../network/api_client.dart';

class PaymentRepository {
  PaymentRepository(this._api);

  final ApiClient _api;

  /// POST /me/payments/verify (idempotent). Backend verifies with the gateway;
  /// the status returned here is the only one the UI trusts.
  Future<PaymentStatus> verify({
    String? bookingId,
    String? orderId,
    required String gatewayPaymentId,
    required String gatewayOrderId,
    required String signature,
  }) =>
      _api.post<PaymentStatus>(
        '/me/payments/verify',
        idempotent: true,
        body: compact(<String, dynamic>{
          'bookingId': bookingId,
          'orderId': orderId,
          'gatewayPaymentId': gatewayPaymentId,
          'gatewayOrderId': gatewayOrderId,
          'signature': signature,
        }),
        decode: (dynamic d) => PaymentStatus.fromValue(asStringOrNull(asJson(d)['status'])),
      );

  /// POST /me/bookings/:id/payment/retry
  Future<GatewayPayment> retry(String bookingId) => _api.post<GatewayPayment>(
        '/me/bookings/$bookingId/payment/retry',
        decode: (dynamic d) => decodeObject(d, GatewayPayment.fromJson),
      );
}
