import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../app/routes.dart';
import '../../../core/models/models.dart';
import '../../../core/theme/tokens.dart';
import '../../../core/utils/format.dart';
import '../../../core/widgets/widgets.dart';
import '../providers/cart_controller.dart';
import '../widgets/coupon_field.dart';

class CartScreen extends ConsumerWidget {
  const CartScreen({super.key});

  Future<void> _setQty(BuildContext context, WidgetRef ref, CartItem item, int qty) async {
    final Set<String> busy = ref.read(cartBusyProvider);
    if (busy.contains(item.serviceId)) return;
    if (qty == 0) {
      final bool ok = await FxConfirmDialog.show(
        context,
        title: 'Remove service?',
        message: '${item.serviceName} will be removed from your cart.',
        confirmLabel: 'Remove',
        destructive: true,
      );
      if (!ok) return;
    }
    ref.read(cartBusyProvider.notifier).state = <String>{...busy, item.serviceId};
    try {
      await ref.read(cartProvider.notifier).setQuantity(item.serviceId, qty, optionIds: item.optionIds);
    } catch (e) {
      if (context.mounted) FxToast.error(context, e);
    } finally {
      ref.read(cartBusyProvider.notifier).state = <String>{...ref.read(cartBusyProvider)}..remove(item.serviceId);
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final AsyncValue<Cart> cart = ref.watch(cartProvider);
    final Set<String> busy = ref.watch(cartBusyProvider);
    final FxSemanticColors c = context.fx;
    final TextTheme t = Theme.of(context).textTheme;

    return Scaffold(
      appBar: AppBar(title: const Text('Your cart')),
      body: FxAsyncView<Cart>(
        value: cart,
        loading: () => const FxSkeletonList(count: 3),
        onRetry: () => ref.read(cartProvider.notifier).reload(),
        isEmpty: (Cart c) => c.isEmpty,
        empty: () => FxEmptyState(
          icon: LucideIcons.shoppingCart,
          title: 'Your cart is empty',
          message: 'Add a service to get started. Most bookings take under a minute.',
          actionLabel: 'Browse services',
          onAction: () => context.go(AppRoutes.home),
        ),
        data: (Cart data) => Column(
          children: <Widget>[
            Expanded(
              child: FxRefresh(
                onRefresh: () => ref.read(cartProvider.notifier).reload(),
                child: ListView(
                  padding: const EdgeInsets.all(FxSpacing.s4),
                  children: <Widget>[
                    for (final CartItem item in data.items)
                      Padding(
                        padding: const EdgeInsets.only(bottom: FxSpacing.s3),
                        child: FxCard(
                          padding: const EdgeInsets.all(FxSpacing.s3),
                          child: Row(
                            children: <Widget>[
                              FxNetworkImage(url: item.imageUrl, width: 56, height: 56, fallbackIcon: LucideIcons.wrench),
                              const SizedBox(width: FxSpacing.s3),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: <Widget>[
                                    Text(item.serviceName, style: t.titleSmall, maxLines: 2, overflow: TextOverflow.ellipsis),
                                    const SizedBox(height: 2),
                                    Text(
                                      '${formatMoney(item.unitPrice)} · ${formatDuration(item.durationMinutes)}'
                                      '${item.optionIds.isEmpty ? '' : ' · ${pluralize(item.optionIds.length, 'add-on')}'}',
                                      style: t.bodySmall?.copyWith(color: c.textMuted),
                                    ),
                                  ],
                                ),
                              ),
                              const SizedBox(width: FxSpacing.s2),
                              FxQuantityStepper(
                                value: item.quantity,
                                busy: busy.contains(item.serviceId),
                                compact: true,
                                onChanged: (int q) => _setQty(context, ref, item, q),
                              ),
                            ],
                          ),
                        ),
                      ),
                    const SizedBox(height: FxSpacing.s2),
                    CouponField(couponCode: data.couponCode, message: data.breakdown.couponMessage),
                    const SizedBox(height: FxSpacing.s4),
                    FxCard(child: FxPriceBreakdown(breakdown: data.breakdown, totalLabel: 'Estimated total')),
                    const SizedBox(height: FxSpacing.s2),
                    Text(
                      'Final amount is confirmed at checkout after you choose a slot and address.',
                      style: t.bodySmall?.copyWith(color: c.textMuted),
                    ),
                  ],
                ),
              ),
            ),
            FxBottomBar(
              child: Row(
                children: <Widget>[
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      mainAxisSize: MainAxisSize.min,
                      children: <Widget>[
                        Text(pluralize(data.itemCount, 'service'), style: t.bodySmall?.copyWith(color: c.textMuted)),
                        Text(formatMoney(data.breakdown.total), style: t.headlineSmall),
                      ],
                    ),
                  ),
                  FxButton(
                    label: 'Choose slot',
                    trailingIcon: LucideIcons.arrowRight,
                    size: FxButtonSize.lg,
                    onPressed: () => context.push(AppRoutes.checkout),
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
