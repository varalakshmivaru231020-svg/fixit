import 'package:flutter/material.dart';

import '../models/cart.dart';
import '../theme/tokens.dart';
import '../utils/format.dart';

/// Renders the server [PriceBreakdown] exactly as returned. Discount shows in green.
class FxPriceBreakdown extends StatelessWidget {
  const FxPriceBreakdown({
    super.key,
    required this.breakdown,
    this.title = 'Payment summary',
    this.serviceLabel = 'Service',
    this.totalLabel = 'To pay',
    this.showTitle = true,
  });

  final PriceBreakdown breakdown;
  final String title;
  final String serviceLabel;
  final String totalLabel;
  final bool showTitle;

  @override
  Widget build(BuildContext context) {
    final FxSemanticColors c = context.fx;
    final TextTheme t = Theme.of(context).textTheme;
    final PriceBreakdown b = breakdown;

    Widget row(String label, String value, {Color? color, bool bold = false, String? sub}) => Padding(
          padding: const EdgeInsets.symmetric(vertical: FxSpacing.s1 + 1),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: <Widget>[
                    Text(
                      label,
                      style: (bold ? t.titleMedium : t.bodyMedium)?.copyWith(color: color ?? (bold ? c.text : c.textMuted)),
                    ),
                    if (sub != null) Text(sub, style: t.bodySmall?.copyWith(color: color ?? c.textMuted)),
                  ],
                ),
              ),
              Text(
                value,
                style: (bold ? t.titleMedium : t.bodyMedium)?.copyWith(color: color ?? c.text, fontWeight: bold ? FxTextStyles.bold : null),
              ),
            ],
          ),
        );

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: <Widget>[
        if (showTitle) ...<Widget>[
          Text(title, style: t.titleMedium),
          const SizedBox(height: FxSpacing.s2),
        ],
        row(serviceLabel, formatMoney(b.subtotal)),
        if (b.additionalCharges != 0) row('Additional charges', formatMoney(b.additionalCharges)),
        row('Visit and safety fee', formatMoney(b.visitFee)),
        if (b.tax != 0) row('Taxes', formatMoney(b.tax)),
        if (b.discount != 0)
          row(
            b.couponCode == null ? 'Discount' : 'Coupon ${b.couponCode}',
            '-${formatMoney(b.discount)}',
            color: c.successText,
            sub: b.couponMessage,
          ),
        Divider(height: FxSpacing.s4, color: c.border),
        row(totalLabel, formatMoney(b.total), bold: true),
      ],
    );
  }
}
