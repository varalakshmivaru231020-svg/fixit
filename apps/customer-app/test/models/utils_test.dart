import 'package:fixit_customer/core/utils/format.dart';
import 'package:fixit_customer/core/utils/validators.dart';
import 'package:fixit_customer/features/account/screens/coupons_screen.dart';
import 'package:fixit_customer/features/notifications/screens/notifications_screen.dart';
import 'package:fixit_customer/core/models/models.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  group('formatMoney', () {
    test('formats paise with Indian grouping', () {
      expect(formatMoney(49900), '\u20B9499');
      expect(formatMoney(12345678), '\u20B91,23,456.78');
      expect(formatMoney(100000000), '\u20B910,00,000');
      expect(formatMoney(0), '\u20B90');
      expect(formatMoney(-2550), '-\u20B925.50');
      expect(formatMoney(49900, showPaise: true), '\u20B9499.00');
    });
  });

  test('formatDuration and pluralize', () {
    expect(formatDuration(45), '45 min');
    expect(formatDuration(60), '1 hr');
    expect(formatDuration(95), '1 hr 35 min');
    expect(pluralize(1, 'item'), '1 item');
    expect(pluralize(3, 'item'), '3 items');
  });

  group('Validators', () {
    test('phone', () {
      expect(Validators.phone('9876543210'), isNull);
      expect(Validators.phone('1234567890'), isNotNull);
      expect(Validators.phone('98765'), isNotNull);
      expect(Validators.phone(''), isNotNull);
    });
    test('email is optional by default', () {
      expect(Validators.email(''), isNull);
      expect(Validators.email('a@b.co'), isNull);
      expect(Validators.email('not-an-email'), isNotNull);
      expect(Validators.email('', optional: false), isNotNull);
    });
    test('pincode and otp', () {
      expect(Validators.pincode('560038'), isNull);
      expect(Validators.pincode('5600'), isNotNull);
      expect(Validators.otp('123456'), isNull);
      expect(Validators.otp('12a456'), isNotNull);
    });
  });

  test('couponHeadline shows percent or rupee value', () {
    expect(couponHeadline(Coupon.fromJson(<String, dynamic>{'code': 'A', 'type': 'PERCENT', 'value': 20})), '20% off');
    expect(couponHeadline(Coupon.fromJson(<String, dynamic>{'code': 'B', 'type': 'FLAT', 'value': 10000})), '\u20B9100 off');
  });

  group('notificationRoute', () {
    test('maps known server links to app routes', () {
      expect(notificationRoute('/bookings/b1'), '/bookings/b1');
      expect(notificationRoute('/account/bookings/b1'), '/bookings/b1');
      expect(notificationRoute('/shop/orders/o1'), '/shop/orders/o1');
      expect(notificationRoute('/services'), '/services');
      expect(notificationRoute('/account/support/t1'), '/account/support/t1');
    });
    test('ignores external and unknown links', () {
      expect(notificationRoute(null), isNull);
      expect(notificationRoute('https://example.com/x'), isNull);
      expect(notificationRoute('/jobs/j1'), isNull);
    });
  });
}
