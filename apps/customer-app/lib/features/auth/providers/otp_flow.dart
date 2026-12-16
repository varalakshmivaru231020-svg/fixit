import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/models/models.dart';
import '../../../core/providers/auth_controller.dart';

@immutable
class OtpFlowState {
  const OtpFlowState({this.phone = '', this.requestId, this.resendAfterSeconds = 30, this.expiresInSeconds = 300, this.attempts = 0});

  static const int maxAttempts = 5;

  final String phone;
  final String? requestId;
  final int resendAfterSeconds;
  final int expiresInSeconds;
  final int attempts;

  bool get locked => attempts >= maxAttempts;
  int get attemptsLeft => maxAttempts - attempts;

  OtpFlowState copyWith({String? phone, String? requestId, int? resendAfterSeconds, int? expiresInSeconds, int? attempts}) =>
      OtpFlowState(
        phone: phone ?? this.phone,
        requestId: requestId ?? this.requestId,
        resendAfterSeconds: resendAfterSeconds ?? this.resendAfterSeconds,
        expiresInSeconds: expiresInSeconds ?? this.expiresInSeconds,
        attempts: attempts ?? this.attempts,
      );
}

class OtpFlowController extends Notifier<OtpFlowState> {
  @override
  OtpFlowState build() => const OtpFlowState();

  Future<void> start(String phone) async {
    final OtpRequest req = await ref.read(authControllerProvider.notifier).requestOtp(phone);
    state = OtpFlowState(
      phone: phone,
      requestId: req.requestId,
      resendAfterSeconds: req.resendAfterSeconds,
      expiresInSeconds: req.expiresInSeconds,
    );
  }

  Future<void> resend() => start(state.phone);

  /// Throws on failure and counts the attempt.
  Future<void> verify(String otp) async {
    final String? id = state.requestId;
    if (id == null) throw StateError('OTP not requested');
    try {
      await ref.read(authControllerProvider.notifier).verifyOtp(id, otp);
      state = const OtpFlowState();
    } catch (_) {
      state = state.copyWith(attempts: state.attempts + 1);
      rethrow;
    }
  }
}

final NotifierProvider<OtpFlowController, OtpFlowState> otpFlowProvider =
    NotifierProvider<OtpFlowController, OtpFlowState>(OtpFlowController.new);
