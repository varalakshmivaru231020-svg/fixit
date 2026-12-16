import '../models/models.dart';
import '../network/api_client.dart';

class ShopRepository {
  ShopRepository(this._api);

  final ApiClient _api;

  ProductCart _cart(dynamic d) => decodeObject(d, ProductCart.fromJson);

  /// GET /shop/categories
  Future<List<ProductCategory>> categories() =>
      _api.get<List<ProductCategory>>('/shop/categories', decode: (dynamic d) => decodeList(d, ProductCategory.fromJson));

  /// GET /shop/products
  Future<Paginated<Product>> products({ListParams params = const ListParams(), String? categoryId, bool? inStock}) =>
      _api.get<Paginated<Product>>(
        '/shop/products',
        query: <String, dynamic>{...params.toQuery(), 'categoryId': categoryId, 'inStock': inStock},
        decode: (dynamic d) => decodePaginated(d, Product.fromJson),
      );

  /// GET /shop/products/:idOrSlug
  Future<Product> product(String idOrSlug) =>
      _api.get<Product>('/shop/products/$idOrSlug', decode: (dynamic d) => decodeObject(d, Product.fromJson));

  /// GET /me/shop/cart
  Future<ProductCart> cart() => _api.get<ProductCart>('/me/shop/cart', decode: _cart);

  /// POST /me/shop/cart/items
  Future<ProductCart> addToCart(String productId, {int quantity = 1}) => _api.post<ProductCart>(
        '/me/shop/cart/items',
        body: <String, dynamic>{'productId': productId, 'quantity': quantity},
        decode: _cart,
      );

  /// PATCH /me/shop/cart/items/:productId
  Future<ProductCart> updateCart(String productId, int quantity) => _api.patch<ProductCart>(
        '/me/shop/cart/items/$productId',
        body: <String, dynamic>{'quantity': quantity},
        decode: _cart,
      );

  /// DELETE /me/shop/cart/items/:productId
  Future<ProductCart> removeFromCart(String productId) => _api.delete<ProductCart>('/me/shop/cart/items/$productId', decode: _cart);

  /// POST /me/shop/orders (idempotent)
  Future<CheckoutOrderResult> checkout({required String addressId, required PaymentMethod paymentMethod, String? couponCode}) =>
      _api.post<CheckoutOrderResult>(
        '/me/shop/orders',
        idempotent: true,
        body: compact(<String, dynamic>{'addressId': addressId, 'paymentMethod': paymentMethod.value, 'couponCode': couponCode}),
        decode: (dynamic d) => decodeObject(d, CheckoutOrderResult.fromJson),
      );

  /// GET /me/shop/orders
  Future<Paginated<Order>> orders({ListParams params = const ListParams()}) => _api.get<Paginated<Order>>(
        '/me/shop/orders',
        query: params.toQuery(),
        decode: (dynamic d) => decodePaginated(d, Order.fromJson),
      );

  /// GET /me/shop/orders/:id
  Future<Order> order(String id) => _api.get<Order>('/me/shop/orders/$id', decode: (dynamic d) => decodeObject(d, Order.fromJson));

  /// POST /me/shop/orders/:id/cancel
  Future<Order> cancelOrder(String id, String reason) => _api.post<Order>(
        '/me/shop/orders/$id/cancel',
        body: <String, dynamic>{'reason': reason},
        decode: (dynamic d) => decodeObject(d, Order.fromJson),
      );
}
