import 'dart:convert';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';

import '../models/session.dart';

/// Persists the auth session in the platform keychain/keystore.
class TokenStorage {
  TokenStorage([FlutterSecureStorage? storage])
      : _storage = storage ??
            const FlutterSecureStorage(
              aOptions: AndroidOptions(encryptedSharedPreferences: true),
              iOptions: IOSOptions(accessibility: KeychainAccessibility.first_unlock_this_device),
            );

  static const String _key = 'fixit.session';
  final FlutterSecureStorage _storage;
  Session? _cached;

  Session? get current => _cached;

  Future<Session?> read() async {
    if (_cached != null) return _cached;
    final String? raw = await _storage.read(key: _key);
    if (raw == null || raw.isEmpty) return null;
    try {
      _cached = Session.fromJson(Map<String, dynamic>.from(jsonDecode(raw) as Map<dynamic, dynamic>));
    } catch (_) {
      await _storage.delete(key: _key);
      _cached = null;
    }
    return _cached;
  }

  Future<void> write(Session session) async {
    _cached = session;
    await _storage.write(key: _key, value: jsonEncode(session.toJson()));
  }

  Future<void> clear() async {
    _cached = null;
    await _storage.delete(key: _key);
  }
}
