import 'package:fl_chart/fl_chart.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../app/router.dart';
import '../../core/models/models.dart';
import '../../core/providers.dart';
import '../../core/theme/tokens.dart';
import '../../core/utils/date_format.dart';
import '../../core/utils/money.dart';
import '../../core/widgets/widgets.dart';
import 'earnings_controller.dart';
import 'withdraw_sheet.dart';

class EarningsScreen extends ConsumerStatefulWidget {
  const EarningsScreen({super.key});

  @override
  ConsumerState<EarningsScreen> createState() => _EarningsScreenState();
}

class _EarningsScreenState extends ConsumerState<EarningsScreen> {
  bool _statementBusy = false;

  Future<void> _downloadStatement() async {
    if (_statementBusy) return;
    final DateTime now = DateTime.now();
    final DateTime? picked = await showDatePicker(
      context: context,
      initialDate: now,
      firstDate: DateTime(now.year - 2),
      lastDate: now,
      helpText: 'Choose any day in the month you need',
      initialEntryMode: DatePickerEntryMode.calendarOnly,
    );
    if (picked == null || !mounted) return;
    setState(() => _statementBusy = true);
    try {
      final String url = await ref.read(technicianRepositoryProvider).statement(FxDates.monthKey(picked));
      if (url.isEmpty) throw Exception('No statement available for that month.');
      if (!await launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication) && mounted) FxToast.error(context, 'Could not open the statement.');
    } catch (e) {
      if (mounted) FxToast.error(context, e, fallback: 'No statement available for that month.');
    } finally {
      if (mounted) setState(() => _statementBusy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final EarningsRange range = ref.watch(earningsRangeProvider);
    final AsyncValue<EarningsReport> report = ref.watch(earningsReportProvider);
    final AsyncValue<Paginated<Payout>> payouts = ref.watch(payoutsProvider);
    final TextTheme t = Theme.of(context).textTheme;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Earnings'),
        actions: <Widget>[
          FxIconButton(icon: LucideIcons.fileDown, label: 'Download monthly statement', onPressed: _statementBusy ? null : _downloadStatement),
        ],
      ),
      body: SafeArea(
        child: RefreshIndicator(
          onRefresh: () async {
            ref.invalidate(earningsReportProvider);
            await ref.read(payoutsProvider.notifier).refresh();
          },
          child: ListView(
            padding: const EdgeInsets.all(FxSpace.s5),
            children: <Widget>[
              Semantics(
                label: 'Earnings range',
                child: SegmentedButton<EarningsRange>(
                  segments: EarningsRange.values.map((EarningsRange r) => ButtonSegment<EarningsRange>(value: r, label: Text(r.label))).toList(),
                  selected: <EarningsRange>{range},
                  onSelectionChanged: (Set<EarningsRange> s) => ref.read(earningsRangeProvider.notifier).state = s.first,
                  showSelectedIcon: false,
                ),
              ),
              const SizedBox(height: FxSpace.s4),
              FxAsyncView<EarningsReport>(
                value: report,
                onRetry: () => ref.invalidate(earningsReportProvider),
                skeleton: const Column(children: <Widget>[
                  FxSkeleton(height: 190, width: double.infinity, radius: FxRadius.lg),
                  SizedBox(height: FxSpace.s4),
                  FxSkeleton(height: 220, width: double.infinity, radius: FxRadius.lg),
                ]),
                data: (EarningsReport r) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: <Widget>[
                  _SummaryCard(range: range, report: r, onWithdraw: () => showWithdrawSheet(context, available: r.summary.available)),
                  const SizedBox(height: FxSpace.s4),
                  _ChartCard(range: range, series: r.series),
                  const SizedBox(height: FxSpace.s4),
                  FxCard(
                    child: Column(children: <Widget>[
                      FxKeyValue(label: 'Available to withdraw', value: formatMoney(r.summary.available)),
                      FxKeyValue(label: 'Pending clearance', value: formatMoney(r.summary.pending)),
                      FxKeyValue(label: 'Commission deducted', value: '-${formatMoney(r.summary.commissionDeducted)}'),
                      FxKeyValue(label: 'Incentives', value: formatMoney(r.summary.incentives)),
                      const Divider(),
                      Align(alignment: Alignment.centerRight, child: FxLinkButton(label: 'View full ledger', icon: LucideIcons.chevronRight, onPressed: () => context.push(Routes.ledger))),
                    ]),
                  ),
                ]),
              ),
              const SizedBox(height: FxSpace.s6),
              FxSectionTitle('Recent payouts', trailing: FxLinkButton(label: 'See all', onPressed: () => context.push(Routes.payouts))),
              FxAsyncView<Paginated<Payout>>(
                value: payouts,
                onRetry: () => ref.invalidate(payoutsProvider),
                skeleton: const FxSkeletonList(count: 3, lines: 2, padding: EdgeInsets.zero),
                isEmpty: (Paginated<Payout> p) => p.items.isEmpty,
                empty: const FxEmptyState(compact: true, icon: LucideIcons.landmark, title: 'No payouts yet', message: 'Your weekly payouts to your bank account will appear here.'),
                data: (Paginated<Payout> p) => Column(children: p.items.take(5).map((Payout x) => PayoutTile(p: x)).toList()),
              ),
              const SizedBox(height: FxSpace.s4),
              Text('Payouts are processed weekly. Amounts are shown after platform commission.', style: t.bodySmall, textAlign: TextAlign.center),
            ],
          ),
        ),
      ),
    );
  }
}

