import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../models/common.dart';

/// Base for paginated list notifiers. Subclasses implement [fetchPage]; the UI
/// calls [loadMore] when the user reaches the end.
abstract class PagedAsyncNotifier<T, Arg> extends FamilyAsyncNotifier<Paginated<T>, Arg> {
  static const int pageSize = 20;

  bool _loadingMore = false;
  bool get isLoadingMore => _loadingMore;

  Future<Paginated<T>> fetchPage(int page);

  @override
  Future<Paginated<T>> build(Arg arg) => fetchPage(1);

  Future<void> loadMore() async {
    final Paginated<T>? current = state.valueOrNull;
    if (current == null || !current.hasMore || _loadingMore) return;
    _loadingMore = true;
    try {
      final Paginated<T> next = await fetchPage(current.page + 1);
      state = AsyncData<Paginated<T>>(current.append(next));
    } catch (_) {
      // Keep existing items; the footer offers a retry.
    } finally {
      _loadingMore = false;
    }
  }

  Future<void> refresh() async {
    state = await AsyncValue.guard(() => fetchPage(1));
  }
}
