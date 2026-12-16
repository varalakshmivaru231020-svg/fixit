import 'package:flutter/material.dart';

import '../theme/tokens.dart';

/// Surface card: white, 14px radius, hairline border, optional shadow and tap.
class FxCard extends StatelessWidget {
  const FxCard({
    super.key,
    required this.child,
    this.padding = const EdgeInsets.all(FxSpacing.s4),
    this.onTap,
    this.color,
    this.elevated = false,
    this.borderColor,
    this.margin,
    this.semanticLabel,
  });

  final Widget child;
  final EdgeInsetsGeometry padding;
  final VoidCallback? onTap;
  final Color? color;
  final bool elevated;
  final Color? borderColor;
  final EdgeInsetsGeometry? margin;
  final String? semanticLabel;

  @override
  Widget build(BuildContext context) {
    final FxSemanticColors c = context.fx;
    final Widget content = Padding(padding: padding, child: child);
    final Widget card = Container(
      margin: margin,
      decoration: BoxDecoration(
        color: color ?? c.surface,
        borderRadius: FxRadius.card,
        border: Border.all(color: borderColor ?? c.border),
        boxShadow: elevated ? FxShadows.sm : null,
      ),
      clipBehavior: Clip.antiAlias,
      child: onTap == null
          ? content
          : Material(
              color: Colors.transparent,
              child: InkWell(onTap: onTap, child: content),
            ),
    );
    if (semanticLabel == null) return card;
    return Semantics(button: onTap != null, label: semanticLabel, child: card);
  }
}

/// "Title ... See all" row used above horizontal lists.
class FxSectionHeading extends StatelessWidget {
  const FxSectionHeading({super.key, required this.title, this.subtitle, this.actionLabel, this.onAction});

  final String title;
  final String? subtitle;
  final String? actionLabel;
  final VoidCallback? onAction;

  @override
  Widget build(BuildContext context) {
    final TextTheme t = Theme.of(context).textTheme;
    final FxSemanticColors c = context.fx;
    return Row(
      crossAxisAlignment: CrossAxisAlignment.center,
      children: <Widget>[
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              Text(title, style: t.titleLarge),
              if (subtitle != null) ...<Widget>[
                const SizedBox(height: 2),
                Text(subtitle!, style: t.bodyMedium?.copyWith(color: c.textMuted)),
              ],
            ],
          ),
        ),
        if (actionLabel != null)
          TextButton(
            onPressed: onAction,
            child: Text(actionLabel!, style: t.labelMedium?.copyWith(color: c.link)),
          ),
      ],
    );
  }
}

/// Key/value row used in summaries.
class FxKeyValue extends StatelessWidget {
  const FxKeyValue({super.key, required this.label, required this.value, this.valueColor, this.bold = false});

  final String label;
  final String value;
  final Color? valueColor;
  final bool bold;

  @override
  Widget build(BuildContext context) {
    final TextTheme t = Theme.of(context).textTheme;
    final FxSemanticColors c = context.fx;
    final TextStyle? style = bold ? t.titleMedium : t.bodyMedium;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: FxSpacing.s1),
      child: Row(
        children: <Widget>[
          Expanded(child: Text(label, style: style?.copyWith(color: bold ? c.text : c.textMuted))),
          Text(value, style: style?.copyWith(color: valueColor ?? c.text)),
        ],
      ),
    );
  }
}
