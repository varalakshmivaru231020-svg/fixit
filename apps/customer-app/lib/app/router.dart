import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../core/providers/app_providers.dart';
import '../core/providers/auth_controller.dart';
import '../features/account/screens/account_screen.dart';
import '../features/account/screens/addresses_screen.dart';
import '../features/account/screens/address_form_screen.dart';
import '../features/account/screens/coupons_screen.dart';
import '../features/account/screens/delete_account_screen.dart';
import '../features/account/screens/help_screen.dart';
import '../features/account/screens/legal_screen.dart';
import '../features/account/screens/payments_screen.dart';
import '../features/account/screens/profile_screen.dart';
import '../features/account/screens/support_screen.dart';
import '../features/auth/screens/otp_screen.dart';
import '../features/auth/screens/phone_screen.dart';
import '../features/auth/screens/profile_setup_screen.dart';
import '../features/bookings/screens/booking_detail_screen.dart';
import '../features/bookings/screens/bookings_screen.dart';
import '../features/bookings/screens/rate_booking_screen.dart';
import '../features/bookings/screens/reschedule_screen.dart';
import '../features/cart/screens/cart_screen.dart';
import '../features/categories/screens/categories_screen.dart';
import '../features/checkout/screens/address_select_screen.dart';
import '../features/checkout/screens/booking_success_screen.dart';
import '../features/checkout/screens/checkout_screen.dart';
import '../features/home/screens/home_screen.dart';
import '../features/notifications/screens/notifications_screen.dart';
import '../features/onboarding/screens/onboarding_screen.dart';
import '../features/search/screens/search_screen.dart';
import '../features/service_detail/screens/service_detail_screen.dart';
import '../features/service_list/screens/service_list_screen.dart';
import '../features/shop/screens/order_detail_screen.dart';
import '../features/shop/screens/orders_screen.dart';
import '../features/shop/screens/product_detail_screen.dart';
import '../features/shop/screens/shop_cart_screen.dart';
import '../features/shop/screens/shop_checkout_screen.dart';
import '../features/shop/screens/shop_screen.dart';
import 'routes.dart';
import 'shell_scaffold.dart';

final GlobalKey<NavigatorState> rootNavigatorKey = GlobalKey<NavigatorState>(debugLabel: 'root');

/// Bridges Riverpod auth state into a [Listenable] for GoRouter's refreshListenable.
class _AuthRefresh extends ChangeNotifier {
  _AuthRefresh(Ref ref) {
    ref.listen<AuthState>(authControllerProvider, (AuthState? _, AuthState __) => notifyListeners());
  }
}

