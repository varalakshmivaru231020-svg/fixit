import 'json.dart';

class CartItem {
  const CartItem({
    required this.serviceId,
    required this.serviceName,
    required this.optionIds,
    required this.quantity,
    required this.unitPrice,
    required this.durationMinutes,
    this.imageUrl,
  });

  final String serviceId;
  final String serviceName;
  final List<String> optionIds;
  final int quantity;
  final int unitPrice;
  final int durationMinutes;
  final String? imageUrl;

  factory CartItem.fromJson(Json json) => CartItem(
        serviceId: asString(json['serviceId']),
        serviceName: asString(json['serviceName']),
        optionIds: asStringList(json['optionIds']),
        quantity: asInt(json['quantity'], 1),
        unitPrice: asInt(json['unitPrice']),
        durationMinutes: asInt(json['durationMinutes']),
        imageUrl: asStringOrNull(json['imageUrl']),
      );

  Json toJson() => <String, dynamic>{
        'serviceId': serviceId,
        'serviceName': serviceName,
        'optionIds': optionIds,
        'quantity': quantity,
        'unitPrice': unitPrice,
        'durationMinutes': durationMinutes,
        'imageUrl': imageUrl,
      };
}

/// Server-calculated totals. Rendered as-is; never recomputed on the client.
class PriceBreakdown {
  const PriceBreakdown({
    required this.subtotal,
    required this.additionalCharges,
    required this.visitFee,
    required this.tax,
    required this.discount,
    required this.total,
    this.couponCode,
    this.couponMessage,
  });

  final int subtotal;
  final int additionalCharges;
  final int visitFee;
  final int tax;
  final int discount;
  final int total;
  final String? couponCode;
  final String? couponMessage;

  static const PriceBreakdown empty =
      PriceBreakdown(subtotal: 0, additionalCharges: 0, visitFee: 0, tax: 0, discount: 0, total: 0);

  factory PriceBreakdown.fromJson(Json json) => PriceBreakdown(
        subtotal: asInt(json['subtotal']),
        additionalCharges: asInt(json['additionalCharges']),
        visitFee: asInt(json['visitFee']),
        tax: asInt(json['tax']),
        discount: asInt(json['discount']),
        total: asInt(json['total']),
        couponCode: asStringOrNull(json['couponCode']),
        couponMessage: asStringOrNull(json['couponMessage']),
      );

  Json toJson() => <String, dynamic>{
        'subtotal': subtotal,
        'additionalCharges': additionalCharges,
        'visitFee': visitFee,
        'tax': tax,
        'discount': discount,
        'total': total,
        'couponCode': couponCode,
        'couponMessage': couponMessage,
      };
}

class Cart {
  const Cart({required this.items, this.couponCode, required this.breakdown, this.updatedAt});

  final List<CartItem> items;
  final String? couponCode;
  final PriceBreakdown breakdown;
  final DateTime? updatedAt;

  static const Cart empty = Cart(items: <CartItem>[], breakdown: PriceBreakdown.empty);

  bool get isEmpty => items.isEmpty;
  int get itemCount => items.fold<int>(0, (int sum, CartItem i) => sum + i.quantity);
  bool contains(String serviceId) => items.any((CartItem i) => i.serviceId == serviceId);
  CartItem? itemFor(String serviceId) {
    for (final CartItem i in items) {
      if (i.serviceId == serviceId) return i;
    }
    return null;
  }

  factory Cart.fromJson(Json json) => Cart(
        items: asList<CartItem>(json['items'], CartItem.fromJson),
        couponCode: asStringOrNull(json['couponCode']),
        breakdown: PriceBreakdown.fromJson(asJson(json['breakdown'])),
        updatedAt: DateTime.tryParse(asString(json['updatedAt'])),
      );

  Json toJson() => <String, dynamic>{
        'items': items.map((CartItem e) => e.toJson()).toList(),
        'couponCode': couponCode,
        'breakdown': breakdown.toJson(),
        'updatedAt': updatedAt?.toUtc().toIso8601String(),
      };
}
