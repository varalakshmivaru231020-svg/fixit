import 'package:flutter/material.dart';

import '../theme/tokens.dart';

enum FxButtonVariant { primary, secondary, accent, outline, ghost, danger }

enum FxButtonSize { sm, md, lg }

/// Button mirroring @fixit/ui Button. Shows a spinner and blocks taps while [loading].
class FxButton extends StatelessWidget {
  const FxButton({
    super.key,
    required this.label,
    this.onPressed,
    this.variant = FxButtonVariant.primary,
    this.size = FxButtonSize.md,
    this.loading = false,
    this.expand = false,
    this.icon,
    this.trailingIcon,
    this.semanticLabel,
  });

  final String label;
  final VoidCallback? onPressed;
  final FxButtonVariant variant;
  final FxButtonSize size;
  final bool loading;
  final bool expand;
  final IconData? icon;
  final IconData? trailingIcon;
  final String? semanticLabel;

  bool get _enabled => onPressed != null && !loading;

  @override
  Widget build(BuildContext context) {
    final FxSemanticColors c = context.fx;
    final TextTheme t = Theme.of(context).textTheme;

    late Color bg;
    late Color fg;
    BorderSide side = BorderSide.none;
    switch (variant) {
      case FxButtonVariant.primary:
        bg = c.primary;
        fg = c.onPrimary;
      case FxButtonVariant.secondary:
        bg = c.secondary;
        fg = c.onSecondary;
      case FxButtonVariant.accent:
        bg = c.accent;
        fg = c.onAccent;
      case FxButtonVariant.outline:
        bg = Colors.transparent;
        fg = c.text;
        side = BorderSide(color: c.borderStrong);
      case FxButtonVariant.ghost:
        bg = Colors.transparent;
        fg = c.primary;
      case FxButtonVariant.danger:
        bg = c.danger;
        fg = FxPalette.white;
    }

    final double height = switch (size) {
      FxButtonSize.sm => FxSpacing.touchTarget,
      FxButtonSize.md => 48,
      FxButtonSize.lg => 56,
    };
    final double hPad = switch (size) {
      FxButtonSize.sm => FxSpacing.s3,
      FxButtonSize.md => FxSpacing.s4,
      FxButtonSize.lg => FxSpacing.s5,
    };
    final TextStyle? style = (size == FxButtonSize.sm ? t.labelMedium : t.labelLarge)?.copyWith(color: fg);
    final double disabledOpacity = _enabled || loading ? 1 : 0.5;

    final Widget child = Row(
      mainAxisSize: expand ? MainAxisSize.max : MainAxisSize.min,
      mainAxisAlignment: MainAxisAlignment.center,
      children: <Widget>[
        if (loading)
          Padding(
            padding: const EdgeInsets.only(right: FxSpacing.s2),
            child: SizedBox(
              width: 16,
              height: 16,
              child: CircularProgressIndicator(strokeWidth: 2, color: fg),
            ),
          )
        else if (icon != null)
          Padding(padding: const EdgeInsets.only(right: FxSpacing.s2), child: Icon(icon, size: 18, color: fg)),
        Flexible(child: Text(label, style: style, maxLines: 1, overflow: TextOverflow.ellipsis)),
        if (trailingIcon != null && !loading)
          Padding(padding: const EdgeInsets.only(left: FxSpacing.s2), child: Icon(trailingIcon, size: 18, color: fg)),
      ],
    );

    return Semantics(
      button: true,
      enabled: _enabled,
      label: semanticLabel ?? label,
      child: AnimatedOpacity(
        duration: FxMotion.of(context, FxMotion.fast),
        opacity: disabledOpacity,
        child: ConstrainedBox(
          constraints: BoxConstraints(minHeight: height, minWidth: expand ? double.infinity : FxSpacing.touchTarget),
          child: Material(
            color: bg,
            shape: RoundedRectangleBorder(borderRadius: FxRadius.input, side: side),
            clipBehavior: Clip.antiAlias,
            child: InkWell(
              onTap: _enabled ? onPressed : null,
              child: Padding(
                padding: EdgeInsets.symmetric(horizontal: hPad),
                child: Center(widthFactor: expand ? null : 1, child: child),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// 44x44 icon-only control with a required semantic label.
class FxIconButton extends StatelessWidget {
  const FxIconButton({
    super.key,
    required this.icon,
    required this.label,
    this.onPressed,
    this.color,
    this.background,
    this.size = 22,
    this.badgeCount,
  });

  final IconData icon;
  final String label;
  final VoidCallback? onPressed;
  final Color? color;
  final Color? background;
  final double size;
  final int? badgeCount;

  @override
  Widget build(BuildContext context) {
    final FxSemanticColors c = context.fx;
    final Widget button = Semantics(
      button: true,
      label: label,
      child: Material(
        color: background ?? Colors.transparent,
        shape: const CircleBorder(),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onPressed,
          child: SizedBox(
            width: FxSpacing.touchTarget,
            height: FxSpacing.touchTarget,
            child: Center(child: Icon(icon, size: size, color: color ?? c.text)),
          ),
        ),
      ),
    );
    if (badgeCount == null || badgeCount == 0) return button;
    return Stack(
      clipBehavior: Clip.none,
      children: <Widget>[
        button,
        Positioned(
          right: 4,
          top: 4,
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 1),
            decoration: BoxDecoration(color: c.danger, borderRadius: FxRadius.pill),
            constraints: const BoxConstraints(minWidth: 16),
            child: Text(
              badgeCount! > 9 ? '9+' : '$badgeCount',
              textAlign: TextAlign.center,
              style: Theme.of(context).textTheme.labelSmall?.copyWith(color: FxPalette.white, fontSize: 10),
            ),
          ),
        ),
      ],
    );
  }
}
