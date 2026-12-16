import 'address.dart';
import 'customer.dart';
import 'enums.dart';
import 'json.dart';
import 'booking.dart' show GatewayPayment;

class ProductCategory {
  const ProductCategory({required this.id, required this.name, required this.slug, required this.active, required this.productsCount});

  final String id;
  final String name;
  final String slug;
  final bool active;
  final int productsCount;

  factory ProductCategory.fromJson(Json json) => ProductCategory(
        id: asString(json['id']),
        name: asString(json['name']),
        slug: asString(json['slug']),
        active: asBool(json['active'], true),
        productsCount: asInt(json['productsCount']),
      );
}

class Product {
  const Product({
    required this.id,
    required this.categoryId,
    required this.categoryName,
    required this.name,
    required this.slug,
    required this.description,
    required this.images,
    required this.price,
    this.mrp,
    required this.stock,
    required this.lowStockThreshold,
    required this.active,
    required this.rating,
    required this.ratingCount,
    this.unit,
  });

  final String id;
  final String categoryId;
  final String categoryName;
  final String name;
  final String slug;
  final String description;
  final List<String> images;
  final int price;
  final int? mrp;
  final int stock;
  final int lowStockThreshold;
  final bool active;
  final double rating;
  final int ratingCount;
  final String? unit;

  String? get imageUrl => images.isEmpty ? null : images.first;
  bool get inStock => stock > 0;
  bool get lowStock => stock > 0 && stock <= lowStockThreshold;
  int? get discountPercent => (mrp == null || mrp! <= price || mrp == 0) ? null : (((mrp! - price) * 100) / mrp!).round();

  factory Product.fromJson(Json json) => Product(
        id: asString(json['id']),
        categoryId: asString(json['categoryId']),
        categoryName: asString(json['categoryName']),
        name: asString(json['name']),
        slug: asString(json['slug']),
        description: asString(json['description']),
        images: asStringList(json['images']),
        price: asInt(json['price']),
        mrp: asIntOrNull(json['mrp']),
        stock: asInt(json['stock']),
        lowStockThreshold: asInt(json['lowStockThreshold'], 5),
        active: asBool(json['active'], true),
        rating: asDouble(json['rating']),
        ratingCount: asInt(json['ratingCount']),
        unit: asStringOrNull(json['unit']),
      );
}

class ProductCartItem {
  const ProductCartItem({required this.productId, required this.name, this.imageUrl, required this.unitPrice, required this.quantity, required this.stock});

  final String productId;
  final String name;
  final String? imageUrl;
  final int unitPrice;
  final int quantity;
  final int stock;

  int get lineTotal => unitPrice * quantity;

  factory ProductCartItem.fromJson(Json json) => ProductCartItem(
        productId: asString(json['productId']),
        name: asString(json['name']),
        imageUrl: asStringOrNull(json['imageUrl']),
        unitPrice: asInt(json['unitPrice']),
        quantity: asInt(json['quantity'], 1),
        stock: asInt(json['stock']),
      );
}

class ProductCart {
  const ProductCart({required this.items, required this.subtotal, required this.delivery, required this.discount, required this.total, this.couponCode});

  final List<ProductCartItem> items;
  final int subtotal;
  final int delivery;
  final int discount;
  final int total;
  final String? couponCode;

  static const ProductCart empty = ProductCart(items: <ProductCartItem>[], subtotal: 0, delivery: 0, discount: 0, total: 0);

  bool get isEmpty => items.isEmpty;
  int get itemCount => items.fold<int>(0, (int s, ProductCartItem i) => s + i.quantity);
  int quantityOf(String productId) {
    for (final ProductCartItem i in items) {
      if (i.productId == productId) return i.quantity;
    }
    return 0;
  }

  factory ProductCart.fromJson(Json json) => ProductCart(
        items: asList<ProductCartItem>(json['items'], ProductCartItem.fromJson),
        subtotal: asInt(json['subtotal']),
        delivery: asInt(json['delivery']),
        discount: asInt(json['discount']),
        total: asInt(json['total']),
        couponCode: asStringOrNull(json['couponCode']),
      );
}

class OrderTimelineEvent {
  const OrderTimelineEvent({required this.status, required this.at, this.note});

  final OrderStatus status;
  final DateTime? at;
  final String? note;

  factory OrderTimelineEvent.fromJson(Json json) => OrderTimelineEvent(
        status: OrderStatus.fromValue(asStringOrNull(json['status'])),
        at: DateTime.tryParse(asString(json['at'])),
        note: asStringOrNull(json['note']),
      );
}

class Order {
  const Order({
    required this.id,
    required this.reference,
    required this.customer,
    required this.items,
    required this.address,
    required this.status,
    required this.paymentStatus,
    required this.paymentMethod,
    required this.subtotal,
    required this.delivery,
    required this.discount,
    required this.total,
    required this.createdAt,
    required this.timeline,
    this.invoiceUrl,
    this.trackingRef,
  });

  final String id;
  final String reference;
  final CustomerSummary customer;
  final List<ProductCartItem> items;
  final Address address;
  final OrderStatus status;
  final PaymentStatus paymentStatus;
  final PaymentMethod paymentMethod;
  final int subtotal;
  final int delivery;
  final int discount;
  final int total;
  final DateTime? createdAt;
  final List<OrderTimelineEvent> timeline;
  final String? invoiceUrl;
  final String? trackingRef;

  String get title => items.isEmpty
      ? 'Order'
      : items.length == 1
          ? items.first.name
          : '${items.first.name} +${items.length - 1} more';

  factory Order.fromJson(Json json) => Order(
        id: asString(json['id']),
        reference: asString(json['reference']),
        customer: CustomerSummary.fromJson(asJson(json['customer'])),
        items: asList<ProductCartItem>(json['items'], ProductCartItem.fromJson),
        address: Address.fromJson(asJson(json['address'])),
        status: OrderStatus.fromValue(asStringOrNull(json['status'])),
        paymentStatus: PaymentStatus.fromValue(asStringOrNull(json['paymentStatus'])),
        paymentMethod: PaymentMethod.fromValue(asStringOrNull(json['paymentMethod'])),
        subtotal: asInt(json['subtotal']),
        delivery: asInt(json['delivery']),
        discount: asInt(json['discount']),
        total: asInt(json['total']),
        createdAt: DateTime.tryParse(asString(json['createdAt'])),
        timeline: asList<OrderTimelineEvent>(json['timeline'], OrderTimelineEvent.fromJson),
        invoiceUrl: asStringOrNull(json['invoiceUrl']),
        trackingRef: asStringOrNull(json['trackingRef']),
      );
}

class CheckoutOrderResult {
  const CheckoutOrderResult({required this.order, this.payment});

  final Order order;
  final GatewayPayment? payment;

  factory CheckoutOrderResult.fromJson(Json json) {
    final Json? p = asJsonOrNull(json['payment']);
    return CheckoutOrderResult(order: Order.fromJson(asJson(json['order'])), payment: p == null ? null : GatewayPayment.fromJson(p));
  }
}
