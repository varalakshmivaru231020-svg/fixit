import '../models/booking.dart';

/// Result of a gateway checkout sheet.
class GatewayResult {
  const GatewayResult.success({required this.paymentId, required this.orderId, required this.signature}) : cancelled = false, error = null;
  const GatewayResult.cancelled() : paymentId = null, orderId = null, signature = null, cancelled = true, error = null;
  const GatewayResult.failed(this.error) : paymentId = null, orderId = null, signature = null, cancelled = false;

  final String? paymentId;
  final String? orderId;
  final String? signature;
  final bool cancelled;
  final String? error;

  bool get isSuccess => paymentId != null && orderId != null && signature != null;
}

/// Payment gateway abstraction (Razorpay/PayU per AppSettings.integrations).
///
/// TODO(payments): add `razorpay_flutter` and implement [open] by launching the
/// checkout with [GatewayPayment.key], [GatewayPayment.gatewayOrderId] and amount;
/// map the success callback to [GatewayResult.success] so PaymentRepository.verify
/// can confirm it server-side. Override [paymentGatewayProvider] in bootstrap.
abstract class PaymentGateway {
  bool get isAvailable;
  Future<GatewayResult> open(GatewayPayment payment, {required String customerPhone, String? customerName});
}

/// Placeholder used until a gateway SDK is integrated. Reports itself unavailable so
/// the UI offers "Pay after service" or a retry later instead of a broken sheet.
class UnavailablePaymentGateway implements PaymentGateway {
  @override
  bool get isAvailable => false;

  @override
  Future<GatewayResult> open(GatewayPayment payment, {required String customerPhone, String? customerName}) async =>
      const GatewayResult.failed('Online payment is not available in this build yet.');
}
