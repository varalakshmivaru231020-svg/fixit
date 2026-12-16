import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../app/router.dart';
import '../../core/theme/tokens.dart';
import '../../core/widgets/widgets.dart';

class OnboardingScreen extends StatelessWidget {
  const OnboardingScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final TextTheme t = Theme.of(context).textTheme;
    return Scaffold(
      backgroundColor: FxColors.primary,
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(FxSpace.s6),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: <Widget>[
              const Spacer(),
              Container(
                width: 64,
                height: 64,
                decoration: BoxDecoration(color: FxColors.accent, borderRadius: FxRadius.modal),
                alignment: Alignment.center,
                child: const Icon(LucideIcons.wrench, color: FxColors.onAccent, size: 30),
              ),
              const SizedBox(height: FxSpace.s6),
              Semantics(header: true, child: Text('Earn with FixiT', style: t.displaySmall?.copyWith(color: FxColors.onPrimary))),
              const SizedBox(height: FxSpace.s3),
              Text(
                'Get verified once, go online when you want, and receive nearby jobs with clear payouts.',
                style: t.bodyLarge?.copyWith(color: FxColors.onInverseMuted),
              ),
              const SizedBox(height: FxSpace.s8),
              const _Point(icon: LucideIcons.badgeCheck, text: 'Fast KYC verification'),
              const _Point(icon: LucideIcons.mapPin, text: 'Jobs near your chosen areas'),
              const _Point(icon: LucideIcons.indianRupee, text: 'Weekly payouts to your bank'),
              const Spacer(),
              FxButton(
                label: 'Continue with mobile number',
                variant: FxButtonVariant.accent,
                size: FxButtonSize.lg,
                fullWidth: true,
                icon: LucideIcons.smartphone,
                onPressed: () => context.go(Routes.auth),
              ),
              const SizedBox(height: FxSpace.s3),
              Text(
                'By continuing you agree to the FixiT partner terms and privacy policy.',
                textAlign: TextAlign.center,
                style: t.bodySmall?.copyWith(color: FxColors.onInverseSubtle),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _Point extends StatelessWidget {
  const _Point({required this.icon, required this.text});
  final IconData icon;
  final String text;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: FxSpace.s3),
      child: Row(
        children: <Widget>[
          Icon(icon, color: FxColors.accent, size: 20),
          const SizedBox(width: FxSpace.s3),
          Expanded(child: Text(text, style: Theme.of(context).textTheme.bodyLarge?.copyWith(color: FxColors.onInverse))),
        ],
      ),
    );
  }
}
