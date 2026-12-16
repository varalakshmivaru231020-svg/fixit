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
import '../auth/auth_controller.dart';
import 'dashboard_controller.dart';

class DashboardScreen extends ConsumerStatefulWidget {
  const DashboardScreen({super.key});

  @override
  ConsumerState<DashboardScreen> createState() => _DashboardScreenState();
}

class _DashboardScreenState extends ConsumerState<DashboardScreen> {
  final Set<String> _responding = <String>{};

  Future<void> _toggleOnline(bool v) async {
    try {
      await ref.read(authControllerProvider.notifier).setOnline(v);
      if (mounted) FxToast.success(context, v ? 'You are online. New jobs will reach you.' : 'You are offline.');
    } catch (e) {
      if (mounted) FxToast.error(context, e, fallback: 'Could not change your status. Try again.');
    }
  }

  Future<void> _accept(JobRequest req) async {
    if (_responding.contains(req.id)) return;
    setState(() => _responding.add(req.id));
    try {
      final Booking? b = await ref.read(dashboardProvider.notifier).respond(req, accept: true);
      if (!mounted) return;
      FxToast.success(context, 'Job accepted. It is in your schedule.');
      if (b != null) context.push(Routes.job(b.id));
    } catch (e) {
      if (mounted) FxToast.error(context, e);
    } finally {
      if (mounted) setState(() => _responding.remove(req.id));
    }
  }

  Future<void> _decline(JobRequest req) async {
    final String? reason = await showFxBottomSheet<String>(context, title: 'Why are you declining?', builder: (BuildContext ctx) => const _DeclineReasonSheet());
    if (reason == null || !mounted) return;
    setState(() => _responding.add(req.id));
    try {
      await ref.read(dashboardProvider.notifier).respond(req, accept: false, reason: reason);
      if (mounted) FxToast.info(context, 'Request declined.');
    } catch (e) {
      if (mounted) FxToast.error(context, e);
    } finally {
      if (mounted) setState(() => _responding.remove(req.id));
    }
  }

