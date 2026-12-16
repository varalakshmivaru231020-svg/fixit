import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../theme/tokens.dart';

/// Read-only star rating with optional count, e.g. "4.8 (1.2k)".
class FxRating extends StatelessWidget {
  const FxRating({super.key, required this.rating, this.count, this.size = 14, this.showValue = true, this.compact = true});

  final double rating;
  final int? count;
  final double size;
  final bool showValue;
  /// When true shows one star + value; otherwise five stars.
  final bool compact;

  static String formatCount(int n) {
    if (n >= 1000) return '${(n / 1000).toStringAsFixed(n % 1000 == 0 ? 0 : 1)}k';
    return '$n';
  }

  @override
  Widget build(BuildContext context) {
    final FxSemanticColors c = context.fx;
    final TextTheme t = Theme.of(context).textTheme;
    final String label = '${rating.toStringAsFixed(1)} out of 5${count == null ? '' : ', ${formatCount(count!)} ratings'}';
    return Semantics(
      label: label,
      excludeSemantics: true,
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          if (compact)
            Icon(LucideIcons.star, size: size, color: c.accent)
          else
            for (int i = 1; i <= 5; i++)
              Icon(
                LucideIcons.star,
                size: size,
                color: i <= rating.round() ? c.accent : c.border,
              ),
          if (showValue) ...<Widget>[
            const SizedBox(width: FxSpacing.s1),
            Text(rating.toStringAsFixed(1), style: t.labelMedium?.copyWith(color: c.text)),
          ],
          if (count != null) ...<Widget>[
            const SizedBox(width: FxSpacing.s1),
            Text('(${formatCount(count!)})', style: t.bodySmall?.copyWith(color: c.textMuted)),
          ],
        ],
      ),
    );
  }
}

/// Interactive 1-5 star picker with 44dp targets.
class FxStarPicker extends StatelessWidget {
  const FxStarPicker({super.key, required this.value, required this.onChanged, this.size = 36});

  final int value;
  final ValueChanged<int> onChanged;
  final double size;

  static const List<String> labels = <String>['', 'Poor', 'Fair', 'Good', 'Very good', 'Excellent'];

  @override
  Widget build(BuildContext context) {
    final FxSemanticColors c = context.fx;
    final TextTheme t = Theme.of(context).textTheme;
    return Column(
      children: <Widget>[
        Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: List<Widget>.generate(5, (int i) {
            final int star = i + 1;
            final bool filled = star <= value;
            return Semantics(
              button: true,
              selected: filled,
              label: '$star star${star == 1 ? '' : 's'}',
              child: InkWell(
                borderRadius: FxRadius.pill,
                onTap: () => onChanged(star),
                child: SizedBox(
                  width: size + FxSpacing.s2,
                  height: FxSpacing.touchTarget + FxSpacing.s1,
                  child: Center(
                    child: AnimatedScale(
                      scale: filled ? 1 : 0.9,
                      duration: FxMotion.of(context, FxMotion.fast),
                      child: Icon(LucideIcons.star, size: size, color: filled ? c.accent : c.borderStrong),
                    ),
                  ),
                ),
              ),
            );
          }),
        ),
        const SizedBox(height: FxSpacing.s2),
        Text(
          value == 0 ? 'Tap a star to rate' : labels[value],
          style: t.labelMedium?.copyWith(color: value == 0 ? c.textMuted : c.text),
        ),
      ],
    );
  }
}
