import '../utils/json.dart';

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
