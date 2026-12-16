import 'dart:async';
import 'dart:math';

import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';

import '../models/common.dart';
import '../models/json.dart';
import '../models/session.dart';
import '../storage/token_storage.dart';
import 'api_exception.dart';

export 'api_exception.dart';

/// Base URL comes from `--dart-define=API_BASE_URL=...`.
/// Default targets the Android emulator's host loopback.
const String kApiBaseUrl = String.fromEnvironment(
  'API_BASE_URL',
  defaultValue: 'http://10.0.2.2:3000/api/v1',
);

/// Marker in `RequestOptions.extra` that asks for an Idempotency-Key header.
const String kIdempotentExtra = 'idempotent';
const String _retriedExtra = 'fixit.retried';

typedef UnauthorizedCallback = FutureOr<void> Function();

/// Dio wrapper implementing the api-client/http.ts behaviour:
/// bearer auth, single-flight refresh on 401, Idempotency-Key on flagged requests,
/// and ApiError -> [ApiException] mapping.
class ApiClient {
  ApiClient({
    required TokenStorage tokens,
    String baseUrl = kApiBaseUrl,
    Dio? dio,
    this.onUnauthorized,
  })  : _tokens = tokens,
        _dio = dio ??
            Dio(
              BaseOptions(
                baseUrl: baseUrl,
                connectTimeout: const Duration(seconds: 15),
                receiveTimeout: const Duration(seconds: 30),
                sendTimeout: const Duration(seconds: 30),
                headers: <String, dynamic>{'Accept': 'application/json'},
                responseType: ResponseType.json,
              ),
            ) {
    _dio.interceptors.add(
      QueuedInterceptorsWrapper(onRequest: _onRequest, onError: _onError),
    );
    if (kDebugMode) {
      _dio.interceptors.add(LogInterceptor(requestBody: false, responseBody: false, logPrint: (Object o) => debugPrint(o.toString())));
    }
  }

  final Dio _dio;
  final TokenStorage _tokens;
  UnauthorizedCallback? onUnauthorized;
  Future<String?>? _refreshing;
  final Random _random = Random.secure();

  Dio get raw => _dio;

  Future<void> _onRequest(RequestOptions options, RequestInterceptorHandler handler) async {
    final Session? s = await _tokens.read();
    if (s != null && s.accessToken.isNotEmpty) {
      options.headers['Authorization'] = 'Bearer ${s.accessToken}';
    }
    if (options.extra[kIdempotentExtra] == true && !options.headers.containsKey('Idempotency-Key')) {
      options.headers['Idempotency-Key'] = _newIdempotencyKey();
    }
    handler.next(options);
  }

  Future<void> _onError(DioException err, ErrorInterceptorHandler handler) async {
    final int? status = err.response?.statusCode;
    final bool retried = err.requestOptions.extra[_retriedExtra] == true;
    if (status == 401 && !retried && err.requestOptions.path != '/auth/refresh') {
      final String? next = await _refreshToken();
      if (next != null) {
        final RequestOptions opts = err.requestOptions;
        opts.headers['Authorization'] = 'Bearer $next';
        opts.extra[_retriedExtra] = true;
        try {
          final Response<dynamic> res = await _dio.fetch<dynamic>(opts);
          handler.resolve(res);
          return;
        } on DioException catch (e) {
          handler.reject(e);
          return;
        }
      }
      await _tokens.clear();
      await onUnauthorized?.call();
    }
    handler.next(err);
  }

  /// Single-flight refresh. Returns the new access token or null (signed out).
  Future<String?> _refreshToken() {
    _refreshing ??= _doRefresh().whenComplete(() => _refreshing = null);
    return _refreshing!;
  }

