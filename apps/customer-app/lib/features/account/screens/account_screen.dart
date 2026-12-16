import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../app/routes.dart';
import '../../../core/models/models.dart';
import '../../../core/providers/auth_controller.dart';
import '../../../core/theme/tokens.dart';
import '../../../core/utils/format.dart';
import '../../../core/widgets/widgets.dart';

/// Account tab: profile header and links to every account screen.
class AccountScreen extends ConsumerStatefulWidget {
  const AccountScreen({super.key});

  @override
  ConsumerState<AccountScreen> createState() => _AccountScreenState();
}

class _AccountScreenState extends ConsumerState<AccountScreen> {
  bool _signingOut = false;

  Future<void> _signOut() async {
    final bool ok = await FxConfirmDialog.show(
      context,
      title: 'Sign out?',
      message: 'You will need your mobile number and a one-time code to sign in again.',
      confirmLabel: 'Sign out',
    );
    if (!ok || _signingOut) return;
    setState(() => _signingOut = true);
    try {
      // The router redirects to the sign-in screen once the session is cleared.
      await ref.read(authControllerProvider.notifier).signOut();
    } catch (e) {
      if (mounted) FxToast.error(context, e);
    } finally {
      if (mounted) setState(() => _signingOut = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final FxSemanticColors c = context.fx;
    final TextTheme t = Theme.of(context).textTheme;
    final Customer? me = ref.watch(currentCustomerProvider);

    Widget group(String title, List<Widget> rows) => Padding(
          padding: const EdgeInsets.only(bottom: FxSpacing.s4),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              Padding(
                padding: const EdgeInsets.only(left: FxSpacing.s1, bottom: FxSpacing.s2),
                child: Text(title.toUpperCase(), style: t.labelSmall?.copyWith(color: c.textSubtle, letterSpacing: 0.6)),
              ),
              FxCard(
                padding: EdgeInsets.zero,
                child: Column(
                  children: <Widget>[
                    for (int i = 0; i < rows.length; i++) ...<Widget>[
                      if (i > 0) Divider(height: 1, color: c.border),
                      rows[i],
                    ],
                  ],
                ),
              ),
            ],
          ),
        );

    FxListRow row(IconData icon, String title, String route, {String? subtitle}) =>
        FxListRow(icon: icon, title: title, subtitle: subtitle, onTap: () => context.push(route));

    return Scaffold(
      appBar: AppBar(title: const Text('Account')),
      body: FxRefresh(
        onRefresh: () => ref.read(authControllerProvider.notifier).refreshProfile(),
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.all(FxSpacing.s4),
          children: <Widget>[
            FxCard(
              onTap: () => context.push(AppRoutes.profile),
              semanticLabel: 'Edit profile',
              child: Row(
                children: <Widget>[
                  FxAvatar(name: me?.name ?? '', url: me?.avatarUrl, size: 56),
                  const SizedBox(width: FxSpacing.s4),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: <Widget>[
                        Text(
                          (me == null || me.name.isEmpty) ? 'Your profile' : me.name,
                          style: t.titleLarge,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                        if (me != null) ...<Widget>[
                          const SizedBox(height: 2),
                          Text('+91 ${me.phone}', style: t.bodyMedium?.copyWith(color: c.textMuted)),
                          if (me.email != null) Text(me.email!, style: t.bodySmall?.copyWith(color: c.textSubtle)),
                        ],
                      ],
                    ),
                  ),
                  Icon(LucideIcons.chevronRight, size: 20, color: c.textSubtle),
                ],
              ),
            ),
            if (me != null) ...<Widget>[
              const SizedBox(height: FxSpacing.s3),
              Row(
                children: <Widget>[
                  Expanded(child: _Stat(label: 'Bookings', value: '${me.bookingsCount}')),
                  const SizedBox(width: FxSpacing.s3),
                  Expanded(child: _Stat(label: 'Orders', value: '${me.ordersCount}')),
                  const SizedBox(width: FxSpacing.s3),
                  Expanded(child: _Stat(label: 'Spent', value: formatMoney(me.totalSpent))),
                ],
              ),
            ],
            const SizedBox(height: FxSpacing.s6),
            group('My account', <Widget>[
              row(LucideIcons.mapPin, 'Saved addresses', AppRoutes.addresses),
              row(LucideIcons.package, 'Shop orders', AppRoutes.orders),
              row(LucideIcons.creditCard, 'Payments and refunds', AppRoutes.payments),
              row(LucideIcons.ticket, 'Coupons', AppRoutes.coupons),
              row(LucideIcons.bell, 'Notifications', AppRoutes.notifications),
            ]),
            group('Help', <Widget>[
              row(LucideIcons.lifeBuoy, 'Support tickets', AppRoutes.support),
              row(LucideIcons.helpCircle, 'Help and FAQs', AppRoutes.help),
            ]),
            group('Legal', <Widget>[
              row(LucideIcons.fileText, 'Terms of service', AppRoutes.terms),
              row(LucideIcons.shield, 'Privacy policy', AppRoutes.privacy),
              FxListRow(
                icon: LucideIcons.trash2,
                title: 'Delete account',
                destructive: true,
                onTap: () => context.push(AppRoutes.deleteAccount),
              ),
            ]),
            FxButton(
              label: 'Sign out',
              icon: LucideIcons.logOut,
              variant: FxButtonVariant.outline,
              expand: true,
              loading: _signingOut,
              onPressed: _signOut,
            ),
            const SizedBox(height: FxSpacing.s6),
          ],
        ),
      ),
    );
  }
}

class _Stat extends StatelessWidget {
  const _Stat({required this.label, required this.value});

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    final FxSemanticColors c = context.fx;
    final TextTheme t = Theme.of(context).textTheme;
    return FxCard(
      padding: const EdgeInsets.symmetric(horizontal: FxSpacing.s3, vertical: FxSpacing.s3),
      semanticLabel: '$label: $value',
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          FittedBox(fit: BoxFit.scaleDown, alignment: Alignment.centerLeft, child: Text(value, style: t.titleLarge)),
          Text(label, style: t.bodySmall?.copyWith(color: c.textMuted)),
        ],
      ),
    );
  }
}
