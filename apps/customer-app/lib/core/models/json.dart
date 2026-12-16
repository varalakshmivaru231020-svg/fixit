/// Defensive JSON readers. The backend contract is proposed, so parsing never throws
/// on a missing optional field and coerces numbers/strings where safe.
typedef Json = Map<String, dynamic>;

String asString(Object? v, [String fallback = '']) => v == null ? fallback : v.toString();

String? asStringOrNull(Object? v) {
  if (v == null) return null;
  final String s = v.toString();
  return s.isEmpty ? null : s;
}

int asInt(Object? v, [int fallback = 0]) {
  if (v is int) return v;
  if (v is num) return v.round();
  if (v is String) return int.tryParse(v) ?? (double.tryParse(v)?.round() ?? fallback);
  return fallback;
}

int? asIntOrNull(Object? v) => v == null ? null : asInt(v);

double asDouble(Object? v, [double fallback = 0]) {
  if (v is double) return v;
  if (v is num) return v.toDouble();
  if (v is String) return double.tryParse(v) ?? fallback;
  return fallback;
}

double? asDoubleOrNull(Object? v) => v == null ? null : asDouble(v);

bool asBool(Object? v, [bool fallback = false]) {
  if (v is bool) return v;
  if (v is String) return v == 'true' || v == '1';
  if (v is num) return v != 0;
  return fallback;
}

Json asJson(Object? v) => v is Map ? Map<String, dynamic>.from(v) : <String, dynamic>{};

Json? asJsonOrNull(Object? v) => v is Map ? Map<String, dynamic>.from(v) : null;

List<T> asList<T>(Object? v, T Function(Json) convert) {
  if (v is! List) return <T>[];
  return v.whereType<Map<dynamic, dynamic>>().map((Map<dynamic, dynamic> e) => convert(Map<String, dynamic>.from(e))).toList();
}

List<String> asStringList(Object? v) =>
    v is List ? v.where((Object? e) => e != null).map((Object? e) => e.toString()).toList() : <String>[];

/// Removes null values so PATCH bodies only carry provided fields.
Json compact(Json json) => Map<String, dynamic>.fromEntries(
      json.entries.where((MapEntry<String, dynamic> e) => e.value != null),
    );
