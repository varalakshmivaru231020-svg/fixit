import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../app/routes.dart';
import '../../../core/providers/app_providers.dart';
import '../../../core/theme/tokens.dart';
import '../../../core/widgets/widgets.dart';

class _Slide {
  const _Slide(this.icon, this.title, this.body);
  final IconData icon;
  final String title;
  final String body;
}

const List<_Slide> _slides = <_Slide>[
  _Slide(LucideIcons.wrench, 'Trusted help at home', 'Verified technicians for AC, electrical, plumbing, cleaning and more, at your doorstep.'),
  _Slide(LucideIcons.calendar, 'Book in under a minute', 'Pick a service, choose a slot that suits you and track the technician live.'),
  _Slide(LucideIcons.shieldCheck, 'Pay only for what you approve', 'Transparent pricing with a visit and safety fee. Extra work needs your OK first.'),
];

class OnboardingScreen extends ConsumerStatefulWidget {
  const OnboardingScreen({super.key});

  @override
  ConsumerState<OnboardingScreen> createState() => _OnboardingScreenState();
}

class _OnboardingScreenState extends ConsumerState<OnboardingScreen> {
  final PageController _controller = PageController();
  int _index = 0;

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  Future<void> _finish() async {
    await ref.read(appPrefsProvider).setOnboardingDone();
    if (mounted) context.go(AppRoutes.authPhone);
  }

  void _next() {
    if (_index >= _slides.length - 1) {
      _finish();
      return;
    }
    _controller.nextPage(duration: FxMotion.of(context, FxMotion.slow), curve: FxMotion.easeStandard);
  }

  @override
  Widget build(BuildContext context) {
    final FxSemanticColors c = context.fx;
    final TextTheme t = Theme.of(context).textTheme;
    final bool last = _index == _slides.length - 1;
    return Scaffold(
      backgroundColor: c.surface,
      body: SafeArea(
        child: Column(
          children: <Widget>[
            Align(
              alignment: Alignment.centerRight,
              child: Padding(
                padding: const EdgeInsets.all(FxSpacing.s2),
                child: TextButton(onPressed: _finish, child: const Text('Skip')),
              ),
            ),
            Expanded(
              child: PageView.builder(
                controller: _controller,
                itemCount: _slides.length,
                onPageChanged: (int i) => setState(() => _index = i),
                itemBuilder: (BuildContext context, int i) {
                  final _Slide s = _slides[i];
                  return Padding(
                    padding: const EdgeInsets.symmetric(horizontal: FxSpacing.s8),
                    child: Column(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: <Widget>[
                        Container(
                          width: 160,
                          height: 160,
                          decoration: BoxDecoration(color: c.secondarySoft, borderRadius: BorderRadius.circular(FxRadius.xxl)),
                          child: Icon(s.icon, size: 64, color: c.primary),
                        ),
                        const SizedBox(height: FxSpacing.s10),
                        Text(s.title, style: t.headlineMedium, textAlign: TextAlign.center),
                        const SizedBox(height: FxSpacing.s3),
                        Text(s.body, style: t.bodyLarge?.copyWith(color: c.textMuted), textAlign: TextAlign.center),
                      ],
                    ),
                  );
                },
              ),
            ),
            Padding(
              padding: const EdgeInsets.all(FxSpacing.s6),
              child: Column(
                children: <Widget>[
                  Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: List<Widget>.generate(_slides.length, (int i) {
                      final bool active = i == _index;
                      return AnimatedContainer(
                        duration: FxMotion.of(context, FxMotion.base),
                        margin: const EdgeInsets.symmetric(horizontal: 3),
                        width: active ? 24 : 8,
                        height: 8,
                        decoration: BoxDecoration(color: active ? c.primary : c.border, borderRadius: FxRadius.pill),
                      );
                    }),
                  ),
                  const SizedBox(height: FxSpacing.s6),
                  FxButton(
                    label: last ? 'Get started' : 'Next',
                    onPressed: _next,
                    expand: true,
                    size: FxButtonSize.lg,
                    variant: last ? FxButtonVariant.accent : FxButtonVariant.primary,
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
