import 'customer.dart';
import 'enums.dart';
import 'json.dart';

class Transaction {
  const Transaction({
    required this.id,
    this.bookingId,
    this.orderId,
    required this.reference,
    required this.customer,
    required this.amount,
    required this.method,
    required this.status,
    this.gatewayRef,
    required this.createdAt,
    required this.type,
  });

  final String id;
  final String? bookingId;
  final String? orderId;
  final String reference;
  final CustomerSummary customer;
  final int amount;
  final PaymentMethod method;
  final TransactionStatus status;
  final String? gatewayRef;
  final DateTime? createdAt;
  final TransactionType type;

  factory Transaction.fromJson(Json json) => Transaction(
        id: asString(json['id']),
        bookingId: asStringOrNull(json['bookingId']),
        orderId: asStringOrNull(json['orderId']),
        reference: asString(json['reference']),
        customer: CustomerSummary.fromJson(asJson(json['customer'])),
        amount: asInt(json['amount']),
        method: PaymentMethod.fromValue(asStringOrNull(json['method'])),
        status: TransactionStatus.fromValue(asStringOrNull(json['status'])),
        gatewayRef: asStringOrNull(json['gatewayRef']),
        createdAt: DateTime.tryParse(asString(json['createdAt'])),
        type: TransactionType.fromValue(asStringOrNull(json['type'])),
      );
}

class Coupon {
  const Coupon({
    required this.id,
    required this.code,
    required this.type,
    required this.value,
    this.maxDiscount,
    required this.minAmount,
    this.validFrom,
    this.validTo,
    this.usageLimit,
    this.perUserLimit,
    required this.usedCount,
    required this.eligibleServiceIds,
    required this.firstBookingOnly,
    required this.active,
    this.description,
  });

  final String id;
  final String code;
  final CouponType type;
  final double value;
  final int? maxDiscount;
  final int minAmount;
  final DateTime? validFrom;
  final DateTime? validTo;
  final int? usageLimit;
  final int? perUserLimit;
  final int usedCount;
  final List<String> eligibleServiceIds;
  final bool firstBookingOnly;
  final bool active;
  final String? description;

  factory Coupon.fromJson(Json json) => Coupon(
        id: asString(json['id']),
        code: asString(json['code']),
        type: CouponType.fromValue(asStringOrNull(json['type'])),
        value: asDouble(json['value']),
        maxDiscount: asIntOrNull(json['maxDiscount']),
        minAmount: asInt(json['minAmount']),
        validFrom: DateTime.tryParse(asString(json['validFrom'])),
        validTo: DateTime.tryParse(asString(json['validTo'])),
        usageLimit: asIntOrNull(json['usageLimit']),
        perUserLimit: asIntOrNull(json['perUserLimit']),
        usedCount: asInt(json['usedCount']),
        eligibleServiceIds: asStringList(json['eligibleServiceIds']),
        firstBookingOnly: asBool(json['firstBookingOnly']),
        active: asBool(json['active'], true),
        description: asStringOrNull(json['description']),
      );
}
