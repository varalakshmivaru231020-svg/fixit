import 'enums.dart';
import 'json.dart';

class ServiceCategory {
  const ServiceCategory({
    required this.id,
    required this.name,
    required this.slug,
    required this.iconKey,
    this.imageUrl,
    this.description,
    required this.displayOrder,
    required this.active,
    required this.servicesCount,
  });

  final String id;
  final String name;
  final String slug;
  final String iconKey;
  final String? imageUrl;
  final String? description;
  final int displayOrder;
  final bool active;
  final int servicesCount;

  factory ServiceCategory.fromJson(Json json) => ServiceCategory(
        id: asString(json['id']),
        name: asString(json['name']),
        slug: asString(json['slug']),
        iconKey: asString(json['iconKey']),
        imageUrl: asStringOrNull(json['imageUrl']),
        description: asStringOrNull(json['description']),
        displayOrder: asInt(json['displayOrder']),
        active: asBool(json['active'], true),
        servicesCount: asInt(json['servicesCount']),
      );

  Json toJson() => <String, dynamic>{
        'id': id,
        'name': name,
        'slug': slug,
        'iconKey': iconKey,
        'imageUrl': imageUrl,
        'description': description,
        'displayOrder': displayOrder,
        'active': active,
        'servicesCount': servicesCount,
      };
}

class ServiceOption {
  const ServiceOption({required this.id, required this.name, required this.price, this.description});

  final String id;
  final String name;
  final int price;
  final String? description;

  factory ServiceOption.fromJson(Json json) => ServiceOption(
        id: asString(json['id']),
        name: asString(json['name']),
        price: asInt(json['price']),
        description: asStringOrNull(json['description']),
      );

  Json toJson() => <String, dynamic>{'id': id, 'name': name, 'price': price, 'description': description};
}

class AdditionalCharge {
  const AdditionalCharge({required this.label, required this.amount, required this.optional});

  final String label;
  final int amount;
  final bool optional;

  factory AdditionalCharge.fromJson(Json json) => AdditionalCharge(
        label: asString(json['label']),
        amount: asInt(json['amount']),
        optional: asBool(json['optional']),
      );

  Json toJson() => <String, dynamic>{'label': label, 'amount': amount, 'optional': optional};
}

class Service {
  const Service({
    required this.id,
    required this.categoryId,
    required this.categoryName,
    required this.name,
    required this.slug,
    required this.description,
    required this.images,
    required this.price,
    required this.visitFee,
    required this.durationMinutes,
    required this.taxRatePercent,
    this.warrantyDays,
    required this.additionalCharges,
    required this.options,
    required this.serviceAreaIds,
    required this.active,
    required this.rating,
    required this.ratingCount,
    required this.completedCount,
    required this.tags,
  });

  final String id;
  final String categoryId;
  final String categoryName;
  final String name;
  final String slug;
  final String description;
  final List<String> images;
  final int price;
  final int visitFee;
  final int durationMinutes;
  final double taxRatePercent;
  final int? warrantyDays;
  final List<AdditionalCharge> additionalCharges;
  final List<ServiceOption> options;
  final List<String> serviceAreaIds;
  final bool active;
  final double rating;
  final int ratingCount;
  final int completedCount;
  final List<String> tags;

  String? get imageUrl => images.isEmpty ? null : images.first;

  factory Service.fromJson(Json json) => Service(
        id: asString(json['id']),
        categoryId: asString(json['categoryId']),
        categoryName: asString(json['categoryName']),
        name: asString(json['name']),
        slug: asString(json['slug']),
        description: asString(json['description']),
        images: asStringList(json['images']),
        price: asInt(json['price']),
        visitFee: asInt(json['visitFee']),
        durationMinutes: asInt(json['durationMinutes']),
        taxRatePercent: asDouble(json['taxRatePercent']),
        warrantyDays: asIntOrNull(json['warrantyDays']),
        additionalCharges: asList<AdditionalCharge>(json['additionalCharges'], AdditionalCharge.fromJson),
        options: asList<ServiceOption>(json['options'], ServiceOption.fromJson),
        serviceAreaIds: asStringList(json['serviceAreaIds']),
        active: asBool(json['active'], true),
        rating: asDouble(json['rating']),
        ratingCount: asInt(json['ratingCount']),
        completedCount: asInt(json['completedCount']),
        tags: asStringList(json['tags']),
      );

