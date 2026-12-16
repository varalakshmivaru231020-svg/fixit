import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../core/models/models.dart';
import '../../core/providers.dart';
import '../../core/theme/tokens.dart';
import '../../core/utils/validators.dart';
import '../../core/widgets/widgets.dart';
import '../auth/auth_controller.dart';
import '../registration/registration_widgets.dart';

class BankScreen extends ConsumerStatefulWidget {
  const BankScreen({super.key});

  @override
  ConsumerState<BankScreen> createState() => _BankScreenState();
}

class _BankScreenState extends ConsumerState<BankScreen> {
  final GlobalKey<FormState> _form = GlobalKey<FormState>();
  final TextEditingController _holder = TextEditingController();
  final TextEditingController _account = TextEditingController();
  final TextEditingController _confirm = TextEditingController();
  final TextEditingController _ifsc = TextEditingController();
  bool _editing = false;
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    final BankDetails? bank = ref.read(currentTechnicianProvider)?.bank;
    _editing = bank == null;
    _holder.text = bank?.accountHolder ?? '';
    _ifsc.text = bank?.ifsc ?? '';
  }

  @override
  void dispose() {
    for (final TextEditingController c in <TextEditingController>[_holder, _account, _confirm, _ifsc]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _save() async {
    if (_busy || !(_form.currentState?.validate() ?? false)) return;
    final bool ok = await showFxConfirm(context, title: 'Update bank details?', message: 'Future payouts will go to this account. Verification may take a day.', confirmLabel: 'Update');
    if (!ok) return;
    setState(() => _busy = true);
    try {
      final BankDetails? bank = await ref.read(technicianRepositoryProvider).updateBank(accountHolder: _holder.text.trim(), accountNumber: _account.text.trim(), ifsc: _ifsc.text.trim().toUpperCase());
      final Technician? me = ref.read(currentTechnicianProvider);
      if (me != null && bank != null) ref.read(authControllerProvider.notifier).setTechnician(me.copyWith(bank: bank));
      if (!mounted) return;
      FxToast.success(context, 'Bank details updated.');
      context.pop();
    } catch (e) {
      if (mounted) FxToast.error(context, e);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final BankDetails? bank = ref.watch(currentTechnicianProvider)?.bank;
    return Scaffold(
      appBar: AppBar(title: const Text('Bank details'), leading: FxIconButton(icon: LucideIcons.arrowLeft, label: 'Back', onPressed: () => context.pop())),
      body: SafeArea(
        child: ListView(padding: const EdgeInsets.all(FxSpace.s5), children: <Widget>[
          if (bank != null && !_editing) ...<Widget>[
            FxCard(
              child: Column(children: <Widget>[
                FxKeyValue(label: 'Account holder', value: bank.accountHolder),
                FxKeyValue(label: 'Account number', value: bank.accountNumberMasked),
                FxKeyValue(label: 'IFSC', value: bank.ifsc),
                const SizedBox(height: FxSpace.s2),
                Align(alignment: Alignment.centerLeft, child: FxStatusBadge(label: bank.verified ? 'Verified' : 'Verification pending', tone: bank.verified ? FxStatusTone.success : FxStatusTone.warning)),
              ]),
            ),
            const SizedBox(height: FxSpace.s4),
            FxButton(label: 'Change bank account', icon: LucideIcons.pencil, variant: FxButtonVariant.outline, onPressed: () => setState(() => _editing = true)),
          ] else
            Form(
              key: _form,
              child: Column(children: <Widget>[
                const FxInlineAlert(message: 'The account holder name must match your bank records.'),
                const SizedBox(height: FxSpace.s4),
                FxTextField(label: 'Account holder name', controller: _holder, validator: FxValidators.name, textCapitalization: TextCapitalization.words),
                const SizedBox(height: FxSpace.s4),
                FxTextField(label: 'Account number', controller: _account, obscureText: true, keyboardType: TextInputType.number, inputFormatters: <TextInputFormatter>[FilteringTextInputFormatter.digitsOnly], validator: FxValidators.accountNumber),
                const SizedBox(height: FxSpace.s4),
                FxTextField(label: 'Re-enter account number', controller: _confirm, keyboardType: TextInputType.number, inputFormatters: <TextInputFormatter>[FilteringTextInputFormatter.digitsOnly], validator: (String? v) => FxValidators.confirmAccount(v, _account.text)),
                const SizedBox(height: FxSpace.s4),
                FxTextField(label: 'IFSC code', controller: _ifsc, maxLength: 11, textCapitalization: TextCapitalization.characters, inputFormatters: <TextInputFormatter>[UpperCaseTextFormatter(), LengthLimitingTextInputFormatter(11)], validator: FxValidators.ifsc),
                const SizedBox(height: FxSpace.s6),
                FxButton(label: 'Save bank details', size: FxButtonSize.lg, loading: _busy, onPressed: _save),
                if (bank != null) ...<Widget>[
                  const SizedBox(height: FxSpace.s2),
                  FxButton(label: 'Cancel', variant: FxButtonVariant.ghost, onPressed: () => setState(() => _editing = false)),
                ],
              ]),
            ),
        ]),
      ),
    );
  }
}
