import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../app/routes.dart';
import '../../../core/models/models.dart';
import '../../../core/theme/tokens.dart';
import '../../../core/utils/launch.dart';
import '../../../core/widgets/widgets.dart';
import '../../home/providers/catalogue_providers.dart';

/// Support line shown on the customer website as well (placeholder until the client confirms).
const String _supportPhone = '+918000000000';
const String _supportPhoneLabel = '+91 80000 00000';

/// FAQs plus the ways to reach support.
class HelpScreen extends ConsumerWidget {
  const HelpScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final FxSemanticColors c = context.fx;
    final TextTheme t = Theme.of(context).textTheme;
    final AsyncValue<List<Faq>> faqs = ref.watch(faqsProvider);

    return Scaffold(
      appBar: AppBar(title: const Text('Help and FAQs')),
      body: FxRefresh(
        onRefresh: () => ref.refresh(faqsProvider.future),
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.all(FxSpacing.s4),
          children: <Widget>[
            FxCard(
              padding: EdgeInsets.zero,
              child: Column(
                children: <Widget>[
                  FxListRow(
                    icon: LucideIcons.lifeBuoy,
                    title: 'Raise a support ticket',
                    subtitle: 'We reply within 4 working hours',
                    onTap: () => context.push(AppRoutes.supportNew),
                  ),
                  Divider(height: 1, color: c.border),
                  FxListRow(
                    icon: LucideIcons.phone,
                    title: 'Call us',
                    subtitle: '$_supportPhoneLabel · 8 am to 10 pm',
                    onTap: () async {
                      final bool ok = await dialPhone(_supportPhone);
                      if (!ok && context.mounted) FxToast.error(context, 'Could not open the dialler on this device.');
                    },
                  ),
                  Divider(height: 1, color: c.border),
                  FxListRow(
                    icon: LucideIcons.calendar,
                    title: 'Help with a booking',
                    subtitle: 'Open the booking and tap the help icon',
                    onTap: () => context.go(AppRoutes.bookings),
                  ),
                ],
              ),
            ),
            const SizedBox(height: FxSpacing.s6),
            Text('Frequently asked questions', style: t.titleMedium),
            const SizedBox(height: FxSpacing.s2),
            faqs.when(
              loading: () => const FxSkeletonList(count: 4, padding: EdgeInsets.zero),
              error: (Object e, StackTrace _) => FxErrorState(
                error: e,
                title: 'Could not load FAQs',
                compact: true,
                onRetry: () => ref.invalidate(faqsProvider),
              ),
              data: (List<Faq> list) {
                if (list.isEmpty) {
                  return const FxEmptyState(
                    icon: LucideIcons.helpCircle,
                    title: 'No FAQs yet',
                    message: 'Raise a ticket and we will help you directly.',
                    compact: true,
                  );
                }
                return FxCard(
                  padding: EdgeInsets.zero,
                  child: Column(
                    children: <Widget>[
                      for (int i = 0; i < list.length; i++) ...<Widget>[
                        if (i > 0) Divider(height: 1, color: c.border),
                        Theme(
                          data: Theme.of(context).copyWith(dividerColor: Colors.transparent),
                          child: ExpansionTile(
                            title: Text(list[i].question, style: t.titleSmall),
                            childrenPadding: const EdgeInsets.fromLTRB(FxSpacing.s4, 0, FxSpacing.s4, FxSpacing.s4),
                            expandedAlignment: Alignment.centerLeft,
                            children: <Widget>[
                              Text(list[i].answer, style: t.bodyMedium?.copyWith(color: c.textMuted)),
                            ],
                          ),
                        ),
                      ],
                    ],
                  ),
                );
              },
            ),
          ],
        ),
      ),
    );
  }
}
