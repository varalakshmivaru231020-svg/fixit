import 'enums.dart';
import 'json.dart';

class Customer {
  const Customer({
    required this.id,
    required this.name,
    required this.phone,
    this.email,
    this.avatarUrl,
    required this.status,
    required this.createdAt,
    required this.bookingsCount,
    required this.ordersCount,
    required this.totalSpent,
    this.rating,
  });

  final String id;
  final String name;
  final String phone;
  final String? email;
  final String? avatarUrl;
  final AccountStatus status;
  final DateTime? createdAt;
  final int bookingsCount;
  final int ordersCount;
  final int totalSpent;
  final double? rating;

  bool get hasProfile => name.trim().isNotEmpty;

  factory Customer.fromJson(Json json) => Customer(
        id: asString(json['id']),
        name: asString(json['name']),
        phone: asString(json['phone']),
        email: asStringOrNull(json['email']),
        avatarUrl: asStringOrNull(json['avatarUrl']),
        status: AccountStatus.fromValue(asStringOrNull(json['status'])),
        createdAt: DateTime.tryParse(asString(json['createdAt'])),
        bookingsCount: asInt(json['bookingsCount']),
        ordersCount: asInt(json['ordersCount']),
        totalSpent: asInt(json['totalSpent']),
        rating: asDoubleOrNull(json['rating']),
      );

  Json toJson() => <String, dynamic>{
        'id': id,
        'name': name,
        'phone': phone,
        'email': email,
        'avatarUrl': avatarUrl,
        'status': status.value,
        'createdAt': createdAt?.toUtc().toIso8601String(),
        'bookingsCount': bookingsCount,
        'ordersCount': ordersCount,
        'totalSpent': totalSpent,
        'rating': rating,
      };

  Customer copyWith({String? name, String? email, String? avatarUrl}) => Customer(
        id: id,
        name: name ?? this.name,
        phone: phone,
        email: email ?? this.email,
        avatarUrl: avatarUrl ?? this.avatarUrl,
        status: status,
        createdAt: createdAt,
        bookingsCount: bookingsCount,
        ordersCount: ordersCount,
        totalSpent: totalSpent,
        rating: rating,
      );
}

/// `Pick<Customer, 'id' | 'name' | 'phone' | 'avatarUrl'>` as embedded in bookings/orders.
class CustomerSummary {
  const CustomerSummary({required this.id, required this.name, this.phone, this.avatarUrl});

  final String id;
  final String name;
  final String? phone;
  final String? avatarUrl;

  factory CustomerSummary.fromJson(Json json) => CustomerSummary(
        id: asString(json['id']),
        name: asString(json['name']),
        phone: asStringOrNull(json['phone']),
        avatarUrl: asStringOrNull(json['avatarUrl']),
      );

  Json toJson() => <String, dynamic>{'id': id, 'name': name, 'phone': phone, 'avatarUrl': avatarUrl};
}
