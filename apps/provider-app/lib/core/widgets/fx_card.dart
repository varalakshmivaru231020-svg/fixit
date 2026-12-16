import 'package:flutter/material.dart';

import '../theme/tokens.dart';

/// White card with border and 14px radius. [inverse] renders the dark navy variant.
class FxCard extends StatelessWidget {
  const FxCard({
    super.key,
    required this.child,
    this.padding = const EdgeInsets.all(FxSpace.s4),
    this.onTap,
    this.inverse = false,
    this.borderColor,
    this.borderWidth = 1,
    this.elevated = false,
    this.semanticsLabel,
    this.color,
  });

  final Widget child;
  final EdgeInsets padding;
  final VoidCallback? onTap;
  final bool inverse;
  final Color? borderColor;
  final double borderWidth;
  final bool elevated;
  final String? semanticsLabel;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    final Color bg = color ?? (inverse ? FxColors.surfaceInverse : FxColors.surface);
    final Color border = borderColor ?? (inverse ? FxColors.inverseBorder : FxColors.border);
    final Widget body = Padding(padding: padding, child: child);
    final Widget card = DecoratedBox(
      decoration: BoxDecoration(
        color: bg,
        borderRadius: FxRadius.card,
        border: Border.all(color: border, width: borderWidth),
        boxShadow: elevated ? FxShadow.md : null,
      ),
      child: onTap == null
          ? body
          : Material(
              color: Colors.transparent,
              borderRadius: FxRadius.card,
              clipBehavior: Clip.antiAlias,
              child: InkWell(onTap: onTap, child: body),
            ),
    );
    if (semanticsLabel == null) return card;
    return Semantics(label: semanticsLabel, button: onTap != null, child: card);
  }
}

/// Avatar with initials fallback.
class FxAvatar extends StatelessWidget {
  const FxAvatar({super.key, required this.initials, this.imageUrl, this.size = 44, this.inverse = false});
  final String initials;
  final String? imageUrl;
  final double size;
  final bool inverse;

  @override
  Widget build(BuildContext context) {
    final Color bg = inverse ? FxColors.secondary : FxColors.secondarySoft;
    final Color fg = inverse ? FxColors.white : FxColors.primary;
    return ExcludeSemantics(
      child: Container(
        width: size,
        height: size,
        decoration: BoxDecoration(color: bg, shape: BoxShape.circle),
        clipBehavior: Clip.antiAlias,
        alignment: Alignment.center,
        child: imageUrl != null && imageUrl!.isNotEmpty
            ? Image.network(imageUrl!, fit: BoxFit.cover, width: size, height: size, errorBuilder: (BuildContext _, Object __, StackTrace? ___) => _text(context, fg))
            : _text(context, fg),
      ),
    );
  }

  Widget _text(BuildContext context, Color fg) => Text(
        initials,
        style: Theme.of(context).textTheme.titleMedium?.copyWith(color: fg, fontSize: size * 0.36, fontWeight: FontWeight.w700),
      );
}

/// Key/value row used in detail screens.
class FxKeyValue extends StatelessWidget {
  const FxKeyValue({super.key, required this.label, required this.value, this.inverse = false, this.valueStyle});
  final String label;
  final String value;
  final bool inverse;
  final TextStyle? valueStyle;

  @override
  Widget build(BuildContext context) {
    final TextTheme t = Theme.of(context).textTheme;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: FxSpace.s1 + 2),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Expanded(flex: 2, child: Text(label, style: t.bodyMedium?.copyWith(color: inverse ? FxColors.onInverseMuted : FxColors.textMuted))),
          Expanded(flex: 3, child: Text(value, textAlign: TextAlign.end, style: valueStyle ?? t.labelMedium?.copyWith(color: inverse ? FxColors.onInverse : FxColors.text))),
        ],
      ),
    );
  }
}
