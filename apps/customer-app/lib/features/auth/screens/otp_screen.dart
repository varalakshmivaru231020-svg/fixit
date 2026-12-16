import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../app/routes.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/theme/tokens.dart';
import '../../../core/utils/format.dart';
import '../../../core/widgets/widgets.dart';
import '../providers/otp_flow.dart';
import '../widgets/auth_scaffold.dart';

class OtpScreen extends ConsumerStatefulWidget {
  const OtpScreen({super.key});

  @override
  ConsumerState<OtpScreen> createState() => _OtpScreenState();
}

class _OtpScreenState extends ConsumerState<OtpScreen> {
  final TextEditingController _otp = TextEditingController();
  Timer? _timer;
  int _secondsLeft = 0;
  bool _verifying = false;
  bool _resending = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _otp.addListener(_onOtpChanged);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      final OtpFlowState s = ref.read(otpFlowProvider);
      if (s.requestId == null) {
        context.go(AppRoutes.authPhone);
        return;
      }
      _startCountdown(s.resendAfterSeconds);
    });
  }

  @override
  void dispose() {
    _timer?.cancel();
    _otp.removeListener(_onOtpChanged);
    _otp.dispose();
    super.dispose();
  }

  void _onOtpChanged() {
    if (mounted) setState(() {});
  }

  void _startCountdown(int seconds) {
    _timer?.cancel();
    setState(() => _secondsLeft = seconds);
    _timer = Timer.periodic(const Duration(seconds: 1), (Timer t) {
      if (!mounted) return;
      if (_secondsLeft <= 1) {
        t.cancel();
        setState(() => _secondsLeft = 0);
      } else {
        setState(() => _secondsLeft -= 1);
      }
    });
  }

  Future<void> _verify(String code) async {
    if (_verifying) return;
    if (ref.read(otpFlowProvider).locked) return;
    setState(() {
      _verifying = true;
      _error = null;
    });
    try {
      await ref.read(otpFlowProvider.notifier).verify(code);
      // Router redirect moves to profile setup or home.
    } on ApiException catch (e) {
      final OtpFlowState s = ref.read(otpFlowProvider);
      _otp.clear();
      setState(() {
        _error = s.locked
            ? 'Too many incorrect attempts. Request a new code.'
            : '${e.isValidation || e.isUnauthorized ? 'Incorrect code.' : e.message} ${s.attemptsLeft} ${s.attemptsLeft == 1 ? 'attempt' : 'attempts'} left.';
      });
    } catch (_) {
      _otp.clear();
      setState(() => _error = 'Could not verify the code. Please try again.');
    } finally {
      if (mounted) setState(() => _verifying = false);
    }
  }

  Future<void> _resend() async {
    if (_resending || _secondsLeft > 0) return;
    setState(() {
      _resending = true;
      _error = null;
    });
    try {
      await ref.read(otpFlowProvider.notifier).resend();
      _otp.clear();
      if (!mounted) return;
      FxToast.success(context, 'A new code has been sent');
      _startCountdown(ref.read(otpFlowProvider).resendAfterSeconds);
    } catch (e) {
      if (mounted) FxToast.error(context, e);
    } finally {
      if (mounted) setState(() => _resending = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final OtpFlowState s = ref.watch(otpFlowProvider);
    final FxSemanticColors c = context.fx;
    final TextTheme t = Theme.of(context).textTheme;
    final bool canResend = _secondsLeft == 0 && !_resending;

    return AuthScaffold(
      showBack: true,
      title: 'Enter the code',
      subtitle: 'We sent a 6-digit code to ${s.phone.isEmpty ? 'your number' : maskPhone(s.phone)}.',
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          FxOtpField(
            controller: _otp,
            enabled: !_verifying && !s.locked,
            errorText: _error,
            onCompleted: _verify,
          ),
          const SizedBox(height: FxSpacing.s6),
          FxButton(
            label: 'Verify and continue',
            loading: _verifying,
            expand: true,
            size: FxButtonSize.lg,
            onPressed: s.locked || _otp.text.length != 6 ? null : () => _verify(_otp.text),
          ),
          const SizedBox(height: FxSpacing.s5),
          Center(
            child: canResend
                ? TextButton(onPressed: _resend, child: const Text('Resend code'))
                : Text(
                    _resending ? 'Sending…' : 'Resend code in ${_secondsLeft}s',
                    style: t.bodyMedium?.copyWith(color: c.textMuted),
                  ),
          ),
          Center(
            child: TextButton(
              onPressed: () => context.go(AppRoutes.authPhone),
              child: const Text('Use a different number'),
            ),
          ),
        ],
      ),
    );
  }
}
