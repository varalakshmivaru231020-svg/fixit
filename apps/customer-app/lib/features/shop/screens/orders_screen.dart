import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../app/routes.dart';
import '../../../core/models/models.dart';
import '../../../core/theme/tokens.dart';
import '../../../core/utils/format.dart';
import '../../../core/widgets/widgets.dart';
import '../providers/shop_providers.dart';

/// Shop order history.
class OrdersScreen extends ConsumerWidget {
  const OrdersScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final AsyncValue<Paginated<Order>> orders = ref.watch(ordersProvider(0));

    return Scaffold(
      appBar: AppBar(title: const Text('My orders')),
      body: FxRefresh(
        onRefresh: () => ref.read(ordersProvider(0).notifier).refresh(),
        child: FxAsyncView<Paginated<Order>>(
          value: orders,
          loading: () => const FxSkeletonList(count: 4),
          onRetry: () => ref.invalidate(ordersProvider(0)),
          isEmpty: (Paginated<Order> p) => p.items.isEmpty,
          empty: () => FxEmptyState(
            icon: LucideIcons.package,
            title: 'No orders yet',
            message: 'Products you buy from the shop appear here.',
            actionLabel: 'Browse products',
            onAction: () => context.go(AppRoutes.shop),
          ),
          data: (Paginated<Order> p) => FxPagedListView<Order>(
            page: p,
            onLoadMore: () => ref.read(ordersProvider(0).notifier).loadMore(),
            itemBuilder: (BuildContext context, Order o) => _OrderCard(order: o),
          ),
        ),
      ),
    );
  }
}

class _OrderCard extends StatelessWidget {
  const _OrderCard({required this.order});

  final Order order;

  @override
  Widget build(BuildContext context) {
    final FxSemanticColors c = context.fx;
    final TextTheme t = Theme.of(context).textTheme;
    final Order o = order;
    final int units = o.items.fold<int>(0, (int s, ProductCartItem i) => s + i.quantity);

    return FxCard(
      onTap: () => context.push(AppRoutes.order(o.id)),
      semanticLabel: '${o.title}, ${o.status.label}, ${formatMoney(o.total)}',
      child: Row(
        children: <Widget>[
          FxNetworkImage(
            url: o.items.isEmpty ? null : o.items.first.imageUrl,
            width: 56,
            height: 56,
            fallbackIcon: LucideIcons.package,
          ),
          const SizedBox(width: FxSpacing.s3),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: <Widget>[
                Text(o.title, style: t.titleSmall, maxLines: 2, overflow: TextOverflow.ellipsis),
                const SizedBox(height: 2),
                Text(
                  '${pluralize(units, 'item')} · ${formatMoney(o.total)}',
                  style: t.bodySmall?.copyWith(color: c.textMuted),
                ),
                Text(
                  o.createdAt == null ? o.reference : '${o.reference} · ${formatDate(o.createdAt!)}',
                  style: t.bodySmall?.copyWith(color: c.textSubtle),
                ),
                const SizedBox(height: FxSpacing.s2),
                FxStatusBadge.order(o.status, small: true),
              ],
            ),
          ),
          Icon(LucideIcons.chevronRight, size: 18, color: c.textSubtle),
        ],
      ),
    );
  }
}
