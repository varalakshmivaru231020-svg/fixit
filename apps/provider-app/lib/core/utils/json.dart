/// Defensive JSON readers. Every model's fromJson goes through these so a missing or
/// mistyped field degrades to a sensible default instead of a runtime cast error.
typedef Json = Map<String, dynamic>;

String asString(dynamic v, [String fallback = '']) => v == null ? fallback : v.toString();

String? asStringOrNull(dynamic v) => v?.toString();

int asInt(dynamic v, [int fallback = 0]) {
  if (v is int) return v;
  if (v is double) return v.round();
  if (v is String) return int.tryParse(v) ?? double.tryParse(v)?.round() ?? fallback;
  return fallback;
}

int? asIntOrNull(dynamic v) => v == null ? null : asInt(v);

double asDouble(dynamic v, [double fallback = 0]) {
  if (v is double) return v;
  if (v is int) return v.toDouble();
  if (v is String) return double.tryParse(v) ?? fallback;
  return fallback;
}

double? asDoubleOrNull(dynamic v) => v == null ? null : asDouble(v);

bool asBool(dynamic v, [bool fallback = false]) {
  if (v is bool) return v;
  if (v is String) return v.toLowerCase() == 'true';
  if (v is num) return v != 0;
  return fallback;
}

DateTime asDate(dynamic v) {
  if (v is String) return DateTime.tryParse(v) ?? DateTime.fromMillisecondsSinceEpoch(0, isUtc: true);
  if (v is int) return DateTime.fromMillisecondsSinceEpoch(v, isUtc: true);
  return DateTime.fromMillisecondsSinceEpoch(0, isUtc: true);
}

DateTime? asDateOrNull(dynamic v) => v == null ? null : asDate(v);

Json asMap(dynamic v) => v is Map ? Map<String, dynamic>.from(v) : <String, dynamic>{};

Json? asMapOrNull(dynamic v) => v is Map ? Map<String, dynamic>.from(v) : null;

List<dynamic> asList(dynamic v) => v is List ? v : const <dynamic>[];

List<String> asStringList(dynamic v) => asList(v).map((dynamic e) => e.toString()).toList();

List<T> asListOf<T>(dynamic v, T Function(Json) fromJson) =>
    asList(v).whereType<Map>().map((Map e) => fromJson(Map<String, dynamic>.from(e))).toList();

String isoUtc(DateTime d) => d.toUtc().toIso8601String();
