import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../core/theme/tokens.dart';
import '../core/widgets/widgets.dart';
import '../features/auth/auth_controller.dart';
import '../features/auth/otp_screen.dart';
import '../features/auth/phone_screen.dart';
import '../features/dashboard/dashboard_screen.dart';
import '../features/earnings/earnings_screen.dart';
import '../features/earnings/ledger_screen.dart';
import '../features/earnings/payouts_screen.dart';
import '../features/jobs/job_detail_screen.dart';
import '../features/jobs/jobs_screen.dart';
import '../features/jobs/report_issue_screen.dart';
import '../features/kyc/kyc_status_screen.dart';
import '../features/kyc/kyc_upload_screen.dart';
import '../features/onboarding/onboarding_screen.dart';
import '../features/profile/bank_screen.dart';
import '../features/profile/edit_profile_screen.dart';
import '../features/profile/notifications_screen.dart';
import '../features/profile/profile_screen.dart';
import '../features/profile/reviews_screen.dart';
import '../features/profile/skills_screen.dart';
import '../features/registration/registration_screen.dart';

/// Route paths. Keep deep links stable.
class Routes {
  Routes._();
  static const String splash = '/splash';
  static const String welcome = '/welcome';
  static const String auth = '/auth';
  static const String otp = '/auth/otp';
  static const String register = '/register';
  static const String kyc = '/kyc';
  static const String kycStatus = '/kyc/status';
  static const String home = '/home';
  static const String jobs = '/jobs';
  static String job(String id) => '/jobs/$id';
  static String reportIssue(String id) => '/jobs/$id/report';
  static const String earnings = '/earnings';
  static const String payouts = '/earnings/payouts';
  static const String ledger = '/earnings/ledger';
  static const String profile = '/profile';
  static const String editProfile = '/profile/edit';
  static const String skills = '/profile/skills';
  static const String bank = '/profile/bank';
  static const String reviews = '/profile/reviews';
  static const String notifications = '/profile/notifications';
}

final GlobalKey<NavigatorState> _rootKey = GlobalKey<NavigatorState>(debugLabel: 'root');

final Provider<GoRouter> routerProvider = Provider<GoRouter>((Ref ref) {
  final ValueNotifier<int> refresh = ValueNotifier<int>(0);
  ref.listen<AuthState>(authControllerProvider, (AuthState? _, AuthState __) => refresh.value++);
  ref.onDispose(refresh.dispose);

  return GoRouter(
    navigatorKey: _rootKey,
    initialLocation: Routes.splash,
    refreshListenable: refresh,
    debugLogDiagnostics: false,
    redirect: (BuildContext context, GoRouterState state) => _redirect(ref.read(authControllerProvider), state.matchedLocation),
    routes: <RouteBase>[
      GoRoute(path: Routes.splash, builder: (BuildContext c, GoRouterState s) => const _SplashScreen()),
      GoRoute(path: Routes.welcome, builder: (BuildContext c, GoRouterState s) => const OnboardingScreen()),
      GoRoute(
        path: Routes.auth,
        builder: (BuildContext c, GoRouterState s) => const PhoneScreen(),
        routes: <RouteBase>[
          GoRoute(
            path: 'otp',
            builder: (BuildContext c, GoRouterState s) {
              final Object? extra = s.extra;
              if (extra is OtpScreenArgs) return OtpScreen(args: extra);
              return const PhoneScreen();
            },
          ),
        ],
      ),
      GoRoute(path: Routes.register, builder: (BuildContext c, GoRouterState s) => const RegistrationScreen()),
      GoRoute(
        path: Routes.kyc,
        builder: (BuildContext c, GoRouterState s) => const KycUploadScreen(),
        routes: <RouteBase>[
          GoRoute(path: 'status', builder: (BuildContext c, GoRouterState s) => const KycStatusScreen()),
        ],
      ),
      StatefulShellRoute.indexedStack(
        builder: (BuildContext context, GoRouterState state, StatefulNavigationShell shell) => _ShellScaffold(shell: shell),
        branches: <StatefulShellBranch>[
          StatefulShellBranch(routes: <RouteBase>[
            GoRoute(path: Routes.home, builder: (BuildContext c, GoRouterState s) => const DashboardScreen()),
          ]),
          StatefulShellBranch(routes: <RouteBase>[
            GoRoute(
              path: Routes.jobs,
              builder: (BuildContext c, GoRouterState s) => JobsScreen(initialTab: s.uri.queryParameters['tab']),
              routes: <RouteBase>[
                GoRoute(
                  path: ':id',
                  parentNavigatorKey: _rootKey,
                  builder: (BuildContext c, GoRouterState s) => JobDetailScreen(jobId: s.pathParameters['id'] ?? ''),
                  routes: <RouteBase>[
                    GoRoute(
                      path: 'report',
                      parentNavigatorKey: _rootKey,
                      builder: (BuildContext c, GoRouterState s) => ReportIssueScreen(jobId: s.pathParameters['id'] ?? ''),
                    ),
                  ],
                ),
              ],
            ),
          ]),
          StatefulShellBranch(routes: <RouteBase>[
            GoRoute(
              path: Routes.earnings,
              builder: (BuildContext c, GoRouterState s) => const EarningsScreen(),
              routes: <RouteBase>[
                GoRoute(path: 'payouts', parentNavigatorKey: _rootKey, builder: (BuildContext c, GoRouterState s) => const PayoutsScreen()),
                GoRoute(path: 'ledger', parentNavigatorKey: _rootKey, builder: (BuildContext c, GoRouterState s) => const LedgerScreen()),
              ],
            ),
          ]),
          StatefulShellBranch(routes: <RouteBase>[
            GoRoute(
              path: Routes.profile,
              builder: (BuildContext c, GoRouterState s) => const ProfileScreen(),
              routes: <RouteBase>[
                GoRoute(path: 'edit', parentNavigatorKey: _rootKey, builder: (BuildContext c, GoRouterState s) => const EditProfileScreen()),
                GoRoute(path: 'skills', parentNavigatorKey: _rootKey, builder: (BuildContext c, GoRouterState s) => const SkillsScreen()),
                GoRoute(path: 'bank', parentNavigatorKey: _rootKey, builder: (BuildContext c, GoRouterState s) => const BankScreen()),
                GoRoute(path: 'reviews', parentNavigatorKey: _rootKey, builder: (BuildContext c, GoRouterState s) => const ReviewsScreen()),
                GoRoute(path: 'notifications', parentNavigatorKey: _rootKey, builder: (BuildContext c, GoRouterState s) => const NotificationsScreen()),
              ],
            ),
          ]),
        ],
      ),
    ],
    errorBuilder: (BuildContext context, GoRouterState state) => Scaffold(
      appBar: AppBar(title: const Text('Page not found')),
      body: FxEmptyState(
        icon: LucideIcons.compass,
        title: 'We could not find that page',
        message: 'The link may be out of date.',
        actionLabel: 'Go to home',
        onAction: () => context.go(Routes.home),
      ),
    ),
  );
});

