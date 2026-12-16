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

/// Sets the cart quantity for a product with a per-product busy flag and error toast.
/// Returns true when the server accepted the change.
Future<bool> setShopQuantity(BuildContext context, WidgetRef ref, String productId, int quantity) async {
  final Set<String> busy = ref.read(shopCartBusyProvider);
  if (busy.contains(productId)) return false;
  ref.read(shopCartBusyProvider.notifier).state = <String>{...busy, productId};
  try {
    final ShopCartController cart = ref.read(shopCartProvider.notifier);
    final int current = ref.read(shopCartProvider).valueOrNull?.quantityOf(productId) ?? 0;
    if (current == 0 && quantity > 0) {
      await cart.add(productId, quantity: quantity);
    } else {
      await cart.setQuantity(productId, quantity);
    }
    return true;
  } catch (e) {
    if (context.mounted) FxToast.error(context, e);
    return false;
  } finally {
    ref.read(shopCartBusyProvider.notifier).state = <String>{...ref.read(shopCartBusyProvider)}..remove(productId);
  }
}

/// App bar cart icon with the item-count badge.
class ShopCartButton extends ConsumerWidget {
  const ShopCartButton({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final int count = ref.watch(shopCartProvider).valueOrNull?.itemCount ?? 0;
    return FxIconButton(
      icon: LucideIcons.shoppingCart,
      label: count == 0 ? 'Shop cart' : 'Shop cart, ${pluralize(count, 'item')}',
      badgeCount: count == 0 ? null : count,
      onPressed: () => context.push(AppRoutes.shopCart),
    );
  }
}

/// Price with struck-through MRP and discount percent.
class ProductPrice extends StatelessWidget {
  const ProductPrice({super.key, required this.product, this.large = false});

  final Product product;
  final bool large;

  @override
  Widget build(BuildContext context) {
    final FxSemanticColors c = context.fx;
    final TextTheme t = Theme.of(context).textTheme;
    final int? off = product.discountPercent;
    return Wrap(
      crossAxisAlignment: WrapCrossAlignment.center,
      spacing: FxSpacing.s2,
      children: <Widget>[
        Text(formatMoney(product.price), style: large ? t.headlineSmall : t.titleSmall),
        if (off != null) ...<Widget>[
          Text(
            formatMoney(product.mrp!),
            style: (large ? t.bodyLarge : t.bodySmall)?.copyWith(color: c.textSubtle, decoration: TextDecoration.lineThrough),
            semanticsLabel: 'M R P ${formatMoney(product.mrp!)}',
          ),
          Text('$off% off', style: (large ? t.bodyLarge : t.bodySmall)?.copyWith(color: c.successText, fontWeight: FxTextStyles.semibold)),
        ],
      ],
    );
  }
}

/// Add button that turns into a quantity stepper once the product is in the cart.
class ProductCartControl extends ConsumerWidget {
  const ProductCartControl({super.key, required this.product, this.compact = true});

  final Product product;
  final bool compact;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final int qty = ref.watch(shopCartProvider).valueOrNull?.quantityOf(product.id) ?? 0;
    final bool busy = ref.watch(shopCartBusyProvider).contains(product.id);

    if (!product.inStock) {
      return const FxStatusBadge(label: 'Out of stock', tone: FxTone.neutral, small: true);
    }
    if (qty == 0) {
      return FxButton(
        label: 'Add',
        icon: LucideIcons.plus,
        variant: FxButtonVariant.outline,
        size: compact ? FxButtonSize.sm : FxButtonSize.lg,
        loading: busy,
        semanticLabel: 'Add ${product.name} to cart',
        onPressed: () => setShopQuantity(context, ref, product.id, 1),
      );
    }
    return FxQuantityStepper(
      value: qty,
      max: product.stock,
      busy: busy,
      compact: compact,
      onChanged: (int q) => setShopQuantity(context, ref, product.id, q),
    );
  }
}

/// Grid tile for the shop listing.
class ProductCard extends StatelessWidget {
  const ProductCard({super.key, required this.product});

  final Product product;

  @override
  Widget build(BuildContext context) {
    final FxSemanticColors c = context.fx;
    final TextTheme t = Theme.of(context).textTheme;
    final Product p = product;

    return FxCard(
      padding: const EdgeInsets.all(FxSpacing.s3),
      onTap: () => context.push(AppRoutes.product(p.id)),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Expanded(
            child: Center(
              child: FxNetworkImage(url: p.imageUrl, aspectRatio: 1, fit: BoxFit.contain, fallbackIcon: LucideIcons.package),
            ),
          ),
          const SizedBox(height: FxSpacing.s2),
          Text(p.name, style: t.titleSmall, maxLines: 2, overflow: TextOverflow.ellipsis),
          if (p.unit != null) Text(p.unit!, style: t.bodySmall?.copyWith(color: c.textSubtle)),
          const SizedBox(height: FxSpacing.s1),
          ProductPrice(product: p),
          const SizedBox(height: FxSpacing.s2),
          Align(alignment: Alignment.centerRight, child: ProductCartControl(product: p)),
        ],
      ),
    );
  }
}

/// Server totals for a shop cart or order. Never recomputed on the client.
class ShopTotals extends StatelessWidget {
  const ShopTotals({
    super.key,
    required this.subtotal,
    required this.delivery,
    required this.discount,
    required this.total,
    this.totalLabel = 'Total',
    this.couponCode,
  });

  final int subtotal;
  final int delivery;
  final int discount;
  final int total;
  final String totalLabel;
  final String? couponCode;

  @override
  Widget build(BuildContext context) {
    final FxSemanticColors c = context.fx;
    return Column(
      children: <Widget>[
        FxKeyValue(label: 'Items', value: formatMoney(subtotal)),
        FxKeyValue(label: 'Delivery', value: delivery == 0 ? 'Free' : formatMoney(delivery), valueColor: delivery == 0 ? c.successText : null),
        if (discount > 0)
          FxKeyValue(
            label: couponCode == null ? 'Discount' : 'Discount ($couponCode)',
            value: '-${formatMoney(discount)}',
            valueColor: c.successText,
          ),
        const Divider(height: FxSpacing.s6),
        FxKeyValue(label: totalLabel, value: formatMoney(total), bold: true),
      ],
    );
  }
}
