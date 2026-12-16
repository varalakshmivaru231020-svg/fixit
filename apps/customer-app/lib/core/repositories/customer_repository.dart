import '../models/models.dart';
import '../network/api_client.dart';

class CustomerRepository {
  CustomerRepository(this._api);

  final ApiClient _api;

  /// GET /me
  Future<Customer> profile() => _api.get<Customer>('/me', decode: (dynamic d) => decodeObject(d, Customer.fromJson));

  /// PATCH /me
  Future<Customer> updateProfile({String? name, String? email}) => _api.patch<Customer>(
        '/me',
        body: compact(<String, dynamic>{'name': name, 'email': email}),
        decode: (dynamic d) => decodeObject(d, Customer.fromJson),
      );

  /// POST /me/deletion-request
  Future<void> requestDeletion(String reason) =>
      _api.post<void>('/me/deletion-request', body: <String, dynamic>{'reason': reason}, decode: decodeVoid);

  /// GET /me/addresses
  Future<List<Address>> addresses() =>
      _api.get<List<Address>>('/me/addresses', decode: (dynamic d) => decodeList(d, Address.fromJson));

  /// POST /me/addresses
  Future<Address> createAddress(Address draft) => _api.post<Address>(
        '/me/addresses',
        body: draft.toCreateJson(),
        decode: (dynamic d) => decodeObject(d, Address.fromJson),
      );

  /// PATCH /me/addresses/:id
  Future<Address> updateAddress(String id, Json patch) => _api.patch<Address>(
        '/me/addresses/$id',
        body: compact(patch),
        decode: (dynamic d) => decodeObject(d, Address.fromJson),
      );

  /// DELETE /me/addresses/:id
  Future<void> deleteAddress(String id) => _api.delete<void>('/me/addresses/$id', decode: decodeVoid);

  /// GET /me/notifications
  Future<Paginated<AppNotification>> notifications({ListParams params = const ListParams()}) =>
      _api.get<Paginated<AppNotification>>(
        '/me/notifications',
        query: params.toQuery(),
        decode: (dynamic d) => decodePaginated(d, AppNotification.fromJson),
      );

  /// POST /me/notifications/read — omit ids to mark all read.
  Future<void> markNotificationsRead([List<String>? ids]) => _api.post<void>(
        '/me/notifications/read',
        body: <String, dynamic>{'ids': ids},
        decode: decodeVoid,
      );

  /// GET /me/coupons
  Future<List<Coupon>> coupons() => _api.get<List<Coupon>>('/me/coupons', decode: (dynamic d) => decodeList(d, Coupon.fromJson));

  /// GET /me/transactions
  Future<Paginated<Transaction>> transactions({ListParams params = const ListParams()}) =>
      _api.get<Paginated<Transaction>>(
        '/me/transactions',
        query: params.toQuery(),
        decode: (dynamic d) => decodePaginated(d, Transaction.fromJson),
      );

  /// GET /me/support/tickets
  Future<List<SupportTicket>> tickets() =>
      _api.get<List<SupportTicket>>('/me/support/tickets', decode: (dynamic d) => decodeList(d, SupportTicket.fromJson));

  /// POST /me/support/tickets
  Future<SupportTicket> createTicket({required String subject, required String message, String? bookingId, String? orderId}) =>
      _api.post<SupportTicket>(
        '/me/support/tickets',
        body: compact(<String, dynamic>{'subject': subject, 'message': message, 'bookingId': bookingId, 'orderId': orderId}),
        decode: (dynamic d) => decodeObject(d, SupportTicket.fromJson),
      );

  /// POST /me/support/tickets/:id/messages
  Future<SupportTicket> replyTicket(String id, String message) => _api.post<SupportTicket>(
        '/me/support/tickets/$id/messages',
        body: <String, dynamic>{'message': message},
        decode: (dynamic d) => decodeObject(d, SupportTicket.fromJson),
      );
}
