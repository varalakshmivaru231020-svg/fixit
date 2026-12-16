import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../app/routes.dart';
import '../../../core/models/models.dart';
import '../../../core/theme/tokens.dart';
import '../../../core/utils/format.dart';
import '../../../core/widgets/widgets.dart';
import '../../cart/providers/cart_controller.dart';

/// Service list row with image, rating, price and an Add / Added toggle.
class ServiceRow extends ConsumerWidget {
  const ServiceRow({super.key, required this.service, required this.inCart});

  final Service service;
  final bool inCart;

  Future<void> _toggle(BuildContext context, WidgetRef ref) async {
    final Set<String> busy = ref.read(cartBusyProvider);
    if (busy.contains(service.id)) return;
    if (!inCart && service.options.isNotEmpty) {
      // Options must be chosen on the detail page.
      context.push(AppRoutes.service(service.id));
      return;
    }
    ref.read(cartBusyProvider.notifier).state = <String>{...busy, service.id};
    try {
      if (inCart) {
        await ref.read(cartProvider.notifier).remove(service.id);
        if (context.mounted) FxToast.info(context, 'Removed ${service.name}');
      } else {
        await ref.read(cartProvider.notifier).add(service.id);
        if (context.mounted) FxToast.success(context, 'Added ${service.name}');
      }
    } catch (e) {
      if (context.mounted) FxToast.error(context, e);
    } finally {
      final Set<String> now = ref.read(cartBusyProvider);
      ref.read(cartBusyProvider.notifier).state = <String>{...now}..remove(service.id);
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final FxSemanticColors c = context.fx;
    final TextTheme t = Theme.of(context).textTheme;
    final bool busy = ref.watch(cartBusyProvider).contains(service.id);

    return FxCard(
      padding: const EdgeInsets.all(FxSpacing.s3),
      onTap: () => context.push(AppRoutes.service(service.id)),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: <Widget>[
                Text(service.name, style: t.titleMedium, maxLines: 2, overflow: TextOverflow.ellipsis),
                const SizedBox(height: FxSpacing.s1),
                FxRating(rating: service.rating, count: service.ratingCount, size: 12),
                const SizedBox(height: FxSpacing.s2),
                Text(
                  service.description,
                  style: t.bodySmall?.copyWith(color: c.textMuted),
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                ),
                const SizedBox(height: FxSpacing.s2),
                Row(
                  children: <Widget>[
                    Text(formatMoney(service.price), style: t.labelLarge),
                    const SizedBox(width: FxSpacing.s2),
                    Icon(LucideIcons.clock, size: 12, color: c.textMuted),
                    const SizedBox(width: 2),
                    Text(formatDuration(service.durationMinutes), style: t.bodySmall?.copyWith(color: c.textMuted)),
                  ],
                ),
              ],
            ),
          ),
          const SizedBox(width: FxSpacing.s3),
          Column(
            children: <Widget>[
              FxNetworkImage(url: service.imageUrl, width: 96, height: 80, fallbackIcon: LucideIcons.wrench),
              const SizedBox(height: FxSpacing.s2),
              SizedBox(
                width: 96,
                child: FxButton(
                  label: inCart ? 'Added' : 'Add',
                  size: FxButtonSize.sm,
                  variant: inCart ? FxButtonVariant.outline : FxButtonVariant.secondary,
                  icon: inCart ? LucideIcons.check : LucideIcons.plus,
                  loading: busy,
                  expand: true,
                  semanticLabel: inCart ? 'Remove ${service.name} from cart' : 'Add ${service.name} to cart',
                  onPressed: () => _toggle(context, ref),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}
