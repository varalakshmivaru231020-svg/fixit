import '../utils/json.dart';

class Paginated<T> {
  const Paginated({required this.items, required this.page, required this.pageSize, required this.total});

  final List<T> items;
  final int page;
  final int pageSize;
  final int total;

  bool get hasMore => page * pageSize < total;

  factory Paginated.fromJson(Json json, T Function(Json) fromItem) => Paginated<T>(
        items: asListOf<T>(json['items'], fromItem),
        page: asInt(json['page'], 1),
        pageSize: asInt(json['pageSize'], 20),
        total: asInt(json['total']),
      );

  Paginated<T> append(Paginated<T> next) => Paginated<T>(
        items: <T>[...items, ...next.items],
        page: next.page,
        pageSize: next.pageSize,
        total: next.total,
      );

  static Paginated<T> empty<T>() => Paginated<T>(items: <T>[], page: 1, pageSize: 20, total: 0);
}
