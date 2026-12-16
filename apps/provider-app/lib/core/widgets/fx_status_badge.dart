import 'package:flutter/material.dart';

import '../models/enums.dart';
import '../theme/tokens.dart';

/// Pill badge whose colours come from [FxStatusTone]. Never pass a raw colour.
class FxStatusBadge extends StatelessWidget {
  const FxStatusBadge({super.key, required this.label, required this.tone, this.dot = true, this.icon});

  final String label;
  final FxStatusTone tone;
  final bool dot;
  final IconData? icon;

  factory FxStatusBadge.booking(BookingStatus s) => FxStatusBadge(label: s.label, tone: s.tone);
  factory FxStatusBadge.payment(PaymentStatus s) => FxStatusBadge(label: s.label, tone: s.tone);
  factory FxStatusBadge.kyc(KycStatus s) => FxStatusBadge(label: s.label, tone: s.tone);
  factory FxStatusBadge.payout(PayoutStatus s) => FxStatusBadge(label: s.label, tone: s.tone);
  factory FxStatusBadge.document(KycDocumentStatus s) => FxStatusBadge(label: s.label, tone: s.tone);

  @override
  Widget build(BuildContext context) {
    final FxToneColors c = tone.colors;
    return Semantics(
      label: 'Status: $label',
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: FxSpace.s2 + 2, vertical: FxSpace.s1),
        decoration: BoxDecoration(color: c.bg, borderRadius: FxRadius.pill),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            if (icon != null)
              Padding(padding: const EdgeInsets.only(right: FxSpace.s1), child: Icon(icon, size: 12, color: c.fg))
            else if (dot)
              Container(width: 6, height: 6, margin: const EdgeInsets.only(right: FxSpace.s1 + 2), decoration: BoxDecoration(color: c.dot, shape: BoxShape.circle)),
            Text(label, style: Theme.of(context).textTheme.labelSmall?.copyWith(color: c.fg, letterSpacing: 0.2)),
          ],
        ),
      ),
    );
  }
}
