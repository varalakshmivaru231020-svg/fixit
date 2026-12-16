import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/date_symbol_data_local.dart';

import '../core/providers/app_providers.dart';
import '../core/providers/auth_controller.dart';
import '../core/storage/app_prefs.dart';
import 'app.dart';

/// Initialises platform services, restores the session and runs the app.
Future<void> bootstrap() async {
  WidgetsFlutterBinding.ensureInitialized();
  await SystemChrome.setPreferredOrientations(<DeviceOrientation>[DeviceOrientation.portraitUp]);
  SystemChrome.setSystemUIOverlayStyle(
    const SystemUiOverlayStyle(statusBarColor: Colors.transparent, statusBarIconBrightness: Brightness.dark),
  );
  await initializeDateFormatting('en_IN');

  FlutterError.onError = (FlutterErrorDetails details) {
    FlutterError.presentError(details);
    // TODO(observability): forward to Crashlytics/Sentry once chosen.
  };

  final AppPrefs prefs = await AppPrefs.load();
  final ProviderContainer container = ProviderContainer(
    overrides: <Override>[appPrefsProvider.overrideWithValue(prefs)],
  );

  // Restore the session before the first frame so the router can redirect correctly.
  await container.read(authControllerProvider.notifier).restore();
  unawaited(container.read(notificationServiceProvider).init());

  runApp(UncontrolledProviderScope(container: container, child: const FixitApp()));
}
