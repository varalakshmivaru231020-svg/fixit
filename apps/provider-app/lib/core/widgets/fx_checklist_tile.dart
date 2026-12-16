import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../theme/tokens.dart';

/// 44dp checklist row with an animated check indicator.
class FxChecklistTile extends StatelessWidget {
  const FxChecklistTile({
    super.key,
    required this.label,
    required this.done,
    this.onChanged,
    this.required = true,
    this.subtitle,
    this.trailing,
    this.locked = false,
  });

  final String label;
  final bool done;
  final ValueChanged<bool>? onChanged;
  final bool required;
  final String? subtitle;
  final Widget? trailing;
  /// Locked steps are completed through a dedicated action (OTP, payment) rather than a tap.
  final bool locked;

  @override
  Widget build(BuildContext context) {
    final TextTheme t = Theme.of(context).textTheme;
    final bool interactive = onChanged != null && !locked;
    return Semantics(
      checked: done,
      enabled: interactive,
      label: '$label${required ? '' : ', optional'}${locked ? ', completed through its own step' : ''}',
      child: InkWell(
        onTap: interactive ? () => onChanged!(!done) : null,
        borderRadius: FxRadius.input,
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: FxLayout.touchTarget + 4),
          child: Padding(
            padding: const EdgeInsets.symmetric(vertical: FxSpace.s2, horizontal: FxSpace.s1),
            child: Row(
              children: <Widget>[
                ExcludeSemantics(
                  child: AnimatedContainer(
                    duration: FxMotion.respect(context, FxMotion.base),
                    curve: FxMotion.standard,
                    width: 24,
                    height: 24,
                    decoration: BoxDecoration(
                      color: done ? FxColors.success : Colors.transparent,
                      borderRadius: BorderRadius.circular(FxRadius.sm),
                      border: Border.all(color: done ? FxColors.success : FxColors.borderStrong, width: 1.5),
                    ),
                    alignment: Alignment.center,
                    child: done ? const Icon(LucideIcons.check, size: 16, color: FxColors.white) : (locked ? const Icon(LucideIcons.lock, size: 12, color: FxColors.textSubtle) : null),
                  ),
                ),
                const SizedBox(width: FxSpace.s3),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: <Widget>[
                      Text(
                        label,
                        style: t.bodyLarge?.copyWith(
                          color: done ? FxColors.textMuted : FxColors.text,
                          decoration: done ? TextDecoration.lineThrough : null,
                          decorationColor: FxColors.textSubtle,
                        ),
                      ),
                      if (subtitle != null) Text(subtitle!, style: t.bodySmall),
                    ],
                  ),
                ),
                if (trailing != null) trailing!,
              ],
            ),
          ),
        ),
      ),
    );
  }
}
