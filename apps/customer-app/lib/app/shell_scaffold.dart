import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../core/theme/tokens.dart';

/// Bottom navigation shell: Home / Bookings / Shop / Account.
class ShellScaffold extends StatelessWidget {
  const ShellScaffold({super.key, required this.navigationShell});

  final StatefulNavigationShell navigationShell;

  void _onTap(int index) {
    navigationShell.goBranch(index, initialLocation: index == navigationShell.currentIndex);
  }

  @override
  Widget build(BuildContext context) {
    final FxSemanticColors c = context.fx;
    return Scaffold(
      body: navigationShell,
      bottomNavigationBar: Container(
        decoration: BoxDecoration(border: Border(top: BorderSide(color: c.border))),
        child: NavigationBar(
          selectedIndex: navigationShell.currentIndex,
          onDestinationSelected: _onTap,
          labelBehavior: NavigationDestinationLabelBehavior.alwaysShow,
          destinations: const <NavigationDestination>[
            NavigationDestination(icon: Icon(LucideIcons.home), label: 'Home', tooltip: 'Home'),
            NavigationDestination(icon: Icon(LucideIcons.calendar), label: 'Bookings', tooltip: 'Bookings'),
            NavigationDestination(icon: Icon(LucideIcons.shoppingBag), label: 'Shop', tooltip: 'Shop'),
            NavigationDestination(icon: Icon(LucideIcons.user), label: 'Account', tooltip: 'Account'),
          ],
        ),
      ),
    );
  }
}
