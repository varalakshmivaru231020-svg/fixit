import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../core/models/models.dart';
import '../../core/providers.dart';
import '../../core/theme/tokens.dart';
import '../../core/utils/validators.dart';
import '../../core/widgets/widgets.dart';
import '../auth/auth_controller.dart';

class EditProfileScreen extends ConsumerStatefulWidget {
  const EditProfileScreen({super.key});

  @override
  ConsumerState<EditProfileScreen> createState() => _EditProfileScreenState();
}

class _EditProfileScreenState extends ConsumerState<EditProfileScreen> {
  final GlobalKey<FormState> _form = GlobalKey<FormState>();
  late final TextEditingController _name = TextEditingController(text: ref.read(currentTechnicianProvider)?.name ?? '');
  late final TextEditingController _email = TextEditingController(text: ref.read(currentTechnicianProvider)?.email ?? '');
  bool _busy = false;

  @override
  void dispose() {
    _name.dispose();
    _email.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    if (_busy || !(_form.currentState?.validate() ?? false)) return;
    setState(() => _busy = true);
    try {
      final Technician t = await ref.read(technicianRepositoryProvider).updateProfile(name: _name.text.trim(), email: _email.text.trim());
      ref.read(authControllerProvider.notifier).setTechnician(t);
      if (!mounted) return;
      FxToast.success(context, 'Profile updated.');
      context.pop();
    } catch (e) {
      if (mounted) FxToast.error(context, e);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final Technician? me = ref.watch(currentTechnicianProvider);
    return Scaffold(
      appBar: AppBar(title: const Text('Personal details'), leading: FxIconButton(icon: LucideIcons.arrowLeft, label: 'Back', onPressed: () => context.pop())),
      body: SafeArea(
        child: Form(
          key: _form,
          child: ListView(padding: const EdgeInsets.all(FxSpace.s5), children: <Widget>[
            FxTextField(label: 'Full name', controller: _name, validator: FxValidators.name, textCapitalization: TextCapitalization.words),
            const SizedBox(height: FxSpace.s4),
            FxTextField(label: 'Email', controller: _email, optional: true, keyboardType: TextInputType.emailAddress, validator: FxValidators.optionalEmail),
            const SizedBox(height: FxSpace.s4),
            FxTextField(label: 'Mobile number', initialValue: me?.phone ?? '', enabled: false, helper: 'Contact support to change your mobile number.'),
            const SizedBox(height: FxSpace.s6),
            FxButton(label: 'Save changes', size: FxButtonSize.lg, loading: _busy, onPressed: _save),
          ]),
        ),
      ),
    );
  }
}
