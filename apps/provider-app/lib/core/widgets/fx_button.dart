import 'package:flutter/material.dart';

import '../theme/tokens.dart';

enum FxButtonVariant { primary, secondary, accent, outline, ghost, danger, dangerOutline }

enum FxButtonSize { sm, md, lg }

/// Token-driven button. Always >= 44dp tall, shows a spinner while [loading] and blocks double taps.
class FxButton extends StatelessWidget {
  const FxButton({
    super.key,
    required this.label,
    required this.onPressed,
    this.variant = FxButtonVariant.primary,
    this.size = FxButtonSize.md,
    this.loading = false,
    this.icon,
    this.trailingIcon,
    this.fullWidth = false,
    this.semanticsLabel,
  });

  final String label;
  final VoidCallback? onPressed;
  final FxButtonVariant variant;
  final FxButtonSize size;
  final bool loading;
  final IconData? icon;
  final IconData? trailingIcon;
  final bool fullWidth;
  final String? semanticsLabel;

  bool get _enabled => onPressed != null && !loading;

  double get _height {
    switch (size) {
      case FxButtonSize.sm:
        return FxLayout.touchTarget;
      case FxButtonSize.md:
        return 48;
      case FxButtonSize.lg:
        return 56;
    }
  }

  double get _fontSize => size == FxButtonSize.sm ? FxText.sm : FxText.base;

  _Palette _palette() {
    switch (variant) {
      case FxButtonVariant.primary:
        return const _Palette(bg: FxColors.primary, fg: FxColors.onPrimary, border: Colors.transparent, overlay: FxColors.primaryHover);
      case FxButtonVariant.secondary:
        return const _Palette(bg: FxColors.secondary, fg: FxColors.onSecondary, border: Colors.transparent, overlay: FxColors.secondaryHover);
      case FxButtonVariant.accent:
        return const _Palette(bg: FxColors.accent, fg: FxColors.onAccent, border: Colors.transparent, overlay: FxColors.accentHover);
      case FxButtonVariant.outline:
        return const _Palette(bg: FxColors.surface, fg: FxColors.text, border: FxColors.borderStrong, overlay: FxColors.surfaceSunken);
      case FxButtonVariant.ghost:
        return const _Palette(bg: Colors.transparent, fg: FxColors.primary, border: Colors.transparent, overlay: FxColors.secondarySoft);
      case FxButtonVariant.danger:
        return const _Palette(bg: FxColors.danger, fg: FxColors.white, border: Colors.transparent, overlay: FxColors.dangerHover);
      case FxButtonVariant.dangerOutline:
        return const _Palette(bg: FxColors.surface, fg: FxColors.dangerText, border: FxColors.danger, overlay: FxColors.dangerSoft);
    }
  }

  @override
  Widget build(BuildContext context) {
    final _Palette p = _palette();
    final Color fg = _enabled ? p.fg : FxColors.textDisabled;
    final Color bg = _enabled ? p.bg : (variant == FxButtonVariant.ghost ? Colors.transparent : FxColors.surfaceSunken);
    final Color border = _enabled ? p.border : (p.border == Colors.transparent ? Colors.transparent : FxColors.border);

    final TextStyle style = Theme.of(context).textTheme.labelLarge!.copyWith(color: fg, fontSize: _fontSize, fontWeight: FontWeight.w600);

    final List<Widget> children = <Widget>[
      if (loading)
        SizedBox(
          width: 18,
          height: 18,
          child: CircularProgressIndicator(strokeWidth: 2, valueColor: AlwaysStoppedAnimation<Color>(fg)),
        )
      else if (icon != null)
        Icon(icon, size: 18, color: fg),
      if (loading || icon != null) const SizedBox(width: FxSpace.s2),
      Flexible(child: Text(label, style: style, maxLines: 1, overflow: TextOverflow.ellipsis, textAlign: TextAlign.center)),
      if (trailingIcon != null && !loading) ...<Widget>[
        const SizedBox(width: FxSpace.s2),
        Icon(trailingIcon, size: 18, color: fg),
      ],
    ];

    final Widget button = Semantics(
      button: true,
      enabled: _enabled,
      label: semanticsLabel ?? (loading ? '$label, loading' : null),
      child: SizedBox(
        height: _height,
        width: fullWidth ? double.infinity : null,
        child: Material(
          color: bg,
          shape: RoundedRectangleBorder(borderRadius: FxRadius.input, side: BorderSide(color: border)),
          clipBehavior: Clip.antiAlias,
          child: InkWell(
            onTap: _enabled ? onPressed : null,
            overlayColor: WidgetStateProperty.all(p.overlay.withValues(alpha: variant == FxButtonVariant.outline || variant == FxButtonVariant.ghost || variant == FxButtonVariant.dangerOutline ? 1 : 0.25)),
            focusColor: FxColors.ring.withValues(alpha: 0.25),
            child: Padding(
              padding: EdgeInsets.symmetric(horizontal: size == FxButtonSize.sm ? FxSpace.s3 : FxSpace.s5),
              child: Row(mainAxisSize: fullWidth ? MainAxisSize.max : MainAxisSize.min, mainAxisAlignment: MainAxisAlignment.center, children: children),
            ),
          ),
        ),
      ),
    );
    return button;
  }
}

class _Palette {
  const _Palette({required this.bg, required this.fg, required this.border, required this.overlay});
  final Color bg;
  final Color fg;
  final Color border;
  final Color overlay;
}

/// Icon-only control with a mandatory accessible label and a 44dp target.
class FxIconButton extends StatelessWidget {
  const FxIconButton({
    super.key,
    required this.icon,
    required this.label,
    required this.onPressed,
    this.color,
    this.background,
    this.size = FxLayout.touchTarget,
  });

  final IconData icon;
  final String label;
  final VoidCallback? onPressed;
  final Color? color;
  final Color? background;
  final double size;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      button: true,
      label: label,
      enabled: onPressed != null,
      child: SizedBox(
        width: size,
        height: size,
        child: Material(
          color: background ?? Colors.transparent,
          shape: const CircleBorder(),
          clipBehavior: Clip.antiAlias,
          child: InkWell(
            onTap: onPressed,
            child: Center(child: Icon(icon, size: 22, color: onPressed == null ? FxColors.textDisabled : (color ?? FxColors.text))),
          ),
        ),
      ),
    );
  }
}

/// Inline text link (e.g. "View payouts", "Report an issue").
class FxLinkButton extends StatelessWidget {
  const FxLinkButton({super.key, required this.label, required this.onPressed, this.color = FxColors.link, this.icon});
  final String label;
  final VoidCallback? onPressed;
  final Color color;
  final IconData? icon;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      button: true,
      link: true,
      label: label,
      child: InkWell(
        onTap: onPressed,
        borderRadius: FxRadius.input,
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: FxLayout.touchTarget),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: FxSpace.s2),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: <Widget>[
                Text(label, style: Theme.of(context).textTheme.labelMedium?.copyWith(color: color, fontWeight: FontWeight.w600)),
                if (icon != null) ...<Widget>[const SizedBox(width: FxSpace.s1), Icon(icon, size: 16, color: color)],
              ],
            ),
          ),
        ),
      ),
    );
  }
}
