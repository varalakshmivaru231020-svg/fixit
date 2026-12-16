import 'dart:async';
import 'dart:math';

import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';

import '../models/session.dart';
import '../utils/json.dart';

/// Normalised API failure. Mirrors HttpError in packages/api-client/src/http.ts.
class ApiException implements Exception {
  const ApiException({required this.status, required this.code, required this.message, this.details});

  /// HTTP status; 0 for network failures, -1 for client-side parsing errors.
  final int status;
  final String code;
  final String message;
  final Map<String, List<String>>? details;

  bool get isUnauthorized => status == 401;
  bool get isForbidden => status == 403;
  bool get isNotFound => status == 404;
  bool get isValidation => status == 422;
  bool get isConflict => status == 409;
  bool get isNetwork => status == 0;
  bool get isServer => status >= 500;

  /// First validation message for a given field, if the server sent one.
  String? fieldError(String field) {
    final List<String>? list = details?[field];
    return (list == null || list.isEmpty) ? null : list.first;
  }

  /// Short, user-facing copy.
  String get userMessage {
    if (isNetwork) return 'You appear to be offline. Check your connection and try again.';
    if (isServer) return 'Something went wrong on our side. Please try again in a moment.';
    if (isUnauthorized) return 'Your session has expired. Please sign in again.';
    return message.isNotEmpty ? message : 'Something went wrong. Please try again.';
  }

  static ApiException from(Object error) {
    if (error is ApiException) return error;
    if (error is DioException) return _fromDio(error);
    return ApiException(status: -1, code: 'UNKNOWN', message: error.toString());
  }

  static ApiException _fromDio(DioException e) {
    final Response<dynamic>? res = e.response;
    if (res == null) {
      final bool timeout = e.type == DioExceptionType.connectionTimeout ||
          e.type == DioExceptionType.receiveTimeout ||
          e.type == DioExceptionType.sendTimeout;
      return ApiException(status: 0, code: timeout ? 'TIMEOUT' : 'NETWORK', message: timeout ? 'The request timed out.' : 'Network error');
    }
    final Json body = asMap(res.data);
    Map<String, List<String>>? details;
    if (body['details'] is Map) {
      details = <String, List<String>>{};
      (body['details'] as Map).forEach((dynamic k, dynamic v) {
        details![k.toString()] = asStringList(v);
      });
    }
    return ApiException(
      status: res.statusCode ?? -1,
      code: asString(body['code'], 'HTTP_${res.statusCode}'),
      message: asString(body['message'], 'Request failed with ${res.statusCode}'),
      details: details,
    );
  }

  @override
  String toString() => 'ApiException($status $code: $message)';
}

/// Abstraction over where the session lives so the client can be tested without secure storage.
abstract class SessionStore {
  Future<Session?> read();
  Future<void> write(Session session);
  Future<void> clear();
}

/// Dio wrapper implementing the FixiT REST contract conventions:
/// bearer auth, single-flight refresh on 401, Idempotency-Key on idempotent POSTs,
/// and ApiException normalisation. Base path: /api/v1.
class ApiClient {
  ApiClient({
    required String baseUrl,
    required SessionStore sessionStore,
    required this.onUnauthorized,
    Dio? dio,
  })  : _store = sessionStore,
        _dio = dio ?? Dio() {
    _dio.options
      ..baseUrl = baseUrl.endsWith('/') ? baseUrl.substring(0, baseUrl.length - 1) : baseUrl
      ..connectTimeout = const Duration(seconds: 15)
      ..receiveTimeout = const Duration(seconds: 30)
      ..sendTimeout = const Duration(seconds: 60)
      ..headers = <String, dynamic>{'Accept': 'application/json'}
      ..validateStatus = (int? s) => s != null && s >= 200 && s < 300;

    _refreshDio = Dio(BaseOptions(baseUrl: _dio.options.baseUrl, connectTimeout: const Duration(seconds: 15), receiveTimeout: const Duration(seconds: 15)));

    _dio.interceptors.add(InterceptorsWrapper(onRequest: _onRequest, onError: _onError));
  }

  final Dio _dio;
  late final Dio _refreshDio;
  final SessionStore _store;
  final VoidCallback onUnauthorized;

  Session? _session;
  Future<Session?>? _refreshing;
  final Random _rng = Random.secure();

  Session? get session => _session;

  Future<void> loadSession() async {
    _session = await _store.read();
  }

