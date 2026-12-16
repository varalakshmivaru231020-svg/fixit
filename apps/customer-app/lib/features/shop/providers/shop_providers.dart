import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/models/models.dart';
import '../../../core/providers/app_providers.dart';
import '../../../core/providers/paged_notifier.dart';
import '../../../core/repositories/shop_repository.dart';

final FutureProvider<List<ProductCategory>> productCategoriesProvider = FutureProvider<List<ProductCategory>>((Ref ref) async {
  final List<ProductCategory> list = await ref.watch(shopRepositoryProvider).categories();
  return list.where((ProductCategory c) => c.active).toList();
});

typedef ProductQuery = ({String? categoryId, String? q});

class ProductsPaged extends PagedAsyncNotifier<Product, ProductQuery> {
  @override
  Future<Paginated<Product>> fetchPage(int page) => ref.read(shopRepositoryProvider).products(
        params: ListParams(page: page, pageSize: PagedAsyncNotifier.pageSize, q: arg.q),
        categoryId: arg.categoryId,
      );
}

final AsyncNotifierProviderFamily<ProductsPaged, Paginated<Product>, ProductQuery> productsProvider =
    AsyncNotifierProvider.family<ProductsPaged, Paginated<Product>, ProductQuery>(ProductsPaged.new);

final FutureProviderFamily<Product, String> productProvider =
    FutureProvider.family<Product, String>((Ref ref, String id) => ref.watch(shopRepositoryProvider).product(id));

class ShopCartController extends AsyncNotifier<ProductCart> {
  ShopRepository get _repo => ref.read(shopRepositoryProvider);

  @override
  Future<ProductCart> build() => _repo.cart();

  Future<void> _apply(Future<ProductCart> Function() op) async {
    final ProductCart? previous = state.valueOrNull;
    try {
      state = AsyncData<ProductCart>(await op());
    } catch (e, st) {
      if (previous != null) {
        state = AsyncData<ProductCart>(previous);
      } else {
        state = AsyncError<ProductCart>(e, st);
      }
      rethrow;
    }
  }

  Future<void> add(String productId, {int quantity = 1}) => _apply(() => _repo.addToCart(productId, quantity: quantity));

  Future<void> setQuantity(String productId, int quantity) {
    if (quantity <= 0) return remove(productId);
    return _apply(() => _repo.updateCart(productId, quantity));
  }

  Future<void> remove(String productId) => _apply(() => _repo.removeFromCart(productId));

  Future<void> reload() async {
    state = await AsyncValue.guard(_repo.cart);
  }
}

final AsyncNotifierProvider<ShopCartController, ProductCart> shopCartProvider =
    AsyncNotifierProvider<ShopCartController, ProductCart>(ShopCartController.new);

final StateProvider<Set<String>> shopCartBusyProvider = StateProvider<Set<String>>((Ref ref) => <String>{});

class OrdersPaged extends PagedAsyncNotifier<Order, int> {
  @override
  Future<Paginated<Order>> fetchPage(int page) =>
      ref.read(shopRepositoryProvider).orders(params: ListParams(page: page, pageSize: PagedAsyncNotifier.pageSize));
}

final AsyncNotifierProviderFamily<OrdersPaged, Paginated<Order>, int> ordersProvider =
    AsyncNotifierProvider.family<OrdersPaged, Paginated<Order>, int>(OrdersPaged.new);

final FutureProviderFamily<Order, String> orderProvider =
    FutureProvider.family<Order, String>((Ref ref, String id) => ref.watch(shopRepositoryProvider).order(id));
