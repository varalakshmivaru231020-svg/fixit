import '../models/models.dart';
import '../network/api_client.dart';

class CartRepository {
  CartRepository(this._api);

  final ApiClient _api;

  Cart _decode(dynamic d) => decodeObject(d, Cart.fromJson);

  /// GET /me/cart
  Future<Cart> get() => _api.get<Cart>('/me/cart', decode: _decode);

  /// POST /me/cart/items
  Future<Cart> addItem(String serviceId, {List<String> optionIds = const <String>[], int quantity = 1}) => _api.post<Cart>(
        '/me/cart/items',
        body: <String, dynamic>{'serviceId': serviceId, 'optionIds': optionIds, 'quantity': quantity},
        decode: _decode,
      );

  /// PATCH /me/cart/items/:serviceId
  Future<Cart> updateItem(String serviceId, {required int quantity, List<String>? optionIds}) => _api.patch<Cart>(
        '/me/cart/items/$serviceId',
        body: compact(<String, dynamic>{'quantity': quantity, 'optionIds': optionIds}),
        decode: _decode,
      );

  /// DELETE /me/cart/items/:serviceId
  Future<Cart> removeItem(String serviceId) => _api.delete<Cart>('/me/cart/items/$serviceId', decode: _decode);

  /// POST /me/cart/coupon
  Future<Cart> applyCoupon(String code) =>
      _api.post<Cart>('/me/cart/coupon', body: <String, dynamic>{'code': code}, decode: _decode);

  /// DELETE /me/cart/coupon
  Future<Cart> removeCoupon() => _api.delete<Cart>('/me/cart/coupon', decode: _decode);

  /// POST /me/cart/quote — server-calculated quote for the review step.
  Future<PriceBreakdown> quote({
    required String addressId,
    required String slotId,
    String? couponCode,
    required PaymentMethod paymentMethod,
  }) =>
      _api.post<PriceBreakdown>(
        '/me/cart/quote',
        body: <String, dynamic>{
          'addressId': addressId,
          'slotId': slotId,
          'couponCode': couponCode,
          'paymentMethod': paymentMethod.value,
        },
        decode: (dynamic d) => decodeObject(d, PriceBreakdown.fromJson),
      );
}
