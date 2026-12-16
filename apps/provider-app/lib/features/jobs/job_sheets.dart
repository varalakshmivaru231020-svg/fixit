import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../core/models/models.dart';
import '../../core/theme/tokens.dart';
import '../../core/utils/money.dart';
import '../../core/utils/validators.dart';
import '../../core/widgets/widgets.dart';

/// Asks the customer's start OTP. Resolves to the 6-digit code or null.
Future<String?> showStartOtpSheet(BuildContext context) {
  return showFxBottomSheet<String>(
    context,
    title: 'Enter start OTP',
    builder: (BuildContext ctx) => const _OtpSheetBody(),
  );
}

class _OtpSheetBody extends StatefulWidget {
  const _OtpSheetBody();
  @override
  State<_OtpSheetBody> createState() => _OtpSheetBodyState();
}

class _OtpSheetBodyState extends State<_OtpSheetBody> {
  String _code = '';
  @override
  Widget build(BuildContext context) {
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: <Widget>[
      Text('Ask the customer for the 6-digit code shown in their FixiT app.', style: Theme.of(context).textTheme.bodyMedium?.copyWith(color: FxColors.textMuted)),
      const SizedBox(height: FxSpace.s4),
      FxOtpField(onChanged: (String v) => setState(() => _code = v), onCompleted: (String v) => Navigator.of(context).pop(v)),
      const SizedBox(height: FxSpace.s5),
      FxButton(label: 'Start job', size: FxButtonSize.lg, onPressed: _code.length == 6 ? () => Navigator.of(context).pop(_code) : null),
    ]);
  }
}

/// Collect extra work lines. Resolves to the list or null.
Future<List<ExtraWorkItem>?> showExtraWorkSheet(BuildContext context) {
  return showFxBottomSheet<List<ExtraWorkItem>>(context, title: 'Add extra work', builder: (BuildContext ctx) => const _ExtraWorkBody());
}

class _ExtraWorkBody extends StatefulWidget {
  const _ExtraWorkBody();
  @override
  State<_ExtraWorkBody> createState() => _ExtraWorkBodyState();
}

class _ExtraWorkBodyState extends State<_ExtraWorkBody> {
  final GlobalKey<FormState> _form = GlobalKey<FormState>();
  final TextEditingController _label = TextEditingController();
  final TextEditingController _amount = TextEditingController();
  final List<ExtraWorkItem> _items = <ExtraWorkItem>[];

  @override
  void dispose() {
    _label.dispose();
    _amount.dispose();
    super.dispose();
  }

  void _add() {
    if (!(_form.currentState?.validate() ?? false)) return;
    final int paise = parseRupeesToPaise(_amount.text) ?? 0;
    setState(() {
      _items.add(ExtraWorkItem(label: _label.text.trim(), amount: paise, approvedByCustomer: false));
      _label.clear();
      _amount.clear();
    });
  }

  @override
  Widget build(BuildContext context) {
    final TextTheme t = Theme.of(context).textTheme;
    final int total = _items.fold<int>(0, (int a, ExtraWorkItem e) => a + e.amount);
    return Form(
      key: _form,
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: <Widget>[
        const FxInlineAlert(message: 'The customer must approve extra work in their app before it is added to the bill.'),
        const SizedBox(height: FxSpace.s4),
        FxTextField(label: 'Work description', controller: _label, hint: 'e.g. Replace capacitor', textCapitalization: TextCapitalization.sentences, validator: (String? v) => FxValidators.required(v, label: 'Description')),
        const SizedBox(height: FxSpace.s3),
        FxTextField(
          label: 'Amount',
          controller: _amount,
          prefixText: '\u20B9 ',
          keyboardType: const TextInputType.numberWithOptions(decimal: true),
          inputFormatters: <TextInputFormatter>[FilteringTextInputFormatter.allow(RegExp(r'[\d.]'))],
          validator: (String? v) {
            final int? p = parseRupeesToPaise(v ?? '');
            if (p == null || p <= 0) return 'Enter a valid amount';
            return null;
          },
        ),
        const SizedBox(height: FxSpace.s3),
        FxButton(label: 'Add line', variant: FxButtonVariant.outline, onPressed: _add),
        if (_items.isNotEmpty) ...<Widget>[
          const SizedBox(height: FxSpace.s4),
          for (int i = 0; i < _items.length; i++)
            ListTile(
              dense: true,
              contentPadding: EdgeInsets.zero,
              title: Text(_items[i].label),
              trailing: Row(mainAxisSize: MainAxisSize.min, children: <Widget>[
                FxMoney(_items[i].amount, style: t.labelLarge),
                FxIconButton(icon: Icons.close, label: 'Remove ${_items[i].label}', onPressed: () => setState(() => _items.removeAt(i))),
              ]),
            ),
          const Divider(),
          FxKeyValue(label: 'Total extra', value: formatMoney(total)),
        ],
        const SizedBox(height: FxSpace.s5),
        FxButton(label: 'Send for approval', size: FxButtonSize.lg, onPressed: _items.isEmpty ? null : () => Navigator.of(context).pop(List<ExtraWorkItem>.unmodifiable(_items))),
      ]),
    );
  }
}

class CollectPaymentResult {
  const CollectPaymentResult({required this.method, this.reference});
  final CollectionMethod method;
  final String? reference;
}

/// Pay-after-service collection. Resolves to the chosen method (+ UPI reference) or null.
Future<CollectPaymentResult?> showCollectPaymentSheet(BuildContext context, {required int amountPaise}) {
  return showFxBottomSheet<CollectPaymentResult>(context, title: 'Collect ${formatMoney(amountPaise)}', builder: (BuildContext ctx) => const _CollectBody());
}

class _CollectBody extends StatefulWidget {
  const _CollectBody();
  @override
  State<_CollectBody> createState() => _CollectBodyState();
}

class _CollectBodyState extends State<_CollectBody> {
  CollectionMethod _method = CollectionMethod.cash;
  final TextEditingController _ref = TextEditingController();
  final GlobalKey<FormState> _form = GlobalKey<FormState>();

  @override
  void dispose() {
    _ref.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Form(
      key: _form,
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: <Widget>[
        SegmentedButton<CollectionMethod>(
          segments: CollectionMethod.values.map((CollectionMethod m) => ButtonSegment<CollectionMethod>(value: m, label: Text(m.label))).toList(),
          selected: <CollectionMethod>{_method},
          onSelectionChanged: (Set<CollectionMethod> s) => setState(() => _method = s.first),
        ),
        const SizedBox(height: FxSpace.s4),
        if (_method == CollectionMethod.upi)
          FxTextField(
            label: 'UPI transaction reference',
            controller: _ref,
            hint: '12-digit UTR / reference number',
            textCapitalization: TextCapitalization.characters,
            validator: (String? v) => FxValidators.minLength(v, 6, label: 'Reference'),
          )
        else
          Text('Confirm you have received the full amount in cash from the customer.', style: Theme.of(context).textTheme.bodyMedium?.copyWith(color: FxColors.textMuted)),
        const SizedBox(height: FxSpace.s5),
        FxButton(
          label: 'Mark as collected',
          variant: FxButtonVariant.accent,
          size: FxButtonSize.lg,
          onPressed: () {
            if (_method == CollectionMethod.upi && !(_form.currentState?.validate() ?? false)) return;
            Navigator.of(context).pop(CollectPaymentResult(method: _method, reference: _method == CollectionMethod.upi ? _ref.text.trim() : null));
          },
        ),
      ]),
    );
  }
}
