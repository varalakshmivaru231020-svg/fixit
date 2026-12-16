import 'package:fixit_partner/core/models/models.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('LedgerEntry.fromJson parses and round-trips', () {
    final LedgerEntry e = LedgerEntry.fromJson(<String, dynamic>{
      'id': 'led_1',
      'at': '2026-11-23T10:00:00.000Z',
      'type': 'COMMISSION',
      'description': 'Commission on FX-1001',
      'amount': -7500,
      'bookingId': 'bkg_1',
      'balanceAfter': 42500,
    });
    expect(e.id, 'led_1');
    expect(e.at, DateTime.utc(2026, 11, 23, 10));
    expect(e.type, LedgerType.commission);
    expect(e.amount, -7500);
    expect(e.bookingId, 'bkg_1');
    expect(e.balanceAfter, 42500);
    expect(LedgerEntry.fromJson(e.toJson()).toJson(), e.toJson());
  });

  test('LedgerEntry.fromJson tolerates missing and unknown fields', () {
    final LedgerEntry e = LedgerEntry.fromJson(<String, dynamic>{'id': 'led_2', 'type': 'SOMETHING_NEW'});
    expect(e.type, LedgerType.unknown);
    expect(e.amount, 0);
    expect(e.bookingId, isNull);
    expect(e.description, '');
  });

  test('Payout.fromJson parses nested technician and optional fields', () {
    final Payout p = Payout.fromJson(<String, dynamic>{
      'id': 'pay_1',
      'technician': <String, dynamic>{'id': 'tech_1', 'name': 'Ravi Kumar', 'rating': 4.7},
      'amount': 250000,
      'status': 'PAID',
      'requestedAt': '2026-11-20T08:00:00.000Z',
      'processedAt': '2026-11-21T08:00:00.000Z',
      'reference': 'UTR123',
      'bankMasked': 'XXXX1234',
    });
    expect(p.status, PayoutStatus.paid);
    expect(p.technician.name, 'Ravi Kumar');
    expect(p.technician.rating, 4.7);
    expect(p.processedAt, DateTime.utc(2026, 11, 21, 8));
    expect(p.reason, isNull);
    expect(p.amount, 250000);
  });

  test('Paginated.fromJson, hasMore and append', () {
    final Paginated<LedgerEntry> first = Paginated<LedgerEntry>.fromJson(<String, dynamic>{
      'items': <dynamic>[
        <String, dynamic>{'id': 'a'},
        <String, dynamic>{'id': 'b'},
      ],
      'page': 1,
      'pageSize': 2,
      'total': 3,
    }, LedgerEntry.fromJson);
    expect(first.items.map((LedgerEntry e) => e.id), <String>['a', 'b']);
    expect(first.hasMore, isTrue);

    final Paginated<LedgerEntry> all = first.append(Paginated<LedgerEntry>.fromJson(<String, dynamic>{
      'items': <dynamic>[
        <String, dynamic>{'id': 'c'},
      ],
      'page': 2,
      'pageSize': 2,
      'total': 3,
    }, LedgerEntry.fromJson));
    expect(all.items.length, 3);
    expect(all.hasMore, isFalse);
    expect(Paginated.empty<LedgerEntry>().hasMore, isFalse);
  });

  test('enum wire parsing falls back to unknown', () {
    expect(BookingStatus.fromWire('ON_THE_WAY'), BookingStatus.onTheWay);
    expect(BookingStatus.fromWire('NOPE'), BookingStatus.unknown);
    expect(BookingStatus.fromWire(null), BookingStatus.unknown);
    expect(BookingStatus.inProgress.isActiveJob, isTrue);
    expect(BookingStatus.completed.isTerminal, isTrue);
    expect(PayoutStatus.fromWire('REJECTED'), PayoutStatus.rejected);
  });

  test('initialsOf', () {
    expect(initialsOf('Ravi Kumar'), 'RK');
    expect(initialsOf('   '), '?');
  });
}
