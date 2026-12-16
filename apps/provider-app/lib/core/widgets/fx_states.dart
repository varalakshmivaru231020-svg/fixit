import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../network/api_client.dart';
import '../theme/tokens.dart';
import 'fx_button.dart';

/// Specific empty state with a next action ("No jobs today. Go online to receive requests.").
class FxEmptyState extends StatelessWidget {
  const FxEmptyState({
    super.key,
    required this.title,
    required this.message,
    this.icon = LucideIcons.inbox,
    this.actionLabel,
    this.onAction,
    this.compact = false,
  });

  final String title;
  final String message;
  final IconData icon;
  final String? actionLabel;
  final VoidCallback? onAction;
  final bool compact;

  @override
  Widget build(BuildContext context) {
    final TextTheme t = Theme.of(context).textTheme;
    return Semantics(
      container: true,
      child: Padding(
        padding: EdgeInsets.symmetric(vertical: compact ? FxSpace.s6 : FxSpace.s12, horizontal: FxSpace.s6),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            Container(
              width: 56,
              height: 56,
              decoration: const BoxDecoration(color: FxColors.secondarySoft, shape: BoxShape.circle),
              alignment: Alignment.center,
              child: Icon(icon, color: FxColors.primary, size: 26),
            ),
            const SizedBox(height: FxSpace.s4),
            Text(title, style: t.titleLarge, textAlign: TextAlign.center),
            const SizedBox(height: FxSpace.s2),
            Text(message, style: t.bodyMedium?.copyWith(color: FxColors.textMuted), textAlign: TextAlign.center),
            if (actionLabel != null && onAction != null) ...<Widget>[
              const SizedBox(height: FxSpace.s5),
              FxButton(label: actionLabel!, onPressed: onAction, variant: FxButtonVariant.outline, size: FxButtonSize.sm),
            ],
          ],
        ),
      ),
    );
  }
}

/// Error state with retry. Accepts any error object and derives user-facing copy.
class FxErrorState extends StatelessWidget {
  const FxErrorState({super.key, required this.error, required this.onRetry, this.title, this.compact = false});

  final Object error;
  final VoidCallback? onRetry;
  final String? title;
  final bool compact;

  static String messageFor(Object error) {
    final ApiException e = ApiException.from(error);
    return e.userMessage;
  }

  @override
  Widget build(BuildContext context) {
    final TextTheme t = Theme.of(context).textTheme;
    final ApiException e = ApiException.from(error);
    return Semantics(
      container: true,
      liveRegion: true,
      child: Padding(
        padding: EdgeInsets.symmetric(vertical: compact ? FxSpace.s6 : FxSpace.s12, horizontal: FxSpace.s6),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            Container(
              width: 56,
              height: 56,
              decoration: const BoxDecoration(color: FxColors.dangerSoft, shape: BoxShape.circle),
              alignment: Alignment.center,
              child: Icon(e.isNetwork ? LucideIcons.wifiOff : LucideIcons.alertTriangle, color: FxColors.dangerText, size: 26),
            ),
            const SizedBox(height: FxSpace.s4),
            Text(title ?? (e.isNetwork ? 'You are offline' : 'Something went wrong'), style: t.titleLarge, textAlign: TextAlign.center),
            const SizedBox(height: FxSpace.s2),
            Text(e.userMessage, style: t.bodyMedium?.copyWith(color: FxColors.textMuted), textAlign: TextAlign.center),
            if (onRetry != null) ...<Widget>[
              const SizedBox(height: FxSpace.s5),
              FxButton(label: 'Try again', icon: LucideIcons.refreshCw, onPressed: onRetry, variant: FxButtonVariant.outline, size: FxButtonSize.sm),
            ],
          ],
        ),
      ),
    );
  }
}

/// Inline alert (info / warning / danger / success) for in-context messages.
class FxInlineAlert extends StatelessWidget {
  const FxInlineAlert({super.key, required this.message, this.title, this.tone = _AlertTone.info, this.action});
  const FxInlineAlert.warning({super.key, required this.message, this.title, this.action}) : tone = _AlertTone.warning;
  const FxInlineAlert.danger({super.key, required this.message, this.title, this.action}) : tone = _AlertTone.danger;
  const FxInlineAlert.success({super.key, required this.message, this.title, this.action}) : tone = _AlertTone.success;

  final String message;
  final String? title;
  final _AlertTone tone;
  final Widget? action;

  @override
  Widget build(BuildContext context) {
    final TextTheme t = Theme.of(context).textTheme;
    late Color bg;
    late Color fg;
    late IconData icon;
    switch (tone) {
      case _AlertTone.info:
        bg = FxColors.infoSoft;
        fg = FxColors.infoText;
        icon = LucideIcons.info;
      case _AlertTone.warning:
        bg = FxColors.warningSoft;
        fg = FxColors.warningText;
        icon = LucideIcons.alertTriangle;
      case _AlertTone.danger:
        bg = FxColors.dangerSoft;
        fg = FxColors.dangerText;
        icon = LucideIcons.alertOctagon;
      case _AlertTone.success:
        bg = FxColors.successSoft;
        fg = FxColors.successText;
        icon = LucideIcons.checkCircle2;
    }
    return Semantics(
      liveRegion: true,
      child: Container(
        padding: const EdgeInsets.all(FxSpace.s3),
        decoration: BoxDecoration(color: bg, borderRadius: FxRadius.input),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: <Widget>[
            Icon(icon, size: 18, color: fg),
            const SizedBox(width: FxSpace.s2),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: <Widget>[
                  if (title != null) Text(title!, style: t.labelMedium?.copyWith(color: fg, fontWeight: FontWeight.w600)),
                  Text(message, style: t.bodyMedium?.copyWith(color: fg)),
                  if (action != null) Padding(padding: const EdgeInsets.only(top: FxSpace.s1), child: action),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

enum _AlertTone { info, warning, danger, success }