final Provider<GoRouter> routerProvider = Provider<GoRouter>((Ref ref) {
  final _AuthRefresh refresh = _AuthRefresh(ref);
  ref.onDispose(refresh.dispose);

  String? redirect(BuildContext context, GoRouterState state) {
    final AuthState auth = ref.read(authControllerProvider);
    final String loc = state.matchedLocation;
    final bool onboardingDone = ref.read(appPrefsProvider).onboardingDone;
    final bool inAuth = loc.startsWith('/auth');
    final bool inOnboarding = loc == AppRoutes.onboarding;

    switch (auth.status) {
      case AuthStatus.unknown:
        return null;
      case AuthStatus.signedOut:
        if (!onboardingDone && !inOnboarding) return AppRoutes.onboarding;
        if (inAuth || inOnboarding) return null;
        final String next = Uri.encodeComponent(state.uri.toString());
        return '${AppRoutes.authPhone}?next=$next';
      case AuthStatus.needsProfile:
        return loc == AppRoutes.authProfile ? null : AppRoutes.authProfile;
      case AuthStatus.signedIn:
        if (inAuth || inOnboarding) {
          final String? next = state.uri.queryParameters['next'];
          if (next != null && next.startsWith('/') && !next.startsWith('/auth')) return next;
          return AppRoutes.home;
        }
        return null;
    }
  }

  Page<void> page(GoRouterState state, Widget child) =>
      MaterialPage<void>(key: state.pageKey, child: child, name: state.name ?? state.uri.toString());

  return GoRouter(
    navigatorKey: rootNavigatorKey,
    initialLocation: AppRoutes.home,
    refreshListenable: refresh,
    redirect: redirect,
    debugLogDiagnostics: false,
    routes: <RouteBase>[
      GoRoute(path: '/', redirect: (_, __) => AppRoutes.home),
      GoRoute(path: AppRoutes.onboarding, pageBuilder: (BuildContext c, GoRouterState s) => page(s, const OnboardingScreen())),
      GoRoute(path: AppRoutes.authPhone, pageBuilder: (BuildContext c, GoRouterState s) => page(s, const PhoneScreen())),
      GoRoute(path: AppRoutes.authOtp, pageBuilder: (BuildContext c, GoRouterState s) => page(s, const OtpScreen())),
      GoRoute(path: AppRoutes.authProfile, pageBuilder: (BuildContext c, GoRouterState s) => page(s, const ProfileSetupScreen())),

      StatefulShellRoute.indexedStack(
        builder: (BuildContext context, GoRouterState state, StatefulNavigationShell shell) => ShellScaffold(navigationShell: shell),
        branches: <StatefulShellBranch>[
          StatefulShellBranch(routes: <RouteBase>[
            GoRoute(path: AppRoutes.home, pageBuilder: (BuildContext c, GoRouterState s) => page(s, const HomeScreen())),
          ],),
          StatefulShellBranch(routes: <RouteBase>[
            GoRoute(path: AppRoutes.bookings, pageBuilder: (BuildContext c, GoRouterState s) => page(s, const BookingsScreen())),
          ],),
          StatefulShellBranch(routes: <RouteBase>[
            GoRoute(path: AppRoutes.shop, pageBuilder: (BuildContext c, GoRouterState s) => page(s, const ShopScreen())),
          ],),
          StatefulShellBranch(routes: <RouteBase>[
            GoRoute(path: AppRoutes.account, pageBuilder: (BuildContext c, GoRouterState s) => page(s, const AccountScreen())),
          ],),
        ],
      ),

      // Full-screen routes (no bottom nav)
      GoRoute(path: AppRoutes.search, pageBuilder: (BuildContext c, GoRouterState s) => page(s, SearchScreen(initialQuery: s.uri.queryParameters['q']))),
      GoRoute(path: AppRoutes.categories, pageBuilder: (BuildContext c, GoRouterState s) => page(s, const CategoriesScreen())),
      GoRoute(path: AppRoutes.notifications, pageBuilder: (BuildContext c, GoRouterState s) => page(s, const NotificationsScreen())),
      GoRoute(
        path: '/services',
        pageBuilder: (BuildContext c, GoRouterState s) => page(
          s,
          ServiceListScreen(categoryId: s.uri.queryParameters['categoryId'], query: s.uri.queryParameters['q']),
        ),
        routes: <RouteBase>[
          GoRoute(path: ':id', pageBuilder: (BuildContext c, GoRouterState s) => page(s, ServiceDetailScreen(idOrSlug: s.pathParameters['id']!))),
        ],
      ),
      GoRoute(path: AppRoutes.cart, pageBuilder: (BuildContext c, GoRouterState s) => page(s, const CartScreen())),
      GoRoute(
        path: AppRoutes.checkout,
        pageBuilder: (BuildContext c, GoRouterState s) => page(s, const CheckoutScreen()),
        routes: <RouteBase>[
          GoRoute(path: 'address', pageBuilder: (BuildContext c, GoRouterState s) => page(s, const AddressSelectScreen())),
          GoRoute(path: 'success/:id', pageBuilder: (BuildContext c, GoRouterState s) => page(s, BookingSuccessScreen(bookingId: s.pathParameters['id']!))),
        ],
      ),
      GoRoute(path: AppRoutes.addressNew, pageBuilder: (BuildContext c, GoRouterState s) => page(s, const AddressFormScreen())),
      GoRoute(path: '/addresses/:id/edit', pageBuilder: (BuildContext c, GoRouterState s) => page(s, AddressFormScreen(addressId: s.pathParameters['id']))),
      GoRoute(
        path: '/bookings/:id',
        pageBuilder: (BuildContext c, GoRouterState s) => page(s, BookingDetailScreen(bookingId: s.pathParameters['id']!)),
        routes: <RouteBase>[
          GoRoute(path: 'reschedule', pageBuilder: (BuildContext c, GoRouterState s) => page(s, RescheduleScreen(bookingId: s.pathParameters['id']!))),
          GoRoute(path: 'rate', pageBuilder: (BuildContext c, GoRouterState s) => page(s, RateBookingScreen(bookingId: s.pathParameters['id']!))),
        ],
      ),
      GoRoute(path: '/shop/products/:id', pageBuilder: (BuildContext c, GoRouterState s) => page(s, ProductDetailScreen(idOrSlug: s.pathParameters['id']!))),
      GoRoute(path: AppRoutes.shopCart, pageBuilder: (BuildContext c, GoRouterState s) => page(s, const ShopCartScreen())),
      GoRoute(path: AppRoutes.shopCheckout, pageBuilder: (BuildContext c, GoRouterState s) => page(s, const ShopCheckoutScreen())),
      GoRoute(
        path: AppRoutes.orders,
        pageBuilder: (BuildContext c, GoRouterState s) => page(s, const OrdersScreen()),
        routes: <RouteBase>[
          GoRoute(path: ':id', pageBuilder: (BuildContext c, GoRouterState s) => page(s, OrderDetailScreen(orderId: s.pathParameters['id']!))),
        ],
      ),
      GoRoute(path: AppRoutes.profile, pageBuilder: (BuildContext c, GoRouterState s) => page(s, const ProfileScreen())),
      GoRoute(path: AppRoutes.addresses, pageBuilder: (BuildContext c, GoRouterState s) => page(s, const AddressesScreen())),
      GoRoute(path: AppRoutes.payments, pageBuilder: (BuildContext c, GoRouterState s) => page(s, const PaymentsScreen())),
      GoRoute(path: AppRoutes.coupons, pageBuilder: (BuildContext c, GoRouterState s) => page(s, const CouponsScreen())),
      GoRoute(
        path: AppRoutes.support,
        pageBuilder: (BuildContext c, GoRouterState s) => page(s, const SupportScreen()),
        routes: <RouteBase>[
          GoRoute(path: 'new', pageBuilder: (BuildContext c, GoRouterState s) => page(s, NewTicketScreen(bookingId: s.uri.queryParameters['bookingId'], orderId: s.uri.queryParameters['orderId']))),
          GoRoute(path: ':id', pageBuilder: (BuildContext c, GoRouterState s) => page(s, TicketDetailScreen(ticketId: s.pathParameters['id']!))),
        ],
      ),
      GoRoute(path: AppRoutes.help, pageBuilder: (BuildContext c, GoRouterState s) => page(s, const HelpScreen())),
      GoRoute(path: AppRoutes.terms, pageBuilder: (BuildContext c, GoRouterState s) => page(s, const LegalScreen(kind: LegalKind.terms))),
      GoRoute(path: AppRoutes.privacy, pageBuilder: (BuildContext c, GoRouterState s) => page(s, const LegalScreen(kind: LegalKind.privacy))),
      GoRoute(path: AppRoutes.deleteAccount, pageBuilder: (BuildContext c, GoRouterState s) => page(s, const DeleteAccountScreen())),
    ],
    errorPageBuilder: (BuildContext c, GoRouterState s) => page(
      s,
      Scaffold(
        appBar: AppBar(title: const Text('Page not found')),
        body: Center(
          child: TextButton(onPressed: () => c.go(AppRoutes.home), child: const Text('Go to home')),
        ),
      ),
    ),
  );
});
