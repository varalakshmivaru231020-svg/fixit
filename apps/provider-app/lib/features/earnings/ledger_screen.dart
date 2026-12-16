import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../app/router.dart';
import '../../core/models/models.dart';
import '../../core/theme/tokens.dart';
import '../../core/utils/date_format.dart';
import '../../core/utils/money.dart';
import '../../core/widgets/widgets.dart';
import 'earnings_controller.dart';

class LedgerScreen extends ConsumerWidget {
  const LedgerScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final AsyncValue<Paginated<LedgerEntry>> value = ref.watch(ledgerProvider);
    final TextTheme t = Theme.of(context).textTheme;
    return Scaffold(
      appBar: AppBar(title: const Text('Ledger'), leading: FxIconButton(icon: LucideIcons.arrowLeft, label: 'Back', onPressed: () => context.pop())),
      body: SafeArea(
        child: RefreshIndicator(
          onRefresh: () => ref.read(ledgerProvider.notifier).refresh(),
          child: FxAsyncView<Paginated<LedgerEntry>>(
            value: value,
            onRetry: () => ref.invalidate(ledgerProvider),
            isEmpty: (Paginated<LedgerEntry> p) => p.items.isEmpty,
            empty: ListView(children: const <Widget>[FxEmptyState(icon: LucideIcons.receipt, title: 'No transactions yet', message: 'Earnings, commission and payouts will be listed here.')]),
            data: (Paginated<LedgerEntry> p) => NotificationListener<ScrollNotification>(
              onNotification: (ScrollNotification n) {
                if (n.metrics.pixels >= n.metrics.maxScrollExtent - 200) ref.read(ledgerProvider.notifier).loadMore();
                return false;
              },
              child: ListView.separated(
                padding: const EdgeInsets.all(FxSpace.s4),
                itemCount: p.items.length + (p.hasMore ? 1 : 0),
                separatorBuilder: (BuildContext _, int __) => const Divider(),
                itemBuilder: (BuildContext _, int i) {
                  if (i >= p.items.length) return const FxSkeletonCard(lines: 2, leading: false);
                  final LedgerEntry e = p.items[i];
                  final bool credit = e.amount >= 0;
                  return Semantics(
                    label: '${e.type.label}, ${e.description}, ${formatMoney(e.amount, showSign: true)}',
                    button: e.bookingId != null,
                    child: InkWell(
                      onTap: e.bookingId == null ? null : () => context.push(Routes.job(e.bookingId!)),
                      borderRadius: FxRadius.input,
                      child: Padding(
                        padding: const EdgeInsets.symmetric(vertical: FxSpace.s2),
                        child: Row(children: <Widget>[
                          Container(width: 36, height: 36, decoration: BoxDecoration(color: e.type.tone.colors.bg, borderRadius: FxRadius.input), alignment: Alignment.center, child: Icon(_icon(e.type), size: 18, color: e.type.tone.colors.fg)),
                          const SizedBox(width: FxSpace.s3),
                          Expanded(
                            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: <Widget>[
                              Text(e.description.isEmpty ? e.type.label : e.description, style: t.titleSmall, maxLines: 2, overflow: TextOverflow.ellipsis),
                              Text('${FxDates.full(e.at)} · Balance ${formatMoney(e.balanceAfter)}', style: t.bodySmall),
                            ]),
                          ),
                          const SizedBox(width: FxSpace.s2),
                          FxMoney(e.amount, showSign: true, style: t.labelLarge?.copyWith(color: credit ? FxColors.successText : FxColors.text)),
                        ]),
                      ),
                    ),
                  );
                },
              ),
            ),
          ),
        ),
      ),
    );
  }

  IconData _icon(LedgerType t) {
    switch (t) {
      case LedgerType.credit:
        return LucideIcons.plusCircle;
      case LedgerType.commission:
        return LucideIcons.percent;
      case LedgerType.adjustment:
        return LucideIcons.slidersHorizontal;
      case LedgerType.payout:
        return LucideIcons.landmark;
      case LedgerType.incentive:
        return LucideIcons.gift;
      case LedgerType.unknown:
        return LucideIcons.circle;
    }
  }
}
