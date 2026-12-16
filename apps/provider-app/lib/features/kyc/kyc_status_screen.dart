import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../app/app_info.dart';
import '../../app/router.dart';
import '../../core/models/models.dart';
import '../../core/theme/tokens.dart';
import '../../core/utils/date_format.dart';
import '../../core/widgets/widgets.dart';
import '../auth/auth_controller.dart';

/// Gate screen for SUBMITTED / UNDER_REVIEW / REJECTED / SUSPENDED profiles.
class KycStatusScreen extends ConsumerStatefulWidget {
  const KycStatusScreen({super.key});

  @override
  ConsumerState<KycStatusScreen> createState() => _KycStatusScreenState();
}

class _KycStatusScreenState extends ConsumerState<KycStatusScreen> {
  bool _refreshing = false;

  Future<void> _refresh() async {
    setState(() => _refreshing = true);
    await ref.read(authControllerProvider.notifier).loadProfile();
    if (mounted) {
      setState(() => _refreshing = false);
      final AuthState s = ref.read(authControllerProvider);
      if (s.profileError != null) FxToast.error(context, s.profileError!);
    }
  }

  @override
  Widget build(BuildContext context) {
    final Technician? me = ref.watch(currentTechnicianProvider);
    final TextTheme t = Theme.of(context).textTheme;
    if (me == null) return const Scaffold(body: FxSkeletonList());

    final KycStatus s = me.kycStatus;
    final _Copy copy = _copyFor(s, me.rejectionReason);

    return Scaffold(
      appBar: AppBar(
        title: const Text('Verification'),
        actions: <Widget>[FxIconButton(icon: LucideIcons.logOut, label: 'Sign out', onPressed: () => ref.read(authControllerProvider.notifier).logout())],
      ),
      body: SafeArea(
        child: RefreshIndicator(
          onRefresh: _refresh,
          child: ListView(
            padding: const EdgeInsets.all(FxSpace.s6),
            children: <Widget>[
              Center(
                child: Container(
                  width: 88,
                  height: 88,
                  decoration: BoxDecoration(color: copy.tone.colors.bg, shape: BoxShape.circle),
                  alignment: Alignment.center,
                  child: Icon(copy.icon, size: 40, color: copy.tone.colors.fg),
                ),
              ),
              const SizedBox(height: FxSpace.s5),
              Center(child: FxStatusBadge.kyc(s)),
              const SizedBox(height: FxSpace.s3),
              Semantics(header: true, child: Text(copy.title, style: t.headlineLarge, textAlign: TextAlign.center)),
              const SizedBox(height: FxSpace.s2),
              Text(copy.body, style: t.bodyLarge?.copyWith(color: FxColors.textMuted), textAlign: TextAlign.center),
              const SizedBox(height: FxSpace.s6),
              FxCard(
                child: Column(children: <Widget>[
                  const FxSectionTitle('Documents', padding: EdgeInsets.only(bottom: FxSpace.s2)),
                  if (me.kycDocuments.isEmpty) Text('No documents uploaded.', style: t.bodyMedium?.copyWith(color: FxColors.textMuted)),
                  for (final KycDocument d in me.kycDocuments)
                    Padding(
                      padding: const EdgeInsets.symmetric(vertical: FxSpace.s2),
                      child: Row(children: <Widget>[
                        Expanded(
                          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: <Widget>[
                            Text(d.type.label, style: t.titleSmall),
                            Text('Uploaded ${FxDates.dayMonthYear(d.uploadedAt)}${d.note != null && d.note!.isNotEmpty ? ' · ${d.note}' : ''}', style: t.bodySmall, maxLines: 2),
                          ]),
                        ),
                        FxStatusBadge.document(d.status),
                      ]),
                    ),
                ]),
              ),
              const SizedBox(height: FxSpace.s6),
              if (s == KycStatus.rejected)
                FxButton(label: 'Re-upload documents', icon: LucideIcons.upload, size: FxButtonSize.lg, fullWidth: true, onPressed: () => context.go(Routes.kyc))
              else if (s == KycStatus.suspended)
                FxButton(
                  label: 'Contact support',
                  icon: LucideIcons.phone,
                  variant: FxButtonVariant.outline,
                  size: FxButtonSize.lg,
                  fullWidth: true,
                  onPressed: () => launchUrl(Uri(scheme: 'tel', path: AppInfo.supportPhone)),
                )
              else
                FxButton(label: 'Check status', icon: LucideIcons.refreshCw, variant: FxButtonVariant.outline, size: FxButtonSize.lg, fullWidth: true, loading: _refreshing, onPressed: _refresh),
            ],
          ),
        ),
      ),
    );
  }

  _Copy _copyFor(KycStatus s, String? reason) {
    switch (s) {
      case KycStatus.submitted:
        return const _Copy(icon: LucideIcons.clock, tone: FxStatusTone.info, title: 'Documents received', body: 'We have your documents and will start reviewing them shortly.');
      case KycStatus.underReview:
        return const _Copy(icon: LucideIcons.searchCheck, tone: FxStatusTone.warning, title: 'Under review', body: 'Our team is verifying your details. This usually takes 24 to 48 hours.');
      case KycStatus.approved:
        return const _Copy(icon: LucideIcons.badgeCheck, tone: FxStatusTone.success, title: 'You are verified', body: 'You can now go online and start receiving jobs.');
      case KycStatus.rejected:
        return _Copy(icon: LucideIcons.xCircle, tone: FxStatusTone.danger, title: 'Verification rejected', body: reason ?? 'Some documents could not be verified. Re-upload the rejected ones to try again.');
      case KycStatus.suspended:
        return _Copy(icon: LucideIcons.ban, tone: FxStatusTone.danger, title: 'Account suspended', body: reason ?? 'Your account has been suspended. Contact support to resolve this.');
      case KycStatus.unknown:
        return const _Copy(icon: LucideIcons.fileQuestion, tone: FxStatusTone.neutral, title: 'Verification not started', body: 'Upload your documents to begin.');
    }
  }
}

class _Copy {
  const _Copy({required this.icon, required this.tone, required this.title, required this.body});
  final IconData icon;
  final FxStatusTone tone;
  final String title;
  final String body;
}
