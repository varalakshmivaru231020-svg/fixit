import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../core/models/models.dart';
import '../../core/theme/tokens.dart';
import '../../core/widgets/widgets.dart';
import 'earnings_controller.dart';
import 'earnings_screen.dart';

class PayoutsScreen extends ConsumerWidget {
  const PayoutsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final AsyncValue<Paginated<Payout>> value = ref.watch(payoutsProvider);
    return Scaffold(
      appBar: AppBar(title: const Text('Payouts'), leading: FxIconButton(icon: LucideIcons.arrowLeft, label: 'Back', onPressed: () => context.pop())),
      body: SafeArea(
        child: RefreshIndicator(
          onRefresh: () => ref.read(payoutsProvider.notifier).refresh(),
          child: FxAsyncView<Paginated<Payout>>(
            value: value,
            onRetry: () => ref.invalidate(payoutsProvider),
            isEmpty: (Paginated<Payout> p) => p.items.isEmpty,
            empty: ListView(children: const <Widget>[FxEmptyState(icon: LucideIcons.landmark, title: 'No payouts yet', message: 'Weekly payouts to your bank account will appear here once you complete jobs.')]),
            data: (Paginated<Payout> p) => NotificationListener<ScrollNotification>(
              onNotification: (ScrollNotification n) {
                if (n.metrics.pixels >= n.metrics.maxScrollExtent - 200) ref.read(payoutsProvider.notifier).loadMore();
                return false;
              },
              child: ListView.builder(
                padding: const EdgeInsets.all(FxSpace.s4),
                itemCount: p.items.length + (p.hasMore ? 1 : 0),
                itemBuilder: (BuildContext _, int i) => i >= p.items.length ? const FxSkeletonCard(lines: 2) : PayoutTile(p: p.items[i]),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
