import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../app/routes.dart';
import '../../../core/models/models.dart';
import '../../../core/theme/tokens.dart';
import '../../../core/utils/format.dart';
import '../../../core/widgets/widgets.dart';
import 'category_icon.dart';

/// "Service at Home · Sudhama Nagar" header with area picker and bell.
class LocationHeader extends StatelessWidget {
  const LocationHeader({super.key, required this.areaName, required this.onChangeArea, required this.onBell, this.unread = 0});

  final String areaName;
  final VoidCallback onChangeArea;
  final VoidCallback onBell;
  final int unread;

  @override
  Widget build(BuildContext context) {
    final FxSemanticColors c = context.fx;
    final TextTheme t = Theme.of(context).textTheme;
    return Row(
      children: <Widget>[
        Expanded(
          child: Semantics(
            button: true,
            label: 'Service location $areaName. Change area',
            child: InkWell(
              onTap: onChangeArea,
              borderRadius: FxRadius.input,
              child: Padding(
                padding: const EdgeInsets.symmetric(vertical: FxSpacing.s1),
                child: Row(
                  children: <Widget>[
                    Container(
                      width: 36,
                      height: 36,
                      decoration: BoxDecoration(color: c.secondarySoft, borderRadius: BorderRadius.circular(FxRadius.md)),
                      child: Icon(LucideIcons.mapPin, size: 18, color: c.primary),
                    ),
                    const SizedBox(width: FxSpacing.s3),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: <Widget>[
                          Text('Service at Home', style: t.labelSmall?.copyWith(color: c.textMuted)),
                          Row(
                            children: <Widget>[
                              Flexible(
                                child: Text(areaName, style: t.titleMedium, maxLines: 1, overflow: TextOverflow.ellipsis),
                              ),
                              Icon(LucideIcons.chevronDown, size: 16, color: c.textMuted),
                            ],
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
        FxIconButton(icon: LucideIcons.bell, label: 'Notifications', onPressed: onBell, badgeCount: unread),
      ],
    );
  }
}

/// Tappable search bar that opens the search screen.
class HomeSearchBar extends StatelessWidget {
  const HomeSearchBar({super.key, required this.onTap, this.hint = 'Search for AC repair, cleaning...'});

  final VoidCallback onTap;
  final String hint;

  @override
  Widget build(BuildContext context) {
    final FxSemanticColors c = context.fx;
    final TextTheme t = Theme.of(context).textTheme;
    return Semantics(
      button: true,
      label: 'Search services',
      child: Material(
        color: c.surface,
        shape: RoundedRectangleBorder(borderRadius: FxRadius.input, side: BorderSide(color: c.border)),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onTap,
          child: Container(
            height: 48,
            padding: const EdgeInsets.symmetric(horizontal: FxSpacing.s4),
            child: Row(
              children: <Widget>[
                Icon(LucideIcons.search, size: 18, color: c.textSubtle),
                const SizedBox(width: FxSpacing.s3),
                Expanded(child: Text(hint, style: t.bodyLarge?.copyWith(color: c.textSubtle), maxLines: 1, overflow: TextOverflow.ellipsis)),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// Deep-blue promo card: amber tag, headline, coupon code and a white "Book now" button.
class PromoCard extends StatelessWidget {
  const PromoCard({
    super.key,
    required this.tag,
    required this.headline,
    this.code,
    this.description,
    required this.onBook,
  });

  final String tag;
  final String headline;
  final String? code;
  final String? description;
  final VoidCallback onBook;

  @override
  Widget build(BuildContext context) {
    final TextTheme t = Theme.of(context).textTheme;
    return Container(
      padding: const EdgeInsets.all(FxSpacing.s5),
      decoration: BoxDecoration(
        gradient: const LinearGradient(
          colors: <Color>[FxPalette.blue900, FxPalette.blue800],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
        borderRadius: FxRadius.card,
        boxShadow: FxShadows.md,
      ),
      child: Row(
        children: <Widget>[
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: <Widget>[
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: FxSpacing.s2, vertical: 3),
                  decoration: BoxDecoration(color: FxPalette.amber500, borderRadius: BorderRadius.circular(FxRadius.xs)),
                  child: Text(
                    tag.toUpperCase(),
                    style: t.labelSmall?.copyWith(color: FxPalette.navy900, fontWeight: FxTextStyles.bold),
                  ),
                ),
                const SizedBox(height: FxSpacing.s3),
                Text(headline, style: t.headlineSmall?.copyWith(color: FxPalette.white)),
                if (description != null) ...<Widget>[
                  const SizedBox(height: FxSpacing.s1),
                  Text(description!, style: t.bodyMedium?.copyWith(color: FxPalette.blue100)),
                ],
                if (code != null) ...<Widget>[
                  const SizedBox(height: FxSpacing.s2),
                  Semantics(
                    button: true,
                    label: 'Coupon code $code, tap to copy',
                    child: InkWell(
                      onTap: () async {
                        await Clipboard.setData(ClipboardData(text: code!));
                        if (context.mounted) FxToast.success(context, 'Code $code copied');
                      },
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: <Widget>[
                          Text('Use code ', style: t.bodyMedium?.copyWith(color: FxPalette.blue100)),
                          Text(code!, style: t.labelLarge?.copyWith(color: FxPalette.amber400, letterSpacing: 0.5)),
                          const SizedBox(width: FxSpacing.s1),
                          const Icon(LucideIcons.copy, size: 14, color: FxPalette.blue100),
                        ],
                      ),
                    ),
                  ),
                ],
                const SizedBox(height: FxSpacing.s4),
                Material(
                  color: FxPalette.white,
                  shape: RoundedRectangleBorder(borderRadius: FxRadius.input),
                  clipBehavior: Clip.antiAlias,
                  child: InkWell(
                    onTap: onBook,
                    child: Container(
                      height: FxSpacing.touchTarget,
                      padding: const EdgeInsets.symmetric(horizontal: FxSpacing.s5),
                      alignment: Alignment.center,
                      child: Text('Book now', style: t.labelLarge?.copyWith(color: FxPalette.blue900)),
                    ),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(width: FxSpacing.s3),
          const Icon(LucideIcons.badgePercent, size: 64, color: FxPalette.blue700),
        ],
      ),
    );
  }
}

/// Icon + label tile for the "What do you need fixed?" grid.
class CategoryTile extends StatelessWidget {
  const CategoryTile({super.key, required this.label, required this.iconKey, required this.onTap});

  final String label;
  final String iconKey;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final FxSemanticColors c = context.fx;
    final TextTheme t = Theme.of(context).textTheme;
    return Semantics(
      button: true,
      label: label,
      child: InkWell(
        onTap: onTap,
        borderRadius: FxRadius.card,
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: FxSpacing.s2),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              Container(
                width: 56,
                height: 56,
                decoration: BoxDecoration(
                  color: c.surface,
                  borderRadius: BorderRadius.circular(FxRadius.lg),
                  border: Border.all(color: c.border),
                ),
                child: Icon(categoryIcon(iconKey), size: 24, color: c.primary),
              ),
              const SizedBox(height: FxSpacing.s2),
              Text(
                label,
                style: t.labelSmall?.copyWith(color: c.text, fontWeight: FxTextStyles.medium),
                textAlign: TextAlign.center,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// "Most booked" compact card.
class ServiceCard extends StatelessWidget {
  const ServiceCard({super.key, required this.service, this.width = 168});

  final Service service;
  final double width;

  @override
  Widget build(BuildContext context) {
    final FxSemanticColors c = context.fx;
    final TextTheme t = Theme.of(context).textTheme;
    return SizedBox(
      width: width,
      child: FxCard(
        padding: EdgeInsets.zero,
        onTap: () => context.push(AppRoutes.service(service.id)),
        semanticLabel: '${service.name}, ${formatMoney(service.price)}, rated ${service.rating.toStringAsFixed(1)}',
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: <Widget>[
            FxNetworkImage(url: service.imageUrl, aspectRatio: 16 / 10, radius: 0, fallbackIcon: LucideIcons.wrench),
            Padding(
              padding: const EdgeInsets.all(FxSpacing.s3),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: <Widget>[
                  Text(service.name, style: t.titleSmall, maxLines: 2, overflow: TextOverflow.ellipsis),
                  const SizedBox(height: FxSpacing.s1),
                  FxRating(rating: service.rating, count: service.ratingCount, size: 12),
                  const SizedBox(height: FxSpacing.s2),
                  Row(
                    children: <Widget>[
                      Text(formatMoney(service.price), style: t.labelLarge?.copyWith(color: c.text)),
                      const SizedBox(width: FxSpacing.s2),
                      Text(formatDuration(service.durationMinutes), style: t.bodySmall?.copyWith(color: c.textMuted)),
                    ],
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
