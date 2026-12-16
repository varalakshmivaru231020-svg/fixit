import 'dart:async';

/// A push message as the app sees it, independent of the transport.
class PushMessage {
  const PushMessage({required this.title, required this.body, this.link, this.data = const <String, String>{}});

  final String title;
  final String body;
  /// Deep link such as `/bookings/abc` to open when tapped.
  final String? link;
  final Map<String, String> data;
}

/// Push-notification transport abstraction.
///
/// FCM is not wired yet (no firebase deps). To enable:
///  1. Add `firebase_core` and `firebase_messaging` to pubspec.
///  2. Run `flutterfire configure` to generate firebase_options.dart.
///  3. Implement [NotificationService] with FirebaseMessaging: request permission,
///     expose `getToken()`, map `onMessage` / `onMessageOpenedApp` into [messages]
///     and [opened], and handle the initial message on cold start.
///  4. Register the token with POST /auth/devices through AuthRepository.registerDevice.
///  5. Override [notificationServiceProvider] in bootstrap with the FCM implementation.
abstract class NotificationService {
  Future<void> init();

  /// Platform push token, or null when push is unavailable.
  Future<String?> getToken();

  /// Foreground messages.
  Stream<PushMessage> get messages;

  /// Messages the user tapped (background/terminated).
  Stream<PushMessage> get opened;

  Future<void> dispose();
}

/// Default implementation: no push. Keeps the rest of the app FCM-ready.
class NoopNotificationService implements NotificationService {
  final StreamController<PushMessage> _messages = StreamController<PushMessage>.broadcast();
  final StreamController<PushMessage> _opened = StreamController<PushMessage>.broadcast();

  @override
  Future<void> init() async {}

  @override
  Future<String?> getToken() async => null;

  @override
  Stream<PushMessage> get messages => _messages.stream;

  @override
  Stream<PushMessage> get opened => _opened.stream;

  @override
  Future<void> dispose() async {
    await _messages.close();
    await _opened.close();
  }
}