class _SummaryCard extends StatelessWidget {
  const _SummaryCard({required this.range, required this.report, required this.onWithdraw});
  final EarningsRange range;
  final EarningsReport report;
  final VoidCallback onWithdraw;

  @override
  Widget build(BuildContext context) {
    final TextTheme t = Theme.of(context).textTheme;
    final EarningsSummary s = report.summary;
    final int amount = range == EarningsRange.day ? s.today : (range == EarningsRange.week ? s.week : s.month);
    String period;
    if (report.series.isNotEmpty) {
      final DateTime first = report.series.first.date;
      final DateTime last = report.series.last.date;
      period = range == EarningsRange.day ? FxDates.dayMonthYear(last) : FxDates.weekRange(first, last);
    } else {
      period = range.label;
    }
    return FxCard(
      inverse: true,
      padding: const EdgeInsets.all(FxSpace.s5),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: <Widget>[
        Text(period, style: t.labelMedium?.copyWith(color: FxColors.onInverseMuted)),
        const SizedBox(height: FxSpace.s1),
        FxMoney(amount, style: t.displaySmall?.copyWith(color: FxColors.onInverse)),
        const SizedBox(height: FxSpace.s1),
        Text('${s.jobsCompleted} jobs · ${formatMoney(s.incentives)} in tips and incentives', style: t.bodyMedium?.copyWith(color: FxColors.onInverseMuted)),
        const SizedBox(height: FxSpace.s4),
        FxButton(label: 'Withdraw', icon: LucideIcons.arrowDownToLine, variant: FxButtonVariant.accent, fullWidth: true, onPressed: s.available > 0 ? onWithdraw : null),
      ]),
    );
  }
}

class _ChartCard extends StatelessWidget {
  const _ChartCard({required this.range, required this.series});
  final EarningsRange range;
  final List<SeriesPoint> series;