  Future<void> setSession(Session? s) async {
    _session = s;
    if (s == null) {
      await _store.clear();
    } else {
      await _store.write(s);
    }
  }

  /* ---------- interceptors ---------- */

  void _onRequest(RequestOptions options, RequestInterceptorHandler handler) {
    final String? token = _session?.accessToken;
    if (token != null && token.isNotEmpty && !options.headers.containsKey('Authorization')) {
      options.headers['Authorization'] = 'Bearer $token';
    }
    if (options.extra['idempotent'] == true && !options.headers.containsKey('Idempotency-Key')) {
      options.headers['Idempotency-Key'] = _newIdempotencyKey();
    }
    handler.next(options);
  }

  Future<void> _onError(DioException err, ErrorInterceptorHandler handler) async {
    final RequestOptions opts = err.requestOptions;
    final bool is401 = err.response?.statusCode == 401;
    final bool retried = opts.extra['retried'] == true;
    final bool isAuthPath = opts.path.startsWith('/auth/');

    if (is401 && !retried && !isAuthPath && _session != null) {
      final Session? next = await _refreshSession();
      if (next != null) {
        opts.extra['retried'] = true;
        opts.headers['Authorization'] = 'Bearer ${next.accessToken}';
        try {
          final Response<dynamic> res = await _dio.fetch<dynamic>(opts);
          handler.resolve(res);
          return;
        } on DioException catch (e) {
          handler.next(e);
          return;
        }
      }
      await setSession(null);
      onUnauthorized();
    }
    handler.next(err);
  }

  Future<Session?> _refreshSession() {
    final Future<Session?>? inFlight = _refreshing;
    if (inFlight != null) return inFlight;
    final Future<Session?> f = _doRefresh().whenComplete(() => _refreshing = null);
    _refreshing = f;
    return f;
  }

  Future<Session?> _doRefresh() async {
    final String? refreshToken = _session?.refreshToken;
    if (refreshToken == null || refreshToken.isEmpty) return null;
    try {
      final Response<dynamic> res = await _refreshDio.post<dynamic>('/auth/refresh', data: <String, dynamic>{'refreshToken': refreshToken});
      final Session s = Session.fromJson(asMap(res.data));
      if (s.accessToken.isEmpty) return null;
      await setSession(s);
      return s;
    } catch (_) {
      return null;
    }
  }

  String _newIdempotencyKey() {
    const String chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
    final String rand = List<String>.generate(16, (int _) => chars[_rng.nextInt(chars.length)]).join();
    return '${DateTime.now().toUtc().microsecondsSinceEpoch.toRadixString(36)}-$rand';
  }

  /* ---------- verbs ---------- */

  Map<String, dynamic>? _cleanQuery(Map<String, dynamic>? q) {
    if (q == null) return null;
    final Map<String, dynamic> out = <String, dynamic>{};
    q.forEach((String k, dynamic v) {
      if (v == null) return;
      if (v is String && v.isEmpty) return;
      out[k] = v is bool ? v.toString() : v;
    });
    return out;
  }

  Future<dynamic> get(String path, {Map<String, dynamic>? query, CancelToken? cancelToken}) =>
      _run(() => _dio.get<dynamic>(path, queryParameters: _cleanQuery(query), cancelToken: cancelToken));

  Future<dynamic> post(String path, {Object? body, bool idempotent = false, CancelToken? cancelToken}) => _run(() => _dio.post<dynamic>(
        path,
        data: body,
        options: Options(extra: <String, dynamic>{'idempotent': idempotent}),
        cancelToken: cancelToken,
      ));

  Future<dynamic> put(String path, {Object? body}) => _run(() => _dio.put<dynamic>(path, data: body));

  Future<dynamic> patch(String path, {Object? body}) => _run(() => _dio.patch<dynamic>(path, data: body));

  Future<dynamic> delete(String path) => _run(() => _dio.delete<dynamic>(path));

  Future<dynamic> upload(String path, FormData form, {void Function(int sent, int total)? onProgress}) =>
      _run(() => _dio.post<dynamic>(path, data: form, onSendProgress: onProgress));

  Future<dynamic> _run(Future<Response<dynamic>> Function() call) async {
    try {
      final Response<dynamic> res = await call();
      if (res.statusCode == 204) return null;
      final dynamic data = res.data;
      if (data is String && data.isEmpty) return null;
      return data;
    } on DioException catch (e) {
      throw ApiException.from(e);
    }
  }
}
