import '../models/models.dart';
import '../network/api_client.dart';
import '../storage/token_storage.dart';

class AuthRepository {
  AuthRepository(this._api, this._tokens);

  final ApiClient _api;
  final TokenStorage _tokens;

  /// POST /auth/otp/request
  Future<OtpRequest> requestOtp(String phone) => _api.post<OtpRequest>(
        '/auth/otp/request',
        body: <String, dynamic>{'phone': phone, 'audience': 'CUSTOMER'},
        decode: (dynamic d) => decodeObject(d, OtpRequest.fromJson),
      );

  /// POST /auth/otp/verify — persists the session on success.
  Future<OtpVerifyResult> verifyOtp(String requestId, String otp) async {
    final OtpVerifyResult result = await _api.post<OtpVerifyResult>(
      '/auth/otp/verify',
      body: <String, dynamic>{'requestId': requestId, 'otp': otp},
      decode: (dynamic d) => decodeObject(d, OtpVerifyResult.fromJson),
    );
    await _tokens.write(result.session);
    return result;
  }

  /// POST /auth/refresh
  Future<Session> refresh(String refreshToken) => _api.post<Session>(
        '/auth/refresh',
        body: <String, dynamic>{'refreshToken': refreshToken},
        decode: (dynamic d) => decodeObject(d, Session.fromJson),
      );

  /// POST /auth/logout — always clears local tokens, even if the server call fails.
  Future<void> logout() async {
    try {
      await _api.post<void>('/auth/logout', decode: decodeVoid);
    } catch (_) {
      // Local sign-out must still succeed offline.
    } finally {
      await _tokens.clear();
    }
  }

  /// GET /auth/me
  Future<Customer> me() => _api.get<Customer>('/auth/me', decode: (dynamic d) => decodeObject(d, Customer.fromJson));

  /// POST /auth/devices
  Future<void> registerDevice(String fcmToken, String platform) => _api.post<void>(
        '/auth/devices',
        body: <String, dynamic>{'fcmToken': fcmToken, 'platform': platform},
        decode: decodeVoid,
      );

  Future<Session?> storedSession() => _tokens.read();
}
