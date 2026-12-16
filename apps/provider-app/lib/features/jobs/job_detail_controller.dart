import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:geolocator/geolocator.dart';

import '../../core/models/models.dart';
import '../../core/providers.dart';
import '../../core/repositories/technician_repository.dart';
import '../dashboard/dashboard_controller.dart';
import '../location/location_tracker.dart';
import 'jobs_providers.dart';

/// Owns one job's detail and all its mutations. Every mutation updates the cached booking,
/// mirrors it into the job lists and refreshes the dashboard.
class JobDetailController extends FamilyAsyncNotifier<JobDetail, String> {
  TechnicianRepository get _repo => ref.read(technicianRepositoryProvider);

  @override
  Future<JobDetail> build(String arg) async {
    final JobDetail d = await ref.watch(technicianRepositoryProvider).job(arg);
    _syncTracker(d.booking);
    return d;
  }

  Future<void> refresh() async {
    state = const AsyncValue<JobDetail>.loading().copyWithPrevious(state);
    state = await AsyncValue.guard(() => _repo.job(arg));
    final JobDetail? d = state.valueOrNull;
    if (d != null) _syncTracker(d.booking);
  }

  void _syncTracker(Booking b) {
    final LocationTracker tracker = ref.read(locationTrackerProvider.notifier);
    if (b.status == BookingStatus.onTheWay) {
      tracker.start(b.id);
    } else {
      tracker.stopIfJob(b.id);
    }
  }

  void _apply(Booking b, {List<ChecklistItem>? checklist}) {
    final JobDetail? d = state.valueOrNull;
    state = AsyncValue<JobDetail>.data(d == null ? JobDetail(booking: b, checklist: checklist ?? const <ChecklistItem>[]) : d.copyWith(booking: b, checklist: checklist));
    for (final JobsTab tab in JobsTab.values) {
      ref.read(jobsListProvider(tab).notifier).upsert(b);
    }
    ref.invalidate(dashboardProvider);
    _syncTracker(b);
  }

  Future<void> startTravelling() async {
    final Position? p = await tryGetPosition();
    final Booking b = await _repo.updateStatus(arg, BookingStatus.onTheWay, lat: p?.latitude, lng: p?.longitude);
    _apply(b);
  }

  Future<void> markArrived() async {
    final Position? p = await tryGetPosition();
    final Booking b = await _repo.updateStatus(arg, BookingStatus.arrived, lat: p?.latitude, lng: p?.longitude);
    _apply(b);
  }

  Future<void> verifyStartOtp(String otp) async {
    final Booking b = await _repo.verifyStartOtp(arg, otp);
    _apply(b);
  }

  /// Optimistic toggle with rollback.
  Future<void> toggleChecklist(ChecklistItem item, bool done) async {
    final JobDetail? d = state.valueOrNull;
    if (d == null) return;
    final List<ChecklistItem> optimistic = d.checklist.map((ChecklistItem c) => c.id == item.id ? c.copyWith(done: done) : c).toList();
    state = AsyncValue<JobDetail>.data(d.copyWith(checklist: optimistic));
    try {
      final List<ChecklistItem> saved = await _repo.checklist(arg, optimistic);
      final JobDetail? now = state.valueOrNull;
      if (now != null) state = AsyncValue<JobDetail>.data(now.copyWith(checklist: saved.isEmpty ? optimistic : saved));
    } catch (e) {
      state = AsyncValue<JobDetail>.data(d);
      rethrow;
    }
  }

  Future<void> uploadPhoto(String phase, String path, String name) async {
    final String url = await _repo.uploadPhoto(arg, phase, path, name);
    final JobDetail? d = state.valueOrNull;
    if (d == null) return;
    final JobPhotos photos = d.booking.photos ?? JobPhotos.empty;
    final JobPhotos next = phase == 'before' ? photos.copyWith(before: <String>[...photos.before, url]) : photos.copyWith(after: <String>[...photos.after, url]);
    state = AsyncValue<JobDetail>.data(d.copyWith(booking: d.booking.copyWith(photos: next)));
  }

  Future<void> addExtraWork(List<ExtraWorkItem> items) async {
    final Booking b = await _repo.addExtraWork(arg, items);
    _apply(b);
  }

  Future<void> complete() async {
    final Booking b = await _repo.updateStatus(arg, BookingStatus.completed);
    _apply(b);
  }

  Future<void> collectPayment(CollectionMethod method, {String? reference}) async {
    final Booking b = await _repo.collectPayment(arg, method, reference: reference);
    _apply(b);
  }

  Future<void> reportIssue(String reason, String description) => _repo.reportIssue(arg, reason, description);
}

final AsyncNotifierProviderFamily<JobDetailController, JobDetail, String> jobDetailProvider =
    AsyncNotifierProvider.family<JobDetailController, JobDetail, String>(JobDetailController.new);
