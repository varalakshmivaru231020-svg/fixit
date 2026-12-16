import 'package:flutter/material.dart';

import '../models/enums.dart';
import '../theme/tokens.dart';

({Color bg, Color fg}) toneColors(FxSemanticColors c, FxTone tone) {
  switch (tone) {
    case FxTone.neutral:
      return (bg: c.surfaceSunken, fg: c.textMuted);
    case FxTone.info:
      return (bg: c.infoSoft, fg: c.infoText);
    case FxTone.success:
      return (bg: c.successSoft, fg: c.successText);
    case FxTone.warning:
      return (bg: c.warningSoft, fg: c.warningText);
    case FxTone.danger:
      return (bg: c.dangerSoft, fg: c.dangerText);
    case FxTone.accent:
      return (bg: c.accentSoft, fg: c.onAccent);
    case FxTone.purple:
      return (bg: c.purpleSoft, fg: c.purpleText);
  }
}

/// Pill badge coloured by [FxTone]. Use the status enums' `label`/`tone`.
class FxStatusBadge extends StatelessWidget {
  const FxStatusBadge({super.key, required this.label, this.tone = FxTone.neutral, this.icon, this.small = false});

  FxStatusBadge.booking(BookingStatus s, {super.key, this.small = false})
      : label = s.label,
        tone = s.tone,
        icon = null;

  FxStatusBadge.payment(PaymentStatus s, {super.key, this.small = false})
      : label = s.label,
        tone = s.tone,
        icon = null;

  FxStatusBadge.order(OrderStatus s, {super.key, this.small = false})
      : label = s.label,
        tone = s.tone,
        icon = null;

  final String label;
  final FxTone tone;
  final IconData? icon;
  final bool small;

  @override
  Widget build(BuildContext context) {
    final ({Color bg, Color fg}) colors = toneColors(context.fx, tone);
    final TextStyle? style = Theme.of(context)
        .textTheme
        .labelSmall
        ?.copyWith(color: colors.fg, fontWeight: FxTextStyles.semibold);
    return Semantics(
      label: 'Status: $label',
      child: Container(
        padding: EdgeInsets.symmetric(
          horizontal: small ? FxSpacing.s2 : FxSpacing.s3,
          vertical: small ? 2 : FxSpacing.s1,
        ),
        decoration: BoxDecoration(color: colors.bg, borderRadius: FxRadius.pill),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            if (icon != null) ...<Widget>[Icon(icon, size: 12, color: colors.fg), const SizedBox(width: FxSpacing.s1)],
            Text(label, style: style),
          ],
        ),
      ),
    );
  }
}