  @override
  Widget build(BuildContext context) {
    final TextTheme t = Theme.of(context).textTheme;
    if (series.isEmpty) {
      return const FxCard(child: FxEmptyState(compact: true, icon: LucideIcons.barChart3, title: 'No earnings in this period', message: 'Completed jobs will show up here.'));
    }
    final double maxY = series.fold<double>(0, (double m, SeriesPoint p) => p.value > m ? p.value : m);
    final double top = maxY <= 0 ? 100 : maxY * 1.2;
    return FxCard(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: <Widget>[
        Text('Daily earnings', style: t.titleMedium),
        const SizedBox(height: FxSpace.s4),
        Semantics(
          label: 'Bar chart of earnings. ${series.map((SeriesPoint p) => '${FxDates.weekdayShort(p.date)} ${formatMoney(p.value.round())}').join(', ')}',
          child: ExcludeSemantics(
            child: SizedBox(
              height: 180,
              child: BarChart(
                BarChartData(
                  maxY: top,
                  minY: 0,
                  alignment: BarChartAlignment.spaceAround,
                  gridData: FlGridData(show: true, drawVerticalLine: false, horizontalInterval: top / 4, getDrawingHorizontalLine: (double _) => const FlLine(color: FxColors.border, strokeWidth: 1)),
                  borderData: FlBorderData(show: false),
                  titlesData: FlTitlesData(
                    leftTitles: const AxisTitles(sideTitles: SideTitles(showTitles: false)),
                    rightTitles: const AxisTitles(sideTitles: SideTitles(showTitles: false)),
                    topTitles: const AxisTitles(sideTitles: SideTitles(showTitles: false)),
                    bottomTitles: AxisTitles(
                      sideTitles: SideTitles(
                        showTitles: true,
                        reservedSize: 24,
                        getTitlesWidget: (double v, TitleMeta meta) {
                          final int i = v.toInt();
                          if (i < 0 || i >= series.length) return const SizedBox.shrink();
                          final DateTime d = series[i].date;
                          final String label = range == EarningsRange.month ? (i % 5 == 0 ? d.toLocal().day.toString() : '') : (range == EarningsRange.day ? '${d.toLocal().hour}h' : FxDates.weekdayShort(d));
                          return Padding(padding: const EdgeInsets.only(top: 6), child: Text(label, style: t.bodySmall));
                        },
                      ),
                    ),
                  ),
                  barTouchData: BarTouchData(
                    touchTooltipData: BarTouchTooltipData(
                      getTooltipColor: (BarChartGroupData _) => FxColors.surfaceInverse,
                      getTooltipItem: (BarChartGroupData group, int gi, BarChartRodData rod, int ri) =>
                          BarTooltipItem(formatMoney(rod.toY.round()), t.labelMedium!.copyWith(color: FxColors.onInverse)),
                    ),
                  ),
                  barGroups: List<BarChartGroupData>.generate(series.length, (int i) {
                    final bool isMax = series[i].value == maxY && maxY > 0;
                    return BarChartGroupData(x: i, barRods: <BarChartRodData>[
                      BarChartRodData(
                        toY: series[i].value,
                        width: range == EarningsRange.month ? 6 : 18,
                        color: isMax ? FxChart.palette[2] : FxChart.palette[1],
                        borderRadius: BorderRadius.circular(FxRadius.xs),
                        backDrawRodData: BackgroundBarChartRodData(show: true, toY: top, color: FxColors.surfaceSunken),
                      ),
                    ]);
                  }),
                ),
                duration: FxMotion.respect(context, FxMotion.slow),
              ),
            ),
          ),
        ),
      ]),
    );
  }
}

class PayoutTile extends StatelessWidget {
  const PayoutTile({super.key, required this.p});
  final Payout p;

  @override
  Widget build(BuildContext context) {
    final TextTheme t = Theme.of(context).textTheme;
    return Padding(
      padding: const EdgeInsets.only(bottom: FxSpace.s3),
      child: FxCard(
        padding: const EdgeInsets.symmetric(horizontal: FxSpace.s4, vertical: FxSpace.s3),
        semanticsLabel: 'Payout ${formatMoney(p.amount)} ${p.status.label}',
        child: Row(children: <Widget>[
          Container(width: 40, height: 40, decoration: BoxDecoration(color: FxColors.secondarySoft, borderRadius: FxRadius.input), alignment: Alignment.center, child: const Icon(LucideIcons.landmark, size: 18, color: FxColors.primary)),
          const SizedBox(width: FxSpace.s3),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: <Widget>[
              Text('Weekly payout ${FxDates.dayMonth(p.requestedAt)}', style: t.titleSmall),
              Text('to ${p.bankMasked}${p.reference != null ? ' · ${p.reference}' : ''}', style: t.bodySmall, maxLines: 1, overflow: TextOverflow.ellipsis),
              if (p.reason != null && p.reason!.isNotEmpty) Text(p.reason!, style: t.bodySmall?.copyWith(color: FxColors.dangerText)),
            ]),
          ),
          Column(crossAxisAlignment: CrossAxisAlignment.end, children: <Widget>[
            FxMoney(p.amount, style: t.labelLarge),
            const SizedBox(height: 2),
            FxStatusBadge.payout(p.status),
          ]),
        ]),
      ),
    );
  }
}
