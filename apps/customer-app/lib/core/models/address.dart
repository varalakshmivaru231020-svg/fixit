import 'enums.dart';
import 'json.dart';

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
    required this.isDefault,
  });

  final String id;
  final AddressLabel label;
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

  String get oneLine => <String>[line1, if (line2 != null && line2!.isNotEmpty) line2!, area, '$city $pincode'].join(', ');
  String get shortLine => <String>[line1, area].join(', ');
  bool get hasCoordinates => lat != null && lng != null;

  factory Address.fromJson(Json json) => Address(
        id: asString(json['id']),
        label: AddressLabel.fromValue(asStringOrNull(json['label'])),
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

  Json toJson() => <String, dynamic>{'id': id, ...toCreateJson()};

  /// `Omit<Address, 'id'>` body for create/update.
  Json toCreateJson() => <String, dynamic>{
        'label': label.value,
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

  Address copyWith({
    AddressLabel? label,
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
        id: id,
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

class TimeSlot {
  const TimeSlot({required this.id, required this.start, required this.end, required this.available, this.capacityLeft});

  final String id;
  final DateTime start;
  final DateTime end;
  final bool available;
  final int? capacityLeft;

  factory TimeSlot.fromJson(Json json) => TimeSlot(
        id: asString(json['id']),
        start: DateTime.tryParse(asString(json['start'])) ?? DateTime.now(),
        end: DateTime.tryParse(asString(json['end'])) ?? DateTime.now(),
        available: asBool(json['available'], true),
        capacityLeft: asIntOrNull(json['capacityLeft']),
      );

  Json toJson() => <String, dynamic>{
        'id': id,
        'start': start.toUtc().toIso8601String(),
        'end': end.toUtc().toIso8601String(),
        'available': available,
        'capacityLeft': capacityLeft,
      };
}