  Future<String?> _doRefresh() async {
    final Session? current = await _tokens.read();
    if (current == null || current.refreshToken.isEmpty) return null;
    try {
      final Response<dynamic> res = await _dio.post<dynamic>(
        '/auth/refresh',
        data: <String, dynamic>{'refreshToken': current.refreshToken},
        options: Options(headers: <String, dynamic>{'Authorization': null}, extra: <String, dynamic>{_retriedExtra: true}),
      );
      final Session next = Session.fromJson(asJson(res.data));
      if (next.accessToken.isEmpty) return null;
      await _tokens.write(next);
      return next.accessToken;
    } catch (_) {
      return null;
    }
  }

  String _newIdempotencyKey() {
    const String chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
    final String rand = List<String>.generate(16, (_) => chars[_random.nextInt(chars.length)]).join();
    return '${DateTime.now().millisecondsSinceEpoch.toRadixString(36)}-$rand';
  }

  // ---------------------------------------------------------------- requests

  Future<T> get<T>(String path, {Map<String, dynamic>? query, required T Function(dynamic) decode}) =>
      _send<T>('GET', path, query: query, decode: decode);

  Future<T> post<T>(String path, {Object? body, Map<String, dynamic>? query, bool idempotent = false, required T Function(dynamic) decode}) =>
      _send<T>('POST', path, body: body, query: query, idempotent: idempotent, decode: decode);

  Future<T> patch<T>(String path, {Object? body, required T Function(dynamic) decode}) =>
      _send<T>('PATCH', path, body: body, decode: decode);

  Future<T> put<T>(String path, {Object? body, required T Function(dynamic) decode}) =>
      _send<T>('PUT', path, body: body, decode: decode);

  Future<T> delete<T>(String path, {Map<String, dynamic>? query, required T Function(dynamic) decode}) =>
      _send<T>('DELETE', path, query: query, decode: decode);

  Future<T> _send<T>(
    String method,
    String path, {
    Object? body,
    Map<String, dynamic>? query,
    bool idempotent = false,
    required T Function(dynamic) decode,
  }) async {
    final Map<String, dynamic>? q = query == null ? null : _cleanQuery(query);
    try {
      final Response<dynamic> res = await _dio.request<dynamic>(
        path,
        data: body,
        queryParameters: q,
        options: Options(method: method, extra: <String, dynamic>{kIdempotentExtra: idempotent}),
      );
      return decode(res.data);
    } on DioException catch (e) {
      throw mapDioError(e);
    }
  }

  static Map<String, dynamic> _cleanQuery(Map<String, dynamic> query) {
    final Map<String, dynamic> out = <String, dynamic>{};
    query.forEach((String k, dynamic v) {
      if (v == null) return;
      if (v is String && v.isEmpty) return;
      out[k] = v is bool || v is num ? v.toString() : v;
    });
    return out;
  }

  static ApiException mapDioError(DioException e) {
    final Response<dynamic>? res = e.response;
    if (res == null) {
      final bool network = e.type == DioExceptionType.connectionError ||
          e.type == DioExceptionType.connectionTimeout ||
          e.type == DioExceptionType.receiveTimeout ||
          e.type == DioExceptionType.sendTimeout ||
          e.type == DioExceptionType.unknown;
      return ApiException(status: 0, message: network ? null : e.message);
    }
    ApiErrorBody? body;
    final dynamic data = res.data;
    if (data is Map) {
      body = ApiErrorBody.fromJson(Map<String, dynamic>.from(data));
    }
    return ApiException(status: res.statusCode ?? 0, body: body);
  }
}

// ----------------------------------------------------------------- decoders

/// Decoder helpers so repositories stay one line per endpoint.
T decodeObject<T>(dynamic data, T Function(Json) fromJson) => fromJson(asJson(data));

List<T> decodeList<T>(dynamic data, T Function(Json) fromJson) => asList<T>(data, fromJson);

Paginated<T> decodePaginated<T>(dynamic data, T Function(Json) fromJson) => Paginated<T>.fromJson(asJson(data), fromJson);

void decodeVoid(dynamic _) {}
