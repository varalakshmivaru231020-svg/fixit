import '../utils/json.dart';

class Session {
  const Session({required this.accessToken, required this.refreshToken, required this.expiresAt});

  final String accessToken;
  final String refreshToken;
  final DateTime expiresAt;

  bool get isExpired => DateTime.now().toUtc().isAfter(expiresAt.toUtc());

  factory Session.fromJson(Json json) => Session(
        accessToken: asString(json['accessToken']),
        refreshToken: asString(json['refreshToken']),
        expiresAt: asDate(json['expiresAt']),
      );

  Json toJson() => <String, dynamic>{
        'accessToken': accessToken,
        'refreshToken': refreshToken,
        'expiresAt': isoUtc(expiresAt),
      };
}

class OtpRequest {
  const OtpRequest({required this.requestId, required this.resendAfterSeconds, required this.expiresInSeconds});
  final String requestId;
  final int resendAfterSeconds;
  final int expiresInSeconds;

  factory OtpRequest.fromJson(Json json) => OtpRequest(
        requestId: asString(json['requestId']),
        resendAfterSeconds: asInt(json['resendAfterSeconds'], 30),
        expiresInSeconds: asInt(json['expiresInSeconds'], 300),
      );
}

class OtpVerifyResult {
  const OtpVerifyResult({required this.session, required this.isNewUser});
  final Session session;
  final bool isNewUser;

  factory OtpVerifyResult.fromJson(Json json) => OtpVerifyResult(
        session: Session.fromJson(asMap(json['session'])),
        isNewUser: asBool(json['isNewUser']),
      );
}
