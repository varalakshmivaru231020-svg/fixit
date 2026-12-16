import '../models/common.dart';

/// Normalised error thrown by [ApiClient]. Mirrors HttpError in api-client/http.ts.
class ApiException implements Exception {
  const ApiException({required this.status, this.body, String? message}) : _message = message;

  /// HTTP status; 0 for network/timeout failures.
  final int status;
  final ApiErrorBody? body;
  final String? _message;

  String get message => _message ?? body?.message ?? _defaultMessage;
  String get code => body?.code ?? (isNetwork ? 'NETWORK' : 'HTTP_$status');

  bool get isUnauthorized => status == 401;
  bool get isForbidden => status == 403;
  bool get isNotFound => status == 404;
  bool get isConflict => status == 409;
  bool get isValidation => status == 422 || status == 400;
  bool get isNetwork => status == 0;
  bool get isServer => status >= 500;

  String? fieldError(String field) => body?.fieldError(field);

  String get _defaultMessage {
    if (isNetwork) return 'No internet connection. Check your network and try again.';
    if (isUnauthorized) return 'Your session has expired. Please sign in again.';
    if (isNotFound) return 'We could not find what you were looking for.';
    if (isServer) return 'Something went wrong on our side. Please try again.';
    return 'Request failed. Please try again.';
  }

  @override
  String toString() => 'ApiException($status, $code): $message';
}

/// Human message for any error surfaced in the UI.
String errorMessage(Object? error) {
  if (error is ApiException) return error.message;
  return 'Something went wrong. Please try again.';
}
