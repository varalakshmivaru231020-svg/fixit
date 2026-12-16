import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../core/theme/app_theme.dart';
import '../features/auth/auth_controller.dart';
import '../features/location/location_tracker.dart';
import 'app_info.dart';
import 'router.dart';

class FixitPartnerApp extends ConsumerStatefulWidget {
  const FixitPartnerApp({super.key});

  @override
  ConsumerState<FixitPartnerApp> createState() => _FixitPartnerAppState();
}

class _FixitPartnerAppState extends ConsumerState<FixitPartnerApp> {
  @override
  void initState() {
    super.initState();
    // Restore the session and profile once the first frame is scheduled.
    WidgetsBinding.instance.addPostFrameCallback((_) {
      ref.read(authControllerProvider.notifier).init();
    });
  }

  @override
  Widget build(BuildContext context) {
    final GoRouter router = ref.watch(routerProvider);
    // Keep the tracker alive for the app's lifetime so it can react to job state.
    ref.watch(locationTrackerProvider);

    return MaterialApp.router(
      title: AppInfo.name,
      debugShowCheckedModeBanner: false,
      theme: FxTheme.light(),
      routerConfig: router,
      builder: (BuildContext context, Widget? child) {
        // Clamp text scaling so layouts stay usable; never below 1.0 for accessibility.
        final MediaQueryData mq = MediaQuery.of(context);
        final TextScaler scaler = mq.textScaler.clamp(minScaleFactor: 1.0, maxScaleFactor: 1.3);
        return MediaQuery(data: mq.copyWith(textScaler: scaler), child: child ?? const SizedBox.shrink());
      },
    );
  }
}
