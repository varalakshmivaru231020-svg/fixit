import '../utils/json.dart';
import 'enums.dart';
import 'job.dart';
import 'technician.dart';

class SeriesPoint {
  const SeriesPoint({required this.date, required this.value, this.secondary});
  final DateTime date;
  final double value;
  final double? secondary;

  factory SeriesPoint.fromJson(Json json) => SeriesPoint(
        date: asDate(json['date']),
        value: asDouble(json['value']),
        secondary: asDoubleOrNull(json['secondary']),
      );

  Json toJson() => <String, dynamic>{'date': isoUtc(date), 'value': value, 'secondary': secondary};
}

/// Response of technician.earnings(range).
class EarningsReport {
  const EarningsReport({required this.summary, required this.series});
  final EarningsSummary summary;
  final List<SeriesPoint> series;

  factory EarningsReport.fromJson(Json json) => EarningsReport(
        summary: EarningsSummary.fromJson(asMap(json['summary'])),
        series: asListOf<SeriesPoint>(json['series'], SeriesPoint.fromJson),
      );
}

class LedgerEntry {
  const LedgerEntry({
    required this.id,
    required this.at,
    required this.type,
    required this.description,
    required this.amount,
    this.bookingId,
    required this.balanceAfter,
  });

  final String id;
  final DateTime at;
  final LedgerType type;
  final String description;
  final int amount;
  final String? bookingId;
  final int balanceAfter;

  factory LedgerEntry.fromJson(Json json) => LedgerEntry(
        id: asString(json['id']),
        at: asDate(json['at']),
        type: LedgerType.fromWire(asStringOrNull(json['type'])),
        description: asString(json['description']),
        amount: asInt(json['amount']),
        bookingId: asStringOrNull(json['bookingId']),
        balanceAfter: asInt(json['balanceAfter']),
      );

  Json toJson() => <String, dynamic>{
        'id': id,
        'at': isoUtc(at),
        'type': type.wire,
        'description': description,
        'amount': amount,
        'bookingId': bookingId,
        'balanceAfter': balanceAfter,
      };
}

class Payout {
  const Payout({
    required this.id,
    required this.technician,
    required this.amount,
    required this.status,
    required this.requestedAt,
    this.processedAt,
    this.reference,
    this.reason,
    required this.bankMasked,
  });

  final String id;
  final TechnicianRef technician;
  final int amount;
  final PayoutStatus status;
  final DateTime requestedAt;
  final DateTime? processedAt;
  final String? reference;
  final String? reason;
  final String bankMasked;

  factory Payout.fromJson(Json json) => Payout(
        id: asString(json['id']),
        technician: TechnicianRef.fromJson(asMap(json['technician'])),
        amount: asInt(json['amount']),
        status: PayoutStatus.fromWire(asStringOrNull(json['status'])),
        requestedAt: asDate(json['requestedAt']),
        processedAt: asDateOrNull(json['processedAt']),
        reference: asStringOrNull(json['reference']),
        reason: asStringOrNull(json['reason']),
        bankMasked: asString(json['bankMasked']),
      );

  Json toJson() => <String, dynamic>{
        'id': id,
        'technician': technician.toJson(),
        'amount': amount,
        'status': status.wire,
        'requestedAt': isoUtc(requestedAt),
        'processedAt': processedAt == null ? null : isoUtc(processedAt!),
        'reference': reference,
        'reason': reason,
        'bankMasked': bankMasked,
      };
}
