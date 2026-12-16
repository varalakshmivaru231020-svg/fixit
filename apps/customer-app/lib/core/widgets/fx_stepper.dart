import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../theme/tokens.dart';

class FxStep {
  const FxStep({required this.label, this.subtitle});

  final String label;
  final String? subtitle;
}

/// Vertical progress stepper (booking / order status). [currentIndex] is the step
/// in progress; earlier steps render as done. [failed] draws the current step in red.
class FxStepper extends StatelessWidget {
  const FxStepper({super.key, required this.steps, required this.currentIndex, this.failed = false});

  final List<FxStep> steps;
  final int currentIndex;
  final bool failed;

  @override
  Widget build(BuildContext context) {
    final FxSemanticColors c = context.fx;
    final TextTheme t = Theme.of(context).textTheme;
    return Column(
      children: List<Widget>.generate(steps.length, (int i) {
        final bool done = i < currentIndex || (i == currentIndex && i == steps.length - 1 && !failed);
        final bool current = i == currentIndex && !done;
        final bool last = i == steps.length - 1;
        final Color dot = failed && current
            ? c.danger
            : done
                ? c.success
                : current
                    ? c.primary
                    : c.border;
        return Semantics(
          label: '${steps[i].label}${done ? ', completed' : current ? ', current' : ''}',
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              Column(
                children: <Widget>[
                  Container(
                    width: 24,
                    height: 24,
                    decoration: BoxDecoration(
                      color: done || current ? dot : c.surface,
                      shape: BoxShape.circle,
                      border: Border.all(color: dot, width: 2),
                    ),
                    child: done
                        ? const Icon(LucideIcons.check, size: 14, color: FxPalette.white)
                        : current
                            ? Center(
                                child: Container(
                                  width: 8,
                                  height: 8,
                                  decoration: const BoxDecoration(color: FxPalette.white, shape: BoxShape.circle),
                                ),
                              )
                            : null,
                  ),
                  if (!last)
                    Container(
                      width: 2,
                      height: 36,
                      color: i < currentIndex ? c.success : c.border,
                    ),
                ],
              ),
              const SizedBox(width: FxSpacing.s3),
              Expanded(
                child: Padding(
                  padding: const EdgeInsets.only(top: 2, bottom: FxSpacing.s3),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: <Widget>[
                      Text(
                        steps[i].label,
                        style: t.bodyLarge?.copyWith(
                          fontWeight: current || done ? FxTextStyles.semibold : FxTextStyles.regular,
                          color: done || current ? c.text : c.textMuted,
                        ),
                      ),
                      if (steps[i].subtitle != null)
                        Text(steps[i].subtitle!, style: t.bodySmall?.copyWith(color: c.textMuted)),
                    ],
                  ),
                ),
              ),
            ],
          ),
        );
      }),
    );
  }
}

/// Quantity control: minus / count / plus with 44dp targets.
class FxQuantityStepper extends StatelessWidget {
  const FxQuantityStepper({
    super.key,
    required this.value,
    required this.onChanged,
    this.min = 0,
    this.max = 99,
    this.busy = false,
    this.compact = false,
  });

  final int value;
  final ValueChanged<int> onChanged;
  final int min;
  final int max;
  final bool busy;
  final bool compact;

  @override
  Widget build(BuildContext context) {
    final FxSemanticColors c = context.fx;
    final TextTheme t = Theme.of(context).textTheme;
    final double h = compact ? 36 : FxSpacing.touchTarget;
    Widget btn(IconData icon, String label, VoidCallback? onTap) => Semantics(
          button: true,
          label: label,
          child: InkWell(
            onTap: busy ? null : onTap,
            child: SizedBox(
              width: FxSpacing.touchTarget,
              height: h,
              child: Center(child: Icon(icon, size: 16, color: onTap == null ? c.textDisabled : c.primary)),
            ),
          ),
        );
    return Container(
      decoration: BoxDecoration(
        color: c.secondarySoft,
        borderRadius: FxRadius.input,
        border: Border.all(color: c.primary.withValues(alpha: 0.25)),
      ),
      clipBehavior: Clip.antiAlias,
      child: Material(
        color: Colors.transparent,
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            btn(
              (min == 0 && value == 1) ? LucideIcons.trash2 : LucideIcons.minus,
              'Decrease quantity',
              value > min ? () => onChanged(value - 1) : null,
            ),
            SizedBox(
              width: 28,
              child: busy
                  ? Center(child: SizedBox(width: 14, height: 14, child: CircularProgressIndicator(strokeWidth: 2, color: c.primary)))
                  : Text('$value', textAlign: TextAlign.center, style: t.labelLarge?.copyWith(color: c.primary)),
            ),
            btn(LucideIcons.plus, 'Increase quantity', value < max ? () => onChanged(value + 1) : null),
          ],
        ),
      ),
    );
  }
}
