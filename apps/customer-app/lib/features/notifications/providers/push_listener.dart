import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/app_providers.dart';
import '../../../core/providers/auth_controller.dart';
import '../../../core/services/notification_service.dart';
import '../../../app/router.dart';

/// Wires the [NotificationService] into the app: registers the device token after
/// sign-in and deep-links when a push is opened. No-op until FCM is implemented.
final Provider<void> pushListenerProvider = Provider<void>((Ref ref) {
  final NotificationService service = ref.watch(notificationServiceProvider);

  final StreamSubscription<PushMessage> opened = service.opened.listen((PushMessage m) {
    final String? link = m.link;
    if (link != null && link.isNotEmpty) {
      ref.read(routerProvider).push(link);
    }
  });

  ref.listen<AuthState>(authControllerProvider, (AuthState? prev, AuthState next) async {
    if (next.status == AuthStatus.signedIn && prev?.status != AuthStatus.signedIn) {
      final String? token = await service.getToken();
      if (token == null) return;
      try {
        await ref.read(authRepositoryProvider).registerDevice(token, defaultTargetPlatform == TargetPlatform.iOS ? 'IOS' : 'ANDROID');
      } catch (_) {
        // Device registration is best-effort.
      }
    }
  });

  ref.onDispose(opened.cancel);
});
