import 'package:geolocator/geolocator.dart';

class LocationResult {
  const LocationResult({this.lat, this.lng, this.error});

  final double? lat;
  final double? lng;
  final String? error;

  bool get ok => lat != null && lng != null;
}

/// Thin wrapper around geolocator with user-facing error strings.
class LocationService {
  Future<LocationResult> currentPosition() async {
    final bool enabled = await Geolocator.isLocationServiceEnabled();
    if (!enabled) return const LocationResult(error: 'Turn on location services to use your current location.');

    LocationPermission permission = await Geolocator.checkPermission();
    if (permission == LocationPermission.denied) {
      permission = await Geolocator.requestPermission();
    }
    if (permission == LocationPermission.denied) {
      return const LocationResult(error: 'Location permission was denied.');
    }
    if (permission == LocationPermission.deniedForever) {
      return const LocationResult(error: 'Location permission is blocked. Enable it in Settings.');
    }
    try {
      final Position p = await Geolocator.getCurrentPosition();
      return LocationResult(lat: p.latitude, lng: p.longitude);
    } catch (_) {
      return const LocationResult(error: 'Could not get your location. Try again.');
    }
  }
}
