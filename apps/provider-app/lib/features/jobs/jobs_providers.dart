import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/models/models.dart';
import '../../core/providers.dart';
import '../../core/repositories/technician_repository.dart';

/// Paginated job list per tab with load-more.
class JobsListController extends FamilyAsyncNotifier<Paginated<Booking>, JobsTab> {
  bool _loadingMore = false;

  @override
  Future<Paginated<Booking>> build(JobsTab arg) => ref.watch(technicianRepositoryProvider).jobs(tab: arg);

  Future<void> refresh() async {
    state = const AsyncValue<Paginated<Booking>>.loading().copyWithPrevious(state);
    state = await AsyncValue.guard(() => ref.read(technicianRepositoryProvider).jobs(tab: arg));
  }

  Future<void> loadMore() async {
    final Paginated<Booking>? current = state.valueOrNull;
    if (current == null || !current.hasMore || _loadingMore) return;
    _loadingMore = true;
    try {
      final Paginated<Booking> next = await ref.read(technicianRepositoryProvider).jobs(tab: arg, query: ListQuery(page: current.page + 1, pageSize: current.pageSize));
      state = AsyncValue<Paginated<Booking>>.data(current.append(next));
    } catch (_) {
      // Keep the current page; the UI offers retry via pull-to-refresh.
    } finally {
      _loadingMore = false;
    }
  }

  /// Replace a booking in place after a status change elsewhere.
  void upsert(Booking b) {
    final Paginated<Booking>? current = state.valueOrNull;
    if (current == null) return;
    final List<Booking> items = current.items.map((Booking x) => x.id == b.id ? b : x).toList();
    state = AsyncValue<Paginated<Booking>>.data(Paginated<Booking>(items: items, page: current.page, pageSize: current.pageSize, total: current.total));
  }
}

final AsyncNotifierProviderFamily<JobsListController, Paginated<Booking>, JobsTab> jobsListProvider =
    AsyncNotifierProvider.family<JobsListController, Paginated<Booking>, JobsTab>(JobsListController.new);
