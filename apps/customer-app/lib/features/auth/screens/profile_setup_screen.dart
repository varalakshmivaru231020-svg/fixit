import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/network/api_exception.dart';
import '../../../core/providers/auth_controller.dart';
import '../../../core/theme/tokens.dart';
import '../../../core/utils/validators.dart';
import '../../../core/widgets/widgets.dart';
import '../widgets/auth_scaffold.dart';

class ProfileSetupScreen extends ConsumerStatefulWidget {
  const ProfileSetupScreen({super.key});

  @override
  ConsumerState<ProfileSetupScreen> createState() => _ProfileSetupScreenState();
}

class _ProfileSetupScreenState extends ConsumerState<ProfileSetupScreen> {
  final GlobalKey<FormState> _form = GlobalKey<FormState>();
  late final TextEditingController _name = TextEditingController(text: ref.read(currentCustomerProvider)?.name ?? '');
  late final TextEditingController _email = TextEditingController(text: ref.read(currentCustomerProvider)?.email ?? '');
  bool _loading = false;
  String? _error;

  @override
  void dispose() {
    _name.dispose();
    _email.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (_loading || !(_form.currentState?.validate() ?? false)) return;
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final String email = _email.text.trim();
      await ref.read(authControllerProvider.notifier).completeProfile(name: _name.text.trim(), email: email.isEmpty ? null : email);
      // Router redirects to home once status becomes signedIn.
    } on ApiException catch (e) {
      setState(() => _error = e.fieldError('name') ?? e.fieldError('email') ?? e.message);
    } catch (_) {
      setState(() => _error = 'Could not save your profile. Please try again.');
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return AuthScaffold(
      title: 'Tell us about you',
      subtitle: 'Your name helps technicians greet you. Email is optional and used for invoices.',
      child: Form(
        key: _form,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: <Widget>[
            FxTextField(
              controller: _name,
              label: 'Full name',
              hint: 'e.g. Ananya Rao',
              autofocus: true,
              textCapitalization: TextCapitalization.words,
              textInputAction: TextInputAction.next,
              autofillHints: const <String>[AutofillHints.name],
              validator: Validators.name,
            ),
            const SizedBox(height: FxSpacing.s4),
            FxTextField(
              controller: _email,
              label: 'Email (optional)',
              hint: 'you@example.com',
              keyboardType: TextInputType.emailAddress,
              textInputAction: TextInputAction.done,
              autofillHints: const <String>[AutofillHints.email],
              validator: (String? v) => Validators.email(v),
              onSubmitted: (_) => _submit(),
            ),
            if (_error != null) ...<Widget>[
              const SizedBox(height: FxSpacing.s3),
              FxInlineAlert(message: _error!, tone: FxAlertTone.danger),
            ],
            const SizedBox(height: FxSpacing.s6),
            FxButton(label: 'Continue', onPressed: _submit, loading: _loading, expand: true, size: FxButtonSize.lg),
            const SizedBox(height: FxSpacing.s3),
            FxButton(
              label: 'Sign out',
              variant: FxButtonVariant.ghost,
              onPressed: _loading ? null : () => ref.read(authControllerProvider.notifier).signOut(),
            ),
          ],
        ),
      ),
    );
  }
}
