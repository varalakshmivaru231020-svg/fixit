import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/models/models.dart';
import '../../../core/providers/app_providers.dart';
import '../../../core/repositories/cart_repository.dart';

/// Service cart. Every mutation returns the server cart; totals are never computed locally.
class CartController extends AsyncNotifier<Cart> {
  CartRepository get _repo => ref.read(cartRepositoryProvider);

  @override
  Future<Cart> build() => _repo.get();

  Future<void> _apply(Future<Cart> Function() op) async {
    final Cart? previous = state.valueOrNull;
    try {
      final Cart next = await op();
      state = AsyncData<Cart>(next);
    } catch (e, st) {
      // Keep showing the last good cart but surface the error to the caller.
      if (previous != null) {
        state = AsyncData<Cart>(previous);
      } else {
        state = AsyncError<Cart>(e, st);
      }
      rethrow;
    }
  }

  Future<void> add(String serviceId, {List<String> optionIds = const <String>[], int quantity = 1}) =>
      _apply(() => _repo.addItem(serviceId, optionIds: optionIds, quantity: quantity));

  Future<void> setQuantity(String serviceId, int quantity, {List<String>? optionIds}) {
    if (quantity <= 0) return remove(serviceId);
    return _apply(() => _repo.updateItem(serviceId, quantity: quantity, optionIds: optionIds));
  }

  Future<void> remove(String serviceId) => _apply(() => _repo.removeItem(serviceId));

  Future<void> applyCoupon(String code) => _apply(() => _repo.applyCoupon(code.trim().toUpperCase()));

  Future<void> removeCoupon() => _apply(_repo.removeCoupon);

  Future<void> reload() async {
    state = await AsyncValue.guard(_repo.get);
  }
}

final AsyncNotifierProvider<CartController, Cart> cartProvider = AsyncNotifierProvider<CartController, Cart>(CartController.new);

/// Service ids with an in-flight cart mutation (for per-row spinners).
final StateProvider<Set<String>> cartBusyProvider = StateProvider<Set<String>>((Ref ref) => <String>{});
