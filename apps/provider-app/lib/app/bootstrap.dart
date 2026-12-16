import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../core/network/api_client.dart';
import '../core/providers.dart';
import '../core/storage/token_storage.dart';
import '../features/auth/auth_controller.dart';
import 'app.dart';
import 'app_info.dart';

/// Wires storage, the API client and Riverpod, then runs the app.
Future<void> bootstrap() async {
  WidgetsFlutterBinding.ensureInitialized();
  await SystemChrome.setPreferredOrientations(<DeviceOrientation>[DeviceOrientation.portraitUp]);
  SystemChrome.setSystemUIOverlayStyle(const SystemUiOverlayStyle(statusBarColor: Colors.transparent, statusBarIconBrightness: Brightness.dark));

  final SecureSessionStore store = SecureSessionStore();
  late final ProviderContainer container;

  final ApiClient api = ApiClient(
    baseUrl: AppInfo.apiBaseUrl,
    sessionStore: store,
    onUnauthorized: () => container.read(authControllerProvider.notifier).onSessionLost(),
  );
  await api.loadSession();

  container = ProviderContainer(overrides: <Override>[apiClientProvider.overrideWithValue(api)]);

  runApp(UncontrolledProviderScope(container: container, child: const FixitPartnerApp()));
}
