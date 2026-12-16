import 'package:fixit_partner/core/utils/date_format.dart';
import 'package:fixit_partner/core/utils/json.dart';
import 'package:fixit_partner/core/utils/money.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  group('formatMoney', () {
    test('renders whole rupees without decimals', () {
      expect(formatMoney(49900), '\u20B9499');
      expect(formatMoney(0), '\u20B90');
    });

    test('renders paise with two decimals', () {
      expect(formatMoney(49950), '\u20B9499.50');
      expect(formatMoney(5), '\u20B90.05');
      expect(formatMoney(49900, compactWhole: false), '\u20B9499.00');
    });

    test('uses Indian digit grouping', () {
      expect(formatMoney(123456700), '\u20B912,34,567');
      expect(groupIndian(999), '999');
      expect(groupIndian(1000), '1,000');
      expect(groupIndian(100000), '1,00,000');
    });

    test('handles sign', () {
      expect(formatMoney(-15000), '-\u20B9150');
      expect(formatMoney(15000, showSign: true), '+\u20B9150');
    });
  });

  group('parseRupeesToPaise', () {
    test('parses plain, grouped and decimal input', () {
      expect(parseRupeesToPaise('500'), 50000);
      expect(parseRupeesToPaise('1,250.50'), 125050);
      expect(parseRupeesToPaise(' \u20B9499 '), 49900);
    });

    test('rejects invalid input', () {
      expect(parseRupeesToPaise(''), isNull);
      expect(parseRupeesToPaise('abc'), isNull);
      expect(parseRupeesToPaise('-5'), isNull);
    });
  });

  group('FxDates', () {
    test('duration', () {
      expect(FxDates.duration(const Duration(minutes: 45)), '45m');
      expect(FxDates.duration(const Duration(hours: 2)), '2h');
      expect(FxDates.duration(const Duration(minutes: 90)), '1h 30m');
    });

    test('relative', () {
      final DateTime now = DateTime(2026, 11, 20, 12);
      expect(FxDates.relative(now.subtract(const Duration(seconds: 20)), now: now), 'Just now');
      expect(FxDates.relative(now.subtract(const Duration(minutes: 5)), now: now), '5m ago');
      expect(FxDates.relative(now.subtract(const Duration(hours: 3)), now: now), '3h ago');
      expect(FxDates.relative(now.subtract(const Duration(days: 2)), now: now), '2d ago');
      expect(FxDates.relative(DateTime(2026, 11, 1, 12), now: now), '1 Nov');
    });

    test('formats local dates', () {
      final DateTime d = DateTime(2026, 11, 23, 14, 5);
      expect(FxDates.time(d), '2:05 PM');
      expect(FxDates.dayMonthYear(d), '23 Nov 2026');
      expect(FxDates.monthKey(d), '2026-11');
      expect(FxDates.weekRange(d, DateTime(2026, 11, 29)), '23\u201329 November');
      expect(FxDates.weekRange(DateTime(2026, 11, 30), DateTime(2026, 12, 6)), '30 Nov \u2013 6 Dec');
      expect(FxDates.isSameDay(d, DateTime(2026, 11, 23, 23, 59)), isTrue);
      expect(FxDates.isSameDay(d, DateTime(2026, 11, 24)), isFalse);
    });
  });

  group('json readers', () {
    test('coerce and fall back instead of throwing', () {
      expect(asInt('42'), 42);
      expect(asInt(12.6), 13);
      expect(asInt(null, 7), 7);
      expect(asDouble(3), 3.0);
      expect(asBool('TRUE'), isTrue);
      expect(asBool(0), isFalse);
      expect(asStringOrNull(null), isNull);
      expect(asStringList(<dynamic>[1, 'a']), <String>['1', 'a']);
      expect(asMap('nope'), isEmpty);
      expect(asDate('not a date').millisecondsSinceEpoch, 0);
      expect(asDate('2026-11-23T10:00:00.000Z').isUtc, isTrue);
      expect(isoUtc(DateTime.utc(2026, 11, 23, 10)), '2026-11-23T10:00:00.000Z');
    });
  });
}
