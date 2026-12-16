import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../app/routes.dart';
import '../../../core/models/models.dart';
import '../../../core/theme/tokens.dart';
import '../../../core/utils/format.dart';
import '../../../core/widgets/widgets.dart';
import '../../account/providers/account_providers.dart';

IconData _iconFor(NotificationType type) {
  switch (type) {
    case NotificationType.booking:
      return LucideIcons.calendar;
    case NotificationType.payment:
      return LucideIcons.creditCard;
    case NotificationType.order:
      return LucideIcons.package;
    case NotificationType.promo:
      return LucideIcons.ticket;
    case NotificationType.system:
      return LucideIcons.bell;
  }
}

/// Maps a server link to an in-app route. Unknown links are ignored rather than opened blindly.
String? notificationRoute(String? link) {
  if (link == null || !link.startsWith('/')) return null;
  final Uri uri = Uri.parse(link);
  final List<String> seg = uri.pathSegments;
  if (seg.isEmpty) return null;
  // The website nests account pages under /account; the app does not.
  final List<String> s = (seg.first == 'account' && seg.length > 1 && (seg[1] == 'bookings' || seg[1] == 'orders'))
      ? seg.sublist(1)
      : seg;
  switch (s.first) {
    case 'bookings':
      return s.length > 1 ? AppRoutes.booking(s[1]) : AppRoutes.bookings;
    case 'orders':
      return s.length > 1 ? AppRoutes.order(s[1]) : AppRoutes.orders;
    case 'shop':
      if (s.length > 2 && s[1] == 'orders') return AppRoutes.order(s[2]);
      if (s.length > 2 && s[1] == 'products') return AppRoutes.product(s[2]);
      if (s.length > 1 && s[1] == 'orders') return AppRoutes.orders;
      return AppRoutes.shop;
    case 'services':
      return s.length > 1 ? AppRoutes.service(s[1]) : AppRoutes.services();
    case 'account':
      if (s.length > 1 && s[1] == 'coupons') return AppRoutes.coupons;
      if (s.length > 2 && s[1] == 'support') return AppRoutes.ticket(s[2]);
      if (s.length > 1 && s[1] == 'support') return AppRoutes.support;
      if (s.length > 1 && s[1] == 'payments') return AppRoutes.payments;
      return AppRoutes.account;
    default:
      return null;
  }
}

const Set<String> _tabRoutes = <String>{AppRoutes.home, AppRoutes.bookings, AppRoutes.shop, AppRoutes.account};

/// Notification inbox with mark-all-read.
class NotificationsScreen extends ConsumerStatefulWidget {
  const NotificationsScreen({super.key});

  @override
  ConsumerState<NotificationsScreen> createState() => _NotificationsScreenState();
}

class _NotificationsScreenState extends ConsumerState<NotificationsScreen> {
  bool _marking = false;

  Future<void> _markAll() async {
    if (_marking) return;
    setState(() => _marking = true);
    try {
      await ref.read(notificationsProvider(0).notifier).markAllRead();
    } catch (e) {
      if (mounted) FxToast.error(context, e);
    } finally {
      if (mounted) setState(() => _marking = false);
    }
  }

  void _open(AppNotification n) {
    if (!n.read) ref.read(notificationsProvider(0).notifier).markRead(n.id);
    final String? route = notificationRoute(n.link);
    if (route == null) return;
    if (_tabRoutes.contains(route)) {
      context.go(route);
    } else {
      context.push(route);
    }
  }

  @override
  Widget build(BuildContext context) {
    final AsyncValue<Paginated<AppNotification>> items = ref.watch(notificationsProvider(0));
    final int unread = ref.watch(unreadNotificationsProvider);

    return Scaffold(
      appBar: AppBar(
        title: const Text('Notifications'),
        actions: <Widget>[
          if (unread > 0)
            Padding(
              padding: const EdgeInsets.only(right: FxSpacing.s2),
              child: FxButton(
                label: 'Mark all read',
                variant: FxButtonVariant.ghost,
                size: FxButtonSize.sm,
                loading: _marking,
                onPressed: _markAll,
              ),
            ),
        ],
      ),
      body: FxRefresh(
        onRefresh: () => ref.read(notificationsProvider(0).notifier).refresh(),
        child: FxAsyncView<Paginated<AppNotification>>(
          value: items,
          loading: () => const FxSkeletonList(count: 6),
          onRetry: () => ref.invalidate(notificationsProvider(0)),
          isEmpty: (Paginated<AppNotification> p) => p.items.isEmpty,
          empty: () => const FxEmptyState(
            icon: LucideIcons.bell,
            title: 'You are all caught up',
            message: 'Booking updates, payment receipts and offers appear here.',
          ),
          data: (Paginated<AppNotification> p) => FxPagedListView<AppNotification>(
            page: p,
            gap: FxSpacing.s2,
            onLoadMore: () => ref.read(notificationsProvider(0).notifier).loadMore(),
            itemBuilder: (BuildContext context, AppNotification n) => _NotificationTile(item: n, onTap: () => _open(n)),
          ),
        ),
      ),
    );
  }
}

class _NotificationTile extends StatelessWidget {
  const _NotificationTile({required this.item, required this.onTap});

  final AppNotification item;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final FxSemanticColors c = context.fx;
    final TextTheme t = Theme.of(context).textTheme;
    final AppNotification n = item;

    return FxCard(
      onTap: onTap,
      color: n.read ? c.surface : c.secondarySoft,
      semanticLabel: '${n.read ? '' : 'Unread. '}${n.title}. ${n.body}',
      padding: const EdgeInsets.all(FxSpacing.s3),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Container(
            width: 36,
            height: 36,
            decoration: BoxDecoration(color: c.surface, shape: BoxShape.circle, border: Border.all(color: c.border)),
            child: Icon(_iconFor(n.type), size: 18, color: c.primary),
          ),
          const SizedBox(width: FxSpacing.s3),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: <Widget>[
                Text(
                  n.title,
                  style: t.titleSmall?.copyWith(fontWeight: n.read ? FxTextStyles.medium : FxTextStyles.bold),
                ),
                const SizedBox(height: 2),
                Text(n.body, style: t.bodyMedium?.copyWith(color: c.textMuted)),
                if (n.createdAt != null) ...<Widget>[
                  const SizedBox(height: FxSpacing.s1),
                  Text(formatRelative(n.createdAt!), style: t.bodySmall?.copyWith(color: c.textSubtle)),
                ],
              ],
            ),
          ),
          if (!n.read) ...<Widget>[
            const SizedBox(width: FxSpacing.s2),
            Padding(
              padding: const EdgeInsets.only(top: 6),
              child: Container(width: 8, height: 8, decoration: BoxDecoration(color: c.secondary, shape: BoxShape.circle)),
            ),
          ],
        ],
      ),
    );
  }
}
