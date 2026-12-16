import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/models/models.dart';
import '../../../core/providers/app_providers.dart';
import '../../../core/providers/paged_notifier.dart';

final FutureProvider<List<Address>> addressesProvider = FutureProvider<List<Address>>((Ref ref) async {
  final List<Address> list = await ref.watch(customerRepositoryProvider).addresses();
  list.sort((Address a, Address b) => (b.isDefault ? 1 : 0) - (a.isDefault ? 1 : 0));
  return list;
});

class TransactionsPaged extends PagedAsyncNotifier<Transaction, int> {
  @override
  Future<Paginated<Transaction>> fetchPage(int page) =>
      ref.read(customerRepositoryProvider).transactions(params: ListParams(page: page, pageSize: PagedAsyncNotifier.pageSize));
}

final AsyncNotifierProviderFamily<TransactionsPaged, Paginated<Transaction>, int> transactionsProvider =
    AsyncNotifierProvider.family<TransactionsPaged, Paginated<Transaction>, int>(TransactionsPaged.new);

class NotificationsPaged extends PagedAsyncNotifier<AppNotification, int> {
  @override
  Future<Paginated<AppNotification>> fetchPage(int page) =>
      ref.read(customerRepositoryProvider).notifications(params: ListParams(page: page, pageSize: PagedAsyncNotifier.pageSize));

  Future<void> markAllRead() async {
    await ref.read(customerRepositoryProvider).markNotificationsRead();
    final Paginated<AppNotification>? cur = state.valueOrNull;
    if (cur != null) {
      state = AsyncData<Paginated<AppNotification>>(
        Paginated<AppNotification>(
          items: cur.items.map((AppNotification n) => n.copyWith(read: true)).toList(),
          page: cur.page,
          pageSize: cur.pageSize,
          total: cur.total,
        ),
      );
    }
  }

  Future<void> markRead(String id) async {
    final Paginated<AppNotification>? cur = state.valueOrNull;
    if (cur != null) {
      state = AsyncData<Paginated<AppNotification>>(
        Paginated<AppNotification>(
          items: cur.items.map((AppNotification n) => n.id == id ? n.copyWith(read: true) : n).toList(),
          page: cur.page,
          pageSize: cur.pageSize,
          total: cur.total,
        ),
      );
    }
    try {
      await ref.read(customerRepositoryProvider).markNotificationsRead(<String>[id]);
    } catch (_) {
      // best-effort
    }
  }
}

final AsyncNotifierProviderFamily<NotificationsPaged, Paginated<AppNotification>, int> notificationsProvider =
    AsyncNotifierProvider.family<NotificationsPaged, Paginated<AppNotification>, int>(NotificationsPaged.new);

/// Unread count for the home bell (first page only; cheap and good enough).
final Provider<int> unreadNotificationsProvider = Provider<int>((Ref ref) {
  final Paginated<AppNotification>? p = ref.watch(notificationsProvider(0)).valueOrNull;
  if (p == null) return 0;
  return p.items.where((AppNotification n) => !n.read).length;
});

final FutureProvider<List<SupportTicket>> ticketsProvider = FutureProvider<List<SupportTicket>>((Ref ref) async {
  final List<SupportTicket> list = await ref.watch(customerRepositoryProvider).tickets();
  list.sort((SupportTicket a, SupportTicket b) {
    final DateTime da = a.updatedAt ?? a.createdAt ?? DateTime(2000);
    final DateTime db = b.updatedAt ?? b.createdAt ?? DateTime(2000);
    return db.compareTo(da);
  });
  return list;
});