  @override
  Widget build(BuildContext context) {
    final Technician? me = ref.watch(currentTechnicianProvider);
    final AsyncValue<DashboardData> dash = ref.watch(dashboardProvider);
    final TextTheme t = Theme.of(context).textTheme;

    return Scaffold(
      body: SafeArea(
        child: RefreshIndicator(
          onRefresh: () => ref.read(dashboardProvider.notifier).refresh(),
          child: ListView(
            padding: const EdgeInsets.fromLTRB(FxSpace.s5, FxSpace.s3, FxSpace.s5, FxSpace.s6),
            children: <Widget>[
              _Header(me: me, onToggle: _toggleOnline),
              const SizedBox(height: FxSpace.s5),
              FxAsyncView<DashboardData>(
                value: dash,
                onRetry: () => ref.invalidate(dashboardProvider),
                skeleton: const _DashboardSkeleton(),
                data: (DashboardData d) => Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: <Widget>[
                    _EarningsCard(d: d),
                    const SizedBox(height: FxSpace.s5),
                    if (d.newRequests.isNotEmpty) ...<Widget>[
                      for (final JobRequest r in d.newRequests)
                        Padding(
                          padding: const EdgeInsets.only(bottom: FxSpace.s3),
                          child: _RequestCard(
                            req: r,
                            busy: _responding.contains(r.id),
                            onAccept: () => _accept(r),
                            onDecline: () => _decline(r),
                            onExpired: () => ref.read(dashboardProvider.notifier).expire(r.id),
                          ),
                        ),
                      const SizedBox(height: FxSpace.s2),
                    ] else if (me != null && !me.online)
                      Padding(
                        padding: const EdgeInsets.only(bottom: FxSpace.s5),
                        child: FxInlineAlert(message: 'You are offline. Go online to receive new job requests.', action: FxLinkButton(label: 'Go online', onPressed: () => _toggleOnline(true))),
                      ),
                    FxSectionTitle("Today's schedule", trailing: FxLinkButton(label: 'See all jobs', onPressed: () => context.go(Routes.jobs))),
                    if (d.jobsToday.isEmpty)
                      FxEmptyState(
                        compact: true,
                        icon: LucideIcons.calendarCheck,
                        title: 'No jobs scheduled today',
                        message: me?.online == true ? 'Stay online. New requests appear here the moment they arrive.' : 'Go online to start receiving requests.',
                        actionLabel: me?.online == true ? null : 'Go online',
                        onAction: me?.online == true ? null : () => _toggleOnline(true),
                      )
                    else
                      for (final Booking b in d.jobsToday) Padding(padding: const EdgeInsets.only(bottom: FxSpace.s3), child: _ScheduleTile(b: b)),
                  ],
                ),
              ),
              if (me != null && dash.hasValue)
                Padding(
                  padding: const EdgeInsets.only(top: FxSpace.s2),
                  child: Text('Rating ${me.rating.toStringAsFixed(1)} from ${me.ratingCount} reviews', textAlign: TextAlign.center, style: t.bodySmall),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

class _Header extends StatelessWidget {
  const _Header({required this.me, required this.onToggle});
  final Technician? me;
  final ValueChanged<bool> onToggle;

  @override
  Widget build(BuildContext context) {
    final TextTheme t = Theme.of(context).textTheme;
    final bool online = me?.online ?? false;
    return Row(
      children: <Widget>[
        FxAvatar(initials: me?.initials ?? '?', imageUrl: me?.avatarUrl, size: 48),
        const SizedBox(width: FxSpace.s3),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: <Widget>[
            Text('FixiT Partner', style: t.labelSmall),
            Text('Hello, ${me?.name ?? ''}', style: t.headlineSmall, maxLines: 1, overflow: TextOverflow.ellipsis),
          ]),
        ),
        Semantics(
          toggled: online,
          label: online ? 'Online. Tap to go offline' : 'Offline. Tap to go online',
          button: true,
          child: Material(
            color: online ? FxColors.successSoft : FxColors.surfaceSunken,
            borderRadius: FxRadius.pill,
            clipBehavior: Clip.antiAlias,
            child: InkWell(
              onTap: me == null ? null : () => onToggle(!online),
              child: ConstrainedBox(
                constraints: const BoxConstraints(minHeight: FxLayout.touchTarget),
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: FxSpace.s3),
                  child: Row(mainAxisSize: MainAxisSize.min, children: <Widget>[
                    AnimatedContainer(
                      duration: FxMotion.respect(context, FxMotion.base),
                      width: 10,
                      height: 10,
                      decoration: BoxDecoration(color: online ? FxColors.success : FxColors.textSubtle, shape: BoxShape.circle),
                    ),
                    const SizedBox(width: FxSpace.s2),
                    Text(online ? 'Online' : 'Offline', style: t.labelMedium?.copyWith(color: online ? FxColors.successText : FxColors.textMuted, fontWeight: FontWeight.w600)),
                    const SizedBox(width: FxSpace.s2),
                    ExcludeSemantics(
                      child: Switch(value: online, onChanged: me == null ? null : onToggle, materialTapTargetSize: MaterialTapTargetSize.shrinkWrap),
                    ),
                  ]),
                ),
              ),
            ),
          ),
        ),
      ],
    );
  }
}

class _EarningsCard extends StatelessWidget {
  const _EarningsCard({required this.d});
  final DashboardData d;

  @override
  Widget build(BuildContext context) {
    final TextTheme t = Theme.of(context).textTheme;
    return FxCard(
      inverse: true,
      padding: const EdgeInsets.all(FxSpace.s5),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: <Widget>[
        Text("Today's earnings", style: t.labelMedium?.copyWith(color: FxColors.onInverseMuted)),
        const SizedBox(height: FxSpace.s1),
        Row(crossAxisAlignment: CrossAxisAlignment.end, children: <Widget>[
          Expanded(child: FxMoney(d.earnings.today, style: t.displaySmall?.copyWith(color: FxColors.onInverse))),
          FxLinkButton(label: 'View payouts', color: FxColors.accent, icon: LucideIcons.chevronRight, onPressed: () => context.push(Routes.payouts)),
        ]),
        const SizedBox(height: FxSpace.s4),
        const Divider(color: FxColors.inverseBorder),
        const SizedBox(height: FxSpace.s3),
        Row(children: <Widget>[
          _MiniStat(label: 'Jobs done', value: d.completed.toString()),
          _MiniStat(label: 'Upcoming', value: d.upcoming.toString()),
          _MiniStat(label: 'Rating', value: d.rating.toStringAsFixed(1), icon: LucideIcons.star),
        ]),
      ]),
    );
  }
}

class _MiniStat extends StatelessWidget {
  const _MiniStat({required this.label, required this.value, this.icon});
  final String label;
  final String value;
  final IconData? icon;

  @override
  Widget build(BuildContext context) {
    final TextTheme t = Theme.of(context).textTheme;
    return Expanded(
      child: Semantics(
        label: '$label $value',
        child: ExcludeSemantics(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: <Widget>[
            Row(children: <Widget>[
              if (icon != null) Padding(padding: const EdgeInsets.only(right: FxSpace.s1), child: Icon(icon, size: 16, color: FxColors.accent)),
              Text(value, style: t.headlineSmall?.copyWith(color: FxColors.onInverse)),
            ]),
            Text(label, style: t.bodySmall?.copyWith(color: FxColors.onInverseMuted)),
          ]),
        ),
      ),
    );
  }
}

class _RequestCard extends StatelessWidget {
  const _RequestCard({required this.req, required this.busy, required this.onAccept, required this.onDecline, required this.onExpired});
  final JobRequest req;
  final bool busy;
  final VoidCallback onAccept;
  final VoidCallback onDecline;
  final VoidCallback onExpired;

