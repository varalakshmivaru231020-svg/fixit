import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/models/models.dart';
import '../../core/providers.dart';
import '../../core/repositories/technician_repository.dart';

final StateProvider<EarningsRange> earningsRangeProvider = StateProvider<EarningsRange>((Ref ref) => EarningsRange.week);

final FutureProvider<EarningsReport> earningsReportProvider = FutureProvider<EarningsReport>((Ref ref) {
  final EarningsRange range = ref.watch(earningsRangeProvider);
  return ref.watch(technicianRepositoryProvider).earnings(range);
});

/// Generic paginated list controller for ledger / payouts / reviews / notifications.
abstract class PagedListController<T> extends AsyncNotifier<Paginated<T>> {
  bool _loadingMore = false;

  Future<Paginated<T>> fetch(ListQuery q);

  @override
  Future<Paginated<T>> build() => fetch(const ListQuery());

  Future<void> refresh() async {
    state = AsyncValue<Paginated<T>>.loading().copyWithPrevious(state);
    state = await AsyncValue.guard(() => fetch(const ListQuery()));
  }

  Future<void> loadMore() async {
    final Paginated<T>? current = state.valueOrNull;
    if (current == null || !current.hasMore || _loadingMore) return;
    _loadingMore = true;
    try {
      final Paginated<T> next = await fetch(ListQuery(page: current.page + 1, pageSize: current.pageSize));
      state = AsyncValue<Paginated<T>>.data(current.append(next));
    } catch (_) {
      // Swallow; user can pull to refresh.
    } finally {
      _loadingMore = false;
    }
  }

  void prepend(T item) {
    final Paginated<T>? c = state.valueOrNull;
    if (c == null) return;
    state = AsyncValue<Paginated<T>>.data(Paginated<T>(items: <T>[item, ...c.items], page: c.page, pageSize: c.pageSize, total: c.total + 1));
  }
}

class LedgerController extends PagedListController<LedgerEntry> {
  @override
  Future<Paginated<LedgerEntry>> fetch(ListQuery q) => ref.read(technicianRepositoryProvider).ledger(q);
}

class PayoutsController extends PagedListController<Payout> {
  @override
  Future<Paginated<Payout>> fetch(ListQuery q) => ref.read(technicianRepositoryProvider).payouts(q);

  Future<Payout> requestPayout(int amountPaise) async {
    final Payout p = await ref.read(technicianRepositoryProvider).requestPayout(amountPaise);
    prepend(p);
    ref.invalidate(earningsReportProvider);
    return p;
  }
}

final AsyncNotifierProvider<LedgerController, Paginated<LedgerEntry>> ledgerProvider =
    AsyncNotifierProvider<LedgerController, Paginated<LedgerEntry>>(LedgerController.new);

final AsyncNotifierProvider<PayoutsController, Paginated<Payout>> payoutsProvider =
    AsyncNotifierProvider<PayoutsController, Paginated<Payout>>(PayoutsController.new);
