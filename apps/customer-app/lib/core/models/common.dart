import 'json.dart';

class Paginated<T> {
  const Paginated({required this.items, required this.page, required this.pageSize, required this.total});

  final List<T> items;
  final int page;
  final int pageSize;
  final int total;

  bool get hasMore => page * pageSize < total;
  bool get isEmpty => items.isEmpty;

  factory Paginated.fromJson(Json json, T Function(Json) convert) => Paginated<T>(
        items: asList<T>(json['items'], convert),
        page: asInt(json['page'], 1),
        pageSize: asInt(json['pageSize'], 20),
        total: asInt(json['total']),
      );

  Paginated<T> append(Paginated<T> next) =>
      Paginated<T>(items: <T>[...items, ...next.items], page: next.page, pageSize: next.pageSize, total: next.total);
}

/// Mirrors `ApiError { code, message, details? }`.
class ApiErrorBody {
  const ApiErrorBody({required this.code, required this.message, this.details});

  final String code;
  final String message;
  final Map<String, List<String>>? details;

  factory ApiErrorBody.fromJson(Json json) {
    final Json? raw = asJsonOrNull(json['details']);
    Map<String, List<String>>? details;
    if (raw != null) {
      details = <String, List<String>>{};
      raw.forEach((String k, dynamic v) {
        details![k] = asStringList(v);
      });
    }
    return ApiErrorBody(
      code: asString(json['code'], 'UNKNOWN'),
      message: asString(json['message'], 'Something went wrong'),
      details: details,
    );
  }

  /// First field error for [field], if any.
  String? fieldError(String field) {
    final List<String>? list = details?[field];
    return (list == null || list.isEmpty) ? null : list.first;
  }
}

/// Query params for list endpoints (page, pageSize, sort, q, plus typed filters).
class ListParams {
  const ListParams({this.page, this.pageSize, this.sort, this.q, this.extra = const <String, Object?>{}});

  final int? page;
  final int? pageSize;
  final String? sort;
  final String? q;
  final Map<String, Object?> extra;

  Map<String, dynamic> toQuery() {
    final Map<String, dynamic> out = <String, dynamic>{
      'page': page,
      'pageSize': pageSize,
      'sort': sort,
      'q': q,
      ...extra,
    };
    out.removeWhere((String k, dynamic v) => v == null || (v is String && v.isEmpty));
    return out;
  }

  ListParams copyWith({int? page, int? pageSize, String? sort, String? q, Map<String, Object?>? extra}) => ListParams(
        page: page ?? this.page,
        pageSize: pageSize ?? this.pageSize,
        sort: sort ?? this.sort,
        q: q ?? this.q,
        extra: extra ?? this.extra,
      );

  @override
  bool operator ==(Object other) =>
      other is ListParams &&
      other.page == page &&
      other.pageSize == pageSize &&
      other.sort == sort &&
      other.q == q &&
      _mapEquals(other.extra, extra);

  @override
  int get hashCode => Object.hash(page, pageSize, sort, q, Object.hashAllUnordered(extra.entries.map((MapEntry<String, Object?> e) => Object.hash(e.key, e.value))));

  static bool _mapEquals(Map<String, Object?> a, Map<String, Object?> b) {
    if (a.length != b.length) return false;
    for (final MapEntry<String, Object?> e in a.entries) {
      if (!b.containsKey(e.key) || b[e.key] != e.value) return false;
    }
    return true;
  }
}
