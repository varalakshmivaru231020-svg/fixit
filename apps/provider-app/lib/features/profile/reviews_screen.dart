import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../core/models/models.dart';
import '../../core/providers.dart';
import '../../core/repositories/technician_repository.dart';
import '../../core/theme/tokens.dart';
import '../../core/utils/date_format.dart';
import '../../core/widgets/widgets.dart';
import '../earnings/earnings_controller.dart';

class ReviewsController extends PagedListController<Review> {
  @override
  Future<Paginated<Review>> fetch(ListQuery q) => ref.read(technicianRepositoryProvider).reviews(q);
}

final AsyncNotifierProvider<ReviewsController, Paginated<Review>> reviewsProvider =
    AsyncNotifierProvider<ReviewsController, Paginated<Review>>(ReviewsController.new);

class ReviewsScreen extends ConsumerWidget {
  const ReviewsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final AsyncValue<Paginated<Review>> value = ref.watch(reviewsProvider);
    final TextTheme t = Theme.of(context).textTheme;
    return Scaffold(
      appBar: AppBar(title: const Text('Ratings and reviews'), leading: FxIconButton(icon: LucideIcons.arrowLeft, label: 'Back', onPressed: () => context.pop())),
      body: SafeArea(
        child: RefreshIndicator(
          onRefresh: () => ref.read(reviewsProvider.notifier).refresh(),
          child: FxAsyncView<Paginated<Review>>(
            value: value,
            onRetry: () => ref.invalidate(reviewsProvider),
            isEmpty: (Paginated<Review> p) => p.items.isEmpty,
            empty: ListView(children: const <Widget>[FxEmptyState(icon: LucideIcons.star, title: 'No reviews yet', message: 'Customers can rate you after each completed job.')]),
            data: (Paginated<Review> p) => NotificationListener<ScrollNotification>(
              onNotification: (ScrollNotification n) {
                if (n.metrics.pixels >= n.metrics.maxScrollExtent - 200) ref.read(reviewsProvider.notifier).loadMore();
                return false;
              },
              child: ListView.separated(
                padding: const EdgeInsets.all(FxSpace.s4),
                itemCount: p.items.length + (p.hasMore ? 1 : 0),
                separatorBuilder: (BuildContext _, int __) => const SizedBox(height: FxSpace.s3),
                itemBuilder: (BuildContext _, int i) {
                  if (i >= p.items.length) return const FxSkeletonCard(lines: 3);
                  final Review r = p.items[i];
                  return FxCard(
                    semanticsLabel: '${r.rating.toStringAsFixed(0)} star review from ${r.customerName}',
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: <Widget>[
                      Row(children: <Widget>[
                        Expanded(child: Text(r.customerName, style: t.titleSmall)),
                        Row(children: List<Widget>.generate(5, (int s) => Icon(LucideIcons.star, size: 14, color: s < r.rating.round() ? FxColors.accent : FxColors.border))),
                      ]),
                      Text('${r.serviceName ?? 'Service'} · ${FxDates.dayMonthYear(r.createdAt)}', style: t.bodySmall),
                      if (r.comment != null && r.comment!.isNotEmpty) Padding(padding: const EdgeInsets.only(top: FxSpace.s2), child: Text(r.comment!, style: t.bodyMedium)),
                    ]),
                  );
                },
              ),
            ),
          ),
        ),
      ),
    );
  }
}
