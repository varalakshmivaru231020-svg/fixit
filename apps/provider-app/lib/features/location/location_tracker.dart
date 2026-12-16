import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:geolocator/geolocator.dart';

import '../../app/app_info.dart';
import '../../core/providers.dart';

enum LocationTrackingStatus { idle, tracking, permissionDenied, serviceDisabled, error }

class LocationTrackingState {
  const LocationTrackingState({required this.status, this.activeJobId, this.lastSentAt, this.lastError});

  final LocationTrackingStatus status;
  final String? activeJobId;
  final DateTime? lastSentAt;
  final String? lastError;

  static const LocationTrackingState idle = LocationTrackingState(status: LocationTrackingStatus.idle);

  LocationTrackingState copyWith({LocationTrackingStatus? status, String? activeJobId, DateTime? lastSentAt, String? lastError}) => LocationTrackingState(
        status: status ?? this.status,
        activeJobId: activeJobId ?? this.activeJobId,
        lastSentAt: lastSentAt ?? this.lastSentAt,
        lastError: lastError,
      );
}

/// Foreground-only location updates every 30s while a job is ON_THE_WAY.
/// No background mode: the timer stops when [stop] is called or the app is torn down.
class LocationTracker extends Notifier<LocationTrackingState> {
  Timer? _timer;
  bool _sending = false;

  @override
  LocationTrackingState build() {
    ref.onDispose(_cancel);
    return LocationTrackingState.idle;
  }

  /// Idempotent: calling start for the same job keeps the existing timer.
  Future<void> start(String jobId) async {
    if (state.status == LocationTrackingStatus.tracking && state.activeJobId == jobId) return;
    _cancel();

    final LocationTrackingStatus? denied = await _ensurePermission();
    if (denied != null) {
      state = LocationTrackingState(status: denied, activeJobId: jobId);
      return;
    }
    state = LocationTrackingState(status: LocationTrackingStatus.tracking, activeJobId: jobId);
    await _sendOnce();
    _timer = Timer.periodic(AppInfo.locationInterval, (_) => _sendOnce());
  }

  void stop() {
    _cancel();
    state = LocationTrackingState.idle;
  }

  /// Stops only if the tracked job is [jobId] (used when a job leaves ON_THE_WAY).
  void stopIfJob(String jobId) {
    if (state.activeJobId == jobId) stop();
  }

  void _cancel() {
    _timer?.cancel();
    _timer = null;
  }

  Future<LocationTrackingStatus?> _ensurePermission() async {
    try {
      final bool enabled = await Geolocator.isLocationServiceEnabled();
      if (!enabled) return LocationTrackingStatus.serviceDisabled;
      LocationPermission p = await Geolocator.checkPermission();
      if (p == LocationPermission.denied) p = await Geolocator.requestPermission();
      if (p == LocationPermission.denied || p == LocationPermission.deniedForever) return LocationTrackingStatus.permissionDenied;
      return null;
    } catch (_) {
      return LocationTrackingStatus.error;
    }
  }

  Future<void> _sendOnce() async {
    if (_sending || state.status != LocationTrackingStatus.tracking) return;
    _sending = true;
    try {
      final Position pos = await Geolocator.getCurrentPosition(
        locationSettings: const LocationSettings(accuracy: LocationAccuracy.high, timeLimit: Duration(seconds: 20)),
      );
      await ref.read(technicianRepositoryProvider).updateLocation(pos.latitude, pos.longitude);
      state = state.copyWith(lastSentAt: DateTime.now());
    } catch (e) {
      debugPrint('location update failed: $e');
      state = state.copyWith(lastError: e.toString());
    } finally {
      _sending = false;
    }
  }
}

final NotifierProvider<LocationTracker, LocationTrackingState> locationTrackerProvider =
    NotifierProvider<LocationTracker, LocationTrackingState>(LocationTracker.new);

/// One-shot position for status transitions (ARRIVED). Returns null when unavailable.
Future<Position?> tryGetPosition() async {
  try {
    final bool enabled = await Geolocator.isLocationServiceEnabled();
    if (!enabled) return null;
    LocationPermission p = await Geolocator.checkPermission();
    if (p == LocationPermission.denied) p = await Geolocator.requestPermission();
    if (p == LocationPermission.denied || p == LocationPermission.deniedForever) return null;
    return await Geolocator.getCurrentPosition(
      locationSettings: const LocationSettings(accuracy: LocationAccuracy.high, timeLimit: Duration(seconds: 15)),
    );
  } catch (_) {
    return null;
  }
}
