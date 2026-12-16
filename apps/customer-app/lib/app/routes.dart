/// Route paths. Keep deep-linkable: filters live in the query string.
class AppRoutes {
  AppRoutes._();

  static const String onboarding = '/onboarding';
  static const String authPhone = '/auth/phone';
  static const String authOtp = '/auth/otp';
  static const String authProfile = '/auth/profile';

  // Shell tabs
  static const String home = '/home';
  static const String bookings = '/bookings';
  static const String shop = '/shop';
  static const String account = '/account';

  static const String search = '/search';
  static const String categories = '/categories';
  static const String notifications = '/notifications';

  static String services({String? categoryId, String? q}) {
    final Map<String, String> params = <String, String>{
      if (categoryId != null) 'categoryId': categoryId,
      if (q != null && q.isNotEmpty) 'q': q,
    };
    return Uri(path: '/services', queryParameters: params.isEmpty ? null : params).toString();
  }

  static String service(String id) => '/services/$id';

  static const String cart = '/cart';
  static const String checkout = '/checkout';
  static const String checkoutAddress = '/checkout/address';
  static const String addressNew = '/addresses/new';
  static String addressEdit(String id) => '/addresses/$id/edit';
  static String bookingSuccess(String id) => '/checkout/success/$id';

  static String booking(String id) => '/bookings/$id';
  static String bookingReschedule(String id) => '/bookings/$id/reschedule';
  static String bookingRate(String id) => '/bookings/$id/rate';

  static String product(String id) => '/shop/products/$id';
  static const String shopCart = '/shop/cart';
  static const String shopCheckout = '/shop/checkout';
  static const String orders = '/shop/orders';
  static String order(String id) => '/shop/orders/$id';

  static const String profile = '/account/profile';
  static const String addresses = '/account/addresses';
  static const String payments = '/account/payments';
  static const String coupons = '/account/coupons';
  static const String support = '/account/support';
  static const String supportNew = '/account/support/new';
  static String ticket(String id) => '/account/support/$id';
  static const String help = '/account/help';
  static const String terms = '/account/legal/terms';
  static const String privacy = '/account/legal/privacy';
  static const String deleteAccount = '/account/delete';
}
