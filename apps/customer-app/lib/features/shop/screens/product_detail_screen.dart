import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../app/routes.dart';
import '../../../core/models/models.dart';
import '../../../core/theme/tokens.dart';
import '../../../core/widgets/widgets.dart';
import '../providers/shop_providers.dart';
import '../widgets/product_widgets.dart';

/// Product gallery, price, stock and add-to-cart.
class ProductDetailScreen extends ConsumerStatefulWidget {
  const ProductDetailScreen({super.key, required this.idOrSlug});

  final String idOrSlug;

  @override
  ConsumerState<ProductDetailScreen> createState() => _ProductDetailScreenState();
}

class _ProductDetailScreenState extends ConsumerState<ProductDetailScreen> {
  int _image = 0;

  @override
  Widget build(BuildContext context) {
    final FxSemanticColors c = context.fx;
    final TextTheme t = Theme.of(context).textTheme;
    final AsyncValue<Product> product = ref.watch(productProvider(widget.idOrSlug));

    return Scaffold(
      appBar: AppBar(
        title: Text(product.valueOrNull?.categoryName ?? 'Product'),
        actions: const <Widget>[ShopCartButton(), SizedBox(width: FxSpacing.s2)],
      ),
      body: FxAsyncView<Product>(
        value: product,
        loading: () => const FxSkeletonList(count: 4),
        onRetry: () => ref.invalidate(productProvider(widget.idOrSlug)),
        errorTitle: 'Could not load this product',
        data: (Product p) {
          final int inCart = ref.watch(shopCartProvider).valueOrNull?.quantityOf(p.id) ?? 0;
          return Column(
            children: <Widget>[
              Expanded(
                child: FxRefresh(
                  onRefresh: () => ref.refresh(productProvider(widget.idOrSlug).future),
                  child: ListView(
                    physics: const AlwaysScrollableScrollPhysics(),
                    children: <Widget>[
                      AspectRatio(
                        aspectRatio: 4 / 3,
                        child: ColoredBox(
                          color: c.surfaceSunken,
                          child: p.images.isEmpty
                              ? Center(child: Icon(LucideIcons.package, size: 64, color: c.textSubtle))
                              : PageView.builder(
                                  itemCount: p.images.length,
                                  onPageChanged: (int i) => setState(() => _image = i),
                                  itemBuilder: (_, int i) => Semantics(
                                    image: true,
                                    label: '${p.name}, photo ${i + 1} of ${p.images.length}',
                                    child: FxNetworkImage(
                                      url: p.images[i],
                                      radius: 0,
                                      fit: BoxFit.contain,
                                      fallbackIcon: LucideIcons.package,
                                    ),
                                  ),
                                ),
                        ),
                      ),
                      if (p.images.length > 1)
                        Padding(
                          padding: const EdgeInsets.only(top: FxSpacing.s2),
                          child: Row(
                            mainAxisAlignment: MainAxisAlignment.center,
                            children: <Widget>[
                              for (int i = 0; i < p.images.length; i++)
                                Container(
                                  width: i == _image ? 16 : 6,
                                  height: 6,
                                  margin: const EdgeInsets.symmetric(horizontal: 2),
                                  decoration: BoxDecoration(
                                    color: i == _image ? c.primary : c.borderStrong,
                                    borderRadius: FxRadius.pill,
                                  ),
                                ),
                            ],
                          ),
                        ),
                      Padding(
                        padding: const EdgeInsets.all(FxSpacing.s4),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: <Widget>[
                            Text(p.name, style: t.headlineSmall),
                            if (p.unit != null) ...<Widget>[
                              const SizedBox(height: 2),
                              Text(p.unit!, style: t.bodyMedium?.copyWith(color: c.textMuted)),
                            ],
                            if (p.ratingCount > 0) ...<Widget>[
                              const SizedBox(height: FxSpacing.s2),
                              FxRating(rating: p.rating, count: p.ratingCount, compact: false),
                            ],
                            const SizedBox(height: FxSpacing.s3),
                            ProductPrice(product: p, large: true),
                            const SizedBox(height: 2),
                            Text('Inclusive of all taxes', style: t.bodySmall?.copyWith(color: c.textSubtle)),
                            const SizedBox(height: FxSpacing.s3),
                            if (!p.inStock)
                              const FxInlineAlert(
                                tone: FxAlertTone.warning,
                                message: 'This product is out of stock right now.',
                              )
                            else if (p.lowStock)
                              FxInlineAlert(tone: FxAlertTone.warning, message: 'Only ${p.stock} left in stock.')
                            else
                              Row(
                                children: <Widget>[
                                  Icon(LucideIcons.checkCircle2, size: 16, color: c.success),
                                  const SizedBox(width: FxSpacing.s2),
                                  Text('In stock', style: t.bodyMedium?.copyWith(color: c.successText)),
                                ],
                              ),
                            if (p.description.isNotEmpty) ...<Widget>[
                              const SizedBox(height: FxSpacing.s6),
                              Text('About this product', style: t.titleMedium),
                              const SizedBox(height: FxSpacing.s2),
                              Text(p.description, style: t.bodyLarge?.copyWith(color: c.textMuted)),
                            ],
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
              ),
              FxBottomBar(
                child: Row(
                  children: <Widget>[
                    if (inCart > 0) ...<Widget>[
                      ProductCartControl(product: p, compact: false),
                      const SizedBox(width: FxSpacing.s3),
                      Expanded(
                        child: FxButton(
                          label: 'Go to cart',
                          size: FxButtonSize.lg,
                          expand: true,
                          trailingIcon: LucideIcons.arrowRight,
                          onPressed: () => context.push(AppRoutes.shopCart),
                        ),
                      ),
                    ] else
                      Expanded(
                        child: FxButton(
                          label: p.inStock ? 'Add to cart' : 'Out of stock',
                          icon: p.inStock ? LucideIcons.shoppingCart : null,
                          size: FxButtonSize.lg,
                          expand: true,
                          loading: ref.watch(shopCartBusyProvider).contains(p.id),
                          onPressed: p.inStock
                              ? () async {
                                  final bool ok = await setShopQuantity(context, ref, p.id, 1);
                                  if (ok && context.mounted) FxToast.success(context, 'Added to cart');
                                }
                              : null,
                        ),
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