/// Gate order: session -> registration -> KYC approval -> app.
String? _redirect(AuthState auth, String location) {
  const Set<String> publicRoutes = <String>{Routes.welcome, Routes.auth, Routes.otp};
  final bool onSplash = location == Routes.splash;

  switch (auth.status) {
    case AuthStatus.unknown:
      return onSplash ? null : Routes.splash;
    case AuthStatus.unauthenticated:
      return publicRoutes.contains(location) ? null : Routes.welcome;
    case AuthStatus.authenticated:
      if (auth.profileError != null && auth.technician == null) {
        return onSplash ? null : Routes.splash;
      }
      if (!auth.isRegistered) {
        return location == Routes.register ? null : Routes.register;
      }
      if (!auth.isKycApproved) {
        final String target = auth.needsKycUpload ? Routes.kyc : Routes.kycStatus;
        return (location == Routes.kyc || location == Routes.kycStatus) ? null : target;
      }
      if (onSplash || publicRoutes.contains(location) || location == Routes.register || location == Routes.kyc || location == Routes.kycStatus) {
        return Routes.home;
      }
      return null;
  }
}

class _SplashScreen extends ConsumerWidget {
  const _SplashScreen();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final AuthState auth = ref.watch(authControllerProvider);
    final bool failed = auth.profileError != null && auth.technician == null;
    return Scaffold(
      backgroundColor: FxColors.primary,
      body: SafeArea(
        child: Center(
          child: failed
              ? Container(
                  margin: const EdgeInsets.all(FxSpace.s6),
                  decoration: BoxDecoration(color: FxColors.surface, borderRadius: FxRadius.card),
                  child: FxErrorState(
                    error: auth.profileError!,
                    title: 'Could not load your profile',
                    onRetry: () => ref.read(authControllerProvider.notifier).loadProfile(),
                  ),
                )
              : Column(
                  mainAxisSize: MainAxisSize.min,
                  children: <Widget>[
                    Container(
                      width: 72,
                      height: 72,
                      decoration: BoxDecoration(color: FxColors.accent, borderRadius: FxRadius.modal),
                      alignment: Alignment.center,
                      child: const Icon(LucideIcons.wrench, color: FxColors.onAccent, size: 34),
                    ),
                    const SizedBox(height: FxSpace.s4),
                    Text('FixiT Partner', style: Theme.of(context).textTheme.headlineMedium?.copyWith(color: FxColors.onPrimary)),
                    const SizedBox(height: FxSpace.s6),
                    const SizedBox(width: 28, height: 28, child: CircularProgressIndicator(strokeWidth: 2.5, color: FxColors.accent)),
                  ],
                ),
        ),
      ),
    );
  }
}

class _ShellScaffold extends StatelessWidget {
  const _ShellScaffold({required this.shell});
  final StatefulNavigationShell shell;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: shell,
      bottomNavigationBar: NavigationBar(
        selectedIndex: shell.currentIndex,
        onDestinationSelected: (int i) => shell.goBranch(i, initialLocation: i == shell.currentIndex),
        labelBehavior: NavigationDestinationLabelBehavior.alwaysShow,
        destinations: const <NavigationDestination>[
          NavigationDestination(icon: Icon(LucideIcons.home), label: 'Home', tooltip: 'Home'),
          NavigationDestination(icon: Icon(LucideIcons.briefcase), label: 'Jobs', tooltip: 'Jobs'),
          NavigationDestination(icon: Icon(LucideIcons.wallet), label: 'Earnings', tooltip: 'Earnings'),
          NavigationDestination(icon: Icon(LucideIcons.user), label: 'Profile', tooltip: 'Profile'),
        ],
      ),
    );
  }
}
