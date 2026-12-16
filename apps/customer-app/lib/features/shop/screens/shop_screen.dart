import 'dart:async';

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

/// Shop tab: search, category chips and a paged product grid.
class ShopScreen extends ConsumerStatefulWidget {
  const ShopScreen({super.key});

  @override
  ConsumerState<ShopScreen> createState() => _ShopScreenState();
}

class _ShopScreenState extends ConsumerState<ShopScreen> {
  final TextEditingController _search = TextEditingController();
  final ScrollController _scroll = ScrollController();
  Timer? _debounce;
  String? _categoryId;
  String _q = '';

  ProductQuery get _key => (categoryId: _categoryId, q: _q.isEmpty ? null : _q);

  @override
  void initState() {
    super.initState();
    _scroll.addListener(() {
      if (_scroll.position.pixels > _scroll.position.maxScrollExtent - 400) {
        ref.read(productsProvider(_key).notifier).loadMore();
      }
    });
  }

  @override
  void dispose() {
    _debounce?.cancel();
    _search.dispose();
    _scroll.dispose();
    super.dispose();
  }

  void _onSearch(String value) {
    _debounce?.cancel();
    _debounce = Timer(const Duration(milliseconds: 350), () {
      if (mounted) setState(() => _q = value.trim());
    });
  }

  void _clearFilters() {
    _debounce?.cancel();
    _search.clear();
    setState(() {
      _q = '';
      _categoryId = null;
    });
  }

  @override
  Widget build(BuildContext context) {
    final FxSemanticColors c = context.fx;
    final AsyncValue<List<ProductCategory>> categories = ref.watch(productCategoriesProvider);
    final AsyncValue<Paginated<Product>> products = ref.watch(productsProvider(_key));
    final ProductCart? cart = ref.watch(shopCartProvider).valueOrNull;
    final bool filtered = _q.isNotEmpty || _categoryId != null;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Shop'),
        actions: <Widget>[
          FxIconButton(icon: LucideIcons.package, label: 'My orders', onPressed: () => context.push(AppRoutes.orders)),
          const ShopCartButton(),
          const SizedBox(width: FxSpacing.s2),
        ],
      ),
      body: Column(
        children: <Widget>[
          Padding(
            padding: const EdgeInsets.fromLTRB(FxSpacing.s4, FxSpacing.s2, FxSpacing.s4, FxSpacing.s2),
            child: FxTextField(
              controller: _search,
              hint: 'Search filters, cleaners, spares...',
              prefix: Icon(LucideIcons.search, size: 20, color: c.textSubtle),
              suffix: _search.text.isEmpty
                  ? null
                  : FxIconButton(
                      icon: LucideIcons.x,
                      label: 'Clear search',
                      onPressed: () {
                        _search.clear();
                        _debounce?.cancel();
                        setState(() => _q = '');
                      },
                    ),
              textInputAction: TextInputAction.search,
              onChanged: (String v) {
                setState(() {});
                _onSearch(v);
              },
            ),
          ),
          if (categories.valueOrNull?.isNotEmpty ?? false)
            SizedBox(
              height: 48,
              child: ListView(
                scrollDirection: Axis.horizontal,
                padding: const EdgeInsets.symmetric(horizontal: FxSpacing.s4),
                children: <Widget>[
                  Padding(
                    padding: const EdgeInsets.only(right: FxSpacing.s2),
                    child: FxChoiceChip(label: 'All', selected: _categoryId == null, onSelected: () => setState(() => _categoryId = null)),
                  ),
                  for (final ProductCategory cat in categories.value!)
                    Padding(
                      padding: const EdgeInsets.only(right: FxSpacing.s2),
                      child: FxChoiceChip(
                        label: cat.name,
                        selected: _categoryId == cat.id,
                        onSelected: () => setState(() => _categoryId = cat.id),
                      ),
                    ),
                ],
              ),
            ),
          Expanded(
            child: FxRefresh(
              onRefresh: () async {
                ref.invalidate(productCategoriesProvider);
                await ref.read(productsProvider(_key).notifier).refresh();
              },
              child: FxAsyncView<Paginated<Product>>(
                value: products,
                loading: () => const FxSkeletonList(count: 4),
                onRetry: () => ref.invalidate(productsProvider(_key)),
                isEmpty: (Paginated<Product> p) => p.items.isEmpty,
                empty: () => FxEmptyState(
                  icon: filtered ? LucideIcons.searchX : LucideIcons.shoppingBag,
                  title: filtered ? 'No products match' : 'The shop is being stocked',
                  message: filtered ? 'Try a different search or category.' : 'Products will appear here soon.',
                  actionLabel: filtered ? 'Clear filters' : null,
                  onAction: filtered ? _clearFilters : null,
                ),
                data: (Paginated<Product> p) => CustomScrollView(
                  controller: _scroll,
                  physics: const AlwaysScrollableScrollPhysics(),
                  slivers: <Widget>[
                    SliverPadding(
                      padding: const EdgeInsets.all(FxSpacing.s4),
                      sliver: SliverGrid.builder(
                        gridDelegate: const SliverGridDelegateWithMaxCrossAxisExtent(
                          maxCrossAxisExtent: 220,
                          mainAxisSpacing: FxSpacing.s3,
                          crossAxisSpacing: FxSpacing.s3,
                          mainAxisExtent: 296,
                        ),
                        itemCount: p.items.length,
                        itemBuilder: (BuildContext context, int i) => ProductCard(product: p.items[i]),
                      ),
                    ),
                    SliverToBoxAdapter(
                      child: p.hasMore
                          ? const Padding(
                              padding: EdgeInsets.only(bottom: FxSpacing.s6),
                              child: Center(
                                child: SizedBox(width: 24, height: 24, child: CircularProgressIndicator(strokeWidth: 2)),
                              ),
                            )
                          : const SizedBox(height: FxSpacing.s4),
                    ),
                  ],
                ),
              ),
            ),
          ),
          if (cart != null && !cart.isEmpty)
            FxBottomBar(
              dark: true,
              child: Row(
                children: <Widget>[
                  Expanded(
                    child: Text(
                      '${pluralize(cart.itemCount, 'item')} · ${formatMoney(cart.total)}',
                      style: Theme.of(context).textTheme.titleMedium?.copyWith(color: c.onInverse),
                    ),
                  ),
                  FxButton(
                    label: 'View cart',
                    variant: FxButtonVariant.accent,
                    trailingIcon: LucideIcons.arrowRight,
                    onPressed: () => context.push(AppRoutes.shopCart),
                  ),
                ],
              ),
            ),
        ],
      ),
    );
  }
}