  @override
  Widget build(BuildContext context) {
    final TextTheme t = Theme.of(context).textTheme;
    final Booking b = req.booking;
    final String distance = req.distanceKm == null ? '' : ' · ${req.distanceKm!.toStringAsFixed(1)} km away';
    return FxCard(
      borderColor: FxColors.accent,
      borderWidth: 2,
      elevated: true,
      semanticsLabel: 'New job request: ${b.serviceLabel}',
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: <Widget>[
        Row(children: <Widget>[
          const FxStatusBadge(label: 'NEW JOB REQUEST', tone: FxStatusTone.accent, dot: false, icon: LucideIcons.zap),
          const Spacer(),
          FxCountdown(expiresAt: req.expiresAt, onExpired: onExpired),
        ]),
        const SizedBox(height: FxSpace.s3),
        Text(b.serviceLabel, style: t.titleLarge),
        const SizedBox(height: FxSpace.s1),
        _InfoRow(icon: LucideIcons.mapPin, text: '${b.address.shortLine}$distance'),
        _InfoRow(icon: LucideIcons.clock, text: '${FxDates.time(b.scheduledStart)} · ${FxDates.duration(Duration(minutes: b.totalDurationMinutes))}'),
        _InfoRow(icon: LucideIcons.indianRupee, text: 'You earn ${_fmt(req.expectedEarnings)}', strong: true),
        const SizedBox(height: FxSpace.s4),
        Row(children: <Widget>[
          Expanded(child: FxButton(label: 'Decline', variant: FxButtonVariant.outline, onPressed: busy ? null : onDecline)),
          const SizedBox(width: FxSpace.s3),
          Expanded(flex: 2, child: FxButton(label: 'Accept job', loading: busy, onPressed: onAccept)),
        ]),
      ]),
    );
  }

  static String _fmt(int paise) => formatMoney(paise);
}

class _InfoRow extends StatelessWidget {
  const _InfoRow({required this.icon, required this.text, this.strong = false});
  final IconData icon;
  final String text;
  final bool strong;

  @override
  Widget build(BuildContext context) {
    final TextTheme t = Theme.of(context).textTheme;
    return Padding(
      padding: const EdgeInsets.only(top: FxSpace.s1 + 2),
      child: Row(children: <Widget>[
        Icon(icon, size: 16, color: FxColors.textSubtle),
        const SizedBox(width: FxSpace.s2),
        Expanded(child: Text(text, style: strong ? t.labelLarge : t.bodyMedium?.copyWith(color: FxColors.textMuted))),
      ]),
    );
  }
}

class _ScheduleTile extends StatelessWidget {
  const _ScheduleTile({required this.b});
  final Booking b;

  @override
  Widget build(BuildContext context) {
    final TextTheme t = Theme.of(context).textTheme;
    return FxCard(
      onTap: () => context.push(Routes.job(b.id)),
      semanticsLabel: '${b.serviceLabel} at ${FxDates.time(b.scheduledStart)}, ${b.status.label}',
      padding: const EdgeInsets.symmetric(horizontal: FxSpace.s4, vertical: FxSpace.s3),
      child: Row(children: <Widget>[
        SizedBox(width: 72, child: Text(FxDates.time(b.scheduledStart), style: t.labelLarge)),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: <Widget>[
            Text(b.serviceLabel, style: t.titleMedium, maxLines: 1, overflow: TextOverflow.ellipsis),
            Text(b.address.shortLine, style: t.bodySmall, maxLines: 1, overflow: TextOverflow.ellipsis),
          ]),
        ),
        const SizedBox(width: FxSpace.s2),
        FxStatusBadge.booking(b.status),
      ]),
    );
  }
}

class _DeclineReasonSheet extends StatelessWidget {
  const _DeclineReasonSheet();
  static const List<String> reasons = <String>['Too far away', 'Not available at this time', 'Not my skill set', 'Already on another job', 'Other'];

  @override
  Widget build(BuildContext context) {
    return Column(
      children: reasons
          .map((String r) => ListTile(
                title: Text(r),
                minTileHeight: 48,
                contentPadding: const EdgeInsets.symmetric(horizontal: FxSpace.s2),
                trailing: const Icon(LucideIcons.chevronRight, size: 18, color: FxColors.textSubtle),
                onTap: () => Navigator.of(context).pop(r),
              ))
          .toList(),
    );
  }
}

class _DashboardSkeleton extends StatelessWidget {
  const _DashboardSkeleton();
  @override
  Widget build(BuildContext context) {
    return const Column(children: <Widget>[
      FxSkeleton(height: 168, width: double.infinity, radius: FxRadius.lg),
      SizedBox(height: FxSpace.s5),
      FxSkeleton(height: 220, width: double.infinity, radius: FxRadius.lg),
      SizedBox(height: FxSpace.s5),
      FxSkeletonCard(lines: 2, leading: false),
      SizedBox(height: FxSpace.s3),
      FxSkeletonCard(lines: 2, leading: false),
    ]);
  }
}
