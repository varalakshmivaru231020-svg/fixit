import '../models/models.dart';
import '../network/api_client.dart';
import '../utils/json.dart';

/// Mirrors endpoints.ts `auth.*` for the TECHNICIAN audience.
class AuthRepository {
  const AuthRepository(this._api);
  final ApiClient _api;

  Future<OtpRequest> requestOtp(String phone) async {
    final dynamic res = await _api.post('/auth/otp/request', body: <String, dynamic>{'phone': phone, 'audience': 'TECHNICIAN'});
    return OtpRequest.fromJson(asMap(res));
  }

  Future<OtpVerifyResult> verifyOtp(String requestId, String otp) async {
    final dynamic res = await _api.post('/auth/otp/verify', body: <String, dynamic>{'requestId': requestId, 'otp': otp});
    return OtpVerifyResult.fromJson(asMap(res));
  }

  Future<Session> refresh(String refreshToken) async {
    final dynamic res = await _api.post('/auth/refresh', body: <String, dynamic>{'refreshToken': refreshToken});
    return Session.fromJson(asMap(res));
  }

  Future<void> logout() => _api.post('/auth/logout');

  /// /auth/me returns a Technician for a technician session.
  Future<Technician> me() async {
    final dynamic res = await _api.get('/auth/me');
    return Technician.fromJson(asMap(res));
  }

  Future<void> registerDevice(String fcmToken, String platform) =>
      _api.post('/auth/devices', body: <String, dynamic>{'fcmToken': fcmToken, 'platform': platform});
}
