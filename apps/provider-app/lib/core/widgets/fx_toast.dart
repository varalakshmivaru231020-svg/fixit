import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../network/api_client.dart';
import '../theme/tokens.dart';

/// Snackbar helpers for success / error / info feedback after mutations.
class FxToast {
  FxToast._();

  static void success(BuildContext context, String message) => _show(context, message, LucideIcons.checkCircle2, FxColors.success);

  static void error(BuildContext context, Object error, {String? fallback}) {
    final String msg = error is String ? error : ApiException.from(error).userMessage;
    _show(context, fallback ?? msg, LucideIcons.alertCircle, FxPalette.red100, duration: const Duration(seconds: 5));
  }

  static void info(BuildContext context, String message) => _show(context, message, LucideIcons.info, FxPalette.blue400);

  static void _show(BuildContext context, String message, IconData icon, Color iconColor, {Duration duration = const Duration(seconds: 3)}) {
    final ScaffoldMessengerState? messenger = ScaffoldMessenger.maybeOf(context);
    if (messenger == null) return;
    messenger.hideCurrentSnackBar();
    messenger.showSnackBar(
      SnackBar(
        duration: duration,
        content: Semantics(
          liveRegion: true,
          child: Row(
            children: <Widget>[
              Icon(icon, size: 18, color: iconColor),
              const SizedBox(width: FxSpace.s3),
              Expanded(child: Text(message, maxLines: 3, overflow: TextOverflow.ellipsis)),
            ],
          ),
        ),
      ),
    );
  }
}
