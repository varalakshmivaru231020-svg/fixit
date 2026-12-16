import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/models/models.dart';
import '../../core/providers.dart';
import '../jobs/jobs_providers.dart';

/// Dashboard data with optimistic request removal on accept / decline.
class DashboardController extends AsyncNotifier<DashboardData> {
  @override
  Future<DashboardData> build() => ref.watch(technicianRepositoryProvider).dashboard();

  Future<void> refresh() async {
    state = const AsyncValue<DashboardData>.loading().copyWithPrevious(state);
    state = await AsyncValue.guard(() => ref.read(technicianRepositoryProvider).dashboard());
  }

  /// Returns the accepted booking (null when declined). Throws on failure after rolling back.
  Future<Booking?> respond(JobRequest req, {required bool accept, String? reason}) async {
    final DashboardData? before = state.valueOrNull;
    if (before != null) {
      state = AsyncValue<DashboardData>.data(before.copyWith(newRequests: before.newRequests.where((JobRequest r) => r.id != req.id).toList()));
    }
    try {
      final Booking? booking = await ref.read(technicianRepositoryProvider).respondRequest(req.id, accept: accept, reason: reason);
      if (accept && booking != null && before != null) {
        final DashboardData current = state.valueOrNull ?? before;
        state = AsyncValue<DashboardData>.data(current.copyWith(jobsToday: <Booking>[...current.jobsToday, booking]));
        ref.invalidate(jobsListProvider);
      }
      return booking;
    } catch (e) {
      if (before != null) state = AsyncValue<DashboardData>.data(before);
      rethrow;
    }
  }

  /// Drop a request whose countdown reached zero.
  void expire(String requestId) {
    final DashboardData? d = state.valueOrNull;
    if (d == null) return;
    state = AsyncValue<DashboardData>.data(d.copyWith(newRequests: d.newRequests.where((JobRequest r) => r.id != requestId).toList()));
  }
}

final AsyncNotifierProvider<DashboardController, DashboardData> dashboardProvider =
    AsyncNotifierProvider<DashboardController, DashboardData>(DashboardController.new);
