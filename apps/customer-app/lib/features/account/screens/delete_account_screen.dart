import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../core/providers/app_providers.dart';
import '../../../core/providers/auth_controller.dart';
import '../../../core/theme/tokens.dart';
import '../../../core/widgets/widgets.dart';

/// Account deletion request. The backend processes it within 30 days; the session ends immediately.
class DeleteAccountScreen extends ConsumerStatefulWidget {
  const DeleteAccountScreen({super.key});

  @override
  ConsumerState<DeleteAccountScreen> createState() => _DeleteAccountScreenState();
}

class _DeleteAccountScreenState extends ConsumerState<DeleteAccountScreen> {
  static const List<String> _consequences = <String>[
    'Your profile, saved addresses and coupons are removed.',
    'Upcoming bookings and open orders are cancelled as per the cancellation policy.',
    'Invoices and payment records are kept for the period required by tax law.',
    'This cannot be undone. You would need to register again to use FixiT.',
  ];

  final GlobalKey<FormState> _form = GlobalKey<FormState>();
  final TextEditingController _reason = TextEditingController();
  bool _understood = false;
  bool _showConfirmError = false;
  bool _saving = false;

  @override
  void dispose() {
    _reason.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    final bool valid = _form.currentState?.validate() ?? false;
    if (!_understood) setState(() => _showConfirmError = true);
    if (!valid || !_understood || _saving) return;

    final bool ok = await FxConfirmDialog.show(
      context,
      title: 'Delete your account?',
      message: 'Your account will be removed within 30 days and you will be signed out now.',
      confirmLabel: 'Request deletion',
      destructive: true,
    );
    if (!ok || !mounted) return;

    setState(() => _saving = true);
    try {
      await ref.read(customerRepositoryProvider).requestDeletion(_reason.text.trim());
      if (!mounted) return;
      FxToast.success(context, 'Deletion requested. Your account will be removed within 30 days.');
      // Clearing the session makes the router redirect to sign-in.
      await ref.read(authControllerProvider.notifier).signOut();
    } catch (e) {
      if (mounted) FxToast.error(context, e);
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final FxSemanticColors c = context.fx;
    final TextTheme t = Theme.of(context).textTheme;

    return Scaffold(
      appBar: AppBar(title: const Text('Delete account')),
      body: Column(
        children: <Widget>[
          Expanded(
            child: Form(
              key: _form,
              child: ListView(
                padding: const EdgeInsets.all(FxSpacing.s4),
                children: <Widget>[
                  const FxInlineAlert(
                    tone: FxAlertTone.danger,
                    title: 'This is permanent',
                    message: 'Please read what happens before you continue.',
                  ),
                  const SizedBox(height: FxSpacing.s4),
                  for (final String line in _consequences)
                    Padding(
                      padding: const EdgeInsets.only(bottom: FxSpacing.s3),
                      child: Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: <Widget>[
                          Padding(
                            padding: const EdgeInsets.only(top: 2),
                            child: Icon(LucideIcons.alertCircle, size: 18, color: c.dangerText),
                          ),
                          const SizedBox(width: FxSpacing.s3),
                          Expanded(child: Text(line, style: t.bodyLarge)),
                        ],
                      ),
                    ),
                  const SizedBox(height: FxSpacing.s3),
                  FxTextField(
                    controller: _reason,
                    label: 'Why are you leaving?',
                    hint: 'Your feedback helps us improve.',
                    validator: (String? v) =>
                        (v ?? '').trim().length < 5 ? 'Tell us why you are leaving (at least 5 characters)' : null,
                    maxLines: 4,
                    minLines: 3,
                    maxLength: 500,
                    textCapitalization: TextCapitalization.sentences,
                  ),
                  CheckboxListTile(
                    contentPadding: EdgeInsets.zero,
                    controlAffinity: ListTileControlAffinity.leading,
                    title: const Text('I understand that deleting my account is permanent.'),
                    subtitle: _showConfirmError && !_understood
                        ? Text('Confirm you understand this is permanent', style: t.bodySmall?.copyWith(color: c.dangerText))
                        : null,
                    value: _understood,
                    onChanged: (bool? v) => setState(() {
                      _understood = v ?? false;
                      _showConfirmError = false;
                    }),
                  ),
                ],
              ),
            ),
          ),
          FxBottomBar(
            child: FxButton(
              label: 'Request deletion',
              variant: FxButtonVariant.danger,
              expand: true,
              size: FxButtonSize.lg,
              loading: _saving,
              onPressed: _submit,
            ),
          ),
        ],
      ),
    );
  }
}
