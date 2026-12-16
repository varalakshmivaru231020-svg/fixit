import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../network/api_exception.dart';
import '../theme/tokens.dart';

/// SnackBar helper with success / error / info variants.
class FxToast {
  FxToast._();

  static void success(BuildContext context, String message) =>
      _show(context, message, LucideIcons.checkCircle2, FxPalette.green600);

  static void error(BuildContext context, Object? error, {String? fallback}) => _show(
        context,
        error is String ? error : (fallback ?? errorMessage(error)),
        LucideIcons.alertCircle,
        FxPalette.red600,
      );

  static void info(BuildContext context, String message, {String? actionLabel, VoidCallback? onAction}) =>
      _show(context, message, LucideIcons.info, FxPalette.blue400, actionLabel: actionLabel, onAction: onAction);

  static void _show(
    BuildContext context,
    String message,
    IconData icon,
    Color iconColor, {
    String? actionLabel,
    VoidCallback? onAction,
  }) {
    final ScaffoldMessengerState? messenger = ScaffoldMessenger.maybeOf(context);
    if (messenger == null) return;
    messenger
      ..hideCurrentSnackBar()
      ..showSnackBar(
        SnackBar(
          duration: const Duration(seconds: 3),
          content: Row(
            children: <Widget>[
              Icon(icon, size: 18, color: iconColor),
              const SizedBox(width: FxSpacing.s3),
              Expanded(child: Text(message)),
            ],
          ),
          action: actionLabel == null ? null : SnackBarAction(label: actionLabel, onPressed: onAction ?? () {}),
        ),
      );
  }
}
