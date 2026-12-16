import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/models/models.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/providers/app_providers.dart';
import '../../../core/providers/auth_controller.dart';
import '../../../core/services/payment_gateway.dart';

enum PaymentOutcome { paid, pending, cancelled, failed, unavailable }

class PaymentFlowResult {
  const PaymentFlowResult(this.outcome, [this.message]);

  final PaymentOutcome outcome;
  final String? message;

  bool get isPaid => outcome == PaymentOutcome.paid;

  /// Sentence to show the user when the payment did not complete.
  String get userMessage {
    switch (outcome) {
      case PaymentOutcome.paid:
        return 'Payment successful.';
      case PaymentOutcome.pending:
        return message ?? 'We could not confirm your payment yet. We will update the status shortly.';
      case PaymentOutcome.cancelled:
        return 'Payment was cancelled. You can retry from the details screen.';
      case PaymentOutcome.failed:
        return message ?? 'Payment failed. You have not been charged.';
      case PaymentOutcome.unavailable:
        return message ?? 'Online payment is not available in this build yet.';
    }
  }
}

/// Opens the gateway for [payment] and verifies the result with the backend.
/// The server response is the only status the UI trusts; the gateway callback alone is never enough.
Future<PaymentFlowResult> runGatewayPayment(
  WidgetRef ref,
  GatewayPayment payment, {
  String? bookingId,
  String? orderId,
}) async {
  final PaymentGateway gateway = ref.read(paymentGatewayProvider);
  if (!gateway.isAvailable) return const PaymentFlowResult(PaymentOutcome.unavailable);

  final Customer? me = ref.read(currentCustomerProvider);
  final GatewayResult result = await gateway.open(payment, customerPhone: me?.phone ?? '', customerName: me?.name);
  if (result.cancelled) return const PaymentFlowResult(PaymentOutcome.cancelled);
  if (!result.isSuccess) return PaymentFlowResult(PaymentOutcome.failed, result.error);

  try {
    final PaymentStatus status = await ref.read(paymentRepositoryProvider).verify(
          bookingId: bookingId,
          orderId: orderId,
          gatewayPaymentId: result.paymentId!,
          gatewayOrderId: result.orderId!,
          signature: result.signature!,
        );
    switch (status) {
      case PaymentStatus.paid:
        return const PaymentFlowResult(PaymentOutcome.paid);
      case PaymentStatus.failed:
        return const PaymentFlowResult(PaymentOutcome.failed);
      case PaymentStatus.pending:
      case PaymentStatus.refundPending:
      case PaymentStatus.refunded:
      case PaymentStatus.payAfterService:
      case PaymentStatus.unknown:
        return const PaymentFlowResult(PaymentOutcome.pending);
    }
  } on ApiException catch (e) {
    // Money may have moved: never report "failed" when verification could not run.
    return PaymentFlowResult(
      PaymentOutcome.pending,
      e.isNetwork ? 'We could not confirm your payment because you are offline. We will update the status shortly.' : null,
    );
  }
}
