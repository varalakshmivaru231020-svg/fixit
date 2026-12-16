import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../network/api_exception.dart';
import '../theme/tokens.dart';
import 'fx_button.dart';

/// Empty state with a specific message and a next action.
class FxEmptyState extends StatelessWidget {
  const FxEmptyState({
    super.key,
    required this.title,
    this.message,
    this.icon = LucideIcons.inbox,
    this.actionLabel,
    this.onAction,
    this.compact = false,
  });

  final String title;
  final String? message;
  final IconData icon;
  final String? actionLabel;
  final VoidCallback? onAction;
  final bool compact;

  @override
  Widget build(BuildContext context) {
    final FxSemanticColors c = context.fx;
    final TextTheme t = Theme.of(context).textTheme;
    return Center(
      child: Padding(
        padding: EdgeInsets.all(compact ? FxSpacing.s4 : FxSpacing.s8),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            Container(
              width: 64,
              height: 64,
              decoration: BoxDecoration(color: c.surfaceSunken, borderRadius: FxRadius.card),
              child: Icon(icon, size: 28, color: c.textMuted),
            ),
            const SizedBox(height: FxSpacing.s4),
            Text(title, style: t.titleMedium, textAlign: TextAlign.center),
            if (message != null) ...<Widget>[
              const SizedBox(height: FxSpacing.s2),
              Text(message!, style: t.bodyMedium?.copyWith(color: c.textMuted), textAlign: TextAlign.center),
            ],
            if (actionLabel != null) ...<Widget>[
              const SizedBox(height: FxSpacing.s5),
              FxButton(label: actionLabel!, onPressed: onAction, variant: FxButtonVariant.secondary),
            ],
          ],
        ),
      ),
    );
  }
}

/// Error state with retry. Message comes from [errorMessage].
class FxErrorState extends StatelessWidget {
  const FxErrorState({super.key, this.error, this.title, this.onRetry, this.compact = false});

  final Object? error;
  final String? title;
  final VoidCallback? onRetry;
  final bool compact;

  @override
  Widget build(BuildContext context) {
    final FxSemanticColors c = context.fx;
    final TextTheme t = Theme.of(context).textTheme;
    final Object? err = error;
    final bool offline = err is ApiException && err.isNetwork;
    return Center(
      child: Padding(
        padding: EdgeInsets.all(compact ? FxSpacing.s4 : FxSpacing.s8),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            Container(
              width: 64,
              height: 64,
              decoration: BoxDecoration(color: c.dangerSoft, borderRadius: FxRadius.card),
              child: Icon(offline ? LucideIcons.wifiOff : LucideIcons.alertCircle, size: 28, color: c.dangerText),
            ),
            const SizedBox(height: FxSpacing.s4),
            Text(
              title ?? (offline ? 'You are offline' : 'Something went wrong'),
              style: t.titleMedium,
              textAlign: TextAlign.center,
            ),
            const SizedBox(height: FxSpacing.s2),
            Text(errorMessage(error), style: t.bodyMedium?.copyWith(color: c.textMuted), textAlign: TextAlign.center),
            if (onRetry != null) ...<Widget>[
              const SizedBox(height: FxSpacing.s5),
              FxButton(
                label: 'Try again',
                onPressed: onRetry,
                variant: FxButtonVariant.outline,
                icon: LucideIcons.refreshCw,
              ),
            ],
          ],
        ),
      ),
    );
  }
}

enum FxAlertTone { info, warning, danger, success }

/// Inline alert banner (info/warning/danger/success).
class FxInlineAlert extends StatelessWidget {
  const FxInlineAlert({
    super.key,
    required this.message,
    this.title,
    this.tone = FxAlertTone.info,
    this.icon,
    this.action,
  });

  final String message;
  final String? title;
  final FxAlertTone tone;
  final IconData? icon;
  final Widget? action;

  @override
  Widget build(BuildContext context) {
    final FxSemanticColors c = context.fx;
    final TextTheme t = Theme.of(context).textTheme;
    final Color bg;
    final Color fg;
    final IconData defaultIcon;
    switch (tone) {
      case FxAlertTone.info:
        bg = c.infoSoft;
        fg = c.infoText;
        defaultIcon = LucideIcons.info;
      case FxAlertTone.warning:
        bg = c.warningSoft;
        fg = c.warningText;
        defaultIcon = LucideIcons.alertTriangle;
      case FxAlertTone.danger:
        bg = c.dangerSoft;
        fg = c.dangerText;
        defaultIcon = LucideIcons.alertCircle;
      case FxAlertTone.success:
        bg = c.successSoft;
        fg = c.successText;
        defaultIcon = LucideIcons.checkCircle2;
    }
    return Container(
      padding: const EdgeInsets.all(FxSpacing.s3),
      decoration: BoxDecoration(color: bg, borderRadius: FxRadius.input),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Icon(icon ?? defaultIcon, size: 18, color: fg),
          const SizedBox(width: FxSpacing.s3),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: <Widget>[
                if (title != null) Text(title!, style: t.titleSmall?.copyWith(color: fg)),
                Text(message, style: t.bodyMedium?.copyWith(color: fg)),
              ],
            ),
          ),
          if (action != null) ...<Widget>[const SizedBox(width: FxSpacing.s2), action!],
        ],
      ),
    );
  }
}

/// Renders the four states for an [AsyncValue]: loading skeleton, error with retry,
/// empty (when [isEmpty] says so) and data.
class FxAsyncView<T> extends StatelessWidget {
  const FxAsyncView({
    super.key,
    required this.value,
    required this.data,
    required this.loading,
    this.onRetry,
    this.isEmpty,
    this.empty,
    this.errorTitle,
    this.skipLoadingOnRefresh = true,
  });

  final AsyncValue<T> value;
  final Widget Function(T data) data;
  final Widget Function() loading;
  final VoidCallback? onRetry;
  final bool Function(T data)? isEmpty;
  final Widget Function()? empty;
  final String? errorTitle;
  final bool skipLoadingOnRefresh;

  @override
  Widget build(BuildContext context) {
    return value.when(
      skipLoadingOnRefresh: skipLoadingOnRefresh,
      skipLoadingOnReload: false,
      loading: loading,
      error: (Object e, StackTrace _) => FxErrorState(error: e, title: errorTitle, onRetry: onRetry),
      data: (T d) {
        if (isEmpty != null && empty != null && isEmpty!(d)) return empty!();
        return data(d);
      },
    );
  }
}
