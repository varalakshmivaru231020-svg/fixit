import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../app/router.dart';
import '../../core/models/models.dart';
import '../../core/theme/tokens.dart';
import '../../core/utils/date_format.dart';
import '../../core/widgets/widgets.dart';
import 'jobs_providers.dart';

class JobsScreen extends ConsumerStatefulWidget {
  const JobsScreen({super.key, this.initialTab});
  final String? initialTab;

  @override
  ConsumerState<JobsScreen> createState() => _JobsScreenState();
}

class _JobsScreenState extends ConsumerState<JobsScreen> with SingleTickerProviderStateMixin {
  late final TabController _tabs = TabController(
    length: JobsTab.values.length,
    vsync: this,
    initialIndex: JobsTab.values.indexWhere((JobsTab t) => t.wire == widget.initialTab).clamp(0, JobsTab.values.length - 1),
  );

  @override
  void dispose() {
    _tabs.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Jobs'),
        bottom: TabBar(controller: _tabs, tabs: JobsTab.values.map((JobsTab t) => Tab(text: t.label)).toList()),
      ),
      body: TabBarView(
        controller: _tabs,
        children: JobsTab.values.map((JobsTab t) => _JobsList(tab: t)).toList(),
      ),
    );
  }
}

class _JobsList extends ConsumerWidget {
  const _JobsList({required this.tab});
  final JobsTab tab;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final AsyncValue<Paginated<Booking>> value = ref.watch(jobsListProvider(tab));
    return RefreshIndicator(
      onRefresh: () => ref.read(jobsListProvider(tab).notifier).refresh(),
      child: FxAsyncView<Paginated<Booking>>(
        value: value,
        onRetry: () => ref.invalidate(jobsListProvider(tab)),
        isEmpty: (Paginated<Booking> p) => p.items.isEmpty,
        empty: ListView(children: <Widget>[
          FxEmptyState(
            icon: tab == JobsTab.completed ? LucideIcons.checkCircle2 : LucideIcons.calendarX,
            title: _emptyTitle,
            message: _emptyMessage,
            actionLabel: tab == JobsTab.completed ? null : 'Go to home',
            onAction: tab == JobsTab.completed ? null : () => context.go(Routes.home),
          ),
        ]),
        data: (Paginated<Booking> p) => NotificationListener<ScrollNotification>(
          onNotification: (ScrollNotification n) {
            if (n.metrics.pixels >= n.metrics.maxScrollExtent - 200) ref.read(jobsListProvider(tab).notifier).loadMore();
            return false;
          },
          child: ListView.separated(
            padding: const EdgeInsets.all(FxSpace.s4),
            itemCount: p.items.length + (p.hasMore ? 1 : 0),
            separatorBuilder: (BuildContext _, int __) => const SizedBox(height: FxSpace.s3),
            itemBuilder: (BuildContext ctx, int i) {
              if (i >= p.items.length) return const FxSkeletonCard(lines: 2, leading: false);
              return JobCard(b: p.items[i]);
            },
          ),
        ),
      ),
    );
  }

  String get _emptyTitle {
    switch (tab) {
      case JobsTab.today:
        return 'No jobs today';
      case JobsTab.upcoming:
        return 'No upcoming jobs';
      case JobsTab.completed:
        return 'No completed jobs yet';
    }
  }

  String get _emptyMessage {
    switch (tab) {
      case JobsTab.today:
        return 'Go online from Home to receive requests for today.';
      case JobsTab.upcoming:
        return 'Accepted jobs for later dates will show here.';
      case JobsTab.completed:
        return 'Finished jobs and their payouts will appear here.';
    }
  }
}

class JobCard extends StatelessWidget {
  const JobCard({super.key, required this.b});
  final Booking b;

  @override
  Widget build(BuildContext context) {
    final TextTheme t = Theme.of(context).textTheme;
    final bool today = FxDates.isSameDay(b.scheduledStart, DateTime.now());
    return FxCard(
      onTap: () => context.push(Routes.job(b.id)),
      semanticsLabel: 'Job ${b.reference}, ${b.serviceLabel}, ${b.status.label}',
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: <Widget>[
        Row(children: <Widget>[
          Expanded(child: Text('#${b.reference}', style: t.labelSmall)),
          FxStatusBadge.booking(b.status),
        ]),
        const SizedBox(height: FxSpace.s2),
        Text(b.serviceLabel, style: t.titleMedium),
        const SizedBox(height: FxSpace.s1),
        Row(children: <Widget>[
          const Icon(LucideIcons.clock, size: 14, color: FxColors.textSubtle),
          const SizedBox(width: FxSpace.s1),
          Text('${today ? 'Today' : FxDates.dayMonth(b.scheduledStart)}, ${FxDates.range(b.scheduledStart, b.scheduledEnd)}', style: t.bodySmall),
        ]),
        const SizedBox(height: 2),
        Row(children: <Widget>[
          const Icon(LucideIcons.mapPin, size: 14, color: FxColors.textSubtle),
          const SizedBox(width: FxSpace.s1),
          Expanded(child: Text(b.address.shortLine, style: t.bodySmall, maxLines: 1, overflow: TextOverflow.ellipsis)),
          FxMoney(b.technicianPayout, style: t.labelLarge),
        ]),
      ]),
    );
  }
}
