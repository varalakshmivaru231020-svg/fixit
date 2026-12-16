import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../core/theme/tokens.dart';
import '../../../core/widgets/widgets.dart';

/// Shared layout for auth screens: logo, heading, body.
class AuthScaffold extends StatelessWidget {
  const AuthScaffold({super.key, required this.title, required this.subtitle, required this.child, this.showBack = false});

  final String title;
  final String subtitle;
  final Widget child;
  final bool showBack;

  @override
  Widget build(BuildContext context) {
    final FxSemanticColors c = context.fx;
    final TextTheme t = Theme.of(context).textTheme;
    return Scaffold(
      backgroundColor: c.surface,
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(FxSpacing.s6),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: <Widget>[
              Row(
                children: <Widget>[
                  if (showBack)
                    FxIconButton(icon: LucideIcons.arrowLeft, label: 'Back', onPressed: () => Navigator.of(context).maybePop()),
                  if (!showBack) const FxLogo(),
                ],
              ),
              const SizedBox(height: FxSpacing.s10),
              Text(title, style: t.headlineLarge),
              const SizedBox(height: FxSpacing.s2),
              Text(subtitle, style: t.bodyLarge?.copyWith(color: c.textMuted)),
              const SizedBox(height: FxSpacing.s8),
              child,
            ],
          ),
        ),
      ),
    );
  }
}

/// Wordmark: "Fixi" in deep blue with the "T" as an amber wrench mark.
class FxLogo extends StatelessWidget {
  const FxLogo({super.key, this.size = 28, this.onDark = false});

  final double size;
  final bool onDark;

  @override
  Widget build(BuildContext context) {
    final FxSemanticColors c = context.fx;
    final Color fg = onDark ? FxPalette.white : c.primary;
    return Semantics(
      label: 'FixiT',
      excludeSemantics: true,
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          Container(
            width: size + 8,
            height: size + 8,
            decoration: BoxDecoration(color: c.accent, borderRadius: BorderRadius.circular(FxRadius.md)),
            child: Icon(LucideIcons.wrench, size: size * 0.65, color: FxPalette.navy900),
          ),
          const SizedBox(width: FxSpacing.s2),
          Text(
            'FixiT',
            style: Theme.of(context).textTheme.headlineSmall?.copyWith(color: fg, fontSize: size, letterSpacing: -0.5),
          ),
        ],
      ),
    );
  }
}
