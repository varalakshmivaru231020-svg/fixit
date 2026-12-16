import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../core/models/models.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/providers/app_providers.dart';
import '../../../core/providers/auth_controller.dart';
import '../../../core/theme/tokens.dart';
import '../../../core/utils/validators.dart';
import '../../../core/widgets/widgets.dart';

/// Edit name and email. The mobile number is the sign-in identity and is read-only.
class ProfileScreen extends ConsumerStatefulWidget {
  const ProfileScreen({super.key});

  @override
  ConsumerState<ProfileScreen> createState() => _ProfileScreenState();
}

class _ProfileScreenState extends ConsumerState<ProfileScreen> {
  final GlobalKey<FormState> _form = GlobalKey<FormState>();
  final TextEditingController _name = TextEditingController();
  final TextEditingController _email = TextEditingController();
  final TextEditingController _phone = TextEditingController();
  bool _saving = false;
  String? _nameError;
  String? _emailError;

  @override
  void initState() {
    super.initState();
    final Customer? me = ref.read(currentCustomerProvider);
    _name.text = me?.name ?? '';
    _email.text = me?.email ?? '';
    _phone.text = me?.phone ?? '';
    if (me == null) {
      // Signed in while offline: load the profile now.
      Future<void>.microtask(() async {
        await ref.read(authControllerProvider.notifier).refreshProfile();
        final Customer? fresh = ref.read(currentCustomerProvider);
        if (!mounted || fresh == null) return;
        if (_name.text.isEmpty) _name.text = fresh.name;
        if (_email.text.isEmpty) _email.text = fresh.email ?? '';
        _phone.text = fresh.phone;
      });
    }
  }

  @override
  void dispose() {
    _name.dispose();
    _email.dispose();
    _phone.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    setState(() {
      _nameError = null;
      _emailError = null;
    });
    if (!(_form.currentState?.validate() ?? false) || _saving) return;
    setState(() => _saving = true);
    try {
      final Customer me = await ref
          .read(customerRepositoryProvider)
          .updateProfile(name: _name.text.trim(), email: _email.text.trim());
      ref.read(authControllerProvider.notifier).updateCustomer(me);
      if (!mounted) return;
      FxToast.success(context, 'Profile updated');
      context.pop();
    } on ApiException catch (e) {
      if (!mounted) return;
      final String? nameError = e.fieldError('name');
      final String? emailError = e.fieldError('email');
      if (nameError != null || emailError != null) {
        setState(() {
          _nameError = nameError;
          _emailError = emailError;
        });
      } else {
        FxToast.error(context, e);
      }
    } catch (e) {
      if (mounted) FxToast.error(context, e);
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final FxSemanticColors c = context.fx;
    final Customer? me = ref.watch(currentCustomerProvider);

    return Scaffold(
      appBar: AppBar(title: const Text('Profile')),
      body: Column(
        children: <Widget>[
          Expanded(
            child: Form(
              key: _form,
              child: ListView(
                padding: const EdgeInsets.all(FxSpacing.s4),
                children: <Widget>[
                  Center(child: FxAvatar(name: _name.text, url: me?.avatarUrl, size: 88)),
                  const SizedBox(height: FxSpacing.s6),
                  FxTextField(
                    controller: _name,
                    label: 'Full name',
                    errorText: _nameError,
                    validator: Validators.name,
                    textCapitalization: TextCapitalization.words,
                    textInputAction: TextInputAction.next,
                    autofillHints: const <String>[AutofillHints.name],
                    maxLength: 60,
                  ),
                  const SizedBox(height: FxSpacing.s4),
                  FxTextField(
                    controller: _email,
                    label: 'Email (optional)',
                    helper: 'Invoices and receipts are sent here.',
                    errorText: _emailError,
                    validator: Validators.email,
                    keyboardType: TextInputType.emailAddress,
                    textInputAction: TextInputAction.done,
                    autofillHints: const <String>[AutofillHints.email],
                    onSubmitted: (_) => _save(),
                  ),
                  const SizedBox(height: FxSpacing.s4),
                  FxTextField(
                    controller: _phone,
                    label: 'Mobile number',
                    prefixText: '+91 ',
                    helper: 'Your mobile number is used to sign in and cannot be changed here.',
                    enabled: false,
                    suffix: Icon(LucideIcons.lock, size: 18, color: c.textSubtle),
                  ),
                ],
              ),
            ),
          ),
          FxBottomBar(
            child: FxButton(label: 'Save changes', expand: true, size: FxButtonSize.lg, loading: _saving, onPressed: _save),
          ),
        ],
      ),
    );
  }
}
