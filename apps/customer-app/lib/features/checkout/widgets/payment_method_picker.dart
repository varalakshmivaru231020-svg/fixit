import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../core/models/models.dart';
import '../../../core/theme/tokens.dart';
import '../../../core/widgets/widgets.dart';

IconData paymentMethodIcon(PaymentMethod m) {
  switch (m) {
    case PaymentMethod.upi:
      return LucideIcons.smartphone;
    case PaymentMethod.card:
      return LucideIcons.creditCard;
    case PaymentMethod.netbanking:
      return LucideIcons.landmark;
    case PaymentMethod.wallet:
      return LucideIcons.wallet;
    case PaymentMethod.payAfterService:
      return LucideIcons.banknote;
  }
}

/// Payment method list. Online methods are disabled while no gateway SDK is wired
/// ([onlineAvailable] false) so the user is never sent into a broken payment sheet.
class PaymentMethodPicker extends StatelessWidget {
  const PaymentMethodPicker({
    super.key,
    required this.value,
    required this.onChanged,
    required this.onlineAvailable,
    this.offlineLabel,
    this.offlineDescription,
  });

  final PaymentMethod value;
  final ValueChanged<PaymentMethod> onChanged;
  final bool onlineAvailable;

  /// Overrides for the offline option, e.g. "Pay on delivery" for shop orders.
  final String? offlineLabel;
  final String? offlineDescription;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        if (!onlineAvailable) ...<Widget>[
          const FxInlineAlert(
            message: 'Online payment is not available in this build yet. You can pay the technician or delivery partner directly.',
          ),
          const SizedBox(height: FxSpacing.s3),
        ],
        for (final PaymentMethod m in PaymentMethod.values)
          Padding(
            padding: const EdgeInsets.only(bottom: FxSpacing.s2),
            child: FxSelectTile(
              title: m.isOnline ? m.label : (offlineLabel ?? m.label),
              subtitle: m.isOnline ? m.description : (offlineDescription ?? m.description),
              leading: paymentMethodIcon(m),
              selected: value == m,
              enabled: !m.isOnline || onlineAvailable,
              onTap: () => onChanged(m),
            ),
          ),
      ],
    );
  }
}
