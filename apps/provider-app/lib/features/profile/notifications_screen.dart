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

class NotificationsController extends PagedListController<AppNotification> {
  @override
  Future<Paginated<AppNotification>> fetch(ListQuery q) => ref.read(technicianRepositoryProvider).notifications(q);
}

final AsyncNotifierProvider<NotificationsController, Paginated<AppNotification>> notificationsProvider =
    AsyncNotifierProvider<NotificationsController, Paginated<AppNotification>>(NotificationsController.new);

class NotificationsScreen extends ConsumerWidget {
  const NotificationsScreen({super.key});

  IconData _icon(NotificationType t) {
    switch (t) {
      case NotificationType.booking:
        return LucideIcons.briefcase;
      case NotificationType.payment:
        return LucideIcons.indianRupee;
      case NotificationType.order:
        return LucideIcons.package;
      case NotificationType.promo:
        return LucideIcons.megaphone;
      case NotificationType.system:
      case NotificationType.unknown:
        return LucideIcons.bell;
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final AsyncValue<Paginated<AppNotification>> value = ref.watch(notificationsProvider);
    final TextTheme t = Theme.of(context).textTheme;
    return Scaffold(
      appBar: AppBar(title: const Text('Notifications'), leading: FxIconButton(icon: LucideIcons.arrowLeft, label: 'Back', onPressed: () => context.pop())),
      body: SafeArea(
        child: RefreshIndicator(
          onRefresh: () => ref.read(notificationsProvider.notifier).refresh(),
          child: FxAsyncView<Paginated<AppNotification>>(
            value: value,
            onRetry: () => ref.invalidate(notificationsProvider),
            isEmpty: (Paginated<AppNotification> p) => p.items.isEmpty,
            empty: ListView(children: const <Widget>[FxEmptyState(icon: LucideIcons.bellOff, title: 'No notifications', message: 'Job updates and payout alerts will show here.')]),
            data: (Paginated<AppNotification> p) => NotificationListener<ScrollNotification>(
              onNotification: (ScrollNotification n) {
                if (n.metrics.pixels >= n.metrics.maxScrollExtent - 200) ref.read(notificationsProvider.notifier).loadMore();
                return false;
              },
              child: ListView.separated(
                padding: const EdgeInsets.all(FxSpace.s4),
                itemCount: p.items.length + (p.hasMore ? 1 : 0),
                separatorBuilder: (BuildContext _, int __) => const Divider(),
                itemBuilder: (BuildContext _, int i) {
                  if (i >= p.items.length) return const FxSkeletonCard(lines: 2);
                  final AppNotification n = p.items[i];
                  return ListTile(
                    contentPadding: EdgeInsets.zero,
                    leading: Container(width: 40, height: 40, decoration: BoxDecoration(color: n.read ? FxColors.surfaceSunken : FxColors.secondarySoft, borderRadius: FxRadius.input), alignment: Alignment.center, child: Icon(_icon(n.type), size: 18, color: n.read ? FxColors.textSubtle : FxColors.primary)),
                    title: Text(n.title, style: t.titleSmall?.copyWith(fontWeight: n.read ? FontWeight.w500 : FontWeight.w700)),
                    subtitle: Text('${n.body}\n${FxDates.relative(n.createdAt)}', style: t.bodySmall, maxLines: 3, overflow: TextOverflow.ellipsis),
                    isThreeLine: true,
                    onTap: n.link == null || n.link!.isEmpty ? null : () => context.push(n.link!),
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
