import '../utils/json.dart';

class Address {
  const Address({
    required this.id,
    required this.label,
    required this.contactName,
    required this.contactPhone,
    required this.line1,
    this.line2,
    required this.area,
    required this.city,
    required this.state,
    required this.pincode,
    this.instructions,
    this.lat,
    this.lng,
    this.isDefault = false,
  });

  final String id;
  final String label;
  final String contactName;
  final String contactPhone;
  final String line1;
  final String? line2;
  final String area;
  final String city;
  final String state;
  final String pincode;
  final String? instructions;
  final double? lat;
  final double? lng;
  final bool isDefault;

  bool get hasCoordinates => lat != null && lng != null;

  String get shortLine => <String>[area, city].where((String s) => s.isNotEmpty).join(', ');

  String get fullLine => <String?>[line1, line2, area, city, state, pincode]
      .where((String? s) => s != null && s.isNotEmpty)
      .join(', ');

  factory Address.fromJson(Json json) => Address(
        id: asString(json['id']),
        label: asString(json['label'], 'Home'),
        contactName: asString(json['contactName']),
        contactPhone: asString(json['contactPhone']),
        line1: asString(json['line1']),
        line2: asStringOrNull(json['line2']),
        area: asString(json['area']),
        city: asString(json['city']),
        state: asString(json['state']),
        pincode: asString(json['pincode']),
        instructions: asStringOrNull(json['instructions']),
        lat: asDoubleOrNull(json['lat']),
        lng: asDoubleOrNull(json['lng']),
        isDefault: asBool(json['isDefault']),
      );

  Json toJson() => <String, dynamic>{
        'id': id,
        'label': label,
        'contactName': contactName,
        'contactPhone': contactPhone,
        'line1': line1,
        'line2': line2,
        'area': area,
        'city': city,
        'state': state,
        'pincode': pincode,
        'instructions': instructions,
        'lat': lat,
        'lng': lng,
        'isDefault': isDefault,
      };

  /// Shape used by technician.register: Omit<Address, 'id' | 'isDefault' | 'label'>.
  Json toRegistrationJson() => <String, dynamic>{
        'contactName': contactName,
        'contactPhone': contactPhone,
        'line1': line1,
        if (line2 != null && line2!.isNotEmpty) 'line2': line2,
        'area': area,
        'city': city,
        'state': state,
        'pincode': pincode,
        if (instructions != null && instructions!.isNotEmpty) 'instructions': instructions,
        'lat': lat,
        'lng': lng,
      };

  Address copyWith({
    String? id,
    String? label,
    String? contactName,
    String? contactPhone,
    String? line1,
    String? line2,
    String? area,
    String? city,
    String? state,
    String? pincode,
    String? instructions,
    double? lat,
    double? lng,
    bool? isDefault,
  }) =>
      Address(
        id: id ?? this.id,
        label: label ?? this.label,
        contactName: contactName ?? this.contactName,
        contactPhone: contactPhone ?? this.contactPhone,
        line1: line1 ?? this.line1,
        line2: line2 ?? this.line2,
        area: area ?? this.area,
        city: city ?? this.city,
        state: state ?? this.state,
        pincode: pincode ?? this.pincode,
        instructions: instructions ?? this.instructions,
        lat: lat ?? this.lat,
        lng: lng ?? this.lng,
        isDefault: isDefault ?? this.isDefault,
      );
}
