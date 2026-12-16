import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../app/routes.dart';
import '../../../core/models/models.dart';
import '../../../core/theme/tokens.dart';
import '../../../core/utils/format.dart';
import '../../../core/widgets/widgets.dart';
import '../providers/shop_providers.dart';
import '../widgets/product_widgets.dart';

/// Shop cart with quantity steppers and server totals.
class ShopCartScreen extends ConsumerWidget {
  const ShopCartScreen({super.key});

  Future<void> _setQty(BuildContext context, WidgetRef ref, ProductCartItem item, int qty) async {
    if (qty == 0) {
      final bool ok = await FxConfirmDialog.show(
        context,
        title: 'Remove item?',
        message: '${item.name} will be removed from your cart.',
        confirmLabel: 'Remove',
        destructive: true,
      );
      if (!ok || !context.mounted) return;
    }
    await setShopQuantity(context, ref, item.productId, qty);
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final FxSemanticColors c = context.fx;
    final TextTheme t = Theme.of(context).textTheme;
    final AsyncValue<ProductCart> cart = ref.watch(shopCartProvider);
    final Set<String> busy = ref.watch(shopCartBusyProvider);

    return Scaffold(
      appBar: AppBar(title: const Text('Shop cart')),
      body: FxAsyncView<ProductCart>(
        value: cart,
        loading: () => const FxSkeletonList(count: 3),
        onRetry: () => ref.read(shopCartProvider.notifier).reload(),
        isEmpty: (ProductCart p) => p.isEmpty,
        empty: () => FxEmptyState(
          icon: LucideIcons.shoppingCart,
          title: 'Your shop cart is empty',
          message: 'Add filters, cleaners and spares for your home.',
          actionLabel: 'Browse products',
          onAction: () => context.go(AppRoutes.shop),
        ),
        data: (ProductCart data) {
          final bool overStock = data.items.any((ProductCartItem i) => i.quantity > i.stock);
          return Column(
            children: <Widget>[
              Expanded(
                child: FxRefresh(
                  onRefresh: () => ref.read(shopCartProvider.notifier).reload(),
                  child: ListView(
                    physics: const AlwaysScrollableScrollPhysics(),
                    padding: const EdgeInsets.all(FxSpacing.s4),
                    children: <Widget>[
                      for (final ProductCartItem item in data.items)
                        Padding(
                          padding: const EdgeInsets.only(bottom: FxSpacing.s3),
                          child: FxCard(
                            padding: const EdgeInsets.all(FxSpacing.s3),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: <Widget>[
                                Row(
                                  children: <Widget>[
                                    FxNetworkImage(url: item.imageUrl, width: 56, height: 56, fallbackIcon: LucideIcons.package),
                                    const SizedBox(width: FxSpacing.s3),
                                    Expanded(
                                      child: Column(
                                        crossAxisAlignment: CrossAxisAlignment.start,
                                        children: <Widget>[
                                          Text(item.name, style: t.titleSmall, maxLines: 2, overflow: TextOverflow.ellipsis),
                                          const SizedBox(height: 2),
                                          Text('${formatMoney(item.unitPrice)} each', style: t.bodySmall?.copyWith(color: c.textMuted)),
                                        ],
                                      ),
                                    ),
                                    const SizedBox(width: FxSpacing.s2),
                                    FxQuantityStepper(
                                      value: item.quantity,
                                      max: item.stock < item.quantity ? item.quantity : item.stock,
                                      busy: busy.contains(item.productId),
                                      compact: true,
                                      onChanged: (int q) => _setQty(context, ref, item, q),
                                    ),
                                  ],
                                ),
                                if (item.quantity > item.stock) ...<Widget>[
                                  const SizedBox(height: FxSpacing.s2),
                                  FxInlineAlert(
                                    tone: FxAlertTone.danger,
                                    message: item.stock == 0
                                        ? 'Out of stock. Remove this item to continue.'
                                        : 'Only ${item.stock} available. Reduce the quantity to continue.',
                                  ),
                                ],
                              ],
                            ),
                          ),
                        ),
                      const SizedBox(height: FxSpacing.s2),
                      FxCard(
                        child: ShopTotals(
                          subtotal: data.subtotal,
                          delivery: data.delivery,
                          discount: data.discount,
                          total: data.total,
                          couponCode: data.couponCode,
                        ),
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
                          Text(pluralize(data.itemCount, 'item'), style: t.bodySmall?.copyWith(color: c.textMuted)),
                          Text(formatMoney(data.total), style: t.headlineSmall),
                        ],
                      ),
                    ),
                    FxButton(
                      label: 'Checkout',
                      trailingIcon: LucideIcons.arrowRight,
                      size: FxButtonSize.lg,
                      onPressed: overStock || busy.isNotEmpty ? null : () => context.push(AppRoutes.shopCheckout),
                    ),
                  ],
                ),
              ),
            ],
          );
        },
      ),
    );
  }
}
