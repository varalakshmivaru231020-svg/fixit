import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../app/router.dart';
import '../../core/models/models.dart';
import '../../core/providers.dart';
import '../../core/theme/tokens.dart';
import '../../core/utils/validators.dart';
import '../../core/widgets/widgets.dart';
import 'otp_screen.dart';

class PhoneScreen extends ConsumerStatefulWidget {
  const PhoneScreen({super.key});

  @override
  ConsumerState<PhoneScreen> createState() => _PhoneScreenState();
}

class _PhoneScreenState extends ConsumerState<PhoneScreen> {
  final GlobalKey<FormState> _form = GlobalKey<FormState>();
  final TextEditingController _phone = TextEditingController();
  bool _busy = false;

  @override
  void dispose() {
    _phone.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (_busy) return;
    if (!(_form.currentState?.validate() ?? false)) return;
    final String phone = '+91${_phone.text.trim()}';
    setState(() => _busy = true);
    try {
      final OtpRequest req = await ref.read(authRepositoryProvider).requestOtp(phone);
      if (!mounted) return;
      context.push(Routes.otp, extra: OtpScreenArgs(phone: phone, requestId: req.requestId, resendAfterSeconds: req.resendAfterSeconds, expiresInSeconds: req.expiresInSeconds));
    } catch (e) {
      if (mounted) FxToast.error(context, e);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final TextTheme t = Theme.of(context).textTheme;
    return Scaffold(
      appBar: AppBar(
        leading: FxIconButton(icon: LucideIcons.arrowLeft, label: 'Back', onPressed: () => context.go(Routes.welcome)),
      ),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(FxSpace.s6),
          child: Form(
            key: _form,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: <Widget>[
                Semantics(header: true, child: Text('Enter your mobile number', style: t.headlineLarge)),
                const SizedBox(height: FxSpace.s2),
                Text('We will send a 6-digit code to verify it.', style: t.bodyLarge?.copyWith(color: FxColors.textMuted)),
                const SizedBox(height: FxSpace.s8),
                FxTextField(
                  label: 'Mobile number',
                  controller: _phone,
                  hint: '98765 43210',
                  prefixText: '+91  ',
                  keyboardType: TextInputType.phone,
                  textInputAction: TextInputAction.done,
                  autofocus: true,
                  maxLength: 10,
                  inputFormatters: <TextInputFormatter>[FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(10)],
                  validator: FxValidators.phone,
                  onFieldSubmitted: (_) => _submit(),
                  helper: 'Use the number registered with FixiT, if you already have one.',
                ),
                const SizedBox(height: FxSpace.s6),
                FxButton(label: 'Send code', size: FxButtonSize.lg, fullWidth: true, loading: _busy, onPressed: _submit),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
