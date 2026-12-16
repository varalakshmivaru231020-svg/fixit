import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/models/models.dart';
import '../../../core/providers/app_providers.dart';
import '../../../core/providers/paged_notifier.dart';

/// 'upcoming' | 'past'
class BookingsPaged extends PagedAsyncNotifier<Booking, String> {
  @override
  Future<Paginated<Booking>> fetchPage(int page) => ref.read(bookingRepositoryProvider).list(
        params: ListParams(page: page, pageSize: PagedAsyncNotifier.pageSize),
        status: arg,
      );
}

final AsyncNotifierProviderFamily<BookingsPaged, Paginated<Booking>, String> bookingsProvider =
    AsyncNotifierProvider.family<BookingsPaged, Paginated<Booking>, String>(BookingsPaged.new);

final FutureProviderFamily<Booking, String> bookingProvider =
    FutureProvider.family<Booking, String>((Ref ref, String id) => ref.watch(bookingRepositoryProvider).get(id));

/// Polls technician location every 15 s while the screen is open.
final StreamProviderFamily<TechnicianLocation, String> technicianLocationProvider =
    StreamProvider.family<TechnicianLocation, String>((Ref ref, String bookingId) {
  final StreamController<TechnicianLocation> controller = StreamController<TechnicianLocation>();
  Timer? timer;
  bool disposed = false;

  Future<void> tick() async {
    if (disposed) return;
    try {
      final TechnicianLocation loc = await ref.read(bookingRepositoryProvider).technicianLocation(bookingId);
      if (!disposed) controller.add(loc);
    } catch (e, st) {
      if (!disposed) controller.addError(e, st);
    }
  }

  tick();
  timer = Timer.periodic(const Duration(seconds: 15), (_) => tick());
  ref.onDispose(() {
    disposed = true;
    timer?.cancel();
    controller.close();
  });
  return controller.stream;
});

/// Invalidate everything that shows bookings after a mutation.
void invalidateBookings(Ref ref, {String? id}) {
  ref.invalidate(bookingsProvider);
  if (id != null) ref.invalidate(bookingProvider(id));
}
