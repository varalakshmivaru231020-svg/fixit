import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../app/routes.dart';
import '../../../core/models/models.dart';
import '../../../core/theme/tokens.dart';
import '../../../core/utils/format.dart';
import '../../../core/widgets/widgets.dart';
import '../providers/booking_providers.dart';

/// Bookings tab: Upcoming and Past lists.
class BookingsScreen extends StatelessWidget {
  const BookingsScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return DefaultTabController(
      length: 2,
      child: Scaffold(
        appBar: AppBar(
          title: const Text('My bookings'),
          bottom: const TabBar(tabs: <Tab>[Tab(text: 'Upcoming'), Tab(text: 'Past')]),
        ),
        body: const TabBarView(
          children: <Widget>[
            _BookingsTab(status: 'upcoming'),
            _BookingsTab(status: 'past'),
          ],
        ),
      ),
    );
  }
}

class _BookingsTab extends ConsumerWidget {
  const _BookingsTab({required this.status});

  final String status;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final AsyncValue<Paginated<Booking>> bookings = ref.watch(bookingsProvider(status));
    final bool upcoming = status == 'upcoming';

    return FxRefresh(
      onRefresh: () => ref.read(bookingsProvider(status).notifier).refresh(),
      child: FxAsyncView<Paginated<Booking>>(
        value: bookings,
        loading: () => const FxSkeletonList(count: 4),
        onRetry: () => ref.invalidate(bookingsProvider(status)),
        isEmpty: (Paginated<Booking> p) => p.items.isEmpty,
        empty: () => FxEmptyState(
          icon: LucideIcons.calendar,
          title: upcoming ? 'No upcoming bookings' : 'No past bookings',
          message: upcoming ? 'Book a service and it will show up here.' : 'Completed and cancelled bookings appear here.',
          actionLabel: upcoming ? 'Book a service' : null,
          onAction: upcoming ? () => context.go(AppRoutes.home) : null,
        ),
        data: (Paginated<Booking> p) => FxPagedListView<Booking>(
          page: p,
          onLoadMore: () => ref.read(bookingsProvider(status).notifier).loadMore(),
          itemBuilder: (BuildContext context, Booking b) => BookingCard(booking: b),
        ),
      ),
    );
  }
}

class BookingCard extends StatelessWidget {
  const BookingCard({super.key, required this.booking});

  final Booking booking;

  @override
  Widget build(BuildContext context) {
    final FxSemanticColors c = context.fx;
    final TextTheme t = Theme.of(context).textTheme;
    final Booking b = booking;

    Widget meta(IconData icon, String text) => Padding(
          padding: const EdgeInsets.only(top: FxSpacing.s1),
          child: Row(
            children: <Widget>[
              Icon(icon, size: 14, color: c.textSubtle),
              const SizedBox(width: FxSpacing.s2),
              Expanded(
                child: Text(text, style: t.bodySmall?.copyWith(color: c.textMuted), maxLines: 1, overflow: TextOverflow.ellipsis),
              ),
            ],
          ),
        );

    return FxCard(
      onTap: () => context.push(AppRoutes.booking(b.id)),
      semanticLabel: '${b.title}, ${b.status.label}, ${formatDateTime(b.scheduledStart)}',
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              Expanded(child: Text(b.title, style: t.titleMedium, maxLines: 2, overflow: TextOverflow.ellipsis)),
              const SizedBox(width: FxSpacing.s2),
              FxStatusBadge.booking(b.status, small: true),
            ],
          ),
          const SizedBox(height: FxSpacing.s1),
          meta(LucideIcons.clock, '${formatDateShort(b.scheduledStart)} · ${formatTimeRange(b.scheduledStart, b.scheduledEnd)}'),
          meta(LucideIcons.mapPin, b.address.shortLine),
          if (b.technician != null) meta(LucideIcons.user, b.technician!.name),
          const Divider(height: FxSpacing.s6),
          Row(
            children: <Widget>[
              Expanded(child: Text(b.reference, style: t.bodySmall?.copyWith(color: c.textSubtle))),
              Text(formatMoney(b.breakdown.total), style: t.titleSmall),
              const SizedBox(width: FxSpacing.s1),
              Icon(LucideIcons.chevronRight, size: 18, color: c.textSubtle),
            ],
          ),
          if (b.hasPendingExtraWork) ...<Widget>[
            const SizedBox(height: FxSpacing.s3),
            const FxInlineAlert(tone: FxAlertTone.warning, message: 'Extra work needs your approval.'),
          ],
        ],
      ),
    );
  }
}
