import '../models/models.dart';
import '../network/api_client.dart';

class BookingRepository {
  BookingRepository(this._api);

  final ApiClient _api;

  Booking _decode(dynamic d) => decodeObject(d, Booking.fromJson);

  /// POST /me/bookings (idempotent)
  Future<CreateBookingResult> create({
    required String addressId,
    required String slotId,
    String? couponCode,
    required PaymentMethod paymentMethod,
    String? instructions,
  }) =>
      _api.post<CreateBookingResult>(
        '/me/bookings',
        idempotent: true,
        body: compact(<String, dynamic>{
          'addressId': addressId,
          'slotId': slotId,
          'couponCode': couponCode,
          'paymentMethod': paymentMethod.value,
          'instructions': instructions,
        }),
        decode: (dynamic d) => decodeObject(d, CreateBookingResult.fromJson),
      );

  /// GET /me/bookings?status=upcoming|past|<BookingStatus>
  Future<Paginated<Booking>> list({ListParams params = const ListParams(), String? status}) => _api.get<Paginated<Booking>>(
        '/me/bookings',
        query: <String, dynamic>{...params.toQuery(), 'status': status},
        decode: (dynamic d) => decodePaginated(d, Booking.fromJson),
      );

  /// GET /me/bookings/:id
  Future<Booking> get(String id) => _api.get<Booking>('/me/bookings/$id', decode: _decode);

  /// POST /me/bookings/:id/cancel
  Future<Booking> cancel(String id, String reason) =>
      _api.post<Booking>('/me/bookings/$id/cancel', body: <String, dynamic>{'reason': reason}, decode: _decode);

  /// POST /me/bookings/:id/reschedule
  Future<Booking> reschedule(String id, String slotId) =>
      _api.post<Booking>('/me/bookings/$id/reschedule', body: <String, dynamic>{'slotId': slotId}, decode: _decode);

  /// POST /me/bookings/:id/review
  Future<Review> review(String id, {required int rating, String? comment}) => _api.post<Review>(
        '/me/bookings/$id/review',
        body: compact(<String, dynamic>{'rating': rating, 'comment': comment}),
        decode: (dynamic d) => decodeObject(d, Review.fromJson),
      );

  /// POST /me/bookings/:id/extra-work
  Future<Booking> approveExtraWork(String id, {required bool approve}) =>
      _api.post<Booking>('/me/bookings/$id/extra-work', body: <String, dynamic>{'approve': approve}, decode: _decode);

  /// GET /me/bookings/:id/invoice
  Future<String> invoiceUrl(String id) =>
      _api.get<String>('/me/bookings/$id/invoice', decode: (dynamic d) => asString(asJson(d)['url']));

  /// GET /me/bookings/:id/technician-location
  Future<TechnicianLocation> technicianLocation(String id) => _api.get<TechnicianLocation>(
        '/me/bookings/$id/technician-location',
        decode: (dynamic d) => decodeObject(d, TechnicianLocation.fromJson),
      );
}
