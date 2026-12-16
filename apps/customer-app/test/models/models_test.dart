import 'package:fixit_customer/core/models/models.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  group('Booking.fromJson', () {
    final Map<String, dynamic> json = <String, dynamic>{
      'id': 'b1',
      'reference': 'FX-1001',
      'customer': <String, dynamic>{'id': 'c1', 'name': 'Asha'},
      'items': <dynamic>[
        <String, dynamic>{'serviceId': 's1', 'serviceName': 'AC Service', 'quantity': 1, 'unitPrice': 49900, 'durationMinutes': 60},
        <String, dynamic>{'serviceId': 's2', 'serviceName': 'Gas refill', 'quantity': 2, 'unitPrice': 150000, 'durationMinutes': 45},
      ],
      'address': <String, dynamic>{'id': 'a1', 'label': 'Home', 'line1': '12 MG Road', 'area': 'Indiranagar', 'city': 'Bengaluru', 'pincode': '560038'},
      'scheduledStart': '2026-12-20T04:30:00.000Z',
      'scheduledEnd': '2026-12-20T05:30:00.000Z',
      'status': 'TECHNICIAN_ASSIGNED',
      'paymentStatus': 'PAY_AFTER_SERVICE',
      'paymentMethod': 'PAY_AFTER_SERVICE',
      'breakdown': <String, dynamic>{'subtotal': 349900, 'tax': 62982, 'discount': 10000, 'total': 402882},
      'extraWork': <dynamic>[
        <String, dynamic>{'label': 'Capacitor', 'amount': 35000, 'approvedByCustomer': false},
      ],
      'timeline': <dynamic>[],
    };

    test('parses nested objects and enums', () {
      final Booking b = Booking.fromJson(json);
      expect(b.reference, 'FX-1001');
      expect(b.status, BookingStatus.technicianAssigned);
      expect(b.paymentMethod, PaymentMethod.payAfterService);
      expect(b.items, hasLength(2));
      expect(b.title, 'AC Service +1 more');
      expect(b.breakdown.total, 402882);
      expect(b.address.label, AddressLabel.home);
      expect(b.hasPendingExtraWork, isTrue);
      expect(b.technician, isNull);
    });

    test('tolerates missing optional fields and unknown statuses', () {
      final Booking b = Booking.fromJson(<String, dynamic>{'id': 'b2', 'status': 'SOMETHING_NEW'});
      expect(b.status, BookingStatus.unknown);
      expect(b.items, isEmpty);
      expect(b.title, 'Service');
      expect(b.status.canCancel, isFalse);
    });

    test('cancel and reschedule windows respect the server cut-off', () {
      final Booking open = Booking.fromJson(<String, dynamic>{...json, 'canCancelUntil': '2999-01-01T00:00:00.000Z'});
      final Booking closed = Booking.fromJson(<String, dynamic>{...json, 'canCancelUntil': '2000-01-01T00:00:00.000Z'});
      expect(open.cancelAllowed, isTrue);
      expect(closed.cancelAllowed, isFalse);
    });
  });

  test('BookingStatus step index and rules', () {
    expect(BookingStatus.pending.stepIndex, 0);
    expect(BookingStatus.completed.stepIndex, 5);
    expect(BookingStatus.cancelled.stepIndex, -1);
    expect(BookingStatus.onTheWay.isLive, isTrue);
    expect(BookingStatus.onTheWay.canCancel, isFalse);
    expect(BookingStatus.completed.canRate, isTrue);
  });

  test('Paginated tracks hasMore and appends pages', () {
    const Paginated<int> first = Paginated<int>(items: <int>[1, 2], page: 1, pageSize: 2, total: 3);
    expect(first.hasMore, isTrue);
    final Paginated<int> all = first.append(const Paginated<int>(items: <int>[3], page: 2, pageSize: 2, total: 3));
    expect(all.items, <int>[1, 2, 3]);
    expect(all.hasMore, isFalse);
  });

  test('Product discount and stock helpers', () {
    final Product p = Product.fromJson(<String, dynamic>{'id': 'p1', 'name': 'Filter', 'price': 80000, 'mrp': 100000, 'stock': 3, 'lowStockThreshold': 5});
    expect(p.discountPercent, 20);
    expect(p.inStock, isTrue);
    expect(p.lowStock, isTrue);
    expect(Product.fromJson(<String, dynamic>{'id': 'p2', 'price': 100, 'mrp': 100, 'stock': 0}).discountPercent, isNull);
  });

  test('ProductCart quantity lookup', () {
    final ProductCart cart = ProductCart.fromJson(<String, dynamic>{
      'items': <dynamic>[
        <String, dynamic>{'productId': 'p1', 'name': 'Filter', 'unitPrice': 80000, 'quantity': 2, 'stock': 5},
      ],
      'subtotal': 160000,
      'delivery': 0,
      'discount': 0,
      'total': 160000,
    });
    expect(cart.itemCount, 2);
    expect(cart.quantityOf('p1'), 2);
    expect(cart.quantityOf('missing'), 0);
    expect(cart.items.first.lineTotal, 160000);
  });

  test('Address create body omits the id', () {
    final Address a = Address.fromJson(<String, dynamic>{'id': 'a1', 'label': 'Work', 'line1': '1 Main St', 'area': 'HSR', 'city': 'Bengaluru', 'pincode': '560102', 'isDefault': true});
    expect(a.toCreateJson().containsKey('id'), isFalse);
    expect(a.toCreateJson()['label'], 'Work');
    expect(a.oneLine, '1 Main St, HSR, Bengaluru 560102');
  });
}
