import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../app/app_info.dart';
import '../../core/models/models.dart';
import '../../core/theme/tokens.dart';
import '../../core/utils/money.dart';
import '../../core/utils/validators.dart';
import '../../core/widgets/widgets.dart';
import '../auth/auth_controller.dart';
import 'earnings_controller.dart';

Future<void> showWithdrawSheet(BuildContext context, {required int available, int minimum = AppInfo.defaultMinPayoutPaise}) {
  return showFxBottomSheet<void>(context, title: 'Withdraw earnings', builder: (BuildContext ctx) => WithdrawSheet(available: available, minimum: minimum));
}

class WithdrawSheet extends ConsumerStatefulWidget {
  const WithdrawSheet({super.key, required this.available, required this.minimum});
  final int available;
  final int minimum;

  @override
  ConsumerState<WithdrawSheet> createState() => _WithdrawSheetState();
}

class _WithdrawSheetState extends ConsumerState<WithdrawSheet> {
  late final TextEditingController _amount = TextEditingController(text: (widget.available / 100).toStringAsFixed(0));
  String? _error;
  bool _busy = false;

  @override
  void dispose() {
    _amount.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    final int? paise = parseRupeesToPaise(_amount.text);
    final String? err = validateWithdraw(amountPaise: paise, availablePaise: widget.available, minimumPaise: widget.minimum);
    setState(() => _error = err);
    if (err != null || paise == null) return;
    final BankDetails? bank = ref.read(currentTechnicianProvider)?.bank;
    final bool ok = await showFxConfirm(
      context,
      title: 'Withdraw ${formatMoney(paise)}?',
      message: 'The amount will be sent to ${bank?.accountNumberMasked ?? 'your bank account'}. Payouts usually arrive within 1 to 2 working days.',
      confirmLabel: 'Withdraw',
    );
    if (!ok || !mounted) return;
    setState(() => _busy = true);
    try {
      await ref.read(payoutsProvider.notifier).requestPayout(paise);
      if (!mounted) return;
      Navigator.of(context).pop();
      FxToast.success(context, 'Withdrawal of ${formatMoney(paise)} requested.');
    } catch (e) {
      if (mounted) {
        setState(() => _busy = false);
        FxToast.error(context, e);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final TextTheme t = Theme.of(context).textTheme;
    final BankDetails? bank = ref.watch(currentTechnicianProvider)?.bank;
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: <Widget>[
      FxKeyValue(label: 'Available', value: formatMoney(widget.available)),
      FxKeyValue(label: 'Minimum withdrawal', value: formatMoney(widget.minimum)),
      if (bank != null) FxKeyValue(label: 'Bank account', value: '${bank.accountNumberMasked} · ${bank.ifsc}'),
      if (bank == null) const Padding(padding: EdgeInsets.only(top: FxSpace.s2), child: FxInlineAlert.warning(message: 'Add your bank details in Profile before withdrawing.')),
      const SizedBox(height: FxSpace.s4),
      TextField(
        controller: _amount,
        keyboardType: const TextInputType.numberWithOptions(decimal: true),
        inputFormatters: <TextInputFormatter>[FilteringTextInputFormatter.allow(RegExp(r'[\d.]'))],
        style: t.headlineMedium,
        decoration: InputDecoration(prefixText: '\u20B9 ', labelText: 'Amount', errorText: _error, errorMaxLines: 2),
        onChanged: (_) {
          if (_error != null) setState(() => _error = null);
        },
      ),
      const SizedBox(height: FxSpace.s3),
      Align(alignment: Alignment.centerRight, child: FxLinkButton(label: 'Withdraw full amount', onPressed: () => setState(() => _amount.text = (widget.available / 100).toStringAsFixed(2)))),
      const SizedBox(height: FxSpace.s3),
      FxButton(label: 'Continue', variant: FxButtonVariant.accent, size: FxButtonSize.lg, loading: _busy, onPressed: bank == null ? null : _submit),
    ]);
  }
}
