import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../app/routes.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/theme/tokens.dart';
import '../../../core/utils/validators.dart';
import '../../../core/widgets/widgets.dart';
import '../providers/otp_flow.dart';
import '../widgets/auth_scaffold.dart';

class PhoneScreen extends ConsumerStatefulWidget {
  const PhoneScreen({super.key});

  @override
  ConsumerState<PhoneScreen> createState() => _PhoneScreenState();
}

class _PhoneScreenState extends ConsumerState<PhoneScreen> {
  final GlobalKey<FormState> _form = GlobalKey<FormState>();
  final TextEditingController _phone = TextEditingController();
  bool _loading = false;
  String? _error;

  @override
  void dispose() {
    _phone.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (_loading) return;
    if (!(_form.currentState?.validate() ?? false)) return;
    setState(() {
      _loading = true;
      _error = null;
    });
    final String phone = '+91${_phone.text.trim()}';
    try {
      await ref.read(otpFlowProvider.notifier).start(phone);
      if (!mounted) return;
      final String? next = GoRouterState.of(context).uri.queryParameters['next'];
      context.push(Uri(path: AppRoutes.authOtp, queryParameters: next == null ? null : <String, String>{'next': next}).toString());
    } on ApiException catch (e) {
      setState(() => _error = e.fieldError('phone') ?? e.message);
    } catch (_) {
      setState(() => _error = 'Could not send the code. Please try again.');
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final FxSemanticColors c = context.fx;
    final TextTheme t = Theme.of(context).textTheme;
    return AuthScaffold(
      title: 'Welcome to FixiT',
      subtitle: 'Enter your mobile number. We will send a one-time code to sign you in.',
      child: Form(
        key: _form,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: <Widget>[
            FxTextField(
              controller: _phone,
              label: 'Mobile number',
              hint: '98765 43210',
              prefixText: '+91  ',
              keyboardType: TextInputType.phone,
              textInputAction: TextInputAction.done,
              autofocus: true,
              autofillHints: const <String>[AutofillHints.telephoneNumberNational],
              inputFormatters: <TextInputFormatter>[FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(10)],
              validator: Validators.phone,
              onSubmitted: (_) => _submit(),
              prefix: Icon(LucideIcons.smartphone, size: 18, color: c.textMuted),
            ),
            if (_error != null) ...<Widget>[
              const SizedBox(height: FxSpacing.s3),
              FxInlineAlert(message: _error!, tone: FxAlertTone.danger),
            ],
            const SizedBox(height: FxSpacing.s6),
            FxButton(label: 'Send code', onPressed: _submit, loading: _loading, expand: true, size: FxButtonSize.lg),
            const SizedBox(height: FxSpacing.s4),
            Text.rich(
              TextSpan(
                text: 'By continuing you agree to our ',
                style: t.bodySmall?.copyWith(color: c.textMuted),
                children: <InlineSpan>[
                  TextSpan(text: 'Terms', style: TextStyle(color: c.link, fontWeight: FxTextStyles.medium)),
                  const TextSpan(text: ' and '),
                  TextSpan(text: 'Privacy policy', style: TextStyle(color: c.link, fontWeight: FxTextStyles.medium)),
                  const TextSpan(text: '.'),
                ],
              ),
              textAlign: TextAlign.center,
            ),
          ],
        ),
      ),
    );
  }
}