  Json toJson() => <String, dynamic>{
        'id': id,
        'categoryId': categoryId,
        'categoryName': categoryName,
        'name': name,
        'slug': slug,
        'description': description,
        'images': images,
        'price': price,
        'visitFee': visitFee,
        'durationMinutes': durationMinutes,
        'taxRatePercent': taxRatePercent,
        'warrantyDays': warrantyDays,
        'additionalCharges': additionalCharges.map((AdditionalCharge e) => e.toJson()).toList(),
        'options': options.map((ServiceOption e) => e.toJson()).toList(),
        'serviceAreaIds': serviceAreaIds,
        'active': active,
        'rating': rating,
        'ratingCount': ratingCount,
        'completedCount': completedCount,
        'tags': tags,
      };
}

class ServiceArea {
  const ServiceArea({required this.id, required this.name, required this.city, required this.pincodes, required this.active});

  final String id;
  final String name;
  final String city;
  final List<String> pincodes;
  final bool active;

  factory ServiceArea.fromJson(Json json) => ServiceArea(
        id: asString(json['id']),
        name: asString(json['name']),
        city: asString(json['city']),
        pincodes: asStringList(json['pincodes']),
        active: asBool(json['active'], true),
      );

  Json toJson() => <String, dynamic>{'id': id, 'name': name, 'city': city, 'pincodes': pincodes, 'active': active};
}

class AreaCheck {
  const AreaCheck({required this.serviceable, this.area});

  final bool serviceable;
  final ServiceArea? area;

  factory AreaCheck.fromJson(Json json) {
    final Json? a = asJsonOrNull(json['area']);
    return AreaCheck(serviceable: asBool(json['serviceable']), area: a == null ? null : ServiceArea.fromJson(a));
  }
}

class FeaturedServices {
  const FeaturedServices({required this.popular, required this.recommended, required this.recent});

  final List<Service> popular;
  final List<Service> recommended;
  final List<Service> recent;

  factory FeaturedServices.fromJson(Json json) => FeaturedServices(
        popular: asList<Service>(json['popular'], Service.fromJson),
        recommended: asList<Service>(json['recommended'], Service.fromJson),
        recent: asList<Service>(json['recent'], Service.fromJson),
      );
}

class PromoBanner {
  const PromoBanner({
    required this.id,
    required this.title,
    this.description,
    required this.imageUrl,
    required this.actionType,
    this.actionValue,
    this.startsAt,
    this.endsAt,
    required this.active,
    required this.displayOrder,
  });

  final String id;
  final String title;
  final String? description;
  final String imageUrl;
  final BannerActionType actionType;
  final String? actionValue;
  final DateTime? startsAt;
  final DateTime? endsAt;
  final bool active;
  final int displayOrder;

  factory PromoBanner.fromJson(Json json) => PromoBanner(
        id: asString(json['id']),
        title: asString(json['title']),
        description: asStringOrNull(json['description']),
        imageUrl: asString(json['imageUrl']),
        actionType: BannerActionType.fromValue(asStringOrNull(json['actionType'])),
        actionValue: asStringOrNull(json['actionValue']),
        startsAt: DateTime.tryParse(asString(json['startsAt'])),
        endsAt: DateTime.tryParse(asString(json['endsAt'])),
        active: asBool(json['active'], true),
        displayOrder: asInt(json['displayOrder']),
      );
}

class Faq {
  const Faq({required this.question, required this.answer});

  final String question;
  final String answer;

  factory Faq.fromJson(Json json) => Faq(question: asString(json['q']), answer: asString(json['a']));
}

class Review {
  const Review({
    required this.id,
    required this.bookingId,
    required this.rating,
    this.comment,
    required this.createdAt,
    required this.customerName,
    this.technicianName,
    this.serviceName,
    this.flagged,
    this.reply,
  });

  final String id;
  final String bookingId;
  final int rating;
  final String? comment;
  final DateTime? createdAt;
  final String customerName;
  final String? technicianName;
  final String? serviceName;
  final bool? flagged;
  final String? reply;

  factory Review.fromJson(Json json) => Review(
        id: asString(json['id']),
        bookingId: asString(json['bookingId']),
        rating: asInt(json['rating']),
        comment: asStringOrNull(json['comment']),
        createdAt: DateTime.tryParse(asString(json['createdAt'])),
        customerName: asString(json['customerName']),
        technicianName: asStringOrNull(json['technicianName']),
        serviceName: asStringOrNull(json['serviceName']),
        flagged: json['flagged'] == null ? null : asBool(json['flagged']),
        reply: asStringOrNull(json['reply']),
      );

  Json toJson() => <String, dynamic>{
        'id': id,
        'bookingId': bookingId,
        'rating': rating,
        'comment': comment,
        'createdAt': createdAt?.toUtc().toIso8601String(),
        'customerName': customerName,
        'technicianName': technicianName,
        'serviceName': serviceName,
        'flagged': flagged,
        'reply': reply,
      };
}
