import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../app/router.dart';
import '../../core/models/models.dart';
import '../../core/network/api_client.dart';
import '../../core/providers.dart';
import '../../core/theme/tokens.dart';
import '../../core/widgets/widgets.dart';
import 'auth_controller.dart';

class OtpScreenArgs {
  const OtpScreenArgs({required this.phone, required this.requestId, required this.resendAfterSeconds, required this.expiresInSeconds});
  final String phone;
  final String requestId;
  final int resendAfterSeconds;
  final int expiresInSeconds;
}

class OtpScreen extends ConsumerStatefulWidget {
  const OtpScreen({super.key, required this.args});
  final OtpScreenArgs args;

  static const int maxAttempts = 5;

  @override
  ConsumerState<OtpScreen> createState() => _OtpScreenState();
}

class _OtpScreenState extends ConsumerState<OtpScreen> {
  final TextEditingController _otp = TextEditingController();
  late String _requestId = widget.args.requestId;
  late int _resendIn = widget.args.resendAfterSeconds;
  late DateTime _expiresAt = DateTime.now().add(Duration(seconds: widget.args.expiresInSeconds));
  Timer? _timer;
  bool _verifying = false;
  bool _resending = false;
  int _attempts = 0;
  String? _error;

  @override
  void initState() {
    super.initState();
    _startTimer();
  }

  void _startTimer() {
    _timer?.cancel();
    _timer = Timer.periodic(const Duration(seconds: 1), (_) {
      if (!mounted) return;
      setState(() {
        if (_resendIn > 0) _resendIn--;
      });
    });
  }

  @override
  void dispose() {
    _timer?.cancel();
    _otp.dispose();
    super.dispose();
  }

  bool get _expired => DateTime.now().isAfter(_expiresAt);
  bool get _locked => _attempts >= OtpScreen.maxAttempts;

  Future<void> _verify(String code) async {
    if (_verifying || _locked) return;
    if (_expired) {
      setState(() => _error = 'This code has expired. Request a new one.');
      return;
    }
    setState(() {
      _verifying = true;
      _error = null;
    });
    try {
      final OtpVerifyResult result = await ref.read(authRepositoryProvider).verifyOtp(_requestId, code);
      await ref.read(authControllerProvider.notifier).completeSignIn(result);
      // Router redirects based on the new auth state.
    } catch (e) {
      final ApiException ex = ApiException.from(e);
      _attempts++;
      _otp.clear();
      if (mounted) {
        setState(() {
          _error = _locked
              ? 'Too many incorrect attempts. Request a new code.'
              : (ex.status == 400 || ex.status == 422 || ex.status == 401 ? 'Incorrect code. ${OtpScreen.maxAttempts - _attempts} attempts left.' : ex.userMessage);
        });
      }
    } finally {
      if (mounted) setState(() => _verifying = false);
    }
  }

  Future<void> _resend() async {
    if (_resending || _resendIn > 0) return;
    setState(() => _resending = true);
    try {
      final OtpRequest req = await ref.read(authRepositoryProvider).requestOtp(widget.args.phone);
      if (!mounted) return;
      setState(() {
        _requestId = req.requestId;
        _resendIn = req.resendAfterSeconds;
        _expiresAt = DateTime.now().add(Duration(seconds: req.expiresInSeconds));
        _attempts = 0;
        _error = null;
        _otp.clear();
      });
      FxToast.success(context, 'A new code has been sent.');
    } catch (e) {
      if (mounted) FxToast.error(context, e);
    } finally {
      if (mounted) setState(() => _resending = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final TextTheme t = Theme.of(context).textTheme;
    final String masked = widget.args.phone.length > 4 ? '${widget.args.phone.substring(0, 3)} •••••• ${widget.args.phone.substring(widget.args.phone.length - 4)}' : widget.args.phone;
    return Scaffold(
      appBar: AppBar(leading: FxIconButton(icon: LucideIcons.arrowLeft, label: 'Back', onPressed: () => context.canPop() ? context.pop() : context.go(Routes.auth))),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(FxSpace.s6),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: <Widget>[
              Semantics(header: true, child: Text('Enter the code', style: t.headlineLarge)),
              const SizedBox(height: FxSpace.s2),
              Text('Sent to $masked', style: t.bodyLarge?.copyWith(color: FxColors.textMuted)),
              const SizedBox(height: FxSpace.s8),
              FxOtpField(
                controller: _otp,
                enabled: !_verifying && !_locked,
                errorText: _error,
                onChanged: (_) {
                  if (_error != null) setState(() => _error = null);
                },
                onCompleted: _verify,
              ),
              const SizedBox(height: FxSpace.s6),
              FxButton(
                label: 'Verify',
                size: FxButtonSize.lg,
                fullWidth: true,
                loading: _verifying,
                onPressed: _locked || _otp.text.length != 6 ? null : () => _verify(_otp.text),
              ),
              const SizedBox(height: FxSpace.s4),
              Center(
                child: _resendIn > 0
                    ? Text('Resend code in ${_resendIn}s', style: t.bodyMedium?.copyWith(color: FxColors.textMuted))
                    : FxLinkButton(label: _resending ? 'Sending…' : 'Resend code', onPressed: _resending ? null : _resend),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
