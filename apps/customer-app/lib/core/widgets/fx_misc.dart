import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../theme/tokens.dart';

/// Network image with reserved space, placeholder and fallback icon.
class FxNetworkImage extends StatelessWidget {
  const FxNetworkImage({
    super.key,
    required this.url,
    this.width,
    this.height,
    this.aspectRatio,
    this.radius = FxRadius.md,
    this.fit = BoxFit.cover,
    this.fallbackIcon = LucideIcons.image,
  });

  final String? url;
  final double? width;
  final double? height;
  final double? aspectRatio;
  final double radius;
  final BoxFit fit;
  final IconData fallbackIcon;

  @override
  Widget build(BuildContext context) {
    final FxSemanticColors c = context.fx;
    final Widget fallback = Container(
      color: c.surfaceSunken,
      alignment: Alignment.center,
      child: Icon(fallbackIcon, color: c.textSubtle, size: 24),
    );
    final String? u = url;
    Widget img = (u == null || u.isEmpty)
        ? fallback
        : CachedNetworkImage(
            imageUrl: u,
            fit: fit,
            width: width,
            height: height,
            placeholder: (BuildContext _, String __) => Container(color: c.surfaceSunken),
            errorWidget: (BuildContext _, String __, Object ___) => fallback,
          );
    if (aspectRatio != null) img = AspectRatio(aspectRatio: aspectRatio!, child: img);
    return ClipRRect(
      borderRadius: BorderRadius.circular(radius),
      child: SizedBox(width: width, height: height, child: img),
    );
  }
}

/// Circular avatar with initials fallback.
class FxAvatar extends StatelessWidget {
  const FxAvatar({super.key, required this.name, this.url, this.size = 40});

  final String name;
  final String? url;
  final double size;

  String get _initials {
    final List<String> parts = name.trim().split(RegExp(r'\s+')).where((String p) => p.isNotEmpty).toList();
    if (parts.isEmpty) return '?';
    if (parts.length == 1) return parts.first.substring(0, 1).toUpperCase();
    return '${parts.first.substring(0, 1)}${parts.last.substring(0, 1)}'.toUpperCase();
  }

  @override
  Widget build(BuildContext context) {
    final FxSemanticColors c = context.fx;
    final String? u = url;
    return Semantics(
      label: name,
      image: true,
      child: ClipOval(
        child: Container(
          width: size,
          height: size,
          color: c.secondarySoft,
          alignment: Alignment.center,
          child: (u == null || u.isEmpty)
              ? Text(
                  _initials,
                  style: Theme.of(context).textTheme.labelLarge?.copyWith(color: c.primary, fontSize: size * 0.38),
                )
              : CachedNetworkImage(imageUrl: u, fit: BoxFit.cover, width: size, height: size),
        ),
      ),
    );
  }
}

/// Selectable filter chip (All / Cleaning / Electrical ...), 44dp tall.
class FxChoiceChip extends StatelessWidget {
  const FxChoiceChip({super.key, required this.label, required this.selected, required this.onSelected, this.icon});

  final String label;
  final bool selected;
  final VoidCallback onSelected;
  final IconData? icon;

  @override
  Widget build(BuildContext context) {
    final FxSemanticColors c = context.fx;
    final TextTheme t = Theme.of(context).textTheme;
    return Semantics(
      button: true,
      selected: selected,
      label: label,
      child: Material(
        color: selected ? c.primary : c.surface,
        shape: RoundedRectangleBorder(borderRadius: FxRadius.pill, side: BorderSide(color: selected ? c.primary : c.border)),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onSelected,
          child: Container(
            height: 40,
            padding: const EdgeInsets.symmetric(horizontal: FxSpacing.s4),
            alignment: Alignment.center,
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: <Widget>[
                if (icon != null) ...<Widget>[
                  Icon(icon, size: 16, color: selected ? c.onPrimary : c.textMuted),
                  const SizedBox(width: FxSpacing.s2),
                ],
                Text(label, style: t.labelMedium?.copyWith(color: selected ? c.onPrimary : c.text)),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// Settings-style row with chevron.
class FxListRow extends StatelessWidget {
  const FxListRow({
    super.key,
    required this.title,
    this.subtitle,
    this.icon,
    this.onTap,
    this.trailing,
    this.destructive = false,
  });

  final String title;
  final String? subtitle;
  final IconData? icon;
  final VoidCallback? onTap;
  final Widget? trailing;
  final bool destructive;

  @override
  Widget build(BuildContext context) {
    final FxSemanticColors c = context.fx;
    final TextTheme t = Theme.of(context).textTheme;
    final Color fg = destructive ? c.dangerText : c.text;
    return InkWell(
      onTap: onTap,
      child: ConstrainedBox(
        constraints: const BoxConstraints(minHeight: 56),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: FxSpacing.s4, vertical: FxSpacing.s3),
          child: Row(
            children: <Widget>[
              if (icon != null) ...<Widget>[
                Container(
                  width: 36,
                  height: 36,
                  decoration: BoxDecoration(
                    color: destructive ? c.dangerSoft : c.surfaceSunken,
                    borderRadius: BorderRadius.circular(FxRadius.md),
                  ),
                  child: Icon(icon, size: 18, color: destructive ? c.dangerText : c.textMuted),
                ),
                const SizedBox(width: FxSpacing.s3),
              ],
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: <Widget>[
                    Text(title, style: t.bodyLarge?.copyWith(fontWeight: FxTextStyles.medium, color: fg)),
                    if (subtitle != null) Text(subtitle!, style: t.bodySmall?.copyWith(color: c.textMuted)),
                  ],
                ),
              ),
              trailing ?? (onTap == null ? const SizedBox.shrink() : Icon(LucideIcons.chevronRight, size: 18, color: c.textSubtle)),
            ],
          ),
        ),
      ),
    );
  }
}

/// Sticky bottom action bar (e.g. "1 service ₹499 / Choose slot").
class FxBottomBar extends StatelessWidget {
  const FxBottomBar({super.key, required this.child, this.dark = false});

  final Widget child;
  final bool dark;

  @override
  Widget build(BuildContext context) {
    final FxSemanticColors c = context.fx;
    return Container(
      decoration: BoxDecoration(
        color: dark ? c.surfaceInverse : c.surface,
        border: dark ? null : Border(top: BorderSide(color: c.border)),
        boxShadow: FxShadows.lg,
      ),
      child: SafeArea(
        top: false,
        child: Padding(padding: const EdgeInsets.all(FxSpacing.s4), child: child),
      ),
    );
  }
}

/// Wraps a scrollable in RefreshIndicator so lists support pull-to-refresh.
class FxRefresh extends StatelessWidget {
  const FxRefresh({super.key, required this.onRefresh, required this.child});

  final Future<void> Function() onRefresh;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    return RefreshIndicator(
      onRefresh: onRefresh,
      color: context.fx.primary,
      child: child,
    );
  }
}
