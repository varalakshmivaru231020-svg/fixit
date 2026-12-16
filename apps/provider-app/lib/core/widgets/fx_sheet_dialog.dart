import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../theme/tokens.dart';
import 'fx_button.dart';

/// Bottom sheet with 28px top radius, drag handle, title and safe-area padding.
Future<T?> showFxBottomSheet<T>(
  BuildContext context, {
  required String title,
  required WidgetBuilder builder,
  bool isDismissible = true,
}) {
  return showModalBottomSheet<T>(
    context: context,
    isScrollControlled: true,
    isDismissible: isDismissible,
    enableDrag: isDismissible,
    useSafeArea: true,
    barrierColor: FxColors.overlay,
    builder: (BuildContext ctx) => FxBottomSheet(title: title, child: builder(ctx)),
  );
}

class FxBottomSheet extends StatelessWidget {
  const FxBottomSheet({super.key, required this.title, required this.child});
  final String title;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final EdgeInsets viewInsets = MediaQuery.of(context).viewInsets;
    return Padding(
      padding: EdgeInsets.only(bottom: viewInsets.bottom),
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(FxSpace.s5, 0, FxSpace.s5, FxSpace.s6),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: <Widget>[
            Semantics(header: true, child: Text(title, style: Theme.of(context).textTheme.headlineSmall)),
            const SizedBox(height: FxSpace.s4),
            child,
          ],
        ),
      ),
    );
  }
}

/// Confirmation dialog used before every destructive step. Resolves to true when confirmed.
Future<bool> showFxConfirm(
  BuildContext context, {
  required String title,
  required String message,
  String confirmLabel = 'Confirm',
  String cancelLabel = 'Cancel',
  bool destructive = false,
  IconData? icon,
}) async {
  final bool? result = await showDialog<bool>(
    context: context,
    barrierColor: FxColors.overlay,
    builder: (BuildContext ctx) => FxConfirmDialog(
      title: title,
      message: message,
      confirmLabel: confirmLabel,
      cancelLabel: cancelLabel,
      destructive: destructive,
      icon: icon,
    ),
  );
  return result ?? false;
}

class FxConfirmDialog extends StatelessWidget {
  const FxConfirmDialog({
    super.key,
    required this.title,
    required this.message,
    this.confirmLabel = 'Confirm',
    this.cancelLabel = 'Cancel',
    this.destructive = false,
    this.icon,
  });

  final String title;
  final String message;
  final String confirmLabel;
  final String cancelLabel;
  final bool destructive;
  final IconData? icon;

  @override
  Widget build(BuildContext context) {
    final TextTheme t = Theme.of(context).textTheme;
    return Dialog(
      insetPadding: const EdgeInsets.all(FxSpace.s6),
      child: Padding(
        padding: const EdgeInsets.all(FxSpace.s6),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: <Widget>[
            Container(
              width: 48,
              height: 48,
              decoration: BoxDecoration(color: destructive ? FxColors.dangerSoft : FxColors.secondarySoft, shape: BoxShape.circle),
              alignment: Alignment.center,
              child: Icon(icon ?? (destructive ? LucideIcons.alertTriangle : LucideIcons.helpCircle), color: destructive ? FxColors.dangerText : FxColors.primary, size: 22),
            ),
            const SizedBox(height: FxSpace.s4),
            Semantics(header: true, child: Text(title, style: t.headlineSmall)),
            const SizedBox(height: FxSpace.s2),
            Text(message, style: t.bodyLarge?.copyWith(color: FxColors.textMuted)),
            const SizedBox(height: FxSpace.s6),
            Row(
              children: <Widget>[
                Expanded(child: FxButton(label: cancelLabel, variant: FxButtonVariant.outline, onPressed: () => Navigator.of(context).pop(false))),
                const SizedBox(width: FxSpace.s3),
                Expanded(
                  child: FxButton(
                    label: confirmLabel,
                    variant: destructive ? FxButtonVariant.danger : FxButtonVariant.primary,
                    onPressed: () => Navigator.of(context).pop(true),
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
