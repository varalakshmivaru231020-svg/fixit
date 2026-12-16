import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../app/app_info.dart';
import '../../app/router.dart';
import '../../core/models/models.dart';
import '../../core/theme/tokens.dart';
import '../../core/widgets/widgets.dart';
import '../auth/auth_controller.dart';

class ProfileScreen extends ConsumerWidget {
  const ProfileScreen({super.key});

  Future<void> _logout(BuildContext context, WidgetRef ref) async {
    final bool ok = await showFxConfirm(context, title: 'Sign out?', message: 'You will stop receiving job requests until you sign in again.', confirmLabel: 'Sign out', destructive: true);
    if (ok) await ref.read(authControllerProvider.notifier).logout();
  }

  Future<void> _toggleOnline(BuildContext context, WidgetRef ref, bool v) async {
    try {
      await ref.read(authControllerProvider.notifier).setOnline(v);
    } catch (e) {
      if (context.mounted) FxToast.error(context, e);
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final Technician? me = ref.watch(currentTechnicianProvider);
    final TextTheme t = Theme.of(context).textTheme;
    if (me == null) return const Scaffold(body: FxSkeletonList());

    return Scaffold(
      appBar: AppBar(title: const Text('Profile')),
      body: SafeArea(
        child: RefreshIndicator(
          onRefresh: () => ref.read(authControllerProvider.notifier).loadProfile(),
          child: ListView(
            padding: const EdgeInsets.all(FxSpace.s5),
            children: <Widget>[
              FxCard(
                child: Row(children: <Widget>[
                  FxAvatar(initials: me.initials, imageUrl: me.avatarUrl, size: 56),
                  const SizedBox(width: FxSpace.s4),
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: <Widget>[
                      Text(me.name, style: t.titleLarge),
                      Text(me.phone, style: t.bodyMedium?.copyWith(color: FxColors.textMuted)),
                      const SizedBox(height: FxSpace.s1),
                      Row(children: <Widget>[
                        const Icon(LucideIcons.star, size: 14, color: FxColors.accent),
                        const SizedBox(width: 4),
                        Text('${me.rating.toStringAsFixed(1)} · ${me.jobsCompleted} jobs · ${me.experienceYears} yrs', style: t.bodySmall),
                      ]),
                    ]),
                  ),
                  FxIconButton(icon: LucideIcons.pencil, label: 'Edit personal details', onPressed: () => context.push(Routes.editProfile)),
                ]),
              ),
              const SizedBox(height: FxSpace.s4),
              FxCard(
                padding: const EdgeInsets.symmetric(horizontal: FxSpace.s4, vertical: FxSpace.s2),
                child: Column(children: <Widget>[
                  SwitchListTile.adaptive(
                    value: me.online,
                    onChanged: (bool v) => _toggleOnline(context, ref, v),
                    title: const Text('Available for jobs'),
                    subtitle: Text(me.online ? 'You are online' : 'You are offline'),
                    contentPadding: EdgeInsets.zero,
                  ),
                ]),
              ),
              const SizedBox(height: FxSpace.s4),
              _Group(children: <Widget>[
                _Row(icon: LucideIcons.badgeCheck, title: 'KYC verification', trailing: FxStatusBadge.kyc(me.kycStatus), onTap: () => context.go(Routes.kycStatus)),
                _Row(icon: LucideIcons.wrench, title: 'Skills, categories and areas', subtitle: '${me.skills.length} skills · ${me.categoryIds.length} categories · ${me.serviceAreaIds.length} areas', onTap: () => context.push(Routes.skills)),
                _Row(icon: LucideIcons.landmark, title: 'Bank details', subtitle: me.bank == null ? 'Not added' : '${me.bank!.accountNumberMasked}${me.bank!.verified ? ' · Verified' : ''}', onTap: () => context.push(Routes.bank)),
              ]),
              const SizedBox(height: FxSpace.s4),
              _Group(children: <Widget>[
                _Row(icon: LucideIcons.star, title: 'Ratings and reviews', subtitle: '${me.ratingCount} reviews', onTap: () => context.push(Routes.reviews)),
                _Row(icon: LucideIcons.bell, title: 'Notifications', onTap: () => context.push(Routes.notifications)),
              ]),
              const SizedBox(height: FxSpace.s4),
              _Group(children: <Widget>[
                _Row(icon: LucideIcons.lifeBuoy, title: 'Support', subtitle: AppInfo.supportPhone, onTap: () => launchUrl(Uri(scheme: 'tel', path: AppInfo.supportPhone))),
                _Row(icon: LucideIcons.fileText, title: 'Partner terms', onTap: () => launchUrl(Uri.parse(AppInfo.termsUrl), mode: LaunchMode.externalApplication)),
                _Row(icon: LucideIcons.shield, title: 'Privacy policy', onTap: () => launchUrl(Uri.parse(AppInfo.privacyUrl), mode: LaunchMode.externalApplication)),
              ]),
              const SizedBox(height: FxSpace.s6),
              FxButton(label: 'Sign out', icon: LucideIcons.logOut, variant: FxButtonVariant.dangerOutline, onPressed: () => _logout(context, ref)),
              const SizedBox(height: FxSpace.s4),
              Text('${AppInfo.name} v${AppInfo.version} (${AppInfo.buildNumber})', textAlign: TextAlign.center, style: t.bodySmall),
            ],
          ),
        ),
      ),
    );
  }
}

class _Group extends StatelessWidget {
  const _Group({required this.children});
  final List<Widget> children;
  @override
  Widget build(BuildContext context) {
    final List<Widget> out = <Widget>[];
    for (int i = 0; i < children.length; i++) {
      out.add(children[i]);
      if (i < children.length - 1) out.add(const Divider(indent: 56));
    }
    return FxCard(padding: EdgeInsets.zero, child: Column(children: out));
  }
}

class _Row extends StatelessWidget {
  const _Row({required this.icon, required this.title, this.subtitle, this.trailing, required this.onTap});
  final IconData icon;
  final String title;
  final String? subtitle;
  final Widget? trailing;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return ListTile(
      leading: Icon(icon, color: FxColors.primary, size: 20),
      title: Text(title),
      subtitle: subtitle == null ? null : Text(subtitle!, maxLines: 1, overflow: TextOverflow.ellipsis),
      trailing: trailing ?? const Icon(LucideIcons.chevronRight, size: 18, color: FxColors.textSubtle),
      onTap: onTap,
      minTileHeight: 56,
    );
  }
}
